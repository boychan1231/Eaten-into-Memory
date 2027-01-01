// ui_panel_discard.js - 棄牌堆、出牌時間線與 60 格矩陣彈窗

// --- D-0. 出牌記錄 (Played Cards Record) 與彈窗 ---
function getTopDiscardCard(gameState) {
    if (!gameState) return null;
    const humanId = (typeof window.getEffectiveHumanPlayerId === 'function')
        ? window.getEffectiveHumanPlayerId()
        : (typeof window.HUMAN_PLAYER_ID !== 'undefined' ? window.HUMAN_PLAYER_ID : 'SM_1');

    // 優先使用最後打出的卡牌
    if (gameState.lastPlayedCard && gameState.lastPlayedCard.value !== undefined) {
        return gameState.lastPlayedCard;
    }

    // 從 minuteDiscard 倒序搜尋最後一張公開棄牌（忽略面朝下暗棄牌，不洩漏牌值）
    const discard = gameState.minuteDiscard;
    if (Array.isArray(discard) && discard.length > 0) {
        for (let i = discard.length - 1; i >= 0; i--) {
            const lastEntry = discard[i];
            if (!lastEntry || lastEntry.faceDown) continue;
            const val = (lastEntry.card && lastEntry.card.value !== undefined) ? lastEntry.card.value : lastEntry.value;
            if (val !== undefined && val !== null) {
                return {
                    value: val,
                    gear: (lastEntry.card && lastEntry.card.gear !== undefined) ? lastEntry.card.gear : lastEntry.gear,
                    playerId: lastEntry.playerId,
                    playerName: lastEntry.playerName || '',
                    roleType: lastEntry.roleType || '',
                    isHuman: !!(lastEntry.isHuman || lastEntry.playerId === humanId)
                };
            }
        }
    }
    return null;
}

function getAllPlayedCardsInCurrentGameRound(gameState) {
    if (!gameState) return [];
    const humanId = (typeof window.getEffectiveHumanPlayerId === 'function')
        ? window.getEffectiveHumanPlayerId()
        : (typeof window.HUMAN_PLAYER_ID !== 'undefined' ? window.HUMAN_PLAYER_ID : 'SM_1');

    const result = [];
    const seenCards = new Set(); // 記錄本局已納入的公開卡牌點數，確保不重複

    // 1. 本局已進入出牌記錄/棄牌堆的卡牌 (包含所有玩家；faceDown 暗棄牌不洩漏數值亦不標記 60 格矩陣)
    if (Array.isArray(gameState.minuteDiscard)) {
        gameState.minuteDiscard.forEach((item, idx) => {
            if (!item) return;
            if (item.faceDown) {
                const ownerId = item.playerId || item.discardedBy || item.seatId || null;
                result.push({
                    value: null,
                    gear: 0,
                    faceDown: true,
                    faceDownKey: `fd_${idx}`,
                    playerId: ownerId,
                    playerName: item.playerName || '',
                    roleType: item.roleType || '時之惡',
                    gameRound: item.gameRound || gameState.gameRound || 1,
                    roundMarker: item.roundMarker || 1,
                    isHuman: !!(item.isHuman || (ownerId && ownerId === humanId))
                });
                return;
            }
            const val = (item.card && item.card.value !== undefined) ? item.card.value : item.value;
            if (val !== undefined && val !== null && !seenCards.has(val)) {
                seenCards.add(val);
                result.push({
                    value: val,
                    gear: (item.card && item.card.gear !== undefined) ? item.card.gear : item.gear,
                    faceDown: false,
                    playerId: item.playerId,
                    playerName: item.playerName || '',
                    roleType: item.roleType || '',
                    gameRound: item.gameRound || gameState.gameRound || 1,
                    roundMarker: item.roundMarker || 1,
                    isHuman: !!(item.isHuman || item.playerId === humanId)
                });
            }
        });
    }

    // 2. 若當前回合正在比大小或選小時卡，尚未入堆的卡牌也併入
    if (Array.isArray(gameState.currentMinuteChoices)) {
        gameState.currentMinuteChoices.forEach(c => {
            if (!c || !c.card || c.card.type === 'seconds_pending') return;
            const val = c.card.value;
            if (typeof val === 'number' && !seenCards.has(val)) {
                seenCards.add(val);
                result.push({
                    value: val,
                    gear: c.card.gear,
                    playerId: c.playerId,
                    playerName: c.playerName || '',
                    roleType: c.roleType || '',
                    gameRound: gameState.gameRound || 1,
                    roundMarker: gameState.roundMarker || 1,
                    isHuman: !!(c.isHuman || c.playerId === humanId)
                });
            }
        });
    }

    return result;
}

