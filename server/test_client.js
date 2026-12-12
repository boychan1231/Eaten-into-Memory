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
      allEvents: [],
      errors: [],
    };
    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString('utf-8'));
      if (msg.type === 'WELCOME') client.playerId = msg.playerId;
      if (msg.type === 'JOINED' || msg.type === 'RESUMED') client.resumeToken = msg.resumeToken;
      if (msg.type === 'GAME_STATE') {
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

  console.log(
    `✅ [${mode}] 雙人類 + 補AI 完整對局驗證通過！（共 ${steps} 步，涵蓋事件：${Array.from(eventTypes).join(', ')}）`
  );

  p1.ws.close();
  p2.ws.close();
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

async function run() {
  await runQuickMatchAndRoomsTest();
  await runResumeTest();
  await runFullGameTest('5P', 'FULL5P', 20261127);
  await runFullGameTest('4P', 'FULL4P', 20261128);
  await runFullGameTest('3P', 'FULL3P', 20261129);
  process.exit(0);
}

run().catch((err) => {
  console.error('❌ 驗證失敗:', err);
  process.exit(1);
});
