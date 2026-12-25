// ui_animations.js - 動畫排程器、視覺特效與動態演出

/**
 * 取得角色在鐘面上的螢幕絕對像素座標 (支援 PixiJS 現代鐘面與經典 DOM 鐘面)
 */
function getPlayerClockScreenCoords(player) {
    if (!player || typeof player.currentClockPosition !== 'number') {
        return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    }

    // 1. 優先嘗試從現代 PixiJS 渲染器 (window.Board) 取得實體棋子節點的世界座標
    try {
        if (window.Board && window.Board.tokens && window.Board.tokens.has(player.id)) {
            const node = window.Board.tokens.get(player.id);
            if (node && node.c && window.Board.app && window.Board.app.view) {
                const rect = window.Board.app.view.getBoundingClientRect();
                const pt = node.c.toGlobal(new PIXI.Point(0, 0));
                if (typeof pt.x === 'number' && typeof pt.y === 'number' && !isNaN(pt.x) && !isNaN(pt.y)) {
                    return { x: rect.left + pt.x, y: rect.top + pt.y };
                }
            }
        }
    } catch (e) {
        // fallback to geometric calculation
    }

    // 2. 若 Board.tokens 尚未同步或節點未掛載，使用 Pixi 畫布極座標進行視口投射
    try {
        if (window.Board && typeof window.Board.polar === 'function' && window.Board.stage && window.Board.app && window.Board.app.view) {
            const TOKEN_R = 164; // 222 - 58
            const localPt = window.Board.polar(player.currentClockPosition, TOKEN_R);
            const rect = window.Board.app.view.getBoundingClientRect();
            const pt = window.Board.stage.toGlobal(new PIXI.Point(localPt.x, localPt.y));
            if (typeof pt.x === 'number' && typeof pt.y === 'number' && !isNaN(pt.x) && !isNaN(pt.y)) {
                return { x: rect.left + pt.x, y: rect.top + pt.y };
            }
        }
    } catch (e) {
        // fallback to DOM
    }

    // 3. 次選：經典 DOM 鐘面模式 (#clock-face)
    try {
        const clockFaceEl = document.getElementById('clock-face');
        if (clockFaceEl) {
            const rect = clockFaceEl.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                const radius = rect.width * 0.38;
                const angleRad = ((player.currentClockPosition * 30 - 90) * Math.PI) / 180;
                return {
                    x: cx + radius * Math.cos(angleRad),
                    y: cy + radius * Math.sin(angleRad)
                };
            }
        }
    } catch (e) {
        // fallback to center
    }

    // 4. 兜底策略：螢幕中央
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

/**
 * 全域動畫生命週期控制器 (AnimationController)
 * 封裝 GSAP Timeline、確定性回呼 (safeComplete)、中斷保護 (interrupt/abort) 與超時保險絲 (Watchdog)
 */