function resolveCurrentPlayerName(item, gameState) {
    if (!item) return '';
    if (gameState && Array.isArray(gameState.players) && item.playerId) {
        const livePlayer = gameState.players.find(p => p.id === item.playerId);
        if (livePlayer && livePlayer.name) {
            return (window.i18n && typeof window.i18n.getRoleName === 'function')
                ? window.i18n.getRoleName(livePlayer.name)
                : livePlayer.name;
        }
    }
    return item.playerName || '';
}

function formatDiscardPlayerShortTag(item, gameState) {
    const t = (k, p) => (window.i18n ? window.i18n.t(k, p) : null);
    if (!item) return '';
    if (item.isHuman) {
        return t('ui.labels.you_tag') || '★我';
    }
    const name = resolveCurrentPlayerName(item, gameState);
    return name ? name.slice(0, 2) : 'AI';
}

function renderDiscardPile(gameState, humanPlayer) {
    const zoneEl = document.getElementById('discard-pile-zone');
    if (!zoneEl) return;

    const stackEl = document.getElementById('discard-pile-stack') || zoneEl.querySelector('.discard-pile-stack');
    const badgeEl = document.getElementById('discard-pile-badge') || zoneEl.querySelector('.discard-pile-badge');

    const allPlayed = getAllPlayedCardsInCurrentGameRound(gameState);
    const topCard = getTopDiscardCard(gameState);

    // 更新出牌計數標籤
    if (badgeEl) {
        badgeEl.textContent = String(allPlayed.length);
        if (allPlayed.length === 0) {
            badgeEl.classList.add('is-zero');
        } else {
            badgeEl.classList.remove('is-zero');
        }
    }

    const t = (k, p) => (window.i18n ? window.i18n.t(k, p) : null);

    if (stackEl) {
        if (topCard && topCard.value !== undefined) {
            stackEl.classList.add('has-cards');
            if (allPlayed.length >= 2) {
                stackEl.classList.add('has-multiple');
            } else {
                stackEl.classList.remove('has-multiple');
            }

            const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                ? window.escapeHtml(v)
                : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
            const tagText = topCard.isHuman ? (t('ui.labels.you_tag') || '★我') : formatDiscardPlayerShortTag(topCard, gameState);
            const tagTitle = topCard.isHuman ? '你的出牌' : `${resolveCurrentPlayerName(topCard, gameState)} 的出牌`;
            stackEl.innerHTML = `
                <div class="discard-top-card">
                    <div class="card-val">${esc(topCard.value)}</div>
                    <div class="card-gear">${topCard.gear ? '⚙️' : ''}</div>
                    <div class="card-player-tag ${topCard.isHuman ? 'is-human' : ''}" title="${esc(tagTitle)}">${esc(tagText)}</div>
                </div>
            `;
            const tooltipStr = t('ui.discard_pile.tooltip', { count: allPlayed.length }) || `點擊查看出牌記錄 (共 ${allPlayed.length} 張)`;
            zoneEl.setAttribute('title', tooltipStr);
            zoneEl.setAttribute('aria-label', tooltipStr);
        } else {
            stackEl.classList.remove('has-cards', 'has-multiple');
            const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                ? window.escapeHtml(v)
                : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
            const emptyTitle = t('ui.discard_pile.title') || '出牌記錄';
            stackEl.innerHTML = `
                <div class="discard-card-empty">
                    <span class="discard-empty-icon material-symbols-outlined">history_edu</span>
                    <span class="discard-empty-text">${esc(emptyTitle)}</span>
                </div>
            `;
            const emptySub = t('ui.discard_pile.empty_sub') || '尚無出牌 · 點擊查看出牌記錄';
            zoneEl.setAttribute('title', emptySub);
            zoneEl.setAttribute('aria-label', emptySub);
        }
    }
}

