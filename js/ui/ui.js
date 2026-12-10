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
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if (modalOpenOrder.length > 0) {
            event.preventDefault();
            closeTopModal();
        }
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
            return '<b>【天使 · 新角色基礎骨架】</b>目前為 5P 天使陣容的基礎佔位角色（無常駐護盾、暫無專屬主動異能），保留下來的 GP 1:1 轉為總分；後續將加入天使專屬技能。';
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

    // 秒針能力按鈕
    const secondsBtn = document.getElementById('seconds-ability-btn');
    const secondsCancelBtn = document.getElementById('seconds-ability-cancel-btn');
    if (secondsBtn) {
        secondsBtn.addEventListener('click', () => {
            if (!globalGameState) return;
            uiState.isSecondHandSelectingTwo = true;
            uiState.selectedCardValue = null;
            uiState.selectedCardValues = [];
            updateUI(globalGameState);
        });
    }
    if (secondsCancelBtn) {
        secondsCancelBtn.addEventListener('click', () => {
            if (!globalGameState) return;
            uiState.isSecondHandSelectingTwo = false;
            uiState.selectedCardValues = [];
            uiState.selectedCardValue = null;
            updateUI(globalGameState);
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
        const nextBtn = document.getElementById('next-step-btn');
        if (!nextBtn) return;
        nextBtn.onclick = () => {
            if (window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.stop === 'function') {
                window.AutoNextRoundTimer.stop();
            }
            if (window.TutorialModeManager && typeof window.TutorialModeManager.clearTutorialPointers === 'function') {
                window.TutorialModeManager.clearTutorialPointers();
            }
            const currentGs = window.globalGameState || globalGameState;
            if (!currentGs) {
                appLogger.log('【UI】遊戲尚未開始，請先點擊「開始遊戲」。');
                return;
            }

            // 若處於「分針能力選擇中」，點擊此按鈕等同於「略過」
            if (currentGs.waitingMinuteHandChoice) {
                appLogger.log("【UI】玩家直接點擊下一回合，視為略過分針能力。");
                if (typeof handleHumanAbilityChoice === 'function') {
                    handleHumanAbilityChoice(currentGs, 'skip');
                }
                
                if (!currentGs.gameEnded) {
                    try {
                        if (typeof window.startRound === 'function') window.startRound(currentGs);
                        else if (typeof startRound === 'function') startRound(currentGs);
                        else appLogger.log("[錯誤] 致命錯誤：找不到 startRound 函式！請按 F12 檢查 game.js 是否有語法錯誤。");
                    } catch (e) {
                        appLogger.log("[錯誤] 執行下一回合時程式崩潰，請按 F12 查看詳細錯誤！");
                        console.error(e);
                    }
                    updateUI(currentGs);
                }
                return; 
            }

            const humanId = getCurrentHumanPlayerId();
            const waitingMinute = currentGs.currentRoundAIChoices !== null;
            const waitingHour = !!currentGs.waitingHourChoice && currentGs.waitingHourChoicePlayerId === humanId;
            const hourSelectionActive = !!currentGs.waitingHourChoice || (Array.isArray(currentGs.hourPickOrder) && currentGs.hourPickOrder.length > 0);
            const waitingAbility = !!currentGs.waitingAbilityChoice && currentGs.waitingAbilityChoicePlayerId === humanId;
            const waitingSecondFinal = !!currentGs.waitingSecondHandFinalChoice && currentGs.waitingSecondHandFinalChoicePlayerId === humanId;
            const playingClash = !!currentGs.isPlayingMinuteClash;

            if (currentGs.isOnlineMatch) {
                if (currentGs.pendingOnlineActionType === 'NEXT_ROUND' && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
                    window.OnlineLobbyClient.sendAction({ type: 'NEXT_ROUND' });
                } else {
                    appLogger.log('【連線】仍在等待玩家或伺服器操作。');
                }
                return;
            }

            if (uiState.isSecondHandSelectingTwo || waitingMinute || waitingHour || hourSelectionActive || waitingAbility || waitingSecondFinal || playingClash) {
                appLogger.log('【UI】仍在等待人類輸入，請先完成當前步驟。');
                updateUI(currentGs);
                return;
            }

            if (!currentGs.gameEnded) {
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
        // 手機版（<= 768px）：全部預設關閉，確保鐘面完全露出，不產生重疊
        // 桌機版：左側抽屜（含遊戲日誌）預設關閉，由玩家按需自行打開；右側「能力與進化」預設打開
        const isMobileScreen = (typeof window !== 'undefined' && window.innerWidth <= 768);
        const leftDrawers = document.querySelectorAll('.hud-drawer-left > details.hud-drawer');
        if (leftDrawers.length > 0) {
            leftDrawers.forEach(d => {
                d.open = false;
            });
        }
        const classicLogDetails = document.getElementById('log-panel-details');
        if (classicLogDetails && isMobileScreen) {
            classicLogDetails.open = false;
        }
        const rightDrawers = document.querySelectorAll('.hud-drawer-right > details.hud-drawer');
        if (rightDrawers.length > 0) {
            rightDrawers.forEach(d => {
                d.open = !isMobileScreen && (d.id === 'evo-panel-details');
            });
        }

        updateUI(globalGameState);
        bindNextStepButton();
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
                    applyStartConfig({
                        selectedMode: '5P',
                        selectedThreePRole: '時針',
                        cfgEnableAbilities: true,
                        cfgTestMode: false,
                        cfgTutorialMode: true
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
            applyStartConfig({
                selectedMode: '5P',
                selectedThreePRole: '時針',
                cfgEnableAbilities: true,
                cfgTestMode: false,
                cfgTutorialMode: true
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

    // 監聽設定頁中的教學模式開關
    const tutorialToggleEl = document.getElementById('tutorial-toggle');
    if (tutorialToggleEl) {
        tutorialToggleEl.checked = window.GAME_CONFIG?.tutorialMode !== false;
        tutorialToggleEl.addEventListener('change', (e) => {
            const isEnabled = e.target.checked;
            window.GAME_CONFIG = window.GAME_CONFIG || {};
            window.GAME_CONFIG.tutorialMode = isEnabled;
            if (typeof GAME_CONFIG !== 'undefined') GAME_CONFIG.tutorialMode = isEnabled;
            appLogger.log(`[System] 教學模式已${isEnabled ? '開啟' : '關閉'}`);
            if (window.TutorialModeManager) {
                if (isEnabled && globalGameState) {
                    window.TutorialModeManager.updateTutorialPointers(globalGameState);
                } else {
                    window.TutorialModeManager.clearTutorialPointers();
                }
            }
        });
    }

    // 監聽設定頁中的特效依序播放開關
    const seqToggleEl = document.getElementById('sequential-effects-toggle');
    if (seqToggleEl) {
        try {
            const savedSeq = localStorage.getItem('eaten_sequential_effects');
            if (savedSeq !== null && window.UI_CONFIG) {
                window.UI_CONFIG.SEQUENTIAL_EFFECTS = (savedSeq === 'true');
            }
        } catch (_) {}

        seqToggleEl.checked = window.UI_CONFIG?.SEQUENTIAL_EFFECTS !== false;
        seqToggleEl.addEventListener('change', (e) => {
            const isEnabled = e.target.checked;
            window.UI_CONFIG = window.UI_CONFIG || {};
            window.UI_CONFIG.SEQUENTIAL_EFFECTS = isEnabled;
            try {
                localStorage.setItem('eaten_sequential_effects', String(isEnabled));
            } catch (_) {}
            appLogger.log(`[System] 特效依序播放已${isEnabled ? '開啟' : '關閉'}`);
        });
    }

    // 監聽設定頁中的畫面震動特效開關 (扣除 GP 時畫面震動)
    const shakeToggleEl = document.getElementById('screen-shake-toggle');
    if (shakeToggleEl) {
        try {
            const savedShake = localStorage.getItem('eaten_screen_shake');
            if (savedShake !== null && window.UI_CONFIG) {
                window.UI_CONFIG.SCREEN_SHAKE = (savedShake === 'true');
            }
        } catch (_) {}

        shakeToggleEl.checked = window.UI_CONFIG?.SCREEN_SHAKE !== false;
        shakeToggleEl.addEventListener('change', (e) => {
            const isEnabled = e.target.checked;
            window.UI_CONFIG = window.UI_CONFIG || {};
            window.UI_CONFIG.SCREEN_SHAKE = isEnabled;
            try {
                localStorage.setItem('eaten_screen_shake', String(isEnabled));
            } catch (_) {}
            appLogger.log(`[System] 扣除 GP 畫面震動特效已${isEnabled ? '開啟' : '關閉'}`);
        });
    }

    // 監聽設定頁中的「減少動態效果（無障礙）」開關
    const reducedMotionToggleEl = document.getElementById('reduced-motion-toggle');
    {
        const applyReducedMotionState = (isEnabled, isExplicitPreference) => {
            window.UI_CONFIG = window.UI_CONFIG || {};
            window.UI_CONFIG.REDUCED_MOTION = !!isEnabled;
            if (document.body && document.body.classList) {
                document.body.classList.toggle('reduced-motion', !!isEnabled);
                document.body.classList.toggle('reduced-motion-disabled', Boolean(isExplicitPreference && !isEnabled));
            }
            if (reducedMotionToggleEl) {
                reducedMotionToggleEl.checked = !!isEnabled;
            }
        };

        let reducedEnabled = false;
        let hasSavedReducedPref = false;
        let reducedMql = null;
        try {
            const savedReduced = localStorage.getItem('eaten_reduced_motion');
            if (savedReduced !== null) {
                hasSavedReducedPref = true;
                reducedEnabled = (savedReduced === 'true');
            } else if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
                reducedMql = window.matchMedia('(prefers-reduced-motion: reduce)');
                reducedEnabled = !!(reducedMql && reducedMql.matches);
            }
        } catch (_) {}

        applyReducedMotionState(reducedEnabled, hasSavedReducedPref);

        if (reducedMql && typeof reducedMql.addEventListener === 'function') {
            reducedMql.addEventListener('change', (evt) => {
                let savedNow = null;
                try { savedNow = localStorage.getItem('eaten_reduced_motion'); } catch (_) {}
                if (savedNow === null) {
                    applyReducedMotionState(!!evt.matches, false);
                }
            });
        }

        if (reducedMotionToggleEl) {
            reducedMotionToggleEl.addEventListener('change', (e) => {
                const isEnabled = !!e.target.checked;
                applyReducedMotionState(isEnabled, true);
                try {
                    localStorage.setItem('eaten_reduced_motion', String(isEnabled));
                } catch (_) {}
                appLogger.log(`[System] 減少動態效果（無障礙）已${isEnabled ? '開啟' : '關閉'}`);
            });
        }
    }

    // 監聽設定頁中的「色盲模式（幾何剪影與高對比角標）」開關（預設關閉，僅開啟時生效）
    const colorblindModeToggleEl = document.getElementById('colorblind-mode-toggle');
    {
        let colorblindEnabled = false;
        try {
            const savedColorblind = localStorage.getItem('eaten_colorblind_mode');
            if (savedColorblind !== null) {
                colorblindEnabled = (savedColorblind === 'true');
            }
        } catch (_) {}
        if (window.GAME_CONFIG) {
            window.GAME_CONFIG.colorblindMode = colorblindEnabled;
        }
        if (document.body) {
            document.body.classList.toggle('colorblind-mode', colorblindEnabled);
        }
        if (window.ModernBoard && typeof window.ModernBoard.setColorblindMode === 'function') {
            window.ModernBoard.setColorblindMode(colorblindEnabled);
        }
        if (colorblindModeToggleEl) {
            colorblindModeToggleEl.checked = colorblindEnabled;
            colorblindModeToggleEl.addEventListener('change', (e) => {
                const isEnabled = e.target.checked;
                if (window.GAME_CONFIG) {
                    window.GAME_CONFIG.colorblindMode = isEnabled;
                }
                if (document.body) {
                    document.body.classList.toggle('colorblind-mode', isEnabled);
                }
                if (window.ModernBoard && typeof window.ModernBoard.setColorblindMode === 'function') {
                    window.ModernBoard.setColorblindMode(isEnabled);
                }
                try {
                    localStorage.setItem('eaten_colorblind_mode', String(isEnabled));
                } catch (_) {}
                appLogger.log(`[System] 色盲模式已${isEnabled ? '開啟' : '關閉'}`);
            });
        }
    }

    // 監聽設定頁中的「逾時自動代打（45 秒防卡關）」開關（預設關閉）
    const autoPlayTimeoutEl = document.getElementById('auto-play-timeout-toggle');
    {
        let autoTimeoutEnabled = false;
        try {
            const savedAutoTimeout = localStorage.getItem('eaten_auto_play_timeout');
            if (savedAutoTimeout !== null) {
                autoTimeoutEnabled = (savedAutoTimeout === 'true');
            }
        } catch (_) {}
        window.UI_CONFIG = window.UI_CONFIG || {};
        window.UI_CONFIG.AUTO_PLAY_TIMEOUT = autoTimeoutEnabled;
        if (autoPlayTimeoutEl) {
            autoPlayTimeoutEl.checked = autoTimeoutEnabled;
            autoPlayTimeoutEl.addEventListener('change', (e) => {
                const isEnabled = e.target.checked;
                window.UI_CONFIG = window.UI_CONFIG || {};
                window.UI_CONFIG.AUTO_PLAY_TIMEOUT = isEnabled;
                try {
                    localStorage.setItem('eaten_auto_play_timeout', String(isEnabled));
                } catch (_) {}
                if (!isEnabled && window.HumanTurnTimeoutGuard) {
                    window.HumanTurnTimeoutGuard.clear();
                } else if (isEnabled && window.HumanTurnTimeoutGuard && window.globalGameState) {
                    window.HumanTurnTimeoutGuard.sync(window.globalGameState);
                }
                appLogger.log(`[System] 逾時自動代打（45 秒防卡關）已${isEnabled ? '開啟' : '關閉'}`);
            });
        }
    }

    // 監聽設定頁中的扇形手牌列開關（僅現代 PixiJS 版桌機適用）
    const fanHandToggleEl = document.getElementById('fan-hand-toggle');
    if (fanHandToggleEl) {
        try {
            const savedFanHand = localStorage.getItem('eaten_fan_hand_layout');
            if (savedFanHand !== null && window.UI_CONFIG) {
                window.UI_CONFIG.FAN_HAND_LAYOUT = (savedFanHand === 'true');
            }
        } catch (_) {}

        fanHandToggleEl.checked = window.UI_CONFIG?.FAN_HAND_LAYOUT !== false;
        fanHandToggleEl.addEventListener('change', (e) => {
            const isEnabled = e.target.checked;
            window.UI_CONFIG = window.UI_CONFIG || {};
            window.UI_CONFIG.FAN_HAND_LAYOUT = isEnabled;
            try {
                localStorage.setItem('eaten_fan_hand_layout', String(isEnabled));
            } catch (_) {}
            appLogger.log(`[System] 扇形手牌列已${isEnabled ? '開啟' : '關閉'}`);
            if (typeof window.applyHandFanLayout === 'function') {
                window.applyHandFanLayout(document.getElementById('human-hand'));
            }
        });
    }

    if (gameModeCloseBtn && gameModeOverlay) {
        gameModeCloseBtn.addEventListener('click', () => closeModal(gameModeOverlay));
    }

    // ✅ 綁定「選擇角色」視窗的關閉按鈕事件
    const roleCloseBtn = document.getElementById('role-choice-close-btn');
    const roleOverlayEl = document.getElementById('role-choice-overlay');

    if (roleCloseBtn && roleOverlayEl) {
        roleCloseBtn.addEventListener('click', () => {
            closeModal(roleOverlayEl);
        });
    }

    // 分針能力按鈕
    const btnMinCCW = document.getElementById('btn-minute-ccw');
    const btnMinCW = document.getElementById('btn-minute-cw');
    const btnMinSkip = document.getElementById('btn-minute-skip');
    if (btnMinCCW) btnMinCCW.addEventListener('click', () => { if (globalGameState) handleHumanAbilityChoice(globalGameState, 'ccw'); });
    if (btnMinCW) btnMinCW.addEventListener('click', () => { if (globalGameState) handleHumanAbilityChoice(globalGameState, 'cw'); });
    if (btnMinSkip) btnMinSkip.addEventListener('click', () => { if (globalGameState) handleHumanAbilityChoice(globalGameState, 'skip'); });

    // 時之惡能力按鈕
    const btnSinActivate = document.getElementById('btn-sin-activate');
    if (btnSinActivate) {
        btnSinActivate.addEventListener('click', () => {
            if (!globalGameState) return;
            const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'sin';
            if (typeof activateSinAbility === 'function') {
                const success = activateSinAbility(globalGameState, humanId);
                if (success) updateUI(globalGameState);
            }
        });
    }

    // ✅ 新增：日誌速度滑桿控制
    const speedSlider = document.getElementById('log-speed-slider');
    const speedValDisplay = document.getElementById('log-speed-value');

    if (speedSlider && speedValDisplay) {
        // 初始化滑桿位置
        speedSlider.value = currentLogSpeed;

        // 更新顯示文字輔助函式
        const updateSpeedText = (val) => {
            val = Number(val);
            let text = `${val} ms`;
            if (val === 0) text = "✦ 瞬間 (0ms)";
            else if (val <= 100) text = "▶▶ 極快";
            else if (val <= 300) text = "▶ 一般";
            else text = "⧖ 慢速閱讀";
            speedValDisplay.textContent = `${text} (${val}ms)`;

            // 如果滑桿被拖動，取消目前的略過狀態，改用新速度
            isSkippingLogs = false;
            currentLogSpeed = val;
        };

        // 初始化文字
        updateSpeedText(currentLogSpeed);

        // 監聽滑動
        speedSlider.addEventListener('input', (e) => {
            updateSpeedText(e.target.value);
        });


        // 語言切換監聽 (i18n)
        const langRadios = document.querySelectorAll('input[name="ui-lang"]');
        if (langRadios.length > 0 && window.i18n) {
            const currentLang = window.i18n.currentLang || 'zh-TW';
            langRadios.forEach(radio => {
                if (radio.value === currentLang) radio.checked = true;
                radio.addEventListener('change', (e) => {
                    if (e.target.checked && window.i18n) {
                        window.i18n.setLanguage(e.target.value);
                    }
                });
            });
        }

        // 設定頁子分頁與「已加入特效展示」即時預覽
        const settingsSubtabBtns = document.querySelectorAll('.settings-subtab-btn');
        const settingsPanelGeneral = document.getElementById('settings-panel-general');
        const settingsPanelFx = document.getElementById('settings-panel-fx-showcase');
        const evolveCanvas = document.getElementById('fx-preview-evolve-canvas');
        let evolvePreviewTimer = null;
        let evolveSparkImg = null;
        let evolveDemonImg = null;
        let evolveHourImg = null;

        function ensureEvolvePreviewImages() {
            const b64 = window.ROLE_SOUL_BASE64 || {};
            if (!evolveDemonImg) {
                evolveDemonImg = new Image();
                evolveDemonImg.src = b64.demon || 'assets/soul_demon.png';
            }
            if (!evolveHourImg) {
                evolveHourImg = new Image();
                evolveHourImg.src = b64.hour || 'assets/soul_hour.png';
            }
            if (!evolveSparkImg) {
                evolveSparkImg = new Image();
                evolveSparkImg.src = (typeof window !== 'undefined' && window.HIT_SPARK_BASE64)
                    || 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAAgCAYAAAD9qabkAAAH6klEQVR4AezdTZIkRxEF4B6WsIQNBhsMHQHWcACuwRE4BUfgGhwA1nAEYWzAtJGW0nbUX5uezDsUkRn5Uz3VqhzTG4947v48Mio8Kns0ZvOTp+vXtQPXDjzsDlwXwMN+9NeDXzvw9HRdANcpuHbggXfgugAe+MPf8+j/+NfnH5ewR3M2Z6lu9c3qPXqc578uALvwjvC/L7/+uIRbPUoa7I+//+zDEhJ35jqiuVS3+hJ/5hp+rFrXBXDgk00jHpCYTk2tX//iZx+WkLhp4ZXANFMabCX8KXHJW4tf89OJ5lps/ImXG+6y/R24LoD+vnTZNFdsGjHz2G7yTjKaqbUmk7jkrcUv+TVQmqkXp0aPxyWPhvkeyKUzyuUf+fBy12LE7cVf//b3j3tz7yXvugAmP4kc9jQYm1TjAJdY4yOIDu2eTvw9X3KWYnp54TSOBsq8Zz//7xc9+hVHg9YrcmIiR+5S6JpfrhhaxmfjL3/+04ezNd9KL3Xe9QXgcEMeptoRX2Nmx7Q0FNScj8+/6txYDMgx34vk0xpp9BoweXKSWzn8GjSMxlmL68X0aomjuaYXv1g5mW+xctt4Wj2+jTtj/t7eCm5yAfQOwd7NbbXMAwccMmfVYfHGR7Gk9f+vvnkl/3wffP9KqL7cVwEbJzSWUhzs1t9eCmsabf7R+dF6GrX3XLPrGuXiac/q7I17b28FUxfAloMs9ughqJtPiyaONQ/ScJmziRF/FGtabbO5EOSkbtaT+aylIXc2vsY56HVuTIum8Ro0SU9jLa/6e7Vo0q5xtxq/VZ3R+t/TW8DUBTB7gHzwYkcbs5enSftXP//pKwkNVwkXghixld8zbjXaOU2Hmq1Qv86Ne7n4PVjTcvjXYvbUlUOXvvES2otxKbb6aPf2NDH8GS/ZkQZ+VqOnP9vY9/4WUJ9t6gKQkCY0DjRcHYvJ/Ezr4NH+8Pyr1qw1xJg/h7z8b7LMcXuhZnKNaarPho/FO/jqh2PlsbOgvZSjxpKWQ97Lx9FeytUc8kcxNJb8yRvF4NVI3FYrf2vOmfHvqbFnn3v6AiDoADjoAa6OzW8NDaZmPczGvnn5blnf89NXi1WXDd7igKrR1lW/x+EvXDuwtAObLgBCbZO1czG3hpqaEFwGLO7WdemrA+qagzHO+C3gIlIzTW+Mq7Xjq9xbjj91/SNvGmfskx8X4AytW2psvgCymBx4hy/cLT50mu3hTr1qxVkL4OXgjLdCnvylPM/v4lHPn0XIcehYXM2lha/c0XFbv+qppWbl3nr8qet7U3rrZ671/LgAlbuHcbuGzReAw0WkPeS4W3/oakLWoGYLjdFyZ83VTZMbR9dzg0PH3nINqdnWD89aA3vh2oG1Hdh8AfjWWxM90+8wO+wan65vW5xxBU7jJU4OrsbMjuXJTzxNME+T2wf1rCe+ejmEk0OLpvFWyA1qbq9+/FlH5ntt6tLbqrEnp61BI2h9bzV/D6/xR/Zi8wXg0I8K1kM/itnD57CrrZHU0XgVONpi2DOQBlDnn//+z5PadNWqdYxxf/jdb19ixOHEHoHDTyuIlnVFn88YF38uqcrFt8XSBnpb8sTKOVo/OrSMt8L+wda8xGv+I6/x8iF692g3XwB5CIcOzNngjA+dZoUGzFyjqeVSADyL4zM/AzQd/qB3CD0rv3rqA878CGhArybd1DQOZrnEj6y6mgZGMbN8b00zuak9ev4ZDTHywXgPjjS/evLB+B7QW8PmC8ABcdB7YjgfuhjjsxBNDd6rjYuPVV/OkfouHTqtBk69HNL4M1dXTPg6Drdk5fPHGo+QmiN/5a1jTVOz+HsGLNT8M8bWu6Y7E3PGWkYa9/6NPVr3Xn7TBdA7RJqhLe6giW35I3OamjIa6oJvapwxK0bs0fo06FXQxLNe99V2YMV89ptfMi8Q8zL47rd2/h2926gJteZusQOJ1nAg/Qepa5fDDxI2Eta7VuPev7E3PvJq+PQF4NBvOchbYldX+RyQ+mzwTL/8lzmbuqz5S8DO31oNc1Ia34UDaUIcX4X6yan82liO3FGcmlD9Dned1zEtmpUbjTXIkpY8fmjXwDeCeNoj/x6e5p68s3J+DG8L0xfA7AE6a3OrTj3A1hHgxWXOmgftPPwWSyN1kqfxM45tOTly499jaYzyaEP8mqsX3+OSs8fSU6vX/Hx7NGsO7aXGji+25va4+PloZ77Xpuljq06Pq/5POR7Vnr4ARgJvwdeDXuvh28ar/rPG6jjc0Gq23/xiQE4bu2WefFptXnx4B5uFypsnt+X5lqBRqm6NjRYLPV/ljGnRNJ6BWDm9WD48C8ZBOw9Pa+RLzKzNjwgs1Lx2Xn33On4XF8A9bF4Ou6YKsq7MWVxijY8gOtHtafW+icUlJxq4LdAwGmdLTi+WBq2eb4mTI3cpZsZHg9ZM7CPGXBfAhk9dM1VosvyhY+U3SK6GRlctWEsQA8lbi1/yaxwNBKO4kQ8PNEa5a7xcGmtxI79cGiP/xT9d/zDIkUNwRpPN1k8tzV0hv84Thz8DGgg0E7SafOqHFwN4CL/X0qAHI43WZw5yRzln8vf+s//Ss15vAEu7c4e+NPjI3mrJmgk0Vgt/dyCcGDhzHfQgNVqrVuXEAv7C8g5cF8Dy/lzeZgc01hKa8FOnS3Wr79SiE2Lv8Q//8ljXBZCduOy1Aw+4A9cF8IAf+vXIj7MDa0/6LQAAAP//JCjqOQAAAAZJREFUAwBIUmibTQNKAQAAAABJRU5ErkJggg==';
            }
        }

        function drawTokenOnPreview(ctx, img, size) {
            if (!img || !img.complete || !img.naturalWidth) return;
            const half = size / 2;
            ctx.drawImage(img, 60 - half, 60 - half, size, size);
        }

        function playEvolveShowcasePreview() {
            if (!evolveCanvas) return;
            ensureEvolvePreviewImages();
            const ctx = evolveCanvas.getContext('2d');
            if (!ctx) return;
            if (evolvePreviewTimer) {
                cancelAnimationFrame(evolvePreviewTimer);
                evolvePreviewTimer = null;
            }

            const startTime = performance.now();
            const preDelayMs = 260;
            const frameDurationMs = 55;
            const totalFrames = 7;

            const renderFrame = (now) => {
                const elapsed = now - startTime;
                ctx.clearRect(0, 0, 120, 120);

                if (elapsed < preDelayMs) {
                    drawTokenOnPreview(ctx, evolveDemonImg, 44);
                } else {
                    drawTokenOnPreview(ctx, evolveHourImg, 62);
                    const frameIdx = Math.floor((elapsed - preDelayMs) / frameDurationMs);
                    if (frameIdx < totalFrames && evolveSparkImg && evolveSparkImg.complete && evolveSparkImg.naturalWidth >= 224) {
                        ctx.save();
                        ctx.globalCompositeOperation = 'lighter';
                        ctx.imageSmoothingEnabled = false;
                        ctx.drawImage(evolveSparkImg, frameIdx * 32, 0, 32, 32, 60 - 31, 60 - 31, 62, 62);
                        ctx.restore();
                    }
                }

                if (elapsed < preDelayMs + totalFrames * frameDurationMs + 350) {
                    evolvePreviewTimer = requestAnimationFrame(renderFrame);
                } else {
                    ctx.clearRect(0, 0, 120, 120);
                    drawTokenOnPreview(ctx, evolveHourImg, 62);
                    evolvePreviewTimer = null;
                }
            };
            evolvePreviewTimer = requestAnimationFrame(renderFrame);
        }

        if (settingsSubtabBtns.length > 0 && settingsPanelGeneral && settingsPanelFx) {
            settingsSubtabBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    const target = btn.getAttribute('data-settings-tab');
                    settingsSubtabBtns.forEach(b => {
                        const isMatch = b === btn;
                        b.classList.toggle('active', isMatch);
                        b.setAttribute('aria-selected', isMatch ? 'true' : 'false');
                    });
                    const showFx = target === 'fx-showcase';
                    settingsPanelGeneral.classList.toggle('active', !showFx);
                    settingsPanelFx.classList.toggle('active', showFx);
                    if (showFx) {
                        playEvolveShowcasePreview();
                    }
                });
            });
        }

        // 簡明 / 詳細遊戲規則切換與分頁控制
        const rulesBasicView = document.getElementById('rules-basic-view');
        const rulesDetailedView = document.getElementById('rules-detailed-view');
        const openDetailedRulesBtn = document.getElementById('open-detailed-rules-btn');
        const backBasicRulesBtn = document.getElementById('back-basic-rules-btn');
        const rulesTabBtns = document.querySelectorAll('[data-rules-tab]');
        const rulesContentEl = document.getElementById('rules-content');

        if (rulesTabBtns.length > 0) {
            rulesTabBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    const target = btn.getAttribute('data-rules-tab');
                    rulesTabBtns.forEach(b => {
                        const isMatch = b === btn;
                        b.classList.toggle('active', isMatch);
                        b.setAttribute('aria-selected', isMatch ? 'true' : 'false');
                    });
                    document.querySelectorAll('.rules-subpanel').forEach(panel => {
                        panel.classList.toggle('active', panel.id === `rules-panel-${target}`);
                    });
                });
            });
        }

        // 未完成遊戲存檔碼（匯出 / 匯入）
        const exportSaveBtn = document.getElementById('export-save-code-btn');
        const exportSaveStatus = document.getElementById('export-save-code-status');
        const exportSaveOut = document.getElementById('export-save-code-output');
        if (exportSaveBtn) {
            exportSaveBtn.addEventListener('click', async () => {
                if (!window.SaveCodeManager) return;
                const res = window.SaveCodeManager.exportSaveCode(globalGameState);
                if (!res.ok) {
                    if (exportSaveStatus) {
                        exportSaveStatus.style.color = '#ff6b6b';
                        exportSaveStatus.textContent = res.error;
                    }
                    if (exportSaveOut) exportSaveOut.style.display = 'none';
                    return;
                }
                if (exportSaveOut) {
                    exportSaveOut.value = res.code;
                    exportSaveOut.style.display = 'block';
                    exportSaveOut.focus();
                    exportSaveOut.select();
                }
                let copied = false;
                try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                        await navigator.clipboard.writeText(res.code);
                        copied = true;
                    }
                } catch (_) {}
                if (exportSaveStatus) {
                    exportSaveStatus.style.color = '#7bed9f';
                    exportSaveStatus.textContent = copied ? '已匯出並複製到剪貼簿！' : '已匯出存檔碼（請手動全選複製）';
                }
            });
        }

        const importSaveInput = document.getElementById('import-save-code-input');
        const importSaveBtn = document.getElementById('import-save-code-btn');
        const importSaveStatus = document.getElementById('import-save-code-status');
        if (importSaveInput && importSaveStatus) {
            importSaveInput.addEventListener('input', () => {
                const raw = importSaveInput.value.trim();
                if (!raw) {
                    importSaveStatus.textContent = '';
                    return;
                }
                if (!window.SaveCodeManager) return;
                const parsed = window.SaveCodeManager.parseSaveCode(raw);
                if (!parsed.ok) {
                    importSaveStatus.style.color = '#ff6b6b';
                    importSaveStatus.textContent = parsed.error;
                } else {
                    const s = parsed.summary;
                    importSaveStatus.style.color = '#7ef9ff';
                    importSaveStatus.textContent = `✓ 有效存檔：${s.gameMode} · 第 ${s.gameRound} 局 第 ${s.roundMarker} 回合 · ${s.humanName} (${s.humanScore} 分)`;
                }
            });
        }
        if (importSaveBtn && importSaveInput) {
            importSaveBtn.addEventListener('click', () => {
                if (!window.SaveCodeManager) return;
                const res = window.SaveCodeManager.importSaveCode(importSaveInput.value);
                if (!res.ok) {
                    if (importSaveStatus) {
                        importSaveStatus.style.color = '#ff6b6b';
                        importSaveStatus.textContent = res.error;
                    }
                    return;
                }
                globalGameState = res.gameState;
                uiTrackedGameRound = res.gameState.gameRound || 1;
                uiTokenMemory = {};
                trackedEnteredClockPlayerIds.clear();
                uiState.selectedCardValue = null;
                uiState.selectedCardValues = [];
                uiState.isSecondHandSelectingTwo = false;

                if (gameModeOverlay) closeModal(gameModeOverlay);
                const roleModal = document.getElementById('role-choice-overlay');
                if (roleModal) closeModal(roleModal);
                const introOverlay = document.getElementById('modern-intro-overlay');
                if (introOverlay) {
                    introOverlay.classList.add('is-leaving');
                    introOverlay.style.display = 'none';
                }
                const gameTabBtn = document.querySelector('.tab-btn[data-target="game-content"]');
                if (gameTabBtn) gameTabBtn.click();

                resetMinuteHistory(globalGameState);
                resetRightPanels(globalGameState);
                updateUI(globalGameState);
                appLogger.log(`✦【讀檔成功】已還原 ${res.summary.gameMode} 第 ${res.summary.gameRound} 局 第 ${res.summary.roundMarker} 回合！`);
            });
        }

        const replayEvolveBtn = document.getElementById('fx-replay-evolve-btn');
        if (replayEvolveBtn) {
            replayEvolveBtn.addEventListener('click', () => playEvolveShowcasePreview());
        }

        const replayShakeBtn = document.getElementById('fx-replay-shake-btn');
        const shakeTokenEl = document.getElementById('fx-preview-shake-token');
        const shakeStageEl = document.getElementById('fx-preview-shake-stage');
        if (replayShakeBtn && shakeTokenEl && shakeStageEl) {
            replayShakeBtn.addEventListener('click', () => {
                if (typeof gsap !== 'undefined') {
                    gsap.killTweensOf(shakeTokenEl);
                    gsap.killTweensOf(shakeStageEl);
                    gsap.timeline()
                        .to(shakeTokenEl, { x: 9, duration: 0.045, yoyo: true, repeat: 5 })
                        .to(shakeTokenEl, { x: 0, duration: 0.05 });
                    gsap.timeline()
                        .to(shakeStageEl, { x: -4, duration: 0.05, yoyo: true, repeat: 3 })
                        .to(shakeStageEl, { x: 0, duration: 0.05 });
                }
            });
        }

        const replayFloatBtn = document.getElementById('fx-replay-float-btn');
        const floatStageEl = document.getElementById('fx-preview-float-stage');
        if (replayFloatBtn && floatStageEl) {
            replayFloatBtn.addEventListener('click', () => {
                const samples = [
                    { text: '⛨ 護盾抵免!', color: '#4cd137', dx: -22, dy: -10 },
                    { text: '-1 GP', color: '#ff4757', dx: 18, dy: -22 },
                    { text: '+2 MP', color: '#a29bfe', dx: 0, dy: -34 }
                ];
                samples.forEach((s, idx) => {
                    setTimeout(() => {
                        const el = document.createElement('div');
                        el.className = 'fx-preview-float-item';
                        el.textContent = s.text;
                        el.style.color = s.color;
                        el.style.left = `calc(50% + ${s.dx}px)`;
                        el.style.top = `calc(50% + ${s.dy}px)`;
                        el.style.transform = 'translateX(-50%)';
                        floatStageEl.appendChild(el);
                        setTimeout(() => el.remove(), 1350);
                    }, idx * 140);
                });
            });
        }

        // 新增：手牌排序設定監聽
        const handSortRadios = document.querySelectorAll('input[name="hand-sort"]');
        if (handSortRadios.length > 0) {
            // 1. 初始化選取狀態
            const currentSort = window.UI_CONFIG?.HAND_SORT_ORDER || 'asc';
            handSortRadios.forEach(radio => {
                if (radio.value === currentSort) radio.checked = true;

                // 2. 監聽變更
                radio.addEventListener('change', (e) => {
                    if (e.target.checked) {
                        // 更新設定
                        if (window.UI_CONFIG) window.UI_CONFIG.HAND_SORT_ORDER = e.target.value;

                        appLogger.log(`[UI] 手牌排序已切換為: ${e.target.value}`);

                        // 如果遊戲正在進行中，立即刷新 UI 以套用新排序
                        if (globalGameState) {
                            updateUI(globalGameState);
                        }
                    }
                });
            });
        }

        // AI 對戰難度設定監聽
        const aiDiffRadios = document.querySelectorAll('input[name="ai-difficulty"]');
        if (aiDiffRadios.length > 0) {
            let savedDiff = null;
            try {
                savedDiff = localStorage.getItem('eaten_ai_difficulty');
            } catch (_) {}
            const currentDiff = savedDiff || window.GAME_CONFIG?.aiDifficulty || 'normal';
            if (window.GAME_CONFIG) window.GAME_CONFIG.aiDifficulty = currentDiff;
            if (typeof GAME_CONFIG !== 'undefined') GAME_CONFIG.aiDifficulty = currentDiff;

            aiDiffRadios.forEach(radio => {
                if (radio.value === currentDiff) radio.checked = true;

                radio.addEventListener('change', (e) => {
                    if (e.target.checked) {
                        const newDiff = e.target.value;
                        if (window.GAME_CONFIG) window.GAME_CONFIG.aiDifficulty = newDiff;
                        if (typeof GAME_CONFIG !== 'undefined') GAME_CONFIG.aiDifficulty = newDiff;
                        try {
                            localStorage.setItem('eaten_ai_difficulty', newDiff);
                        } catch (_) {}
                        appLogger.log(`[AI] 對戰難度已切換為: ${newDiff === 'easy' ? '簡單 (原始基礎行為)' : '一般 (新改良演算法)'}`);
                    }
                });
            });
        }
    }

    // ✅ 日誌保留量滑桿控制
    const retentionSlider = document.getElementById('log-retention-slider');
    const retentionValDisplay = document.getElementById('log-retention-value');

    if (retentionSlider && retentionValDisplay) {
        retentionSlider.value = currentLogRetentionLimit;

        const updateRetentionText = (val) => {
            const parsed = Math.max(1, Number(val));
            currentLogRetentionLimit = parsed;
            retentionValDisplay.textContent = `${parsed} 則`;
            enforceLogRetention(document.getElementById('log-list'));
        };

        updateRetentionText(currentLogRetentionLimit);

        retentionSlider.addEventListener('input', (e) => {
            updateRetentionText(e.target.value);
        });
    }

    // --- 獨立的音量拉桿邏輯 (Add) ---
    // 1. BGM 音量
    const bgmVolSlider = document.getElementById('bgm-volume-slider');
    const bgmVolDisplay = document.getElementById('bgm-volume-value');
    if (bgmVolSlider && bgmVolDisplay && window.gameAudio) {
        bgmVolSlider.addEventListener('input', (e) => {
            const val = e.target.value;
            bgmVolDisplay.textContent = `${val}%`;
            window.gameAudio.setBGMVolume(val / 100);
        });
    }

    // 2. SFX 音量
    const sfxVolSlider = document.getElementById('sfx-volume-slider');
    const sfxVolDisplay = document.getElementById('sfx-volume-value');
    if (sfxVolSlider && sfxVolDisplay && window.gameAudio) {
        sfxVolSlider.addEventListener('input', (e) => {
            const val = e.target.value;
            sfxVolDisplay.textContent = `${val}%`;
            window.gameAudio.setSFXVolume(val / 100);
        });
    }

    // --- 音效與音樂控制 (Header 靜音開關與設定頁 Checkbox 同步) ---
    const bgmToggle = document.getElementById('bgm-toggle');
    const sfxToggle = document.getElementById('sfx-toggle');
    const headerMuteBtn = document.getElementById('header-mute-btn');

    function isAllMuted() {
        if (!window.gameAudio) return false;
        return window.gameAudio.isBGMMuted && window.gameAudio.isSFXMuted;
    }

    function syncAudioUI() {
        if (!window.gameAudio) return;
        const bgmMuted = window.gameAudio.isBGMMuted;
        const sfxMuted = window.gameAudio.isSFXMuted;
        const allMuted = bgmMuted && sfxMuted;

        // 同步設定頁 Checkbox
        if (bgmToggle) bgmToggle.checked = !bgmMuted;
        if (sfxToggle) sfxToggle.checked = !sfxMuted;

        // 同步 Header 靜音按鈕
        if (headerMuteBtn) {
            headerMuteBtn.classList.toggle('is-muted', allMuted);
            headerMuteBtn.setAttribute('aria-pressed', allMuted.toString());
            headerMuteBtn.title = allMuted
                ? '聲音：已關閉（點擊開啟）'
                : '聲音：開啟中（點擊靜音）';
            const icon = headerMuteBtn.querySelector('.audio-icon');
            if (icon) icon.textContent = allMuted ? 'volume_off' : 'volume_up';
            const state = headerMuteBtn.querySelector('.audio-state');
            if (state) state.textContent = allMuted ? '關' : '開';
        }
    }

    if (window.gameAudio) {
        // 初始化狀態
        syncAudioUI();

        // 1. 設定頁背景音樂 (BGM) 開關
        if (bgmToggle) {
            bgmToggle.addEventListener('change', (e) => {
                const isEnabled = e.target.checked;
                window.gameAudio.setBGMMuted(!isEnabled);
                syncAudioUI();
                appLogger.log(`[System] 背景音樂已${isEnabled ? '開啟' : '關閉'}`);
            });
        }

        // 2. 設定頁音效 (SFX) 開關
        if (sfxToggle) {
            sfxToggle.addEventListener('change', (e) => {
                const isEnabled = e.target.checked;
                window.gameAudio.setSFXMuted(!isEnabled);
                syncAudioUI();
                appLogger.log(`[System] 音效已${isEnabled ? '開啟' : '關閉'}`);
            });
        }

        // 3. Header 靜音快捷按鈕
        if (headerMuteBtn) {
            headerMuteBtn.addEventListener('click', () => {
                const shouldMute = !isAllMuted();
                window.gameAudio.setBGMMuted(shouldMute);
                window.gameAudio.setSFXMuted(shouldMute);
                syncAudioUI();
                appLogger.log(`[System] 聲音已${shouldMute ? '關閉（靜音）' : '開啟'}`);
            });
        }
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
            // 新增：點擊按鈕關閉時，切換回主遊戲 BGM
            if (window.gameAudio && typeof window.gameAudio.switchBGM === 'function') {
                window.gameAudio.switchBGM('main');
            }
        });
    }

    // 點擊視窗外部也可以關閉故事
    if (storyOverlay) {
        storyOverlay.addEventListener('click', (e) => {
            if (e.target === storyOverlay) {
                closeModal(storyOverlay);
                // 新增：點擊視窗外部關閉時，切換回主遊戲 BGM
                if (window.gameAudio && typeof window.gameAudio.switchBGM === 'function') {
                    window.gameAudio.switchBGM('main');
                }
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

// --- 處理數值變動漂浮文字 (MP / 齒輪 / 護盾) ---
const lastSpawnOffsets = new Map(); // 記錄各目標最近一次浮字時間與垂直/水平偏移，防止短時間內同一目標的文字重疊



// ----------------------------------------
// 自訂字型上傳與即時反映模組
// ----------------------------------------

function initCustomFontUploader() {
    const uploadBtn = document.getElementById('font-upload-btn');
    const uploadInput = document.getElementById('font-upload-input');
    const resetBtn = document.getElementById('font-reset-btn');
    const statusEl = document.getElementById('font-upload-status');

    if (!uploadInput) return;

    const FONT_NAME = 'CustomGameFont';
    const STYLE_ID = 'custom-font-style-sheet';
    const STORAGE_KEY = 'eaten_custom_font';

    const injectCustomFontStyle = () => {
        let styleEl = document.getElementById(STYLE_ID);
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = STYLE_ID;
            document.head.appendChild(styleEl);
        }
        styleEl.textContent = `
            body, button, input, select, textarea, .tab-btn, .modal-content, .drawer, .card-name, .game-header, .hud-title, .status-bar, .score-container, .role-badge, .log-item, .player-name, .story-text, .tutorial-pointer-bubble, #font-preview-box {
                font-family: '${FONT_NAME}', 'Noto Sans TC', Inter, -apple-system, sans-serif !important;
            }
        `;
        document.documentElement.style.setProperty('--font-main', `'${FONT_NAME}', sans-serif`);
    };

    const removeCustomFontStyle = () => {
        const styleEl = document.getElementById(STYLE_ID);
        if (styleEl) styleEl.remove();
        document.documentElement.style.removeProperty('--font-main');
    };

    const applyFontBuffer = async (buffer, fontFileName, saveToStorage = false) => {
        try {
            const fontFace = new FontFace(FONT_NAME, buffer);
            const loadedFace = await fontFace.load();
            document.fonts.add(loadedFace);
            injectCustomFontStyle();

            if (statusEl) {
                statusEl.textContent = window.i18n
                    ? window.i18n.t('ui.settings.custom_font_status_applied', { name: fontFileName })
                    : `已即時套用字型：${fontFileName}`;
                statusEl.style.color = '#4cd137';
            }
            if (resetBtn) resetBtn.style.display = 'inline-block';

            if (saveToStorage) {
                try {
                    // 若小於 3MB 則快取至 localStorage
                    if (buffer.byteLength < 3 * 1024 * 1024) {
                        let binary = '';
                        const bytes = new Uint8Array(buffer);
                        const len = bytes.byteLength;
                        for (let i = 0; i < len; i++) {
                            binary += String.fromCharCode(bytes[i]);
                        }
                        const base64 = btoa(binary);
                        localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: fontFileName, data: base64 }));
                    }
                } catch (_) {
                    // 若超過配額則略過快取，僅在當前頁面即時套用
                }
            }
        } catch (err) {
            console.error('[Font] 套用自訂字型失敗：', err);
            if (statusEl) {
                statusEl.textContent = window.i18n
                    ? window.i18n.t('ui.settings.custom_font_status_error')
                    : '✕ 字型載入失敗，請確認檔案格式';
                statusEl.style.color = '#ff6b6b';
            }
        }
    };

    // 嘗試從 localStorage 恢復自訂字型
    try {
        const cached = localStorage.getItem(STORAGE_KEY);
        if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed && parsed.data && parsed.name) {
                const binaryStr = atob(parsed.data);
                const len = binaryStr.length;
                const bytes = new Uint8Array(len);
                for (let i = 0; i < len; i++) {
                    bytes[i] = binaryStr.charCodeAt(i);
                }
                applyFontBuffer(bytes.buffer, parsed.name, false);
            }
        }
    } catch (_) {}

    if (uploadBtn) {
        uploadBtn.addEventListener('click', () => {
            uploadInput.click();
        });
    }

    uploadInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const buffer = event.target.result;
            applyFontBuffer(buffer, file.name, true);
        };
        reader.readAsArrayBuffer(file);
    });

    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            removeCustomFontStyle();
            try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
            uploadInput.value = '';
            resetBtn.style.display = 'none';
            if (statusEl) {
                statusEl.textContent = window.i18n
                    ? window.i18n.t('ui.settings.custom_font_status_default')
                    : '使用預設字型';
                statusEl.style.color = '#888';
            }
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCustomFontUploader);
} else {
    initCustomFontUploader();
}