const AnimationController = {
    activeTimelines: new Set(),
    pendingTimers: new Set(),

    setTimeout(fn, delayMs) {
        const id = setTimeout(() => {
            this.pendingTimers.delete(id);
            try { fn(); } catch (err) { console.error('[AnimationController] Timer error:', err); }
        }, delayMs);
        this.pendingTimers.add(id);
        return id;
    },

    create(options = {}) {
        let resolved = false;
        let watchdogId = null;
        let tl = null;
        const internalTimers = [];

        const clearWatchdog = () => {
            if (watchdogId !== null) {
                clearTimeout(watchdogId);
                this.pendingTimers.delete(watchdogId);
                watchdogId = null;
            }
            while (internalTimers.length > 0) {
                const tid = internalTimers.pop();
                clearTimeout(tid);
                this.pendingTimers.delete(tid);
            }
        };

        const runCleanup = () => {
            clearWatchdog();
            if (tl) this.activeTimelines.delete(tl);
            if (typeof options.onCleanup === 'function') {
                try { options.onCleanup(); } catch (err) { console.error('[AnimationController] onCleanup error:', err); }
            }
        };

        const safeComplete = () => {
            if (resolved) return;
            resolved = true;
            runCleanup();
            if (typeof options.onComplete === 'function') {
                try { options.onComplete(); } catch (err) { console.error('[AnimationController] onComplete error:', err); }
            }
        };

        if (typeof window !== 'undefined' && window.gsap && typeof window.gsap.timeline === 'function') {
            const gsapOpts = { ...options };
            delete gsapOpts.watchdogMs;
            delete gsapOpts.onCleanup;
            gsapOpts.onComplete = safeComplete;
            tl = window.gsap.timeline(gsapOpts);
        } else {
            // 無 GSAP 環境（如 Node.js 無頭測試）相容降級時間線
            tl = {
                _cursor: 0,
                isPausedByUser: false,
                fromTo(targets, fromVars, toVars, pos) { return this; },
                to(targets, toVars, pos) { return this; },
                set(targets, vars, pos) { return this; },
                call(fn, params, pos) {
                    const sec = typeof pos === 'number' ? pos : this._cursor;
                    if (sec > this._cursor) this._cursor = sec;
                    const tid = setTimeout(() => {
                        if (!resolved && typeof fn === 'function') {
                            try { fn.apply(null, params || []); } catch (e) {}
                        }
                    }, Math.max(0, Math.round(sec * 1000)));
                    internalTimers.push(tid);
                    AnimationController.pendingTimers.add(tid);
                    return this;
                },
                progress(v) {
                    if (v === 1) safeComplete();
                    return this;
                },
                kill() {
                    clearWatchdog();
                },
                isActive() { return !resolved; },
                pause() { return this; },
                resume() { return this; },
                play() { return this; },
                time() { return 0; },
                seek() { return this; }
            };
        }

        // 擴充確定性中斷（觸發清理與 onComplete，推進遊戲階段）
        tl.interrupt = () => {
            if (resolved) return;
            try { if (typeof tl.kill === 'function') tl.kill(); } catch (_) {}
            safeComplete();
        };

        // 擴充強制終止（僅執行 DOM 清理，不觸發舊局的 onComplete 業務回呼）
        tl.abort = () => {
            if (resolved) return;
            resolved = true;
            try { if (typeof tl.kill === 'function') tl.kill(); } catch (_) {}
            runCleanup();
        };

        this.activeTimelines.add(tl);

        // 掛載超時保險絲 (Watchdog Timeout)：防止未預期腳本錯誤導致動畫永久卡死
        if (typeof options.watchdogMs === 'number' && options.watchdogMs > 0) {
            const startWatchdog = () => {
                watchdogId = setTimeout(() => {
                    this.pendingTimers.delete(watchdogId);
                    watchdogId = null;
                    if (!resolved) {
                        if (tl.isPausedByUser) {
                            // 若使用者正在暫停狀態（在收集/設定/規則頁），重新掛載保險絲等待，不強制終止演出
                            startWatchdog();
                            return;
                        }
                        console.warn('[AnimationController] Watchdog triggered, forcing safeComplete.');
                        tl.interrupt();
                    }
                }, options.watchdogMs);
                this.pendingTimers.add(watchdogId);
            };
            startWatchdog();
        }

        return tl;
    },

    // 暫停所有活動中的時間線（玩家打開收集視窗或轉到設定/規則頁時）
    pauseAll() {
        if (typeof EffectQueue !== 'undefined' && typeof EffectQueue.pause === 'function') {
            EffectQueue.pause();
        }
        const list = Array.from(this.activeTimelines);
        list.forEach(tl => {
            if (tl) {
                tl.isPausedByUser = true;
                if (typeof tl.pause === 'function') {
                    tl.pause();
                }
            }
        });
    },

    // 恢復並從暫停當下進度繼續倒數（玩家返回遊戲頁面時）
    resumeAll() {
        if (typeof EffectQueue !== 'undefined' && typeof EffectQueue.resume === 'function') {
            EffectQueue.resume();
        }
        const list = Array.from(this.activeTimelines);
        list.forEach(tl => {
            if (tl) {
                tl.isPausedByUser = false;
                if (typeof tl.resume === 'function') {
                    tl.resume();
                } else if (typeof tl.play === 'function') {
                    tl.play();
                }
            }
        });
    },

    // 快進跳過所有活動中的劇情演出（觸發各自的 safeComplete）
    skipAll() {
        if (typeof EffectQueue !== 'undefined' && typeof EffectQueue.skipAll === 'function') {
            EffectQueue.skipAll();
        }
        const list = Array.from(this.activeTimelines);
        list.forEach(tl => {
            if (tl && typeof tl.interrupt === 'function') tl.interrupt();
        });
        this.activeTimelines.clear();
    },

    // 強制銷毀所有活動中的動畫與等待計時器（換局或重新開始時呼叫）
    killAll() {
        if (typeof EffectQueue !== 'undefined' && typeof EffectQueue.clear === 'function') {
            EffectQueue.clear();
        }
        this.pendingTimers.forEach(id => clearTimeout(id));
        this.pendingTimers.clear();
        const list = Array.from(this.activeTimelines);
        list.forEach(tl => {
            if (tl && typeof tl.abort === 'function') tl.abort();
        });
        this.activeTimelines.clear();

        if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
            const clashOverlay = document.getElementById('minute-clash-overlay');
            if (clashOverlay && clashOverlay.classList) {
                clashOverlay.classList.add('hidden');
                clashOverlay.classList.remove('is-leaving');
                clashOverlay.innerHTML = '';
            }
        }
    }
};

/**
 * 全域特效序列佇列管理器 (EffectQueue)
 * 解決多個玩家數值變動浮字、受傷震動、鐘面角色落位同時爆發堆疊的問題
 * 依序逐一（Sequential）執行各項演出，支援靈活間隔（預設 260ms）與跳過
 */
