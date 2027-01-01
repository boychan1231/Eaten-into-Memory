import assert from 'node:assert/strict';
import { WebSocket } from 'ws';

const SERVER_URL = process.env.WS_URL || 'ws://127.0.0.1:8080';

function connectPlayer(name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(SERVER_URL);
    const client = {
      ws,
      name,
      playerId: null,
      resumeToken: null,
      latestState: null,
      matchId: null,
      lastStateVersion: 0,
      lastEventThroughId: 0,
      lastEventId: 0,
      seenRoundSummaries: [],
      allEvents: [],
      errors: [],
    };
    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString('utf-8'));
      if (msg.type === 'WELCOME') client.playerId = msg.playerId;
      if (msg.type === 'JOINED' || msg.type === 'RESUMED') client.resumeToken = msg.resumeToken;
      if (msg.type === 'GAME_STATE') {
        if (msg.state && msg.state.status !== 'lobby') {
          assert(typeof msg.state.matchId === 'string' && msg.state.matchId.length > 0, `${name} GAME_STATE 應含有效 matchId`);
          assert(Number.isInteger(msg.stateVersion) && msg.stateVersion === msg.state.stateVersion, `${name} 頂層與 state.stateVersion 必須一致`);
          assert(Number.isInteger(msg.eventThroughId) && msg.eventThroughId === msg.state.eventThroughId, `${name} 頂層與 state.eventThroughId 必須一致`);
          if (client.matchId === msg.state.matchId) {
            assert(msg.stateVersion > client.lastStateVersion, `${name} stateVersion 必須嚴格遞增 (${client.lastStateVersion} -> ${msg.stateVersion})`);
            assert(msg.eventThroughId >= client.lastEventThroughId, `${name} eventThroughId 不得倒退`);
          } else {
            client.matchId = msg.state.matchId;
            client.lastEventId = 0;
          }
          client.lastStateVersion = msg.stateVersion;
          client.lastEventThroughId = msg.eventThroughId;
          if (Array.isArray(msg.events)) {
            for (const ev of msg.events) {
              assert(Number.isInteger(ev.eventId), `${name} 事件必須含整數 eventId`);
              assert(ev.eventId > client.lastEventId, `${name} eventId 必須嚴格遞增 (${client.lastEventId} -> ${ev.eventId})`);
              assert(ev.eventId <= msg.eventThroughId, `${name} eventId 不得大於 eventThroughId`);
              client.lastEventId = ev.eventId;
            }
          }
          if (Array.isArray(msg.state.lastRoundSummary) && msg.state.lastRoundSummary.length > 0) {
            client.seenRoundSummaries.push(msg.state.lastRoundSummary);
          }
        }
        client.latestState = msg.state;
        if (Array.isArray(msg.events)) client.allEvents.push(...msg.events);
      }
      if (msg.type === 'ERROR') client.errors.push(msg);
    });
    ws.on('open', () => resolve(client));
    ws.on('error', reject);
  });
}

function send(client, payload) {
  client.ws.send(JSON.stringify(payload));
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(predicate, timeoutMs = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await wait(15);
  }
  throw new Error('等待伺服器狀態超時');
}

