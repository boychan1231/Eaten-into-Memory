const modalFocusMap = new WeakMap();
const modalOpenOrder = [];

let _wasPlayerAway = false;

// 判斷玩家當前是否處於「查看非遊戲內容」狀態（如打開收集視窗、切換至設定頁或規則頁）
function isPlayerAwayFromGame() {
    if (typeof document === 'undefined') return false;

    // 1. 檢查是否打開了「收集」視窗
    const colOverlay = document.getElementById('collection-overlay');
    const isColOpen = Boolean(
        colOverlay &&
        !colOverlay.classList.contains('hidden') &&
        colOverlay.style.display !== 'none'
    );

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

    return isColOpen || !isGameTabActive || isSettingsOrRulesActive;
}

// 根據玩家當前所在畫面，動態暫停或重新開始所有自動倒數
function checkGameCountdownState() {
    const isAway = isPlayerAwayFromGame();

    if (isAway && !_wasPlayerAway) {
        _wasPlayerAway = true;
        if (typeof appLogger !== 'undefined') {
            appLogger.log('⏱️ [計時器] 玩家進入收集/設定/規則頁，暫停所有自動倒數。');
        }
        if (typeof window !== 'undefined' && window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.pause === 'function') {
            window.AutoNextRoundTimer.pause();
        }
        if (typeof window !== 'undefined' && window.AnimationController && typeof window.AnimationController.pauseAll === 'function') {
            window.AnimationController.pauseAll();
        }
    } else if (!isAway && _wasPlayerAway) {
        _wasPlayerAway = false;
        if (typeof appLogger !== 'undefined') {
            appLogger.log('⏱️ [計時器] 玩家返回遊戲畫面，重新開始自動倒數。');
        }
        if (typeof window !== 'undefined' && window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.resume === 'function') {
            window.AutoNextRoundTimer.resume();
        }
        if (typeof window !== 'undefined' && window.AnimationController && typeof window.AnimationController.resumeAll === 'function') {
            window.AnimationController.resumeAll();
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
