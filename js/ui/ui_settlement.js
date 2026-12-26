// js/ui/ui_settlement.js
// 局末／終局結算面板、特殊勝利進度、回憶故事彈窗、下一回合自動倒數與開局過場彈窗

function renderSpecialVictoryProgress(gameState, container) {
    if (!container || !gameState || !Array.isArray(gameState.players)) return;

    const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
        ? window.escapeHtml(v)
        : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const t = (key, params) => (window.i18n ? window.i18n.t(key, params) : null);
    const currentMode = gameState.gameMode || (typeof getGameMode === 'function' ? getGameMode() : (gameState.players.length === 3 ? '3P' : '5P'));

    const sectionTitle = t('ui.special_victory.title') || '★ 特殊勝利達成進度';

    let cardsHtml = '';

    if (currentMode === '3P') {
        // --- 3P 指針生還競速模式 ---
        const title3p = t('ui.special_victory.mode_3p_title') || '◈ 3P 指針競速對決';
        const desc3p = t('ui.special_victory.mode_3p_desc') || '純指針 GP 積分爭奪賽 (以最高積分獲勝)';

        const pointerBadges = gameState.players.map(p => {
            const roleName = p.roleCard || p.name;
            if (p.isEjected) {
                const defTag = t('ui.special_victory.defeated_tag') || '☠ 遭吞噬';
                return `<span class="sv-tag sv-tag-danger">${esc(roleName)}: ${esc(defTag)} (${esc(p.score ?? 0)}分)</span>`;
            } else {
                const survTag = t('ui.special_victory.survived_tag', { gears: p.gearCards ?? 0 }) || `⛨ 生還 (${p.gearCards ?? 0} GP)`;
                return `<span class="sv-tag sv-tag-safe">${esc(roleName)}: ${esc(survTag)} (${esc(p.score ?? 0)}分)</span>`;
            }
        }).join(' ');

        cardsHtml = `
            <div class="special-victory-card mode-3p">
                <div class="sv-card-head">
                    <div class="sv-card-title" style="color: #a29bfe;">
                        <span>${esc(title3p)}</span>
                    </div>
                    <span class="sv-card-status sv-status-progress">3P 競速</span>
                </div>
                <div style="font-size:0.8rem; color:#aaa; margin-bottom:6px;">${esc(desc3p)}</div>
                <div class="sv-card-details">
                    ${pointerBadges}
                </div>
            </div>
        `;
    } else {
        // --- 5P 陣營扮演模式 (三大特殊勝利) ---
        // 1. 時之惡陣營：完全狩獵
        const timeDemons = gameState.players.filter(p => p.type === '時魔');
        const totalDemons = timeDemons.length || 3;
        const ejectedCount = timeDemons.filter(p => p.hasEverBeenEjected).length;
        const isHuntComplete = (totalDemons > 0 && ejectedCount >= totalDemons);
        const huntPercent = Math.min(100, Math.round((ejectedCount / totalDemons) * 100));

        const huntTitle = t('ui.special_victory.demon_hunt_title') || '◆ 時之惡：完全狩獵（獎勵分）';
        const huntDesc = t('ui.special_victory.demon_hunt_desc') || '第 2 / 3 / 4 局結束前將所有時魔各吞噬一次，依序獲得 +6 / +4 / +2 獎勵分';
        const huntStatusText = isHuntComplete
            ? (t('ui.special_victory.demon_hunt_status_achieved') || '✦ 達成 (狩獵完成)')
            : (t('ui.special_victory.demon_hunt_status_in_progress', { current: ejectedCount }) || `進行中 (${ejectedCount}/${totalDemons})`);

        const tagEjected = t('ui.special_victory.ejected_tag') || '☠ 已吞噬';
        const tagNotEjected = t('ui.special_victory.not_ejected_tag') || '⛨ 未曾被吞噬';

        const demonBadges = timeDemons.map(p => {
            const roleName = p.roleCard || p.name;
            if (p.hasEverBeenEjected) {
                return `<span class="sv-tag sv-tag-danger">${esc(roleName)}: ${esc(tagEjected)}</span>`;
            } else {
                return `<span class="sv-tag sv-tag-safe">${esc(roleName)}: ${esc(tagNotEjected)}</span>`;
            }
        }).join(' ');

        // 2. 受詛者陣營：記憶之鎖 (在鐘面鎖定 12 張珍貴卡)
        const lockedPreciousList = [];
        if (Array.isArray(gameState.clockFace)) {
            gameState.clockFace.forEach(spot => {
                if (Array.isArray(spot.cards)) {
                    spot.cards.forEach(card => {
                        if (card.isPrecious && card.isLocked) {
                            lockedPreciousList.push({ spot: spot.position, number: card.number });
                        }
                    });
                }
            });
        }
        const lockedCount = lockedPreciousList.length;
        const isLockComplete = (lockedCount >= 12);
        const lockPercent = Math.min(100, Math.round((lockedCount / 12) * 100));

        const lockTitle = t('ui.special_victory.curse_lock_title') || '◈ 受詛者：記憶之鎖';
        const lockDesc = t('ui.special_victory.curse_lock_desc') || '在鐘面上鎖定 12 張珍貴卡';
        const lockStatusText = isLockComplete
            ? (t('ui.special_victory.curse_lock_status_achieved') || '✦ 達成 (記憶解放)')
            : (t('ui.special_victory.curse_lock_status_in_progress', { current: lockedCount }) || `進行中 (${lockedCount}/12)`);

        const lockedMarksPrefix = t('ui.special_victory.locked_marks') || '已鎖定刻度：';
        const lockedNoneText = t('ui.special_victory.locked_none') || '無';
        const lockedBadges = lockedPreciousList.length > 0
            ? lockedPreciousList.map(item => `<span class="sv-tag sv-tag-lock">◈ ${esc(item.spot)}點 (${esc(item.number)}★)</span>`).join(' ')
            : `<span style="color:#777; font-size:0.75rem;">${esc(lockedNoneText)}</span>`;

        // 3. 時魔陣營：吞噬時之惡
        const sinPlayer = gameState.players.find(p => p.type === '時之惡');
        const isSinEjected = sinPlayer ? (sinPlayer.isEjected || sinPlayer.hasEverBeenEjected) : false;
        const demonVicTitle = t('ui.special_victory.time_demon_victory_title') || '◆ 時魔陣營：吞噬時之惡';
        const demonVicDesc = t('ui.special_victory.time_demon_victory_desc') || '耗盡時之惡 GP 並將其吞噬出局';
        const demonVicStatusText = isSinEjected
            ? (t('ui.special_victory.time_demon_status_achieved') || '✦ 達成 (時之惡已被吞噬)')
            : (t('ui.special_victory.time_demon_status_in_progress', { gears: sinPlayer ? sinPlayer.gearCards : 0 }) || `未達成 (時之惡存活，剩餘 ${sinPlayer ? sinPlayer.gearCards : 0} GP)`);

        const curRound = Number(gameState.gameRound) || 1;
        const huntBonusTip = isHuntComplete
            ? '已完成完全狩獵'
            : (curRound <= 2 ? '本局達成 +6｜第 3 局 +4｜第 4 局 +2' : (curRound === 3 ? '本局達成 +4｜第 4 局 +2' : (curRound === 4 ? '本局達成 +2' : '已過獎勵分門檻')));
        const lockBonusTip = isLockComplete
            ? '已完成記憶之鎖'
            : (curRound <= 2 ? '本局達成 +6｜第 3 局 +4｜第 4 局 +2（第 5 局缺 1 張 -2 分）' : (curRound === 3 ? '本局達成 +4｜第 4 局 +2（第 5 局缺 1 張 -2 分）' : (curRound === 4 ? '本局達成 +2（第 5 局缺 1 張 -2 分）' : `終局判定：目前缺少 ${Math.max(0, 12 - lockedCount)} 張（每缺 1 張 -2 分）`)));

        const sczPlayer = gameState.players.find(p => p.type === '受詛者');
        const showHuntCard = gameState.players.length === 5;
        const huntCardHtml = showHuntCard ? `
            <!-- 時之惡：完全狩獵 -->
            <div class="special-victory-card demon-hunt ${isHuntComplete ? 'achieved' : ''}">
                <div class="sv-card-head">
                    <div class="sv-card-title" style="color: #feca57;">
                        <span>${esc(huntTitle)}</span>
                    </div>
                    <span class="sv-card-status ${isHuntComplete ? 'sv-status-achieved' : 'sv-status-progress'}">${esc(huntStatusText)}</span>
                </div>
                <div style="font-size:0.8rem; color:#aaa; margin-bottom:2px;">${esc(huntDesc)}</div>
                <div style="font-size:0.75rem; color:#feca57; margin-bottom:4px;">${esc(huntBonusTip)}</div>
                <div class="sv-progress-bar-bg">
                    <div class="sv-progress-bar-fill sv-fill-gold" style="width: ${huntPercent}%;"></div>
                </div>
                <div class="sv-card-details">
                    ${demonBadges}
                </div>
            </div>
        ` : '';
        const sczCardHtml = sczPlayer ? `
            <!-- 受詛者：記憶之鎖 -->
            <div class="special-victory-card curse-lock ${isLockComplete ? 'achieved' : ''}">
                <div class="sv-card-head">
                    <div class="sv-card-title" style="color: #00d2d3;">
                        <span>${esc(lockTitle)}</span>
                    </div>
                    <span class="sv-card-status ${isLockComplete ? 'sv-status-achieved' : 'sv-status-progress'}">${esc(lockStatusText)}</span>
                </div>
                <div style="font-size:0.8rem; color:#aaa; margin-bottom:2px;">${esc(lockDesc)}</div>
                <div style="font-size:0.75rem; color:#7ef9ff; margin-bottom:4px;">${esc(lockBonusTip)}</div>
                <div class="sv-progress-bar-bg">
                    <div class="sv-progress-bar-fill sv-fill-cyan" style="width: ${lockPercent}%;"></div>
                </div>
                <div class="sv-card-details">
                    <span style="font-size:0.75rem; color:#888;">${esc(lockedMarksPrefix)}</span>
                    ${lockedBadges}
                </div>
            </div>
        ` : '';

        cardsHtml = `
            ${huntCardHtml}

            ${sczCardHtml}

            <!-- 時魔陣營：吞噬時之惡 -->
            <div class="special-victory-card time-demon ${isSinEjected ? 'achieved' : ''}">
                <div class="sv-card-head">
                    <div class="sv-card-title" style="color: #ff6b6b;">
                        <span>${esc(demonVicTitle)}</span>
                    </div>
                    <span class="sv-card-status ${isSinEjected ? 'sv-status-achieved' : 'sv-status-failed'}">${esc(demonVicStatusText)}</span>
                </div>
                <div style="font-size:0.8rem; color:#aaa; margin-bottom:4px;">${esc(demonVicDesc)}</div>
                <div class="sv-progress-bar-bg">
                    <div class="sv-progress-bar-fill sv-fill-red" style="width: ${isSinEjected ? 100 : 0}%;"></div>
                </div>
            </div>
        `;
    }

    container.innerHTML = `
        <div class="special-victory-header">
            <span>${esc(sectionTitle)}</span>
            <span style="font-size:0.75rem; color:#888; font-weight:normal;">${esc(currentMode)} 模式</span>
        </div>
        <div class="special-victory-grid">
            ${cardsHtml}
        </div>
    `;
    container.style.display = 'block';
}

