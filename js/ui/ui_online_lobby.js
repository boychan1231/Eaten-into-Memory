// js/ui/ui_online_lobby.js — 網頁版「開始新遊戲」內嵌線上多人對戰大廳與跨平台實戰面板
(function () {
    const DEFAULT_SERVER_URL = 'wss://eaten-into-memory-server-952146793317.asia-east1.run.app';

    const STORAGE_KEYS = {
        SERVER_URL: 'eaten_online_server_url',
        PLAYER_NAME: 'eaten_online_player_name',
        ROOM_ID: 'eaten_online_room_id',
        RESUME_TOKEN: 'eaten_online_resume_token',
    };

    const state = {
        ws: null,
        playerId: '',
        roomId: '',
        isConnected: false,
        latestState: null,
        recentLogs: [],
        lastEmoteSentAt: 0,
        resumeToken: '',
        retryTimer: null,
        isPlayingMinuteClash: false,
        lastClashKey: '',
        lastMinuteChoices: null,
        lastMinuteChoicesTurnKey: '',
        pendingAngelOpenBidAck: false,
        lastAngelOpenBidKey: '',
        pendingOnlineRevealEvent: null,
        currentMatchId: '',
        currentRoomSyncId: '',
        highestReceivedStateVersion: null,
        lastAppliedStateVersion: null,
        lastReplayedEventId: 0,
        awaitingResumeBaseline: false,
        isClashDeferring: false,
        pendingFinalState: null,
        pendingFinalStateVersion: null,
        pendingFinalEventThroughId: null,
        pendingEventQueue: [],
        pendingEventIdSet: new Set(),
        replayGeneration: 0,
        lastShownRoundReadyKey: '',
        lastGapReport: null,
    };

    const EMOTE_COOLDOWN_MS = 1200;
    const ONLINE_EMOTES = [
        { id: 'smile', glyph: String.fromCodePoint(0x1F604), zh: '微笑', en: 'Smile' },
        { id: 'smirk', glyph: String.fromCodePoint(0x1F60F), zh: '得意', en: 'Smirk' },
        { id: 'shock', glyph: String.fromCodePoint(0x1F631), zh: '驚訝', en: 'Shocked' },
        { id: 'think', glyph: String.fromCodePoint(0x1F914), zh: '思考', en: 'Hmm...' },
        { id: 'thumbsup', glyph: String.fromCodePoint(0x1F44D), zh: '讚！', en: 'Nice!' },
        { id: 'plead', glyph: String.fromCodePoint(0x1F64F), zh: '手下留情', en: 'Mercy!' },
        { id: 'evil', glyph: String.fromCodePoint(0x1F608), zh: '小心喔', en: 'Watch out!' },
        { id: 'hurry', glyph: String.fromCodePoint(0x231B), zh: '快一點', en: 'Hurry!' },
    ];

    function hideRoundReadyModal() {
        const overlay = $('round-ready-overlay');
        if (!overlay) return;
        if (typeof window !== 'undefined' && typeof window.closeModal === 'function') {
            window.closeModal(overlay);
        } else if (overlay.classList && typeof overlay.classList.add === 'function') {
            overlay.classList.add('hidden');
        }
    }

    function resetOnlineMinuteClash(clearOverlay = true, resetKey = false) {
        const wasPlaying = Boolean(state.isPlayingMinuteClash);
        state.isPlayingMinuteClash = false;
        state.lastMinuteChoices = null;
        state.lastMinuteChoicesTurnKey = '';
        state.pendingAngelOpenBidAck = false;
        state.pendingOnlineRevealEvent = null;
        if (resetKey) {
            state.lastClashKey = '';
            state.lastAngelOpenBidKey = '';
        }
        if (clearOverlay && wasPlaying && window.AnimationController && typeof window.AnimationController.killAll === 'function') {
            window.AnimationController.killAll();
        }
    }

    function resetSyncState(mode = 'full') {
        const isFull = mode === 'full';
        state.replayGeneration += 1;
        state.isClashDeferring = false;
        state.pendingFinalState = null;
        state.pendingFinalStateVersion = null;
        state.pendingFinalEventThroughId = null;
        state.pendingEventQueue = [];
        state.pendingEventIdSet.clear();
        state.highestReceivedStateVersion = null;
        state.lastAppliedStateVersion = null;
        resetOnlineMinuteClash(true, isFull);
        hideRoundReadyModal();

        if (isFull) {
            state.currentMatchId = '';
            state.currentRoomSyncId = '';
            state.lastReplayedEventId = 0;
            state.awaitingResumeBaseline = false;
            state.lastShownRoundReadyKey = '';
            state.lastGapReport = null;
            if (typeof window !== 'undefined' && typeof window.resetPlayerStatsTracking === 'function') {
                window.resetPlayerStatsTracking();
            }
        } else {
            // RESUMED 同場重連：保留整場對局的 lastReplayedEventId 與 lastShownRoundReadyKey，防止重播舊事件或重開結算視窗
            state.awaitingResumeBaseline = true;
        }
    }

    function getEmoteLabel(emote) {
        if (!emote) return '';
        const lang = window.i18n && typeof window.i18n.getLanguage === 'function' ? window.i18n.getLanguage() : 'zh-TW';
        return lang === 'en-US' ? emote.en : emote.zh;
    }

    function $(id) {
        return document.getElementById(id);
    }

    function normalizeWsUrl(raw) {
        let trimmed = String(raw || '').trim().replace(/\/+$/, '');
        if (!trimmed) return DEFAULT_SERVER_URL;
        if (/^https:\/\//i.test(trimmed)) return trimmed.replace(/^https:\/\//i, 'wss://');
        if (/^http:\/\//i.test(trimmed)) return trimmed.replace(/^http:\/\//i, 'ws://');
        if (!/^wss?:\/\//i.test(trimmed)) return 'wss://' + trimmed;
        return trimmed;
    }

    function wsToHttpBase(wsUrl) {
        return normalizeWsUrl(wsUrl)
            .replace(/^wss:\/\//i, 'https://')
            .replace(/^ws:\/\//i, 'http://');
    }

    function clearRetryTimer() {
        if (state.retryTimer) {
            clearTimeout(state.retryTimer);
            state.retryTimer = null;
        }
    }

    function randomRoomCode() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let code = '';
        for (let i = 0; i < 4; i++) {
            code += chars[Math.floor(Math.random() * chars.length)];
        }
        return code;
    }

    function setStatus(text, isError = false) {
        const el = $('online-lobby-status');
        if (!el) return;
        el.textContent = text;
        el.classList.toggle('is-error', Boolean(isError));
    }

    function appendLog(line) {
        if (!line) return;
        state.recentLogs.unshift(line);
        if (state.recentLogs.length > 6) state.recentLogs.length = 6;
    }

    function sendJson(payload) {
        if (state.ws && state.ws.readyState === WebSocket.OPEN) {
            const outgoing = { ...payload };
            if (outgoing.type === 'NEXT_ROUND' && outgoing.withdraw === undefined && state.latestState?.nextRoundVote?.votedByMe) outgoing.withdraw = true;
            state.ws.send(JSON.stringify(outgoing));
            return true;
        }
        setStatus('尚未連線至伺服器，請先快速配對或加入房間。', true);
        return false;
    }

    function updateConnectionButtons() {
        const connectBtn = $('online-connect-btn');
        const disconnectBtn = $('online-disconnect-btn');
        if (connectBtn) {
            connectBtn.textContent = state.isConnected ? '切換指定房' : '建立 / 加入指定房';
        }
        if (disconnectBtn) {
            disconnectBtn.classList.toggle('is-hidden', !state.isConnected);
        }
    }

    function renderPublicRooms(rooms) {
        const container = $('online-public-rooms');
        if (!container) return;
        container.innerHTML = '';

        if (!Array.isArray(rooms) || rooms.length === 0) {
            const empty = document.createElement('span');
            empty.className = 'online-public-empty';
            empty.textContent = '目前尚無等待中的公開房，可直接按「一鍵快速配對」自動開房。';
            container.appendChild(empty);
            return;
        }

        rooms.forEach((r) => {
            const item = document.createElement('div');
            item.className = 'online-public-room-item';

            const info = document.createElement('span');
            info.textContent = `房號 ${r.roomId} · 房主 ${r.hostName} (${r.playerCount}/${r.maxPlayers} 人)`;
            item.appendChild(info);

            const joinBtn = document.createElement('button');
            joinBtn.type = 'button';
            joinBtn.className = 'selection-btn';
            joinBtn.textContent = '直接加入';
            joinBtn.addEventListener('click', () => {
                const roomInput = $('online-room-id');
                if (roomInput) roomInput.value = r.roomId;
                connectAndJoin();
            });
            item.appendChild(joinBtn);
            container.appendChild(item);
        });
    }

    async function wakeUpAndRefreshRooms() {
        const urlInput = $('online-server-url');
        const wsUrl = normalizeWsUrl(urlInput ? urlInput.value : DEFAULT_SERVER_URL);
        const httpBase = wsToHttpBase(wsUrl);
        const container = $('online-public-rooms');

        if (container) {
            container.textContent = '正在自動喚醒雲端伺服器並查詢公開房間...';
        }

        try {
            const resp = await fetch(`${httpBase}/rooms`, { method: 'GET' });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const data = await resp.json();
            renderPublicRooms(data.rooms || []);
            if (!state.isConnected) {
                setStatus('雲端伺服器已就緒！可直接按「一鍵快速配對」或加入公開房。');
            }
        } catch {
            if (container) {
                container.textContent = '尚無法取得公開房列表（若伺服器剛休眠，按「一鍵快速配對」會自動喚醒並重試）。';
            }
        }
    }

    function disconnect() {
        clearRetryTimer();
        if (state.ws) {
            try { state.ws.close(); } catch (_) {}
            state.ws = null;
        }
        if (typeof window !== 'undefined' && (!window.globalGameState || window.globalGameState.isOnlineMatch)) {
            window.__HUMAN_PLAYER_ID_OVERRIDE = null;
            if (typeof window.setHumanPlayerId === 'function') {
                const defaultId = (window.GAME_CONFIG && window.GAME_CONFIG.defaultHumanId) || 'SM_1';
                window.setHumanPlayerId(defaultId);
            }
        }
        resetSyncState('full');
        state.isConnected = false;
        state.latestState = null;
        state.recentLogs = [];
        updateConnectionButtons();

        const roomPanel = $('online-room-panel');
        const matchPanel = $('online-match-panel');
        if (roomPanel) roomPanel.classList.add('is-hidden');
        if (matchPanel) matchPanel.classList.add('is-hidden');
        setStatus('已中斷連線。');
        wakeUpAndRefreshRooms();
    }

    function connectWithCommand(modeType, retryCount = 0) {
        clearRetryTimer();
        const urlInput = $('online-server-url');
        const nameInput = $('online-player-name');
        const roomInput = $('online-room-id');

        const wsUrl = normalizeWsUrl(urlInput ? urlInput.value : '');
        const playerName = String(nameInput ? nameInput.value : '').trim() || ('玩家_' + (Math.floor(Math.random() * 900) + 100));
        const roomId = String(roomInput ? roomInput.value : '').trim().toUpperCase() || 'TEST01';

        if (urlInput) urlInput.value = wsUrl;
        if (nameInput) nameInput.value = playerName;
        if (roomInput) roomInput.value = roomId;

        try {
            localStorage.setItem(STORAGE_KEYS.SERVER_URL, wsUrl);
            localStorage.setItem(STORAGE_KEYS.PLAYER_NAME, playerName);
            localStorage.setItem(STORAGE_KEYS.ROOM_ID, roomId);
        } catch (_) {}

        const sendInitialCommand = () => {
            if (modeType === 'QUICK_MATCH') {
                setStatus('連線成功，正在自動快速配對房間...');
                sendJson({ type: 'QUICK_MATCH', name: playerName });
            } else if (state.resumeToken && state.roomId === roomId) {
                setStatus(`連線成功，正在恢復房間 ${roomId} ...`);
                sendJson({ type: 'RESUME_ROOM', roomId, token: state.resumeToken });
            } else {
                setStatus(`連線成功，正在加入房間 ${roomId} ...`);
                sendJson({ type: 'JOIN_ROOM', roomId, name: playerName });
            }
        };

        if (state.ws && state.ws.readyState === WebSocket.OPEN && state.ws.url === wsUrl) {
            sendInitialCommand();
            return;
        }

        if (state.ws) {
            try { state.ws.close(); } catch (_) {}
            state.ws = null;
        }

        if (modeType !== 'QUICK_MATCH') state.roomId = roomId;
        const retryNote = retryCount > 0 ? `（自動重連 ${retryCount}/2）` : '';
        setStatus(`正在連線並喚醒伺服器 ${wsUrl} ...${retryNote}`);

        let ws;
        try {
            ws = new WebSocket(wsUrl);
        } catch (err) {
            setStatus(`無法建立連線：${err.message || wsUrl}`, true);
            return;
        }

        let opened = false;
        state.ws = ws;
        ws.addEventListener('open', () => {
            if (state.ws !== ws) return;
            opened = true;
            state.isConnected = true;
            updateConnectionButtons();
            sendInitialCommand();
        });

        ws.addEventListener('message', (ev) => {
            if (state.ws !== ws) return;
            let msg;
            try {
                msg = JSON.parse(ev.data);
            } catch {
                return;
            }
            handleServerMessage(msg);
        });

        ws.addEventListener('error', () => {
            if (state.ws !== ws) return;
            if (!opened && retryCount < 2) {
                setStatus(`雲端伺服器冷啟動喚醒中，1.5 秒後自動重試 (${retryCount + 1}/2)...`);
            } else {
                setStatus('連線發生錯誤，請確認伺服器網址為 ws:// 或 wss://。', true);
            }
        });

        ws.addEventListener('close', () => {
            if (state.ws !== ws) return;
            state.isConnected = false;
            state.ws = null;
            updateConnectionButtons();
            if (!opened && retryCount < 2) {
                state.retryTimer = setTimeout(() => {
                    connectWithCommand(modeType, retryCount + 1);
                }, 1500);
                return;
            }
            if (opened) {
                setStatus('與伺服器連線已關閉。', false);
            }
        });
    }

    function connectAndJoin() {
        connectWithCommand('JOIN_ROOM', 0);
    }

    function quickMatch() {
        connectWithCommand('QUICK_MATCH', 0);
    }

    function handleServerMessage(msg) {
        if (!msg || typeof msg !== 'object') return;
        switch (msg.type) {
            case 'WELCOME':
                state.playerId = String(msg.playerId || '');
                break;
            case 'JOINED': {
                const nextRoomId = String(msg.roomId || '');
                if (!state.currentRoomSyncId || nextRoomId !== state.currentRoomSyncId) {
                    resetSyncState('full');
                }
                state.roomId = nextRoomId;
                state.currentRoomSyncId = nextRoomId;
                state.resumeToken = String(msg.resumeToken || '');
                const roomInput = $('online-room-id');
                if (roomInput && state.roomId) roomInput.value = state.roomId;
                try {
                    localStorage.setItem(STORAGE_KEYS.ROOM_ID, state.roomId);
                    localStorage.setItem(STORAGE_KEYS.RESUME_TOKEN, state.resumeToken);
                } catch (_) {}
                setStatus(`已加入房間 ${state.roomId}（身分：${msg.name || ''}）`);
                break;
            }
            case 'LEFT_ROOM':
                resetSyncState('full');
                state.latestState = null;
                setStatus('已離開房間。');
                break;
            case 'ROOM_LIST':
                renderPublicRooms(msg.rooms || []);
                break;
            case 'RESUMED': {
                const nextRoomId = String(msg.roomId || '');
                if (state.currentRoomSyncId && nextRoomId !== state.currentRoomSyncId) {
                    resetSyncState('full');
                } else {
                    resetSyncState('resume');
                }
                state.roomId = nextRoomId;
                state.currentRoomSyncId = nextRoomId;
                state.playerId = String(msg.playerId || state.playerId);
                state.resumeToken = String(msg.resumeToken || '');
                try { localStorage.setItem(STORAGE_KEYS.RESUME_TOKEN, state.resumeToken); } catch (_) {}
                setStatus(`已恢復房間 ${state.roomId} 的原席位`);
                break;
            }
            case 'RESUME_FAILED':
                state.resumeToken = '';
                try { localStorage.removeItem(STORAGE_KEYS.RESUME_TOKEN); } catch (_) {}
                setStatus('原席位已無法恢復，正在以新席位加入房間。');
                sendJson({
                    type: 'JOIN_ROOM',
                    roomId: String($('online-room-id')?.value || state.roomId).trim().toUpperCase(),
                    name: String($('online-player-name')?.value || '玩家').trim()
                });
                break;
            case 'GAME_STATE':
                handleIncomingGameState(msg);
                break;
            case 'EMOTE_BROADCAST':
                showOnlineEmoteBubble(msg);
                break;
            case 'ERROR':
                setStatus(`伺服器訊息：${msg.message || '操作無效'}`, true);
                break;
            default:
                break;
        }
    }

    function sortReplayEvents(events) {
        if (!Array.isArray(events)) return [];
        return events
            .filter((ev) => ev && typeof ev === 'object' && ev.type)
            .map((ev, idx) => ({ ev, idx, hasId: Number.isFinite(ev.eventId) }))
            .sort((a, b) => {
                if (a.hasId && b.hasId) return a.ev.eventId - b.ev.eventId;
                if (a.hasId !== b.hasId) return a.hasId ? -1 : 1;
                return a.idx - b.idx;
            })
            .map((entry) => entry.ev);
    }

    function enqueueReplayEvents(events) {
        if (!Array.isArray(events) || events.length === 0) return;
        events.forEach((ev) => {
            if (!ev || typeof ev !== 'object' || !ev.type) return;
            if (Number.isFinite(ev.eventId)) {
                if (ev.eventId <= state.lastReplayedEventId) return;
                if (state.pendingEventIdSet.has(ev.eventId)) return;
                state.pendingEventIdSet.add(ev.eventId);
                state.pendingEventQueue.push(ev);
            } else {
                state.pendingEventQueue.push(ev);
            }
        });
        state.pendingEventQueue = sortReplayEvents(state.pendingEventQueue);
    }

    function detectEventGap(events, targetThroughId, baselineW) {
        if (!Number.isFinite(targetThroughId) || targetThroughId <= baselineW) {
            return { hasGap: false, expected: baselineW + 1, firstReceived: null, targetThroughId: targetThroughId ?? null };
        }
        const numbered = (Array.isArray(events) ? events : [])
            .filter((ev) => Number.isFinite(ev?.eventId) && ev.eventId > baselineW && ev.eventId <= targetThroughId)
            .sort((a, b) => a.eventId - b.eventId);
        let expected = baselineW + 1;
        if (numbered.length === 0) {
            return { hasGap: true, expected, firstReceived: null, targetThroughId };
        }
        if (numbered[0].eventId > expected) {
            return { hasGap: true, expected, firstReceived: numbered[0].eventId, targetThroughId };
        }
        for (let i = 0; i < numbered.length; i++) {
            const id = numbered[i].eventId;
            if (id < expected) continue;
            if (id > expected) {
                return { hasGap: true, expected, firstReceived: id, targetThroughId };
            }
            expected = id + 1;
        }
        if (expected <= targetThroughId) {
            return { hasGap: true, expected, firstReceived: null, targetThroughId };
        }
        return { hasGap: false, expected, firstReceived: numbered[0].eventId, targetThroughId };
    }

    function getNumericVersion(msg, rawState) {
        if (Number.isFinite(msg?.stateVersion)) return msg.stateVersion;
        if (Number.isFinite(rawState?.stateVersion)) return rawState.stateVersion;
        return null;
    }

    function getNumericEventThroughId(msg, rawState) {
        if (Number.isFinite(msg?.eventThroughId)) return msg.eventThroughId;
        if (Number.isFinite(rawState?.eventThroughId)) return rawState.eventThroughId;
        return null;
    }

    function buildClashTimingOpts(targetGs) {
        const cfg = (typeof window !== 'undefined' && window.UI_CONFIG && window.UI_CONFIG.MINUTE_CLASH_TIMING)
            ? window.UI_CONFIG.MINUTE_CLASH_TIMING
            : null;
        if (!cfg) return undefined;
        const spec = (typeof window !== 'undefined' && typeof window.evaluateTurnControlState === 'function')
            ? window.evaluateTurnControlState(targetGs).spectator
            : ((typeof window !== 'undefined' && typeof window.getHumanSpectatorStatus === 'function')
                ? window.getHumanSpectatorStatus(targetGs)
                : null);
        return (spec && spec.canAccelerate && cfg.spectator) ? cfg.spectator : (cfg.normal || undefined);
    }

    function buildClashPayload(ev, refState) {
        if (!ev || ev.type !== 'REVEAL_BIDS' || !Array.isArray(ev.bids) || ev.bids.length === 0) return null;
        if (!refState || refState.gameEnded) return null;

        const players = Array.isArray(refState.players) ? refState.players : [];
        const sortedChoices = ev.bids
            .filter((b) => b && typeof b.value === 'number')
            .map((b) => {
                const pid = b.seatId || b.playerId;
                const pObj = players.find((p) => p.id === pid);
                return {
                    playerId: pid,
                    playerName: b.name || (pObj ? pObj.name : pid),
                    card: {
                        value: b.value,
                        gear: typeof b.gear === 'number' ? b.gear : 1,
                    },
                    roleType: pObj ? (pObj.roleCard || pObj.type) : '時魔',
                };
            })
            .sort((a, b) => b.card.value - a.card.value);

        if (sortedChoices.length === 0) return null;

        const roomKey = refState.onlineRoomId || refState.roomId || state.roomId || 'room';
        const roundNum = ev.gameRound != null ? ev.gameRound : refState.gameRound;
        const turnNum = ev.roundMarker != null ? ev.roundMarker : refState.roundMarker;
        const bidSig = sortedChoices.map((c) => `${c.playerId}=${c.card.value}`).join(',');
        const clashKey = `${roomKey}:${roundNum}:${turnNum}:${bidSig}`;
        const seatOrderMap = new Map(players.map((p, idx) => [p.id, idx]));
        const preSortChoices = sortedChoices.slice().sort((a, b) => {
            const ia = seatOrderMap.has(a.playerId) ? seatOrderMap.get(a.playerId) : 999;
            const ib = seatOrderMap.has(b.playerId) ? seatOrderMap.get(b.playerId) : 999;
            return ia - ib;
        });
        const turnKey = `${roundNum}-${turnNum}`;
        return { clashKey, preSortChoices, sortedChoices, turnKey };
    }

    function commitFinalOnlineState(rawState, commitVer) {
        if (!rawState) return null;
        if (commitVer !== null && state.lastAppliedStateVersion !== null && commitVer <= state.lastAppliedStateVersion) {
            return (typeof window !== 'undefined' && window.globalGameState) ? window.globalGameState : null;
        }
        const adapted = renderOnlineState(rawState);
        if (commitVer !== null) {
            state.lastAppliedStateVersion = commitVer;
        }
        return adapted;
    }

    function logToMain(line) {
        appendLog(line);
        if (typeof window !== 'undefined' && window.appLogger && typeof window.appLogger.log === 'function') {
            window.appLogger.log(`🌐 ${line}`);
        }
    }

    function openOnlineRoundReadyModal(ev, adaptedState) {
        if (!adaptedState || adaptedState.gameEnded) return;
        const pendingType = adaptedState.pendingAction?.type || adaptedState.pendingOnlineActionType;
        if (pendingType !== 'NEXT_ROUND' || adaptedState.gameRound !== ev.nextGameRound) return;
        if (!Array.isArray(adaptedState.lastRoundSummary) || adaptedState.lastRoundSummary.length === 0) return;

        const roomKey = adaptedState.onlineRoomId || state.roomId || 'room';
        const rrKey = `${roomKey}:${ev.completedGameRound}`;
        if (state.lastShownRoundReadyKey === rrKey) return;
        if (typeof window === 'undefined' || typeof window.showRoundReadyModal !== 'function') return;

        state.lastShownRoundReadyKey = rrKey;
        const titleText = (window.i18n && typeof window.i18n.t === 'function')
            ? window.i18n.t('ui.round_ready.title', { round: ev.completedGameRound })
            : `第 ${ev.completedGameRound} 局結束`;
        const subtitleText = (window.i18n && typeof window.i18n.t === 'function')
            ? window.i18n.t('ui.round_ready.subtitle', { nextRound: ev.nextGameRound })
            : `確認本局結算後，可投票進入第 ${ev.nextGameRound} 局`;

        let openingModal = true;
        window.showRoundReadyModal(titleText, subtitleText, () => {
            if (openingModal) return;
            const latest = state.latestState;
            const canVote = Boolean(
                state.isConnected &&
                state.ws &&
                latest &&
                latest.pendingAction?.type === 'NEXT_ROUND' &&
                window.globalGameState?.pendingOnlineActionType === 'NEXT_ROUND' &&
                latest.nextRoundVote &&
                latest.nextRoundVote.eligible > 0 &&
                latest.nextRoundVote.votedByMe !== true
            );
            if (canVote) {
                sendJson({ type: 'NEXT_ROUND', withdraw: false });
            }
        }, adaptedState);
        openingModal = false;
    }

    function replayEventBatch(events, adaptedState, opts = {}) {
        const sorted = sortReplayEvents(events);
        const isGapRecovery = Boolean(opts.isGapRecovery);
        const isResumeBaseline = Boolean(opts.isResumeBaseline);
        const skipRevealAnimation = Boolean(opts.skipRevealAnimation);
        const targetThroughId = Number.isFinite(opts.targetThroughId) ? opts.targetThroughId : null;
        const batchHasRoundEnded = sorted.some((e) => e.type === 'ROUND_ENDED');

        let angelOpenBidTriggered = false;
        let revealEventToPlay = null;
        let maxReplayedId = state.lastReplayedEventId;

        sorted.forEach((ev) => {
            if (Number.isFinite(ev.eventId)) {
                if (ev.eventId <= state.lastReplayedEventId) return;
                if (ev.eventId > maxReplayedId) maxReplayedId = ev.eventId;
            }

            switch (ev.type) {
                case 'PLAYER_BID_LOCKED': {
                    // 純資料紀錄：缺口後仍可按序補寫日誌
                    logToMain(`鎖定出牌：${ev.name || ev.seatId || ''}${ev.isSecondHand ? '（秒針雙牌）' : ''}`);
                    break;
                }
                case 'ABILITY_USED': {
                    // 純資料紀錄：缺口後仍可按序補寫日誌
                    logToMain(`異能發動：${ev.seatId || ''} (${ev.ability || ''})`);
                    break;
                }
                case 'REVEAL_BIDS': {
                    // 視覺狀態變更：缺口／重連後僅補文字日誌，禁止重播比牌動畫
                    const winner = ev.winner ? `${ev.winner.name} (${ev.winner.value})` : '-';
                    logToMain(`開牌結算：最高點 ${winner}`);
                    if (!isGapRecovery && !isResumeBaseline && !skipRevealAnimation && adaptedState && !adaptedState.gameEnded) {
                        revealEventToPlay = ev;
                    }
                    break;
                }
                case 'MOVE_TOKEN': {
                    // 視覺狀態變更：位置已由權威快照承載，僅記日誌
                    logToMain(`棋子移動：${ev.name || ev.seatId || ''} (${ev.from ?? '-'} → ${ev.to})`);
                    break;
                }
                case 'UPDATE_GP_MP': {
                    // 視覺狀態變更：同批次含 ROUND_ENDED 時忽略重置造成的失真差值
                    if (!batchHasRoundEnded) {
                        const gDelta = Number(ev.gearDelta || 0);
                        const mDelta = Number(ev.manaDelta || 0);
                        const gText = gDelta >= 0 ? `+${gDelta}` : `${gDelta}`;
                        const mText = mDelta >= 0 ? `+${mDelta}` : `${mDelta}`;
                        logToMain(`數值變動：${ev.name || ev.seatId || ''} (GP ${gText}, MP ${mText})`);
                    }
                    break;
                }
                case 'EATEN': {
                    // 視覺狀態變更：狀態已由快照 isEjected 呈現，僅補警報日誌
                    logToMain(`吞噬警報：${ev.name} 已遭到吞噬！`);
                    break;
                }
                case 'ANGEL_OPEN_BID': {
                    // 非狀態變更通知：缺口／重連後僅在與權威快照明牌一致時補播，絕不覆寫已清空之明牌
                    const bidVal = Number(ev.value);
                    const bidName = String(ev.name || ev.seatId || '天使');
                    if (!Number.isFinite(bidVal)) break;
                    if (isGapRecovery || isResumeBaseline) {
                        const isConsistent = Boolean(
                            adaptedState &&
                            !adaptedState.gameEnded &&
                            adaptedState.angelRevealedBid &&
                            Number(adaptedState.angelRevealedBid.value) === bidVal
                        );
                        if (isConsistent) {
                            logToMain(`天使明牌：${bidName} (${bidVal})`);
                        }
                    } else {
                        logToMain(`天使明牌：${bidName} (${bidVal})`);
                        if (adaptedState && !adaptedState.gameEnded && !adaptedState.angelRevealedBid) {
                            adaptedState.angelRevealedBid = {
                                playerId: ev.seatId || 'ANGEL',
                                playerName: bidName,
                                value: bidVal,
                            };
                            angelOpenBidTriggered = true;
                        }
                    }
                    break;
                }
                case 'ROUND_STARTED': {
                    // 非狀態變更通知：快照已推進至該局／回合時冪等關閉結算彈窗
                    logToMain(`第 ${ev.gameRound} 局第 ${ev.roundMarker} 回合開始`);
                    const canClose = !isGapRecovery || Boolean(
                        adaptedState && (
                            adaptedState.gameRound > ev.gameRound ||
                            (adaptedState.gameRound === ev.gameRound && adaptedState.roundMarker >= ev.roundMarker)
                        )
                    );
                    if (canClose) {
                        hideRoundReadyModal();
                    }
                    break;
                }
                case 'ROUND_ENDED': {
                    // 非狀態變更通知：需滿足 4 條件才安全開啟／補開局末結算彈窗
                    logToMain(`第 ${ev.completedGameRound} 局結束，進入第 ${ev.nextGameRound} 局`);
                    openOnlineRoundReadyModal(ev, adaptedState);
                    break;
                }
                case 'GAME_OVER': {
                    // 非狀態變更通知：終態確認時冪等關閉局末彈窗並記錄勝者
                    if (!adaptedState || adaptedState.gameEnded === true) {
                        hideRoundReadyModal();
                        logToMain(`對局結束！最終勝者：${(ev.winners || []).join(', ')}`);
                    }
                    break;
                }
                default:
                    break;
            }
        });

        if (angelOpenBidTriggered && adaptedState) {
            if (typeof window.updateUI === 'function') {
                window.updateUI(adaptedState);
            } else if (typeof updateUI === 'function') {
                updateUI(adaptedState);
            }
        }

        if (revealEventToPlay && adaptedState && !adaptedState.gameEnded) {
            triggerOnlineMinuteClash(revealEventToPlay, adaptedState);
        }

        const nextWatermark = Math.max(
            state.lastReplayedEventId,
            maxReplayedId,
            targetThroughId !== null ? targetThroughId : 0
        );
        state.lastReplayedEventId = nextWatermark;
    }

    function handleIncomingGameState(msg) {
        const rawState = msg.state || null;
        const incomingEvents = Array.isArray(msg.events) ? msg.events : [];
        if (!rawState) return;

        if (rawState.status === 'lobby') {
            resetSyncState('full');
            state.currentRoomSyncId = String(rawState.roomId || state.roomId || '');
            state.latestState = rawState;
            renderOnlineState(rawState);
            return;
        }

        // 先偵測新對局／換房，再套用雙版本水位閘門
        const incomingMatchId = rawState.matchId ? String(rawState.matchId) : '';
        const incomingRoomId = rawState.roomId ? String(rawState.roomId) : '';
        const isMatchChanged = Boolean(incomingMatchId && state.currentMatchId && incomingMatchId !== state.currentMatchId);
        const isRoomChanged = Boolean(incomingRoomId && state.currentRoomSyncId && incomingRoomId !== state.currentRoomSyncId);
        if (isMatchChanged || isRoomChanged) {
            resetSyncState('full');
        }
        if (incomingMatchId) state.currentMatchId = incomingMatchId;
        if (incomingRoomId) state.currentRoomSyncId = incomingRoomId;

        const incomingVer = getNumericVersion(msg, rawState);
        const incomingThroughId = getNumericEventThroughId(msg, rawState);

        // 入口閘門：以 highestReceivedStateVersion 阻擋亂序／舊封包覆蓋已暫存或已提交狀態
        if (incomingVer !== null && state.highestReceivedStateVersion !== null && incomingVer <= state.highestReceivedStateVersion) {
            return;
        }
        if (incomingVer !== null) {
            state.highestReceivedStateVersion = incomingVer;
        }

        state.latestState = rawState;

        // RESUMED 後首筆權威基準快照：直接恢復盤面，保留整場事件水位不重播歷史動畫
        if (state.awaitingResumeBaseline) {
            state.awaitingResumeBaseline = false;
            if (typeof window !== 'undefined' && typeof window.resetPlayerStatsTracking === 'function') {
                window.resetPlayerStatsTracking();
            }
            const baselineAdapted = commitFinalOnlineState(rawState, incomingVer);
            replayEventBatch(incomingEvents, baselineAdapted, {
                isGapRecovery: false,
                isResumeBaseline: true,
                skipRevealAnimation: true,
                targetThroughId: incomingThroughId,
            });
            syncNextRoundVoteUI(rawState);
            return;
        }

        // 比牌動畫延遲期間收到新封包：若終局則立刻中斷提交；否則僅更新暫存終態與合併去重事件
        if (state.isClashDeferring) {
            if (rawState.gameEnded) {
                state.replayGeneration += 1;
                state.isClashDeferring = false;
                resetOnlineMinuteClash(true, false);
                enqueueReplayEvents(incomingEvents);
                const mergedQueue = state.pendingEventQueue.slice();
                const mergedThrough = incomingThroughId !== null
                    ? Math.max(state.pendingFinalEventThroughId || 0, incomingThroughId)
                    : state.pendingFinalEventThroughId;
                state.pendingFinalState = null;
                state.pendingFinalStateVersion = null;
                state.pendingFinalEventThroughId = null;
                state.pendingEventQueue = [];
                state.pendingEventIdSet.clear();

                const gap = detectEventGap(mergedQueue, mergedThrough, state.lastReplayedEventId);
                if (gap.hasGap) {
                    state.lastGapReport = gap;
                    logToMain(`[Sync] 偵測到事件缺口（預期 ${gap.expected}，收到 ${gap.firstReceived ?? '無'}，界線 ${gap.targetThroughId}），已對齊終局權威快照`);
                    if (typeof window !== 'undefined' && typeof window.resetPlayerStatsTracking === 'function') {
                        window.resetPlayerStatsTracking();
                    }
                }
                const endedAdapted = commitFinalOnlineState(rawState, incomingVer);
                replayEventBatch(mergedQueue, endedAdapted, {
                    isGapRecovery: gap.hasGap,
                    isResumeBaseline: false,
                    skipRevealAnimation: true,
                    targetThroughId: mergedThrough,
                });
                syncNextRoundVoteUI(rawState);
                return;
            }

            state.pendingFinalState = rawState;
            state.pendingFinalStateVersion = incomingVer;
            if (incomingThroughId !== null) {
                state.pendingFinalEventThroughId = Math.max(state.pendingFinalEventThroughId || 0, incomingThroughId);
            }
            enqueueReplayEvents(incomingEvents);
            return;
        }

        const isInitialMidGameJoin = (
            state.lastAppliedStateVersion === null &&
            state.lastReplayedEventId === 0 &&
            incomingEvents.length === 0 &&
            Number.isFinite(incomingThroughId) &&
            incomingThroughId > 0
        );
        const gap = isInitialMidGameJoin
            ? { hasGap: false, expected: 1, firstReceived: null, targetThroughId: incomingThroughId }
            : detectEventGap(incomingEvents, incomingThroughId, state.lastReplayedEventId);

        if (gap.hasGap) {
            state.lastGapReport = gap;
            logToMain(`[Sync] 偵測到事件缺口（預期 ${gap.expected}，收到 ${gap.firstReceived ?? '無'}，界線 ${gap.targetThroughId}），已對齊最新權威快照`);
            if (typeof window !== 'undefined' && typeof window.resetPlayerStatsTracking === 'function') {
                window.resetPlayerStatsTracking();
            }
            const gapAdapted = commitFinalOnlineState(rawState, incomingVer);
            replayEventBatch(incomingEvents, gapAdapted, {
                isGapRecovery: true,
                isResumeBaseline: false,
                skipRevealAnimation: true,
                targetThroughId: incomingThroughId,
            });
            syncNextRoundVoteUI(rawState);
            return;
        }

        // 比牌動畫前狀態與終態快照分離
        const sortedIncoming = sortReplayEvents(incomingEvents);
        const revealIndex = sortedIncoming.findIndex((e) => e.type === 'REVEAL_BIDS' && Array.isArray(e.bids) && e.bids.length > 0);
        const revealEvent = revealIndex >= 0 ? sortedIncoming[revealIndex] : null;
        const prevGs = (typeof window !== 'undefined' && window.globalGameState && window.globalGameState.isOnlineMatch)
            ? window.globalGameState
            : null;
        const clashEl = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
            ? document.getElementById('minute-clash-overlay')
            : null;
        const canDeferClash = Boolean(
            revealEvent &&
            prevGs &&
            !rawState.gameEnded &&
            clashEl &&
            clashEl.nodeType === 1 &&
            typeof window.playMinuteClashAnimation === 'function'
        );

        if (canDeferClash) {
            const clashData = buildClashPayload(revealEvent, prevGs);
            if (clashData && state.lastClashKey !== clashData.clashKey) {
                const preRevealEvents = sortedIncoming.slice(0, revealIndex);
                const postRevealEvents = sortedIncoming.slice(revealIndex);
                const preMaxId = preRevealEvents.reduce(
                    (max, e) => (Number.isFinite(e?.eventId) && e.eventId > max ? e.eventId : max),
                    state.lastReplayedEventId
                );
                if (preRevealEvents.length > 0) {
                    replayEventBatch(preRevealEvents, prevGs, {
                        isGapRecovery: false,
                        isResumeBaseline: false,
                        skipRevealAnimation: true,
                        targetThroughId: preMaxId,
                    });
                }

                state.lastMinuteChoices = clashData.sortedChoices;
                state.lastMinuteChoicesTurnKey = clashData.turnKey;
                state.lastClashKey = clashData.clashKey;
                state.isClashDeferring = true;
                state.isPlayingMinuteClash = true;
                state.pendingFinalState = rawState;
                state.pendingFinalStateVersion = incomingVer;
                state.pendingFinalEventThroughId = incomingThroughId;
                enqueueReplayEvents(postRevealEvents);

                prevGs.isPlayingMinuteClash = true;
                prevGs.currentMinuteChoices = clashData.sortedChoices;
                prevGs.uiMinuteChoicesTurnKey = clashData.turnKey;
                if (typeof window.updateUI === 'function') {
                    window.updateUI(prevGs);
                } else if (typeof updateUI === 'function') {
                    updateUI(prevGs);
                }

                const myGen = state.replayGeneration;
                const timingOpts = buildClashTimingOpts(prevGs);
                window.playMinuteClashAnimation(
                    prevGs,
                    clashData.preSortChoices,
                    clashData.sortedChoices,
                    () => {
                        if (myGen !== state.replayGeneration) return;
                        state.isClashDeferring = false;
                        state.isPlayingMinuteClash = false;

                        const finalRaw = state.pendingFinalState;
                        const finalVer = state.pendingFinalStateVersion;
                        const finalThrough = state.pendingFinalEventThroughId;
                        const queued = state.pendingEventQueue.slice();
                        state.pendingFinalState = null;
                        state.pendingFinalStateVersion = null;
                        state.pendingFinalEventThroughId = null;
                        state.pendingEventQueue = [];
                        state.pendingEventIdSet.clear();

                        const deferredGap = detectEventGap(queued, finalThrough, state.lastReplayedEventId);
                        if (deferredGap.hasGap) {
                            state.lastGapReport = deferredGap;
                            logToMain(`[Sync] 比牌後偵測到事件缺口（預期 ${deferredGap.expected}，收到 ${deferredGap.firstReceived ?? '無'}，界線 ${deferredGap.targetThroughId}），已對齊最新權威快照`);
                            if (typeof window !== 'undefined' && typeof window.resetPlayerStatsTracking === 'function') {
                                window.resetPlayerStatsTracking();
                            }
                        }

                        const committed = commitFinalOnlineState(finalRaw, finalVer);
                        replayEventBatch(queued, committed, {
                            isGapRecovery: deferredGap.hasGap,
                            isResumeBaseline: false,
                            skipRevealAnimation: true,
                            targetThroughId: finalThrough,
                        });
                        if (finalRaw) syncNextRoundVoteUI(finalRaw);
                    },
                    timingOpts
                );
                return;
            }
        }

        if (isInitialMidGameJoin && typeof window !== 'undefined' && typeof window.resetPlayerStatsTracking === 'function') {
            window.resetPlayerStatsTracking();
        }
        const adapted = commitFinalOnlineState(rawState, incomingVer);
        replayEventBatch(sortedIncoming, adapted, {
            isGapRecovery: false,
            isResumeBaseline: false,
            skipRevealAnimation: false,
            targetThroughId: incomingThroughId,
        });
        syncNextRoundVoteUI(rawState);
    }

    function triggerOnlineMinuteClash(ev, adaptedState) {
        const clashData = buildClashPayload(ev, adaptedState);
        if (!clashData || state.lastClashKey === clashData.clashKey) return;

        state.lastMinuteChoices = clashData.sortedChoices;
        state.lastMinuteChoicesTurnKey = clashData.turnKey;
        state.lastClashKey = clashData.clashKey;

        adaptedState.currentMinuteChoices = clashData.sortedChoices;
        adaptedState.uiMinuteChoicesTurnKey = clashData.turnKey;

        const clashEl = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
            ? document.getElementById('minute-clash-overlay')
            : null;
        if (!clashEl || clashEl.nodeType !== 1 || typeof window.playMinuteClashAnimation !== 'function') {
            return;
        }

        if (state.isPlayingMinuteClash && window.AnimationController && typeof window.AnimationController.killAll === 'function') {
            window.AnimationController.killAll();
        }

        const myGen = state.replayGeneration;
        const timingOpts = buildClashTimingOpts(adaptedState);
        state.isPlayingMinuteClash = true;
        adaptedState.isPlayingMinuteClash = true;
        if (typeof window.updateUI === 'function') {
            window.updateUI(adaptedState);
        } else if (typeof updateUI === 'function') {
            updateUI(adaptedState);
        }

        window.playMinuteClashAnimation(
            adaptedState,
            clashData.preSortChoices,
            clashData.sortedChoices,
            () => {
                if (myGen !== state.replayGeneration || state.lastClashKey !== clashData.clashKey) return;
                state.isPlayingMinuteClash = false;
                const currentGs = window.globalGameState;
                if (currentGs && currentGs.isOnlineMatch) {
                    currentGs.isPlayingMinuteClash = false;
                    if (typeof window.updateUI === 'function') {
                        window.updateUI(currentGs);
                    } else if (typeof updateUI === 'function') {
                        updateUI(currentGs);
                    }
                }
                if (state.latestState) {
                    syncNextRoundVoteUI(state.latestState);
                }
            },
            timingOpts
        );
    }

    function acknowledgeOnlineAngelOpenBid() {
        state.pendingAngelOpenBidAck = false;
        const pendingReveal = state.pendingOnlineRevealEvent;
        state.pendingOnlineRevealEvent = null;
        if (pendingReveal && pendingReveal.ev) {
            const currentGs = (typeof window !== 'undefined' && window.globalGameState)
                ? window.globalGameState
                : pendingReveal.adaptedState;
            if (currentGs && !currentGs.gameEnded) {
                currentGs.waitingAngelOpenBidAck = false;
                triggerOnlineMinuteClash(pendingReveal.ev, currentGs);
            }
        }
    }

    function closeMatchModals() {
        const gameModeOverlay = $('game-mode-overlay');
        if (gameModeOverlay) {
            gameModeOverlay.classList.add('hidden');
            gameModeOverlay.style.display = 'none';
            gameModeOverlay.setAttribute('aria-hidden', 'true');
        }
        const roleOverlay = $('role-choice-overlay');
        if (roleOverlay) {
            roleOverlay.classList.add('hidden');
            roleOverlay.style.display = 'none';
        }
        const introOverlay = $('modern-intro-overlay');
        if (introOverlay && introOverlay.style.display !== 'none') {
            introOverlay.classList.add('is-leaving');
            introOverlay.style.display = 'none';
        }
    }

    function adaptServerStateToLocal(gs) {
        const prevGs = window.globalGameState || null;
        const mySeatId = gs.mySeatId || state.playerId || 'SM_1';

        if (typeof window !== 'undefined') {
            window.__HUMAN_PLAYER_ID_OVERRIDE = mySeatId;
            if (typeof window.setHumanPlayerId === 'function') {
                window.setHumanPlayerId(mySeatId);
            } else {
                window.HUMAN_PLAYER_ID = mySeatId;
            }
        }

        const pending = gs.pendingAction || { type: '', waitingSeatIds: [] };
        const waitingIds = Array.isArray(pending.waitingSeatIds) ? pending.waitingSeatIds : [];
        const isMyTurn = waitingIds.includes(mySeatId);
        const gameMode = gs.gameMode || '5P';
        const isPureMode = String(gameMode).startsWith('PURE');

        const players = (Array.isArray(gs.players) ? gs.players : []).map((p) => {
            const pType = p.type || (isPureMode ? 'pure' : '時魔');
            const pRole = p.roleCard || pType;
            return {
                ...p,
                id: p.seatId || p.id,
                seatId: p.seatId || p.id,
                name: p.name || '玩家',
                type: pType,
                roleCard: pRole,
                isEjected: !!p.isEjected,
                gearCards: typeof p.gearCards === 'number' ? p.gearCards : 0,
                roundStartGearCards: typeof p.roundStartGearCards === 'number' ? p.roundStartGearCards : (typeof p.gearCards === 'number' ? p.gearCards : 0),
                deductedGearCount: Number(p.deductedGearCount || 0),
                angelAwakening: p.angelAwakening || null,
                hourHandSwapUsed: Boolean(p.hourHandSwapUsed),
                mana: typeof p.mana === 'number' ? p.mana : 0,
                score: typeof p.score === 'number' ? p.score : 0,
                d6Die: p.d6Die !== undefined ? p.d6Die : null,
                shieldUsed: Boolean(p.shieldUsed),
                hasEverBeenEjected: Boolean(p.hasEverBeenEjected),
                currentClockPosition: p.currentClockPosition !== undefined ? p.currentClockPosition : null,
                // 對手手牌／小時卡由伺服器隱藏（null），以數量建立佔位陣列，讓 UI 張數顯示正確
                hand: Array.isArray(p.hand)
                    ? p.hand.map(c => ({ value: c.value, gear: c.gear ?? '' }))
                    : Array.from({ length: Math.max(0, Number(p.handCount || 0)) }, () => ({ value: 0, gear: '', hidden: true })),
                hourCards: Array.isArray(p.hourCards)
                    ? p.hourCards
                    : Array.from({ length: Math.max(0, Number(p.hourCardsCount || 0)) }, () => ({ number: 0, isPrecious: false, hidden: true })),
                secondHandPendingCards: Array.isArray(p.secondHandPendingCards) ? p.secondHandPendingCards : [],
                playedMinuteCards: Array.isArray(p.playedMinuteCards) ? p.playedMinuteCards : [],
                discardPile: Array.isArray(p.discardPile) ? p.discardPile : []
            };
        });

        const clockFace = (Array.isArray(gs.clockFace) && gs.clockFace.length === 12)
            ? gs.clockFace
            : Array.from({ length: 12 }, (_, idx) => ({
                position: idx + 1,
                cards: [],
                lockedPreciousCount: 0
            }));

        const hourDeck = Array.isArray(gs.hourDeck)
            ? gs.hourDeck
            : new Array(Math.max(0, Number(gs.hourDeckCount || 0))).fill({});
        if (!Array.isArray(gs.hourDeck) && gs.hourDeckTop && hourDeck.length > 0) {
            hourDeck[hourDeck.length - 1] = { ...gs.hourDeckTop };
        }

        const gameEnded = Boolean(gs.gameEnded) || gs.status === 'ended' || gs.status === 'game_over' || pending.type === 'GAME_OVER';
        if (gameEnded) {
            resetOnlineMinuteClash(true, false);
        } else if (!gs.angelRevealedBid || gs.waitingAngelHumanBidFirst) {
            state.pendingAngelOpenBidAck = false;
            state.pendingOnlineRevealEvent = null;
        }
        const me = players.find(p => p.id === mySeatId) || null;
        const isSecondHandFinal = pending.type === 'SECOND_HAND_FINAL' && isMyTurn;
        const minuteDiscard = (Array.isArray(gs.minuteDiscard) ? gs.minuteDiscard : [])
            .map(d => ({ ...d, playerId: d.playerId || d.seatId }));
        const isNewRoundOrMatch = !prevGs || !prevGs.isOnlineMatch || prevGs.onlineRoomId !== gs.roomId || prevGs.gameRound !== gs.gameRound;
        const currentTurnKey = `${gs.gameRound || 1}-${gs.roundMarker || 1}`;
        const hasCurrentTurnChoices = Array.isArray(state.lastMinuteChoices) && state.lastMinuteChoicesTurnKey === currentTurnKey;

        return {
            isOnlineMatch: true,
            onlineRoomId: gs.roomId || state.roomId,
            onlineHumanId: mySeatId,
            matchId: gs.matchId ? String(gs.matchId) : '',
            stateVersion: Number.isFinite(gs.stateVersion) ? gs.stateVersion : null,
            eventThroughId: Number.isFinite(gs.eventThroughId) ? gs.eventThroughId : null,
            pendingOnlineActionType: pending.type || '',
            pendingAction: {
                type: pending.type || '',
                waitingSeatIds: waitingIds.slice(),
            },
            nextRoundVote: gs.nextRoundVote || null,
            lastRoundSummary: Array.isArray(gs.lastRoundSummary)
                ? gs.lastRoundSummary.map((item) => ({ ...item }))
                : null,
            scoreHistory: Array.isArray(gs.scoreHistory)
                ? gs.scoreHistory.map((h) => ({
                    ...h,
                    players: Array.isArray(h.players) ? h.players.map((p) => ({ ...p })) : [],
                }))
                : [],
            lastCatchUpInfo: gs.lastCatchUpInfo && typeof gs.lastCatchUpInfo === 'object'
                ? { ...gs.lastCatchUpInfo }
                : null,
            gameMode: gameMode,
            enableAbilities: Boolean(gs.enableAbilities),
            gameRound: gs.gameRound || 1,
            totalGameRounds: gs.totalGameRounds || (gameMode === '3P' ? 3 : (gameMode === '4P' ? 4 : 5)),
            roundMarker: gs.roundMarker || 1,
            players,
            clockFace,
            hourDeck,
            hourDeckRemainingAges: gs.hourDeckRemainingAges || null,
            minuteDeck: Array.isArray(gs.minuteDeck) ? gs.minuteDeck : [],
            discardPile: Array.isArray(gs.discardPile) ? gs.discardPile : [],
            minuteDiscard,
            abilityMarker: gs.abilityMarker ?? null,
            deathCardSealedThisRound: Boolean(gs.deathCardSealedThisRound),
            angelRevealedBid: gs.angelRevealedBid || null,
            waitingAngelHumanBidFirst: Boolean(gs.waitingAngelHumanBidFirst),
            waitingAngelOpenBidAck: false,
            angelWantSecretBid: prevGs && prevGs.isOnlineMatch && pending.type === 'PLAY_MINUTE_CARD' && isMyTurn
                ? Boolean(prevGs.angelWantSecretBid)
                : false,
            phase: gs.phase || '',
            secondHandPendingCards: me ? me.secondHandPendingCards : [],
            secondHandRevealedChoices: isSecondHandFinal && Array.isArray(gs.secondHandRevealedChoices) ? gs.secondHandRevealedChoices : null,
            currentDrawnHourCards: Array.isArray(gs.currentDrawnHourCards) ? gs.currentDrawnHourCards : [],
            currentMinuteChoices: hasCurrentTurnChoices ? state.lastMinuteChoices : [],
            uiMinuteChoicesTurnKey: hasCurrentTurnChoices ? currentTurnKey : '',
            playedMinuteCardsHistory: Array.isArray(gs.playedMinuteCardsHistory) ? gs.playedMinuteCardsHistory : [],
            currentRoundAIChoices: (pending.type === 'PLAY_MINUTE_CARD' && isMyTurn) ? {} : null,
            waitingHourChoice: pending.type === 'PICK_HOUR_CARD',
            waitingHourChoicePlayerId: isMyTurn ? mySeatId : (waitingIds[0] || ''),
            hourPickOrder: pending.type === 'PICK_HOUR_CARD' ? waitingIds : [],
            waitingMinuteHandChoice: pending.type === 'MINUTE_HAND_MOVE' && isMyTurn,
            waitingAngelProtectChoice: pending.type === 'ANGEL_PROTECT' && isMyTurn,
            waitingAngelProtectPlayerId: (pending.type === 'ANGEL_PROTECT' && isMyTurn) ? mySeatId : '',
            angelProtectTargets: (pending.type === 'ANGEL_PROTECT' && isMyTurn) ? (pending.angelProtectTargets || []) : [],
            waitingAngelFlightChoice: pending.type === 'ANGEL_FLIGHT' && isMyTurn,
            waitingAngelFlightPlayerId: (pending.type === 'ANGEL_FLIGHT' && isMyTurn) ? mySeatId : '',
            angelFlightTargets: (pending.type === 'ANGEL_FLIGHT' && isMyTurn) ? (pending.angelFlightTargets || []) : [],
            waitingCursedProtectChoice: pending.type === 'CURSED_PROTECT' && isMyTurn,
            waitingCursedProtectPlayerId: (pending.type === 'CURSED_PROTECT' && isMyTurn) ? mySeatId : '',
            cursedProtectTargets: (pending.type === 'CURSED_PROTECT' && isMyTurn) ? (pending.cursedProtectTargets || []) : [],
            waitingAbilityChoice: pending.type === 'MINUTE_HAND_MOVE' && isMyTurn,
            waitingAbilityChoicePlayerId: (pending.type === 'MINUTE_HAND_MOVE' && isMyTurn) ? mySeatId : '',
            waitingSecondHandFinalChoice: isSecondHandFinal,
            waitingSecondHandFinalChoicePlayerId: isSecondHandFinal ? mySeatId : '',
            waitingSinPreRoundDiscard: pending.type === 'SIN_PRE_ROUND_DISCARD' && isMyTurn,
            waitingSinPreRoundDiscardPlayerId: (pending.type === 'SIN_PRE_ROUND_DISCARD' && isMyTurn) ? mySeatId : '',
            sinPreRoundDiscardOptions: (pending.type === 'SIN_PRE_ROUND_DISCARD' && isMyTurn) ? (pending.options || null) : null,
            isPlayingMinuteClash: Boolean(state.isPlayingMinuteClash),
            sinTargetingMode: gs.sinTargetingMode || 'default',
            sinSkippedBidThisTurn: Boolean(gs.sinSkippedBidThisTurn),
            sinSealCooldown: Math.max(0, Number(gs.sinSealCooldown || 0)),
            sinPullVisualPosition: (typeof gs.sinPullVisualPosition === 'number') ? gs.sinPullVisualPosition : null,
            gameEnded,
            winners: Array.isArray(gs.winners) ? gs.winners.slice() : [],
            victoryType: gs.victoryType || null,
            winReason: gs.winReason || null,
            victoryTeam: gs.victoryTeam || null,
            isScoreTie: Boolean(gs.isScoreTie),
            hasShownGameOverPanel: gameEnded && prevGs ? !!prevGs.hasShownGameOverPanel : false,
            needsHandDealAnimation: isNewRoundOrMatch
        };
    }

    function syncNextRoundVoteUI(gs) {
        const button = $('next-step-btn');
        const vote = gs && gs.nextRoundVote;
        if (!button || !vote || (gs.pendingAction?.type !== 'NEXT_ROUND')) return;
        const label = vote.votedByMe ? '撤回推進票' : '投票推進下一回合';
        button.textContent = `${label}（${vote.votes}/${vote.required}）`;
        button.title = `在線真人玩家簡單多數決：${vote.votes}/${vote.required} 票`;
    }

    function renderOnlineState(gs) {
        const roomPanel = $('online-room-panel');
        const matchPanel = $('online-match-panel');
        if (!gs) return null;

        if (gs.status === 'lobby') {
            resetOnlineMinuteClash(true, true);
            if (roomPanel) roomPanel.classList.remove('is-hidden');
            if (matchPanel) matchPanel.classList.add('is-hidden');
            renderLobbyMembers(gs);
            return null;
        }

        // 開局後自動關閉「開始新遊戲」彈窗，並將伺服器狀態同步渲染到主鐘面與主遊戲操作介面
        closeMatchModals();
        if (roomPanel) roomPanel.classList.add('is-hidden');
        if (matchPanel) matchPanel.classList.add('is-hidden');

        const adapted = adaptServerStateToLocal(gs);
        if (typeof window !== 'undefined') {
            // 同步房間異能開關，讓異能面板與單人模式行為一致
            if (window.GAME_CONFIG) window.GAME_CONFIG.enableAbilities = Boolean(gs.enableAbilities);
            window.globalGameState = adapted;
        }
        if (typeof globalGameState !== 'undefined') {
            globalGameState = adapted;
        }
        if (typeof window.updateUI === 'function') {
            window.updateUI(adapted);
        } else if (typeof updateUI === 'function') {
            updateUI(adapted);
        }
        return adapted;
    }

    function renderLobbyMembers(gs) {
        const listEl = $('online-lobby-members');
        const titleEl = $('online-room-title');
        const players = Array.isArray(gs.players) ? gs.players : [];

        if (titleEl) {
            titleEl.textContent = `房間 ${gs.roomId} — 目前 ${players.length} 人在線（缺人自動補 AI）`;
        }
        if (!listEl) return;

        listEl.innerHTML = '';
        players.forEach((p) => {
            const item = document.createElement('li');
            item.className = 'online-member-item';
            const tags = [];
            if (p.id === state.playerId) tags.push('你');
            if (p.isHost) tags.push('房主');
            item.textContent = tags.length > 0 ? `${p.name} [${tags.join(' / ')}]` : p.name;
            listEl.appendChild(item);
        });
    }

    function ensureEmoteStage() {
        let stage = $('online-emote-stage');
        if (!stage && document.body) {
            stage = document.createElement('div');
            stage.id = 'online-emote-stage';
            stage.className = 'online-emote-stage';
            stage.setAttribute('aria-live', 'polite');
            document.body.appendChild(stage);
        }
        return stage;
    }

    function showOnlineEmoteBubble(msg) {
        const emote = ONLINE_EMOTES.find((e) => e.id === msg?.emoteId);
        if (!emote) return;
        const sender = String(msg.senderName || msg.playerId || 'Player');
        const label = getEmoteLabel(emote);

        appendLog(`${emote.glyph} ${sender}: ${label}`);
        if (window.appLogger && typeof window.appLogger.log === 'function') {
            window.appLogger.log(`${emote.glyph}【${sender}】${label}`);
        }

        const stage = ensureEmoteStage();
        if (!stage) return;
        while (stage.children.length >= 4) {
            stage.removeChild(stage.firstChild);
        }

        const bubble = document.createElement('div');
        bubble.className = 'online-emote-bubble';

        const glyphEl = document.createElement('span');
        glyphEl.className = 'online-emote-bubble-glyph';
        glyphEl.textContent = emote.glyph;

        const textWrap = document.createElement('div');
        textWrap.className = 'online-emote-bubble-text';

        const senderEl = document.createElement('span');
        senderEl.className = 'online-emote-bubble-sender';
        senderEl.textContent = sender;

        const labelEl = document.createElement('span');
        labelEl.className = 'online-emote-bubble-label';
        labelEl.textContent = label;

        textWrap.appendChild(senderEl);
        textWrap.appendChild(labelEl);
        bubble.appendChild(glyphEl);
        bubble.appendChild(textWrap);
        stage.appendChild(bubble);

        setTimeout(() => {
            bubble.classList.add('is-leaving');
            setTimeout(() => {
                if (bubble.parentNode) bubble.parentNode.removeChild(bubble);
            }, 360);
        }, 2800);
    }

    function sendOnlineEmote(emoteId) {
        if (!state.ws || state.ws.readyState !== WebSocket.OPEN) return false;
        const now = Date.now();
        if (now - state.lastEmoteSentAt < EMOTE_COOLDOWN_MS) return false;
        state.lastEmoteSentAt = now;

        const toggleBtn = $('online-emote-toggle-btn');
        if (toggleBtn) {
            toggleBtn.classList.add('is-cooldown');
            setTimeout(() => toggleBtn.classList.remove('is-cooldown'), EMOTE_COOLDOWN_MS);
        }

        sendJson({ type: 'SEND_EMOTE', emoteId });
        return true;
    }

    function renderEmoteMenus() {
        const pickerEl = $('online-emote-picker');
        if (pickerEl) {
            pickerEl.innerHTML = '';
            ONLINE_EMOTES.forEach((em) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'online-emote-item';
                btn.innerHTML = `<span class="online-emote-item-glyph">${em.glyph}</span><span class="online-emote-item-label">${getEmoteLabel(em)}</span>`;
                btn.addEventListener('click', () => {
                    sendOnlineEmote(em.id);
                    pickerEl.classList.remove('is-open');
                    pickerEl.setAttribute('aria-hidden', 'true');
                });
                pickerEl.appendChild(btn);
            });
        }

        const lobbyBar = $('online-lobby-emote-bar');
        if (lobbyBar) {
            lobbyBar.innerHTML = '';
            ONLINE_EMOTES.forEach((em) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'online-lobby-emote-btn';
                btn.title = getEmoteLabel(em);
                btn.textContent = `${em.glyph} ${getEmoteLabel(em)}`;
                btn.addEventListener('click', () => sendOnlineEmote(em.id));
                lobbyBar.appendChild(btn);
            });
        }
    }

    function syncEmoteVisibility(gs) {
        const wrap = $('online-emote-wrap');
        if (!wrap) return;
        const isOnline = Boolean(gs && gs.isOnlineMatch && state.isConnected);
        wrap.style.display = isOnline ? 'inline-flex' : 'none';
        if (!isOnline) {
            const pickerEl = $('online-emote-picker');
            if (pickerEl) {
                pickerEl.classList.remove('is-open');
                pickerEl.setAttribute('aria-hidden', 'true');
            }
        }
    }

    function bindOnlineLobbyUI() {
        const urlInput = $('online-server-url');
        const nameInput = $('online-player-name');
        const roomInput = $('online-room-id');
        const randomBtn = $('online-random-room-btn');
        const connectBtn = $('online-connect-btn');
        const disconnectBtn = $('online-disconnect-btn');

        if (!connectBtn) return;

        try {
            const savedUrl = localStorage.getItem(STORAGE_KEYS.SERVER_URL);
            const savedName = localStorage.getItem(STORAGE_KEYS.PLAYER_NAME);
            const savedRoom = localStorage.getItem(STORAGE_KEYS.ROOM_ID);
            const savedResumeToken = localStorage.getItem(STORAGE_KEYS.RESUME_TOKEN);
            if (savedResumeToken) state.resumeToken = savedResumeToken;
            if (urlInput && savedUrl && savedUrl !== 'ws://127.0.0.1:8080') {
                urlInput.value = normalizeWsUrl(savedUrl);
            }
            if (nameInput && savedName) nameInput.value = savedName;
            if (roomInput && savedRoom) roomInput.value = savedRoom;
        } catch (_) {}

        if (nameInput && !nameInput.value.trim()) {
            nameInput.value = '玩家_' + (Math.floor(Math.random() * 900) + 100);
        }

        if (randomBtn && roomInput) {
            randomBtn.addEventListener('click', () => {
                roomInput.value = randomRoomCode();
            });
        }

        const quickBtn = $('online-quick-match-btn');
        const refreshBtn = $('online-refresh-rooms-btn');
        if (quickBtn) quickBtn.addEventListener('click', quickMatch);
        if (refreshBtn) refreshBtn.addEventListener('click', wakeUpAndRefreshRooms);

        connectBtn.addEventListener('click', connectAndJoin);
        if (disconnectBtn) {
            disconnectBtn.addEventListener('click', disconnect);
        }

        document.querySelectorAll('[data-online-start-mode]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const mode = btn.getAttribute('data-online-start-mode') || '5P';
                const enableAbilities = !mode.startsWith('PURE');
                sendJson({ type: 'START_GAME', mode, enableAbilities });
            });
        });

        renderEmoteMenus();
        const emoteToggleBtn = $('online-emote-toggle-btn');
        const emotePicker = $('online-emote-picker');
        if (emoteToggleBtn && emotePicker) {
            emoteToggleBtn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                renderEmoteMenus();
                const isOpen = emotePicker.classList.toggle('is-open');
                emotePicker.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
            });
            document.addEventListener('click', (ev) => {
                if (!emotePicker.classList.contains('is-open')) return;
                if (!emotePicker.contains(ev.target) && ev.target !== emoteToggleBtn) {
                    emotePicker.classList.remove('is-open');
                    emotePicker.setAttribute('aria-hidden', 'true');
                }
            });
        }

        updateConnectionButtons();
    }

    window.OnlineLobbyClient = {
        connectAndJoin,
        quickMatch,
        wakeUpAndRefreshRooms,
        disconnect,
        sendAction: sendJson,
        sendEmote: sendOnlineEmote,
        getEmotes: () => ONLINE_EMOTES.slice(),
        syncEmoteVisibility,
        acknowledgeAngelOpenBid: acknowledgeOnlineAngelOpenBid,
        getState: () => state.latestState,
        getSyncState: () => ({
            matchId: state.currentMatchId,
            highestReceivedStateVersion: state.highestReceivedStateVersion,
            lastAppliedStateVersion: state.lastAppliedStateVersion,
            lastReplayedEventId: state.lastReplayedEventId,
            isClashDeferring: state.isClashDeferring,
            awaitingResumeBaseline: state.awaitingResumeBaseline,
            lastShownRoundReadyKey: state.lastShownRoundReadyKey,
            lastGapReport: state.lastGapReport ? { ...state.lastGapReport } : null,
        }),
        handleServerMessage,
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindOnlineLobbyUI);
    } else {
        bindOnlineLobbyUI();
    }
})();