async function runFullGameTest(mode, roomId, seed) {
  const p1 = await connectPlayer('玩家A');
  const p2 = await connectPlayer('玩家B');

  send(p1, { type: 'JOIN_ROOM', roomId, name: '玩家A' });
  await waitFor(() => p1.latestState?.status === 'lobby' && p1.latestState.players.length === 1);
  send(p2, { type: 'JOIN_ROOM', roomId, name: '玩家B' });
  await waitFor(() => p2.latestState?.status === 'lobby' && p2.latestState.players.length === 2);

  // 非房主不得開局
  send(p2, { type: 'START_GAME', mode, enableAbilities: !mode.startsWith('PURE'), seed });
  await waitFor(() => p2.errors.some((e) => e.code === 'NOT_HOST'));
  p2.errors.length = 0;

  send(p1, { type: 'START_GAME', mode, enableAbilities: !mode.startsWith('PURE'), seed });
  await waitFor(() => p1.latestState?.status === 'playing' && p2.latestState?.status === 'playing');

  // 對局進行中不得重開
  send(p1, { type: 'START_GAME', mode, enableAbilities: !mode.startsWith('PURE'), seed });
  await waitFor(() => p1.errors.some((e) => e.code === 'GAME_IN_PROGRESS'));
  p1.errors.length = 0;

  // 1. 驗證視野過濾（Fog of War）：看得到自己手牌，絕對看不到對手手牌
  const p1Me = p1.latestState.players.find((p) => p.seatId === p1.latestState.mySeatId);
  const p1Other = p1.latestState.players.find((p) => p.seatId === p2.latestState.mySeatId);
  assert(Array.isArray(p1Me.hand) && p1Me.hand.length > 0, `${mode} 玩家A應看得到自己的分鐘卡手牌`);
  assert.equal(p1Other.hand, null, `${mode} 視野過濾失敗：玩家A不應看到玩家B手牌`);

  // 2. 驗證暗拍點數隱藏：玩家A先出牌時，玩家B看玩家A的 hasPlayedMinute=true 但看不到點數且尚未開牌
  const firstCardVal = p1Me.hand[0].value;
  send(p1, { type: 'PLAY_MINUTE_CARD', value: firstCardVal });
  await waitFor(() => {
    const aInB = p2.latestState.players.find((p) => p.seatId === p1.latestState.mySeatId);
    return aInB?.hasPlayedMinute === true;
  });
  assert.equal(
    p2.allEvents.some((e) => e.type === 'REVEAL_BIDS'),
    false,
    `${mode} 玩家B尚未出牌前不應收到開牌事件`
  );

  // 3. 自動推進跑完完整一場對局（含暗拍、選小時卡、異能、GP/MP 變化與跨局結算）
  let steps = 0;
  let testedVoteWithdraw = false;
  const maxSteps = 500;
  while (!p1.latestState.gameEnded && steps < maxSteps) {
    steps++;
    const st = p1.latestState;
    const action = st.pendingAction;

    if (action.type === 'PLAY_MINUTE_CARD') {
      for (const client of [p1, p2]) {
        const mySeat = client.latestState.mySeatId;
        if (action.waitingSeatIds.includes(mySeat)) {
          const me = client.latestState.players.find((p) => p.seatId === mySeat);
          if (me && Array.isArray(me.hand) && me.hand.length > 0) {
            send(client, { type: 'PLAY_MINUTE_CARD', value: me.hand[0].value });
          }
        }
      }
    } else if (action.type === 'PICK_HOUR_CARD') {
      const targetSeat = action.waitingSeatIds[0];
      const actor = p1.latestState.mySeatId === targetSeat ? p1 : p2;
      send(actor, { type: 'PICK_HOUR_CARD', cardIndex: 0 });
    } else if (action.type === 'MINUTE_HAND_MOVE') {
      const targetSeat = action.waitingSeatIds[0];
      const actor = p1.latestState.mySeatId === targetSeat ? p1 : p2;
      send(actor, { type: 'USE_ABILITY', ability: 'MINUTE_HAND_MOVE', choice: 'skip' });
    } else if (action.type === 'SECOND_HAND_FINAL') {
      const targetSeat = action.waitingSeatIds[0];
      const actor = p1.latestState.mySeatId === targetSeat ? p1 : p2;
      const me = actor.latestState.players.find((p) => p.seatId === targetSeat);
      const val = me?.secondHandPendingCards?.[0]?.value;
      send(actor, { type: 'USE_ABILITY', ability: 'SECOND_HAND_FINAL', value: val });
    } else if (action.type === 'NEXT_ROUND') {
      const completedRound = st.gameRound;
      if (!testedVoteWithdraw) {
        send(p1, { type: 'NEXT_ROUND' });
        await waitFor(() => p1.latestState?.nextRoundVote?.votes === 1);
        assert.equal(p1.latestState.gameRound, completedRound, `${mode} 單一玩家投票不得推進`);
        assert.equal(p1.latestState.pendingAction?.type, 'NEXT_ROUND', `${mode} 單一玩家投票不得離開 NEXT_ROUND 階段`);

        send(p1, { type: 'NEXT_ROUND', withdraw: true });
        await waitFor(() => p1.latestState?.nextRoundVote?.votes === 0);
        assert.equal(p1.latestState.gameRound, completedRound, `${mode} 撤回投票後不得推進`);
        assert.equal(p1.latestState.pendingAction?.type, 'NEXT_ROUND', `${mode} 撤回投票後應維持 NEXT_ROUND 階段`);
        testedVoteWithdraw = true;
      }

      send(p1, { type: 'NEXT_ROUND' });
      await waitFor(() => p1.latestState?.nextRoundVote?.votes >= 1);
      send(p2, { type: 'NEXT_ROUND' });
      await waitFor(() =>
        p1.latestState?.pendingAction?.type !== 'NEXT_ROUND' ||
        p1.latestState?.gameRound !== completedRound ||
        p1.latestState?.gameEnded
      );
    }

    await wait(12);
  }

  assert.equal(p1.latestState.gameEnded, true, `${mode} 超過 ${maxSteps} 步仍未完成整場對局`);
  assert.equal(p1.errors.length, 0, `${mode} 玩家A不應收到錯誤封包: ${JSON.stringify(p1.errors)}`);
  assert.equal(p2.errors.length, 0, `${mode} 玩家B不應收到錯誤封包: ${JSON.stringify(p2.errors)}`);

  const eventTypes = new Set(p1.allEvents.map((e) => e.type));
  assert(eventTypes.has('REVEAL_BIDS'), `${mode} 應產生 REVEAL_BIDS 事件`);
  assert(eventTypes.has('MOVE_TOKEN'), `${mode} 應產生 MOVE_TOKEN 事件`);
  assert(eventTypes.has('UPDATE_GP_MP'), `${mode} 應產生 UPDATE_GP_MP 事件`);
  assert(eventTypes.has('GAME_OVER'), `${mode} 應產生 GAME_OVER 事件`);
  assert(p1.seenRoundSummaries.length >= 1, `${mode} 應收到至少一次局末 lastRoundSummary`);
  assert(Array.isArray(p1.latestState.scoreHistory) && p1.latestState.scoreHistory.length >= 1, `${mode} 終局應包含 scoreHistory`);

  console.log(
    `✅ [${mode}] 雙人類 + 補AI 完整對局驗證通過！（共 ${steps} 步，涵蓋事件：${Array.from(eventTypes).join(', ')}）`
  );

  p1.ws.close();
  p2.ws.close();
}


