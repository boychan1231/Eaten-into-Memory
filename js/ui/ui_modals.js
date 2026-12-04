const modalFocusMap = new WeakMap();
const modalOpenOrder = [];

let _wasPlayerAway = false;

// 判斷目前是否為單人遊戲（連線對戰不可因本地開啟彈窗而暫停倒數）
function isSinglePlayerMode() {
    const gs = typeof window !== 'undefined' ? window.globalGameState : null;
    return !(gs && gs.isOnlineMatch);
}

// 判斷目前是否有任一彈出式視窗（如出牌記錄、日誌、收集、劇情、速查卡等）處於開啟狀態
function hasOpenPopupModal() {
    const isVisibleModal = (el) => Boolean(
        el &&
        (!el.classList || !el.classList.contains('hidden')) &&
        (!el.style || el.style.display !== 'none') &&
        (typeof el.getAttribute !== 'function' || el.getAttribute('aria-hidden') !== 'true')
    );

    if (modalOpenOrder.some(isVisibleModal)) {
        return true;
    }

    if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
        const overlays = document.querySelectorAll('.modal-overlay');
        for (const el of overlays) {
            if (isVisibleModal(el)) return true;
        }
    }

    return false;
}

// 判斷玩家當前是否處於「查看彈出式視窗或非遊戲分頁」狀態（如出牌記錄、日誌、收集、速查卡、設定頁或規則頁）
function isPlayerAwayFromGame() {
    if (typeof document === 'undefined') return false;

    // 1. 檢查是否打開了任一彈出式視窗（涵蓋出牌記錄、日誌、收集、劇情、速查卡、選單等）
    if (hasOpenPopupModal()) {
        return true;
    }

    // 2. 檢查當前標籤頁是否為「遊戲」頁（若不是遊戲頁，即代表切換至設定頁或規則頁）
    const gameTabBtn = document.querySelector('.tab-btn[data-target="game-content"]');
    const isGameTabActive = gameTabBtn ? gameTabBtn.classList.contains('active') : true;

    // 3. 檢查設定頁與規則頁內容區塊是否處於啟用狀態
    const settingsEl = document.getElementById('settings-content');
    const rulesEl = document.getElementById('rules-content');
    const isSettingsOrRulesActive = Boolean(
        (settingsEl && (settingsEl.classList.contains('active-tab') || settingsEl.classList.contains('active'))) ||
        (rulesEl && (rulesEl.classList.contains('active-tab') || rulesEl.classList.contains('active')))
    );

    return !isGameTabActive || isSettingsOrRulesActive;
}

// 根據玩家當前所在畫面，動態暫停或恢復單人遊戲中的所有自動倒數
function checkGameCountdownState() {
    const shouldPause = isSinglePlayerMode() && isPlayerAwayFromGame();

    if (shouldPause && !_wasPlayerAway) {
        _wasPlayerAway = true;
        if (typeof appLogger !== 'undefined') {
            appLogger.log('◈ [計時器] 單人模式開啟彈出式視窗或切換分頁，暫停自動倒數。');
        }
        if (typeof window !== 'undefined' && window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.pause === 'function') {
            window.AutoNextRoundTimer.pause();
        }
        if (typeof window !== 'undefined' && window.AnimationController && typeof window.AnimationController.pauseAll === 'function') {
            window.AnimationController.pauseAll();
        }
        if (typeof window !== 'undefined' && window.HumanTurnTimeoutGuard && typeof window.HumanTurnTimeoutGuard.clear === 'function') {
            window.HumanTurnTimeoutGuard.clear();
        }
    } else if (!shouldPause && _wasPlayerAway) {
        _wasPlayerAway = false;
        if (typeof appLogger !== 'undefined') {
            appLogger.log('◈ [計時器] 玩家返回遊戲畫面，恢復自動倒數。');
        }
        if (typeof window !== 'undefined' && window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.resume === 'function') {
            window.AutoNextRoundTimer.resume();
        }
        if (typeof window !== 'undefined' && window.AnimationController && typeof window.AnimationController.resumeAll === 'function') {
            window.AnimationController.resumeAll();
        }
        if (typeof window !== 'undefined' && window.HumanTurnTimeoutGuard && typeof window.HumanTurnTimeoutGuard.sync === 'function' && window.globalGameState) {
            window.HumanTurnTimeoutGuard.sync(window.globalGameState);
        }
    }
}

function isElementVisiblyFocusable(el) {
    if (!el || typeof el.focus !== 'function') return false;
    if (el.disabled) return false;
    if (typeof el.getAttribute === 'function' && el.getAttribute('aria-hidden') === 'true') return false;
    const style = (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function')
        ? window.getComputedStyle(el)
        : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) return false;
    const pos = (style && style.position) || (el.style && el.style.position);
    if (
        el.offsetParent === null &&
        pos !== 'fixed' &&
        (typeof document === 'undefined' || (el !== document.body && el !== document.documentElement))
    ) {
        return false;
    }
    if (typeof el.closest === 'function' && el.closest('[aria-hidden="true"], .hidden')) return false;
    return true;
}

