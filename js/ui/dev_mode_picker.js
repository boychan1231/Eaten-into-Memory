// js/ui/dev_mode_picker.js
// 【暫時開發工具 — 將來正式版會移除】
// 進入遊戲當下展示快速模式選擇視窗：[教學指南]模式、[實戰教學]模式、一般遊戲模式。
// 未來移除方式：刪除本檔案，並移除 index.html 與 classic.html 中對應的 1 行 <script> 標籤即可。
(function () {
    'use strict';

    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const STYLE_ID = 'dev-mode-picker-style';
    const OVERLAY_ID = 'dev-mode-picker-overlay';

    function shouldSkipPicker() {
        if (window.DEV_MODE_PICKER_ENABLED === false) return true;
        try {
            if (window.location && typeof window.location.search === 'string') {
                const params = new URLSearchParams(window.location.search);
                if (params.get('noDevPicker') === '1') return true;
            }
        } catch (_) {}
        return false;
    }

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
#${OVERLAY_ID} {
    position: fixed;
    inset: 0;
    z-index: 9900;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px;
    background: rgba(5, 8, 18, 0.86);
    box-sizing: border-box;
}
#${OVERLAY_ID} .dev-picker-card {
    width: min(460px, calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: #0e1426;
    border: 1.5px solid #ffd27f;
    border-radius: 14px;
    box-shadow: 0 24px 64px rgba(0, 0, 0, 0.85);
    color: #f1f5f9;
    font-family: var(--font-ui, 'Noto Sans TC', system-ui, sans-serif);
}
#${OVERLAY_ID} .dev-picker-header {
    flex: 0 0 auto;
    padding: 14px 18px 10px;
    border-bottom: 1px solid rgba(255, 210, 127, 0.25);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}