const EffectQueue = {
    queue: [],
    isRunning: false,
    isPaused: false,
    timerId: null,
    activeVisualEffects: new Map(), // token -> { fallbackTimer, released }
    managedVisualTimers: new Set(), // 受 pause/resume/cancelVisualEffects/clear 管理的視覺計時器
    idleWaiters: new Set(),
    _nextVisualToken: 1,

    /**
     * 排程受 EffectQueue 暫停/恢復/取消管理的視覺計時器
     * 回傳冪等 cancel() 函式
     */
    scheduleVisualTimer(fn, delayMs = 0) {
        if (typeof fn !== 'function') return () => {};
        const safeDelay = (typeof delayMs === 'number' && Number.isFinite(delayMs) && delayMs >= 0) ? Math.round(delayMs) : 0;
        const entry = {
            fn,
            remainingMs: safeDelay,
            deadlineAt: null,
            timerId: null,
            cancelled: false,
            done: false
        };
        this.managedVisualTimers.add(entry);

        const cancel = () => {
            if (entry.cancelled || entry.done) return;
            entry.cancelled = true;
            if (entry.timerId !== null) {
                clearTimeout(entry.timerId);
                if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                    AnimationController.pendingTimers.delete(entry.timerId);
                }
                entry.timerId = null;
            }
            entry.deadlineAt = null;
            this.managedVisualTimers.delete(entry);
        };

        this._armManagedVisualTimer(entry);
        return cancel;
    },

    _armManagedVisualTimer(entry) {
        if (!entry || entry.cancelled || entry.done || this.isPaused || entry.timerId !== null) return;
        const ms = Math.max(0, Math.round(entry.remainingMs));
        entry.remainingMs = ms;
        entry.deadlineAt = Date.now() + ms;
        const tid = setTimeout(() => {
            if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                AnimationController.pendingTimers.delete(tid);
            }
            entry.timerId = null;
            entry.deadlineAt = null;
            if (entry.cancelled || entry.done) return;
            entry.done = true;
            this.managedVisualTimers.delete(entry);
            try {
                entry.fn();
            } catch (err) {
                console.error('[EffectQueue] visual timer error:', err);
            }
        }, ms);
        entry.timerId = tid;
        if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
            AnimationController.pendingTimers.add(tid);
        }
    },

    _clearAllManagedVisualTimers() {
        const entries = Array.from(this.managedVisualTimers);
        this.managedVisualTimers.clear();
        entries.forEach(entry => {
            entry.cancelled = true;
            if (entry.timerId !== null) {
                clearTimeout(entry.timerId);
                if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                    AnimationController.pendingTimers.delete(entry.timerId);
                }
                entry.timerId = null;
            }
            entry.deadlineAt = null;
        });
    },

    isEnabled() {
        if (typeof window !== 'undefined' && window.UI_CONFIG && typeof window.UI_CONFIG.SEQUENTIAL_EFFECTS === 'boolean') {
            return window.UI_CONFIG.SEQUENTIAL_EFFECTS;
        }
        return true;
    },

    getIntervalMs() {
        if (typeof window !== 'undefined' && window.UI_CONFIG && typeof window.UI_CONFIG.EFFECT_INTERVAL_MS === 'number') {
            return window.UI_CONFIG.EFFECT_INTERVAL_MS;
        }
        return 260; // 預設 260ms (輕快節奏)
    },

    /**
     * 註冊一項進行中的視覺動畫（GSAP / CSS / Pixi），回傳冪等 done() 函式
     * 讓 whenIdle() 同時等待「佇列工作」與「視覺動畫」皆真正結束
     */
    _armVisualFallback(entry) {
        if (!entry || entry.released || this.isPaused || entry.fallbackTimer !== null) return;
        const ms = Math.max(50, Math.round(entry.remainingFallbackMs));
        entry.remainingFallbackMs = ms;
        entry.fallbackDeadlineAt = Date.now() + ms;
        const tid = setTimeout(entry.done, ms);
        entry.fallbackTimer = tid;
        if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
            AnimationController.pendingTimers.add(tid);
        }
    },

    beginVisualEffect(maxDurationMs = 800) {
        const token = this._nextVisualToken++;
        const safeMax = (typeof maxDurationMs === 'number' && maxDurationMs > 0) ? Math.round(maxDurationMs) : 800;
        const entry = {
            fallbackTimer: null,
            remainingFallbackMs: safeMax,
            fallbackDeadlineAt: null,
            released: false,
            done: null
        };
        this.activeVisualEffects.set(token, entry);

        const done = () => {
            if (entry.released) return;
            entry.released = true;
            if (entry.fallbackTimer !== null) {
                clearTimeout(entry.fallbackTimer);
                if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                    AnimationController.pendingTimers.delete(entry.fallbackTimer);
                }
                entry.fallbackTimer = null;
            }
            entry.fallbackDeadlineAt = null;
            this.activeVisualEffects.delete(token);
            this.notifyIdleIfReady();
        };
        entry.done = done;

        this._armVisualFallback(entry);
        return done;
    },

    _releaseAllVisualEffects() {
        const entries = Array.from(this.activeVisualEffects.values());
        this.activeVisualEffects.clear();
        entries.forEach(entry => {
            entry.released = true;
            if (entry.fallbackTimer !== null) {
                clearTimeout(entry.fallbackTimer);
                if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                    AnimationController.pendingTimers.delete(entry.fallbackTimer);
                }
                entry.fallbackTimer = null;
            }
            entry.fallbackDeadlineAt = null;
        });
    },

    isFullyIdle() {
        return !this.isPaused && !this.isRunning && this.queue.length === 0 && this.activeVisualEffects.size === 0;
    },

    _clearWaiterTimers(waiter) {
        if (waiter.deferTimer !== null) {
            clearTimeout(waiter.deferTimer);
            waiter.deferTimer = null;
        }
        if (waiter.watchdogTimer !== null) {
            clearTimeout(waiter.watchdogTimer);
            if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                AnimationController.pendingTimers.delete(waiter.watchdogTimer);
            }
            waiter.watchdogTimer = null;
        }
    },

    _settleWaiter(waiter, result) {
        if (!waiter || waiter.resolved) return;
        waiter.resolved = true;
        this._clearWaiterTimers(waiter);
        this.idleWaiters.delete(waiter);
        const payload = (result && typeof result === 'object') ? result : { timedOut: false, cancelled: false };
        if (payload.cancelled) {
            if (typeof waiter.onCancel === 'function') {
                try {
                    waiter.onCancel(payload);
                } catch (err) {
                    console.error('[EffectQueue] whenIdle onCancel error:', err);
                }
            }
            return;
        }
        try {
            waiter.cb(payload);
        } catch (err) {
            console.error('[EffectQueue] whenIdle callback error:', err);
        }
    },

    _resolveWaiter(waiter, result) {
        this._settleWaiter(waiter, result);
    },

    _armWaiterWatchdog(waiter) {
        if (waiter.resolved || waiter.watchdogTimer !== null || this.isPaused) return;
        const ms = Math.max(0, waiter.remainingWatchdogMs);
        waiter.watchdogDeadlineAt = Date.now() + ms;
        const tid = setTimeout(() => {
            waiter.watchdogTimer = null;
            if (waiter.resolved) return;
            // 逾時保護：安全解除等待並清除殘留視覺鎖，避免遊戲永久卡住
            this._releaseAllVisualEffects();
            this._settleWaiter(waiter, { timedOut: true, cancelled: false });
        }, ms);
        waiter.watchdogTimer = tid;
        if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
            AnimationController.pendingTimers.add(tid);
        }
    },

    notifyIdleIfReady() {
        if (!this.isFullyIdle() || this.idleWaiters.size === 0) return;
        const waiters = Array.from(this.idleWaiters);
        waiters.forEach(waiter => {
            if (!waiter.waitingDefer) {
                this._settleWaiter(waiter, { timedOut: false, cancelled: false });
            }
        });
    },

    /**
     * 等待佇列工作與所有註冊中的視覺動畫皆播畢後觸發 callback
     * options: { maxWaitMs = 4000, onCancel }
     * 回傳 cancel() 供呼叫端隨時取消等待（會以 cancelled: true 觸發一次 onCancel）
     */
    whenIdle(callback, options = {}) {
        if (typeof callback !== 'function') return () => {};
        const maxWaitMs = (typeof options.maxWaitMs === 'number' && options.maxWaitMs > 0) ? options.maxWaitMs : 4000;
        const waiter = {
            cb: callback,
            onCancel: (typeof options.onCancel === 'function') ? options.onCancel : null,
            resolved: false,
            waitingDefer: true,
            deferTimer: null,
            watchdogTimer: null,
            remainingWatchdogMs: maxWaitMs,
            watchdogDeadlineAt: null
        };
        this.idleWaiters.add(waiter);

        // 延遲一個 macrotask，讓同幀的 updateUI -> processFloatingText 先完成 enqueue / beginVisualEffect
        waiter.deferTimer = setTimeout(() => {
            waiter.deferTimer = null;
            waiter.waitingDefer = false;
            if (waiter.resolved) return;
            if (this.isFullyIdle()) {
                this._settleWaiter(waiter, { timedOut: false, cancelled: false });
                return;
            }
            this._armWaiterWatchdog(waiter);
        }, 0);

        return () => {
            this._settleWaiter(waiter, { timedOut: false, cancelled: true, reason: 'caller_cancel' });
        };
    },

    /**
     * 加入一項特效至佇列
     * @param {Function} effectFn 特效執行動態函式
     * @param {Object} [options] { delayAfter, onComplete, id, category: 'visual' | 'flow' }
     */
    enqueue(effectFn, options = {}) {
        if (typeof effectFn !== 'function') return;

        // 若使用者關閉依序播放開關，直接立即同步執行（回退為原本的立即齊發模式）
        if (!this.isEnabled()) {
            try { effectFn(); } catch (e) { console.error('[EffectQueue] effect execution error:', e); }
            if (typeof options.onComplete === 'function') {
                try { options.onComplete(); } catch (_) {}
            }
            this.notifyIdleIfReady();
            return;
        }

        const delay = (typeof options.delayAfter === 'number') ? options.delayAfter : this.getIntervalMs();
        const category = (options.category === 'flow') ? 'flow' : 'visual';
        this.queue.push({
            fn: effectFn,
            delayAfter: delay,
            onComplete: options.onComplete,
            id: options.id || null,
            category
        });

        if (!this.isRunning && !this.isPaused) {
            this.processNext();
        }
    },

    pause() {
        this.isPaused = true;
        if (this.timerId !== null) {
            clearTimeout(this.timerId);
            if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                AnimationController.pendingTimers.delete(this.timerId);
            }
            this.timerId = null;
        }
        this.isRunning = false;

        const now = Date.now();
        this.managedVisualTimers.forEach(entry => {
            if (entry.timerId !== null) {
                clearTimeout(entry.timerId);
                if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                    AnimationController.pendingTimers.delete(entry.timerId);
                }
                entry.timerId = null;
                if (typeof entry.deadlineAt === 'number') {
                    entry.remainingMs = Math.max(20, entry.deadlineAt - now);
                }
                entry.deadlineAt = null;
            }
        });
        this.activeVisualEffects.forEach(entry => {
            if (entry.fallbackTimer !== null) {
                clearTimeout(entry.fallbackTimer);
                if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                    AnimationController.pendingTimers.delete(entry.fallbackTimer);
                }
                entry.fallbackTimer = null;
                if (typeof entry.fallbackDeadlineAt === 'number') {
                    entry.remainingFallbackMs = Math.max(50, entry.fallbackDeadlineAt - now);
                }
                entry.fallbackDeadlineAt = null;
            }
        });
        this.idleWaiters.forEach(waiter => {
            if (waiter.watchdogTimer !== null) {
                clearTimeout(waiter.watchdogTimer);
                if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                    AnimationController.pendingTimers.delete(waiter.watchdogTimer);
                }
                waiter.watchdogTimer = null;
                if (typeof waiter.watchdogDeadlineAt === 'number') {
                    waiter.remainingWatchdogMs = Math.max(50, waiter.watchdogDeadlineAt - now);
                }
            }
        });
    },

    resume() {
        if (!this.isPaused) return;
        this.isPaused = false;
        this.managedVisualTimers.forEach(entry => {
            if (!entry.cancelled && !entry.done) {
                this._armManagedVisualTimer(entry);
            }
        });
        this.activeVisualEffects.forEach(entry => {
            if (!entry.released) {
                this._armVisualFallback(entry);
            }
        });
        if (!this.isRunning && this.queue.length > 0) {
            this.processNext();
        }
        this.idleWaiters.forEach(waiter => {
            if (!waiter.resolved && !waiter.waitingDefer) {
                this._armWaiterWatchdog(waiter);
            }
        });
        this.notifyIdleIfReady();
    },

    processNext() {
        if (this.isPaused || this.queue.length === 0) {
            this.isRunning = false;
            this.notifyIdleIfReady();
            return;
        }

        this.isRunning = true;
        const item = this.queue.shift();

        try {
            item.fn();
        } catch (err) {
            console.error('[EffectQueue] Error running effect item:', err);
        }

        if (typeof item.onComplete === 'function') {
            try { item.onComplete(); } catch (_) {}
        }

        if (this.isPaused) {
            this.isRunning = false;
            return;
        }

        const delay = Math.max(0, item.delayAfter);
        const tid = setTimeout(() => {
            if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                AnimationController.pendingTimers.delete(tid);
            }
            if (this.timerId === tid) this.timerId = null;
            if (!this.isPaused) {
                this.processNext();
            }
        }, delay);
        this.timerId = tid;

        if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
            AnimationController.pendingTimers.add(tid);
        }
    },

    skipAll() {
        this.isPaused = false;
        if (this.timerId !== null) {
            clearTimeout(this.timerId);
            if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                AnimationController.pendingTimers.delete(this.timerId);
            }
            this.timerId = null;
        }
        while (this.queue.length > 0) {
            const item = this.queue.shift();
            try { item.fn(); } catch (_) {}
            if (typeof item.onComplete === 'function') {
                try { item.onComplete(); } catch (_) {}
            }
        }
        this.isRunning = false;
        this._releaseAllVisualEffects();
        this.notifyIdleIfReady();
    },

    /**
     * 僅取消純視覺項目與視覺計時器（保留 category === 'flow' 項目，並通知可解除的等待者）
     */
    cancelVisualEffects(reason = 'visual_cancelled') {
        this._clearAllManagedVisualTimers();
        this._releaseAllVisualEffects();
        this.queue = this.queue.filter(item => item && item.category === 'flow');
        if (this.queue.length === 0) {
            if (this.timerId !== null) {
                clearTimeout(this.timerId);
                if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                    AnimationController.pendingTimers.delete(this.timerId);
                }
                this.timerId = null;
            }
            this.isRunning = false;
        } else if (!this.isRunning && !this.isPaused) {
            this.processNext();
        }
        this.notifyIdleIfReady();
        return reason;
    },

    clear(reason = 'cleared') {
        this.isPaused = false;
        if (this.timerId !== null) {
            clearTimeout(this.timerId);
            if (typeof AnimationController !== 'undefined' && AnimationController.pendingTimers) {
                AnimationController.pendingTimers.delete(this.timerId);
            }
            this.timerId = null;
        }
        this.queue = [];
        this.isRunning = false;
        this._clearAllManagedVisualTimers();
        this._releaseAllVisualEffects();
        const waiters = Array.from(this.idleWaiters);
        waiters.forEach(waiter => {
            this._settleWaiter(waiter, { timedOut: false, cancelled: true, reason });
        });
        this.idleWaiters.clear();
    }
};

