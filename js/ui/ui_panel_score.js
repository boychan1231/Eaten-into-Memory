// ui_panel_score.js - 即時總分、得分歷程與特殊勝利摘要面板

// 綁定積分面板頁籤 (即時總分 / 勝利進度 / 得分歷程)
function bindScoreTabs() {
    const tabButtons = document.querySelectorAll('.score-tab-btn');
    tabButtons.forEach(btn => {
        if (btn._tabBound) return;
        btn._tabBound = true;
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const targetTab = btn.getAttribute('data-score-tab');
            const parentPanel = btn.closest('.score-panel');
            if (!parentPanel) return;
            parentPanel.querySelectorAll('.score-tab-btn').forEach(b => {
                b.classList.toggle('active', b === btn);
            });
            const panes = parentPanel.querySelectorAll('.score-tab-content');
            panes.forEach(pane => {
                const isTarget = pane.id === `score-tab-content-${targetTab}`;
                pane.style.display = isTarget ? 'block' : 'none';
                if (isTarget) pane.classList.add('active');
                else pane.classList.remove('active');
            });
        });
    });
}

// ✅ 渲染積分面板 (支援即時總分、勝利進度與得分歷程分頁)
function renderScorePanel(gameState) {
    if (!gameState) return;

    // 動態確保 DOM 中具備特殊勝利進度分頁元素 (防禦性回退機制)
    const scorePanels = document.querySelectorAll('.score-panel');
    scorePanels.forEach(panel => {
        const tabBar = panel.querySelector('.score-tab-bar');
        if (tabBar && !tabBar.querySelector('[data-score-tab="special"]')) {
            const histBtn = tabBar.querySelector('[data-score-tab="history"]');
            const specialBtn = document.createElement('button');
            specialBtn.type = 'button';
            specialBtn.className = 'score-tab-btn';
            specialBtn.setAttribute('data-score-tab', 'special');
            specialBtn.setAttribute('data-i18n', 'ui.scores.tab_special_victory');
            specialBtn.textContent = (window.i18n ? window.i18n.t('ui.scores.tab_special_victory') : null) || '★ 勝利進度';
            if (histBtn) tabBar.insertBefore(specialBtn, histBtn);
            else tabBar.appendChild(specialBtn);
        }

        if (!panel.querySelector('#score-tab-content-special')) {
            const histPane = panel.querySelector('#score-tab-content-history');
            const specialPane = document.createElement('div');
            specialPane.id = 'score-tab-content-special';
            specialPane.className = 'score-tab-content';
            specialPane.style.display = 'none';
            const meterEl = document.createElement('div');
            meterEl.id = 'score-special-victory-meter';
            meterEl.className = 'score-special-meter-panel';
            specialPane.appendChild(meterEl);
            if (histPane) panel.insertBefore(specialPane, histPane);
            else panel.appendChild(specialPane);
        }

        const standingsPane = panel.querySelector('#score-tab-content-standings');
        if (standingsPane && !standingsPane.querySelector('#score-special-victory-mini')) {
            const miniBar = document.createElement('div');
            miniBar.id = 'score-special-victory-mini';
            miniBar.className = 'score-special-mini-bar';
            standingsPane.insertBefore(miniBar, standingsPane.firstChild);
        }
    });

    bindScoreTabs();

    // 1. 渲染即時總分榜 (score-list)
    const lists = document.querySelectorAll('#score-list');
    lists.forEach(list => {
        list.innerHTML = '';
        const sortedPlayers = [...gameState.players].sort((a, b) => b.score - a.score);
        const maxScore = sortedPlayers.length > 0 ? sortedPlayers[0].score : -999;

        sortedPlayers.forEach(p => {
            const row = document.createElement('div');
            row.className = 'score-row';

            if (p.score === maxScore && p.score > 0) {
                row.classList.add('leader');
            }
            if (p.isEjected) {
                row.style.opacity = '0.5';
                row.style.textDecoration = 'line-through';
            }

            const roleKey = (p.roleCard && p.roleCard.includes('時魔')) ? '時魔' : p.roleCard;
            const color = (window.UI_CONFIG?.ROLE_COLORS && window.UI_CONFIG.ROLE_COLORS[roleKey])
                ? window.UI_CONFIG.ROLE_COLORS[roleKey]
                : '#ccc';

            const safeName = (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                ? window.escapeHtml(p.name)
                : String(p.name ?? '');
            row.innerHTML = `
                <span class="score-name" style="color:${color}">${safeName}</span>
                <span class="score-val">${p.score}</span>
            `;
            list.appendChild(row);
        });
    });

    // 2. 渲染得分歷程分頁 (score-history-list)
    const histContainers = document.querySelectorAll('#score-history-list');
    histContainers.forEach(container => {
        container.innerHTML = '';

        if (!Array.isArray(gameState.scoreHistory) || gameState.scoreHistory.length === 0) {
            container.innerHTML = `
                <div class="score-history-empty">
                    <div class="score-history-empty-icon material-symbols-outlined">hourglass_empty</div>
                    <div class="score-history-empty-title">第 1 局進行中</div>
                    <div class="score-history-empty-desc">每局結算後，此處將記錄各角色的當局得分、吞噬狀態與累計分數變化。</div>
                </div>
            `;
            return;
        }

        // A. 全體角色歷程總覽 (每位角色的各局得分軌跡)
        const summaryWrapper = document.createElement('div');
        summaryWrapper.className = 'score-history-players-overview';
        summaryWrapper.innerHTML = `<div class="score-history-section-title"><span class="material-symbols-outlined icon-inline">bar_chart</span> 角色得分軌跡</div>`;

        const sortedPlayers = [...gameState.players].sort((a, b) => b.score - a.score);
        sortedPlayers.forEach(p => {
            const roleKey = (p.roleCard && p.roleCard.includes('時魔')) ? '時魔' : p.roleCard;
            const color = (window.UI_CONFIG?.ROLE_COLORS && window.UI_CONFIG.ROLE_COLORS[roleKey])
                ? window.UI_CONFIG.ROLE_COLORS[roleKey]
                : '#ccc';

            const roundPills = gameState.scoreHistory.map(entry => {
                const pEntry = Array.isArray(entry.players) ? entry.players.find(x => x.id === p.id) : null;
                if (!pEntry) return '';
                const scoreText = pEntry.wasEjected
                    ? (pEntry.roundScore > 0 ? `+${pEntry.roundScore} GP(被吞噬)` : '0 GP(被吞噬)')
                    : `+${pEntry.roundScore} GP`;
                const extraClass = pEntry.wasEjected ? 'ejected' : '';
                return `<span class="score-round-chip ${extraClass}">第${entry.round}局: ${scoreText}</span>`;
            }).join('');

            const safePlayerName = (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                ? window.escapeHtml(p.name)
                : String(p.name ?? '');
            const playerCard = document.createElement('div');
            playerCard.className = 'score-player-summary-card';
            playerCard.innerHTML = `
                <div class="score-player-summary-header">
                    <span class="score-name" style="color:${color}">${safePlayerName}</span>
                    <span class="score-val">${p.score} 分</span>
                </div>
                <div class="score-round-chips">${roundPills}</div>
            `;
            summaryWrapper.appendChild(playerCard);
        });
        container.appendChild(summaryWrapper);

        // B. 各局結算明細清單 (由新到舊倒序呈現)
        const roundsWrapper = document.createElement('div');
        roundsWrapper.className = 'score-history-rounds-list';
        roundsWrapper.innerHTML = `<div class="score-history-section-title" style="margin-top: 10px;"><span class="material-symbols-outlined icon-inline">history_edu</span> 各局結算明細</div>`;

        const reversedHistory = [...gameState.scoreHistory].reverse();
        reversedHistory.forEach(entry => {
            const roundCard = document.createElement('div');
            roundCard.className = 'score-history-round-card';

            let rowsHtml = '';
            if (Array.isArray(entry.players)) {
                entry.players.forEach(p => {
                    const roleKey = (p.roleCard && p.roleCard.includes('時魔')) ? '時魔' : p.roleCard;
                    const color = (window.UI_CONFIG?.ROLE_COLORS && window.UI_CONFIG.ROLE_COLORS[roleKey])
                        ? window.UI_CONFIG.ROLE_COLORS[roleKey]
                        : '#ccc';
                    const gainClass = (p.wasEjected && !(p.roundScore > 0)) ? 'ejected' : (p.roundScore > 0 ? '' : 'zero');
                    const gainText = p.wasEjected
                        ? (p.roundScore > 0 ? `+${p.roundScore} GP (被吞噬)` : '<s>+0 GP</s> (被吞噬)')
                        : `+${p.roundScore} GP`;
                    const safeHistoryName = (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                        ? window.escapeHtml(p.name)
                        : String(p.name ?? '');

                    rowsHtml += `
                        <div class="score-history-row">
                            <span class="score-history-name" style="color:${color}">${safeHistoryName}</span>
                            <div class="score-history-numbers">
                                <span class="score-history-gain ${gainClass}">${gainText}</span>
                                <span class="score-history-total">累計 ${p.totalScore}分</span>
                            </div>
                        </div>
                    `;
                });
            }

            roundCard.innerHTML = `
                <div class="score-history-round-header">
                    <span><span class="material-symbols-outlined icon-inline">trophy</span> 第 ${entry.round} 局結算快照</span>
                </div>
                <div class="score-history-rows">${rowsHtml}</div>
            `;
            roundsWrapper.appendChild(roundCard);
        });
        container.appendChild(roundsWrapper);
    });

    // 3. 渲染特殊勝利進度計 (mini 摘要條與完整面板)
    renderSpecialVictoryScoreMeter(gameState);
}

// ✅ 渲染積分頁中的特殊勝利進度計 (mini 摘要條與獨立詳情面板)
function renderSpecialVictoryScoreMeter(gameState) {
    if (!gameState || !Array.isArray(gameState.players)) return;
    const t = (key, params) => (window.i18n ? window.i18n.t(key, params) : null);
    const currentMode = gameState.gameMode || (typeof getGameMode === 'function' ? getGameMode() : (gameState.players.length === 3 ? '3P' : '5P'));

    // 1. 渲染即時總分頁的 mini pill 摘要條 (#score-special-victory-mini)
    const miniBars = document.querySelectorAll('#score-special-victory-mini');
    miniBars.forEach(bar => {
        if (typeof currentMode === 'string' && currentMode.startsWith('PURE')) {
            const totalRounds = gameState.players.length;
            bar.innerHTML = `
                <div class="score-mini-pill mode-3p">
                    <span class="mini-pill-icon material-symbols-outlined">casino</span>
                    <span class="mini-pill-label">純競標 ${totalRounds}P</span>
                    <span class="mini-pill-val">第 ${gameState.gameRound}/${totalRounds} 局</span>
                </div>
            `;
        } else if (currentMode === '3P') {
            const aliveCount = gameState.players.filter(p => !p.isEjected).length;
            const total = gameState.players.length;
            const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                ? window.escapeHtml(v)
                : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
            const label3p = t('ui.scores.mini_3p_survivors') || '生還';
            const detailTitle = esc(t('ui.scores.view_details') || '點擊查看特殊勝利詳情');
            bar.innerHTML = `
                <div class="score-mini-pill mode-3p" title="${detailTitle}">
                    <span class="mini-pill-icon material-symbols-outlined">settings</span>
                    <span class="mini-pill-label">3P ${esc(label3p)}</span>
                    <span class="mini-pill-val ${aliveCount === total ? 'achieved' : ''}">${aliveCount}/${total}</span>
                </div>
            `;
        } else {
            // 5P: 狩獵 X/3, 記憶 X/12, 時之惡 X⚙/已吞噬
            const timeDemons = gameState.players.filter(p => p.type === '時魔');
            const totalDemons = timeDemons.length || 3;
            const ejectedCount = timeDemons.filter(p => p.hasEverBeenEjected).length;
            const isHuntComplete = (totalDemons > 0 && ejectedCount >= totalDemons);

            let lockedCount = 0;
            if (Array.isArray(gameState.clockFace)) {
                gameState.clockFace.forEach(spot => {
                    if (Array.isArray(spot.cards)) {
                        lockedCount += spot.cards.filter(c => c.isPrecious && c.isLocked).length;
                    }
                });
            }
            const isLockComplete = (lockedCount >= 12);

            const sinPlayer = gameState.players.find(p => p.type === '時之惡');
            const isSinEjected = sinPlayer ? (sinPlayer.isEjected || sinPlayer.hasEverBeenEjected) : false;
            const hasCursedOne = currentMode !== '4P' && gameState.players.some(p => p.type === '受詛者');

            const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
                ? window.escapeHtml(v)
                : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
            const labelHunt = esc(t('ui.scores.mini_hunt') || '狩獵');
            const labelLock = esc(t('ui.scores.mini_lock') || '記憶');
            const labelSin = esc(t('ui.scores.mini_sin') || '時之惡');
            const tagSinEjected = esc(t('ui.scores.mini_sin_ejected') || '已吞噬');
            const detailTitle = esc(t('ui.scores.view_details') || '點擊查看特殊勝利詳情');
            const lockPillHtml = hasCursedOne ? `
                <div class="score-mini-pill curse-lock" title="${detailTitle}">
                    <span class="mini-pill-icon material-symbols-outlined">lock</span>
                    <span class="mini-pill-label">${labelLock}</span>
                    <span class="mini-pill-val ${isLockComplete ? 'achieved' : ''}">${lockedCount}/12</span>
                </div>` : '';

            bar.innerHTML = `
                <div class="score-mini-pill demon-hunt" title="${detailTitle}">
                    <span class="mini-pill-icon">◆</span>
                    <span class="mini-pill-label">${labelHunt}</span>
                    <span class="mini-pill-val ${isHuntComplete ? 'achieved' : ''}">${ejectedCount}/${totalDemons}</span>
                </div>${lockPillHtml}
                <div class="score-mini-pill time-demon" title="${detailTitle}">
                    <span class="mini-pill-icon material-symbols-outlined">swords</span>
                    <span class="mini-pill-label">${labelSin}</span>
                    <span class="mini-pill-val ${isSinEjected ? 'achieved' : ''}">${isSinEjected ? tagSinEjected : `${sinPlayer ? sinPlayer.gearCards : 0}⚙`}</span>
                </div>
            `;
        }

        // 綁定點擊切換至 special tab
        if (!bar._bound) {
            bar._bound = true;
            bar.addEventListener('click', (e) => {
                e.preventDefault();
                const parentPanel = bar.closest('.score-panel');
                if (parentPanel) {
                    const btn = parentPanel.querySelector('[data-score-tab="special"]');
                    if (btn) btn.click();
                }
            });
        }
    });

    // 2. 渲染獨立的特殊勝利進度分頁 (#score-special-victory-meter)
    const fullMeters = document.querySelectorAll('#score-special-victory-meter');
    const renderFn = (typeof renderSpecialVictoryProgress === 'function')
        ? renderSpecialVictoryProgress
        : (typeof window !== 'undefined' && typeof window.renderSpecialVictoryProgress === 'function' ? window.renderSpecialVictoryProgress : null);

    if (renderFn) {
        fullMeters.forEach(meterContainer => {
            renderFn(gameState, meterContainer);
        });
    }
}
