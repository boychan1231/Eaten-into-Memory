// tutorial_mode.js - 新手教學模式與引導指標管理器

(function () {
    let tutorialSpotlightEl = null;
    let autoDismissTimer = null;
    const TOOLTIP_AUTO_DISMISS_SECONDS = 25; // 備用

    // 教學歷史閱覽記錄與當前檢視索引
    const tutorialHistory = [];
    let currentHistoryIndex = -1;

    // 歡迎詞整場遊戲僅出現一次；「無須挑選小時卡」須由玩家點擊任意處才放行下一條教學
    let hasShownWelcomeInCurrentGame = false;
    let awaitingNoHourClickAck = false;
    let noHourClickAckHandler = null;
    let noHourClickArmTimer = null;
    // 追蹤當前畫面上正在展示之教學步驟所屬局次與階段，防止同階段內重複 updateUI() 誤呼叫 clearTutorialPointers() 秒殺氣泡
    let activeTutorialContext = null;

    function setActiveTutorialContext(stepId, stage, gameState) {
        activeTutorialContext = {
            stepId,
            stage,
            gameRound: gameState ? gameState.gameRound : null,
            roundMarker: gameState ? gameState.roundMarker : null
        };
    }

    function isKeepingActiveStep(stage, gameState) {
        if (!activeTutorialContext || !gameState) return false;
        const tooltip = document.getElementById('tutorial-pointer-tooltip');
        if (!tooltip || tooltip.classList.contains('hidden')) return false;
        return (
            activeTutorialContext.stage === stage &&
            activeTutorialContext.gameRound === gameState.gameRound &&
            activeTutorialContext.roundMarker === gameState.roundMarker
        );
    }

    function disarmNoHourClickAck() {
        awaitingNoHourClickAck = false;
        if (noHourClickArmTimer) {
            clearTimeout(noHourClickArmTimer);
            noHourClickArmTimer = null;
        }
        if (noHourClickAckHandler && typeof document !== 'undefined') {
            document.removeEventListener('click', noHourClickAckHandler, true);
            noHourClickAckHandler = null;
        }
    }

    function resumeCountdownIfPaused() {
        const isAwayFromGame = typeof window.isPlayerAwayFromGame === 'function' && window.isPlayerAwayFromGame();
        if (!isAwayFromGame && window.AutoNextRoundTimer && window.AutoNextRoundTimer.isPaused && typeof window.AutoNextRoundTimer.resume === 'function') {
            window.AutoNextRoundTimer.resume();
        }
    }

    function armNoHourClickAck() {
        disarmNoHourClickAck();
        awaitingNoHourClickAck = true;

        if (window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.pause === 'function') {
            window.AutoNextRoundTimer.pause();
        }

        noHourClickAckHandler = (e) => {
            if (!awaitingNoHourClickAck) {
                disarmNoHourClickAck();
                return;
            }
            const target = e && e.target;
            if (target && typeof target.closest === 'function' && target.closest('#tutorial-prev-btn, #tutorial-next-btn')) {
                return;
            }

            const isActionBtn = Boolean(
                target &&
                typeof target.closest === 'function' &&
                target.closest('#tutorial-mute-btn, #tutorial-close-btn, #btn-replay-tutorial, #tutorial-sheet-btn, #btn-quick-cheat-sheet, #quick-cheat-close-btn')
            );

            disarmNoHourClickAck();

            if (isActionBtn) {
                setTimeout(() => {
                    resumeCountdownIfPaused();
                }, 0);
                return;
            }

            setTimeout(() => {
                resumeCountdownIfPaused();
                if (window.globalGameState) {
                    updateTutorialPointers(window.globalGameState, false);
                }
            }, 0);
        };

        noHourClickArmTimer = setTimeout(() => {
            noHourClickArmTimer = null;
            if (awaitingNoHourClickAck && noHourClickAckHandler && typeof document !== 'undefined') {
                document.addEventListener('click', noHourClickAckHandler, true);
            }
        }, 0);
    }

    function getHumanPlayer(gameState) {
        if (!gameState || !Array.isArray(gameState.players)) return null;
        const humanId = (typeof window.getEffectiveHumanPlayerId === 'function')
            ? window.getEffectiveHumanPlayerId()
            : null;
        if (humanId !== null && humanId !== undefined) {
            const byId = gameState.players.find(p => p && (p.id === humanId || String(p.id) === String(humanId)));
            if (byId) return byId;
        }
        return gameState.players.find(p => p && (p.isHuman || p.id === 0 || p.id === 'SM_1')) || null;
    }

    function openEvoDrawerIfCollapsed() {
        const evoDrawer = document.getElementById('evo-panel-details');
        if (evoDrawer && !evoDrawer.open) {
            evoDrawer.open = true;
        }
    }

    // 清除自動隱藏計時器
    function clearAutoDismissTimer() {
        if (autoDismissTimer) {
            clearTimeout(autoDismissTimer);
            autoDismissTimer = null;
        }
    }

    // 氣泡提示自動隱藏排程（依使用者指示：教學說明不會自動消除，而是在執行教學說明的動作後自動進入下一個說明，不再設置自動定時器）
    function scheduleAutoDismiss() {
        clearAutoDismissTimer();
    }

    // 清除目前畫面上所有引導高亮與氣泡提示
    function clearTutorialPointers() {
        const wasAwaitingAck = awaitingNoHourClickAck;
        activeTutorialContext = null;
        disarmNoHourClickAck();
        clearAutoDismissTimer();

        if (tutorialSpotlightEl) {
            tutorialSpotlightEl.classList.remove('tutorial-spotlight');
            tutorialSpotlightEl = null;
        }
        document.querySelectorAll('.tutorial-spotlight').forEach(el => {
            el.classList.remove('tutorial-spotlight');
        });

        const bounceArrow = document.getElementById('tutorial-bounce-arrow');
        if (bounceArrow) bounceArrow.classList.add('hidden');

        const tooltip = document.getElementById('tutorial-pointer-tooltip');
        const wasTooltipVisible = (() => {
            const t = document.getElementById('tutorial-pointer-tooltip');
            return Boolean(t && !t.classList.contains('hidden'));
        })();
        if (tooltip) {
            tooltip.classList.add('hidden');
            tooltip.classList.remove('tutorial-fade-in');
            tooltip.style.visibility = '';
        }

        if (wasAwaitingAck || wasTooltipVisible) {
            resumeCountdownIfPaused();
        }
    }

    // 檢驗 DOM 元素是否處於可見狀態（支援 fixed 定位與自訂容器）
    function isElementVisible(el) {
        if (!el) return false;
        if (el === document.body || el.id === 'clock-face' || el.id === 'modern-board' || el.id === 'table-top') return true;
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) return true;
        if (typeof el.getClientRects === 'function' && el.getClientRects().length > 0) return true;
        return false;
    }

    // 依當前視口尺寸動態調整教學提示框寬度與最大高度（保留實色背景且不使用 backdrop-filter 或 transform）
    function applyResponsiveTooltipSize(tooltip) {
        if (!tooltip || !tooltip.style) return;
        const vv = (typeof window !== 'undefined' && window.visualViewport) ? window.visualViewport : null;
        const vw = (vv && vv.width > 0) ? Math.round(vv.width) : ((typeof window !== 'undefined' && window.innerWidth) || 1280);
        const vh = (vv && vv.height > 0) ? Math.round(vv.height) : ((typeof window !== 'undefined' && window.innerHeight) || 720);
        const isInteractive = Boolean(window.globalGameState && window.globalGameState.isInteractiveTutorial);

        let targetW;
        if (vh <= 540) {
            targetW = Math.round(Math.max(260, Math.min(vw * 0.56, isInteractive ? 400 : 360, vw - 24)));
        } else if (vw <= 768) {
            targetW = Math.round(Math.max(260, Math.min(vw - 24, 400)));
        } else if (vw >= 1200) {
            targetW = Math.round(Math.max(340, Math.min(vw * (isInteractive ? 0.30 : 0.28), isInteractive ? 460 : 420)));
        } else {
            targetW = Math.round(Math.max(300, Math.min(vw * 0.36, 420)));
        }

        let maxH;
        if (vh <= 540) {
            maxH = Math.max(140, vh - 96);
        } else if (vh <= 720) {
            maxH = Math.max(200, Math.min(420, vh - 140));
        } else {
            maxH = Math.max(260, Math.min(520, vh - 170));
        }

        tooltip.style.width = `${targetW}px`;
        tooltip.style.maxWidth = `${Math.max(260, vw - 20)}px`;
        tooltip.style.maxHeight = `${maxH}px`;

        if (typeof tooltip.querySelector === 'function') {
            const bodyEl = tooltip.querySelector('.tutorial-tooltip-body');
            if (bodyEl && bodyEl.style) {
                bodyEl.style.maxHeight = `${Math.max(80, maxH - 88)}px`;
            }
        }
    }

    // 計算提示框的最佳定位與指向箭頭
    function computeOptimalPosition(targetEl, tooltipEl, preferredPlacement = 'auto') {
        const isClockContainer = targetEl.id === 'clock-face' || targetEl.id === 'modern-board' || targetEl.id === 'table-top' || targetEl === document.body;
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const isInteractive = Boolean(window.globalGameState && window.globalGameState.isInteractiveTutorial);

        // 實測提示框真實尺寸
        const tooltipRect = tooltipEl.getBoundingClientRect();
        const tooltipWidth = tooltipRect.width || Math.min(400, viewportWidth - 24);
        const tooltipHeight = tooltipRect.height || 160;

        // 互動實戰教學：優先貼近目標元素並以箭頭明確指向，不再強制丟到最左側
        if (isInteractive && isClockContainer) {
            const handArea = document.getElementById('human-player-area');
            const handTop = (handArea && handArea.getBoundingClientRect().top > 180)
                ? handArea.getBoundingClientRect().top
                : viewportHeight - 130;
            const idealLeft = viewportWidth >= 1000
                ? Math.round(viewportWidth * 0.54)
                : Math.round((viewportWidth - tooltipWidth) / 2);
            const safeLeft = Math.max(16, Math.min(idealLeft, viewportWidth - tooltipWidth - 16));
            const idealTop = Math.round(Math.min(handTop - tooltipHeight - 18, (viewportHeight - tooltipHeight) * 0.56));
            const safeTop = Math.max(96, Math.min(idealTop, viewportHeight - tooltipHeight - 16));
            return { left: safeLeft, top: safeTop, arrow: 'none', arrowX: tooltipWidth / 2, arrowY: 0 };
        }

        // 【方案 A】：一般寬螢幕教學（且非低高度橫屏）時動態避讓左側選單群 (.hud-drawer-left)
        const isWideScreen = !isInteractive && viewportWidth >= 1000 && viewportHeight > 520;
        if (isWideScreen) {
            let leftStackBottom = 72;
            let leftStackRight = 20;
            const leftStack = (typeof document !== 'undefined' && typeof document.querySelector === 'function')
                ? document.querySelector('.hud-drawer-left')
                : null;
            if (leftStack && leftStack.children) {
                Array.from(leftStack.children).forEach(child => {
                    if (!child || typeof child.getBoundingClientRect !== 'function') return;
                    const cr = child.getBoundingClientRect();
                    if (cr.width > 0 && cr.height > 0) {
                        if (cr.bottom > leftStackBottom) leftStackBottom = cr.bottom;
                        if (cr.right > leftStackRight) leftStackRight = cr.right;
                    }
                });
            }

            const handArea = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
                ? document.getElementById('human-player-area')
                : null;
            let bottomLimit = viewportHeight - 16;
            if (handArea && typeof handArea.getBoundingClientRect === 'function') {
                const hr = handArea.getBoundingClientRect();
                if (hr.height > 0 && hr.top > 120) {
                    bottomLimit = Math.min(bottomLimit, hr.top - 10);
                }
            }

            const belowTop = Math.round(leftStackBottom + 12);
            if (belowTop + tooltipHeight <= bottomLimit) {
                return { left: 20, top: belowTop, arrow: 'none', arrowX: tooltipWidth / 2, arrowY: 0 };
            }

            // 左側抽屜展開導致正下方空間不足：改置於左側選單右緣外側，絕不遮擋左側選單
            const safeLeft = Math.max(20, Math.min(Math.round(leftStackRight + 14), viewportWidth - tooltipWidth - 16));
            const minTop = 72;
            const maxTop = Math.max(minTop, Math.round(bottomLimit - tooltipHeight));
            const idealTop = Math.round((viewportHeight - tooltipHeight) * 0.36);
            const safeTop = Math.max(minTop, Math.min(idealTop, maxTop));
            return { left: safeLeft, top: safeTop, arrow: 'none', arrowX: tooltipWidth / 2, arrowY: 0 };
        }

        // 若目標為全屏鐘面/桌面容器：懸浮於畫面中央偏右安全區，防止阻擋中央鐘面
        if (isClockContainer) {
            const idealLeft = viewportWidth > 768
                ? Math.round(viewportWidth * 0.52)
                : Math.round((viewportWidth - tooltipWidth) / 2);
            const idealTop = Math.round((viewportHeight - tooltipHeight) * 0.42);
            const safeLeft = Math.max(12, Math.min(idealLeft, viewportWidth - tooltipWidth - 16));
            const safeTop = Math.max(64, Math.min(idealTop, viewportHeight - tooltipHeight - 16));
            return { left: safeLeft, top: safeTop, arrow: 'none', arrowX: tooltipWidth / 2, arrowY: 0 };
        }

        const rect = targetEl.getBoundingClientRect();

        // 若指定為「中央偏右 (center-right)」（如開局歡迎教學指南指向下一回合按鈕），懸浮於中央偏右安全區並指向目標
        if (preferredPlacement === 'center-right') {
            const isLowHeight = viewportHeight <= 540;
            const idealLeft = viewportWidth > 768
                ? Math.round(viewportWidth * 0.50)
                : Math.round((viewportWidth - tooltipWidth) / 2);
            const idealTop = Math.round((viewportHeight - tooltipHeight) * (isLowHeight ? 0.30 : 0.42));
            const minSafeTop = isLowHeight ? 40 : 64;
            const handContainer = isLowHeight ? (document.getElementById('human-player-area') || document.getElementById('human-hand')) : null;
            const handTopLimit = handContainer ? handContainer.getBoundingClientRect().top : rect.top;
            const bottomBoundary = Math.min(rect.top, handTopLimit);
            const maxAllowedTop = bottomBoundary > tooltipHeight + minSafeTop + 8
                ? bottomBoundary - tooltipHeight - 12
                : Math.max(minSafeTop, viewportHeight - tooltipHeight - 12);
            const safeLeft = Math.max(12, Math.min(idealLeft, viewportWidth - tooltipWidth - 12));
            const safeTop = Math.max(minSafeTop, Math.min(idealTop, maxAllowedTop));
            const targetCenterX = rect.left + rect.width / 2;
            const arrowX = Math.max(18, Math.min(tooltipWidth - 18, Math.round(targetCenterX - safeLeft)));
            return { left: safeLeft, top: safeTop, arrow: 'bottom', arrowX, arrowY: tooltipHeight };
        }

        const spaceAbove = rect.top;
        const spaceBelow = viewportHeight - rect.bottom;
        const spaceLeft = rect.left;
        const spaceRight = viewportWidth - rect.right;

        let chosen = preferredPlacement;

        // 智慧評估空間：若偏好方位放不下，自動翻轉至空間充裕的方位
        if (chosen === 'auto' || !['top', 'bottom', 'left', 'right'].includes(chosen)) {
            if (spaceAbove >= tooltipHeight + 16) {
                chosen = 'top';
            } else if (spaceBelow >= tooltipHeight + 16) {
                chosen = 'bottom';
            } else if (spaceLeft >= tooltipWidth + 16) {
                chosen = 'left';
            } else if (spaceRight >= tooltipWidth + 16) {
                chosen = 'right';
            } else {
                chosen = spaceAbove >= spaceBelow ? 'top' : 'bottom';
            }
        }

        // 邊界防禦與覆蓋重疊翻轉
        if (chosen === 'left' && spaceLeft < tooltipWidth + 14) {
            chosen = spaceAbove >= tooltipHeight + 14 ? 'top' : (spaceBelow >= tooltipHeight + 14 ? 'bottom' : 'top');
        } else if (chosen === 'right' && spaceRight < tooltipWidth + 14) {
            chosen = spaceAbove >= tooltipHeight + 14 ? 'top' : (spaceBelow >= tooltipHeight + 14 ? 'bottom' : 'left');
        } else if (chosen === 'top' && spaceAbove < tooltipHeight + 14 && spaceBelow > spaceAbove) {
            chosen = 'bottom';
        } else if (chosen === 'bottom' && spaceBelow < tooltipHeight + 14 && spaceAbove > spaceBelow) {
            chosen = 'top';
        }

        let top = 0;
        let left = 0;
        let arrow = 'bottom';

        if (chosen === 'top') {
            // 氣泡位於目標上方，箭頭朝下指向目標，保留 16px 安全淨空，絕不覆蓋目標卡牌
            top = rect.top - tooltipHeight - 16;
            left = rect.left + rect.width / 2 - tooltipWidth / 2;
            arrow = 'bottom';
        } else if (chosen === 'bottom') {
            // 氣泡位於目標下方，箭頭朝上指向目標
            top = rect.bottom + 14;
            left = rect.left + rect.width / 2 - tooltipWidth / 2;
            arrow = 'top';
        } else if (chosen === 'left') {
            // 氣泡位於目標左方，箭頭朝右指向目標
            left = rect.left - tooltipWidth - 14;
            top = rect.top + rect.height / 2 - tooltipHeight / 2;
            arrow = 'right';
        } else if (chosen === 'right') {
            // 氣泡位於目標右方，箭頭朝左指向目標
            left = rect.right + 14;
            top = rect.top + rect.height / 2 - tooltipHeight / 2;
            arrow = 'left';
        }

        // 強化低高度橫屏 (viewportHeight <= 540) 下對手牌與出牌按鈕的幾何避讓
        const isHandOrControlTarget = (typeof targetEl.closest === 'function') && (
            targetEl.closest('#human-player-area') ||
            targetEl.closest('#human-controls') ||
            targetEl.closest('#human-hand') ||
            targetEl.closest('.minute-card') ||
            targetEl.id === 'confirm-move-btn' ||
            targetEl.id === 'next-step-btn'
        );

        if (viewportHeight <= 540 && isHandOrControlTarget) {
            // 動態測量手牌或控制區上緣
            const handContainer = document.getElementById('human-player-area') || document.getElementById('human-hand');
            const handTop = handContainer ? handContainer.getBoundingClientRect().top : rect.top;
            
            // Y 軸：保證氣泡底緣永遠在手牌上緣以上 8px，頂部安全緩衝至 36px（避開 Header）
            top = Math.min(top, handTop - tooltipHeight - 8);
            top = Math.max(36, top);
            chosen = 'top';
            arrow = 'bottom';

            // X 軸避讓右側按鈕區：若目標為右下角按鈕或手牌右緣，將氣泡左移，為右下角出牌按鈕保留至少 130px 絕對淨空
            const maxRightAllowed = viewportWidth - tooltipWidth - 130;
            if (maxRightAllowed > 16) {
                left = Math.max(16, Math.min(left, maxRightAllowed));
            }
        }

        // 確保提示框完全在可視視窗安全邊界之內
        // 當氣泡位於目標上方時，maxTopAllowed 嚴格限制在目標頂部上方，絕對防止向下推擠覆蓋手牌卡牌
        const maxTopAllowed = (chosen === 'top')
            ? Math.max(10, rect.top - tooltipHeight - 10)
            : viewportHeight - tooltipHeight - 10;
        const safeLeft = Math.max(10, Math.min(left, viewportWidth - tooltipWidth - 10));
        const safeTop = Math.max(10, Math.min(top, maxTopAllowed));

        // 計算箭頭在氣泡上的相對座標，精確直指目標中心
        const targetCenterX = rect.left + rect.width / 2;
        const targetCenterY = rect.top + rect.height / 2;
        const arrowX = Math.max(18, Math.min(tooltipWidth - 18, Math.round(targetCenterX - safeLeft)));
        const arrowY = Math.max(14, Math.min(tooltipHeight - 14, Math.round(targetCenterY - safeTop)));

        return { left: safeLeft, top: safeTop, arrow, arrowX, arrowY };
    }

    // 更新教學視窗底部的上一則/下一則導覽狀態
    function updateTutorialNav() {
        const prevBtn = document.getElementById('tutorial-prev-btn');
        const nextBtn = document.getElementById('tutorial-next-btn');
        const statusEl = document.getElementById('tutorial-history-status');
        if (!prevBtn || !nextBtn || !statusEl) return;

        const total = tutorialHistory.length;
        if (total <= 1) {
            prevBtn.disabled = true;
            nextBtn.disabled = true;
            const latestLabel = window.i18n ? window.i18n.t('tutorial.latest_tag') : '最新進度';
            statusEl.textContent = total === 1 ? latestLabel : '';
            statusEl.classList.remove('is-historical');
            return;
        }

        const currentPos = currentHistoryIndex + 1;
        const isLatest = (currentHistoryIndex === total - 1);
        const currentEntry = tutorialHistory[currentHistoryIndex];
        const isSeriesItem = Boolean(currentEntry && currentEntry.options && currentEntry.options.isSeriesPart);

        prevBtn.disabled = (currentHistoryIndex <= 0);
        nextBtn.disabled = isLatest;

        if (isLatest || isSeriesItem) {
            statusEl.textContent = `${currentPos} / ${total}`;
            statusEl.classList.remove('is-historical');
        } else {
            const histTag = window.i18n ? window.i18n.t('tutorial.history_tag') : '（歷史閱覽）';
            statusEl.textContent = `${currentPos} / ${total} ${histTag}`;
            statusEl.classList.add('is-historical');
        }
    }

    // 歷史閱覽切換函式（delta = -1 閱覽上一則，delta = 1 閱覽下一則）
    function navigateTutorialHistory(delta) {
        if (tutorialHistory.length === 0) return;
        const targetIndex = currentHistoryIndex + delta;
        if (targetIndex < 0 || targetIndex >= tutorialHistory.length) return;

        currentHistoryIndex = targetIndex;
        const entry = tutorialHistory[currentHistoryIndex];
        if (!entry) return;

        const isLatest = (currentHistoryIndex === tutorialHistory.length - 1);
        const isSeriesItem = Boolean(entry.options && entry.options.isSeriesPart);
        let displayMsg = entry.messageText;
        if (!isLatest && !isSeriesItem) {
            displayMsg = `<div style="font-size:0.78rem; color:#ff9ff3; margin-bottom:4px; font-weight:bold;">◈【歷史教學回顧】</div>` + displayMsg;
        }

        renderTutorialMessage(entry.targetSelector, displayMsg, entry.preferredPlacement, entry.options);
        updateTutorialNav();
    }

    // 取得或建立高亮光環上方的跳動箭頭元素
    function getOrCreateBounceArrow() {
        let arrowEl = document.getElementById('tutorial-bounce-arrow');
        if (!arrowEl && document.body) {
            arrowEl = document.createElement('div');
            arrowEl.id = 'tutorial-bounce-arrow';
            arrowEl.className = 'hidden';
            arrowEl.setAttribute('aria-hidden', 'true');
            arrowEl.textContent = '▼';
            document.body.appendChild(arrowEl);
        }
        return arrowEl;
    }

    // 核心渲染函式：負責幾何測量、定位座標與氣泡框原地淡入顯現
    function renderTutorialMessage(targetSelector, messageText, preferredPlacement = 'auto', options = {}) {
        const tooltip = document.getElementById('tutorial-pointer-tooltip');
        const textEl = document.getElementById('tutorial-tooltip-text');
        if (!tooltip || !textEl) return;

        const isInteractive = Boolean(window.globalGameState && window.globalGameState.isInteractiveTutorial);
        tooltip.classList.toggle('is-interactive-guide', isInteractive);

        if (options && options.openEvoDrawer && typeof window !== 'undefined' && window.innerWidth > 768 && window.innerHeight > 520) {
            openEvoDrawerIfCollapsed();
        }

        let targetEl = null;
        if (typeof targetSelector === 'string') {
            targetEl = document.querySelector(targetSelector);
        } else if ((typeof HTMLElement !== 'undefined' && targetSelector instanceof HTMLElement) || (targetSelector && typeof targetSelector === 'object' && (targetSelector.nodeType === 1 || targetSelector._rect))) {
            targetEl = targetSelector;
        }

        // 若目標暫時不可見（例如歷史步驟之按鈕已隱藏），安全退回至 document.body 容器供玩家完整閱讀
        if (!targetEl || !isElementVisible(targetEl)) {
            targetEl = document.body;
        }

        // 清除舊高亮
        if (tutorialSpotlightEl) {
            tutorialSpotlightEl.classList.remove('tutorial-spotlight');
            tutorialSpotlightEl = null;
        }
        document.querySelectorAll('.tutorial-spotlight').forEach(el => {
            el.classList.remove('tutorial-spotlight');
        });

        // 目標高亮：若非全屏容器或 body，加上聚光燈樣式（純光暈無 scale 變形）
        const isClockContainer = targetEl.id === 'clock-face' || targetEl.id === 'modern-board' || targetEl.id === 'table-top' || targetEl === document.body;
        if (!isClockContainer && isElementVisible(targetEl)) {
            targetEl.classList.add('tutorial-spotlight');
            tutorialSpotlightEl = targetEl;
        }

        // 處理高亮光環上方的跳動箭頭
        const bounceArrow = getOrCreateBounceArrow();
        if (bounceArrow) {
            if (options && options.showBounceArrow && !isClockContainer && isElementVisible(targetEl) && typeof targetEl.getBoundingClientRect === 'function') {
                const rect = targetEl.getBoundingClientRect();
                bounceArrow.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
                bounceArrow.style.top = `${Math.round(rect.top - 10)}px`;
                bounceArrow.classList.remove('hidden');
            } else {
                bounceArrow.classList.add('hidden');
            }
        }

        // 設定訊息內容
        textEl.innerHTML = messageText;

        // 關鍵強化：先依當前視窗動態調整教學氣泡安全寬高，再於 visibility: hidden 下強制重排取得真實尺寸
        applyResponsiveTooltipSize(tooltip);
        tooltip.classList.remove('hidden');
        tooltip.style.visibility = 'hidden';
        tooltip.style.transition = 'none';
        void tooltip.offsetWidth; // 強制重排

        // 計算最佳定位座標（基於實測真實尺寸）
        const pos = computeOptimalPosition(targetEl, tooltip, preferredPlacement);
        tooltip.setAttribute('data-arrow', pos.arrow);

        // 切換教學步驟或重新顯示時，一律先於 DOM 精確設定座標，絕不在畫面上橫向飛竄
        tooltip.style.left = `${pos.left}px`;
        tooltip.style.top = `${pos.top}px`;

        if (typeof tooltip.style.setProperty === 'function') {
            tooltip.style.setProperty('--arrow-x', `${pos.arrowX}px`);
            tooltip.style.setProperty('--arrow-y', `${pos.arrowY}px`);
        } else {
            tooltip.style['--arrow-x'] = `${pos.arrowX}px`;
            tooltip.style['--arrow-y'] = `${pos.arrowY}px`;
        }

        // 尺寸與座標定錨完成後，恢復可見並以純透明度原地淡入顯現（常駐顯示，直到玩家執行說明動作推進）
        tooltip.style.visibility = 'visible';
        tooltip.classList.remove('tutorial-fade-in');
        void tooltip.offsetWidth; // 強制觸發重繪 (reflow) 使定位立即生效
        tooltip.classList.add('tutorial-fade-in');
    }

    // 將動態氣泡提示框指向目標 DOM 元素（納入歷史記錄佇列供回溯閱覽）
    function showTutorialPointer(targetSelector, messageText, preferredPlacement = 'auto', options = {}) {
        // 若玩家停用教學模式且非手動強制顯示（例如實戰教學手動點「提示」），不動作
        if (!(options && options.forceShow) && window.GAME_CONFIG && window.GAME_CONFIG.tutorialMode === false) {
            clearTutorialPointers();
            return;
        }

        // 記錄至歷史記錄佇列（連續相同訊息不重複新增）
        const lastEntry = tutorialHistory[tutorialHistory.length - 1];
        if (!lastEntry || lastEntry.messageText !== messageText) {
            tutorialHistory.push({
                targetSelector,
                messageText,
                preferredPlacement,
                options
            });
        }
        currentHistoryIndex = tutorialHistory.length - 1;

        renderTutorialMessage(targetSelector, messageText, preferredPlacement, options);
        updateTutorialNav();
    }

    // 連續排入多篇關聯教學指南並停留在首篇，讓玩家以「下一條 ▶」依序切換對應高亮框
    function showTutorialGuideSequence(entries) {
        if (window.GAME_CONFIG && window.GAME_CONFIG.tutorialMode === false) {
            clearTutorialPointers();
            return;
        }
        if (!Array.isArray(entries) || entries.length === 0) return;

        let firstIdx = -1;
        entries.forEach((item, idx) => {
            const opts = { ...(item.options || {}), isSeriesPart: true };
            const existingIdx = tutorialHistory.findIndex(e => e.messageText === item.messageText);
            if (existingIdx !== -1 && idx === 0 && existingIdx === tutorialHistory.length - entries.length) {
                firstIdx = existingIdx;
                return;
            }
            const lastEntry = tutorialHistory[tutorialHistory.length - 1];
            if (!lastEntry || lastEntry.messageText !== item.messageText) {
                tutorialHistory.push({
                    targetSelector: item.targetSelector,
                    messageText: item.messageText,
                    preferredPlacement: item.preferredPlacement || 'auto',
                    options: opts
                });
            }
            if (firstIdx === -1) {
                firstIdx = tutorialHistory.length - 1;
            }
        });

        if (firstIdx < 0) firstIdx = 0;
        currentHistoryIndex = firstIdx;
        const firstEntry = tutorialHistory[currentHistoryIndex];
        renderTutorialMessage(firstEntry.targetSelector, firstEntry.messageText, firstEntry.preferredPlacement, firstEntry.options);
        updateTutorialNav();
    }

    // 追蹤已顯示過的教學步驟，避免同步驟於同一局對局中重複彈出干擾玩家
    const shownSteps = new Set();

    function hasCompletedAllTutorialSteps(gameState) {
        // 核心流程：出牌、挑選小時卡或避險提醒、完成回合
        const hasPlayedCard = shownSteps.has('step1_drag_minute');
        const hasHourStep = shownSteps.has('step3_select_hour') || shownSteps.has('step3_no_hour_notice');
        const hasFinishedRound = shownSteps.has('step4_next_round');
        return hasPlayedCard && hasHourStep && hasFinishedRound;
    }

    // 判斷人類玩家當前角色標識
    function getHumanRoleKey(player) {
        if (!player) return 'young';
        if (player.type === '時之惡') return 'sin';
        if (player.type === '受詛者') return 'scz';
        if (player.type === '天使') return 'angel';
        const roleCard = String(player.roleCard || '');
        if (roleCard.includes('時針')) return 'hour';
        if (roleCard.includes('分針')) return 'minute';
        if (roleCard.includes('秒針')) return 'second';
        return 'young';
    }

    // 取得角色專屬得分與目標說明預設文本 (若 i18n 尚未載入時備用)
    function getDefaultRoleScoringText(roleKey) {
        const is3P = (window.globalGameState?.gameMode === '3P');
        const minCost = window.GAME_DATA?.ABILITY_COSTS?.MINUTE_HAND_MOVE || 2;
        const secCost = is3P
            ? (window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT_3P || 2)
            : (window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT || 3);
        switch (roleKey) {
            case 'angel':
                return '<strong>【✦ 天使 · 犧牲與守護指南】</strong><br>• <strong>計分反轉：</strong>本局累計<strong>被扣除的 GP（1:1）</strong>直接轉為總分，即使被吞噬依然計分！<br>• <strong>明牌先出與回能：</strong>每局 MP 上限為開局 GP×2；每回合率先明牌出牌，取得【★ 珍貴小時卡】可恢復 1 MP。<br>• <strong>核心異能：</strong><strong>飛翔（1 MP）</strong>成為最後一名或受罰存活時可移至未受罰刻度；<strong>守護（1 MP＋1 GP）</strong>可替同格受罰的時魔／受詛者承受 1 次處決。<br>• <strong>✦ 覺醒進化：</strong>當兩位幼體時魔皆完成進化後，天使自動覺醒並獲得最後未被選走的指針專屬能力（時針預知／分針跨格飛翔／秒針 1 MP 暗標與 1↔60 互換）！';
            case 'sin':
                return '<strong>【◆ 時之惡 · 獵殺與得分指南】</strong><br>• <strong>無護盾與 MP 上限：</strong>無護盾、起始 MP ＝ 開局 GP、MP 上限固定為開局 GP + 2（下限 0），平常不在鐘面上；受罰改扣 2 MP（最低 0，不扣 GP）。<br>• <strong>▲ 飢餓懲罰：</strong>若該局無時魔被吞噬，該局得分扣除 2 GP（最低扣至 0，不出局）。<br>• <strong>專屬異能（三選一）：</strong>出牌前可發動【牽引吞噬 (2 MP)】、【封鎖時魔 (3 MP，冷卻 1 回合)】或【不競標暗棄 (+1 MP)】！';
            case 'scz':
                return '<strong>【◈ 受詛者 · 鎖定與得分指南】</strong><br>• <strong>護盾與 GP 機制：</strong>起始與破盾重置為當前 GP（最低 1、無上限）；受罰先扣 2 點護盾，護盾耗盡才扣 1 GP。<br>• <strong>◈ 核心任務：</strong>踩中帶有【★】的珍貴小時卡將其永久鎖定在鐘面，並可遠距消耗護盾守護已鎖定珍貴格中即將受罰的 0 GP 時魔！<br>• <strong>★ 階段獎勵：</strong>第 2 / 3 / 4 局結束前累積鎖定 12 張，依序額外獲得 <strong>+6 / +4 / +2 獎勵分</strong>！<br>• <strong>☠ 終局懲罰：</strong>第 5 局結束若<strong>未滿 12 張</strong>，每缺少 1 張扣除 <strong>2 分</strong>！務必全力搶奪珍貴卡！';
            case 'hour':
                return '<strong>【◈ 時針時魔 · 得分與勝負指南】</strong><br>• <strong>GP 即積分：</strong>局末存活保留的 GP 轉換為最高總分！<br>• <strong>⧖ 預知未來：</strong>每回合自動預覽小時牌庫頂牌數值。<br>• <strong>移底操弄：</strong>主動消耗 MP 將 11、12 點高危毒牌移至底部，確保翻出的都是安全的小數字小時卡，保全自身 GP！';
            case 'minute':
                return `<strong>【◈ 分針時魔 · 得分與勝負指南】</strong><br>• <strong>GP 即積分：</strong>局末存活保留的 GP 轉換為最高總分！<br>• <strong>◈ 相鄰換格避險：</strong>取得小時卡落子後，可固定消耗 ${minCost} MP 順時針或逆時針移動至緊鄰相連且已有小時卡的刻度（如 9→8 或 12→1，不可跨空格），甩開 12 點處決厄運，把受罰丟給對手！`;
            case 'second':
                return `<strong>【◈ 秒針時魔 · 得分與勝負指南】</strong><br>• <strong>GP 即積分：</strong>局末存活保留的 GP 轉換為最高總分！<br>• <strong>◈ 後手雙牌伏擊：</strong>關鍵回合消耗 ${secCost} MP 暗蓋 2 張分鐘卡，看清全場牌後再二選一打出！亦可在「1」或「60」已打出時消耗 1 MP 互換打出！`;
            case 'young':
            default:
                return '<strong>【◈ 時魔幼體 · 得分與勝負指南 (1/2)】</strong><br>• <strong>基礎得分：</strong>每局結束時存活保留的 GP 將 1:1 轉換為總分！<br>• <strong>合作防線：</strong>互相保留小時卡進化並避免全員被時之惡吞噬（時魔全滅將由時之惡陣營直接獲勝）。';
        }
    }

    function getDefaultYoungDemonPart2Text() {
        return '<strong>【◈ 時魔幼體 · 進化與防禦指南 (2/2)】</strong><br>• <strong>★ 成長目標：</strong>爭奪小時卡湊齊 4 大配方進化為時、分、秒針！第 5 局結束時，已進化的時魔享有 <strong>+3 分</strong> 陣營加成！<br>• <strong>⛨ 保命防禦：</strong>MP ≥ 3 且即將受罰時，可消耗全部 MP 抵免傷害一次。';
    }

    // 時魔幼體得分與勝負指南分成 2 篇，並分別高亮對應的 GP 齒輪與進化進度區塊
    function showYoungDemonScoringGuides(prefixHtml, showBounceArrowOnFirst, fallbackTarget) {
        const part1Body = window.i18n
            ? window.i18n.t('tutorial.role_scoring_young')
            : getDefaultRoleScoringText('young');
        const part2Body = window.i18n
            ? window.i18n.t('tutorial.role_scoring_young_2')
            : getDefaultYoungDemonPart2Text();

        const gearTarget = document.querySelector('#human-player-area .resource-chip--gear');
        const firstTarget = (gearTarget && isElementVisible(gearTarget))
            ? gearTarget
            : (fallbackTarget || '#next-step-btn');
        const evoArea = document.getElementById('evolution-progress-area');
        const evoDetails = document.getElementById('evo-panel-details');
        const secondTarget = evoArea || evoDetails || '#human-role-display';

        showTutorialGuideSequence([
            {
                targetSelector: firstTarget,
                messageText: prefixHtml ? `${prefixHtml}<br><br>${part1Body}` : part1Body,
                preferredPlacement: 'top',
                options: { showBounceArrow: Boolean(showBounceArrowOnFirst) }
            },
            {
                targetSelector: secondTarget,
                messageText: part2Body,
                preferredPlacement: 'left',
                options: { openEvoDrawer: true }
            }
        ]);
    }

    function hideSpotRing() {
        const ring = document.getElementById('tutorial-spot-ring');
        if (ring) ring.remove();
    }

    function showSpotRing(pos) {
        hideSpotRing();
        if (typeof window.getClockSpotScreenRect !== 'function' || typeof pos !== 'number') return;
        const rect = window.getClockSpotScreenRect(pos);
        if (!rect) return;
        const ring = document.createElement('div');
        ring.id = 'tutorial-spot-ring';
        ring.className = 'tutorial-spot-ring';
        ring.style.left = `${Math.round(rect.left)}px`;
        ring.style.top = `${Math.round(rect.top)}px`;
        ring.style.width = `${Math.round(rect.width)}px`;
        ring.style.height = `${Math.round(rect.height)}px`;
        document.body.appendChild(ring);
    }

    function hideInteractiveProgressBanner() {
        const banner = document.getElementById('tutorial-progress-banner');
        if (banner) banner.remove();
    }

    function ensureInteractiveProgressBanner(stepNum, totalSteps, titleText, opts = {}) {
        let banner = document.getElementById('tutorial-progress-banner');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'tutorial-progress-banner';
            banner.className = 'tutorial-progress-banner';
            banner.innerHTML = `
                <span class="tut-badge">實戰教學 <strong id="tut-step-counter">1/${totalSteps}</strong></span>
                <span id="tut-step-title" class="tut-step-title"></span>
                <button type="button" id="tut-banner-finish-btn" class="tut-finish-btn" style="display:none;">✦ 完成教學</button>
                <button type="button" id="tut-skip-all-btn" class="tut-skip-btn">跳過教學</button>
            `;
            document.body.appendChild(banner);
            const finishBtn = banner.querySelector('#tut-banner-finish-btn');
            if (finishBtn) {
                finishBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    showTutorialCompleteModal();
                });
            }
            const skipBtn = banner.querySelector('#tut-skip-all-btn');
            if (skipBtn) {
                skipBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    exitInteractiveTutorialToMenu();
                });
            }
        }
        const counterEl = banner.querySelector('#tut-step-counter');
        const titleEl = banner.querySelector('#tut-step-title');
        const finishBtn = banner.querySelector('#tut-banner-finish-btn');
        if (counterEl) counterEl.textContent = `${stepNum}/${totalSteps}`;
        if (titleEl) titleEl.textContent = titleText || '';
        if (finishBtn) finishBtn.style.display = opts.showFinishBtn ? '' : 'none';
    }

    function exitInteractiveTutorialToMenu() {
        hideSpotRing();
        hideInteractiveProgressBanner();
        clearTutorialPointers();
        if (window.GAME_CONFIG) {
            window.GAME_CONFIG.interactiveTutorial = false;
        }
        if (typeof GAME_CONFIG !== 'undefined') {
            GAME_CONFIG.interactiveTutorial = false;
        }
        const completeModal = document.getElementById('tutorial-complete-modal');
        if (completeModal) completeModal.remove();
        window.location.reload();
    }

    function showTutorialCompleteModal() {
        hideSpotRing();
        clearTutorialPointers();
        if (document.getElementById('tutorial-complete-modal')) return;
        const overlay = document.createElement('div');
        overlay.id = 'tutorial-complete-modal';
        overlay.className = 'tutorial-complete-overlay';
        overlay.innerHTML = `
            <div class="tutorial-complete-card">
                <div class="tut-complete-icon"><span class="material-symbols-outlined" style="font-size:42px; color:#feca57;">school</span></div>
                <h2>互動實戰教學完成！</h2>
                <p>您已完整體驗《蝕入記憶》的核心循環：<strong>暗拍競標</strong>、<strong>不進鐘面避險</strong>、<strong>跨時代收集與進化為「時針」</strong>、<strong>時之惡罰則扭曲</strong>、<strong>受詛者跨局鎖定記憶</strong>，以及<strong>分針／秒針</strong>的實戰異能。</p>
                <div class="tut-complete-actions">
                    <button type="button" id="tut-start-real-5p" class="tut-primary-btn">立即開始正式 5P 對局</button>
                    <button type="button" id="tut-back-lobby" class="tut-secondary-btn">返回主選單</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        const startRealBtn = overlay.querySelector('#tut-start-real-5p');
        if (startRealBtn) {
            startRealBtn.addEventListener('click', () => {
                overlay.remove();
                hideInteractiveProgressBanner();
                if (window.GAME_CONFIG) {
                    window.GAME_CONFIG.interactiveTutorial = false;
                    window.GAME_CONFIG.gameMode = '5P';
                    window.GAME_CONFIG.enableAbilities = true;
                }
                if (typeof GAME_CONFIG !== 'undefined') {
                    GAME_CONFIG.interactiveTutorial = false;
                }
                if (typeof window.initializeGame === 'function') {
                    window.globalGameState = window.initializeGame('5P');
                    if (typeof window.updateUI === 'function') window.updateUI(window.globalGameState);
                    if (window.GameOpeningCoordinator && typeof window.GameOpeningCoordinator.notify === 'function') {
                        window.GameOpeningCoordinator.notify('initialized', window.globalGameState);
                    }
                } else {
                    window.location.reload();
                }
            });
        }
        const backBtn = overlay.querySelector('#tut-back-lobby');
        if (backBtn) {
            backBtn.addEventListener('click', () => exitInteractiveTutorialToMenu());
        }
    }

    function getInteractiveRoundScript(gameState) {
        if (!gameState || !gameState.isInteractiveTutorial || gameState.gameRound !== 1) return null;
        return window.INTERACTIVE_TUTORIAL_SCRIPT?.rounds?.[gameState.roundMarker] || null;
    }

    function isCardAllowed(cardValue, gameState) {
        const gs = gameState || window.globalGameState;
        if (!gs || !gs.isInteractiveTutorial || gs.gameRound !== 1) return true;
        const roundScript = getInteractiveRoundScript(gs);
        if (!roundScript) return true;
        const humanPlayer = getHumanPlayer(gs);
        if (roundScript.requireHourHandMove && humanPlayer && (humanPlayer.hourHandMoveCount || 0) < 1) {
            return false; // R6 必須先按「頂牌移底」才解鎖出牌
        }
        if (typeof roundScript.humanForcedBid === 'number') {
            return cardValue === roundScript.humanForcedBid;
        }
        return true;
    }

    function isHourCardAllowed(hourNumber, gameState) {
        const gs = gameState || window.globalGameState;
        if (!gs || !gs.isInteractiveTutorial || gs.gameRound !== 1) return true;
        const roundScript = getInteractiveRoundScript(gs);
        if (!roundScript || typeof roundScript.humanForcedHour !== 'number') return true;
        return hourNumber === roundScript.humanForcedHour;
    }

    function isGuidedCard(cardValue, gameState) {
        const gs = gameState || window.globalGameState;
        if (!gs || !gs.isInteractiveTutorial || gs.gameRound !== 1) return false;
        const roundScript = getInteractiveRoundScript(gs);
        if (!roundScript) return false;
        const humanPlayer = getHumanPlayer(gs);
        if (roundScript.requireHourHandMove && humanPlayer && (humanPlayer.hourHandMoveCount || 0) < 1) {
            return false;
        }
        return cardValue === roundScript.humanForcedBid;
    }

    function runInteractiveTutorialGuide(gameState, force) {
        const humanPlayer = getHumanPlayer(gameState);
        const humanId = humanPlayer ? humanPlayer.id : 'SM_1';
        const nextBtn = document.getElementById('next-step-btn');

        // 實戰教學模式預設不主動彈出 [教學指南] 視窗；僅在手動點「提示」(force === true) 時單次顯示，
        // 並在同階段內保留手動開啟的氣泡直到玩家關閉或推進至下一階段。
        const showInteractiveManualHint = (target, msg, placement, stageKey, extraOpts = {}) => {
            showTutorialPointer(target, msg, placement, Object.assign({}, extraOpts, { forceShow: true }));
            setActiveTutorialContext('interactive_manual', stageKey, gameState);
        };
        const suppressAutoTooltip = (stageKey) => {
            if (
                activeTutorialContext &&
                activeTutorialContext.stepId === 'interactive_manual' &&
                isKeepingActiveStep(stageKey, gameState)
            ) {
                return;
            }
            clearTutorialPointers();
        };

        // 第 2 局 R1：新一局設置與受詛者跨局鎖定保留說明 → 結業
        if (gameState.gameRound >= 2) {
            hideSpotRing();
            ensureInteractiveProgressBanner(13, 13, '第 2 局 R1：新一局設置與跨局記憶保留', { showFinishBtn: true });
            const lockedSpots = (gameState.clockFace || [])
                .filter(s => s && Array.isArray(s.cards) && s.cards.some(c => c.isLocked))
                .map(s => s.position);
            if (lockedSpots.length > 0) showSpotRing(lockedSpots[0]);
            if (!force) {
                suppressAutoTooltip('r2_finish');
                return;
            }
            const msg = `
                <strong>【第 2 局 R1：新一局設置說明】</strong><br>
                • <strong>手牌與資源重置：</strong>新局開始時，全體玩家依座位順時針輪替接手下一副手牌，並依新手牌重新計算起始 <strong>GP</strong> 與 <strong>MP</strong>；本局 MP 上限固定為開局 GP 數，局內 GP 下降不會降低 MP 上限。<br>
                • <strong>跨局鎖定保留：</strong>第 1 局被<strong>受詛者</strong>踩中鎖定的珍貴小時卡（刻度 <strong>${lockedSpots.join('、') || '1、6、8'}</strong> 外圈寶石），會<strong>跨局永久留在鐘面上</strong>！<br><br>
                <button type="button" id="tut-finish-btn" class="tut-inline-finish-btn">✦ 完成互動教學</button>
            `;
            showInteractiveManualHint('#clock-face', msg, 'center-right', 'r2_finish');
            setTimeout(() => {
                const finishBtn = document.getElementById('tut-finish-btn');
                if (finishBtn && !finishBtn._bound) {
                    finishBtn._bound = true;
                    finishBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        showTutorialCompleteModal();
                    });
                }
            }, 0);
            return;
        }

        const r = gameState.roundMarker || 1;
        const roundTitles = {
            1: '認識鐘面、小時格與手牌分鐘值',
            2: '故意輸牌與避險保命（不進鐘面）',
            3: '競標出牌與進入鐘面',
            4: '跨時代蒐集碎片與認識「小時時代」',
            5: '湊齊配方・進化為「時針」',
            6: '操作「時針」異能移走大牌',
            7: '時之惡發動「牽引吞噬」改變罰則',
            8: '受詛者鎖定珍貴小時卡',
            9: '其餘時魔進化為「分針」與「秒針」',
            10: '秒針「雙牌伏擊」出牌示範',
            11: '分針「跳躍移動」移位避險',
            12: '打出最後分鐘卡與齒輪結算'
        };
        ensureInteractiveProgressBanner(r, 13, `第 1 局 R${r}：${roundTitles[r] || ''}`, { showFinishBtn: false });
        hideSpotRing();

        const roundScript = getInteractiveRoundScript(gameState);
        const isWaitingBid = gameState.currentRoundAIChoices !== null;
        const isHumanHourTurn = Boolean(gameState.waitingHourChoice && gameState.waitingHourChoicePlayerId === humanId);

        // 1. 開局 R1 尚未翻牌
        if (r === 1 && !isWaitingBid && !isHumanHourTurn && nextBtn && !nextBtn.disabled && isElementVisible(nextBtn)) {
            if (!force) {
                suppressAutoTooltip('opening');
                return;
            }
            const msg = `<strong>歡迎來到《蝕入記憶》互動實戰教學！</strong><br>本關卡共 1 局 12 回合 ＋ 第 2 局開局示範，帶您親手操作所有核心規則。<br>請點擊「<strong>下一回合</strong>」翻開第 1 回合的小時卡！`;
            showInteractiveManualHint(nextBtn, msg, 'center-right', 'opening', { showBounceArrow: true });
            return;
        }

        // 2. 出牌階段
        if (isWaitingBid) {
            const forcedBid = roundScript?.humanForcedBid;
            if (r === 6 && (humanPlayer?.hourHandMoveCount || 0) < 1) {
                const stripBtn = document.querySelector('#prebid-ability-strip:not(.is-empty) .prebid-ability-btn');
                if (!stripBtn) openEvoDrawerIfCollapsed();
                if (!force) {
                    suppressAutoTooltip('bid_r6_ability');
                    return;
                }
                const moveBtn = stripBtn || document.querySelector('#evolution-progress-area .evo-btn') || document.getElementById('evolution-progress-area');
                const msg = `<strong>R6：操作「時針」異能移走大牌！</strong><br>進化為時針後，能力面板會預知下一張牌庫頂為高危 <strong>12（死亡）</strong>！<br>▸ 請先點擊能力面板的 <strong>「1 MP 將頂牌移至底部」</strong> 把毒牌移走！`;
                showInteractiveManualHint(moveBtn, msg, 'top', 'bid_r6_ability');
                return;
            }
            if (!force) {
                suppressAutoTooltip('bid');
                return;
            }
            if (r === 1) {
                const msg = `<strong>R1：認識鐘面與手牌</strong><br>• <strong>中央鐘面 (1～12)：</strong>每回合翻出 2 張小時卡，結算時最接近 <strong>12</strong> 的刻度會受罰扣 GP。<br>• <strong>下方手牌 (1～60)：</strong>數字越大越容易搶到前 2 名優先選卡權；牌面齒輪則決定起始 GP 與本局 MP 上限。<br>▸ 請拖曳或點擊亮起的手牌 <strong>[${forcedBid}]</strong> 確認出牌！`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 2) {
                const msg = `<strong>R2：故意輸牌與避險保命</strong><br>場上翻出了 <strong>11</strong> 與 <strong>12</strong> 兩張高危毒牌！<br>▸ 請打出最小牌 <strong>[${forcedBid}]</strong> 落入第 3 名之後，不進入鐘面，可避開落到新的高危刻度；但上一回合的位置還在，仍可能受罰！`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 3) {
                const msg = `<strong>R3：競標出牌與進入鐘面</strong><br>場上出現了安全的 <strong>2 號（幼年 ★ 珍貴）</strong>！<br>▸ 請打出大牌 <strong>[${forcedBid}]</strong> 奪取第 1 名，搶先進入鐘面挑選這張珍貴記憶！`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 4) {
                const msg = `<strong>R4：跨時代蒐集 ＋ 認識「小時時代」</strong><br>小時卡分為 <strong>幼年、少年、青年、中年、死亡</strong> 五個時代。幼體時魔只要集滿「<strong>3 個不同時代 ＋ 1 張珍貴卡</strong>」即可進化！<br>▸ 請打出 <strong>[${forcedBid}]</strong> 搶下 <strong>6 號（少年時代）</strong>！`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 5) {
                const msg = `<strong>R5：湊齊配方・進化「時針」！</strong><br>您已持有「幼年★」與「少年」，只差最後 1 個時代！<br>▸ 請打出 <strong>[${forcedBid}]</strong> 搶下 <strong>5 號（中年）</strong>，回合末將覺醒進化為 <strong>【時針】</strong>！`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 6) {
                const msg = `<strong>R6：成功移走毒牌！</strong><br>牌庫頂的死亡卡已被移至底部。<br>▸ 現在請打出 <strong>[${forcedBid}]</strong> 搶下安全的 <strong>3（少年★）</strong>！`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 7) {
                const msg = `<strong>R7：時之惡改變罰則！</strong><br>注意！<strong>時之惡</strong>發動了 <strong>【牽引吞噬 (2 MP)】</strong>，本回合改為處決「<strong>距離時之惡最近者</strong>」！<br>▸ 請打出 <strong>[${forcedBid}]</strong> 留在鐘面外避開他的狩獵範圍！`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 8) {
                const msg = `<strong>R8：受詛者鎖定珍貴小時卡</strong><br>觀察<strong>受詛者</strong>的行動：當他踩中帶有【★】的珍貴小時卡時，會將該卡永久鎖定在鐘面上！<br>▸ 請打出 <strong>[${forcedBid}]</strong> 觀戰。`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 9) {
                const msg = `<strong>R9：其餘時魔進化為分針與秒針</strong><br>場上另外兩位幼體時魔也即將湊齊記憶碎片！<br>▸ 請打出 <strong>[${forcedBid}]</strong> 完成本回合，見證 <strong>分針</strong> 與 <strong>秒針</strong> 誕生！`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 10) {
                const msg = `<strong>R10：秒針「雙牌伏擊」示範</strong><br><strong>秒針</strong>剛才消耗 3 MP 暗蓋了 2 張牌，等全場翻牌後才二選一決定出牌！<br>▸ 請打出 <strong>[${forcedBid}]</strong> 觀看揭牌對決。`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 11) {
                const msg = `<strong>R11：分針「跳躍移動」移位</strong><br>本回合請打出 <strong>[${forcedBid}]</strong>，觀察 <strong>分針</strong> 落子高危格後如何消耗 2 MP 跳格逃生！`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
            if (r === 12) {
                const msg = `<strong>R12：打出最後分鐘卡與齒輪結算</strong><br>這是第 1 局最後一張手牌！<br>▸ 請打出 <strong>[${forcedBid}]</strong> 完成第 12 回合，進入局末齒輪結算！`;
                showInteractiveManualHint('#human-hand', msg, 'top', 'bid');
                return;
            }
        }

        // 3. 挑選小時卡階段
        if (isHumanHourTurn) {
            const forcedHour = roundScript?.humanForcedHour;
            if (typeof forcedHour === 'number') {
                showSpotRing(forcedHour);
            }
            if (!force) {
                suppressAutoTooltip('pick');
                return;
            }
            const msg = `<strong>點擊鐘面上的 ${forcedHour || ''} 號發光小時格！</strong><br>您的角色棋子將移動至該刻度，並取得該張小時卡。`;
            showInteractiveManualHint('#clock-face', msg, 'center-right', 'pick');
            return;
        }

        // 4. 回合結算完畢（等待按下「下一回合」）
        if (nextBtn && !nextBtn.disabled && isElementVisible(nextBtn)) {
            if (!force) {
                suppressAutoTooltip('resolve');
                return;
            }
            const roundDoneHints = {
                2: '<strong>R2 避險成功！</strong>搶進 12 點的對手已扣除 1 GP，您留在鐘面外毫髮無傷！點擊「<strong>下一回合</strong>」繼續。',
                5: '<strong>✦ 恭喜進化為【時針】！</strong>您已湊齊「久遠一生」3 個不同時代！點擊「<strong>下一回合</strong>」體驗時針異能。',
                8: '<strong>◈ 受詛者已鎖定珍貴卡！</strong>注意刻度 1 與 6 外圈亮起的記憶寶石，點擊「<strong>下一回合</strong>」繼續。',
                9: '<strong>✦ 三針齊聚！</strong>其他兩位時魔已進化為<strong>分針</strong>與<strong>秒針</strong>！點擊「<strong>下一回合</strong>」觀摩他們的專屬異能。',
                11: '<strong>▸ 分針成功躍遷避險！</strong>分針消耗 2 MP 跳離了高危刻度 11！點擊「<strong>下一回合</strong>」進入最後第 12 回合。'
            };
            const msg = roundDoneHints[r] || `<strong>第 ${r} 回合結算完畢！</strong>請點擊「<strong>下一回合</strong>」繼續。`;
            showInteractiveManualHint(nextBtn, msg, 'left', 'resolve', { showBounceArrow: true });
            return;
        }

        clearTutorialPointers();
    }

    // 根據當前遊戲階段 (GameState & Flags) 自動評判教學引導 (支援 force 重播模式)
    function updateTutorialPointers(gameState, force = false) {
        if (gameState && gameState.isInteractiveTutorial) {
            if (gameState.gameEnded) {
                hideSpotRing();
                clearTutorialPointers();
                return;
            }
            const introOverlay = document.getElementById('modern-intro-overlay');
            const introStillVisible = introOverlay && (
                typeof window.getComputedStyle === 'function'
                    ? window.getComputedStyle(introOverlay).display !== 'none'
                    : (introOverlay.style ? introOverlay.style.display !== 'none' : false)
            );
            if ((window.ModernIntro && window.ModernIntro.state !== 'DONE') || introStillVisible || gameState.isPlayingMinuteClash) {
                hideSpotRing();
                clearTutorialPointers();
                return;
            }
            runInteractiveTutorialGuide(gameState, force);
            return;
        }

        hideInteractiveProgressBanner();
        hideSpotRing();

        if (!gameState || (!force && window.GAME_CONFIG && window.GAME_CONFIG.tutorialMode === false)) {
            clearTutorialPointers();
            return;
        }

        // 若對局已結束，清除所有教學引導
        if (gameState.gameEnded) {
            clearTutorialPointers();
            return;
        }

        // 若現代版進場動畫 (modern-intro-overlay) 尚未完全結束，暫不顯示教學提示
        const introOverlay = document.getElementById('modern-intro-overlay');
        const introStillVisible = introOverlay && (
            typeof window.getComputedStyle === 'function'
                ? window.getComputedStyle(introOverlay).display !== 'none'
                : (introOverlay.style ? introOverlay.style.display !== 'none' : false)
        );
        if ((window.ModernIntro && window.ModernIntro.state !== 'DONE') || introStillVisible) {
            clearTutorialPointers();
            return;
        }

        // 若正在播放分鐘卡比大小與次序排列動畫，暫時隱藏教學提示以免遮擋動畫
        if (gameState.isPlayingMinuteClash) {
            clearTutorialPointers();
            return;
        }

        // 若正等待玩家點擊確認【戰術提醒：無須挑選小時卡】，禁止被後續自動更新覆寫或關閉
        if (awaitingNoHourClickAck && !force) {
            return;
        }

        const humanPlayer = getHumanPlayer(gameState);
        const humanId = humanPlayer
            ? humanPlayer.id
            : ((typeof window.getEffectiveHumanPlayerId === 'function') ? window.getEffectiveHumanPlayerId() : 'SM_1');
        const roleKey = getHumanRoleKey(humanPlayer);

        // 若進入全新對局（第 1 局、第 1 回合、尚未翻開小時卡），自動重置步驟紀錄與歷史閱覽佇列
        if (gameState.gameRound === 1 && gameState.roundMarker === 1 && gameState.currentRoundAIChoices === null && (!gameState.currentDrawnHourCards || gameState.currentDrawnHourCards.length === 0)) {
            if (!hasShownWelcomeInCurrentGame && !shownSteps.has('step0_welcome')) {
                shownSteps.clear();
                tutorialHistory.length = 0;
                currentHistoryIndex = -1;
                updateTutorialNav();
            }
        }

        // 【階段 0】：開局初始歡迎提示（第 1 局、第 1 回合、尚未展開出牌）
        const nextBtn = document.getElementById('next-step-btn');

        // 【純競標模式】：僅於開局時以單次教學氣泡說明簡易版規則，不進行逐步驟引導
        const isPureGame = Boolean(gameState && typeof gameState.gameMode === 'string' && gameState.gameMode.startsWith('PURE'));
        if (isPureGame) {
            if (!hasShownWelcomeInCurrentGame || force) {
                hasShownWelcomeInCurrentGame = true;
                shownSteps.add('step0_welcome');
                shownSteps.add('pure_mode_intro');
                const roundsCount = Array.isArray(gameState.players) ? gameState.players.length : 4;
                const pureMsg = window.i18n
                    ? window.i18n.t('tutorial.pure_mode_intro', { rounds: roundsCount })
                    : `<strong>【純競標模式 · 簡易規則說明】</strong><br>• <strong>無角色與能力：</strong>全場玩家規則完全對等，無特殊異能、無 MP 消耗、無進化與珍貴卡。<br>• <strong>開局與競標：</strong>每回合翻開 2 張小時卡，打出最大與次大分鐘卡的前 2 名依序挑選小時卡並移動至該刻度；未取得小時卡者維持原狀（位置維持上一回合，仍可能受罰）。<br>• <strong>懲罰與吞噬：</strong>每回合結束時，鐘面位置數字最大（最接近 12）者扣除 1 GP；GP 扣至負數即「被吞噬」出局。<br>• <strong>勝負結算：</strong>共進行 ${roundsCount} 局手牌輪替，保留下來的 GP 即為分數，累計總分最高者獲勝！<br><br>點擊「<strong>下一回合</strong>」即可開始第 1 回合。`;
                const targetEl = (nextBtn && isElementVisible(nextBtn)) ? nextBtn : '#clock-face';
                const showArrow = (targetEl === nextBtn && gameState.gameRound === 1 && gameState.roundMarker === 1 && gameState.currentRoundAIChoices === null);
                showTutorialPointer(targetEl, pureMsg, targetEl === nextBtn ? 'center-right' : 'top', { showBounceArrow: showArrow });
                return;
            }
            const stillInOpening = (gameState.gameRound === 1 && gameState.roundMarker === 1 && gameState.currentRoundAIChoices === null);
            if (stillInOpening) return;
            clearTutorialPointers();
            return;
        }

        const isInitialOpening = (gameState.gameRound === 1 && gameState.roundMarker === 1 && gameState.currentRoundAIChoices === null && !shownSteps.has('step1_drag_minute'));
        if (isInitialOpening) {
            if (nextBtn && isElementVisible(nextBtn)) {
                nextBtn.disabled = false;
                if (!hasShownWelcomeInCurrentGame) {
                    hasShownWelcomeInCurrentGame = true;
                    shownSteps.add('step0_welcome');
                    shownSteps.add('step0_role_scoring');
                    shownSteps.add('has_shown_welcome');
                    const welcomeMsg = window.i18n
                        ? window.i18n.t('tutorial.step0_welcome')
                        : '<strong>歡迎來到《Eaten into Memory》</strong><br>請點擊「<strong>下一回合</strong>」翻開鐘面上的小時卡，展開第一回合競標。';
                    if (roleKey === 'young') {
                        showYoungDemonScoringGuides(welcomeMsg, true, nextBtn);
                    } else {
                        const roleScoringMsg = window.i18n
                            ? window.i18n.t(`tutorial.role_scoring_${roleKey}`)
                            : getDefaultRoleScoringText(roleKey);
                        showTutorialPointer(nextBtn, `${welcomeMsg}<br><br>${roleScoringMsg}`, 'center-right', { showBounceArrow: true });
                    }
                    setActiveTutorialContext('step0_welcome', 'opening', gameState);
                    return;
                }
                if (force) {
                    const startActionMsg = window.i18n
                        ? window.i18n.t('tutorial.step0_start_action')
                        : '請點擊「<strong>下一回合</strong>」翻開鐘面上的小時卡，展開第一回合競標。';
                    if (roleKey === 'young') {
                        showYoungDemonScoringGuides(startActionMsg, true, nextBtn);
                    } else {
                        const roleScoringMsg = window.i18n
                            ? window.i18n.t(`tutorial.role_scoring_${roleKey}`)
                            : getDefaultRoleScoringText(roleKey);
                        showTutorialPointer(nextBtn, `${startActionMsg}<br><br>${roleScoringMsg}`, 'center-right', { showBounceArrow: true });
                    }
                    setActiveTutorialContext('step0_start_action', 'opening', gameState);
                    return;
                }
                // 已顯示過歡迎詞且非手動重播：維持目前狀態，不重複彈出也不清除
                return;
            }
        }

        // 【階段 1】：等待人類出牌 (分鐘卡)
        if (gameState.currentRoundAIChoices !== null) {
            const turnPrefix = gameState.roundMarker > 1
                ? (window.i18n ? window.i18n.t('tutorial.turn_prefix') : '<div style="font-size:0.8rem; color:#aaa; margin-bottom:4px;">◈ 可於「設定」隨時關閉教學模式</div>')
                : '';

            // 【1-A】：5P 模式幼體時魔真正於對局中進化為新形態後的專屬得分導引
            const isEvolvedDemon = Boolean(
                humanPlayer &&
                humanPlayer.hasEvolvedThisGame === true &&
                humanPlayer.type === '時魔' &&
                ['hour', 'minute', 'second'].includes(roleKey)
            );
            const evoStepKey = `step_evolved_${roleKey}`;
            if (isEvolvedDemon && !shownSteps.has(evoStepKey)) {
                shownSteps.add(evoStepKey);
                const roleName = humanPlayer.roleCard || (roleKey === 'hour' ? '時針' : (roleKey === 'minute' ? '分針' : '秒針'));
                const evoNotice = window.i18n
                    ? window.i18n.t('tutorial.role_evolved_notice', { roleName })
                    : `<strong>✦【恭喜進化為 ${roleName}！】</strong><br>您已成功變身！終局將享有 <strong>+3 分</strong> 陣營額外加分，請善用全新的專屬異能保護齒輪！`;
                const evoScoring = window.i18n
                    ? window.i18n.t(`tutorial.role_scoring_${roleKey}`)
                    : getDefaultRoleScoringText(roleKey);
                const roleTarget = document.getElementById('human-role-display')
                    || document.querySelector('#human-player-area .human-top-bar')
                    || '#human-hand';
                showTutorialPointer(roleTarget, turnPrefix + evoNotice + '<br><br>' + evoScoring, 'top');
                setActiveTutorialContext(evoStepKey, 'bid', gameState);
                return;
            }

            // 【1-B】：若玩家啟動了「秒針」蓋 2 張特殊能力，則提供「點選 2 張卡牌 + 點擊確認出牌」的教學提示
            if (typeof uiState !== 'undefined' && uiState.isSecondHandSelectingTwo) {
                const selectedCount = Array.isArray(uiState.selectedCardValues) ? uiState.selectedCardValues.length : 0;
                if (selectedCount < 2) {
                    const msg = window.i18n
                        ? window.i18n.t('tutorial.step1_sec_ability_select', { count: selectedCount })
                        : `<strong>秒針能力（${selectedCount}/2）：請點選 2 張分鐘卡</strong><br>選滿 2 張後再點擊右側「確認出牌」。`;
                    showTutorialPointer('#human-hand', turnPrefix + msg, 'top');
                } else {
                    const msg = window.i18n
                        ? window.i18n.t('tutorial.step1_sec_ability_confirm')
                        : '<strong>秒針能力：點擊「確認出牌」</strong><br>將挑選的 2 張分鐘卡蓋牌送出！';
                    showTutorialPointer('#confirm-move-btn', turnPrefix + msg, 'top');
                }
                setActiveTutorialContext('step1_sec_ability', 'bid', gameState);
                return;
            }

            // 【1-C】：一般出牌階段（已選中卡牌時引導點擊確認出牌）
            const selectedCard = (typeof uiState !== 'undefined' && uiState.selectedCardValue !== null && uiState.selectedCardValue !== undefined)
                ? uiState.selectedCardValue
                : null;

            if (selectedCard !== null) {
                const hintMsg = window.i18n
                    ? window.i18n.t('tutorial.step1_select_minute_hint', { value: selectedCard })
                    : `<strong>步驟 1：點擊「確認出牌」</strong><br>已選取 <strong>[${selectedCard}]</strong> 號分鐘卡，點擊「確認出牌」蓋牌送出，或直接將卡牌向上拖曳至鐘面！`;
                const confirmBtn = document.getElementById('confirm-move-btn');
                if (confirmBtn && isElementVisible(confirmBtn)) {
                    showTutorialPointer(confirmBtn, turnPrefix + hintMsg, 'top');
                    setActiveTutorialContext('step1_select_minute_hint', 'bid', gameState);
                    return;
                }
            }

            // 【1-D】：第 2 回合起且已完成基礎出牌教學時，依角色狀態提供出牌前主動異能 / 幼體自動護盾的單次引導
            const abilitiesEnabled = Boolean(window.GAME_CONFIG && window.GAME_CONFIG.enableAbilities);
            if (gameState.roundMarker > 1 && shownSteps.has('step1_drag_minute') && humanPlayer && !humanPlayer.isEjected) {
                if (
                    roleKey === 'hour' &&
                    abilitiesEnabled &&
                    !gameState.abilityMarker &&
                    !humanPlayer.specialAbilityUsed &&
                    (humanPlayer.hourHandMoveCount || 0) < 2 &&
                    humanPlayer.mana >= (window.GAME_DATA?.ABILITY_COSTS?.TIME_HAND_MOVE || 1) &&
                    Array.isArray(gameState.hourDeck) &&
                    gameState.hourDeck.length > 0 &&
                    !shownSteps.has('step_hour_ability')
                ) {
                    shownSteps.add('step_hour_ability');
                    const stripBtn = document.querySelector('#prebid-ability-strip:not(.is-empty) .prebid-ability-btn');
                    if (!stripBtn) openEvoDrawerIfCollapsed();
                    const msg = window.i18n
                        ? window.i18n.t('tutorial.step_hour_ability')
                        : '<strong>時針能力（出牌前可用）：</strong>可先檢視上方「牌庫頂」小時卡，若為高危牌可點擊按鈕消耗 1 MP 將頂牌移至牌庫底，或直接出分鐘卡略過。';
                    const target = stripBtn
                        || document.querySelector('#evolution-progress-area .evo-btn')
                        || document.getElementById('evolution-progress-area')
                        || '#human-hand';
                    showTutorialPointer(target, turnPrefix + msg, 'top');
                    setActiveTutorialContext('step_hour_ability', 'bid', gameState);
                    return;
                }

                if (
                    roleKey === 'sin' &&
                    abilitiesEnabled &&
                    gameState.phase === 'preMinute' &&
                    !humanPlayer.specialAbilityUsed &&
                    humanPlayer.mana >= (window.GAME_DATA?.ABILITY_COSTS?.SIN_PULL || 2) &&
                    !shownSteps.has('step_sin_ability')
                ) {
                    shownSteps.add('step_sin_ability');
                    const stripBtn = document.querySelector('#prebid-ability-strip:not(.is-empty) .prebid-ability-btn');
                    if (!stripBtn) openEvoDrawerIfCollapsed();
                    const msg = window.i18n
                        ? window.i18n.t('tutorial.step_sin_ability')
                        : '<strong>時之惡能力（出牌前可用）：</strong>三選一發動【牽引吞噬 (2 MP)】、【封鎖時魔 (3 MP)】或【不競標暗棄 (+1 MP)】；亦可直接出分鐘卡略過。';
                    const target = stripBtn
                        || document.querySelector('#evolution-progress-area .evo-btn')
                        || document.getElementById('evolution-progress-area')
                        || '#human-hand';
                    showTutorialPointer(target, turnPrefix + msg, 'top');
                    setActiveTutorialContext('step_sin_ability', 'bid', gameState);
                    return;
                }

                const secAbilityCost = (gameState.gameMode === '3P')
                    ? (window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT_3P || 2)
                    : (window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT || 3);
                if (
                    roleKey === 'second' &&
                    abilitiesEnabled &&
                    !gameState.abilityMarker &&
                    !humanPlayer.specialAbilityUsed &&
                    humanPlayer.mana >= secAbilityCost &&
                    Array.isArray(humanPlayer.hand) &&
                    humanPlayer.hand.length >= 2 &&
                    !shownSteps.has('step_sec_ability_intro')
                ) {
                    shownSteps.add('step_sec_ability_intro');
                    const stripBtn = document.querySelector('#prebid-ability-strip:not(.is-empty) .prebid-ability-btn');
                    if (!stripBtn) openEvoDrawerIfCollapsed();
                    const rawMsg = window.i18n
                        ? window.i18n.t('tutorial.step_sec_ability_intro')
                        : `<strong>秒針能力（出牌前可用）：</strong>MP 足夠時可點擊按鈕消耗 ${secAbilityCost} MP 改蓋 2 張分鐘卡，等全場翻牌後再二選一；亦可直接出 1 張分鐘卡。`;
                    const msg = String(rawMsg).replace(/\b3\s*MP\b/g, `${secAbilityCost} MP`);
                    const target = stripBtn
                        || document.querySelector('#evolution-progress-area .evo-btn')
                        || document.getElementById('evolution-progress-area')
                        || '#human-hand';
                    showTutorialPointer(target, turnPrefix + msg, 'top');
                    setActiveTutorialContext('step_sec_ability_intro', 'bid', gameState);
                    return;
                }

                if (
                    roleKey === 'young' &&
                    !humanPlayer.shieldUsed &&
                    humanPlayer.mana >= 3 &&
                    !shownSteps.has('step_young_shield')
                ) {
                    shownSteps.add('step_young_shield');
                    const msg = window.i18n
                        ? window.i18n.t('tutorial.step_young_shield')
                        : '<strong>⛨ 幼體自動防禦就緒：</strong>目前 MP ≥ 3，本局若即將受罰會自動消耗全部 MP 抵免一次傷害（每局限觸發 1 次）。';
                    const target = document.getElementById('human-role-display')
                        || document.querySelector('#human-player-area .human-top-bar')
                        || '#human-hand';
                    showTutorialPointer(target, turnPrefix + msg, 'top');
                    setActiveTutorialContext('step_young_shield', 'bid', gameState);
                    return;
                }
            }

            // 【1-E】：一般未選牌處理與階段防穿透結尾
            if (!force && shownSteps.has('step1_drag_minute') && gameState.roundMarker > 1) {
                if (
                    isKeepingActiveStep('bid', gameState) &&
                    activeTutorialContext.stepId !== 'step1_select_minute_hint' &&
                    activeTutorialContext.stepId !== 'step1_sec_ability'
                ) {
                    return;
                }
                clearTutorialPointers();
                return;
            }

            shownSteps.add('step1_drag_minute');
            shownSteps.add('has_shown_welcome');
            const step1Msg = window.i18n
                ? window.i18n.t('tutorial.step1_drag_minute')
                : '<strong>步驟 1：挑選一張分鐘卡出牌</strong><br>• <strong>操作方式：</strong>按住卡牌往鐘面方向拉動並放開，或<strong>點擊卡牌後點擊「確認出牌」</strong>。<br>◈ <strong>戰術思維：</strong>數字大者可搶佔鐘面安全位與回憶卡；數字較小未進前 2 名則無須進入鐘面，可避開落到新的高危刻度，但上一回合的位置仍可能受罰！';
            const handTarget = document.getElementById('human-hand') || '#human-hand';
            showTutorialPointer(handTarget, turnPrefix + step1Msg, 'top');
            setActiveTutorialContext('step1_drag_minute', 'bid', gameState);
            return;
        }

        // 判斷當前是否處於小時卡挑選階段（必須已完成出牌階段且等待挑牌或仍有挑牌序）
        const hasResolvedPickOrder = Array.isArray(gameState.hourPickOrder) && gameState.hourPickOrder.length > 0;
        const isHourSelectionActive = Boolean(
            gameState.currentRoundAIChoices === null && (
                gameState.waitingHourChoice ||
                (hasResolvedPickOrder && gameState.nextHourPickerIndex < gameState.hourPickOrder.length)
            )
        );

        // 判斷人類玩家本回合是否為有權挑選小時卡的玩家
        const isHumanPicker = Boolean(
            hasResolvedPickOrder &&
            gameState.hourPickOrder.some(p => p.playerId === humanId || String(p.playerId) === String(humanId) || (humanPlayer && p.playerId === humanPlayer.id))
        );
        const humanHasPickedHour = Boolean(humanPlayer && humanPlayer.pickedHourThisTurn);

        // 【階段 2】：等待挑選小時卡 (輪到人類選卡)
        const isHumanHourTurn = Boolean(gameState.waitingHourChoice && (
            gameState.waitingHourChoicePlayerId === humanId ||
            String(gameState.waitingHourChoicePlayerId) === String(humanId) ||
            (humanPlayer && gameState.waitingHourChoicePlayerId === humanPlayer.id)
        ));

        if (isHumanHourTurn) {
            if (!force && shownSteps.has('step3_select_hour') && gameState.roundMarker > 1) {
                if (isKeepingActiveStep('pick', gameState)) {
                    return;
                }
                clearTutorialPointers();
                return;
            }

            const isSinDist = gameState.sinTargetingMode === 'sin' && gameState.gameMode !== '3P';
            const penaltyHint = isSinDist
                ? (window.i18n ? window.i18n.t('tutorial.penalty_sin') : '<br><span style="color:#feca57;">▲ 當前為「受罰：距離最近」</span>')
                : (window.i18n ? window.i18n.t('tutorial.penalty_max') : '<br><span style="color:#ff6b6b;">▲ 當前為「受罰：最高小時值」</span>');
            const turnPrefix = gameState.roundMarker > 1
                ? (window.i18n ? window.i18n.t('tutorial.turn_prefix') : '<div style="font-size:0.8rem; color:#aaa; margin-bottom:4px;">◈ 可於「設定」隨時關閉教學模式</div>')
                : '';

            // 針對受詛者或時之惡加入專屬挑選提示
            let roleHourHint = '';
            if (roleKey === 'scz') {
                roleHourHint = window.i18n
                    ? window.i18n.t('tutorial.role_scz_hour_hint')
                    : '<br><span style="color:#00d2d3;">◈ <strong>受詛者專屬提示：</strong>請優先挑選【★ 珍貴卡】！踩上即可永久鎖定，衝刺 12 張任務目標以獲得額外獎勵並免受每缺 1 張扣 2 分懲罰！</span>';
            } else if (roleKey === 'sin') {
                roleHourHint = window.i18n
                    ? window.i18n.t('tutorial.role_sin_hour_hint')
                    : '<br><span style="color:#feca57;">◈ <strong>時之惡專屬提示：</strong>出牌前可發動【牽引吞噬 (2 MP)】於搶卡時處決最近獵物，或發動【不競標暗棄 (+1 MP)】積蓄無上限 MP！</span>';
            }

            shownSteps.add('step3_select_hour');
            const step3Msg = (window.i18n ? window.i18n.t('tutorial.step3_select_hour') : '<strong>步驟 3：點擊鐘面上發光的小時格</strong><br>將您的角色移動至該位置並獲得小時卡！') + penaltyHint + roleHourHint;
            const highlightSpot = document.querySelector('.clock-spot.highlight-target');
            if (highlightSpot && isElementVisible(highlightSpot)) {
                showTutorialPointer(highlightSpot, turnPrefix + step3Msg, 'top');
            } else {
                showTutorialPointer('#clock-face', turnPrefix + step3Msg, 'center-right');
            }
            setActiveTutorialContext('step3_select_hour', 'pick', gameState);
            return;
        }

        // 若當前仍處於小時卡挑選階段（尚未輪到人類，或人類非挑選者）：
        if (isHourSelectionActive) {
            // 若人類玩家是有權挑選者，但目前正等待前面的對手 (AI) 挑選或落子中：安靜清除並等待
            if (isHumanPicker && !humanHasPickedHour) {
                clearTutorialPointers();
                return;
            }

            // 【階段 2-B】：人類玩家確定未進挑選名單（確定本回合無須挑選小時卡），須由玩家點擊任意處確認後才繼續下一條教學
            if (hasResolvedPickOrder && !isHumanPicker && (!shownSteps.has('step3_no_hour_notice') || force)) {
                const turnPrefix = gameState.roundMarker > 1
                    ? (window.i18n ? window.i18n.t('tutorial.turn_prefix') : '<div style="font-size:0.8rem; color:#aaa; margin-bottom:4px;">◈ 可於「設定」隨時關閉教學模式</div>')
                    : '';
                shownSteps.add('step3_no_hour_notice');
                const noHourNotice = window.i18n
                    ? window.i18n.t('tutorial.step3_no_hour_notice')
                    : '<strong>【戰術提醒：無須挑選小時卡】</strong><br>⛨ <strong>優勢（避險保命）：</strong>本回合不進入鐘面，不會落到新的高危刻度；但上一回合的位置維持不變，仍可能受罰扣減 GP（生命值）。<br>▲ <strong>劣勢（無收穫）：</strong>無法獲得小時卡，將延緩達成角色進化（變身）的進度。';
                const clickHint = window.i18n
                    ? window.i18n.t('tutorial.click_anywhere_continue')
                    : '<br><span style="color:#ffd27f; font-size:0.85em;">▸ 點擊畫面任意處繼續下一條教學</span>';
                showTutorialPointer('#clock-face', turnPrefix + noHourNotice + clickHint, 'center-right');
                setActiveTutorialContext('step3_no_hour_notice', 'pick_no_hour', gameState);
                armNoHourClickAck();
                return;
            }

            clearTutorialPointers();
            return;
        }

        // 【階段 3】：分針能力選擇中
        if (gameState.waitingMinuteHandChoice) {
            if (!shownSteps.has('step_minute_ability') || force) {
                const turnPrefix = gameState.roundMarker > 1
                    ? (window.i18n ? window.i18n.t('tutorial.turn_prefix') : '<div style="font-size:0.8rem; color:#aaa; margin-bottom:4px;">◈ 可於「設定」隨時關閉教學模式</div>')
                    : '';
                shownSteps.add('step_minute_ability');
                const minMsg = window.i18n
                    ? window.i18n.t('tutorial.step_minute_ability')
                    : '<strong>分針能力：</strong>可選擇順/逆時針移動一格，或點擊「略過」按鈕。';

                openEvoDrawerIfCollapsed();

                const target = document.querySelector('#evolution-progress-area .evo-btn')
                    || document.getElementById('evolution-progress-area')
                    || document.getElementById('next-step-btn');
                showTutorialPointer(target, turnPrefix + minMsg, 'top');
                setActiveTutorialContext('step_minute_ability', 'minute_ability', gameState);
                return;
            }
            if (isKeepingActiveStep('minute_ability', gameState)) {
                return;
            }
        }

        // 【階段 4】：秒針二選一
        if (gameState.waitingSecondHandFinalChoice && gameState.waitingSecondHandFinalChoicePlayerId === humanId) {
            if (!shownSteps.has('step_second_ability') || force) {
                const turnPrefix = gameState.roundMarker > 1
                    ? (window.i18n ? window.i18n.t('tutorial.turn_prefix') : '<div style="font-size:0.8rem; color:#aaa; margin-bottom:4px;">◈ 可於「設定」隨時關閉教學模式</div>')
                    : '';
                shownSteps.add('step_second_ability');
                const secMsg = window.i18n
                    ? window.i18n.t('tutorial.step_second_ability')
                    : '<strong>秒針能力：</strong>請在兩張蓋放的分鐘卡中選擇最終打出的一張！';
                showTutorialPointer('#seconds-choice-overlay .modal', turnPrefix + secMsg, 'top');
                setActiveTutorialContext('step_second_ability', 'second_ability', gameState);
                return;
            }
            if (isKeepingActiveStep('second_ability', gameState)) {
                return;
            }
        }

        // 【階段 5】：回合結束，準備進入下一回合
        // 嚴格確保小時卡階段已完全結束，且「下一回合」按鈕可用且可見
        if (!isHourSelectionActive && nextBtn && !nextBtn.disabled && isElementVisible(nextBtn)) {
            const isInitialStart = (gameState.gameRound === 1 && gameState.roundMarker === 1 && !shownSteps.has('step1_drag_minute'));
            if (isInitialStart) {
                if (!hasShownWelcomeInCurrentGame) {
                    hasShownWelcomeInCurrentGame = true;
                    shownSteps.add('step0_welcome');
                    shownSteps.add('has_shown_welcome');
                    const welcomeMsg = window.i18n
                        ? window.i18n.t('tutorial.step0_welcome')
                        : '<strong>歡迎來到《Eaten into Memory》</strong><br>請點擊「<strong>下一回合</strong>」翻開鐘面上的小時卡，展開第一回合競標。';
                    showTutorialPointer(nextBtn, welcomeMsg, 'center-right', { showBounceArrow: true });
                    setActiveTutorialContext('step0_welcome', 'opening', gameState);
                } else if (force) {
                    const startActionMsg = window.i18n
                        ? window.i18n.t('tutorial.step0_start_action')
                        : '請點擊「<strong>下一回合</strong>」翻開鐘面上的小時卡，展開第一回合競標。';
                    showTutorialPointer(nextBtn, startActionMsg, 'center-right', { showBounceArrow: true });
                    setActiveTutorialContext('step0_start_action', 'opening', gameState);
                }
                return;
            }

            // 若剛於本回合顯示首次處決受罰指引，保留畫面不讓後續 updateUI 瞬間覆寫
            if (!force && activeTutorialContext && activeTutorialContext.stepId === 'step_penalty_spotlight' && isKeepingActiveStep('resolve', gameState)) {
                return;
            }

            if (!shownSteps.has('step4_next_round') || force) {
                const turnPrefix = gameState.roundMarker > 1
                    ? (window.i18n ? window.i18n.t('tutorial.turn_prefix') : '<div style="font-size:0.8rem; color:#aaa; margin-bottom:4px;">◈ 可於「設定」隨時關閉教學模式</div>')
                    : '';

                // 依角色加入專屬進度與得分反饋
                let roleProgressHint = '';
                if (roleKey === 'scz') {
                    const lockedCount = gameState.clockFace ? gameState.clockFace.reduce((sum, s) => sum + (s.cards ? s.cards.filter(c => c.isLocked).length : 0), 0) : 0;
                    roleProgressHint = '<br><span style="color:#00d2d3;">' + (window.i18n
                        ? window.i18n.t('tutorial.role_progress_scz', { count: lockedCount, round: gameState.gameRound })
                        : `當前鐘面鎖定珍貴卡：${lockedCount}/12 張（第 ${gameState.gameRound} 局）`) + '</span>';
                } else if (roleKey === 'sin') {
                    const timeDemons = gameState.players ? gameState.players.filter(p => p.type === '時魔') : [];
                    const unejectedDemons = timeDemons.filter(p => !p.hasEverBeenEjected);
                    const ejectedCount = timeDemons.length - unejectedDemons.length;
                    const isAllEjected = timeDemons.length > 0 && unejectedDemons.length === 0;

                    let sinProgressText = '';
                    if (isAllEjected) {
                        sinProgressText = window.i18n
                            ? window.i18n.t('tutorial.role_progress_sin_complete')
                            : '特殊大勝進度：全場時魔已全數吞噬！✦ (達成特殊大勝)';
                    } else {
                        const targetNames = unejectedDemons.map(p => p.roleCard || p.name).join('、');
                        sinProgressText = window.i18n
                            ? window.i18n.t('tutorial.role_progress_sin', { count: ejectedCount, targets: targetNames })
                            : `特殊大勝進度：未吞噬【${targetNames}】（已吞噬 ${ejectedCount}/3 位）`;
                    }
                    roleProgressHint = '<br><span style="color:#ff6b6b;">' + sinProgressText + '</span>';
                } else if (roleKey === 'young') {
                    const bagCount = (humanPlayer && Array.isArray(humanPlayer.hourCards)) ? humanPlayer.hourCards.length : 0;
                    roleProgressHint = '<br><span style="color:#a8f0c6;">' + (window.i18n
                        ? window.i18n.t('tutorial.role_progress_young', { count: bagCount })
                        : `背包已收集小時卡：${bagCount} 張，繼續收集以達成進化！`) + '</span>';
                }

                shownSteps.add('step4_next_round');
                const roundDoneMsg = window.i18n
                    ? window.i18n.t('tutorial.step4_round_done')
                    : '<strong>回合結算完畢！</strong>點擊「下一回合」展開新回合競標。';
                const deductionDiffNote = (gameState.gameMode !== '3P')
                    ? (window.i18n
                        ? window.i18n.t('tutorial.step4_deduction_diff_note')
                        : '<br><span style="color:#ffd27f; font-size:0.88em;">※ <strong>扣分機制提醒：</strong>時魔受罰會直接扣除 GP（幼體僅 MP ≥ 3 可消耗全部 MP 抵免 1 次）；<strong>受詛者</strong>（護盾無上限，等於當前 GP）會<strong>先扣 2 點護盾抵消</strong>；<strong>時之惡</strong>無護盾，受罰改為扣除 2 MP（最低扣至 0，不扣 GP）。</span>')
                    : '';
                showTutorialPointer('#next-step-btn', turnPrefix + roundDoneMsg + deductionDiffNote + roleProgressHint, 'left');
                setActiveTutorialContext('step4_next_round', 'resolve', gameState);
                return;
            }

            if (isKeepingActiveStep('resolve', gameState)) {
                return;
            }

            clearTutorialPointers();
            return;
        }

        clearTutorialPointers();
    }

    // 關閉/停用教學引導模式（主動於設定或點擊「不再提示」時調用）
    function disableTutorialMode(isAutoCompleted = false) {
        if (window.GAME_CONFIG) {
            window.GAME_CONFIG.tutorialMode = false;
        }
        if (typeof GAME_CONFIG !== 'undefined') {
            GAME_CONFIG.tutorialMode = false;
        }
        const toggleEl = document.getElementById('tutorial-toggle');
        if (toggleEl) toggleEl.checked = false;
        const introToggleEl = document.getElementById('intro-tutorial-chk');
        if (introToggleEl) introToggleEl.checked = false;
        clearTutorialPointers();
        if (window.appLogger) {
            window.appLogger.log(
                isAutoCompleted
                    ? '◈ 所有教學指南已展示完畢，新手教學模式已自動完成。'
                    : '◈ 新手教學模式已關閉（可隨時於「設定」中重新開啟）。'
            );
        }
    }

    function resetTutorialProgress() {
        activeTutorialContext = null;
        disarmNoHourClickAck();
        hasShownWelcomeInCurrentGame = false;
        shownSteps.clear();
        tutorialHistory.length = 0;
        currentHistoryIndex = -1;
        updateTutorialNav();
    }

    // 重播當前步驟教學提示（使用者手動點擊「提示」按鈕時調用）
    function replayCurrentTutorial(gameState) {
        const gs = gameState || window.globalGameState;
        if (!gs) return;

        // 實戰教學中手動點「提示」僅單次開啟當前步驟說明，不重開一般教學指南自動彈窗
        if (!gs.isInteractiveTutorial) {
            if (window.GAME_CONFIG) {
                window.GAME_CONFIG.tutorialMode = true;
            }
            if (typeof GAME_CONFIG !== 'undefined') {
                GAME_CONFIG.tutorialMode = true;
            }
            const toggleEl = document.getElementById('tutorial-toggle');
            if (toggleEl) toggleEl.checked = true;
            const introToggleEl = document.getElementById('intro-tutorial-chk');
            if (introToggleEl) introToggleEl.checked = true;
        }

        if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
            window.gameAudio.playClick();
        }

        const replayBtn = document.getElementById('btn-replay-tutorial');
        if (replayBtn) {
            replayBtn.classList.remove('tutorial-btn-pulse');
            void replayBtn.offsetWidth;
            replayBtn.classList.add('tutorial-btn-pulse');
        }

        updateTutorialPointers(gs, true);

        if (gs.isInteractiveTutorial) return;

        const tooltip = document.getElementById('tutorial-pointer-tooltip');
        if (!tooltip || tooltip.classList.contains('hidden')) {
            const humanPlayer = getHumanPlayer(gs);
            const currentRoleKey = getHumanRoleKey(humanPlayer);
            const roleScoringMsg = window.i18n
                ? window.i18n.t(`tutorial.role_scoring_${currentRoleKey}`)
                : getDefaultRoleScoringText(currentRoleKey);
            const roleTarget = document.getElementById('human-role-display')
                || document.querySelector('#human-player-area .human-top-bar')
                || '#human-hand';
            showTutorialPointer(roleTarget, roleScoringMsg, 'top');
        }
    }

    // 僅重新計算當前顯示中 Tooltip 的螢幕座標，不重寫內文（保留捲軸位置）亦不重觸發步驟判定
    function repositionCurrentTooltip() {
        const tooltip = document.getElementById('tutorial-pointer-tooltip');
        if (!tooltip || tooltip.classList.contains('hidden')) return;
        const entry = tutorialHistory[currentHistoryIndex];
        if (!entry) return;

        let targetEl = null;
        if (typeof entry.targetSelector === 'string') {
            targetEl = document.querySelector(entry.targetSelector);
        } else if (
            (typeof HTMLElement !== 'undefined' && entry.targetSelector instanceof HTMLElement) ||
            (entry.targetSelector && typeof entry.targetSelector === 'object' && (entry.targetSelector.nodeType === 1 || entry.targetSelector._rect))
        ) {
            targetEl = entry.targetSelector;
        }
        if (!targetEl || !isElementVisible(targetEl)) {
            targetEl = document.body;
        }

        applyResponsiveTooltipSize(tooltip);
        void tooltip.offsetWidth;
        const pos = computeOptimalPosition(targetEl, tooltip, entry.preferredPlacement);
        tooltip.setAttribute('data-arrow', pos.arrow);
        tooltip.style.left = `${pos.left}px`;
        tooltip.style.top = `${pos.top}px`;
        if (typeof tooltip.style.setProperty === 'function') {
            tooltip.style.setProperty('--arrow-x', `${pos.arrowX}px`);
            tooltip.style.setProperty('--arrow-y', `${pos.arrowY}px`);
        } else {
            tooltip.style['--arrow-x'] = `${pos.arrowX}px`;
            tooltip.style['--arrow-y'] = `${pos.arrowY}px`;
        }

        const bounceArrow = document.getElementById('tutorial-bounce-arrow');
        if (bounceArrow && !bounceArrow.classList.contains('hidden')) {
            const isClockContainer = targetEl.id === 'clock-face' || targetEl.id === 'modern-board' || targetEl.id === 'table-top' || targetEl === document.body;
            if (!isClockContainer && isElementVisible(targetEl) && typeof targetEl.getBoundingClientRect === 'function') {
                const rect = targetEl.getBoundingClientRect();
                bounceArrow.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
                bounceArrow.style.top = `${Math.round(rect.top - 10)}px`;
            }
        }
    }

    // 隨時展開簡化規則速查卡
    function openQuickCheatSheet() {
        const modal = document.getElementById('quick-cheat-sheet-modal');
        if (!modal) return;
        if (typeof window.openModal === 'function') {
            window.openModal(modal, document.getElementById('quick-cheat-close-btn') || undefined);
        } else {
            modal.style.display = 'flex';
            modal.classList.remove('hidden');
        }
    }

    // 關閉簡化規則速查卡
    function closeQuickCheatSheet() {
        const modal = document.getElementById('quick-cheat-sheet-modal');
        if (!modal) return;
        if (typeof window.closeModal === 'function') {
            window.closeModal(modal);
        } else {
            modal.style.display = 'none';
            modal.classList.add('hidden');
        }
    }

    // 檢查教學模式是否啟用
    function isTutorialModeEnabled() {
        return window.GAME_CONFIG ? window.GAME_CONFIG.tutorialMode !== false : true;
    }

    // 首次觸發處決懲罰時以 Spotlight 聚光燈聚焦並給予 1 至 2 句行動指引
    function showPenaltySpotlight(targets, penaltyType, gameState) {
        const activeGs = gameState || (typeof window !== 'undefined' ? window.globalGameState : null);
        if (activeGs && activeGs.isInteractiveTutorial) return;
        if (!isTutorialModeEnabled() || shownSteps.has('step_penalty_spotlight')) return;
        shownSteps.add('step_penalty_spotlight');
        const penaltyMsg = (window.i18n ? window.i18n.t('tutorial.step_penalty_spotlight') : '<strong>處決受罰提醒：</strong>刻度最高或最接近時之惡者受罰！時魔直接扣 GP，受詛者先扣護盾，時之惡扣 2 MP。');
        let targetEl = null;
        if (Array.isArray(targets) && targets.length > 0) {
            const first = targets[0];
            if (first.isHuman) {
                targetEl = document.querySelector('#human-player-area .resource-chip--gear') || document.getElementById('human-player-area');
            } else if (typeof first.currentClockPosition === 'number') {
                const spotCandidate = document.querySelector(`.clock-spot[data-hour="${first.currentClockPosition}"]`);
                if (spotCandidate && isElementVisible(spotCandidate)) {
                    targetEl = spotCandidate;
                }
            }
        }
        if (!targetEl) {
            targetEl = document.getElementById('clock-face') || '#next-step-btn';
        }
        showTutorialPointer(targetEl, penaltyMsg, 'top');
        setActiveTutorialContext('step_penalty_spotlight', 'resolve', gameState || window.globalGameState);
    }

    // 判斷目前教學狀態是否應暫停回合末自動推進（閱讀開局歡迎、處決提醒、回合結束或點擊確認鎖）
    function isBlockingAutoAdvance() {
        if (awaitingNoHourClickAck) return true;
        if (!isTutorialModeEnabled()) return false;
        const gs = (typeof window !== 'undefined') ? window.globalGameState : null;
        if (gs && gs.isInteractiveTutorial) return false;
        const tooltip = document.getElementById('tutorial-pointer-tooltip');
        if (!tooltip || tooltip.classList.contains('hidden')) return false;
        if (!activeTutorialContext) return false;
        return activeTutorialContext.stage === 'opening' || activeTutorialContext.stage === 'resolve';
    }

    // 掛載全域物件
    window.TutorialModeManager = {
        showTutorialPointer,
        updateTutorialPointers,
        clearTutorialPointers,
        dismissTooltip: clearTutorialPointers,
        disableTutorialMode,
        resetTutorialProgress,
        replayCurrentTutorial,
        hasCompletedAllTutorialSteps,
        navigateTutorialHistory,
        openQuickCheatSheet,
        closeQuickCheatSheet,
        showPenaltySpotlight,
        applyResponsiveTooltipSize,
        getTutorialHistory: () => [...tutorialHistory],
        isAwaitingClickAck: () => awaitingNoHourClickAck,
        isBlockingAutoAdvance,
        isCardAllowed,
        isHourCardAllowed,
        isGuidedCard
    };

    // 視窗大小改變、裝置旋轉或畫布尺寸變更時重算目前 Tooltip 位置
    const handleTutorialViewportSync = () => {
        if (window.globalGameState && window.GAME_CONFIG && window.GAME_CONFIG.tutorialMode) {
            repositionCurrentTooltip();
        }
    };
    window.addEventListener('resize', handleTutorialViewportSync);
    window.addEventListener('orientationchange', handleTutorialViewportSync);
    window.addEventListener('modernboard:layoutchange', handleTutorialViewportSync);
    if (typeof window !== 'undefined' && window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
        window.visualViewport.addEventListener('resize', handleTutorialViewportSync);
    }

    // 頁面載入與事件綁定處理
    document.addEventListener('DOMContentLoaded', () => {
        const tooltip = document.getElementById('tutorial-pointer-tooltip');
        const closeBtn = document.getElementById('tutorial-close-btn');
        const muteBtn = document.getElementById('tutorial-mute-btn');
        const prevBtn = document.getElementById('tutorial-prev-btn');
        const nextBtn = document.getElementById('tutorial-next-btn');

        // 點擊「◀ 上一則教學」：閱覽歷史教學說明
        if (prevBtn) {
            prevBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateTutorialHistory(-1);
            });
        }

        // 點擊「下一則 ▶」：切換至後續或最新教學說明
        if (nextBtn) {
            nextBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                navigateTutorialHistory(1);
            });
        }

        // 點擊「✕」：僅關閉當前提示，保留教學模式供後續步驟使用
        if (closeBtn) {
            closeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                clearTutorialPointers();
            });
        }

        // 點擊「不再提示」：關閉教學模式並同步取消設定勾選
        if (muteBtn) {
            muteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                disableTutorialMode(false);
            });
        }

        const toggleEl = document.getElementById('tutorial-toggle');
        if (toggleEl) {
            toggleEl.addEventListener('change', (e) => {
                if (e.target.checked) {
                    shownSteps.clear();
                }
            });
        }
        const introToggleEl = document.getElementById('intro-tutorial-chk');
        if (introToggleEl) {
            introToggleEl.addEventListener('change', (e) => {
                if (e.target.checked) {
                    shownSteps.clear();
                }
            });
        }

        // 左側選單抽屜展開／收合、拖曳縮放或階段進度條縮放時，即時重新計算教學指南避讓位置
        let leftDrawerRepositionPending = false;
        const scheduleLeftDrawerReposition = () => {
            if (leftDrawerRepositionPending) return;
            leftDrawerRepositionPending = true;
            const run = () => {
                leftDrawerRepositionPending = false;
                repositionCurrentTooltip();
            };
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(run);
            } else {
                setTimeout(run, 16);
            }
        };
        document.querySelectorAll('.hud-drawer-left > details.hud-drawer').forEach(drawerEl => {
            drawerEl.addEventListener('toggle', scheduleLeftDrawerReposition);
        });
        const phaseToggleBtn = document.getElementById('phase-tracker-toggle-btn');
        if (phaseToggleBtn) {
            phaseToggleBtn.addEventListener('click', scheduleLeftDrawerReposition);
        }
        if (typeof ResizeObserver === 'function') {
            const leftStackEl = document.querySelector('.hud-drawer-left');
            if (leftStackEl) {
                const leftResizeObserver = new ResizeObserver(() => {
                    scheduleLeftDrawerReposition();
                });
                leftResizeObserver.observe(leftStackEl);
                if (leftStackEl.children) {
                    Array.from(leftStackEl.children).forEach(child => {
                        leftResizeObserver.observe(child);
                    });
                }
            }
        }

        // 點擊人類角色徽章：隨時展示該角色專屬得分與勝負指南
        const roleDisplayEl = document.getElementById('human-role-display');
        if (roleDisplayEl) {
            roleDisplayEl.style.cursor = 'pointer';
            roleDisplayEl.title = '點擊檢視角色得分與玩法教學';
            roleDisplayEl.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!window.globalGameState) return;
                const humanPlayer = getHumanPlayer(window.globalGameState);
                const currentRoleKey = getHumanRoleKey(humanPlayer);
                if (currentRoleKey === 'young') {
                    showYoungDemonScoringGuides('', false, roleDisplayEl);
                    return;
                }
                const roleScoringMsg = window.i18n
                    ? window.i18n.t(`tutorial.role_scoring_${currentRoleKey}`)
                    : getDefaultRoleScoringText(currentRoleKey);
                showTutorialPointer(roleDisplayEl, roleScoringMsg, 'top');
            });
        }

        // 點擊「提示」常駐按鈕：隨時重播當前步驟教學提示（單一綁定保護）
        const replayBtn = document.getElementById('btn-replay-tutorial');
        if (replayBtn && !replayBtn._tutorialReplayBound) {
            replayBtn._tutorialReplayBound = true;
            replayBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                replayCurrentTutorial(window.globalGameState);
            });
        }

        // 綁定規則速查卡按鈕
        const cheatBtn = document.getElementById('btn-quick-cheat-sheet');
        if (cheatBtn && !cheatBtn._bound) {
            cheatBtn._bound = true;
            cheatBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                openQuickCheatSheet();
            });
        }
        const toolSheetBtn = document.getElementById('tutorial-sheet-btn');
        if (toolSheetBtn && !toolSheetBtn._bound) {
            toolSheetBtn._bound = true;
            toolSheetBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                openQuickCheatSheet();
            });
        }
        const cheatCloseBtn = document.getElementById('quick-cheat-close-btn');
        if (cheatCloseBtn && !cheatCloseBtn._bound) {
            cheatCloseBtn._bound = true;
            cheatCloseBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeQuickCheatSheet();
            });
        }
        const cheatModal = document.getElementById('quick-cheat-sheet-modal');
        if (cheatModal && !cheatModal._bound) {
            cheatModal._bound = true;
            cheatModal.addEventListener('click', (e) => {
                if (e.target === cheatModal) {
                    closeQuickCheatSheet();
                }
            });
        }
    });
})();