function renderDiscardPileModal(gameState) {
    const overlay = document.getElementById('discard-pile-overlay');
    if (!overlay) return;

    const t = (k, p) => (window.i18n ? window.i18n.t(k, p) : null);
    const roundBadge = document.getElementById('discard-round-badge');
    const countBadge = document.getElementById('discard-count-badge');
    const currentTrickList = document.getElementById('discard-current-trick-list');
    const playerHistoryList = document.getElementById('discard-player-history-list');
    const timelineList = document.getElementById('discard-timeline-list');
    const matrixGrid = document.getElementById('discard-matrix-grid');

    const currentRound = gameState ? (gameState.gameRound || 1) : 1;
    const allPlayed = getAllPlayedCardsInCurrentGameRound(gameState);
    const humanId = (typeof window.getEffectiveHumanPlayerId === 'function')
        ? window.getEffectiveHumanPlayerId()
        : (typeof window.HUMAN_PLAYER_ID !== 'undefined' ? window.HUMAN_PLAYER_ID : 'SM_1');

    if (roundBadge) {
        roundBadge.textContent = t('ui.labels.game_round', { round: currentRound }) || `第 ${currentRound} 局`;
    }
    if (countBadge) {
        countBadge.textContent = `已出 ${allPlayed.length} 張`;
    }

    // 1. 各角色歷程頁籤：本回合出牌 + 各角色出牌歷程
    if (currentTrickList) {
        currentTrickList.innerHTML = '';
        const choices = (gameState && Array.isArray(gameState.currentMinuteChoices)) ? gameState.currentMinuteChoices : [];
        if (choices.length > 0) {
            const sortedChoices = [...choices].sort((a, b) => {
                const valA = (a.card && typeof a.card.value === 'number') ? a.card.value : 999;
                const valB = (b.card && typeof b.card.value === 'number') ? b.card.value : 999;
                return valB - valA;
            });

            sortedChoices.forEach(choice => {
                const isHuman = (choice.playerId === humanId || choice.isHuman);
                const cardObj = (choice && choice.card) ? choice.card : {};
                const displayValue = (cardObj.type === 'seconds_pending') ? '??' : (cardObj.value ?? '?');
                const roleKey = (choice.roleType && choice.roleType.includes('時魔')) ? '時魔' : choice.roleType;
                const color = ROLE_COLORS[roleKey] || '#ccc';

                const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                    ? window.escapeHtml(v)
                    : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
                const cardItem = document.createElement('div');
                cardItem.className = `discard-current-card-item ${isHuman ? 'is-human' : ''}`;
                cardItem.innerHTML = `
                    <span class="player-lbl" style="color:${color}">${esc(choice.playerName || '玩家')}</span>
                    ${isHuman ? '<span class="player-you-pill">你</span>' : ''}
                    <span class="card-val-badge">${esc(displayValue)}</span>
                    ${cardObj.gear ? '<span title="齒輪" style="color:#ffd27f; font-size:0.85rem;">⚙</span>' : ''}
                `;
                currentTrickList.appendChild(cardItem);
            });
        } else {
            const placeholder = document.createElement('div');
            placeholder.className = 'played-placeholder';
            placeholder.style.cssText = 'color:#888; font-size:0.9rem; padding:8px 0;';
            placeholder.textContent = (gameState && gameState.currentRoundAIChoices !== null) ? '（等待確認出牌）' : '（尚未出牌）';
            currentTrickList.appendChild(placeholder);
        }
    }

    if (playerHistoryList) {
        playerHistoryList.innerHTML = '';
        const players = (gameState && Array.isArray(gameState.players)) ? gameState.players : [];
        players.forEach(player => {
            const isHuman = (player.id === humanId);
            const roleKey = (player.roleCard && player.roleCard.includes('時魔')) ? '時魔' : player.roleCard;
            const color = ROLE_COLORS[roleKey] || '#ccc';

            const row = document.createElement('div');
            row.className = `discard-player-history-row ${isHuman ? 'is-human' : ''}`;

            const historyArr = uiMinuteHistory[player.id] || [];
            let chipsHtml = '';
            for (let i = 0; i < UI_HISTORY_LIMIT; i++) {
                const val = historyArr[i];
                if (val !== undefined && val !== null) {
                    chipsHtml += `<span class="discard-history-chip">${val}</span>`;
                } else {
                    chipsHtml += `<span class="discard-history-chip empty">—</span>`;
                }
            }

            const safeName = (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                ? window.escapeHtml(player.name)
                : String(player.name ?? '');
            row.innerHTML = `
                <div class="discard-player-history-name">
                    <span style="color:${color}; font-weight:700;">${safeName}</span>
                    ${isHuman ? '<span class="player-you-pill">你</span>' : ''}
                </div>
                <div class="discard-player-history-chips">${chipsHtml}</div>
            `;
            playerHistoryList.appendChild(row);
        });
    }

    // 2. 依回合記錄時間線（展示本局所有回合各玩家出牌）
    if (timelineList) {
        timelineList.innerHTML = '';
        if (allPlayed.length === 0) {
            const emptyTip = document.createElement('div');
            emptyTip.className = 'discard-empty-placeholder';
            emptyTip.style.cssText = 'text-align: center; color: #888; padding: 25px 0; font-size: 0.95rem;';
            emptyTip.textContent = t('ui.discard_pile.empty') || '本局尚未打出任何卡牌。';
            timelineList.appendChild(emptyTip);
        } else {
            // 依回合 (roundMarker) 分群
            const groupsByTrick = {};
            allPlayed.forEach(item => {
                const tr = item.roundMarker || 1;
                if (!groupsByTrick[tr]) groupsByTrick[tr] = [];
                groupsByTrick[tr].push(item);
            });

            // 由最新回合往最舊回合排
            const sortedTricks = Object.keys(groupsByTrick)
                .map(Number)
                .sort((a, b) => b - a);

            const escText = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                ? window.escapeHtml(v)
                : String(v ?? '');
            sortedTricks.forEach(tr => {
                const trickCards = groupsByTrick[tr];
                const trickCardEl = document.createElement('div');
                trickCardEl.className = 'discard-trick-card';

                const trickTitle = t('ui.discard_pile.trick_title', { trick: tr }) || `第 ${tr} 回合`;

                const trickHeaderEl = document.createElement('div');
                trickHeaderEl.className = 'discard-trick-header';
                trickHeaderEl.innerHTML = `
                    <span>${escText(trickTitle)}</span>
                    <span style="font-weight: normal; font-size: 0.8rem; color: #ffd27f;">共出 ${trickCards.length} 張</span>
                `;
                trickCardEl.appendChild(trickHeaderEl);

                const entriesEl = document.createElement('div');
                entriesEl.className = 'discard-trick-entries';

                // 回合內卡牌依點數由大到小展示（面朝下暗棄牌排於末位且不揭露數值）
                [...trickCards].sort((a, b) => {
                    const va = (a.faceDown || typeof a.value !== 'number') ? -1 : a.value;
                    const vb = (b.faceDown || typeof b.value !== 'number') ? -1 : b.value;
                    return vb - va;
                }).forEach(cardItem => {
                    const chip = document.createElement('div');
                    const isHuman = !!cardItem.isHuman;
                    chip.className = `discard-entry-chip ${isHuman ? 'is-human' : ''} ${cardItem.faceDown ? 'is-face-down' : ''}`;
                    const tag = isHuman ? '★我:' : `${resolveCurrentPlayerName(cardItem, gameState)}:`;
                    const faceDownLabel = (t && t('ui.discard_pile.face_down_card')) || '覆蓋棄牌';
                    const valText = cardItem.faceDown ? `[ ${faceDownLabel} ]` : `[ ${cardItem.value} ]`;
                    chip.innerHTML = `
                        <span class="entry-player">${escText(tag)}</span>
                        <span class="entry-card-val">${escText(valText)}</span>
                        ${(!cardItem.faceDown && cardItem.gear) ? `<span class="entry-gear" title="${escText(cardItem.gear)}">⚙</span>` : ''}
                    `;
                    entriesEl.appendChild(chip);
                });

                trickCardEl.appendChild(entriesEl);
                timelineList.appendChild(trickCardEl);
            });
        }
    }

    // 3. 數字盤 (1~60) 矩陣（標註全場已公開打出的卡牌與玩家；面朝下暗棄牌絕不標記）
    if (matrixGrid) {
        matrixGrid.innerHTML = '';
        const playedMap = new Map();
        allPlayed.forEach(item => {
            if (!item || item.faceDown || typeof item.value !== 'number') return;
            playedMap.set(item.value, item);
        });

        const escMatrix = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
            ? window.escapeHtml(v)
            : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

        for (let v = 1; v <= 60; v++) {
            const cell = document.createElement('div');
            const found = playedMap.get(v);
            if (found) {
                const isHuman = !!found.isHuman;
                cell.className = `matrix-cell played ${isHuman ? 'is-human' : ''}`;
                const who = isHuman ? '你' : resolveCurrentPlayerName(found, gameState);
                cell.title = `[${v}] 由 ${who} (第 ${found.roundMarker} 回合) 打出`;
                const subTag = isHuman ? '★我' : formatDiscardPlayerShortTag(found, gameState);
                cell.innerHTML = `
                    <span class="cell-num">${v}</span>
                    <span class="cell-sub">${escMatrix(subTag)}</span>
                `;
            } else {
                cell.className = 'matrix-cell unplayed';
                cell.title = `[${v}] 尚未打出`;
                cell.innerHTML = `<span class="cell-num">${v}</span>`;
            }
            matrixGrid.appendChild(cell);
        }
    }
}
