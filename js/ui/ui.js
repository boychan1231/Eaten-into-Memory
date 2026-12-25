// ui.js 
if (typeof window !== 'undefined') {
    window.appLogger = window.appLogger || {
        log: (...args) => console.log(...args)
    };
}

(function extendLogger() {
    const logger = window.appLogger;

    if (!logger.logToConsole) {
        logger.logToConsole = (...args) => console.log(...args);
    }

    if (!logger.setUiSink) {
        logger.setUiSink = (sink) => {
            // 攔截原本的 log 函式，加入 UI 輸出
            const originalLog = logger.log;
            logger.log = (...args) => {
                originalLog(...args); // 照常輸出到 console
                if (sink) sink(args); // 額外輸出到 UI
            };
        };
    }
})();

const logList = document.getElementById('log-list');

// let globalGameState = null;  <-- (已經移至 config.js)


// 日誌佇列系統變數
const logQueue = [];
let isLogProcessing = false;
// ✅ 修改：讀取 config.js
let currentLogSpeed = window.UI_CONFIG?.LOG_SPEED ?? 360;
let currentLogRetentionLimit = window.UI_CONFIG?.LOG_RETENTION_LIMIT ?? 200;
const LOG_ACCEL_THRESHOLD = window.UI_CONFIG?.LOG_ACCEL_THRESHOLD ?? 5;
const LOG_ACCEL_DELAY = window.UI_CONFIG?.LOG_ACCEL_DELAY ?? 30;
let isSkippingLogs = false; // 是否正在進行「瞬間顯示」
// Modal functions moved to ui_modals.js

// ✅ 保險：避免 GAME_CONFIG 未定義導致 UI 事件中斷
try {
    let savedDiff = null;
    try { savedDiff = localStorage.getItem('eaten_ai_difficulty'); } catch (_) {}
    window.GAME_CONFIG = window.GAME_CONFIG || { enableAbilities: false, testMode: false };
    if (!window.GAME_CONFIG.aiDifficulty) {
        window.GAME_CONFIG.aiDifficulty = savedDiff || 'normal';
    }
} catch (_) { }

function enforceLogRetention(list) {
    if (!list) return;
    while (list.children.length > currentLogRetentionLimit) {
        list.removeChild(list.firstChild);
    }
}

function logToUI(message) {
    logQueue.push(message);
    processLogQueue();
}

// 核心函式：處理日誌佇列 (含動態變速與略過功能)
function processLogQueue() {
    if (isLogProcessing || logQueue.length === 0) {
        if (logQueue.length === 0) {
            isSkippingLogs = false;
        }
        return;
    }
    isLogProcessing = true;

    const list = document.getElementById('log-list');
    const logContainer = document.getElementById('game-log-container');

    if (isSkippingLogs || logQueue.length > LOG_ACCEL_THRESHOLD) {
        // [效能] 批次效能改良：當日誌積壓或處於略過模式時，使用 DocumentFragment 一次性渲染
        const fragment = document.createDocumentFragment();
        const batchSize = isSkippingLogs ? logQueue.length : Math.min(logQueue.length, 20);
        const batchMessages = logQueue.splice(0, batchSize);

        batchMessages.forEach(msg => {
            const li = document.createElement('li');
            li.textContent = msg;
            li.className = 'log-entry-new';
            if (isSkippingLogs) {
                li.style.animation = 'none';
                li.style.opacity = '1';
            }
            fragment.appendChild(li);
        });

        if (list) {
            list.appendChild(fragment);
            enforceLogRetention(list);
            if (logContainer) logContainer.scrollTop = logContainer.scrollHeight;
        }

        const nextDelay = isSkippingLogs ? 0 : LOG_ACCEL_DELAY;
        setTimeout(() => {
            isLogProcessing = false;
            processLogQueue();
        }, nextDelay);
        return;
    }

    const message = logQueue.shift();
    if (list) {
        const li = document.createElement('li');
        li.textContent = message;
        li.className = 'log-entry-new';

        list.appendChild(li);
        enforceLogRetention(list);
        if (logContainer) logContainer.scrollTop = logContainer.scrollHeight;
    }

    setTimeout(() => {
        isLogProcessing = false;
        processLogQueue();
    }, currentLogSpeed);
}

// --- 打開日誌時自動滾動至最新（最底）一項 ---
function initLogAutoScrollOnOpen() {
    const logDetails = document.getElementById('log-panel-details');
    const logContainer = document.getElementById('game-log-container');
    const logModalOverlay = document.getElementById('game-log-modal-overlay');
    if (!logDetails && !logContainer && !logModalOverlay) return;

    const performScroll = () => {
        const container = document.getElementById('game-log-container');
        const list = document.getElementById('log-list');
        const modalBody = container ? container.closest('.game-log-modal-body') : null;

        const initialScrollX = window.scrollX || window.pageXOffset || 0;
        const initialScrollY = window.scrollY || window.pageYOffset || 0;

        if (container) {
            container.scrollTop = container.scrollHeight;
        }
        if (modalBody) {
            modalBody.scrollTop = modalBody.scrollHeight;
        }
        if (list && list.lastElementChild) {
            try {
                list.lastElementChild.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'auto' });
            } catch (_) {}
        }
        if (container) {
            container.scrollTop = container.scrollHeight;
        }
        // 嚴防頁面整體視口產生非預期的位移跳動
        if (window.scrollX !== initialScrollX || window.scrollY !== initialScrollY) {
            window.scrollTo(initialScrollX, initialScrollY);
        }
    };

    const scheduleScrollToBottom = () => {
        // 多階層定時器以克服 display:none 展開時的重排重繪延遲
        performScroll();
        requestAnimationFrame(() => {
            performScroll();
            setTimeout(performScroll, 50);
            setTimeout(performScroll, 160);
        });
    };

    window.scrollLogToBottom = scheduleScrollToBottom;

    // 綁定獨立大視窗彈窗打開與快捷跳底按鈕
    const btnScrollBottom = document.getElementById('btn-log-modal-scroll-bottom');
    if (btnScrollBottom) {
        btnScrollBottom.addEventListener('click', () => {
            if (window.gameAudio) window.gameAudio.playClick();
            scheduleScrollToBottom();
        });
    }

    if (logDetails && typeof logDetails.addEventListener === 'function') {
        // 1. 監聽 details 原生 toggle 事件（相容舊式細節元素）
        logDetails.addEventListener('toggle', () => {
            if (logDetails.open) {
                scheduleScrollToBottom();
            }
        });
    }
}

