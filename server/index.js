import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { HeadlessGameEngine, normalizeGameMode } from './game_engine.js';

const PORT = Number(process.env.PORT || 8080);
const RESUME_GRACE_MS = Math.max(1000, Number(process.env.RESUME_GRACE_MS || 60000));
const ROOM_IDLE_TTL_MS = Math.max(60000, Number(process.env.ROOM_IDLE_TTL_MS || 30 * 60 * 1000));
const MAX_PAYLOAD_BYTES = 16 * 1024;
const MAX_MESSAGES_PER_WINDOW = Math.max(10, Number(process.env.MAX_MESSAGES_PER_WINDOW || 40));
const RATE_WINDOW_MS = 10000;
const MAX_CONNECTIONS = 500;
const MAX_ROOMS = 100;
const MAX_PLAYERS_PER_ROOM = 5;

// 記憶體房間表：roomId -> Room
const rooms = new Map();

function createRoom(roomId, hostId) {
  return {
    id: roomId,
    hostId,
    members: new Map(), // playerId -> { id, name, ws, resumeTokenHash }
    disconnected: new Map(), // tokenHash -> { seatId, oldPlayerId, name, expiresAt, timer }
    votes: new Set(),
    engine: null,       // HeadlessGameEngine | null
    lastBroadcastStateVersion: 0,
    faultNotified: false,
    lastActivityAt: Date.now(),
    isClosed: false,
  };
}

function touchRoom(room) {
  if (room) room.lastActivityAt = Date.now();
}

function createResumeToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: crypto.createHash('sha256').update(token).digest('hex') };
}

function validRoomId(value) {
  return typeof value === 'string' && /^[A-Z0-9]{4,8}$/.test(value);
}

function getVoteSnapshot(room, playerId) {
  const eligible = room.engine
    ? Array.from(room.members.values()).filter((member) => room.engine.getSeatIdByController(member.id))
    : [];
  const required = eligible.length > 0 ? Math.floor(eligible.length / 2) + 1 : 0;
  return {
    eligible: eligible.length,
    votes: room.votes.size,
    required,
    votedByMe: room.votes.has(playerId),
  };
}