if (typeof window !== 'undefined') {
    window.AnimationController = AnimationController;
    window.EffectQueue = EffectQueue;
}

function triggerClockBlurInEffect(player) {
    if (!player) return;

    // 取消進入鐘面時的遮罩與動畫，改為即時文字提示
    const rawRole = player.roleCard || player.type;
    const localizedRole = window.i18n ? window.i18n.getRoleName(rawRole) : rawRole;
    const pos = (typeof player.currentClockPosition === 'number') ? `${player.currentClockPosition} 點` : '鐘面';
    const msg = `【落位】${localizedRole} (${player.name}) 進入鐘面 (${pos})`;

    if (typeof appLogger !== 'undefined' && typeof appLogger.log === 'function') {
        appLogger.log(msg);
    }
}

function checkAndTriggerClockBlurIn(gameState) {
    if (!gameState || !Array.isArray(gameState.players)) return;
    const newlyEntered = [];
    gameState.players.forEach(p => {
        if (typeof p.currentClockPosition === 'number' && !p.isEjected) {
            if (!trackedEnteredClockPlayerIds.has(p.id)) {
                trackedEnteredClockPlayerIds.add(p.id);
                newlyEntered.push(p);
            }
        }
    });

    if (newlyEntered.length > 0) {
        if (typeof EffectQueue !== 'undefined' && EffectQueue.isEnabled()) {
            newlyEntered.forEach(p => {
                EffectQueue.enqueue(() => {
                    triggerClockBlurInEffect(p);
                }, { delayAfter: EffectQueue.getIntervalMs() });
            });
        } else {
            // 多位角色依序（stagger: 240ms）各自在所屬刻度上模糊浮現落位
            newlyEntered.forEach((p, idx) => {
                AnimationController.setTimeout(() => {
                    triggerClockBlurInEffect(p);
                }, idx * 240);
            });
        }
    }
}