document.addEventListener('DOMContentLoaded', () => {
    // 詳細規則切換提早綁定，避免後續 UI 初始化中斷時按鈕未取得 click handler。
    document.addEventListener('click', (event) => {
        const target = event && event.target;
        if (!target || typeof target.closest !== 'function') return;
        const openButton = target.closest('#open-detailed-rules-btn');
        const backButton = target.closest('#back-basic-rules-btn');
        if (!openButton && !backButton) return;

        const basicView = document.getElementById('rules-basic-view');
        const detailedView = document.getElementById('rules-detailed-view');
        const rulesContent = document.getElementById('rules-content');
        if (!basicView || !detailedView) return;

        if (openButton) {
            basicView.classList.add('is-hidden');
            detailedView.classList.remove('is-hidden');
        } else {
            detailedView.classList.add('is-hidden');
            basicView.classList.remove('is-hidden');
        }
        if (rulesContent) rulesContent.scrollTop = 0;
    });
    try { appLogger.log('[UI] 已載入，等待開始遊戲。'); } catch (_) { }

    // [排版] 手機版排版改善：在螢幕寬度 <= 768px 時預設關閉所有懸浮抽屜，避免遮蔽中央鐘面
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        document.querySelectorAll('details.hud-drawer').forEach(d => {
            d.open = false;
        });
    }

    setupTabNavigation('.tab-btn', '.tab-content', 'active', 'active-tab');
    bindNextStepButton();

    const getSelectionValue = (groupName, fallback) => {
        const groupEl = document.querySelector(`[data-selection-group="${groupName}"]`);
        const activeBtn = groupEl?.querySelector('.selection-btn.is-selected');
        return activeBtn?.dataset.value || fallback;
    };
    const setSelectionValue = (groupName, value) => {
        const groupEl = document.querySelector(`[data-selection-group="${groupName}"]`);
        if (!groupEl) return;
        const buttons = Array.from(groupEl.querySelectorAll('.selection-btn'));
        let didMatch = false;
        buttons.forEach(btn => {
            const isActive = btn.dataset.value === value;
            btn.classList.toggle('is-selected', isActive);
            btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
            if (isActive) didMatch = true;
        });
        if (!didMatch && buttons[0]) {
            buttons.forEach(btn => {
                const isActive = btn === buttons[0];
                btn.classList.toggle('is-selected', isActive);
                btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
                btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
            });
        }
    };
    const bindSelectionButtons = (groupName, onChange) => {
        const groupEl = document.querySelector(`[data-selection-group="${groupName}"]`);
        if (!groupEl) return;
        groupEl.querySelectorAll('.selection-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const value = btn.dataset.value;
                setSelectionValue(groupName, value);
                if (typeof onChange === 'function') onChange(value);
            });
        });
    };
    const syncStartModeNote = () => {
        const startModeNote3P = document.getElementById('start-mode-note-3p');
        const startModeNote4P = document.getElementById('start-mode-note-4p');
        const startModeNote5P = document.getElementById('start-mode-note-5p');
        const startModeNote5PAngel = document.getElementById('start-mode-note-5p-angel');
        const startModeNotePure = document.getElementById('start-mode-note-pure');
        const fivepVariantSection = document.getElementById('fivep-variant-section');
        const pureCountSection = document.getElementById('pure-count-section');
        const onlineLobbySection = document.getElementById('online-lobby-section');
        const confirmBtn = document.getElementById('game-mode-confirm');
        const noteCallout = document.getElementById('start-mode-note-callout');
        const modeFooter = document.getElementById('game-mode-footer');
        const mode = getSelectionValue('start-game-mode', '5P');
        const fivePVariant = getSelectionValue('start-fivep-variant', '5P');
        const isPureSel = mode === 'PURE';
        const isOnlineSel = mode === 'ONLINE';
        const isTutorialSel = mode === 'TUTORIAL';
        const isFivePAngelSel = mode === '5P' && fivePVariant === '5P_ANGEL';
        if (startModeNote3P) startModeNote3P.style.display = (mode === '3P') ? 'block' : 'none';
        if (startModeNote4P) startModeNote4P.style.display = (mode === '4P') ? 'block' : 'none';
        if (startModeNote5P) startModeNote5P.style.display = (mode === '5P' && !isFivePAngelSel) ? 'block' : 'none';
        if (startModeNote5PAngel) startModeNote5PAngel.style.display = isFivePAngelSel ? 'block' : 'none';
        if (startModeNotePure) startModeNotePure.style.display = isPureSel ? 'block' : 'none';
        if (noteCallout) noteCallout.style.display = (isOnlineSel || isTutorialSel) ? 'none' : '';
        if (fivepVariantSection) fivepVariantSection.classList.toggle('is-hidden', mode !== '5P');
        if (pureCountSection) pureCountSection.classList.toggle('is-hidden', !isPureSel);
        if (onlineLobbySection) onlineLobbySection.classList.toggle('is-hidden', !isOnlineSel);
        if (isOnlineSel && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.wakeUpAndRefreshRooms === 'function') {
            window.OnlineLobbyClient.wakeUpAndRefreshRooms();
        }
        if (modeFooter) modeFooter.style.display = isOnlineSel ? 'none' : '';
        if (confirmBtn) {
            confirmBtn.style.display = isOnlineSel ? 'none' : '';
            confirmBtn.textContent = isTutorialSel ? '開始實戰教學' : (isPureSel ? '開始遊戲' : '下一步');
        }
    };
    const getFivePRoleMechanicsHtml = (roleValue) => {
        if (roleValue === 'ANGEL') {
            return '<b>【天使 · 反轉計分與守護覺醒】</b>每回合階段 1A 率先公開出牌（MP 上限為開局 GP×2）。計分採反轉規則：局終依<b>被扣除 GP 數量 1:1 換分</b>（即使被吞噬仍照算）。一般受罰改扣 1 MP 不扣 GP；同格隊友受罰時可耗 1 MP＋扣 1 GP 守護，當回合分鐘卡最小可觸發「飛翔」移動；兩位時魔皆進化後跨局覺醒繼承未選指針。';
        }
        if (roleValue === 'sin') {
            return '<b>【時之惡 · GP 與護盾機制】</b>開局護盾為 <code>clamp(GP, 2, 6)</code>，破盾後補充為 <code>clamp(GP, 1, 6)</code>。受罰先扣 2 點護盾；扣減後低於 0 才扣 1 GP 並補盾（剛好為 0 則下次受罰才扣 GP）。若全場僅自己受罰，5P 模式結算扣盾／GP 後回復 1 MP（4P 不回復），局末若無時魔被吞噬則扣 2 GP。';
        }
        if (roleValue === 'SCZ') {
            return '<b>【受詛者 · GP 與護盾機制】</b>起始與護盾歸零重置為 <code>max(GP, 1)</code>（無上限）。受罰先扣 2 點護盾抵消，護盾歸零才扣 1 GP 並依新 GP 重新補充護盾；需踏中 12 張 ★ 珍貴卡並守住 GP（扣至負數才被吞噬）。';
        }
        return '5P 模式中時魔玩家將扮演<b>幼體時魔</b>（無常駐護盾；MP ≥ 3 時自動消耗全部 MP 抵免 1 次傷害，每局限 1 次）。';
    };
    window.getFivePRoleMechanicsHtml = getFivePRoleMechanicsHtml;

    const syncFivePRoleNote = () => {
        const noteEl = document.getElementById('role-choice-5p-note');
        if (!noteEl) return;
        const roleVal = getSelectionValue('start-five-player-role', window.GAME_CONFIG?.defaultHumanId || 'SM_1');
        noteEl.innerHTML = getFivePRoleMechanicsHtml(roleVal);
    };

    bindSelectionButtons('start-game-mode', syncStartModeNote);
    bindSelectionButtons('start-fivep-variant', syncStartModeNote);
    bindSelectionButtons('start-pure-player-count');
    bindSelectionButtons('start-time-demon-role');
    bindSelectionButtons('start-five-player-role', syncFivePRoleNote);
    syncStartModeNote();
    syncFivePRoleNote();

    // 4A. 出牌（分鐘卡）按鈕事件修正
    const confirmMoveBtn = document.getElementById('confirm-move-btn');
    if (confirmMoveBtn) {
        confirmMoveBtn.addEventListener('click', () => {
            if (!globalGameState) {
                appLogger.log('請先按「開始遊戲」。');
                return;
            }

            // 檢查是否處於等待秒針最終選擇階段
            const humanId = getCurrentHumanPlayerId();
            const waitingSecondFinal = !!globalGameState.waitingSecondHandFinalChoice && globalGameState.waitingSecondHandFinalChoicePlayerId === humanId;
            if (waitingSecondFinal) {
                appLogger.log('請先完成「秒針二選一」。');
                return;
            }

            // --- 分支 1：秒針能力 (選 2 張) ---
            if (uiState.isSecondHandSelectingTwo) {
                if (!Array.isArray(uiState.selectedCardValues) || uiState.selectedCardValues.length !== 2) {
                    appLogger.log('秒針能力：請先選擇 2 張分鐘卡！');
                    return;
                }
                if (typeof handleHumanSecondHandCommit !== 'function') {
                    console.error("找不到 handleHumanSecondHandCommit 函式");
                    return;
                }

                confirmMoveBtn.disabled = true;

                const ok = handleHumanSecondHandCommit(globalGameState, uiState.selectedCardValues);
                if (ok) {
                    document.querySelectorAll('.minute-card').forEach(c => c.classList.remove('selected'));
                    uiState.selectedCardValue = null;
                    uiState.selectedCardValues = [];
                    uiState.isSecondHandSelectingTwo = false;

                    confirmMoveBtn.textContent = (window.i18n ? window.i18n.t('ui.buttons.confirm_move') : null) || '確認出牌';
                    updateUI(globalGameState);
                } else {
                    confirmMoveBtn.disabled = false;
                }
                return; // ✅ 秒針邏輯結束，直接返回
            }

            // --- 分支 2：一般出牌 (選 1 張) ---
            if (uiState.selectedCardValue === null) {
                appLogger.log('請先選擇一張分鐘卡！');
                return;
            }
            if (typeof handleHumanChoice !== 'function') {
                console.error("找不到 handleHumanChoice 函式");
                return;
            }

            // 播放確認音效 ---
            if (window.gameAudio) window.gameAudio.playConfirm();

            confirmMoveBtn.disabled = true;
            const success = handleHumanChoice(globalGameState, uiState.selectedCardValue);

            if (success) {
                document.querySelectorAll('.minute-card').forEach(c => c.classList.remove('selected'));
                uiState.selectedCardValue = null;
                confirmMoveBtn.textContent = (window.i18n ? window.i18n.t('ui.buttons.confirm_move') : null) || '確認出牌';
                updateUI(globalGameState);
            } else {
                confirmMoveBtn.disabled = false;
            }
        });
    }

    // 秒針二選一
    const secChoiceA = document.getElementById('seconds-choice-a');
    const secChoiceB = document.getElementById('seconds-choice-b');
    function onPickSeconds(e) {
        if (!globalGameState) return;
        const v = Number(e.currentTarget.dataset.value);
        handleHumanSecondHandFinalChoice(globalGameState, v);
        updateUI(globalGameState);
    }
    if (secChoiceA) secChoiceA.addEventListener('click', onPickSeconds);
    if (secChoiceB) secChoiceB.addEventListener('click', onPickSeconds);

    // 4P 時之惡開局棄牌彈窗按鈕
    const sinDiscardMinBtn = document.getElementById('sin-discard-min-btn');
    const sinDiscardMaxBtn = document.getElementById('sin-discard-max-btn');
    if (sinDiscardMinBtn) {
        sinDiscardMinBtn.addEventListener('click', () => {
            if (globalGameState && typeof handleHumanSinPreRoundDiscard === 'function') {
                handleHumanSinPreRoundDiscard(globalGameState, 'min');
            }
        });
    }
    if (sinDiscardMaxBtn) {
        sinDiscardMaxBtn.addEventListener('click', () => {
            if (globalGameState && typeof handleHumanSinPreRoundDiscard === 'function') {
                handleHumanSinPreRoundDiscard(globalGameState, 'max');
            }
        });
    }

    // 秒針手牌旁 1/60 互換打出按鈕
    const swapInlineBtn = document.getElementById('second-hand-swap-inline-btn');
    if (swapInlineBtn) {
        swapInlineBtn.addEventListener('click', () => {
            if (!globalGameState || typeof handleHumanSecondHandSwap !== 'function') return;
            const fromVal = Number(swapInlineBtn.dataset.fromValue);
            const toVal = Number(swapInlineBtn.dataset.toValue);
            if (!fromVal || !toVal) return;
            uiState.selectedCardValue = null;
            uiState.selectedCardValues = [];
            uiState.isSecondHandSelectingTwo = false;
            handleHumanSecondHandSwap(globalGameState, fromVal, toVal);
            updateUI(globalGameState);
        });
    }

    // 天使明牌展示視窗縮小／展開簡約切換按鈕
    const angelOpenBidToggleBtn = document.getElementById('angel-open-bid-toggle-btn');
    if (angelOpenBidToggleBtn) {
        angelOpenBidToggleBtn.addEventListener('click', () => {
            const panelEl = document.getElementById('angel-open-bid-panel');
            if (!panelEl) return;
            const isCompact = panelEl.classList.toggle('is-compact');
            const expandText = (window.i18n ? window.i18n.t('ui.angel_open_bid.expand') : null) || '展開';
            const minimizeText = (window.i18n ? window.i18n.t('ui.angel_open_bid.minimize') : null) || '縮小';
            angelOpenBidToggleBtn.textContent = isCompact ? expandText : minimizeText;
            angelOpenBidToggleBtn.setAttribute('aria-expanded', isCompact ? 'false' : 'true');
            if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
                window.gameAudio.playClick();
            }
        });
    }

    // Phase 1：手牌壓縮列一鍵檢視／收起剩餘手牌切換
    const handPeekToggleBtn = document.getElementById('btn-hand-peek-toggle');
    if (handPeekToggleBtn) {
        handPeekToggleBtn.addEventListener('click', () => {
            if (typeof window.toggleHandPeekMode === 'function') {
                window.toggleHandPeekMode();
            }
        });
    }

    // 分針主畫面浮動跳格按鈕
    const minFloatCcw = document.getElementById('minute-float-ccw-btn');
    const minFloatCw = document.getElementById('minute-float-cw-btn');
    const minFloatSkip = document.getElementById('minute-float-skip-btn');
    if (minFloatCcw) {
        minFloatCcw.addEventListener('click', () => {
            if (globalGameState && typeof handleHumanAbilityChoice === 'function') {
                handleHumanAbilityChoice(globalGameState, 'ccw');
            }
        });
    }
    if (minFloatCw) {
        minFloatCw.addEventListener('click', () => {
            if (globalGameState && typeof handleHumanAbilityChoice === 'function') {
                handleHumanAbilityChoice(globalGameState, 'cw');
            }
        });
    }
    if (minFloatSkip) {
        minFloatSkip.addEventListener('click', () => {
            if (globalGameState && typeof handleHumanAbilityChoice === 'function') {
                handleHumanAbilityChoice(globalGameState, 'skip');
            }
        });
    }

    // 人類分頁
    const humanTabButtons = document.querySelectorAll('.human-tab-btn');
    const humanTabPanels = document.querySelectorAll('.human-tab-panel');
    function switchHumanTab(targetId) {
        humanTabButtons.forEach(btn => btn.classList.remove('active'));
        humanTabPanels.forEach(panel => panel.classList.remove('active'));
        const activeBtn = document.querySelector(`.human-tab-btn[data-target="${targetId}"]`);
        const targetEl = document.getElementById(targetId);
        if (activeBtn) activeBtn.classList.add('active');
        if (targetEl) targetEl.classList.add('active');
    }
    humanTabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.dataset.target;
            if (!targetId) return;
            switchHumanTab(targetId);
        });
    });

    // 右側面板切換
    const btnPlayed = document.getElementById('btn-show-played');
    const btnScore = document.getElementById('btn-show-score');   // 新增
    const btnHistory = document.getElementById('btn-show-history');

    const panelPlayed = document.getElementById('played-cards-panel');
    const panelScore = document.getElementById('score-panel');    // 新增
    const panelHistory = document.getElementById('player-history-panel');

    // 統一的切換函式
    function switchSideTab(target) {
        // 1. 重置所有按鈕狀態
        [btnPlayed, btnScore, btnHistory].forEach(btn => {
            if (btn) btn.classList.remove('active');
        });

        // 2. 隱藏所有面板
        [panelPlayed, panelScore, panelHistory].forEach(panel => {
            if (panel) panel.style.display = 'none';
        });

        // 3. 啟用目標
        if (target === 'played') {
            if (btnPlayed) btnPlayed.classList.add('active');
            if (panelPlayed) panelPlayed.style.display = 'block';
        } else if (target === 'score') {
            if (btnScore) btnScore.classList.add('active');
            if (panelScore) panelScore.style.display = 'block';
        } else if (target === 'history') {
            if (btnHistory) btnHistory.classList.add('active');
            if (panelHistory) panelHistory.style.display = 'block';
        }
    }

    // 綁定點擊事件
    if (btnPlayed) btnPlayed.addEventListener('click', () => switchSideTab('played'));
    if (btnScore) btnScore.addEventListener('click', () => switchSideTab('score'));
    if (btnHistory) btnHistory.addEventListener('click', () => switchSideTab('history'));


    // 開始遊戲與選角
    function getCurrentHumanPlayerId() {
        if (typeof window.getEffectiveHumanPlayerId === 'function') return window.getEffectiveHumanPlayerId();
        if (typeof window.HUMAN_PLAYER_ID !== 'undefined') return window.HUMAN_PLAYER_ID;
        return 'SM_1';
    }

    function bindNextStepButton() {
        const ffBtn = document.getElementById('fast-forward-round-btn');
        if (ffBtn && !ffBtn._ffBound) {
            ffBtn._ffBound = true;
            ffBtn.addEventListener('click', () => {
                const currentGs = window.globalGameState || globalGameState;
                if (!currentGs || !window.AutoNextRoundTimer) return;
                if (typeof window.AutoNextRoundTimer.isFastForwardActive === 'function' && window.AutoNextRoundTimer.isFastForwardActive()) {
                    window.AutoNextRoundTimer.cancelFastForward(currentGs, { reason: 'user_cancel', finalStatus: 'cancelled' });
                } else if (typeof window.AutoNextRoundTimer.startFastForward === 'function') {
                    window.AutoNextRoundTimer.startFastForward(currentGs);
                }
            });
        }

        const nextBtn = document.getElementById('next-step-btn');
        if (!nextBtn) return;
        nextBtn.onclick = () => {
            const currentGs = window.globalGameState || globalGameState;
            if (!currentGs) {
                appLogger.log('【UI】遊戲尚未開始，請先點擊「開始遊戲」。');
                return;
            }

            if (currentGs.isOnlineMatch) {
                if (currentGs.pendingOnlineActionType === 'NEXT_ROUND' && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
                    window.OnlineLobbyClient.sendAction({ type: 'NEXT_ROUND' });
                } else {
                    appLogger.log('【連線】仍在等待玩家或伺服器操作。');
                }
                return;
            }

            const humanId = getCurrentHumanPlayerId();
            const waitingMinute = currentGs.currentRoundAIChoices !== null;
            const waitingHour = !!currentGs.waitingHourChoice && currentGs.waitingHourChoicePlayerId === humanId;
            const hourSelectionActive = !!currentGs.waitingHourChoice || (Array.isArray(currentGs.hourPickOrder) && currentGs.hourPickOrder.length > 0);
            const waitingAbility = !!currentGs.waitingAbilityChoice && currentGs.waitingAbilityChoicePlayerId === humanId;
            const waitingSecondFinal = !!currentGs.waitingSecondHandFinalChoice && currentGs.waitingSecondHandFinalChoicePlayerId === humanId;
            const waitingMinuteAbility = !!currentGs.waitingMinuteHandChoice;
            const waitingProtectOrFlight = !!(
                currentGs.waitingCursedProtectChoice ||
                currentGs.waitingAngelProtectChoice ||
                currentGs.waitingAngelFlightChoice ||
                currentGs.waitingSinPreRoundDiscard ||
                currentGs.waitingAngelHumanBidFirst ||
                currentGs.waitingAngelOpenBidAck
            );
            const playingClash = !!currentGs.isPlayingMinuteClash;
            const notIdlePhase = Boolean(currentGs.phase && currentGs.phase !== 'idle');

            if (uiState.isSecondHandSelectingTwo || waitingMinute || waitingHour || hourSelectionActive || waitingAbility || waitingSecondFinal || waitingMinuteAbility || waitingProtectOrFlight || playingClash || notIdlePhase) {
                appLogger.log('【UI】仍在等待人類輸入或回合結算，請先完成當前步驟。');
                updateUI(currentGs);
                return;
            }

            if (!currentGs.gameEnded) {
                if (window.AutoNextRoundTimer) {
                    if (typeof window.AutoNextRoundTimer.stopOpening === 'function') window.AutoNextRoundTimer.stopOpening();
                    if (typeof window.AutoNextRoundTimer.stopCountdown === 'function') window.AutoNextRoundTimer.stopCountdown();
                }
                if (window.TutorialModeManager && typeof window.TutorialModeManager.clearTutorialPointers === 'function') {
                    window.TutorialModeManager.clearTutorialPointers();
                }
                try {
                    // 改用 Try-Catch 捕捉真正的錯誤
                    if (typeof window.startRound === 'function') window.startRound(currentGs);
                    else if (typeof startRound === 'function') startRound(currentGs);
                    else appLogger.log("[錯誤] 致命錯誤：找不到 startRound 函式！請按 F12 檢查 game.js 是否有語法錯誤。");
                } catch (e) {
                    appLogger.log("[錯誤] 執行下一回合時程式崩潰，請按 F12 查看詳細錯誤！");
                    console.error(e);
                }
                updateUI(currentGs);

            } else {
                appLogger.log("遊戲已結束。");
                nextBtn.disabled = true;
            }
        };
    }
    window.bindNextStepButton = bindNextStepButton;

    const startGameBtn = document.getElementById('start-game-btn');
    const roleOverlay = document.getElementById('role-choice-overlay');
    const gameModeOverlay = document.getElementById('game-mode-overlay');
    const gameModeConfirm = document.getElementById('game-mode-confirm');
    const gameModeCloseBtn = document.getElementById('game-mode-close-btn');
    const roleChoiceConfirm = document.getElementById('role-choice-confirm');
    const roleChoiceTitle = document.getElementById('role-choice-title');
    const roleChoiceHint = document.getElementById('role-choice-hint');
    const roleChoiceSection5p = document.getElementById('role-choice-5p');
    const roleChoiceSection3p = document.getElementById('role-choice-3p');
    let pendingStartConfig = null;

    const setStartModalDefaults = () => {
        const rawMode = window.GAME_CONFIG?.gameMode || '5P';
        const isPureRaw = typeof rawMode === 'string' && rawMode.startsWith('PURE');
        const isFivePAngelRaw = rawMode === '5P_ANGEL';
        const selectedMode = isPureRaw ? 'PURE' : (isFivePAngelRaw ? '5P' : rawMode);
        const fivePVariant = isFivePAngelRaw ? '5P_ANGEL' : '5P';
        const pureCount = isPureRaw
            ? String(typeof window.getPurePlayerCount === 'function' ? window.getPurePlayerCount(rawMode) : (window.GAME_CONFIG?.purePlayerCount || 4))
            : String(window.GAME_CONFIG?.purePlayerCount || 4);
        const selectedRole = window.GAME_CONFIG?.threePStartingRole || '時針';
        const selectedFivePRole = window.GAME_CONFIG?.defaultHumanId || 'SM_1';
        setSelectionValue('start-game-mode', selectedMode);
        setSelectionValue('start-fivep-variant', fivePVariant);
        setSelectionValue('start-pure-player-count', pureCount);
        setSelectionValue('start-time-demon-role', selectedRole);
        setSelectionValue('start-five-player-role', selectedFivePRole);
        if (typeof syncStartModeNote === 'function') syncStartModeNote();
    };

    const getStartModalSelection = () => ({
        selectedMode: getSelectionValue('start-game-mode', '5P')
    });

    const applyStartConfig = ({ selectedMode, selectedThreePRole, cfgEnableAbilities, cfgTestMode, cfgTutorialMode }) => {
        window.GAME_CONFIG = window.GAME_CONFIG || { enableAbilities: false, testMode: false, tutorialMode: true };
        window.GAME_CONFIG.enableAbilities = cfgEnableAbilities;
        window.GAME_CONFIG.testMode = cfgTestMode;
        window.GAME_CONFIG.tutorialMode = cfgTutorialMode;
        window.GAME_CONFIG.gameMode = selectedMode;
        window.GAME_CONFIG.threePStartingRole = selectedThreePRole;
        const currentDiff = window.GAME_CONFIG.aiDifficulty || (typeof localStorage !== 'undefined' ? localStorage.getItem('eaten_ai_difficulty') : null) || 'normal';
        window.GAME_CONFIG.aiDifficulty = currentDiff;
        if (typeof GAME_CONFIG !== 'undefined') {
            GAME_CONFIG.enableAbilities = cfgEnableAbilities;
            GAME_CONFIG.testMode = cfgTestMode;
            GAME_CONFIG.tutorialMode = cfgTutorialMode;
            GAME_CONFIG.gameMode = selectedMode;
            GAME_CONFIG.threePStartingRole = selectedThreePRole;
            GAME_CONFIG.aiDifficulty = currentDiff;
        }
    };

    const doInitialize = () => {
        if (window.AnimationController && typeof window.AnimationController.killAll === 'function') {
            window.AnimationController.killAll();
        }
        const logListEl = document.getElementById('log-list');
        if (logListEl) logListEl.innerHTML = '';
        const initFn = (typeof window.initializeGame === 'function') ? window.initializeGame : (typeof initializeGame === 'function' ? initializeGame : null);
        if (!initFn) throw new ReferenceError('initializeGame is not defined');
        globalGameState = initFn();
        resetMinuteHistory(globalGameState);
        resetRightPanels(globalGameState);
        uiTrackedGameRound = 1;// 重置輪數追蹤變數
        uiTokenMemory = {}; // 重新開始遊戲時清空記憶
        trackedEnteredClockPlayerIds.clear(); // 重新開始遊戲時清空首次入鐘面追蹤，確保模糊浮現特效重新播放
        uiState.selectedCardValue = null;
        uiState.selectedCardValues = [];
        uiState.isSecondHandSelectingTwo = false;
        const humanId = getCurrentHumanPlayerId();
        const humanPlayer = globalGameState.players.find(p => p.id === humanId);
        const isPureGame = typeof globalGameState.gameMode === 'string' && globalGameState.gameMode.startsWith('PURE');
        if (isPureGame) {
            appLogger.log(`純競標模式 (${globalGameState.players.length}P) 已開始！`);
        } else if (humanPlayer) {
            appLogger.log(`您扮演的角色是：【${humanPlayer.roleCard}】`);
        }
        globalGameState.needsHandDealAnimation = true;

        // 遊戲開始時：
        // Phase 2 統一單側情報中樞：預設收合全部 L2 抽屜，徹底釋放中央鐘面空間（桌機由 #intel-hub-tabs 按需開啟、手機由底部捷徑列開啟）
        const isMobileScreen = (typeof window !== 'undefined' && window.innerWidth <= 768);
        document.querySelectorAll('details.hud-drawer').forEach(d => {
            d.open = false;
        });
        const classicLogDetails = document.getElementById('log-panel-details');
        if (classicLogDetails && isMobileScreen) {
            classicLogDetails.open = false;
        }
        document.querySelectorAll('#intel-hub-tabs .intel-hub-tab').forEach(tab => {
            if (tab.classList) tab.classList.remove('is-active');
            if (typeof tab.setAttribute === 'function') tab.setAttribute('aria-expanded', 'false');
        });

        updateUI(globalGameState);
        bindNextStepButton();

        // 僅通知單一開局協調器初始化完成，是否立即排程 R1 或等待開場退場由 coordinator 統一決策
        if (window.GameOpeningCoordinator && typeof window.GameOpeningCoordinator.notify === 'function') {
            window.GameOpeningCoordinator.notify('initialized', globalGameState);
        }
    };

    const startWithRole = (roleId) => {
        if (roleOverlay) closeModal(roleOverlay);
        if (typeof window.setHumanPlayerId === 'function') {
            window.setHumanPlayerId(roleId);
        } else {
            try { window.HUMAN_PLAYER_ID = roleId; } catch (_) { }
        }
        doInitialize();
    };

    const syncRoleChoiceModal = (selectedMode) => {
        const isThreeP = selectedMode === '3P';
        const isFourP = selectedMode === '4P';
        const isFivePAngel = selectedMode === '5P_ANGEL';
        if (roleChoiceTitle) roleChoiceTitle.textContent = isThreeP ? '選擇時魔身份' : '選擇角色';
        if (roleChoiceHint) {
            roleChoiceHint.textContent = isThreeP
                ? '請選擇 3P 模式下的時魔身份。'
                : (isFourP
                    ? '請選擇 4P 模式要扮演的角色（時魔 ×3、時之惡 ×1）。'
                    : (isFivePAngel
                        ? '請選擇 5P 天使陣容要扮演的角色（時之惡 ×1、受詛者 ×1、時魔 ×2、天使 ×1）。'
                        : '請選擇 5P 模式要扮演的角色。'));
        }
        if (roleChoiceSection5p) {
            roleChoiceSection5p.classList.toggle('is-hidden', isThreeP);
            const roleGrid = roleChoiceSection5p.querySelector('.role-card-grid');
            if (roleGrid) roleGrid.classList.toggle('is-four-cols', isFivePAngel);
            const sczBtn = roleChoiceSection5p.querySelector('[data-value="SCZ"]');
            const angelBtn = roleChoiceSection5p.querySelector('[data-value="ANGEL"]');
            if (sczBtn) sczBtn.style.display = isFourP ? 'none' : '';
            if (angelBtn) angelBtn.style.display = isFivePAngel ? '' : 'none';
            const curFivePRole = getSelectionValue('start-five-player-role', 'SM_1');
            if ((isFourP && curFivePRole === 'SCZ') || (!isFivePAngel && curFivePRole === 'ANGEL')) {
                setSelectionValue('start-five-player-role', 'SM_1');
            }
        }
        if (roleChoiceSection3p) roleChoiceSection3p.classList.toggle('is-hidden', !isThreeP);
        if (!isThreeP) syncFivePRoleNote();
    };

    if (startGameBtn) {
        startGameBtn.addEventListener('click', () => {
            try {
                // --- 新增：使用者第一次互動時播放 BGM ---
                if (window.gameAudio) {
                    window.gameAudio.playBGM();
                    // 也可以在這裡播放一個確認音效
                    window.gameAudio.playConfirm();
                }


                setStartModalDefaults();
                if (gameModeOverlay) openModal(gameModeOverlay, gameModeConfirm || undefined);
            } catch (err) {
                appLogger.log('[UI] 開始遊戲時發生錯誤：', err);
            }
        });
    }

    if (gameModeConfirm) {
        gameModeConfirm.addEventListener('click', () => {
            try {
                const abilityToggleEl = document.getElementById('ability-toggle');
                const testToggleEl = document.getElementById('test-toggle');
                const tutorialToggleEl = document.getElementById('tutorial-toggle');
                const cfgEnableAbilities = !!abilityToggleEl?.checked;
                const cfgTestMode = !!testToggleEl?.checked;
                const cfgTutorialMode = tutorialToggleEl ? !!tutorialToggleEl.checked : true;
                const { selectedMode } = getStartModalSelection();
                if (selectedMode === 'TUTORIAL') {
                    window.GAME_CONFIG = window.GAME_CONFIG || {};
                    window.GAME_CONFIG.interactiveTutorial = true;
                    if (typeof GAME_CONFIG !== 'undefined') GAME_CONFIG.interactiveTutorial = true;
                    if (tutorialToggleEl) tutorialToggleEl.checked = false;
                    applyStartConfig({
                        selectedMode: '5P',
                        selectedThreePRole: '時針',
                        cfgEnableAbilities: true,
                        cfgTestMode: false,
                        cfgTutorialMode: false
                    });
                    if (gameModeOverlay) closeModal(gameModeOverlay);
                    startWithRole('SM_1');
                    return;
                }
                if (window.GAME_CONFIG) window.GAME_CONFIG.interactiveTutorial = false;
                if (typeof GAME_CONFIG !== 'undefined') GAME_CONFIG.interactiveTutorial = false;
                if (selectedMode === 'PURE') {
                    const pureCount = Number(getSelectionValue('start-pure-player-count', '4')) || 4;
                    const resolvedPureMode = `PURE_${pureCount}P`;
                    window.GAME_CONFIG = window.GAME_CONFIG || {};
                    window.GAME_CONFIG.purePlayerCount = pureCount;
                    if (typeof GAME_CONFIG !== 'undefined') GAME_CONFIG.purePlayerCount = pureCount;
                    applyStartConfig({
                        selectedMode: resolvedPureMode,
                        selectedThreePRole: '時針',
                        cfgEnableAbilities: false,
                        cfgTestMode,
                        cfgTutorialMode
                    });
                    if (gameModeOverlay) closeModal(gameModeOverlay);
                    startWithRole('SM_1');
                    return;
                }
                const resolvedMode = (selectedMode === '5P' && getSelectionValue('start-fivep-variant', '5P') === '5P_ANGEL')
                    ? '5P_ANGEL'
                    : selectedMode;
                pendingStartConfig = { selectedMode: resolvedMode, cfgEnableAbilities, cfgTestMode, cfgTutorialMode };
                if (gameModeOverlay) closeModal(gameModeOverlay);
                syncRoleChoiceModal(resolvedMode);
                if (roleOverlay) openModal(roleOverlay, roleChoiceConfirm || undefined);
            } catch (err) {
                appLogger.log('[UI] 開始遊戲時發生錯誤：', err);
            }
        });
    }

    const navTutBtn = document.getElementById('nav-interactive-tutorial-btn');
    if (navTutBtn && !navTutBtn._bound) {
        navTutBtn._bound = true;
        navTutBtn.addEventListener('click', () => {
            const gameTabBtn = document.querySelector('.tab-btn[data-target="game-content"]');
            if (gameTabBtn) gameTabBtn.click();
            window.GAME_CONFIG = window.GAME_CONFIG || {};
            window.GAME_CONFIG.interactiveTutorial = true;
            if (typeof GAME_CONFIG !== 'undefined') GAME_CONFIG.interactiveTutorial = true;
            const tutorialToggleEl = document.getElementById('tutorial-toggle');
            if (tutorialToggleEl) tutorialToggleEl.checked = false;
            applyStartConfig({
                selectedMode: '5P',
                selectedThreePRole: '時針',
                cfgEnableAbilities: true,
                cfgTestMode: false,
                cfgTutorialMode: false
            });
            startWithRole('SM_1');
        });
    }

    if (roleChoiceConfirm) {
        roleChoiceConfirm.addEventListener('click', () => {
            try {
                if (!pendingStartConfig) return;
                const selectedMode = pendingStartConfig.selectedMode || '5P';
                const selectedThreePRole = getSelectionValue('start-time-demon-role', '時針');
                const selectedFivePRole = getSelectionValue(
                    'start-five-player-role',
                    window.GAME_CONFIG?.defaultHumanId || 'SM_1'
                );
                applyStartConfig({
                    selectedMode,
                    selectedThreePRole,
                    cfgEnableAbilities: pendingStartConfig.cfgEnableAbilities,
                    cfgTestMode: pendingStartConfig.cfgTestMode,
                    cfgTutorialMode: pendingStartConfig.cfgTutorialMode
                });
                if (selectedMode === '3P') {
                    startWithRole('SM_1');
                } else {
                    startWithRole(selectedFivePRole);
                }
            } catch (err) {
                appLogger.log('[UI] 開始遊戲時發生錯誤：', err);
            }
        });
    }

    // 設定面板初始化（已抽離至 js/ui/ui_settings.js）
    if (typeof window.initSettingsPanel === 'function') {
        window.initSettingsPanel();
    } else if (typeof initSettingsPanel === 'function') {
        initSettingsPanel();
    }

    // 全域按鈕與收摺頁點擊音效 ---
    // 這樣不用幫每個按鈕加監聽器，只要是 button 標籤、分鐘卡被點擊，或打開 <details> 收摺頁時就會有聲音
    document.body.addEventListener('click', (e) => {
        const summaryEl = e.target.closest('summary');
        const detailsEl = summaryEl ? summaryEl.closest('details') : null;
        const isOpeningDetails = Boolean(detailsEl && !detailsEl.open);
        // 如果點擊的是按鈕、按鈕內部的元素、分鐘卡，或正在展開收摺頁
        if (e.target.closest('button') || e.target.classList.contains('minute-card') || isOpeningDetails) {
            if (window.gameAudio) {
                window.gameAudio.playClick();
            }
        }
    });


    // 點擊日誌區域「瞬間顯示」
    const logContainer = document.getElementById('game-log-container');
    if (logContainer) {
        logContainer.addEventListener('click', () => {
            if (logQueue.length > 0) {
                // 開啟略過模式
                isSkippingLogs = true;
                // 若當前沒有在跑 (例如卡住)，手動推一下
                if (!isLogProcessing) processLogQueue();
            }
        });
        // 改變滑鼠游標提示可點擊
        logContainer.style.cursor = "pointer";
        logContainer.title = "點擊可瞬間顯示剩餘訊息";
    }

    // 打開日誌時自動顯示最新（最底）一項
    initLogAutoScrollOnOpen();

    // 遊戲日誌大視窗彈窗控制 (Game Log Modal)
    const btnOpenLogModal = document.getElementById('btn-open-log-modal');
    const logModalOverlay = document.getElementById('game-log-modal-overlay');
    const logModalCloseBtn = document.getElementById('game-log-modal-close-btn');

    const handleOpenLogModal = (e) => {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const overlay = document.getElementById('game-log-modal-overlay');
        const closeBtn = document.getElementById('game-log-modal-close-btn');
        if (!overlay) return;
        if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
            window.gameAudio.playClick();
        }
        if (typeof openModal === 'function') {
            openModal(overlay, closeBtn || undefined);
        } else if (typeof window.openModal === 'function') {
            window.openModal(overlay, closeBtn || undefined);
        }
        if (typeof window.scrollLogToBottom === 'function') {
            setTimeout(window.scrollLogToBottom, 40);
        }
    };

    if (btnOpenLogModal) {
        btnOpenLogModal.addEventListener('click', handleOpenLogModal);
    }

    // 事件委派雙重保險：處理任何點擊 .game-log-open-btn 或其內部子元素的情形
    document.addEventListener('click', (e) => {
        const trigger = e.target && e.target.closest && e.target.closest('.game-log-open-btn, [data-drawer-target="log-panel-details"]');
        if (trigger) {
            handleOpenLogModal(e);
        }
    });

    if (logModalCloseBtn && logModalOverlay) {
        logModalCloseBtn.addEventListener('click', () => {
            if (window.gameAudio) window.gameAudio.playClick();
            closeModal(logModalOverlay);
        });
        logModalCloseBtn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                logModalCloseBtn.click();
            }
        });
    }

    if (logModalOverlay) {
        logModalOverlay.addEventListener('click', (e) => {
            if (e.target === logModalOverlay) {
                if (window.gameAudio) window.gameAudio.playClick();
                closeModal(logModalOverlay);
            }
        });
    }

    // 已收集小時卡彈窗控制
    const btnViewCol = document.getElementById('btn-view-collection');
    const colOverlay = document.getElementById('collection-overlay');
    const colClose = document.getElementById('collection-close-btn');
	
	// 手牌排序切換按鈕邏輯==========
    const btnToggleSort = document.getElementById('btn-toggle-sort');
    if (btnToggleSort) {
        btnToggleSort.addEventListener('click', () => {
            // 播放點擊音效
            if (window.gameAudio) window.gameAudio.playClick();
            
            // 判斷並切換排序
            window.UI_CONFIG = window.UI_CONFIG || {};
            const currentSort = window.UI_CONFIG.HAND_SORT_ORDER || 'asc';
            window.UI_CONFIG.HAND_SORT_ORDER = currentSort === 'asc' ? 'desc' : 'asc';
            
            // 同步更新「設定頁」裡的 Radio 勾選狀態
            const radio = document.querySelector(`input[name="hand-sort"][value="${window.UI_CONFIG.HAND_SORT_ORDER}"]`);
            if (radio) radio.checked = true;

            appLogger.log(`[UI] 手牌排序已切換為: ${window.UI_CONFIG.HAND_SORT_ORDER === 'asc' ? '由小到大' : '由大到小'}`);
            
            // 重新渲染畫面
            if (typeof updateUI === 'function' && globalGameState) {
                updateUI(globalGameState);
            }
        });
    }//============

    if (btnViewCol && colOverlay) {
        btnViewCol.addEventListener('click', () => {
            openModal(colOverlay, colClose || undefined);
        });
    }

    if (colClose && colOverlay) {
        colClose.addEventListener('click', () => {
            closeModal(colOverlay);
        });
    }

    // 新增：故事視窗的關閉控制
    const storyOverlay = document.getElementById('story-overlay');
    const storyCloseBtn = document.getElementById('story-close-btn');

    if (storyCloseBtn && storyOverlay) {
        storyCloseBtn.addEventListener('click', () => {
            closeModal(storyOverlay);
        });
    }

    // 點擊視窗外部也可以關閉故事
    if (storyOverlay) {
        storyOverlay.addEventListener('click', (e) => {
            if (e.target === storyOverlay) {
                closeModal(storyOverlay);
            }
        });
    }

    // 出牌記錄彈窗控制
    const discardPileZone = document.getElementById('discard-pile-zone');
    const discardOverlay = document.getElementById('discard-pile-overlay');
    const discardCloseBtn = document.getElementById('discard-pile-close-btn');
    const tabDiscardHistory = document.getElementById('tab-discard-history');
    const tabDiscardTimeline = document.getElementById('tab-discard-timeline');
    const tabDiscardMatrix = document.getElementById('tab-discard-matrix');
    const contentDiscardHistory = document.getElementById('discard-tab-history');
    const contentDiscardTimeline = document.getElementById('discard-tab-timeline');
    const contentDiscardMatrix = document.getElementById('discard-tab-matrix');

    if (discardPileZone && discardOverlay) {
        discardPileZone.addEventListener('click', () => {
            if (window.gameAudio) window.gameAudio.playClick();
            const currentGs = (typeof window !== 'undefined' && window.globalGameState) || (typeof globalGameState !== 'undefined' ? globalGameState : null);
            if (typeof renderDiscardPileModal === 'function') {
                renderDiscardPileModal(currentGs);
            }
            openModal(discardOverlay, discardCloseBtn || undefined);
        });

        // 支援鍵盤 Enter/Space 觸發
        discardPileZone.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                discardPileZone.click();
            }
        });
    }

    if (discardCloseBtn && discardOverlay) {
        discardCloseBtn.addEventListener('click', () => {
            if (window.gameAudio) window.gameAudio.playClick();
            closeModal(discardOverlay);
        });
    }

    if (discardOverlay) {
        discardOverlay.addEventListener('click', (e) => {
            if (e.target === discardOverlay) {
                if (window.gameAudio) window.gameAudio.playClick();
                closeModal(discardOverlay);
            }
        });
    }

    // 小時牌庫公開統計彈窗控制
    const deckInfoBtn = document.getElementById('deck-info');
    const hourDeckOverlay = document.getElementById('hour-deck-overlay');
    const hourDeckCloseBtn = document.getElementById('hour-deck-close-btn');

    if (deckInfoBtn && hourDeckOverlay) {
        const openHourDeckModal = () => {
            if (window.gameAudio) window.gameAudio.playClick();
            const currentGs = (typeof window !== 'undefined' && window.globalGameState) || (typeof globalGameState !== 'undefined' ? globalGameState : null);
            const renderHourDeckFn = (typeof renderHourDeckModal === 'function')
                ? renderHourDeckModal
                : (typeof window !== 'undefined' ? window.renderHourDeckModal : null);
            if (typeof renderHourDeckFn === 'function') {
                renderHourDeckFn(currentGs);
            }
            openModal(hourDeckOverlay, hourDeckCloseBtn || undefined);
        };
        deckInfoBtn.addEventListener('click', openHourDeckModal);
        deckInfoBtn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openHourDeckModal();
            }
        });
    }

    if (hourDeckCloseBtn && hourDeckOverlay) {
        hourDeckCloseBtn.addEventListener('click', () => {
            if (window.gameAudio) window.gameAudio.playClick();
            closeModal(hourDeckOverlay);
        });
        hourDeckCloseBtn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (window.gameAudio) window.gameAudio.playClick();
                closeModal(hourDeckOverlay);
            }
        });
    }

    if (hourDeckOverlay) {
        hourDeckOverlay.addEventListener('click', (e) => {
            if (e.target === hourDeckOverlay) {
                if (window.gameAudio) window.gameAudio.playClick();
                closeModal(hourDeckOverlay);
            }
        });
    }

    // 出牌記錄彈窗標籤頁切換 (各角色歷程 / 依回合記錄 / 數字盤)
    const switchDiscardTab = (activeTab) => {
        if (window.gameAudio) window.gameAudio.playClick();
        if (tabDiscardHistory) tabDiscardHistory.classList.toggle('active', activeTab === 'history');
        if (tabDiscardTimeline) tabDiscardTimeline.classList.toggle('active', activeTab === 'timeline');
        if (tabDiscardMatrix) tabDiscardMatrix.classList.toggle('active', activeTab === 'matrix');

        if (contentDiscardHistory) contentDiscardHistory.classList.toggle('active', activeTab === 'history');
        if (contentDiscardTimeline) contentDiscardTimeline.classList.toggle('active', activeTab === 'timeline');
        if (contentDiscardMatrix) contentDiscardMatrix.classList.toggle('active', activeTab === 'matrix');
    };

    if (tabDiscardHistory) {
        tabDiscardHistory.addEventListener('click', () => switchDiscardTab('history'));
    }
    if (tabDiscardTimeline) {
        tabDiscardTimeline.addEventListener('click', () => switchDiscardTab('timeline'));
    }
    if (tabDiscardMatrix) {
        tabDiscardMatrix.addEventListener('click', () => switchDiscardTab('matrix'));
    }

    // 點擊視窗外部也可以關閉 (選用)
    if (colOverlay) {
        colOverlay.addEventListener('click', (e) => {
            if (e.target === colOverlay) {
                closeModal(colOverlay);
            }
        });
    }
});