async function runAngelModeTest() {
  const roomId = 'ANGEL5P1';
  const clients = await Promise.all([
    connectPlayer('天使模式A'),
    connectPlayer('天使模式B'),
    connectPlayer('天使模式C'),
  ]);
  const [p1, p2, angel] = clients;

  try {
    for (let i = 0; i < clients.length; i++) {
      send(clients[i], { type: 'JOIN_ROOM', roomId, name: clients[i].name });
      await waitFor(() => clients[i].latestState?.status === 'lobby' && clients[i].latestState.players.length === i + 1);
    }

    send(p1, { type: 'START_GAME', mode: '5P_ANGEL', seed: 20261212 });
    await waitFor(() => clients.every((c) => c.latestState?.status === 'playing'));

    const angelSeatId = angel.latestState.mySeatId;
    const angelSeat = angel.latestState.players.find((p) => p.seatId === angelSeatId);
    assert.equal(angelSeat?.type, '天使', '5P_ANGEL 第三個真人席位應為天使');
    assert.equal(p1.latestState.pendingAction?.type, 'PLAY_MINUTE_CARD', '開局應進入天使先出牌階段');
    assert(p1.latestState.pendingAction.waitingSeatIds.includes(angelSeatId), '階段 1A 只能等待人類天使出牌');
    assert.equal(p1.latestState.waitingAngelHumanBidFirst, true, '階段 1A 應標記等待人類天使先出牌');

    const p1SeatId = p1.latestState.mySeatId;
    const p1Hand = p1.latestState.players.find((p) => p.seatId === p1SeatId)?.hand;
    assert(Array.isArray(p1Hand) && p1Hand.length > 0, '玩家A應持有分鐘卡');
    send(p1, { type: 'PLAY_MINUTE_CARD', value: p1Hand[0].value });
    await waitFor(() => p1.errors.some((e) => e.code === 'INVALID_ACTION'));
    p1.errors.length = 0;

    const angelHand = angel.latestState.players.find((p) => p.seatId === angelSeatId)?.hand;
    assert(Array.isArray(angelHand) && angelHand.length > 0, '人類天使應持有分鐘卡');
    send(angel, { type: 'PLAY_MINUTE_CARD', value: angelHand[0].value });
    await waitFor(() =>
      p1.latestState?.waitingAngelHumanBidFirst === false &&
      p1.latestState?.pendingAction?.waitingSeatIds?.includes(p1SeatId)
    );
    assert(p1.latestState.angelRevealedBid, '未覺醒天使明標後應向全房公開出牌資訊');
    assert(
      p1.allEvents.some((e) => e.type === 'ANGEL_OPEN_BID'),
      '人類天使明標應產生 ANGEL_OPEN_BID 事件'
    );

    let steps = 0;
    let testedVoteWithdraw = false;
    let angelProtectActions = 0;
    let angelFlightActions = 0;
    const maxSteps = 700;

    while (!p1.latestState?.gameEnded && steps < maxSteps) {
      steps++;
      const action = p1.latestState.pendingAction;

      if (action.type === 'PLAY_MINUTE_CARD') {
        for (const client of clients) {
          const seatId = client.latestState?.mySeatId;
          if (!action.waitingSeatIds.includes(seatId)) continue;
          const me = client.latestState.players.find((p) => p.seatId === seatId);
          if (Array.isArray(me?.hand) && me.hand.length > 0) {
            send(client, { type: 'PLAY_MINUTE_CARD', value: me.hand[0].value });
          }
        }
      } else if (action.type === 'PICK_HOUR_CARD') {
        const actor = clients.find((c) => c.latestState?.mySeatId === action.waitingSeatIds[0]);
        assert(actor, '小時卡選擇階段必須對應真人等待席位');
        send(actor, { type: 'PICK_HOUR_CARD', cardIndex: 0 });
      } else if (action.type === 'MINUTE_HAND_MOVE') {
        const actor = clients.find((c) => c.latestState?.mySeatId === action.waitingSeatIds[0]);
        assert(actor, '分針跳格階段必須對應真人等待席位');
        send(actor, { type: 'USE_ABILITY', ability: 'MINUTE_HAND_MOVE', choice: 'skip' });
      } else if (action.type === 'SECOND_HAND_FINAL') {
        const actor = clients.find((c) => c.latestState?.mySeatId === action.waitingSeatIds[0]);
        assert(actor, '秒針二選一階段必須對應真人等待席位');
        const me = actor.latestState.players.find((p) => p.seatId === actor.latestState.mySeatId);
        const value = me?.secondHandPendingCards?.[0]?.value;
        send(actor, { type: 'USE_ABILITY', ability: 'SECOND_HAND_FINAL', value });
      } else if (action.type === 'ANGEL_PROTECT') {
        const actor = clients.find((c) => c.latestState?.mySeatId === action.waitingSeatIds[0]);
        assert(actor, '天使守護階段必須對應真人等待席位');
        const targetId = action.angelProtectTargets?.[0]?.id || 'skip';
        send(actor, { type: 'USE_ABILITY', ability: 'ANGEL_PROTECT', targetId });
        angelProtectActions++;
      } else if (action.type === 'ANGEL_FLIGHT') {
        const actor = clients.find((c) => c.latestState?.mySeatId === action.waitingSeatIds[0]);
        assert(actor, '天使飛翔階段必須對應真人等待席位');
        const targetPos = action.angelFlightTargets?.[0]?.position ?? 'skip';
        send(actor, { type: 'USE_ABILITY', ability: 'ANGEL_FLIGHT', targetPos });
        angelFlightActions++;
      } else if (action.type === 'CURSED_PROTECT') {
        const actor = clients.find((c) => c.latestState?.mySeatId === action.waitingSeatIds[0]);
        assert(actor, '受詛者守護階段必須對應真人等待席位');
        const targetId = action.cursedProtectTargets?.[0]?.id || 'skip';
        send(actor, { type: 'USE_ABILITY', ability: 'CURSED_PROTECT', targetId });
      } else if (action.type === 'SIN_PRE_ROUND_DISCARD') {
        const actor = clients.find((c) => c.latestState?.mySeatId === action.waitingSeatIds[0]);
        send(actor, { type: 'USE_ABILITY', ability: 'SIN_PRE_ROUND_DISCARD', choice: 'max' });
      } else if (action.type === 'NEXT_ROUND') {
        const completedRound = p1.latestState.gameRound;
        if (!testedVoteWithdraw) {
          send(p1, { type: 'NEXT_ROUND' });
          await waitFor(() => p1.latestState?.nextRoundVote?.votes === 1);
          assert.equal(p1.latestState.gameRound, completedRound, '單一玩家投票不得推進 5P_ANGEL');
          send(p1, { type: 'NEXT_ROUND', withdraw: true });
          await waitFor(() => p1.latestState?.nextRoundVote?.votes === 0);
          testedVoteWithdraw = true;
        }
        send(p1, { type: 'NEXT_ROUND' });
        send(p2, { type: 'NEXT_ROUND' });
        await waitFor(() =>
          p1.latestState?.pendingAction?.type !== 'NEXT_ROUND' ||
          p1.latestState?.gameRound !== completedRound ||
          p1.latestState?.gameEnded
        );
      }

      await wait(12);
    }

    assert.equal(
      p1.latestState?.gameEnded,
      true,
      `5P_ANGEL 超過 ${maxSteps} 步仍未完成整場對局 (R${p1.latestState?.gameRound} T${p1.latestState?.roundMarker} pending=${JSON.stringify(p1.latestState?.pendingAction)} errs=${JSON.stringify(clients.map((c) => c.errors))})`
    );
    for (const client of clients) {
      assert.equal(client.errors.length, 0, `5P_ANGEL ${client.name} 不應收到錯誤封包：${JSON.stringify(client.errors)}`);
    }

    const eventTypes = new Set(p1.allEvents.map((e) => e.type));
    for (const type of ['ANGEL_OPEN_BID', 'REVEAL_BIDS', 'MOVE_TOKEN', 'UPDATE_GP_MP', 'GAME_OVER']) {
      assert(eventTypes.has(type), `5P_ANGEL 應產生 ${type} 事件`);
    }

    console.log(
      `✅ [5P_ANGEL] 三名真人（含人類天使）+ 補AI 完整對局通過！（${steps} 步；守護操作 ${angelProtectActions} 次、飛翔操作 ${angelFlightActions} 次；事件：${Array.from(eventTypes).join(', ')}）`
    );
  } finally {
    for (const client of clients) {
      try { client.ws.close(); } catch (_) {}
    }
  }
}

