// ui_panels.js - 分鐘卡出牌歷史與右側翻牌摘要面板

// ==== 右側資訊面板（UI 狀態） ====
const UI_HISTORY_LIMIT = window.UI_CONFIG?.HISTORY_LIMIT || 12;
let uiMinuteHistory = {};
let uiLastRecordedTurnKey = null;

function resetMinuteHistory(gameState) {
    uiMinuteHistory = {};
    uiLastRecordedTurnKey = null;
    if (gameState && Array.isArray(gameState.players)) {
        gameState.players.forEach(p => { uiMinuteHistory[p.id] = []; });
    }
}

function recordMinuteHistoryIfNew(gameState, choices) {
    if (!gameState || !Array.isArray(choices) || choices.length === 0) return;

    // ✅ 修正：如果遊戲正處於「等待秒針最終選擇」階段，代表出牌清單還不完整，先不要寫入歷史記錄。
    // 等到秒針選定最後一張牌時，才會將完整的紀錄寫入。
    if (gameState.waitingSecondHandFinalChoice) return;

    const turnKey = gameState.uiMinuteChoicesTurnKey || `${gameState.gameRound}-${gameState.roundMarker}`;
    if (uiLastRecordedTurnKey === turnKey) return;
    uiLastRecordedTurnKey = turnKey;

    (gameState.players || []).forEach(p => {
        if (!uiMinuteHistory[p.id]) uiMinuteHistory[p.id] = [];
    });

    const playedSet = new Set();
    choices.forEach(c => {
        playedSet.add(c.playerId);
        const v = c?.card?.value;
        if (typeof v !== 'number') return;
        uiMinuteHistory[c.playerId].unshift(v);
        uiMinuteHistory[c.playerId] = uiMinuteHistory[c.playerId].slice(0, UI_HISTORY_LIMIT);
    });

    (gameState.players || []).forEach(p => {
        if (p.isEjected) return;
        if (!playedSet.has(p.id)) {
            uiMinuteHistory[p.id].unshift(null);
            uiMinuteHistory[p.id] = uiMinuteHistory[p.id].slice(0, UI_HISTORY_LIMIT);
        }
    });
}

function resetRightPanels(gameState) {
    uiLastRecordedTurnKey = null;
    if (typeof window !== 'undefined' && typeof window.resetPlayerStatsTracking === 'function') {
        window.resetPlayerStatsTracking();
    } else if (typeof lastPlayerStats !== 'undefined') {
        lastPlayerStats = {};
    }
    if (typeof window !== 'undefined' && window.MajorEventBanner && typeof window.MajorEventBanner.reset === 'function') {
        window.MajorEventBanner.reset();
    }
    for (const k of Object.keys(uiMinuteHistory)) delete uiMinuteHistory[k];
    if (!gameState) return;
    gameState.players.forEach(p => { uiMinuteHistory[p.id] = []; });
}


// --- A-2. 出牌列表與歷史 ---
function renderPlayedCardsPanel(gameState) {
    const playedList = document.getElementById('played-cards-list');
    const choices = Array.isArray(gameState.currentMinuteChoices) ? gameState.currentMinuteChoices : [];

    // 記錄歷史（供棄牌紀錄彈窗與存檔還原共用）
    recordMinuteHistoryIfNew(gameState, choices);

    if (playedList) {
        playedList.innerHTML = '';
        if (choices.length > 0) {

            // ✅ 修正：排序時加入防呆，避免 pending 卡片或空卡片 (沒有 value 屬性) 造成排序錯亂 (NaN / TypeError)
            const sortedChoices = [...choices].sort((a, b) => {
                const valA = (a && a.card && typeof a.card.value === 'number') ? a.card.value : 999;
                const valB = (b && b.card && typeof b.card.value === 'number') ? b.card.value : 999;
                return valB - valA;
            });

            const escText = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                ? window.escapeHtml(v)
                : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

            sortedChoices.forEach(choice => {
                const row = document.createElement('div');
                row.className = 'played-card-row';
                const cardObj = (choice && choice.card) ? choice.card : {};
                const displayValue = (cardObj.type === 'seconds_pending') ? '??' : (cardObj.value ?? '?');
                const roleKey = (choice.roleType && choice.roleType.includes('時魔')) ? '時魔' : choice.roleType;
                const color = ROLE_COLORS[roleKey] || '#ccc';

                const safePlayerName = escText(choice.playerName);
                row.innerHTML = `
                    <span class="p-name" style="color:${color}" title="${safePlayerName}">${safePlayerName}</span>
                    <span class="p-val">${escText(displayValue)}</span>
                `;
                playedList.appendChild(row);
            });
        } else {
            if (gameState.currentRoundAIChoices !== null) {
                playedList.innerHTML = `<div class="played-placeholder">（等待確認出牌）</div>`;
            } else {
                playedList.innerHTML = `<div class="played-placeholder">（未翻牌）</div>`;
            }
        }
    }
}