function getFocusableElements(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return [];
    const selector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled])';
    const list = Array.from(root.querySelectorAll(selector));
    return list.filter(el => isElementVisiblyFocusable(el));
}

function getFocusableElement(root) {
    const list = getFocusableElements(root);
    return list.length > 0 ? list[0] : null;
}

function openModal(overlay, focusTarget) {
    if (!overlay) return;
    if (!modalFocusMap.has(overlay)) {
        modalFocusMap.set(overlay, document.activeElement);
    }

    // 強制設定為 flex 以顯示視窗 (覆蓋 CSS 的 display: none)
    overlay.style.display = 'flex';

    if (overlay.classList.contains('hidden')) {
        overlay.classList.remove('hidden');
    }
    if (!overlay.getAttribute('role')) {
        overlay.setAttribute('role', 'dialog');
    }
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-hidden', 'false');

    if (!modalOpenOrder.includes(overlay)) {
        modalOpenOrder.push(overlay);
    }
    const restartBtnInOverlay = (typeof overlay.querySelector === 'function')
        ? overlay.querySelector('#btn-restart-game')
        : null;
    const focusEl = focusTarget
        || (isElementVisiblyFocusable(restartBtnInOverlay) ? restartBtnInOverlay : null)
        || getFocusableElement(overlay);
    if (focusEl && typeof focusEl.focus === 'function') {
        try { focusEl.focus(); } catch (_) {}
    }

    checkGameCountdownState();
}

function closeModal(overlay) {
    if (!overlay) return;

    // 必須在設定 aria-hidden="true" 之前先移出彈窗內的焦點，避免瀏覽器報 Blocked aria-hidden 警告
    if (typeof document !== 'undefined' && document.activeElement && typeof overlay.contains === 'function' && overlay.contains(document.activeElement)) {
        if (typeof document.activeElement.blur === 'function') {
            try { document.activeElement.blur(); } catch (_) {}
        }
    }

    const previousFocus = modalFocusMap.get(overlay);
    const canRestoreFocus = Boolean(
        previousFocus &&
        document.body &&
        document.body.contains(previousFocus) &&
        !(typeof overlay.contains === 'function' && overlay.contains(previousFocus)) &&
        isElementVisiblyFocusable(previousFocus)
    );

    if (canRestoreFocus) {
        try { previousFocus.focus(); } catch (_) {}
    } else {
        // Fallback 到第一個可見且未禁用的主操作按鈕或安全錨點
        const fallbackIds = ['confirm-move-btn', 'next-step-btn', 'start-game-btn'];
        let fallbackEl = null;
        for (const id of fallbackIds) {
            const candidate = document.getElementById(id);
            if (
                candidate &&
                !(typeof overlay.contains === 'function' && overlay.contains(candidate)) &&
                isElementVisiblyFocusable(candidate)
            ) {
                fallbackEl = candidate;
                break;
            }
        }
        if (!fallbackEl) fallbackEl = document.body;
        if (fallbackEl && typeof fallbackEl.focus === 'function') {
            try { fallbackEl.focus(); } catch (_) {}
        }
    }

    overlay.style.display = 'none';
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');

    modalFocusMap.delete(overlay);
    const idx = modalOpenOrder.indexOf(overlay);
    if (idx >= 0) modalOpenOrder.splice(idx, 1);

    checkGameCountdownState();
}

function closeTopModal() {
    const overlay = modalOpenOrder[modalOpenOrder.length - 1];
    if (overlay && overlay.getAttribute('data-no-esc') !== 'true') {
        closeModal(overlay);
    }
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('keydown', (e) => {
        if (modalOpenOrder.length === 0) return;
        const topOverlay = modalOpenOrder[modalOpenOrder.length - 1];

        // 1. Esc 鍵關閉最頂層支援關閉的彈窗
        if (e.key === 'Escape') {
            closeTopModal();
            return;
        }

        // 2. Tab 鍵焦點循環鎖定 (Focus Trap)
        if (e.key === 'Tab' && topOverlay) {
            const focusables = getFocusableElements(topOverlay);
            if (focusables.length === 0) {
                e.preventDefault();
                return;
            }
            const firstEl = focusables[0];
            const lastEl = focusables[focusables.length - 1];

            if (e.shiftKey) {
                // Shift + Tab：若焦點在第一個或已移出頂層視窗，跳回最後一個
                if (document.activeElement === firstEl || !topOverlay.contains(document.activeElement)) {
                    e.preventDefault();
                    lastEl.focus();
                }
            } else {
                // Tab：若焦點在最後一個或已移出頂層視窗，跳回第一個
                if (document.activeElement === lastEl || !topOverlay.contains(document.activeElement)) {
                    e.preventDefault();
                    firstEl.focus();
                }
            }
        }
    });
}

if (typeof window !== 'undefined') {
    window.openModal = openModal;
    window.closeModal = closeModal;
    window.closeTopModal = closeTopModal;
    window.isPlayerAwayFromGame = isPlayerAwayFromGame;
    window.checkGameCountdownState = checkGameCountdownState;
}