function removeRoomIfEmpty(room) {
  if (room.members.size === 0 && room.disconnected.size === 0) {
    rooms.delete(room.id);
  }
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastLobbyState(room) {
  const membersList = Array.from(room.members.values()).map((m) => ({
    id: m.id,
    name: m.name,
    isHost: m.id === room.hostId,
  }));
  const payload = {
    type: 'GAME_STATE',
    state: {
      roomId: room.id,
      status: 'lobby',
      hostId: room.hostId,
      players: membersList,
    },
    events: [],
  };
  for (const m of room.members.values()) {
    sendJson(m.ws, payload);
  }
}

function notifyRoomFault(room) {
  if (!room || room.faultNotified) return;
  room.faultNotified = true;
  const payload = {
    type: 'ERROR',
    code: 'ENGINE_FAULTED',
    message: '對局發生內部異常，已停止同步並鎖定目前對局，請由房主重新開始',
  };
  for (const m of room.members.values()) {
    sendJson(m.ws, payload);
  }
}

function broadcastGameState(room, events = []) {
  if (!room.engine) {
    broadcastLobbyState(room);
    return true;
  }
  if (room.engine.isFaulted) {
    notifyRoomFault(room);
    return false;
  }
  if (room.engine.stateVersion <= room.lastBroadcastStateVersion) {
    const bumped = room.engine.bumpRoomStateVersion();
    if (bumped === null) {
      notifyRoomFault(room);
      return false;
    }
  }
  room.lastBroadcastStateVersion = room.engine.stateVersion;
  if (room.engine.getPendingAction().type !== 'NEXT_ROUND') room.votes.clear();
  for (const m of room.members.values()) {
    const filteredState = room.engine.getStateForController(room.id, m.id);
    sendJson(m.ws, {
      type: 'GAME_STATE',
      stateVersion: filteredState.stateVersion,
      eventThroughId: filteredState.eventThroughId,
      state: {
        ...filteredState,
        nextRoundVote: getVoteSnapshot(room, m.id),
      },
      events,
    });
  }
  return true;
}

function tryAdvanceVote(room) {
  if (!room.engine || room.engine.isFaulted || room.engine.getPendingAction().type !== 'NEXT_ROUND') return false;
  const vote = getVoteSnapshot(room, null);
  if (vote.required === 0 || vote.votes < vote.required) return false;
  let result;
  try {
    result = room.engine.advanceNextRound();
  } catch (err) {
    console.error(`[Room ${room.id}] advanceNextRound 發生異常:`, err);
    notifyRoomFault(room);
    return false;
  }
  if (!result.ok) {
    if (result.code === 'ENGINE_FAULTED') {
      notifyRoomFault(room);
      return false;
    }
    room.votes.clear();
    return false;
  }
  room.votes.clear();
  broadcastGameState(room, room.engine.consumeEvents());
  return true;
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[crypto.randomInt(chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `R${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

function getOpenLobbyRooms() {
  const list = [];
  for (const room of rooms.values()) {
    const isPlaying = Boolean(room.engine && !room.engine.gs.gameEnded && !room.engine.isFaulted);
    const totalOccupied = room.members.size + room.disconnected.size;
    if (isPlaying || room.members.size === 0 || totalOccupied >= MAX_PLAYERS_PER_ROOM) continue;
    const host = room.members.get(room.hostId);
    list.push({
      roomId: room.id,
      hostName: host ? host.name : '房主',
      playerCount: room.members.size,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
    });
  }
  return list;
}

// HTTP 伺服器（提供 Google Cloud Run 健康檢查、自動預熱與公開房間查詢）
const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const pathname = new URL(req.url || '/', 'http://localhost').pathname;

  if (pathname === '/' || pathname === '/health') {
    const openRooms = getOpenLobbyRooms();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        status: 'ok',
        service: 'eaten-into-memory-server',
        activeRooms: rooms.size,
        openRooms: openRooms.length,
      })
    );
    return;
  }

  if (pathname === '/rooms') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        status: 'ok',
        rooms: getOpenLobbyRooms(),
      })
    );
    return;
  }

  res.writeHead(404);
  res.end('Not Found');
});

const wss = new WebSocketServer({ server, maxPayload: MAX_PAYLOAD_BYTES });

const ALLOWED_EMOTE_IDS = new Set([
  'smile',
  'smirk',
  'shock',
  'think',
  'thumbsup',
  'plead',
  'evil',
  'hurry',
]);
const EMOTE_COOLDOWN_MS = 1200;

let nextSeq = 1;

let activeConnections = 0;
wss.on('connection', (ws) => {
  if (activeConnections >= MAX_CONNECTIONS) {
    ws.close(1013, 'Server capacity reached');
    return;
  }
  activeConnections += 1;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  const playerId = `P_${Date.now().toString(36)}_${nextSeq++}`;
  let currentRoom = null;
  let lastEmoteAt = 0;
  const messageTimes = [];

  console.log(`[WS] 玩家連線: ${playerId}`);
  sendJson(ws, { type: 'WELCOME', playerId });

  ws.on('message', (raw) => {
    const now = Date.now();
    while (messageTimes.length && now - messageTimes[0] > RATE_WINDOW_MS) messageTimes.shift();
    if (messageTimes.length >= MAX_MESSAGES_PER_WINDOW) {
      sendJson(ws, { type: 'ERROR', code: 'RATE_LIMITED', message: '訊息頻率過高，請稍後再試' });
      return;
    }
    messageTimes.push(now);

    let msg;
    try {
      msg = JSON.parse(raw.toString('utf-8'));
    } catch {
      sendJson(ws, { type: 'ERROR', code: 'BAD_JSON', message: '無效的 JSON 封包格式' });
      return;
    }

    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string') {
      sendJson(ws, { type: 'ERROR', code: 'BAD_MESSAGE', message: '封包必須為包含 type 的 JSON 物件' });
      return;
    }

    switch (msg.type) {
      case 'PING': {
        sendJson(ws, { type: 'PONG', serverTime: Date.now() });
        break;
      }

      case 'LIST_ROOMS': {
        sendJson(ws, { type: 'ROOM_LIST', rooms: getOpenLobbyRooms() });
        break;
      }

      case 'QUICK_MATCH': {
        const openRooms = getOpenLobbyRooms().filter((r) => !currentRoom || r.roomId !== currentRoom.id);
        msg.roomId = openRooms.length > 0 ? openRooms[0].roomId : generateRoomCode();
        // fallthrough to JOIN_ROOM
      }

      case 'JOIN_ROOM': {
        const roomId = String(msg.roomId || '').trim().toUpperCase();
        const playerName = typeof msg.name === 'string' ? msg.name.trim().slice(0, 20) : '';

        if (!validRoomId(roomId)) {
          sendJson(ws, { type: 'ERROR', code: 'INVALID_ROOM_ID', message: '房號必須為 4 至 8 位英數字' });
          return;
        }
        if (!playerName) {
          sendJson(ws, { type: 'ERROR', code: 'INVALID_NAME', message: '玩家名稱不可為空白' });
          return;
        }
        let targetRoom = rooms.get(roomId);
        if (targetRoom && targetRoom.engine && !targetRoom.engine.gs.gameEnded && !targetRoom.engine.isFaulted) {
          sendJson(ws, { type: 'ERROR', code: 'ROOM_IN_PROGRESS', message: '此房間對局進行中，無法加入新席位' });
          return;
        }
        if (!targetRoom && rooms.size >= MAX_ROOMS) {
          sendJson(ws, { type: 'ERROR', code: 'SERVER_BUSY', message: '伺服器房間數已達上限' });
          return;
        }
        if (targetRoom && targetRoom.members.size + targetRoom.disconnected.size >= MAX_PLAYERS_PER_ROOM) {
          sendJson(ws, { type: 'ERROR', code: 'ROOM_FULL', message: '此房間已達玩家席位上限' });
          return;
        }
        if (currentRoom && currentRoom.id === roomId) {
          sendJson(ws, { type: 'ERROR', code: 'ALREADY_IN_ROOM', message: '你已在此房間內' });
          return;
        }

        if (currentRoom) {
          const previousRoom = currentRoom;
          previousRoom.members.delete(playerId);
          previousRoom.votes.delete(playerId);
          if (previousRoom.engine && !previousRoom.engine.isFaulted) {
            try {
              previousRoom.engine.convertControllerToAI(playerId);
            } catch (err) {
              console.error(`[Room ${previousRoom.id}] JOIN_ROOM convertControllerToAI 異常:`, err);
              notifyRoomFault(previousRoom);
            }
          }
          if (previousRoom.hostId === playerId) {
            previousRoom.hostId = previousRoom.members.keys().next().value || null;
          }
          if (previousRoom.engine?.isFaulted) {
            notifyRoomFault(previousRoom);
          } else if (!tryAdvanceVote(previousRoom)) {
            if (previousRoom.engine) broadcastGameState(previousRoom, previousRoom.engine.consumeEvents());
            else broadcastLobbyState(previousRoom);
          }
          removeRoomIfEmpty(previousRoom);
          currentRoom = null;
        }

        if (!targetRoom) {
          targetRoom = createRoom(roomId, playerId);
          rooms.set(roomId, targetRoom);
        }
        currentRoom = targetRoom;
        if (!currentRoom.hostId) currentRoom.hostId = playerId;

        const resume = createResumeToken();
        currentRoom.members.set(playerId, {
          id: playerId, name: playerName, ws, resumeTokenHash: resume.hash,
        });
        touchRoom(currentRoom);
        sendJson(ws, {
          type: 'JOINED',
          roomId,
          playerId,
          name: playerName,
          isHost: currentRoom.hostId === playerId,
          resumeToken: resume.token,
        });
        console.log(`[Room ${roomId}] ${playerName} (${playerId}) 加入，人數: ${currentRoom.members.size}`);
        if (currentRoom.engine && !currentRoom.engine.isFaulted) broadcastGameState(currentRoom);
        else broadcastLobbyState(currentRoom);
        break;
      }

      case 'RESUME_ROOM': {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.trim().toUpperCase() : '';
        const token = typeof msg.token === 'string' ? msg.token : '';
        const room = rooms.get(roomId);
        if (!validRoomId(roomId) || !room || token.length < 32 || token.length > 128) {
          sendJson(ws, { type: 'RESUME_FAILED', code: 'INVALID_RESUME', message: '恢復憑證無效或已失效' });
          return;
        }
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const reservation = room.disconnected.get(tokenHash);
        if (!reservation || reservation.expiresAt <= Date.now()) {
          sendJson(ws, { type: 'RESUME_FAILED', code: 'RESUME_EXPIRED', message: '席位恢復期限已屆滿' });
          return;
        }
        if (currentRoom) {
          sendJson(ws, { type: 'ERROR', code: 'ALREADY_IN_ROOM', message: '目前連線已加入其他房間' });
          return;
        }
        if (room.engine?.isFaulted) {
          sendJson(ws, { type: 'RESUME_FAILED', code: 'ENGINE_FAULTED', message: '原房間對局發生異常已鎖定，請重新加入或由房主重開' });
          return;
        }
        room.disconnected.delete(tokenHash);
        let restored = true;
        if (room.engine && reservation.seatId) {
          try {
            restored = room.engine.restoreControllerFromAI(playerId, reservation.seatId);
          } catch (err) {
            console.error(`[Room ${room.id}] restoreControllerFromAI 發生異常:`, err);
            notifyRoomFault(room);
            sendJson(ws, { type: 'RESUME_FAILED', code: 'ENGINE_FAULTED', message: '原房間對局發生異常已鎖定' });
            return;
          }
        }
        if (!restored) {
          room.disconnected.set(tokenHash, reservation);
          sendJson(ws, { type: 'RESUME_FAILED', code: 'SEAT_RESTORE_FAILED', message: '原席位目前無法恢復' });
          return;
        }
        clearTimeout(reservation.timer);
        const nextToken = createResumeToken();
        room.members.set(playerId, {
          id: playerId, name: reservation.name, ws, resumeTokenHash: nextToken.hash,
        });
        if (!room.hostId) room.hostId = playerId;
        currentRoom = room;
        touchRoom(currentRoom);
        sendJson(ws, {
          type: 'RESUMED',
          roomId,
          playerId,
          seatId: reservation.seatId,
          name: reservation.name,
          isHost: room.hostId === playerId,
          resumeToken: nextToken.token,
        });
        if (room.engine) broadcastGameState(room, room.engine.consumeEvents());
        else broadcastLobbyState(room);
        break;
      }

      case 'LEAVE_ROOM': {
        if (currentRoom) {
          const room = currentRoom;
          room.members.delete(playerId);
          room.votes.delete(playerId);
          if (room.engine && !room.engine.isFaulted) {
            try {
              room.engine.convertControllerToAI(playerId);
            } catch (err) {
              console.error(`[Room ${room.id}] LEAVE_ROOM convertControllerToAI 異常:`, err);
              notifyRoomFault(room);
            }
          }
          if (room.hostId === playerId) {
            room.hostId = room.members.keys().next().value || null;
          }
          currentRoom = null;
          if (room.engine?.isFaulted) {
            notifyRoomFault(room);
          } else if (!tryAdvanceVote(room)) {
            if (room.engine) broadcastGameState(room, room.engine.consumeEvents());
            else broadcastLobbyState(room);
          }
          removeRoomIfEmpty(room);
        }
        sendJson(ws, { type: 'LEFT_ROOM' });
        break;
      }

      case 'START_GAME': {
        if (!currentRoom) {
          sendJson(ws, { type: 'ERROR', code: 'NO_ROOM', message: '尚未加入房間' });
          return;
        }
        if (currentRoom.hostId !== playerId) {
          sendJson(ws, { type: 'ERROR', code: 'NOT_HOST', message: '只有房主可以開始對局' });
          return;
        }
        if (currentRoom.engine && !currentRoom.engine.gs.gameEnded && !currentRoom.engine.isFaulted) {
          sendJson(ws, { type: 'ERROR', code: 'GAME_IN_PROGRESS', message: '對局進行中，無法重新開始' });
          return;
        }
        const mode = normalizeGameMode(msg.mode || '5P');
        const enableAbilities = msg.enableAbilities !== undefined ? Boolean(msg.enableAbilities) : true;
        const aiDifficulty = msg.aiDifficulty === 'easy' ? 'easy' : 'normal';
        const seed = Number.isInteger(msg.seed) ? msg.seed : null;

        const humanPlayers = Array.from(currentRoom.members.values()).map((m) => ({
          controllerId: m.id,
          name: m.name,
        }));

        try {
          currentRoom.lastBroadcastStateVersion = 0;
          currentRoom.faultNotified = false;
          currentRoom.votes.clear();
          currentRoom.engine = new HeadlessGameEngine({
            mode,
            enableAbilities,
            aiDifficulty,
            seed,
            humanPlayers,
          });
          const events = currentRoom.engine.consumeEvents();
          touchRoom(currentRoom);
          console.log(`[Room ${currentRoom.id}] 開始對局 mode=${mode} 人類=${humanPlayers.length} 補AI=${currentRoom.engine.gs.players.length - humanPlayers.length}`);
          broadcastGameState(currentRoom, events);
        } catch (err) {
          console.error('[START_GAME] 初始化失敗:', err);
          sendJson(ws, { type: 'ERROR', code: 'START_FAILED', message: err.message });
        }
        break;
      }

      case 'PLAY_MINUTE_CARD': {
        if (!currentRoom || !currentRoom.engine) {
          sendJson(ws, { type: 'ERROR', code: 'NOT_PLAYING', message: '房間尚未開始對局，請先送出 START_GAME' });
          return;
        }
        if (currentRoom.engine.isFaulted) {
          sendJson(ws, { type: 'ERROR', code: 'ENGINE_FAULTED', message: '對局發生內部異常，已停止同步並鎖定目前對局，請由房主重新開始' });
          return;
        }
        let res;
        try {
          res = currentRoom.engine.playMinuteCard(playerId, msg);
        } catch (err) {
          console.error(`[Room ${currentRoom.id}] playMinuteCard 異常:`, err);
          notifyRoomFault(currentRoom);
          return;
        }
        if (!res.ok) {
          if (res.code === 'ENGINE_FAULTED') notifyRoomFault(currentRoom);
          sendJson(ws, { type: 'ERROR', code: res.code || 'INVALID_ACTION', message: res.message });
          return;
        }
        const events = currentRoom.engine.consumeEvents();
        touchRoom(currentRoom);
        broadcastGameState(currentRoom, events);
        break;
      }

      case 'PICK_HOUR_CARD': {
        if (!currentRoom || !currentRoom.engine) {
          sendJson(ws, { type: 'ERROR', code: 'NOT_PLAYING', message: '房間尚未開始對局' });
          return;
        }
        if (currentRoom.engine.isFaulted) {
          sendJson(ws, { type: 'ERROR', code: 'ENGINE_FAULTED', message: '對局發生內部異常，已停止同步並鎖定目前對局，請由房主重新開始' });
          return;
        }
        let res;
        try {
          res = currentRoom.engine.pickHourCard(playerId, msg.cardIndex);
        } catch (err) {
          console.error(`[Room ${currentRoom.id}] pickHourCard 異常:`, err);
          notifyRoomFault(currentRoom);
          return;
        }
        if (!res.ok) {
          if (res.code === 'ENGINE_FAULTED') notifyRoomFault(currentRoom);
          sendJson(ws, { type: 'ERROR', code: res.code || 'INVALID_ACTION', message: res.message });
          return;
        }
        const events = currentRoom.engine.consumeEvents();
        touchRoom(currentRoom);
        broadcastGameState(currentRoom, events);
        break;
      }

      case 'USE_ABILITY': {
        if (!currentRoom || !currentRoom.engine) {
          sendJson(ws, { type: 'ERROR', code: 'NOT_PLAYING', message: '房間尚未開始對局' });
          return;
        }
        if (currentRoom.engine.isFaulted) {
          sendJson(ws, { type: 'ERROR', code: 'ENGINE_FAULTED', message: '對局發生內部異常，已停止同步並鎖定目前對局，請由房主重新開始' });
          return;
        }
        let res;
        try {
          res = currentRoom.engine.useAbility(playerId, msg);
        } catch (err) {
          console.error(`[Room ${currentRoom.id}] useAbility 異常:`, err);
          notifyRoomFault(currentRoom);
          return;
        }
        if (!res.ok) {
          if (res.code === 'ENGINE_FAULTED') notifyRoomFault(currentRoom);
          sendJson(ws, { type: 'ERROR', code: res.code || 'INVALID_ACTION', message: res.message });
          return;
        }
        const events = currentRoom.engine.consumeEvents();
        touchRoom(currentRoom);
        broadcastGameState(currentRoom, events);
        break;
      }

      case 'NEXT_ROUND': {
        if (!currentRoom || !currentRoom.engine) {
          sendJson(ws, { type: 'ERROR', code: 'NOT_PLAYING', message: '房間尚未開始對局' });
          return;
        }
        if (currentRoom.engine.isFaulted) {
          sendJson(ws, { type: 'ERROR', code: 'ENGINE_FAULTED', message: '對局發生內部異常，已停止同步並鎖定目前對局，請由房主重新開始' });
          return;
        }
        if (currentRoom.engine.getPendingAction().type !== 'NEXT_ROUND') {
          sendJson(ws, { type: 'ERROR', code: 'INVALID_ACTION', message: '目前仍有未完成的操作，不能投票推進' });
          return;
        }
        if (!currentRoom.engine.getSeatIdByController(playerId)) {
          sendJson(ws, { type: 'ERROR', code: 'NOT_ELIGIBLE', message: '只有目前在線的真人玩家可以投票' });
          return;
        }
        if (msg.withdraw === true) currentRoom.votes.delete(playerId);
        else currentRoom.votes.add(playerId);
        touchRoom(currentRoom);

        const snapshot = getVoteSnapshot(currentRoom, playerId);
        if (!tryAdvanceVote(currentRoom) && !currentRoom.engine.isFaulted) broadcastGameState(currentRoom);
        else if (snapshot.required === 0) currentRoom.votes.clear();
        break;
      }

      case 'SEND_EMOTE': {
        if (!currentRoom) {
          sendJson(ws, { type: 'ERROR', code: 'NO_ROOM', message: '尚未加入房間' });
          return;
        }
        const emoteId = String(msg.emoteId || '').trim();
        if (!ALLOWED_EMOTE_IDS.has(emoteId)) {
          sendJson(ws, { type: 'ERROR', code: 'INVALID_EMOTE', message: '無效的表情符號識別碼' });
          return;
        }
        const now = Date.now();
        if (now - lastEmoteAt < EMOTE_COOLDOWN_MS) {
          return;
        }
        lastEmoteAt = now;
        touchRoom(currentRoom);

        const member = currentRoom.members.get(playerId);
        let senderName = member?.name || playerId;
        let seatId = null;
        if (currentRoom.engine?.gs?.players) {
          const seat = currentRoom.engine.gs.players.find((p) => p.controllerId === playerId);
          if (seat) {
            seatId = seat.id;
            if (seat.name) senderName = seat.name;
          }
        }

        const payload = {
          type: 'EMOTE_BROADCAST',
          playerId,
          seatId,
          senderName,
          emoteId,
          sentAt: now,
        };
        for (const m of currentRoom.members.values()) {
          sendJson(m.ws, payload);
        }
        break;
      }

      default:
        sendJson(ws, { type: 'ERROR', code: 'UNKNOWN_TYPE', message: `未知指令: ${msg.type}` });
    }
  });

  ws.on('close', () => {
    activeConnections = Math.max(0, activeConnections - 1);
    console.log(`[WS] 玩家離線: ${playerId}`);
    if (!currentRoom || currentRoom.isClosed) {
      currentRoom = null;
      return;
    }

    const room = currentRoom;
    const member = room.members.get(playerId);
    room.members.delete(playerId);
    room.votes.delete(playerId);
    const seatId = room.engine ? room.engine.getSeatIdByController(playerId) : null;
    if (room.engine && !room.engine.isFaulted) {
      try {
        room.engine.convertControllerToAI(playerId);
      } catch (err) {
        console.error(`[Room ${room.id}] ws.close convertControllerToAI 異常:`, err);
        notifyRoomFault(room);
      }
    }

    if (member?.resumeTokenHash) {
      const reservation = {
        seatId,
        oldPlayerId: playerId,
        name: member.name,
        expiresAt: Date.now() + RESUME_GRACE_MS,
        timer: null,
      };
      reservation.timer = setTimeout(() => {
        const existing = room.disconnected.get(member.resumeTokenHash);
        if (existing !== reservation) return;
        room.disconnected.delete(member.resumeTokenHash);
        removeRoomIfEmpty(room);
        if (room.members.size > 0) {
          if (room.engine) broadcastGameState(room);
          else broadcastLobbyState(room);
        }
      }, RESUME_GRACE_MS);
      room.disconnected.set(member.resumeTokenHash, reservation);
    }

    if (room.hostId === playerId) {
      room.hostId = room.members.keys().next().value || null;
    }
    if (room.engine?.isFaulted) {
      notifyRoomFault(room);
    } else if (!tryAdvanceVote(room)) {
      if (room.engine) broadcastGameState(room, room.engine.consumeEvents());
      else broadcastLobbyState(room);
    }
    currentRoom = null;
  });
});

const heartbeat = setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
  for (const [roomId, room] of rooms.entries()) {
    const isIdleReclaimable = !room.engine || Boolean(room.engine.gs && room.engine.gs.gameEnded) || Boolean(room.engine.isFaulted);
    if (!isIdleReclaimable) continue;
    if (now - (room.lastActivityAt || 0) <= ROOM_IDLE_TTL_MS) continue;
    room.isClosed = true;
    for (const reservation of room.disconnected.values()) {
      clearTimeout(reservation.timer);
    }
    room.disconnected.clear();
    const members = Array.from(room.members.values());
    room.members.clear();
    room.votes.clear();
    rooms.delete(roomId);
    for (const m of members) {
      sendJson(m.ws, { type: 'ERROR', code: 'ROOM_EXPIRED', message: '房間閒置過久已自動關閉' });
      try { m.ws.close(1000, 'Room expired'); } catch (_) {}
    }
  }
}, 30000);
heartbeat.unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`《蝕入記憶》權威多人伺服器已啟動：ws://0.0.0.0:${PORT}`);
});