function renderGameOverPanel(gameState) {
    const overlay = document.getElementById('game-over-overlay');
    const titleEl = document.getElementById('winner-title');
    const subEl = document.getElementById('winner-subtitle');
    const listEl = document.getElementById('game-over-ranking-list');

    if (!overlay || !listEl) return;

    // 1. 判斷陣營勝負 (優先讀取核心產生的權威終局欄位，無欄位時再依模式安全回退)
    const sinPlayer = gameState.players.find(p => p.type === '時之惡');
    const timeDemons = gameState.players.filter(p => p.type === '時魔');
    const aliveDemons = timeDemons.filter(p => !p.isEjected);

    const isPureGame = typeof gameState.gameMode === 'string' && gameState.gameMode.startsWith('PURE');

    let winnerText = "遊戲結束";
    let subText = "";
    let titleColor = "#fff";

    if (isPureGame) {
        const sortedPure = gameState.players.slice().sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            const ejectDiff = (a.ejectionCount || 0) - (b.ejectionCount || 0);
            if (ejectDiff !== 0) return ejectDiff;
            return (b.bestRoundGear || 0) - (a.bestRoundGear || 0);
        });
        const topPlayer = sortedPure[0];
        const isPureTie = Boolean(gameState.isScoreTie || (Array.isArray(gameState.winners) && gameState.winners.length > 1));
        winnerText = isPureTie
            ? "✦ 積分平手！"
            : (topPlayer ? `✦ ${topPlayer.name} 獲勝！` : "⧖ 遊戲結束");
        subText = `純競標模式 (${gameState.players.length}P) · 總積分最高者勝出`;
        titleColor = "#ffd27f";
    } else if (gameState.victoryType === 'faction' && gameState.victoryTeam === '時魔') {
        winnerText = "✦ 時魔陣營 獲勝！";
        subText = gameState.winReason === 'sin_hunger_ejected' ? "時之惡因飢餓被吞噬" : "時之惡已被吞噬";
        titleColor = "#ff6b6b"; // 時魔紅
    } else if (gameState.victoryType === 'faction' && gameState.victoryTeam === '時之惡') {
        winnerText = "◆ 時之惡陣營 獲勝！";
        subText = "場上時魔已全數被吞噬";
        titleColor = "#feca57"; // 時之惡黃
    } else if (gameState.victoryType === 'score') {
        winnerText = gameState.isScoreTie ? "⧖ 遊戲結束（積分平手）" : "⧖ 遊戲結束";
        if (gameState.winReason === 'all_time_demons_ejected') {
            subText = "所有時魔皆被吞噬，依累積積分結算";
        } else if (gameState.winReason === 'simultaneous_elimination') {
            subText = "雙方陣營同時失去存活角色，依累積積分結算";
        } else {
            subText = "結算最終積分";
        }
        titleColor = "#ffd27f";
    } else if (gameState.gameMode !== '3P' && sinPlayer && sinPlayer.isEjected && aliveDemons.length > 0) {
        winnerText = "✦ 時魔陣營 獲勝！";
        subText = "時之惡已被吞噬";
        titleColor = "#ff6b6b"; // 時魔紅
    } else if (gameState.gameMode !== '3P' && sinPlayer && !sinPlayer.isEjected && aliveDemons.length === 0) {
        winnerText = "◆ 時之惡陣營 獲勝！";
        subText = "場上時魔已全數被吞噬";
        titleColor = "#feca57"; // 時之惡黃
    } else {
        // 時間到 (回合數滿) 或舊資料回退
        winnerText = "⧖ 遊戲結束";
        subText = "結算最終積分";
    }

    if (titleEl) {
        titleEl.textContent = winnerText;
        titleEl.style.color = titleColor;
        titleEl.style.textShadow = `0 0 15px ${titleColor}`;
    }
    if (subEl) subEl.textContent = subText;

    // 特殊勝利達成進度渲染
    let svContainer = document.getElementById('special-victory-progress-container');
    if (!svContainer && subEl && subEl.parentNode) {
        svContainer = document.createElement('div');
        svContainer.id = 'special-victory-progress-container';
        svContainer.className = 'special-victory-section';
        subEl.parentNode.insertBefore(svContainer, subEl.nextSibling);
    }
    if (svContainer) {
        renderSpecialVictoryProgress(gameState, svContainer);
    }

    // 2. 積分排序
    const sortedPlayers = [...gameState.players].sort((a, b) => b.score - a.score);

    // 渲染第 1 層 MVP / 冠軍高光卡
    const mvpPlayer = sortedPlayers[0];
    const mvpNameEl = document.getElementById('game-over-mvp-name');
    const mvpMetaEl = document.getElementById('game-over-mvp-meta');
    if (mvpNameEl && mvpPlayer) {
        const mvpRole = window.i18n ? window.i18n.getRoleName(mvpPlayer.roleCard || mvpPlayer.type) : (mvpPlayer.roleCard || mvpPlayer.type);
        mvpNameEl.textContent = `★ ${mvpPlayer.name} (${mvpRole})`;
        if (mvpMetaEl) {
            const humanId = (typeof getCurrentHumanPlayerId === 'function')
                ? getCurrentHumanPlayerId()
                : ((typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1');
            const humanPlayer = gameState.players.find(p => p.id === humanId);
            const humanRank = sortedPlayers.findIndex(p => p.id === humanId) + 1;
            const myScore = humanPlayer ? humanPlayer.score : 0;
            const myRankLabel = window.i18n ? window.i18n.t('ui.settlement.player_standing') : '您的名次';
            mvpMetaEl.textContent = `最高總分：${mvpPlayer.score} 分 ｜ ${myRankLabel}：第 ${humanRank} 名 (${myScore} 分)`;
        }
    }

    // 重置第 2 層詳細抽屜為收折狀態
    const detailsDrawer = document.querySelector('.settlement-details-drawer');
    if (detailsDrawer) {
        detailsDrawer.open = false;
    }

    // 3. 生成列表 HTML
    listEl.innerHTML = '';
    sortedPlayers.forEach((p, index) => {
        const rank = index + 1;
        const row = document.createElement('div');
        row.className = `rank-row rank-${rank}`;
        if (p.isEjected) row.classList.add('dead');

        // 獎牌圖示
        let medal = `#${rank}`;
        if (rank === 1) medal = '★ 1';
        else if (rank === 2) medal = '★ 2';
        else if (rank === 3) medal = '★ 3';

        // 角色顏色
        const roleKey = (p.roleCard && p.roleCard.includes('時魔')) ? '時魔' : p.roleCard;
        const color = (window.UI_CONFIG?.ROLE_COLORS && window.UI_CONFIG.ROLE_COLORS[roleKey]) || '#ccc';

        // 戰術榮譽高光標籤 (Match Highlights)
        let highlight = '';
        if (rank === 1) {
            highlight = (window.i18n ? window.i18n.t('ui.match_highlights.champion') : null) || '★ 榮耀之冠';
        } else if (p.hourCards && p.hourCards.length >= 3) {
            highlight = (window.i18n ? window.i18n.t('ui.match_highlights.collector') : null) || '◆ 記憶收藏家';
        } else if (!p.isEjected && p.gearCards > 0) {
            highlight = (window.i18n ? window.i18n.t('ui.match_highlights.survivor') : null) || '⛨ 堅毅生還';
        } else if (p.type === '時之惡') {
            highlight = (window.i18n ? window.i18n.t('ui.match_highlights.hunter') : null) || '◆ 終焉獵手';
        } else if (p.type === '受詛者' && (p.hourCards || []).some(c => c.isPrecious)) {
            highlight = (window.i18n ? window.i18n.t('ui.match_highlights.destiny') : null) || '✦ 命運探索者';
        } else if (['時針', '分針', '秒針'].includes(p.roleCard)) {
            highlight = (window.i18n ? window.i18n.t('ui.match_highlights.awakened') : null) || '⧖ 覺醒者';
        }

        const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
            ? window.escapeHtml(v)
            : String(v ?? '');
        const highlightHtml = highlight ? `<span class="rank-highlight-tag">${esc(highlight)}</span>` : '';

        row.innerHTML = `
            <div class="rank-medal">${medal}</div>
            <div style="text-align:left; color:${color}; font-weight:bold;">${esc(p.name)} ${p.isEjected ? '(☠)' : ''} ${highlightHtml}</div>
            <div style="font-size:0.85rem; color:#aaa;">${esc(p.roleCard)}</div>
            <div style="font-family:monospace; font-size:1.2rem; font-weight:bold;">${p.score}</div>
        `;
        listEl.appendChild(row);
    });

    // M3-1（B）：最終局也在終局面板顯示同一區「本局回顧」。
    // 共用 renderPostGameReviewHtml，只讀 endGameRound 凍結的 lastReviewSummary
    // 快照（最後一局的每局回顧），不是整場加總。沒有摘要時不顯示。
    // 插入點在排行榜下方（抽屜內容內）；主按鈕在面板頂部，不會被遮住。
    // 重複渲染時先移除舊的，避免重複。
    const existingGameOverReview = document.getElementById('game-over-review');
    if (existingGameOverReview) existingGameOverReview.remove();
    const gameOverHumanId = (typeof getCurrentHumanPlayerId === 'function')
        ? getCurrentHumanPlayerId()
        : ((typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1');
    const gameOverReviewHtml = renderPostGameReviewHtml(gameState, gameOverHumanId);
    if (gameOverReviewHtml && listEl.parentNode) {
        const reviewEl = document.createElement('div');
        reviewEl.id = 'game-over-review';
        reviewEl.innerHTML = gameOverReviewHtml;
        listEl.parentNode.insertBefore(reviewEl, listEl.nextSibling);
    }

    // 終局回顧：最後一局回顧區下方加整場回顧區（同一抽屜、同一收合狀態）。
    // 只讀 endGame 凍結的 lastGameReviewSummary 快照；沒有整場歷史時顯示「無資料」。
    // 重複渲染時先移除舊的，避免重複。
    const existingGameEndReview = document.getElementById('game-over-game-review');
    if (existingGameEndReview) existingGameEndReview.remove();
    const gameEndReviewHtml = renderGameEndReviewHtml(gameState, gameOverHumanId);
    if (gameEndReviewHtml) {
        const gameEndReviewEl = document.createElement('div');
        gameEndReviewEl.id = 'game-over-game-review';
        gameEndReviewEl.innerHTML = gameEndReviewHtml;
        const gameEndAnchor = document.getElementById('game-over-review') || listEl;
        if (gameEndAnchor && gameEndAnchor.parentNode) {
            gameEndAnchor.parentNode.insertBefore(gameEndReviewEl, gameEndAnchor.nextSibling);
        }
    }

    // 顯示視窗
    openModal(overlay, document.getElementById('btn-restart-game') || undefined);
}

// 綁定按鈕事件
document.addEventListener('DOMContentLoaded', () => {

    // 綁定遊戲結束面板按鈕
    const btnRestart = document.getElementById('btn-restart-game');
    const btnCloseGO = document.getElementById('btn-close-gameover');
    const goOverlay = document.getElementById('game-over-overlay');

    if (btnRestart) {
        btnRestart.addEventListener('click', () => {
            // 重新整理頁面是最乾淨的重置方式
            location.reload();
        });
    }

    if (btnCloseGO && goOverlay) {
        btnCloseGO.addEventListener('click', () => {
            closeModal(goOverlay);
        });
    }

    const btnStartNextRound = document.getElementById('btn-start-next-round');
    const readyOverlay = document.getElementById('round-ready-overlay');
    const readyCloseBtn = document.getElementById('round-ready-close-btn');

    if (readyOverlay) {
        // 建立共通的執行函式
        const proceedToNextRound = () => {
            // 播放確認音效
            if (window.gameAudio && typeof window.gameAudio.playConfirm === 'function') {
                window.gameAudio.playConfirm();
            }
            // 關閉視窗
            closeModal(readyOverlay);
            // 執行更新 UI 的動作 (揭曉新局)
            if (nextRoundCallback) {
                nextRoundCallback();
                nextRoundCallback = null;
            }
        };

        // 1. 點擊「準備完成」按鈕
        if (btnStartNextRound) {
            btnStartNextRound.addEventListener('click', proceedToNextRound);
        }

        // 2. 點擊右上角的「X」
        if (readyCloseBtn) {
            readyCloseBtn.addEventListener('click', proceedToNextRound);
        }

        // 3. 點擊視窗外圍背景 (半透明黑色遮罩)
        readyOverlay.addEventListener('click', (e) => {
            if (e.target === readyOverlay) {
                proceedToNextRound();
            }
        });
    }

});

// --- 顯示卡片故事視窗 ---
function showCardStory(card) {
    const overlay = document.getElementById('story-overlay');
    const titleEl = document.getElementById('story-title');
    const contentEl = document.getElementById('story-content');

    if (!overlay || !titleEl || !contentEl) return;

    const age = card.ageGroup || '未知';
    const num = card.number;
    const localizedAge = window.i18n ? window.i18n.getAgeGroupName(age) : age;
    const preciousTag = window.i18n ? window.i18n.t('ui.labels.precious', '★ 珍貴') : '★ 珍貴';
    const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
        ? window.escapeHtml(v)
        : String(v ?? '');
    const isPrecious = card.isPrecious ? `<span style="color:#ffd27f;">${esc(preciousTag)}</span>` : '';

    titleEl.innerHTML = `<span class="material-symbols-outlined icon-inline">menu_book</span> ${esc(localizedAge)} ${esc(num)} ${isPrecious}`;

    // 從資料庫取得故事 (支援多語系獨立故事模組)
    const storyText = (typeof window.getHourCardStory === 'function')
        ? window.getHourCardStory(age, num)
        : ((window.GAME_DATA?.HOUR_STORIES?.[age]?.[num]) || `這是一張尚未被發掘記憶的卡片...`);

    // 轉義後再替換換行符號為 <br>
    contentEl.innerHTML = esc(storyText).replace(/\n/g, '<br>');

    openModal(overlay, document.getElementById('story-close-btn') || undefined);

    // ✅ 新增：打開故事時切換為故事 BGM
    if (window.gameAudio && typeof window.gameAudio.switchBGM === 'function') {
        window.gameAudio.switchBGM('story', card);
    }
}

// --- 事件驅動＋毫秒級自動進入下一回合計時器（三類獨立排程：opening / roundEnd / fastForward）---
window.AutoNextRoundTimer = {
    // roundEnd 排程域（保留既有欄位名相容第一階段測試）
    generationId: 0,
    timerId: null,
    uiRefreshTimerId: null,
    cancelEffectWait: null,
    deadlineAt: null,
    remainingMs: 0,
    totalMs: 0,
    remainingSeconds: 0,
    targetRoundMarker: null,
    targetGameRound: null,
    isPaused: false,
    isWaitingEffects: false,
    isCountdownActive: false,
    pausedGameState: null,

    // opening 排程域（獨立 generation 與暫停狀態）
    openingGen: 0,
    openingTimerId: null,
    openingDeadlineAt: null,
    openingRemainingMs: 0,
    isOpeningPending: false,
    openingPaused: false,
    openingTargetGameRound: null,
    openingGameState: null,

    // fastForward 排程域（8 態狀態機：idle | running | waiting_effects | waiting_core | blocked | cancelled | completed | ended）
    fastForward: {
        gen: 0,
        active: false,
        status: 'idle',
        timerId: null,
        cancelEffectWait: null,
        targetGameRound: null,
        stepsTaken: 0,
        safetyMaxSteps: 16,
        paused: false,
        lastReason: null,
        blockReason: null,
        gameState: null
    },

    getModeDurations() {
        const uiCfg = (typeof window !== 'undefined' && window.UI_CONFIG) ? window.UI_CONFIG : null;
        const mode = (uiCfg && typeof uiCfg.AUTO_NEXT_ROUND_MODE === 'string') ? uiCfg.AUTO_NEXT_ROUND_MODE : 'smooth';
        const presets = (uiCfg && uiCfg.AUTO_NEXT_ROUND_PRESETS) || {
            smooth: { normalMs: 2000, majorMs: 2500 },
            relaxed: { normalMs: 3500, majorMs: 5000 },
            manual: { normalMs: null, majorMs: null }
        };
        return presets[mode] || presets.smooth || { normalMs: 2000, majorMs: 2500 };
    },

    getCurrentMode() {
        const uiCfg = (typeof window !== 'undefined' && window.UI_CONFIG) ? window.UI_CONFIG : null;
        const mode = (uiCfg && typeof uiCfg.AUTO_NEXT_ROUND_MODE === 'string') ? uiCfg.AUTO_NEXT_ROUND_MODE : 'smooth';
        return (mode === 'smooth' || mode === 'relaxed' || mode === 'manual') ? mode : 'smooth';
    },

    hasPendingTurnAction(gameState) {
        if (!gameState) return true;
        const humanId = (typeof window !== 'undefined' && typeof window.getEffectiveHumanPlayerId === 'function')
            ? window.getEffectiveHumanPlayerId()
            : 'SM_1';
        if (typeof window !== 'undefined' && typeof window.hasActivePendingPrompt === 'function') {
            return window.hasActivePendingPrompt(gameState, humanId);
        }
        return Boolean(
            gameState.waitingMinuteHandChoice ||
            gameState.waitingCursedProtectChoice ||
            gameState.waitingAngelProtectChoice ||
            gameState.waitingAngelFlightChoice ||
            gameState.waitingSinPreRoundDiscard ||
            gameState.waitingAngelHumanBidFirst ||
            gameState.waitingAngelOpenBidAck ||
            gameState.waitingSecondHandFinalChoice ||
            gameState.currentRoundAIChoices !== null ||
            gameState.waitingHourChoice ||
            gameState.isPlayingMinuteClash ||
            (Array.isArray(gameState.hourPickOrder) && gameState.hourPickOrder.length > 0) ||
            (Array.isArray(gameState.currentDrawnHourCards) && gameState.currentDrawnHourCards.length > 0)
        );
    },

    shouldPauseForContext(gameState) {
        if (!gameState || gameState.isOnlineMatch) return false;
        const isAway = (typeof window !== 'undefined' && typeof window.isPlayerAwayFromGame === 'function' && window.isPlayerAwayFromGame());
        const isReadingBanner = (typeof window !== 'undefined' && window.MajorEventBanner && typeof window.MajorEventBanner.isReading === 'function' && window.MajorEventBanner.isReading());
        const isTutorialBlocking = Boolean(
            typeof window !== 'undefined' &&
            window.TutorialModeManager &&
            (
                (typeof window.TutorialModeManager.isBlockingAutoAdvance === 'function' && window.TutorialModeManager.isBlockingAutoAdvance()) ||
                (typeof window.TutorialModeManager.isAwaitingClickAck === 'function' && window.TutorialModeManager.isAwaitingClickAck())
            )
        );
        return Boolean(isAway || isReadingBanner || isTutorialBlocking);
    },

    _setButtonCountdownText() {
        const nextStepBtn = document.getElementById('next-step-btn');
        if (!nextStepBtn || nextStepBtn.disabled) return;
        const sec = Math.max(1, this.remainingSeconds || Math.ceil(this.remainingMs / 1000) || 1);
        nextStepBtn.textContent = window.i18n ? window.i18n.t('ui.buttons.next_round_countdown', { sec }) : `下一回合 (${sec}s)`;
    },

    _resetButtonLabel() {
        const nextStepBtn = document.getElementById('next-step-btn');
        if (nextStepBtn && typeof nextStepBtn.textContent === 'string' && nextStepBtn.textContent.includes('(')) {
            nextStepBtn.textContent = window.i18n ? window.i18n.t('ui.buttons.next_round') : '下一回合';
        }
    },

    _clearCountdownTimers() {
        if (this.timerId !== null) {
            clearTimeout(this.timerId);
            this.timerId = null;
        }
        if (this.uiRefreshTimerId !== null) {
            clearInterval(this.uiRefreshTimerId);
            this.uiRefreshTimerId = null;
        }
        this.deadlineAt = null;
        this.isCountdownActive = false;
    },

    _canAdvanceState(gs) {
        if (!gs || gs.gameEnded || gs.isOnlineMatch || gs.phase !== 'idle') return false;
        if (gs.roundMarker > 12) return false;
        if (this.hasPendingTurnAction(gs)) return false;
        return true;
    },

    // 統一優先次序：終局 -> 人類待決 -> 非 idle -> manual（含觀戰） -> 確認觀戰 900ms -> 一般 smooth/relaxed
    _resolveRoundEndPolicy(gameState, modeOverride = null) {
        if (!gameState || gameState.gameEnded || gameState.endGameFinalized) {
            return { allow: false, waitMs: null, reason: 'game_ended' };
        }
        if (gameState.isOnlineMatch) {
            return { allow: false, waitMs: null, reason: 'online_match' };
        }
        if (this.hasPendingTurnAction(gameState)) {
            return { allow: false, waitMs: null, reason: 'pending_action' };
        }
        if (gameState.phase !== 'idle' || gameState.roundMarker > 12) {
            return { allow: false, waitMs: null, reason: 'not_idle' };
        }

        const uiCfg = (typeof window !== 'undefined' && window.UI_CONFIG) ? window.UI_CONFIG : null;
        const mode = (modeOverride === 'smooth' || modeOverride === 'relaxed' || modeOverride === 'manual')
            ? modeOverride
            : this.getCurrentMode();
        if (mode === 'manual') {
            return { allow: false, waitMs: null, reason: 'manual' };
        }

        const specFn = (typeof window !== 'undefined' && typeof window.getHumanSpectatorStatus === 'function')
            ? window.getHumanSpectatorStatus
            : null;
        const spec = specFn ? specFn(gameState) : null;
        if (spec && spec.canAccelerate) {
            const specMs = (uiCfg && typeof uiCfg.SPECTATOR_AUTO_NEXT_MS === 'number' && uiCfg.SPECTATOR_AUTO_NEXT_MS > 0)
                ? Math.round(uiCfg.SPECTATOR_AUTO_NEXT_MS)
                : 900;
            return { allow: true, waitMs: specMs, reason: 'spectator' };
        }

        const presets = (uiCfg && uiCfg.AUTO_NEXT_ROUND_PRESETS) || {
            smooth: { normalMs: 2000, majorMs: 2500 },
            relaxed: { normalMs: 3500, majorMs: 5000 },
            manual: { normalMs: null, majorMs: null }
        };
        const cfg = presets[mode] || presets.smooth || { normalMs: 2000, majorMs: 2500 };
        const isMajor = Boolean(gameState.turnHadEjection || gameState.turnHadEvolution);
        const waitMs = isMajor ? (cfg.majorMs ?? 2500) : (cfg.normalMs ?? 2000);
        return { allow: true, waitMs: Math.max(50, Math.round(waitMs)), reason: isMajor ? 'major' : 'normal' };
    },

    _fireAdvance(gameState, gen) {
        this._clearCountdownTimers();
        if (gen !== this.generationId) return;

        const currentGs = (typeof window !== 'undefined' && window.globalGameState) ? window.globalGameState : gameState;
        const policy = this._resolveRoundEndPolicy(currentGs);
        if (!currentGs || !policy.allow) {
            this.stopCountdown();
            return;
        }
        if (currentGs.roundMarker !== this.targetRoundMarker || currentGs.gameRound !== this.targetGameRound) {
            this.stopCountdown();
            return;
        }
        if (this.shouldPauseForContext(currentGs)) {
            this.isPaused = true;
            this.remainingMs = 200;
            this.remainingSeconds = 1;
            this._resetButtonLabel();
            return;
        }

        this.stopCountdown();
        if (typeof appLogger !== 'undefined') {
            appLogger.log("◈【自動流程】特效播放與等待時間結束，自動進入下一回合。");
        }
        if (typeof window !== 'undefined' && typeof window.startRound === 'function') {
            window.startRound(currentGs);
            if (typeof updateUI === 'function') updateUI(currentGs);
        }
    },

    _beginCountdown(gameState, gen) {
        if (gen !== this.generationId) return;
        const currentGs = (typeof window !== 'undefined' && window.globalGameState) ? window.globalGameState : gameState;
        if (!currentGs || !this._canAdvanceState(currentGs)) {
            this.stopCountdown();
            return;
        }
        if (currentGs.roundMarker !== this.targetRoundMarker || currentGs.gameRound !== this.targetGameRound) {
            this.stopCountdown();
            return;
        }

        if (this.shouldPauseForContext(currentGs)) {
            this.isPaused = true;
            this._resetButtonLabel();
            if (typeof window !== 'undefined' && typeof window.isPlayerAwayFromGame === 'function' && window.isPlayerAwayFromGame()) {
                if (typeof window.checkGameCountdownState === 'function') {
                    window.checkGameCountdownState();
                }
            }
            return;
        }

        this._clearCountdownTimers();
        this.isPaused = false;
        this.isCountdownActive = true;
        const waitMs = Math.max(50, Math.round(this.remainingMs));
        this.remainingMs = waitMs;
        this.remainingSeconds = Math.max(1, Math.ceil(waitMs / 1000));
        this.deadlineAt = Date.now() + waitMs;
        this._setButtonCountdownText();

        this.timerId = setTimeout(() => {
            this._fireAdvance(currentGs, gen);
        }, waitMs);

        this.uiRefreshTimerId = setInterval(() => {
            if (gen !== this.generationId || !this.isCountdownActive || typeof this.deadlineAt !== 'number') {
                this._clearCountdownTimers();
                return;
            }
            const leftMs = Math.max(0, this.deadlineAt - Date.now());
            this.remainingMs = leftMs;
            const nextSec = Math.max(1, Math.ceil(leftMs / 1000));
            if (nextSec !== this.remainingSeconds) {
                this.remainingSeconds = nextSec;
                this._setButtonCountdownText();
            }
        }, 200);
    },

    start(gameState, initialMsOverride) {
        // 若快進中，交由快進狀態機接手，不可被一般倒數覆蓋或取消
        if (this.fastForward.active) {
            this.onTurnCompleted(gameState);
            return;
        }

        this.stopCountdown();

        if (!this._canAdvanceState(gameState)) return;

        const hasOverride = (typeof initialMsOverride === 'number' && Number.isFinite(initialMsOverride) && initialMsOverride > 0);
        const policy = this._resolveRoundEndPolicy(gameState);
        if (!policy.allow && !hasOverride) {
            this._resetButtonLabel();
            return;
        }

        const rawWaitMs = hasOverride ? Math.round(initialMsOverride) : (policy.waitMs ?? 2000);
        const gen = this.generationId;
        this.targetRoundMarker = gameState.roundMarker;
        this.targetGameRound = gameState.gameRound;
        this.totalMs = Math.max(50, rawWaitMs);
        this.remainingMs = this.totalMs;
        this.remainingSeconds = Math.max(1, Math.ceil(this.remainingMs / 1000));
        this.pausedGameState = gameState;

        if (typeof window !== 'undefined' && window.EffectQueue && typeof window.EffectQueue.whenIdle === 'function') {
            this.isWaitingEffects = true;
            this.cancelEffectWait = window.EffectQueue.whenIdle(() => {
                if (gen !== this.generationId) return;
                this.cancelEffectWait = null;
                this.isWaitingEffects = false;
                this._beginCountdown(gameState, gen);
            }, {
                maxWaitMs: 4000,
                onCancel: () => {
                    if (gen !== this.generationId) return;
                    this.cancelEffectWait = null;
                    this.isWaitingEffects = false;
                }
            });
            return;
        }

        this._beginCountdown(gameState, gen);
    },

    applyModeChange(newMode, gameState) {
        const validMode = (newMode === 'smooth' || newMode === 'relaxed' || newMode === 'manual') ? newMode : 'smooth';
        if (typeof window !== 'undefined') {
            window.UI_CONFIG = window.UI_CONFIG || {};
            window.UI_CONFIG.AUTO_NEXT_ROUND_MODE = validMode;
        }
        const gs = gameState || (typeof window !== 'undefined' ? window.globalGameState : null);

        // manual 僅取消一般 roundEnd 自動倒數，絕不取消合法 openingStart 或快進狀態
        if (validMode === 'manual') {
            this.stopCountdown();
            return;
        }

        if (this.fastForward.active) {
            return;
        }

        if (this.isWaitingEffects && this.targetRoundMarker !== null) {
            const currentGs = gs || this.pausedGameState;
            const policy = this._resolveRoundEndPolicy(currentGs, validMode);
            if (!policy.allow) {
                this.stopCountdown();
                return;
            }
            this.totalMs = Math.max(50, Math.round(policy.waitMs));
            this.remainingMs = this.totalMs;
            this.remainingSeconds = Math.max(1, Math.ceil(this.remainingMs / 1000));
            return;
        }

        if (this.isCountdownActive || (this.isPaused && !this.isWaitingEffects && this.targetRoundMarker !== null)) {
            const currentGs = gs || this.pausedGameState;
            const policy = this._resolveRoundEndPolicy(currentGs, validMode);
            if (!policy.allow) {
                this.stopCountdown();
                return;
            }
            const oldTotalMs = (typeof this.totalMs === 'number' && this.totalMs > 0) ? this.totalMs : policy.waitMs;
            const newTotalMs = policy.waitMs;
            const currentRemainingMs = (this.isCountdownActive && typeof this.deadlineAt === 'number')
                ? Math.max(0, this.deadlineAt - Date.now())
                : Math.max(0, this.remainingMs);
            const elapsedMs = Math.max(0, oldTotalMs - currentRemainingMs);

            let nextRemainingMs;
            if (newTotalMs < oldTotalMs) {
                // relaxed -> smooth：剩餘時間不可超過新模式完整時長
                nextRemainingMs = Math.min(currentRemainingMs, newTotalMs);
            } else if (newTotalMs > oldTotalMs) {
                // smooth -> relaxed：保留已經過時間，不重頭倒數
                nextRemainingMs = Math.max(50, newTotalMs - elapsedMs);
            } else {
                nextRemainingMs = currentRemainingMs;
            }

            this.totalMs = newTotalMs;
            this.remainingMs = Math.max(50, Math.round(nextRemainingMs));
            this.remainingSeconds = Math.max(1, Math.ceil(this.remainingMs / 1000));

            if (this.isCountdownActive) {
                this._beginCountdown(currentGs, this.generationId);
            }
            return;
        }

        // manual -> 自動模式：僅在合法回合結束等待狀態建立倒數
        if (!this.isWaitingEffects && gs && this._canAdvanceState(gs)) {
            this.start(gs);
        }
    },

    _armOpeningTimer(gameState, gen, waitMs) {
        if (this.openingTimerId !== null) {
            clearTimeout(this.openingTimerId);
            this.openingTimerId = null;
        }
        const safeWaitMs = Math.max(50, Math.round(waitMs));
        this.isOpeningPending = true;
        this.openingPaused = false;
        this.openingRemainingMs = safeWaitMs;
        this.openingDeadlineAt = Date.now() + safeWaitMs;
        this.openingGameState = gameState;

        this.openingTimerId = setTimeout(() => {
            this.openingTimerId = null;
            this.openingDeadlineAt = null;
            if (gen !== this.openingGen) return;
            const currentGs = (typeof window !== 'undefined' && window.globalGameState) ? window.globalGameState : gameState;
            if (!currentGs || currentGs.isOnlineMatch || currentGs.gameEnded) {
                this.stopOpening();
                return;
            }
            if (currentGs.phase !== 'idle' || currentGs.roundMarker !== 1 || currentGs.gameRound !== this.openingTargetGameRound) {
                this.stopOpening();
                return;
            }
            if (this.hasPendingTurnAction(currentGs)) {
                this.stopOpening();
                return;
            }
            if (this.shouldPauseForContext(currentGs)) {
                this.openingPaused = true;
                this.isPaused = true;
                this.openingRemainingMs = 150;
                return;
            }

            this.stopOpening();
            if (typeof window !== 'undefined' && typeof window.startRound === 'function') {
                window.startRound(currentGs);
                if (typeof updateUI === 'function') updateUI(currentGs);
            }
        }, safeWaitMs);
    },

    scheduleOpeningStart(gameState, options = {}) {
        const opts = (options && typeof options === 'object') ? options : {};
        const delayMs = (typeof opts.delayMs === 'number' && opts.delayMs >= 0) ? Math.round(opts.delayMs) : 350;

        this.stopOpening();
        this.stopCountdown();
        if (!gameState || gameState.isOnlineMatch || gameState.gameEnded) return;
        if (gameState.phase && gameState.phase !== 'idle') return;
        if (gameState.roundMarker !== 1) return;
        if (this.hasPendingTurnAction(gameState)) return;

        // 教學指南模式第 1 局開局須保留歡迎詞與角色得分指南，不搶先翻牌
        const isTutorialGuideOpening = Boolean(
            typeof window !== 'undefined' &&
            window.GAME_CONFIG &&
            window.GAME_CONFIG.tutorialMode === true &&
            !gameState.isInteractiveTutorial &&
            gameState.gameRound === 1
        );
        if (isTutorialGuideOpening) return;

        // 開場動畫尚未完全退場時不提前觸發
        const introOverlay = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
            ? document.getElementById('modern-intro-overlay')
            : null;
        const introStillVisible = Boolean(
            (typeof window !== 'undefined' && window.ModernIntro && window.ModernIntro.state !== 'DONE') ||
            (introOverlay && (
                typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
                    ? window.getComputedStyle(introOverlay).display !== 'none'
                    : (introOverlay.style ? introOverlay.style.display !== 'none' : false)
            ))
        );
        if (introStillVisible) return;

        const gen = this.openingGen;
        this.openingTargetGameRound = gameState.gameRound;
        this.openingGameState = gameState;
        this.targetRoundMarker = gameState.roundMarker;
        this.targetGameRound = gameState.gameRound;
        this.pausedGameState = gameState;

        const safeWaitMs = Math.max(50, delayMs);
        if (this.shouldPauseForContext(gameState)) {
            this.isOpeningPending = true;
            this.openingPaused = true;
            this.isPaused = true;
            this.openingRemainingMs = safeWaitMs;
            this.openingDeadlineAt = null;
            return;
        }

        this._armOpeningTimer(gameState, gen, safeWaitMs);
    },

    // --- 快進狀態機 ---
    isFastForwardActive() {
        return Boolean(this.fastForward && this.fastForward.active);
    },

    getFastForwardState() {
        return Object.assign({}, this.fastForward);
    },

    _clearFastForwardTimers() {
        if (this.fastForward.timerId !== null) {
            clearTimeout(this.fastForward.timerId);
            this.fastForward.timerId = null;
        }
        if (typeof this.fastForward.cancelEffectWait === 'function') {
            const cancel = this.fastForward.cancelEffectWait;
            this.fastForward.cancelEffectWait = null;
            cancel();
        }
    },

    startFastForward(gameState) {
        const gs = gameState || (typeof window !== 'undefined' ? window.globalGameState : null);
        if (this.fastForward.active) return true;

        const blockFn = (typeof window !== 'undefined' && typeof window.getFastForwardBlockReason === 'function')
            ? window.getFastForwardBlockReason
            : null;
        const block = blockFn ? blockFn(gs) : null;
        if (block && (block.category === 'terminal' || block.category === 'invalid_state' || block.category === 'human_input')) {
            this.fastForward.status = 'blocked';
            this.fastForward.blockReason = block.code;
            this.fastForward.lastReason = block.code;
            return false;
        }

        this.stopCountdown();
        const nextGen = this.fastForward.gen + 1;
        const roundMarker = (gs && typeof gs.roundMarker === 'number') ? gs.roundMarker : 1;
        const expectedRemainingTurns = Math.max(1, 13 - roundMarker);
        const safetyMaxSteps = Math.min(16, Math.max(2, expectedRemainingTurns + 2));

        this.fastForward.gen = nextGen;
        this.fastForward.active = true;
        this.fastForward.targetGameRound = gs ? gs.gameRound : null;
        this.fastForward.stepsTaken = 0;
        this.fastForward.safetyMaxSteps = safetyMaxSteps;
        this.fastForward.paused = false;
        this.fastForward.lastReason = null;
        this.fastForward.blockReason = null;
        this.fastForward.gameState = gs;

        // 僅取消視覺效果，絕不呼叫全域 EffectQueue.clear() 以免遺失流程回呼或懸空等待者
        if (typeof window !== 'undefined' && window.EffectQueue && typeof window.EffectQueue.cancelVisualEffects === 'function') {
            window.EffectQueue.cancelVisualEffects('fast_forward_start');
        }

        if (block && block.category === 'core_busy') {
            this.fastForward.status = 'waiting_core';
            if (typeof updateUI === 'function' && gs) updateUI(gs);
            return true;
        }

        this.fastForward.status = 'running';
        if (typeof appLogger !== 'undefined' && typeof appLogger.log === 'function') {
            appLogger.log('▶▶【觀戰快進】開始快進至本局結算。');
        }
        if (typeof updateUI === 'function' && gs) updateUI(gs);

        this.fastForward.timerId = setTimeout(() => {
            this.fastForward.timerId = null;
            this._stepFastForward(gs, nextGen);
        }, 0);
        return true;
    },

    _stepFastForward(gameState, gen) {
        if (gen !== this.fastForward.gen || !this.fastForward.active) return;

        const currentGs = (typeof window !== 'undefined' && window.globalGameState) ? window.globalGameState : gameState;
        if (!currentGs) {
            this.cancelFastForward(null, { reason: 'invalid_state', finalStatus: 'blocked', blockReason: 'invalid_state' });
            return;
        }
        if (this.shouldPauseForContext(currentGs)) {
            this.fastForward.paused = true;
            return;
        }
        if (this.fastForward.targetGameRound !== null && currentGs.gameRound !== this.fastForward.targetGameRound) {
            this.cancelFastForward(currentGs, { reason: 'round_settled', finalStatus: 'completed' });
            return;
        }

        const blockFn = (typeof window !== 'undefined' && typeof window.getFastForwardBlockReason === 'function')
            ? window.getFastForwardBlockReason
            : null;
        const block = blockFn ? blockFn(currentGs) : null;
        if (block) {
            if (block.category === 'terminal') {
                this.cancelFastForward(currentGs, {
                    reason: block.code,
                    finalStatus: block.code === 'game_ended' ? 'ended' : 'completed'
                });
                return;
            }
            if (block.category === 'invalid_state' || block.category === 'human_input') {
                this.cancelFastForward(currentGs, {
                    reason: block.code,
                    finalStatus: 'blocked',
                    blockReason: block.code
                });
                return;
            }
            if (block.category === 'core_busy') {
                this.fastForward.status = 'waiting_core';
                return;
            }
        }

        if (this.fastForward.stepsTaken >= this.fastForward.safetyMaxSteps) {
            this.cancelFastForward(currentGs, {
                reason: 'safety_step_limit',
                finalStatus: 'blocked',
                blockReason: 'safety_step_limit'
            });
            return;
        }

        if (typeof window !== 'undefined' && window.EffectQueue && typeof window.EffectQueue.isFullyIdle === 'function' && !window.EffectQueue.isFullyIdle() && typeof window.EffectQueue.whenIdle === 'function') {
            this.fastForward.status = 'waiting_effects';
            this.fastForward.cancelEffectWait = window.EffectQueue.whenIdle(() => {
                if (gen !== this.fastForward.gen || !this.fastForward.active) return;
                this.fastForward.cancelEffectWait = null;
                this.fastForward.status = 'running';
                this._stepFastForward(currentGs, gen);
            }, {
                maxWaitMs: 4000,
                onCancel: () => {
                    if (gen !== this.fastForward.gen) return;
                    this.fastForward.cancelEffectWait = null;
                }
            });
            return;
        }

        this.fastForward.stepsTaken++;
        this.fastForward.status = 'waiting_core';

        if (typeof window !== 'undefined' && typeof window.startRound === 'function') {
            window.startRound(currentGs);
            if (typeof updateUI === 'function') updateUI(currentGs);
        } else {
            this.cancelFastForward(currentGs, { reason: 'missing_start_round', finalStatus: 'blocked', blockReason: 'missing_start_round' });
            return;
        }

        // startRound() 同步返回後立即再檢查一次阻擋狀態，補齊 penalty.js 等同步退出路徑
        if (gen !== this.fastForward.gen || !this.fastForward.active) return;
        const postBlock = blockFn ? blockFn(currentGs) : null;
        if (postBlock) {
            if (postBlock.category === 'terminal') {
                this.cancelFastForward(currentGs, {
                    reason: postBlock.code,
                    finalStatus: postBlock.code === 'game_ended' ? 'ended' : 'completed'
                });
            } else if (postBlock.category === 'invalid_state' || postBlock.category === 'human_input') {
                this.cancelFastForward(currentGs, {
                    reason: postBlock.code,
                    finalStatus: 'blocked',
                    blockReason: postBlock.code
                });
            }
        }
    },

    cancelFastForward(gameState, options = {}) {
        if (!this.fastForward.active) return false;
        const opts = (options && typeof options === 'object') ? options : {};
        const reason = opts.reason || 'user_cancel';
        const finalStatus = opts.finalStatus || 'cancelled';
        const blockReason = (finalStatus === 'blocked') ? (opts.blockReason || reason) : null;
        const silent = Boolean(opts.silent);

        // 原子狀態轉換：先遞增 gen、清 timer 並一次寫齊最終狀態，最後才通知 UI
        this.fastForward.gen++;
        this._clearFastForwardTimers();
        this.fastForward.active = false;
        this.fastForward.status = finalStatus;
        this.fastForward.lastReason = reason;
        this.fastForward.blockReason = blockReason;
        this.fastForward.paused = false;
        this.fastForward.gameState = null;

        if (!silent && typeof appLogger !== 'undefined' && typeof appLogger.log === 'function') {
            appLogger.log(`◈【觀戰快進】已結束（狀態: ${finalStatus}，原因: ${reason}）。`);
        }

        const gs = gameState || (typeof window !== 'undefined' ? window.globalGameState : null);
        if (!silent && gs && typeof updateUI === 'function') {
            updateUI(gs);
        }
        return true;
    },

    // --- 核心流程明確通知點 ---
    onRoundStarting(gameState) {
        // 僅停止 opening 與 roundEnd，保留進行中的 fastForward
        this.stopOpening();
        this.stopCountdown();
    },

    onTurnCompleted(gameState) {
        if (this.fastForward.active) {
            if (this.fastForward.targetGameRound !== null && gameState && gameState.gameRound !== this.fastForward.targetGameRound) {
                this.cancelFastForward(gameState, { reason: 'round_settled', finalStatus: 'completed' });
                return;
            }
            const gen = this.fastForward.gen;
            this.fastForward.status = 'running';
            if (this.fastForward.timerId !== null) clearTimeout(this.fastForward.timerId);
            this.fastForward.timerId = setTimeout(() => {
                this.fastForward.timerId = null;
                this._stepFastForward(gameState, gen);
            }, 0);
            return;
        }
        this.start(gameState);
    },

    onRoundEnded(gameState) {
        this.stopCountdown();
        if (this.fastForward.active) {
            this.cancelFastForward(gameState, { reason: 'round_settled', finalStatus: 'completed' });
        }
    },

    onGameEnded(gameState) {
        this.stopOpening();
        this.stopCountdown();
        if (this.fastForward.active) {
            this.cancelFastForward(gameState, { reason: 'game_ended', finalStatus: 'ended' });
        }
    },

    onHumanPromptOpened(gameState, code = 'human_input') {
        this.stopCountdown();
        if (this.fastForward.active) {
            this.cancelFastForward(gameState, {
                reason: code,
                finalStatus: 'blocked',
                blockReason: code
            });
        }
    },

    syncFastForwardBlockState(gameState) {
        if (!this.fastForward.active) return;
        const blockFn = (typeof window !== 'undefined' && typeof window.getFastForwardBlockReason === 'function')
            ? window.getFastForwardBlockReason
            : null;
        if (!blockFn) return;
        const block = blockFn(gameState);
        if (!block) return;
        if (block.category === 'terminal') {
            this.cancelFastForward(gameState, {
                reason: block.code,
                finalStatus: block.code === 'game_ended' ? 'ended' : 'completed'
            });
        } else if (block.category === 'invalid_state' || block.category === 'human_input') {
            this.cancelFastForward(gameState, {
                reason: block.code,
                finalStatus: 'blocked',
                blockReason: block.code
            });
        }
    },

    pause() {
        if (this.fastForward.active && !this.fastForward.paused) {
            this.fastForward.paused = true;
            if (this.fastForward.timerId !== null) {
                clearTimeout(this.fastForward.timerId);
                this.fastForward.timerId = null;
            }
        }
        if (this.openingTimerId !== null) {
            if (typeof this.openingDeadlineAt === 'number') {
                this.openingRemainingMs = Math.max(50, this.openingDeadlineAt - Date.now());
            }
            clearTimeout(this.openingTimerId);
            this.openingTimerId = null;
            this.openingDeadlineAt = null;
            this.isOpeningPending = true;
            this.openingPaused = true;
            this.isPaused = true;
            this._resetButtonLabel();
            return;
        }
        if (this.isCountdownActive && typeof this.deadlineAt === 'number') {
            this.remainingMs = Math.max(100, this.deadlineAt - Date.now());
            this.remainingSeconds = Math.max(1, Math.ceil(this.remainingMs / 1000));
            this._clearCountdownTimers();
            this.isPaused = true;
            this._resetButtonLabel();
            return;
        }
        if (this.isWaitingEffects) {
            this.isPaused = true;
            this._resetButtonLabel();
        }
    },

    resume() {
        if (this.fastForward.active && this.fastForward.paused) {
            const ffGs = (typeof window !== 'undefined' && window.globalGameState) ? window.globalGameState : this.fastForward.gameState;
            if (ffGs && !this.shouldPauseForContext(ffGs)) {
                this.fastForward.paused = false;
                const gen = this.fastForward.gen;
                if (this.fastForward.status === 'running') {
                    this.fastForward.timerId = setTimeout(() => {
                        this.fastForward.timerId = null;
                        this._stepFastForward(ffGs, gen);
                    }, 0);
                }
            }
        }

        if (!this.isPaused && !this.openingPaused) return;
        if (this.isOpeningPending || this.openingPaused) {
            const openGs = (typeof window !== 'undefined' && window.globalGameState) ? window.globalGameState : (this.openingGameState || this.pausedGameState);
            if (!openGs || openGs.isOnlineMatch || openGs.gameEnded || openGs.phase !== 'idle' || openGs.roundMarker !== 1 || openGs.gameRound !== this.openingTargetGameRound || this.hasPendingTurnAction(openGs)) {
                this.stopOpening();
                this.isPaused = false;
                return;
            }
            if (this.shouldPauseForContext(openGs)) return;
            this.isPaused = false;
            this.openingPaused = false;
            const waitMs = (typeof this.openingRemainingMs === 'number' && this.openingRemainingMs > 0)
                ? this.openingRemainingMs
                : 150;
            this._armOpeningTimer(openGs, this.openingGen, waitMs);
            return;
        }

        const currentGs = (typeof window !== 'undefined' && window.globalGameState) ? window.globalGameState : this.pausedGameState;
        const policy = this._resolveRoundEndPolicy(currentGs);
        if (!currentGs || !policy.allow) {
            this.stopCountdown();
            return;
        }
        if (currentGs.roundMarker !== this.targetRoundMarker || currentGs.gameRound !== this.targetGameRound) {
            this.stopCountdown();
            return;
        }
        if (this.shouldPauseForContext(currentGs)) return;

        this.isPaused = false;
        if (this.isWaitingEffects) {
            return;
        }
        this.remainingMs = (typeof this.remainingMs === 'number' && this.remainingMs > 0) ? Math.min(this.remainingMs, policy.waitMs) : policy.waitMs;
        this._beginCountdown(currentGs, this.generationId);
    },

    syncReadingPause() {
        const isReading = Boolean(
            typeof window !== 'undefined' &&
            window.MajorEventBanner &&
            typeof window.MajorEventBanner.isReading === 'function' &&
            window.MajorEventBanner.isReading()
        );
        if (isReading) {
            if (this.isCountdownActive || this.isWaitingEffects || this.isOpeningPending || this.openingTimerId !== null || this.fastForward.active) {
                this.pause();
            }
        } else if (this.isPaused || this.openingPaused || (this.fastForward.active && this.fastForward.paused)) {
            this.resume();
        }
    },

    stopOpening() {
        this.openingGen++;
        if (this.openingTimerId !== null) {
            clearTimeout(this.openingTimerId);
            this.openingTimerId = null;
        }
        this.openingDeadlineAt = null;
        this.openingRemainingMs = 0;
        this.isOpeningPending = false;
        this.openingPaused = false;
        this.openingTargetGameRound = null;
        this.openingGameState = null;
    },

    stopCountdown() {
        this.generationId++;
        if (typeof this.cancelEffectWait === 'function') {
            const cancel = this.cancelEffectWait;
            this.cancelEffectWait = null;
            cancel();
        }
        this._clearCountdownTimers();
        this.isPaused = false;
        this.isWaitingEffects = false;
        this.pausedGameState = null;
        this.targetRoundMarker = null;
        this.targetGameRound = null;
        this.remainingMs = 0;
        this.totalMs = 0;
        this.remainingSeconds = 0;
        this._resetButtonLabel();
    },

    stop() {
        this.stopOpening();
        this.stopCountdown();
        if (this.fastForward.active) {
            this.cancelFastForward(null, { reason: 'timer_stop', finalStatus: 'cancelled', silent: true });
        }
    }
};

// 單一開局排程協調責任點：其他啟動／動畫／結算入口僅送出事件通知，由此統一決策是否排程 R1
window.GameOpeningCoordinator = {
    pendingGameState: null,

    _isIntroActive() {
        const introOverlay = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
            ? document.getElementById('modern-intro-overlay')
            : null;
        return Boolean(
            (typeof window !== 'undefined' && window.ModernIntro && window.ModernIntro.state !== 'DONE') ||
            (introOverlay && (
                typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
                    ? window.getComputedStyle(introOverlay).display !== 'none'
                    : (introOverlay.style ? introOverlay.style.display !== 'none' : false)
            ))
        );
    },

    notify(eventType, gameState) {
        const gs = gameState || (typeof window !== 'undefined' ? window.globalGameState : null);
        if (eventType === 'initialized') {
            if (!gs) return false;
            this.pendingGameState = gs;
            if (this._isIntroActive()) {
                return false;
            }
            this.pendingGameState = null;
            if (window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.scheduleOpeningStart === 'function') {
                window.AutoNextRoundTimer.scheduleOpeningStart(gs, { source: 'init', delayMs: 350 });
                return true;
            }
            return false;
        }

        if (eventType === 'intro_closed') {
            const targetGs = this.pendingGameState || gs;
            this.pendingGameState = null;
            if (!targetGs) return false;
            const isAway = (typeof window !== 'undefined' && typeof window.isPlayerAwayFromGame === 'function' && window.isPlayerAwayFromGame());
            if (isAway) return false;
            if (window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.scheduleOpeningStart === 'function') {
                window.AutoNextRoundTimer.scheduleOpeningStart(targetGs, { source: 'intro_done', delayMs: 450 });
                return true;
            }
            return false;
        }

        if (eventType === 'round_ready_confirmed') {
            this.pendingGameState = null;
            if (!gs) return false;
            if (window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.scheduleOpeningStart === 'function') {
                window.AutoNextRoundTimer.scheduleOpeningStart(gs, { source: 'round_ready', delayMs: 350 });
                return true;
            }
            return false;
        }

        return false;
    },

    reset() {
        this.pendingGameState = null;
    }
};

// --- M3-1 每局回顧：局結算彈窗下方的「本局回顧」區 ---
// 只讀 gameState.lastReviewSummary（endGameRound 凍結的快照），不讀即時 gameState，
// 避免讀到下一局已重置的數據。沒有摘要（例如舊存檔、終局直接進遊戲結束面板）時不顯示。
function renderPostGameReviewHtml(gs, humanId) {
    const summary = gs && gs.lastReviewSummary;
    if (!summary || typeof summary !== 'object') return '';
    const t = (key, params) => (window.i18n ? window.i18n.t(key, params) : null);
    const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
        ? window.escapeHtml(v)
        : String(v ?? '').replace(/[&<>\"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const joinList = (items) => items.join('、');

    const highClockPenaltyCount = Number(summary.highClockPenaltyCount ?? summary.devouredCount) || 0;
    const evadedCount = Number(summary.evadedCount) || 0;
    const mpSpent = Number(summary.mpSpent) || 0;
    const mpPct = (typeof summary.mpKeyPct === 'number') ? summary.mpKeyPct : null;

    const title = t('ui.round_ready.review.title', { round: summary.gameRound })
        || `本局回顧（第 ${summary.gameRound} 局）`;

    // (1) 高刻度受罰：統計因高小時在階段 5 實際扣 GP 或護盾的次數（不限位置），不代表被吞噬出局。
    // 次數後附被罰數字串（按回合順序），例如「3 次 ( 7, 10, 11)」；0 次不加括號。
    const highClockPenaltyDetails = Array.isArray(summary.highClockPenaltyDetails) ? summary.highClockPenaltyDetails : (Array.isArray(summary.devouredDetails) ? summary.devouredDetails : []);
    const highClockPenaltyPositions = highClockPenaltyDetails.length > 0
        ? ` ( ${highClockPenaltyDetails.map(d => d.position).join(', ')})`
        : '';
    const highClockPenaltyLabel = t('ui.round_ready.review.high_clock_penalty', { count: highClockPenaltyCount, positions: highClockPenaltyPositions }) || `高刻度受罰 ${highClockPenaltyCount} 次${highClockPenaltyPositions}`;
    const highClockPenaltyDetail = highClockPenaltyDetails.length > 0
        ? joinList(highClockPenaltyDetails.map(d => t('ui.round_ready.review.high_clock_penalty_item', { turn: d.turn, position: d.position }) || `第 ${d.turn} 回合 ${d.position} 號`))
        : (t('ui.round_ready.review.high_clock_penalty_none') || '本局沒有高刻度受罰');

    // (2) 成功避險：分針跳格列移動前後刻度，秒針換牌列改打的數值。
    const evadedLabel = t('ui.round_ready.review.evaded', { count: evadedCount })
        || `成功避險 ${evadedCount} 次`;
    const evadedDetail = (Array.isArray(summary.evadedDetails) && summary.evadedDetails.length > 0)
        ? joinList(summary.evadedDetails.map(d => {
            if (d.abilityId === 'minute_hand_move') {
                return t('ui.round_ready.review.evaded_minute', { turn: d.turn, from: d.posBefore, to: d.posAfter })
                    || `第 ${d.turn} 回合分針跳格（${d.posBefore} ➝ ${d.posAfter}）`;
            }
            const abilityName = (d.abilityId === 'second_hand_swap')
                ? (t('ui.round_ready.review.ability_second_swap') || '秒針 1/60 互換')
                : (t('ui.round_ready.review.ability_second_final') || '秒針二選一');
            return t('ui.round_ready.review.evaded_second', { turn: d.turn, ability: abilityName, chosen: d.chosenValue })
                || `第 ${d.turn} 回合${abilityName}（改打 ${d.chosenValue}）`;
        }))
        : (t('ui.round_ready.review.evaded_none') || '本局沒有成功避險');

    // (3) MP：只在有發動能力時顯示比例；MP 不扣分，量的是有限行動力的使用時機。
    const mpLabel = mpSpent > 0
        ? (t('ui.round_ready.review.mp', { spent: mpSpent, pct: mpPct }) || `MP 用了 ${mpSpent} 點，${mpPct}% 用在關鍵回合`)
        : (t('ui.round_ready.review.mp_none') || '本局沒有發動能力');

    return `
        <div class="post-game-review" style="margin-top:14px; padding:12px; border:1px solid rgba(255,210,127,0.35); border-radius:10px; background:rgba(14,20,38,0.6); text-align:left;">
            <div style="font-weight:700; font-size:1rem; margin-bottom:8px;">📜 ${esc(title)}</div>
            <div style="display:flex; flex-direction:column; gap:8px;">
                <div style="display:flex; gap:8px; align-items:flex-start; padding:8px 10px; border-radius:8px; border-left:4px solid #ff6b6b; background:rgba(255,107,107,0.10);">
                    <span style="font-size:1rem; line-height:1.3;">⚠</span>
                    <span><strong>${esc(highClockPenaltyLabel)}</strong><br><span style="font-size:0.86rem; color:#ccc;">${esc(highClockPenaltyDetail)}</span></span>
                </div>
                <div style="display:flex; gap:8px; align-items:flex-start; padding:8px 10px; border-radius:8px; border-left:4px solid #00d2d3; background:rgba(0,210,211,0.10);">
                    <span style="font-size:1rem; line-height:1.3;">🛡</span>
                    <span><strong>${esc(evadedLabel)}</strong><br><span style="font-size:0.86rem; color:#ccc;">${esc(evadedDetail)}</span></span>
                </div>
                <div style="display:flex; gap:8px; align-items:flex-start; padding:8px 10px; border-radius:8px; border-left:4px solid #a29bfe; background:rgba(162,155,254,0.12);">
                    <span style="font-size:0.85rem; font-weight:800; line-height:1.5; color:#a29bfe;">MP</span>
                    <span><strong>${esc(mpLabel)}</strong></span>
                </div>
            </div>
        </div>
    `;
}

// --- 終局回顧：終局面板排行榜抽屜內的「終局回顧」區 ---
// 只讀 gameState.lastGameReviewSummary（endGame 凍結的整場快照），不讀即時 gameState。
// 沒有整場歷史（例如舊存檔）時顯示「無資料」；純競標模式也顯示回顧，MP 比例那項直接隱藏。
function renderGameEndReviewHtml(gs, humanId) {
    const t = (key, params) => (window.i18n ? window.i18n.t(key, params) : null);
    const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
        ? window.escapeHtml(v)
        : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const summary = gs && gs.lastGameReviewSummary;
    const title = t('ui.game_over.review.title') || '終局回顧';
    const isPure = typeof gs?.gameMode === 'string' && gs.gameMode.startsWith('PURE');

    let body;
    if (!summary || typeof summary !== 'object') {
        const noData = t('ui.game_over.review.no_data') || '無資料';
        body = `<div style="font-size:0.9rem; color:#ccc;">${esc(noData)}</div>`;
    } else {
        const highClockPenaltyCount = Number(summary.highClockPenaltyCount) || 0;
        const evadedCount = Number(summary.evadedCount) || 0;
        const mpSpent = Number(summary.mpSpent) || 0;
        const mpPct = (typeof summary.mpKeyPct === 'number') ? summary.mpKeyPct : null;

        const totalPenaltyDetails = Array.isArray(summary.highClockPenaltyDetails) ? summary.highClockPenaltyDetails : [];
        const totalPenaltyPositions = totalPenaltyDetails.length > 0
            ? ` ( ${totalPenaltyDetails.map(d => d.position).join(', ')})`
            : '';
        const highClockPenaltyLabel = t('ui.game_over.review.high_clock_penalty', { count: highClockPenaltyCount, positions: totalPenaltyPositions })
            || `高刻度受罰 ${highClockPenaltyCount} 次${totalPenaltyPositions}`;
        const evadedLabel = t('ui.game_over.review.evaded', { count: evadedCount }) || `成功避險 ${evadedCount} 次`;
        // MP：純競標模式整項隱藏；有花 MP 才顯示比例，否則顯示未發動能力。
        const mpRow = isPure ? '' : `
                <div style="display:flex; gap:8px; align-items:flex-start; padding:8px 10px; border-radius:8px; border-left:4px solid #a29bfe; background:rgba(162,155,254,0.12);">
                    <span style="font-size:0.85rem; font-weight:800; line-height:1.5; color:#a29bfe;">MP</span>
                    <span><strong>${esc(mpSpent > 0
                        ? (t('ui.game_over.review.mp', { spent: mpSpent, pct: mpPct }) || `MP 用了 ${mpSpent} 點，${mpPct}% 用在關鍵回合`)
                        : (t('ui.game_over.review.mp_none') || '整場沒有發動能力'))}</strong></span>
                </div>`;

        // 各局對照表：每局一行；純競標模式不顯示 MP 欄。
        const tableTitle = t('ui.game_over.review.table_title') || '各局對照表';
        const colRound = t('ui.game_over.review.col_round') || '局數';
        const colHigh = t('ui.game_over.review.col_high_clock_penalty') || '高刻度受罰';
        const colEvaded = t('ui.game_over.review.col_evaded') || '避險';
        const colMp = t('ui.game_over.review.col_mp') || 'MP 關鍵比例';
        const rounds = Array.isArray(summary.rounds) ? summary.rounds : [];
        const tableRows = rounds.map(r => {
            const roundLabel = t('ui.game_over.review.row_round', { round: r.gameRound }) || `第 ${r.gameRound} 局`;
            const rPenaltyCount = Number(r.highClockPenaltyCount) || 0;
            const rPenaltyDetails = Array.isArray(r.highClockPenaltyDetails) ? r.highClockPenaltyDetails : [];
            const rPenaltyPositions = rPenaltyDetails.length > 0
                ? ` ( ${rPenaltyDetails.map(d => d.position).join(', ')})`
                : '';
            const rPenaltyCell = `${rPenaltyCount}${rPenaltyPositions}`;
            const mpCell = isPure ? '' : `<td style="text-align:center;">${(typeof r.mpKeyPct === 'number') ? esc(t('ui.game_over.review.mp_pct', { pct: r.mpKeyPct }) || `${r.mpKeyPct}%`) : '—'}</td>`;
            return `<tr><td style="text-align:center;">${esc(roundLabel)}</td><td style="text-align:center;">${esc(rPenaltyCell)}</td><td style="text-align:center;">${Number(r.evadedCount) || 0}</td>${mpCell}</tr>`;
        }).join('');
        const tableHtml = rounds.length > 0 ? `
            <div style="margin-top:10px;">
                <div style="font-weight:700; font-size:0.92rem; margin-bottom:6px;">${esc(tableTitle)}</div>
                <table class="round-score-table">
                    <thead>
                        <tr>
                            <th style="text-align:center;">${esc(colRound)}</th>
                            <th style="text-align:center;">${esc(colHigh)}</th>
                            <th style="text-align:center;">${esc(colEvaded)}</th>
                            ${isPure ? '' : `<th style="text-align:center;">${esc(colMp)}</th>`}
                        </tr>
                    </thead>
                    <tbody>${tableRows}</tbody>
                </table>
            </div>` : '';

        body = `
            <div style="display:flex; flex-direction:column; gap:8px;">
                <div style="display:flex; gap:8px; align-items:flex-start; padding:8px 10px; border-radius:8px; border-left:4px solid #ff6b6b; background:rgba(255,107,107,0.10);">
                    <span style="font-size:1rem; line-height:1.3;">⚠</span>
                    <span><strong>${esc(highClockPenaltyLabel)}</strong></span>
                </div>
                <div style="display:flex; gap:8px; align-items:flex-start; padding:8px 10px; border-radius:8px; border-left:4px solid #00d2d3; background:rgba(0,210,211,0.10);">
                    <span style="font-size:1rem; line-height:1.3;">🛡</span>
                    <span><strong>${esc(evadedLabel)}</strong></span>
                </div>
                ${mpRow}
            </div>
            ${tableHtml}`;
    }

    return `
        <div class="game-end-review" style="margin-top:14px; padding:12px; border:1px solid rgba(255,210,127,0.35); border-radius:10px; background:rgba(14,20,38,0.6); text-align:left;">
            <div style="font-weight:700; font-size:1rem; margin-bottom:8px;">📜 ${esc(title)}</div>
            ${body}
        </div>
    `;
}

// --- 局數準備彈窗邏輯（同時展示分數詳情） ---
let nextRoundCallback = null;

function renderRoundReadyFocusHtml(gs, sorted, humanId, prevRankMap, esc) {
    if (!gs || !Array.isArray(sorted) || sorted.length === 0) return '';
    const humanIdx = sorted.findIndex(p => p && p.id === humanId);
    const human = humanIdx >= 0 ? sorted[humanIdx] : sorted[0];
    if (!human) return '';

    const t = (key, params, fallback) => {
        if (window.i18n && typeof window.i18n.t === 'function') {
            const val = window.i18n.t(key, params);
            if (val && val !== key) return val;
        }
        return fallback;
    };

    const roundLabel = t('ui.round_ready.focus_round_score', null, '本局得分');
    const standingLabel = t('ui.round_ready.focus_standing', null, '累計排名');
    const rawRole = human.roleCard || human.type || '';
    const localizedRole = window.i18n && typeof window.i18n.getRoleName === 'function'
        ? window.i18n.getRoleName(rawRole)
        : rawRole;
    const isDevouredLoss = Boolean(human.isEjected && human.type !== '天使');
    const rawRoundScore = typeof human.roundScore === 'number' ? human.roundScore : 0;
    const roundGainText = isDevouredLoss
        ? t('ui.round_ready.focus_devoured', null, '本局被吞噬')
        : (rawRoundScore >= 0 ? `+${rawRoundScore}` : `${rawRoundScore}`);
    const rankNum = (humanIdx >= 0 ? humanIdx : 0) + 1;
    let deltaHtml = '';
    if (prevRankMap && prevRankMap.has(human.id)) {
        const diff = prevRankMap.get(human.id) - (humanIdx >= 0 ? humanIdx : 0);
        if (diff > 0) deltaHtml = `<span class="rank-delta is-up">▲ +${diff}</span>`;
        else if (diff < 0) deltaHtml = `<span class="rank-delta is-down">▼ ${diff}</span>`;
        else deltaHtml = `<span class="rank-delta is-flat">—</span>`;
    }
    const ptsText = t('ui.round_ready.pts_total', { pts: human.score }, `${human.score} 分`);

    const gm = String(gs.gameMode || '');
    const isPure = gm.startsWith('PURE');
    const hasSpecialRoles = !isPure && Array.isArray(gs.players) && gs.players.some(p => p && (p.type === '時之惡' || p.type === '受詛者'));

    let thirdLabel = '';
    let thirdVal = '';
    let thirdSub = '';
    if (hasSpecialRoles) {
        thirdLabel = t('ui.round_ready.focus_special', null, '特殊勝利進度');
        const parts = [];
        const sczPlayer = gs.players.find(p => p && p.type === '受詛者');
        if (sczPlayer) {
            let lockedCount = 0;
            (gs.clockFace || []).forEach(spot => {
                if (spot && Array.isArray(spot.cards)) {
                    spot.cards.forEach(c => {
                        if (c && c.isPrecious && c.isLocked) lockedCount++;
                    });
                }
            });
            parts.push(t('ui.round_ready.focus_locked', { count: lockedCount }, `鎖卡 ${lockedCount}/12`));
        }
        const sinPlayer = gs.players.find(p => p && p.type === '時之惡');
        const demons = gs.players.filter(p => p && p.type === '時魔');
        if (sinPlayer && gs.players.length === 5 && demons.length > 0) {
            const hunted = demons.filter(d => d.hasEverBeenEjected || d.isEjected).length;
            parts.push(t('ui.round_ready.focus_hunted', { hunted, total: demons.length }, `狩獵 ${hunted}/${demons.length}`));
        }
        if (sinPlayer) {
            const sinSnap = sorted.find(p => p && p.id === sinPlayer.id);
            const sinEjected = sinSnap ? Boolean(sinSnap.isEjected) : Boolean(sinPlayer.isEjected);
            const sinGp = sinSnap && typeof sinSnap.roundScore === 'number'
                ? sinSnap.roundScore
                : (typeof sinPlayer.gearCards === 'number' ? sinPlayer.gearCards : 0);
            parts.push(sinEjected
                ? t('ui.round_ready.focus_sin_devoured', null, '時之惡 已吞噬')
                : t('ui.round_ready.focus_sin_gp', { gp: sinGp }, `時之惡 ${sinGp} GP`));
        }
        thirdVal = parts[0] || '—';
        thirdSub = parts.slice(1).join(' · ');
    } else {
        thirdLabel = t('ui.round_ready.focus_gap', null, '與領先者差距');
        const topScore = sorted[0] ? (sorted[0].score || 0) : 0;
        const secondScore = sorted[1] ? (sorted[1].score || 0) : 0;
        const myScore = human.score || 0;
        if (myScore === topScore) {
            const tiedCount = sorted.filter(p => p && (p.score || 0) === topScore).length;
            if (tiedCount > 1) {
                thirdVal = t('ui.round_ready.focus_tied_lead', null, '並列第 1 名');
                thirdSub = ptsText;
            } else {
                const leadGap = topScore - secondScore;
                thirdVal = t('ui.round_ready.focus_leading', { gap: leadGap }, `領先 +${leadGap} 分`);
                thirdSub = `#1 / ${sorted.length}`;
            }
        } else {
            const behindGap = topScore - myScore;
            thirdVal = t('ui.round_ready.focus_behind', { gap: behindGap }, `距第 1 名 -${behindGap} 分`);
            thirdSub = `#1: ${topScore}`;
        }
    }

    return `
        <div class="round-ready-focus-grid" role="region" aria-label="${esc(standingLabel)}">
            <div class="rr-focus-card ${isDevouredLoss ? 'is-danger' : 'is-gain'}">
                <div class="rr-focus-label">${esc(roundLabel)}</div>
                <div class="rr-focus-value">${esc(roundGainText)}</div>
                <div class="rr-focus-sub">${esc(localizedRole)}</div>
            </div>
            <div class="rr-focus-card is-rank">
                <div class="rr-focus-label">${esc(standingLabel)}</div>
                <div class="rr-focus-value">#${rankNum} / ${sorted.length} ${deltaHtml}</div>
                <div class="rr-focus-sub">${esc(ptsText)}</div>
            </div>
            <div class="rr-focus-card is-progress">
                <div class="rr-focus-label">${esc(thirdLabel)}</div>
                <div class="rr-focus-value rr-focus-value--sm">${esc(thirdVal)}</div>
                ${thirdSub ? `<div class="rr-focus-sub">${esc(thirdSub)}</div>` : ''}
            </div>
        </div>
    `;
}

window.showRoundReadyModal = function (titleText, subtitleText, callback, gameState) {
    const overlay = document.getElementById('round-ready-overlay');
    const titleEl = document.getElementById('round-ready-title');
    const contentEl = document.getElementById('round-ready-content');
    const scoreContainer = document.getElementById('round-ready-score-table');

    if (!overlay) {
        if (callback) callback();
        return;
    }

    // 填入標題與副標題
    if (titleEl) titleEl.textContent = titleText;
    if (contentEl) contentEl.textContent = subtitleText;
    nextRoundCallback = callback; // 記錄回呼函式，等待按鈕點擊後執行

    // 填入第一局結算分數詳情表格
    if (scoreContainer) {
        const gs = gameState || window.globalGameState;
        if (gs && Array.isArray(gs.players)) {
            const humanId = (typeof getCurrentHumanPlayerId === 'function')
                ? getCurrentHumanPlayerId()
                : ((typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1');
            // 優先讀取剛結束局的快照 (lastRoundSummary)，避免讀到下一局已重置發牌的齒輪與復活狀態
            const summaryMap = new Map();
            if (Array.isArray(gs.lastRoundSummary)) {
                gs.lastRoundSummary.forEach(item => summaryMap.set(item.id, item));
            }

            const playerList = gs.players.map(p => {
                const s = summaryMap.get(p.id);
                return {
                    id: p.id,
                    name: s ? s.name : p.name,
                    roleCard: s ? s.roleCard : p.roleCard,
                    type: s ? s.type : p.type,
                    isEjected: s ? s.wasEjected : !!p.isEjected,
                    roundScore: s ? s.roundScore : (p.type === '天使' ? Math.max(0, p.deductedGearCount || 0) : (p.isEjected ? 0 : p.gearCards)),
                    score: s ? s.totalScore : p.score
                };
            });

            const sorted = playerList.slice().sort((a, b) => b.score - a.score);
            const maxScore = sorted.length > 0 ? sorted[0].score : -999;

            // 計算上一局名次供名次升降標記對比
            const prevRankMap = new Map();
            if (Array.isArray(gs.scoreHistory) && gs.scoreHistory.length >= 2) {
                const prevEntry = gs.scoreHistory[gs.scoreHistory.length - 2];
                if (prevEntry && Array.isArray(prevEntry.players)) {
                    prevEntry.players
                        .slice()
                        .sort((a, b) => (b.totalScore || 0) - (a.totalScore || 0))
                        .forEach((pr, i) => prevRankMap.set(pr.id, i));
                }
            }

            const colRank = window.i18n ? window.i18n.t('ui.round_ready.col_rank') : '排名';
            const colPlayer = window.i18n ? window.i18n.t('ui.round_ready.col_player') : '角色';
            const colRole = window.i18n ? window.i18n.t('ui.round_ready.col_role') : '身份';
            const colRoundScore = window.i18n ? window.i18n.t('ui.round_ready.col_round_score') : '本局得分';
            const colTotalScore = window.i18n ? window.i18n.t('ui.round_ready.col_total_score') : '累計總分';
            const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                ? window.escapeHtml(v)
                : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

            let catchUpBannerHtml = '';
            if (gs.lastCatchUpInfo) {
                const info = gs.lastCatchUpInfo;
                if (info.awarded) {
                    catchUpBannerHtml = `<div style="margin:0 0 12px; padding:10px 12px; border-radius:8px; background:rgba(0,210,211,0.14); border:1px solid rgba(0,210,211,0.45); color:#7ef9ff; font-size:0.88rem; font-weight:700;">✦ 第 ${esc(info.round)} 局落後追趕：積分最低的 <strong>${esc(info.playerName)}</strong>（${esc(info.minScore)} 分）額外獲得 1 張未使用分鐘卡！</div>`;
                } else {
                    catchUpBannerHtml = `<div style="margin:0 0 12px; padding:10px 12px; border-radius:8px; background:rgba(255,210,127,0.12); border:1px solid rgba(255,210,127,0.4); color:#ffeaa7; font-size:0.86rem;">◈ 第 ${esc(info.round)} 局落後追趕：有 ${esc(info.tiedCount)} 位時魔同為最低分（${esc(info.minScore)} 分），本局不發放額外分鐘卡。</div>`;
                }
            }

            const focusGridHtml = renderRoundReadyFocusHtml(gs, sorted, humanId, prevRankMap, esc);
            let html = `
                ${focusGridHtml}
                ${catchUpBannerHtml}
                <table class="round-score-table">
                    <thead>
                        <tr>
                            <th style="width: 15%;">${esc(colRank)}</th>
                            <th style="width: 25%;">${esc(colPlayer)}</th>
                            <th style="width: 24%;">${esc(colRole)}</th>
                            <th style="width: 18%; text-align: center;">${esc(colRoundScore)}</th>
                            <th style="width: 18%; text-align: right;">${esc(colTotalScore)}</th>
                        </tr>
                    </thead>
                    <tbody>
            `;

            sorted.forEach((p, idx) => {
                const isHuman = p.id === humanId;
                const isLeader = p.score === maxScore && p.score > 0;
                const rankIcon = idx === 0 ? '★ 1' : (idx === 1 ? '★ 2' : (idx === 2 ? '★ 3' : `${idx + 1}`));
                let rankDeltaHtml = '';
                if (prevRankMap.has(p.id)) {
                    const diff = prevRankMap.get(p.id) - idx;
                    if (diff > 0) rankDeltaHtml = `<span class="rank-delta is-up">▲ +${diff}</span>`;
                    else if (diff < 0) rankDeltaHtml = `<span class="rank-delta is-down">▼ ${diff}</span>`;
                    else rankDeltaHtml = `<span class="rank-delta is-flat">—</span>`;
                }
                const rawRole = p.roleCard || p.type;
                const roleKey = (rawRole && String(rawRole).includes('時魔')) ? '時魔' : rawRole;
                const roleColor = (window.UI_CONFIG?.ROLE_COLORS && window.UI_CONFIG.ROLE_COLORS[roleKey]) || '#ffd27f';
                const localizedRole = window.i18n ? window.i18n.getRoleName(rawRole) : rawRole;
                const ejectedText = window.i18n ? window.i18n.t('ui.round_ready.ejected') : '(被吞噬)';
                const devouredPill = p.isEjected ? `<span class="devoured-pill">☠ 本局被吞噬</span>` : '';
                const roleDisplay = p.isEjected ? `<s style="opacity:0.6;">${esc(localizedRole)}</s> ${esc(ejectedText)}` : esc(localizedRole);
                const humanBadgeText = window.i18n ? window.i18n.t('ui.labels.you_tag').replace('★', '') : '我';
                const humanBadge = isHuman ? `<span class="score-badge-human">${esc(humanBadgeText)}</span>` : '';
                const earnedGears = (typeof p.roundScore === 'number')
                    ? p.roundScore
                    : (p.type === '天使' ? Math.max(0, p.deductedGearCount || 0) : (p.isEjected ? 0 : p.gearCards));
                const rawGearText = window.i18n ? window.i18n.t('ui.round_ready.pts_gear', { gear: earnedGears }) : `+${earnedGears} 齒`;
                const gearText = earnedGears < 0 ? rawGearText.replace('+-', '-') : rawGearText;
                const ptsText = window.i18n ? window.i18n.t('ui.round_ready.pts_total', { pts: p.score }) : `${p.score} 分`;

                html += `
                    <tr class="${isHuman ? 'is-human' : ''} ${isLeader ? 'is-leader' : ''} ${p.isEjected ? 'is-devoured-row' : ''}">
                        <td>${rankIcon}${rankDeltaHtml}</td>
                        <td>${esc(p.name)}${humanBadge}${devouredPill}</td>
                        <td style="color:${roleColor};">${roleDisplay}</td>
                        <td style="text-align: center;" class="score-pts-round">${esc(gearText)}</td>
                        <td style="text-align: right;" class="score-pts-total">${esc(ptsText)}</td>
                    </tr>
                `;
            });

            html += `</tbody></table>`;
            // M3-1：排行榜下方加「本局回顧」區（只讀 lastReviewSummary 快照）。
            html += renderPostGameReviewHtml(gs, humanId);
            scoreContainer.innerHTML = html;
        } else {
            scoreContainer.innerHTML = '';
        }
    }

    // 播放提示音效
    if (window.gameAudio && typeof window.gameAudio.playChime === 'function') {
        window.gameAudio.playChime();
    }

    // 顯示彈窗
    openModal(overlay, document.getElementById('btn-start-next-round'));
};

// 選用：人類玩家逾時自動代打防卡關保險（預設關閉，開啟後連續 45 秒未操作自動依 AI 策略代出）
const HumanTurnTimeoutGuard = (() => {
    let timerId = null;
    let activeKey = null;
    const TIMEOUT_MS = 45000;

    function clear() {
        if (timerId !== null) {
            clearTimeout(timerId);
            timerId = null;
        }
        activeKey = null;
    }

    function computePendingKey(gs) {
        if (!gs || gs.gameEnded) return null;
        if (gs.isOnlineMatch) return null;
        if (window.GAME_CONFIG?.tutorialMode) return null;
        if (typeof window.isPlayerAwayFromGame === 'function' && window.isPlayerAwayFromGame()) return null;
        const humanId = (typeof window.getEffectiveHumanPlayerId === 'function') ? window.getEffectiveHumanPlayerId() : 'SM_1';
        const isMine = (ownerId) => !ownerId || ownerId === humanId;
        if (gs.waitingSinPreRoundDiscard && isMine(gs.waitingSinPreRoundDiscardPlayerId)) return `sinDiscard:${gs.gameRound}`;
        if (gs.waitingSecondHandFinalChoice && isMine(gs.waitingSecondHandFinalChoicePlayerId)) return `secFinal:${gs.gameRound}:${gs.roundMarker}`;
        if (gs.waitingAngelHumanBidFirst) return `angelBidFirst:${gs.gameRound}:${gs.roundMarker}`;
        if (gs.currentRoundAIChoices !== null) return `minute:${gs.gameRound}:${gs.roundMarker}`;
        if (gs.waitingHourChoice && isMine(gs.waitingHourChoicePlayerId)) return `hour:${gs.gameRound}:${gs.roundMarker}:${gs.nextHourPickerIndex}`;
        if (gs.waitingMinuteHandChoice && isMine(gs.waitingMinuteHandChoicePlayerId)) return `minAbility:${gs.gameRound}:${gs.roundMarker}`;
        if (gs.waitingAngelProtectChoice && isMine(gs.waitingAngelProtectPlayerId)) return `angelProtect:${gs.gameRound}:${gs.roundMarker}`;
        if (gs.waitingAngelFlightChoice && isMine(gs.waitingAngelFlightPlayerId)) return `angelFlight:${gs.gameRound}:${gs.roundMarker}`;
        if (gs.waitingCursedProtectChoice && isMine(gs.waitingCursedProtectPlayerId)) return `cursedProtect:${gs.gameRound}:${gs.roundMarker}`;
        return null;
    }

    function executeFallback(gs) {
        clear();
        if (!gs || gs.gameEnded) return;
        if (gs.isOnlineMatch) return;
        if (gs.isInteractiveTutorial) return;
        if (!window.UI_CONFIG?.AUTO_PLAY_TIMEOUT) return;
        if (typeof window.isPlayerAwayFromGame === 'function' && window.isPlayerAwayFromGame()) return;

        const humanId = (typeof window.getEffectiveHumanPlayerId === 'function') ? window.getEffectiveHumanPlayerId() : 'SM_1';
        const isMine = (ownerId) => !ownerId || ownerId === humanId;
        const human = (gs.players || []).find(p => p.id === humanId);
        if (!human || human.isEjected) return;

        if (gs.waitingSinPreRoundDiscard && isMine(gs.waitingSinPreRoundDiscardPlayerId) && typeof handleHumanSinPreRoundDiscard === 'function') {
            appLogger.log('[System] 操作逾時，自動執行時之惡開局棄牌。');
            handleHumanSinPreRoundDiscard(gs, 'max');
        } else if (gs.waitingSecondHandFinalChoice && isMine(gs.waitingSecondHandFinalChoicePlayerId) && Array.isArray(gs.secondHandPendingCards) && gs.secondHandPendingCards.length > 0) {
            if (typeof handleHumanSecondHandFinalChoice === 'function') {
                appLogger.log('[System] 操作逾時，自動選擇秒針最終出牌。');
                handleHumanSecondHandFinalChoice(gs, gs.secondHandPendingCards[0].value);
            }
        } else if ((gs.waitingAngelHumanBidFirst || gs.currentRoundAIChoices !== null) && Array.isArray(human.hand) && human.hand.length > 0) {
            let chosenVal = human.hand[0].value;
            const aiFn = (gs.gameMode === '3P') ? window.makeAIChoice3P : window.makeAIChoice;
            if (typeof aiFn === 'function') {
                const picked = aiFn({ ...human, hand: [...human.hand] }, gs);
                if (picked && typeof picked.value === 'number' && human.hand.some(c => c.value === picked.value)) {
                    chosenVal = picked.value;
                }
            }
            if (typeof handleHumanChoice === 'function') {
                appLogger.log(`[System] 操作逾時，自動代打分鐘卡 [ ${chosenVal} ]。`);
                handleHumanChoice(gs, chosenVal);
            }
        } else if (gs.waitingHourChoice && isMine(gs.waitingHourChoicePlayerId) && Array.isArray(gs.currentDrawnHourCards) && gs.currentDrawnHourCards.length > 0) {
            let pickIdx = 0;
            const hourFn = (gs.gameMode === '3P') ? window.chooseHourCardForAI3P : window.chooseHourCardForAI;
            if (typeof hourFn === 'function') {
                const picked = hourFn(gs, human, [...gs.currentDrawnHourCards]);
                const found = gs.currentDrawnHourCards.indexOf(picked);
                if (found >= 0) pickIdx = found;
            }
            if (typeof handleHumanHourCardChoice === 'function') {
                appLogger.log('[System] 操作逾時，自動挑選小時卡。');
                handleHumanHourCardChoice(gs, pickIdx);
            }
        } else if (gs.waitingMinuteHandChoice && isMine(gs.waitingMinuteHandChoicePlayerId) && typeof handleHumanAbilityChoice === 'function') {
            appLogger.log('[System] 操作逾時，自動略過分針異能。');
            handleHumanAbilityChoice(gs, 'skip');
        } else if (gs.waitingAngelProtectChoice && isMine(gs.waitingAngelProtectPlayerId) && typeof handleHumanAngelProtectChoice === 'function') {
            appLogger.log('[System] 操作逾時，自動略過天使守護。');
            handleHumanAngelProtectChoice(gs, 'skip');
        } else if (gs.waitingAngelFlightChoice && isMine(gs.waitingAngelFlightPlayerId) && typeof handleHumanAngelFlightChoice === 'function') {
            appLogger.log('[System] 操作逾時，自動略過天使飛翔。');
            handleHumanAngelFlightChoice(gs, 'skip');
        } else if (gs.waitingCursedProtectChoice && isMine(gs.waitingCursedProtectPlayerId) && typeof handleHumanCursedProtectChoice === 'function') {
            appLogger.log('[System] 操作逾時，自動略過受詛者保護。');
            handleHumanCursedProtectChoice(gs, 'skip');
        }
    }

    return {
        sync(gs) {
            if (!window.UI_CONFIG?.AUTO_PLAY_TIMEOUT) {
                clear();
                return;
            }
            const key = computePendingKey(gs);
            if (!key) {
                clear();
                return;
            }
            if (key === activeKey && timerId !== null) return;
            clear();
            activeKey = key;
            timerId = setTimeout(() => executeFallback(gs), TIMEOUT_MS);
        },
        clear
    };
})();

if (typeof window !== 'undefined') {
    window.renderSpecialVictoryProgress = renderSpecialVictoryProgress;
    window.renderGameOverPanel = renderGameOverPanel;
    window.showCardStory = showCardStory;
    window.HumanTurnTimeoutGuard = HumanTurnTimeoutGuard;
}