async function runAngelDisconnectTest() {
  const roomId = 'ANGELDC1';
  const [p1, p2, angel] = await Promise.all([
    connectPlayer('斷線測試A'),
    connectPlayer('斷線測試B'),
    connectPlayer('斷線天使'),
  ]);

  try {
    for (const [i, client] of [p1, p2, angel].entries()) {
      send(client, { type: 'JOIN_ROOM', roomId, name: client.name });
      await waitFor(() => client.latestState?.status === 'lobby' && client.latestState.players.length === i + 1);
    }
    send(p1, { type: 'START_GAME', mode: '5P_ANGEL', seed: 20261213 });
    await waitFor(() => [p1, p2, angel].every((c) => c.latestState?.status === 'playing'));

    const angelSeatId = angel.latestState.mySeatId;
    assert.equal(angel.latestState.players.find((p) => p.seatId === angelSeatId)?.type, '天使', '斷線測試第三席必須是天使');
    assert(p1.latestState.pendingAction.waitingSeatIds.includes(angelSeatId), '斷線前應正在等待人類天使先出牌');

    angel.ws.close();
    await waitFor(() => {
      const angelState = p1.latestState?.players?.find((p) => p.seatId === angelSeatId);
      return angelState?.isAI === true &&
        p1.latestState?.pendingAction?.type === 'PLAY_MINUTE_CARD' &&
        !p1.latestState.pendingAction.waitingSeatIds.includes(angelSeatId);
    });
    assert.equal(p1.latestState.waitingAngelHumanBidFirst, false, '天使斷線後應由 AI 完成階段 1A');
    assert(p1.latestState.angelRevealedBid, '天使斷線後 AI 明標應公開資訊');
    assert(p1.allEvents.some((e) => e.type === 'ANGEL_OPEN_BID'), '天使斷線後 AI 應產生明標事件');

    console.log('✅ [5P_ANGEL disconnect] 人類天使階段 1A 斷線後 AI 接管並推進階段 1B 通過');
  } finally {
    p1.ws.close();
    p2.ws.close();
    try { angel.ws.close(); } catch (_) {}
  }
}