// 暴露 API 並相容舊函式名稱
window.triggerClockBlurInEffect = triggerClockBlurInEffect;
window.checkAndTriggerClockBlurIn = checkAndTriggerClockBlurIn;
window.triggerClockDriftEffect = triggerClockBlurInEffect;
window.checkAndTriggerClockDrift = checkAndTriggerClockBlurIn;

// --- 小時卡被挑選時「粒子消散（Disintegrate）」動態效果 ---
// 小時卡被挑選時不立即消失，而是快速變得模糊往右上飄散並淡出，同時周圍冒出許多小方塊粒子往外飄走。
// 配色依網站既有主題色（金色、古銅金、琥珀金、星芒金）自行搭配。
window.playHourCardDisintegrateAnimation = function (target, onComplete) {
    if (typeof onComplete === 'function') onComplete();
};

// --- 分鐘卡比大小與次序排列（Minute Clash）動態演出（由 AnimationController 統一納管）---
// 階段 1 (0.00s ~ 0.75s)：[集結] 各玩家蓋牌匯聚於鐘面中央（卡牌集合後停留 0.75 秒，減少一半節奏更明快）
// 階段 2 (0.75s ~ 2.25s)：全體 3D 翻牌揭曉分鐘數值與齒輪數（停留 1.5 秒看清點數）
// 階段 3 (2.25s ~ 4.25s)：依數值由大到小執行交錯換位並浮現 1st~5th 次序（1.4s 弧線換位 + 徽章彈出）
// 4.25s ~ 9.25s：次序確立，常駐展示並啟動 5 秒倒數計時（點擊畫面任意處亦可提前跳過退場）
window.playMinuteClashAnimation = function (gameState, preSortChoices, sortedChoices, onComplete, timingOpts = null) {
    let completed = false;
    const invokeCompleteOnce = () => {
        if (completed) return;
        completed = true;
        if (typeof onComplete === 'function') onComplete();
    };

    const overlay = document.getElementById('minute-clash-overlay');
    if (!overlay || !Array.isArray(sortedChoices) || sortedChoices.length === 0) {
        invokeCompleteOnce();
        return;
    }

    const timingCfg = (typeof window !== 'undefined' && window.UI_CONFIG && window.UI_CONFIG.MINUTE_CLASH_TIMING)
        ? window.UI_CONFIG.MINUTE_CLASH_TIMING
        : { stageEndSec: 4.25, normal: { tailSec: 2.0, totalSec: 6.25, watchdogMs: 8500 } };
    const defaultNormal = timingCfg.normal || { tailSec: 2.0, totalSec: 6.25, watchdogMs: 8500 };
    const stageEndSec = (timingOpts && typeof timingOpts.stageEndSec === 'number' && timingOpts.stageEndSec > 0)
        ? timingOpts.stageEndSec
        : (typeof timingCfg.stageEndSec === 'number' ? timingCfg.stageEndSec : 4.25);
    const tailSec = (timingOpts && typeof timingOpts.tailSec === 'number' && timingOpts.tailSec >= 0)
        ? timingOpts.tailSec
        : (typeof defaultNormal.tailSec === 'number' ? defaultNormal.tailSec : 2.0);
    const watchdogMs = (timingOpts && typeof timingOpts.watchdogMs === 'number' && timingOpts.watchdogMs > 0)
        ? timingOpts.watchdogMs
        : (typeof defaultNormal.watchdogMs === 'number' ? defaultNormal.watchdogMs : 8500);

    const humanId = (typeof window.getEffectiveHumanPlayerId === 'function')
        ? window.getEffectiveHumanPlayerId()
        : 'SM_1';

    const rankLabels = ['1st', '2nd', '3rd', '4th', '5th'];
    let finished = false;
    let clashTl = null;

    const cleanupDismissListener = () => {
        window.removeEventListener('pointerdown', onGlobalPointerDown, true);
        window.removeEventListener('keydown', onGlobalKeyDown, true);
        window.removeEventListener('resize', onWindowResize);
        overlay.onclick = null;
        if (banner) banner.onclick = null;
    };

    const cleanupOverlayDom = () => {
        cleanupDismissListener();
        if (typeof window !== 'undefined' && window.gsap && typeof window.gsap.killTweensOf === 'function') {
            if (banner) window.gsap.killTweensOf(banner);
            slotEls.forEach(slot => window.gsap.killTweensOf(slot));
        }
        overlay.classList.add('hidden');
        overlay.classList.remove('is-leaving');
        overlay.innerHTML = '';
    };

    const finishNow = () => {
        if (finished) return;
        finished = true;
        cleanupDismissListener();
        overlay.classList.add('is-leaving');
        AnimationController.setTimeout(() => {
            if (clashTl && typeof clashTl.interrupt === 'function') {
                clashTl.interrupt();
            } else {
                cleanupOverlayDom();
                invokeCompleteOnce();
            }
        }, 220);
    };

    // 玩家點擊畫面任意處才退場（延遲 180ms 綁定，避免剛放開出牌滑鼠時立即誤觸關閉）
    const onGlobalPointerDown = (e) => {
        if (finished) return;
        if (clashTl && clashTl.isPausedByUser) return;
        if (e && e.target && typeof e.target.closest === 'function') {
            if (e.target.closest('.modal-overlay, #deck-info, #discard-pile-zone, #btn-open-log-modal, #major-event-bar, #btn-view-collection, #btn-quick-cheat-sheet, #btn-replay-tutorial, .tab-btn, #settings-modal, #rules-modal, #top-settings-btn, #online-emote-toggle-btn, #online-emote-picker')) return;
        }
        if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
        finishNow();
    };

    const onGlobalKeyDown = (e) => {
        if (finished) return;
        if (clashTl && clashTl.isPausedByUser) return;
        if (typeof window.isPlayerAwayFromGame === 'function' && window.isPlayerAwayFromGame()) return;
        if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            finishNow();
        }
    };

    // 建立舞台 DOM（初始按未排序的座位順序 preSortChoices 排列）
    const initialList = (Array.isArray(preSortChoices) && preSortChoices.length === sortedChoices.length)
        ? preSortChoices
        : sortedChoices;

    const banner = document.createElement('div');
    banner.className = 'minute-clash-banner';

    const titleEl = document.createElement('div');
    titleEl.className = 'minute-clash-title';
    titleEl.textContent = window.i18n ? window.i18n.t('ui.clash.gathering') : '⧖ 各玩家已蓋牌集結，準備翻牌…';
    banner.appendChild(titleEl);

    const rowEl = document.createElement('div');
    rowEl.className = 'minute-clash-row';

    const slotMap = new Map();
    const slotEls = [];
    const youTag = window.i18n ? window.i18n.t('ui.labels.you_tag').replace('★', '') : '你';

    initialList.forEach(item => {
        const playerObj = (gameState.players || []).find(p => p.id === item.playerId);
        const roleName = playerObj ? playerObj.roleCard : (item.roleType || '時魔');
        const roleKey = (roleName && String(roleName).includes('時魔')) ? '時魔' : roleName;
        const color = ROLE_COLORS[roleKey] || '#ffd27f';
        const isHuman = item.playerId === humanId;
        const val = item.card && typeof item.card.value === 'number' ? item.card.value : '?';
        const gear = item.card && typeof item.card.gear === 'number' ? item.card.gear : 1;

        const slot = document.createElement('div');
        slot.className = 'clash-card-slot' + (isHuman ? ' is-human' : '');
        slot.dataset.playerId = item.playerId;
        slot.style.setProperty('--role-color', color);

        const rankIdx = sortedChoices.findIndex(s => s.playerId === item.playerId);
        const rankText = rankLabels[rankIdx] || `#${rankIdx + 1}`;

        const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
            ? window.escapeHtml(v)
            : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

        slot.innerHTML = `
            <div class="clash-rank-badge">${esc(rankText)}</div>
            <div class="clash-card-3d">
                <div class="clash-card-face clash-card-back">✦</div>
                <div class="clash-card-face clash-card-front">
                    <div class="clash-card-val">${esc(val)}</div>
                    <div class="clash-card-gear">${esc(gear)} GP</div>
                </div>
            </div>
            <div class="clash-player-tag">${esc(item.playerName)}${isHuman ? `<span class="clash-you-badge">${esc(youTag)}</span>` : ''}</div>
        `;

        rowEl.appendChild(slot);
        slotMap.set(item.playerId, slot);
        slotEls.push(slot);
    });

    const footerEl = document.createElement('div');
    footerEl.className = 'minute-clash-footer';
    footerEl.textContent = window.i18n ? window.i18n.t('ui.hints.comparing_minute_skip') : '比較分鐘數值中…（點擊畫面可提前跳過）';

    banner.appendChild(rowEl);
    banner.appendChild(footerEl);
    overlay.innerHTML = '';
    overlay.appendChild(banner);
    overlay.classList.remove('hidden', 'is-leaving');

    // 動態計算安全垂直偏移與防溢縮放：大視窗優先下移 130px 避開鐘面正中央小時卡，小視窗自動避讓手牌與頂欄
    const computeClashBannerLayout = () => {
        const vw = (typeof window !== 'undefined' && window.innerWidth) || 1280;
        const vh = (typeof window !== 'undefined' && window.innerHeight) || 720;
        const centerY = vh / 2;

        const headerEl = typeof document !== 'undefined' ? document.querySelector('header') : null;
        const handEl = typeof document !== 'undefined' ? document.getElementById('human-player-area') : null;
        const headerRect = (headerEl && typeof headerEl.getBoundingClientRect === 'function') ? headerEl.getBoundingClientRect() : null;
        const handRect = (handEl && typeof handEl.getBoundingClientRect === 'function') ? handEl.getBoundingClientRect() : null;

        const topSafe = (headerRect && headerRect.bottom > 0 && headerRect.bottom < vh * 0.45)
            ? headerRect.bottom + 8
            : 52;
        const bottomSafe = (handRect && handRect.height > 0 && handRect.top > topSafe + 40 && handRect.top < vh)
            ? handRect.top - 10
            : vh - 12;

        const availH = Math.max(96, bottomSafe - topSafe);
        const availW = Math.max(240, vw - 16);
        const naturalH = Math.max(banner.offsetHeight || 0, 120);
        const naturalW = Math.max(banner.offsetWidth || 0, 260);
        const fitScale = Math.min(1, availH / naturalH, availW / naturalW);
        const scaledH = naturalH * fitScale;

        const idealOffsetY = 130;
        const minY = topSafe - centerY + scaledH / 2;
        const maxY = bottomSafe - centerY - scaledH / 2;

        let targetY;
        if (minY > maxY) {
            targetY = ((topSafe + bottomSafe) / 2) - centerY;
        } else {
            targetY = Math.max(minY, Math.min(idealOffsetY, maxY));
        }

        return {
            targetY: Math.round(targetY),
            fitScale: Number(fitScale.toFixed(3))
        };
    };

    const onWindowResize = () => {
        if (finished) return;
        const { targetY, fitScale } = computeClashBannerLayout();
        if (typeof window !== 'undefined' && window.gsap && typeof window.gsap.set === 'function') {
            window.gsap.set(banner, { y: targetY, scale: fitScale });
        } else {
            banner.style.transform = `translateY(${targetY}px) scale(${fitScale})`;
        }
    };

    const initialLayout = computeClashBannerLayout();

    // 建立受控 GSAP Timeline（時序與 Watchdog 由外部 timingOpts / UI_CONFIG.MINUTE_CLASH_TIMING 控制）
    clashTl = AnimationController.create({
        watchdogMs,
        onCleanup: cleanupOverlayDom,
        onComplete: () => {
            invokeCompleteOnce();
        }
    });

    // 階段 1 (0.00s ~ 0.75s)：[集結] 依動態安全偏移（大視窗 130px，小視窗自動停在手牌區上方並等比防溢）
    clashTl.fromTo(banner,
        { opacity: 0, y: initialLayout.targetY + 14, scale: Number((initialLayout.fitScale * 0.94).toFixed(3)) },
        { opacity: 1, y: initialLayout.targetY, scale: initialLayout.fitScale, duration: 0.24, ease: 'power2.out' },
        0
    );
    clashTl.fromTo(slotEls,
        { opacity: 0, y: 12, scale: 0.92 },
        { opacity: 1, y: 0, scale: 1, duration: 0.32, stagger: 0.05, ease: 'power2.out' },
        0.04
    );

    window.addEventListener('resize', onWindowResize);

    clashTl.call(() => {
        if (finished) return;
        window.addEventListener('pointerdown', onGlobalPointerDown, true);
        window.addEventListener('keydown', onGlobalKeyDown, true);
        banner.onclick = () => {
            if (clashTl && clashTl.isPausedByUser) return;
            finishNow();
        };
    }, null, 0.18);

    // 階段 2 (0.75s ~ 2.25s)：全體卡牌一同 3D 翻牌揭曉數值與齒輪數（停留 1.5 秒看清點數）
    clashTl.call(() => {
        if (finished) return;
        titleEl.textContent = window.i18n ? window.i18n.t('ui.clash.revealing') : '◈ 揭曉各玩家打出的分鐘卡…';
        initialList.forEach(item => {
            const slot = slotMap.get(item.playerId);
            if (slot) slot.classList.add('is-flipped');
        });
        if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
            window.gameAudio.playClick();
        }
    }, null, 0.75);

    // 階段 3 (2.25s ~ 4.25s)：比較數值大小，執行 FLIP 動態交錯換位並全體浮現 1st ~ 5th 名次
    clashTl.call(() => {
        if (finished) return;
        titleEl.textContent = window.i18n ? window.i18n.t('ui.clash.comparing') : '◆ 比較分鐘數值大小，排列行動次序…';

        // Step A (First)：記錄換位前每個 slot 的水平座標
        const firstRects = new Map();
        slotMap.forEach((slot, pid) => {
            if (typeof slot.getBoundingClientRect === 'function') {
                firstRects.set(pid, slot.getBoundingClientRect());
            }
        });

        // Step B (Last)：將 DOM 節點依照由大到小（sortedChoices）重新掛載
        sortedChoices.forEach(item => {
            const slot = slotMap.get(item.playerId);
            if (slot) rowEl.appendChild(slot);
        });

        // Step C (Invert & Play)：計算位移差並以 1.4 秒曲線動畫優雅滑入新名次位置
        sortedChoices.forEach((item) => {
            const slot = slotMap.get(item.playerId);
            const first = firstRects.get(item.playerId);
            if (!slot || !first || typeof slot.getBoundingClientRect !== 'function') return;
            const last = slot.getBoundingClientRect();
            const dx = first.left - last.left;

            if (Math.abs(dx) > 1) {
                const arcY = dx > 0 ? -18 : 14;
                if (window.gsap && typeof window.gsap.fromTo === 'function') {
                    const tw = window.gsap.fromTo(slot,
                        { x: dx, y: arcY },
                        { x: 0, y: 0, duration: 1.4, ease: 'power3.out', clearProps: 'transform' }
                    );
                    if (clashTl && typeof clashTl.add === 'function') {
                        clashTl.add(tw, 2.25);
                    }
                } else {
                    slot.style.transition = 'none';
                    slot.style.transform = `translate3d(${dx}px, ${arcY}px, 0)`;
                    void slot.offsetWidth;
                    slot.style.transition = 'transform 1.4s cubic-bezier(0.22, 1, 0.36, 1)';
                    slot.style.transform = 'translate3d(0, 0, 0)';
                }
            }
        });

        if (window.gameAudio && typeof window.gameAudio.playConfirm === 'function') {
            window.gameAudio.playConfirm();
        }
    }, null, 2.25);

    // 3.55s：換位滑行接近定點，全體次序標章（1st, 2nd, 3rd...）一同彈出顯示
    clashTl.call(() => {
        if (finished) return;
        sortedChoices.forEach(item => {
            const slot = slotMap.get(item.playerId);
            if (slot) slot.classList.add('show-rank');
        });
    }, null, 3.55);

    // stageEndSec ~ stageEndSec + tailSec：次序正式確立，依外部時長參數倒數退場
    const setCountdownLabel = (sec) => {
        if (finished) return;
        titleEl.textContent = window.i18n ? window.i18n.t('ui.clash.resolved') : '✦ 分鐘卡大小次序已確定！';
        footerEl.classList.add('is-ready-prompt');
        footerEl.textContent = window.i18n
            ? window.i18n.t('ui.clash.continue_prompt', { sec })
            : `▲ 點擊畫面任意處繼續（${sec}s 後自動進入挑選小時卡）`;
    };

    const totalTicks = Math.max(1, Math.ceil(tailSec));
    const endTimeSec = stageEndSec + tailSec;
    for (let s = totalTicks; s >= 1; s--) {
        const atSec = stageEndSec + (totalTicks - s);
        if (atSec < endTimeSec) {
            clashTl.call(() => setCountdownLabel(s), null, atSec);
        }
    }

    clashTl.call(() => {
        finishNow();
    }, null, endTimeSec);

    // 單人模式若比牌啟動時玩家已開啟彈出式視窗（如出牌記錄），立即暫停等待返回
    if (!(gameState && gameState.isOnlineMatch) && typeof window.isPlayerAwayFromGame === 'function' && window.isPlayerAwayFromGame()) {
        AnimationController.pauseAll();
    }
};

// --- 分鐘手牌初次配置「發牌進入手牌區」動態觸發函式 ---
window.playCardDealAnimation = function (onComplete) {
    const gs = window.globalGameState;
    if (gs) {
        gs.needsHandDealAnimation = true;
        if (typeof updateUI === 'function') updateUI(gs);
    }
    if (typeof onComplete === 'function') onComplete();
};