#${OVERLAY_ID} .dev-picker-title {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 700;
    color: #ffd27f;
}
#${OVERLAY_ID} .dev-picker-tag {
    font-size: 0.72rem;
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(251, 191, 36, 0.16);
    border: 1px solid rgba(251, 191, 36, 0.55);
    color: #fde68a;
    white-space: nowrap;
}
#${OVERLAY_ID} .dev-picker-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 14px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
}
#${OVERLAY_ID} .dev-picker-btn {
    width: 100%;
    text-align: left;
    padding: 12px 14px;
    border-radius: 10px;
    border: 1px solid rgba(255, 210, 127, 0.42);
    background: #161f38;
    color: #f8fafc;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 4px;
    transition: background-color 0.15s ease, border-color 0.15s ease;
}
#${OVERLAY_ID} .dev-picker-btn:hover,
#${OVERLAY_ID} .dev-picker-btn:focus-visible {
    background: #1f2b4d;
    border-color: #ffd27f;
    outline: 2px solid #ffd27f;
    outline-offset: 2px;
}
#${OVERLAY_ID} .dev-picker-btn.is-primary {
    border-color: #ffd166;
    background: linear-gradient(135deg, #123c35 0%, #0d2b2c 100%);
}
#${OVERLAY_ID} .dev-picker-btn.is-primary:hover,
#${OVERLAY_ID} .dev-picker-btn.is-primary:focus-visible {
    background: linear-gradient(135deg, #175248 0%, #113b3c 100%);
}
#${OVERLAY_ID} .dev-picker-btn-title {
    font-size: 0.96rem;
    font-weight: 700;
    color: #ffd27f;
}
#${OVERLAY_ID} .dev-picker-btn-desc {
    font-size: 0.8rem;
    line-height: 1.4;
    color: #cbd5e1;
}
#${OVERLAY_ID} .dev-picker-footer {
    flex: 0 0 auto;
    padding: 10px 18px 12px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.76rem;
    color: #94a3b8;
}
#${OVERLAY_ID} .dev-picker-intro-btn {
    background: transparent;
    border: 1px solid rgba(148, 163, 184, 0.45);
    color: #cbd5e1;
    border-radius: 6px;
    padding: 4px 10px;
    font-size: 0.76rem;
    cursor: pointer;
    white-space: nowrap;
}
#${OVERLAY_ID} .dev-picker-intro-btn:hover,
#${OVERLAY_ID} .dev-picker-intro-btn:focus-visible {
    border-color: #ffd27f;
    color: #fff;
}
@media (max-height: 520px) {
    #${OVERLAY_ID} .dev-picker-header { padding: 8px 14px; }
    #${OVERLAY_ID} .dev-picker-body { padding: 10px 14px; gap: 8px; }
    #${OVERLAY_ID} .dev-picker-btn { padding: 8px 12px; }
    #${OVERLAY_ID} .dev-picker-footer { padding: 8px 14px; }
}
`;
        document.head.appendChild(style);
    }

    function dismissIntroImmediately() {
        if (window.ModernIntro) {
            window.ModernIntro.state = 'DONE';
            if (window.ModernIntro.app && window.ModernIntro.app.ticker) {
                try { window.ModernIntro.app.ticker.stop(); } catch (_) {}
            }
        }
        const introOverlay = document.getElementById('modern-intro-overlay');
        if (introOverlay) {
            introOverlay.style.display = 'none';
            introOverlay.classList.remove('is-leaving');
        }
    }

    function ensureGameTabActive() {
        const gameTabBtn = document.querySelector('.tab-btn[data-target="game-content"]');
        if (gameTabBtn && !gameTabBtn.classList.contains('active')) {
            gameTabBtn.click();
        }
    }

    function setTutorialToggleState(enabled) {
        if (window.GAME_CONFIG) {
            window.GAME_CONFIG.tutorialMode = Boolean(enabled);
        }
        if (typeof GAME_CONFIG !== 'undefined') {
            GAME_CONFIG.tutorialMode = Boolean(enabled);
        }
        ['tutorial-toggle', 'intro-tutorial-chk'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.checked = Boolean(enabled);
        });
    }

    function setInteractiveFlag(enabled) {
        if (window.GAME_CONFIG) {
            window.GAME_CONFIG.interactiveTutorial = Boolean(enabled);
        }
        if (typeof GAME_CONFIG !== 'undefined') {
            GAME_CONFIG.interactiveTutorial = Boolean(enabled);
        }
    }

    function pickOption(groupName, value) {
        const btn = document.querySelector(`[data-selection-group="${groupName}"] .selection-btn[data-value="${value}"]`);
        if (btn) btn.click();
    }

    function startDefaultFivePlayerMatch(enableTutorialGuide) {
        dismissIntroImmediately();
        ensureGameTabActive();
        setInteractiveFlag(false);
        setTutorialToggleState(enableTutorialGuide);

        const abilityToggle = document.getElementById('ability-toggle');
        if (abilityToggle) abilityToggle.checked = true;

        pickOption('start-game-mode', '5P');
        pickOption('start-fivep-variant', '5P');
        pickOption('start-five-player-role', 'SM_1');

        const modeConfirmBtn = document.getElementById('game-mode-confirm');
        const roleConfirmBtn = document.getElementById('role-choice-confirm');
        if (modeConfirmBtn && roleConfirmBtn) {
            modeConfirmBtn.click();
            roleConfirmBtn.click();
        } else if (typeof window.initializeGame === 'function') {
            if (typeof window.setHumanPlayerId === 'function') window.setHumanPlayerId('SM_1');
            window.globalGameState = window.initializeGame('5P');
            if (typeof window.updateUI === 'function') window.updateUI(window.globalGameState);
        }

        if (window.TutorialModeManager) {
            if (enableTutorialGuide && typeof window.TutorialModeManager.updateTutorialPointers === 'function' && window.globalGameState) {
                window.TutorialModeManager.updateTutorialPointers(window.globalGameState);
            } else if (!enableTutorialGuide && typeof window.TutorialModeManager.clearTutorialPointers === 'function') {
                window.TutorialModeManager.clearTutorialPointers();
            }
        }
    }

    function startInteractiveTutorialMode() {
        dismissIntroImmediately();
        ensureGameTabActive();
        setInteractiveFlag(true);
        setTutorialToggleState(false);

        const navTutBtn = document.getElementById('nav-interactive-tutorial-btn');
        if (navTutBtn) {
            navTutBtn.click();
        } else {
            // classic.html 備援路徑（無 #nav-interactive-tutorial-btn）
            if (window.GAME_CONFIG) {
                window.GAME_CONFIG.gameMode = '5P';
                window.GAME_CONFIG.enableAbilities = true;
            }
            if (typeof window.setHumanPlayerId === 'function') {
                window.setHumanPlayerId('SM_1');
            }
            if (window.TutorialModeManager && typeof window.TutorialModeManager.resetTutorialProgress === 'function') {
                window.TutorialModeManager.resetTutorialProgress();
            }
            if (typeof window.initializeGame === 'function') {
                window.globalGameState = window.initializeGame('5P');
            }
            if (typeof window.updateUI === 'function' && window.globalGameState) {
                window.updateUI(window.globalGameState);
            }
            if (window.globalGameState && window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.scheduleOpeningStart === 'function') {
                window.AutoNextRoundTimer.scheduleOpeningStart(window.globalGameState, { source: 'init', delayMs: 350 });
            }
        }

        // 雙重確認實戰教學不主動彈出 [教學指南] 視窗
        setTutorialToggleState(false);
        if (window.TutorialModeManager && typeof window.TutorialModeManager.clearTutorialPointers === 'function') {
            window.TutorialModeManager.clearTutorialPointers();
        }
        if (window.TutorialModeManager && typeof window.TutorialModeManager.updateTutorialPointers === 'function' && window.globalGameState) {
            window.TutorialModeManager.updateTutorialPointers(window.globalGameState, false);
        }
    }

    function mountPicker() {
        if (shouldSkipPicker() || document.getElementById(OVERLAY_ID)) return;
        injectStyles();

        const hasIntro = Boolean(document.getElementById('modern-intro-overlay'));
        const overlay = document.createElement('div');
        overlay.id = OVERLAY_ID;
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'dev-mode-picker-title');

        overlay.innerHTML = `
            <div class="dev-picker-card">
                <div class="dev-picker-header">
                    <h2 id="dev-mode-picker-title" class="dev-picker-title">選擇開發啟動模式</h2>
                    <span class="dev-picker-tag">DEV 暫時選單</span>
                </div>
                <div class="dev-picker-body">
                    <button type="button" class="dev-picker-btn" data-dev-launch="tutorial-guide">
                        <span class="dev-picker-btn-title">1. [教學指南] 模式</span>
                        <span class="dev-picker-btn-desc">直接進入預設 5P 對局，並開啟 [教學指南] 浮動視窗逐步說明。</span>
                    </button>
                    <button type="button" class="dev-picker-btn is-primary" data-dev-launch="interactive-tutorial">
                        <span class="dev-picker-btn-title">2. [實戰教學] 模式</span>
                        <span class="dev-picker-btn-desc">進入 1 局 13 步腳本化實戰關卡；不主動彈出 [教學指南] 視窗（手動點「提示」才顯示）。</span>
                    </button>
                    <button type="button" class="dev-picker-btn" data-dev-launch="normal-game">
                        <span class="dev-picker-btn-title">3. 一般遊戲模式</span>
                        <span class="dev-picker-btn-desc">直接進入預設 5P 對局，關閉教學指南視窗。</span>
                    </button>
                </div>
                <div class="dev-picker-footer">
                    <span>開發測試用快捷入口（日後移除）</span>
                    ${hasIntro ? '<button type="button" class="dev-picker-intro-btn" data-dev-launch="keep-intro">返回原開場畫面</button>' : ''}
                </div>
            </div>
        `;

        const onKeyDown = (e) => {
            if (!document.body.contains(overlay)) {
                document.removeEventListener('keydown', onKeyDown);
                return;
            }
            if (e.key === 'Tab') {
                const btns = Array.from(overlay.querySelectorAll('button:not([disabled])'));
                if (btns.length === 0) return;
                const first = btns[0];
                const last = btns[btns.length - 1];
                if (e.shiftKey) {
                    if (document.activeElement === first || !overlay.contains(document.activeElement)) {
                        e.preventDefault();
                        last.focus();
                    }
                } else {
                    if (document.activeElement === last || !overlay.contains(document.activeElement)) {
                        e.preventDefault();
                        first.focus();
                    }
                }
            }
        };

        const closePicker = () => {
            if (document.activeElement && overlay.contains(document.activeElement) && typeof document.activeElement.blur === 'function') {
                try { document.activeElement.blur(); } catch (_) {}
            }
            document.removeEventListener('keydown', onKeyDown);
            overlay.remove();
        };

        overlay.addEventListener('click', (e) => {
            const btn = e.target && typeof e.target.closest === 'function'
                ? e.target.closest('[data-dev-launch]')
                : null;
            if (!btn) return;
            const action = btn.getAttribute('data-dev-launch');
            closePicker();

            if (action === 'tutorial-guide') {
                startDefaultFivePlayerMatch(true);
            } else if (action === 'interactive-tutorial') {
                startInteractiveTutorialMode();
            } else if (action === 'normal-game') {
                startDefaultFivePlayerMatch(false);
            }
        });

        document.addEventListener('keydown', onKeyDown);
        document.body.appendChild(overlay);

        const firstBtn = overlay.querySelector('button');
        if (firstBtn && typeof firstBtn.focus === 'function') {
            try { firstBtn.focus(); } catch (_) {}
        }
    }

    window.DevModePicker = {
        open: mountPicker,
        startTutorialGuide: () => startDefaultFivePlayerMatch(true),
        startInteractiveTutorial: startInteractiveTutorialMode,
        startNormalGame: () => startDefaultFivePlayerMatch(false)
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            // 推遲一個微任務，確保 ui.js 與 modern_intro.js 的 DOMContentLoaded 綁定皆已完成
            setTimeout(mountPicker, 0);
        });
    } else {
        setTimeout(mountPicker, 0);
    }
})();