async function runResumeTest() {
  const roomId = 'RESUME01';
  const p1 = await connectPlayer('恢復測試A');
  const p2 = await connectPlayer('恢復測試B');
  send(p1, { type: 'JOIN_ROOM', roomId, name: '恢復測試A' });
  await waitFor(() => p1.latestState?.players?.length === 1);
  send(p2, { type: 'JOIN_ROOM', roomId, name: '恢復測試B' });
  await waitFor(() => p2.latestState?.players?.length === 2);
  const oldToken = p2.resumeToken;
  assert(oldToken, '加入房間後必須取得 Resume Token');

  send(p1, { type: 'START_GAME', mode: '5P', seed: 20261204 });
  await waitFor(() => p1.latestState?.status === 'playing' && p2.latestState?.status === 'playing');
  const originalSeatId = p2.latestState.players.find((p) => p.controllerId === p2.playerId)?.seatId;
  assert(originalSeatId, '開局後必須取得真人席位');
  p2.ws.close();
  await waitFor(() => p1.latestState?.players?.some((p) => p.seatId === originalSeatId && p.isAI));

  const restored = await connectPlayer('恢復測試B');
  send(restored, { type: 'RESUME_ROOM', roomId, token: oldToken });
  await waitFor(() => restored.resumeToken && restored.latestState?.status === 'playing');
  const seat = restored.latestState.players.find((p) => p.seatId === originalSeatId);
  assert(seat, '恢復連線必須回到原席位');
  assert.equal(seat.isAI, false, '恢復後原席位必須由真人接管');
  assert.notEqual(restored.resumeToken, oldToken, '成功恢復後必須輪替 Resume Token');

  p1.ws.close();
  restored.ws.close();
  console.log('✅ [RESUME] 斷線 AI 接管、原席位恢復與 Token 輪替驗證通過');
}

async function runQuickMatchAndRoomsTest() {
  const httpBase = SERVER_URL.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://');
  const p1 = await connectPlayer('快配A');
  const p2 = await connectPlayer('快配B');

  send(p1, { type: 'QUICK_MATCH', name: '快配A' });
  await waitFor(() => p1.latestState?.status === 'lobby' && p1.latestState.players.length === 1);
  const autoRoomId = p1.latestState.roomId;

  const resp = await fetch(`${httpBase}/rooms`);
  assert.equal(resp.status, 200, 'GET /rooms 應回傳 HTTP 200');
  const roomsPayload = await resp.json();
  assert(
    Array.isArray(roomsPayload.rooms) && roomsPayload.rooms.some((r) => r.roomId === autoRoomId),
    `GET /rooms 應包含自動建立的房間 ${autoRoomId}`
  );

  send(p2, { type: 'QUICK_MATCH', name: '快配B' });
  await waitFor(() => p2.latestState?.roomId === autoRoomId && p2.latestState.players.length === 2);

  console.log(`✅ [QUICK_MATCH + /rooms] 自動開房、公開房查詢與跨玩家自動配對驗證通過！（房號 ${autoRoomId}）`);
  p1.ws.close();
  p2.ws.close();
}

async function runSinSkipBidRecoverTest() {
  const roomId = 'SINSKIP1';
  const clients = [];
  for (let i = 1; i <= 5; i++) {
    const c = await connectPlayer(`時之惡測試${i}`);
    clients.push(c);
    send(c, { type: 'JOIN_ROOM', roomId, name: c.name });
    await waitFor(() => c.latestState?.status === 'lobby' && c.latestState.players.length === i);
  }
  const [host] = clients;
  try {
    send(host, { type: 'START_GAME', mode: '5P', enableAbilities: true, seed: 20270104 });
    await waitFor(() => clients.every((c) => c.latestState?.status === 'playing'));

    const sinClient = clients.find((c) => {
      const me = c.latestState.players.find((p) => p.seatId === c.latestState.mySeatId);
      return me && me.type === '時之惡';
    });
    const otherClients = clients.filter((c) => c !== sinClient);
    assert(sinClient, '5 人開局應有 1 名真人扮演時之惡');
    const sinMe = sinClient.latestState.players.find((p) => p.seatId === sinClient.latestState.mySeatId);
    assert(Array.isArray(sinMe.hand) && sinMe.hand.length > 0, '時之惡應持有手牌');
    assert.equal(sinMe.d6Die, null, '線上開局時之惡護盾必為 null');
    assert.equal(sinMe.currentClockPosition, null, '線上開局時之惡不在鐘面上');

    const beforeMp = sinMe.mana;
    const secretVal = sinMe.hand[0].value;
    send(sinClient, { type: 'USE_ABILITY', ability: 'SIN_SKIP_BID_RECOVER', cardValue: secretVal });

    await waitFor(() => {
      const dOther = (otherClients[0].latestState?.minuteDiscard || []).find((d) => d.faceDown === true);
      return Boolean(dOther);
    });

    const sinAfter = sinClient.latestState.players.find((p) => p.seatId === sinClient.latestState.mySeatId);
    assert.equal(sinAfter.mana, beforeMp + 1, '線上 SIN_SKIP_BID_RECOVER 應立即 +1 MP（無上限）');
    const otherDiscard = otherClients[0].latestState.minuteDiscard.find((d) => d.faceDown === true);
    assert.equal(otherDiscard.value, null, '線上資訊安全：其他玩家快照中暗棄牌 value 必須為 null');
    assert.equal(otherDiscard.gear, 0, '線上資訊安全：其他玩家快照中暗棄牌 gear 必須遮罩為 0');
    const sinAbilityEv = otherClients[0].allEvents.find((e) => e.type === 'ABILITY_USED' && e.ability === 'SIN_SKIP_BID_RECOVER');
    assert(sinAbilityEv, '其他玩家應收到 SIN_SKIP_BID_RECOVER 廣播事件');
    assert.equal('cardValue' in sinAbilityEv, false, '線上資訊安全：廣播事件不得攜帶 cardValue');

    // 其餘 4 名玩家繼續出牌，競標應正常推進並進入 REVEAL_BIDS（不卡死）
    for (const c of otherClients) {
      const me = c.latestState.players.find((p) => p.seatId === c.latestState.mySeatId);
      send(c, { type: 'PLAY_MINUTE_CARD', value: me.hand[0].value });
    }
    await waitFor(() => otherClients[0].allEvents.some((e) => e.type === 'REVEAL_BIDS'));

    console.log('✅ [SIN_SKIP_BID_RECOVER] 線上時之惡暗棄回能、無上限 MP、資訊遮罩與其餘玩家續標驗證通過');
  } finally {
    clients.forEach((c) => c.ws.close());
  }
}

async function run() {
  await runQuickMatchAndRoomsTest();
  await runResumeTest();
  await runSinSkipBidRecoverTest();
  await runAngelModeTest();
  await runAngelDisconnectTest();
  await runFullGameTest('5P', 'FULL5P', 20261127);
  await runFullGameTest('4P', 'FULL4P', 20261128);
  await runFullGameTest('3P', 'FULL3P', 20261129);
  process.exit(0);
}

run().catch((err) => {
  console.error('❌ 驗證失敗:', err);
  process.exit(1);
});
