// js/ui/ui_hud_fx.js
// 玩家數值變動追蹤、浮動受擊跳字、畫面震動與時之惡連線特效（由 ui.js 拆出）

// 新增：記錄玩家上一狀態與所屬局次，用於比對同局內的數值變化
let lastPlayerStats = {};
let lastStatsGameRound = null;

const lastSpawnOffsets = new Map(); // 記錄各目標最近一次浮字時間與垂直/水平偏移，防止短時間內同一目標的文字重疊
let screenShakeTimer = null;
const cardShakeTimers = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

function resetPlayerStatsTracking() {
    lastPlayerStats = {};
    lastStatsGameRound = null;
    lastSpawnOffsets.clear();
}

function processFloatingText(gameState) {
    if (!gameState || !gameState.players) return;

    const currentGameRound = (typeof gameState.gameRound === 'number') ? gameState.gameRound : null;
    const isRoundChanged = (
        currentGameRound !== null &&
        lastStatsGameRound !== null &&
        currentGameRound !== lastStatsGameRound
    );

    // 換局開始時重新分配齒輪/MP/護盾，僅靜默同步新局基準快照，不觸發浮字、受擊與畫面震動特效
    if (isRoundChanged) {
        lastPlayerStats = {};
        gameState.players.forEach(player => {
            lastPlayerStats[player.id] = {
                mana: player.mana,
                gearCards: player.gearCards,
                d6Die: (typeof player.d6Die === 'number') ? player.d6Die : 0,
                shieldUsed: !!player.shieldUsed,
                currentClockPosition: player.currentClockPosition,
                gameRound: currentGameRound
            };
        });
        lastStatsGameRound = currentGameRound;
        return;
    }

    // 收集所有玩家的數值變動事件
    const pendingEvents = [];

    gameState.players.forEach(player => {
        const last = lastPlayerStats[player.id];
        const sameGameRound = !last || last.gameRound == null || currentGameRound == null || last.gameRound === currentGameRound;
        const shieldOutcome = player.lastShieldOutcome || null;
        const shouldAnimateShield = !!player.triggerShieldAnim;
        if (player.lastShieldOutcome !== undefined) delete player.lastShieldOutcome;
        if (player.triggerShieldAnim !== undefined) delete player.triggerShieldAnim;

        if (last && sameGameRound) {
            const gearDiff = player.gearCards - last.gearCards;

            // 1. 護盾變動 (防禦先消耗或重置)
            const currentShield = (typeof player.d6Die === 'number') ? player.d6Die : 0;
            const lastShield = (typeof last.d6Die === 'number') ? last.d6Die : 0;
            const shieldDiff = currentShield - lastShield;
            const isShieldBrokenReset = (shieldOutcome === 'broken') || (gearDiff < 0 && shieldDiff > 0);
            const isShieldBlocked = (shieldOutcome === 'blocked') || (shieldDiff < 0 && gearDiff === 0);

            if (isShieldBlocked) {
                const blockLabel = (window.i18n ? window.i18n.t('ui.combat_float.shield_block') : null) || '⛨ 護盾抵免!';
                const text = shieldDiff < 0 ? `${blockLabel} (${shieldDiff} ⛨)` : blockLabel;
                pendingEvents.push({
                    playerId: player.id,
                    text,
                    color: '#4cd137',
                    type: 'shield_block',
                    diff: 0,
                    animateShield: shouldAnimateShield || true
                });
            } else if (shieldDiff !== 0 && !isShieldBrokenReset) {
                const text = (shieldDiff > 0 ? '+' : '') + shieldDiff + ' ⛨';
                const color = shieldDiff > 0 ? '#4cd137' : '#e17055';
                pendingEvents.push({
                    playerId: player.id,
                    text,
                    color,
                    type: 'shield',
                    diff: shieldDiff,
                    animateShield: shouldAnimateShield
                });
            }

            // 2. 齒輪 (生命值) 變動
            if (gearDiff !== 0) {
                let text = (gearDiff > 0 ? '+' : '') + gearDiff + ' GP';
                let color = gearDiff > 0 ? '#00d2d3' : '#ff4757';
                if (gearDiff < 0) {
                    if (player.isEjected) {
                        text = (window.i18n ? window.i18n.t('ui.combat_float.ejected') : null) || '☠ 遭吞噬出局!';
                    } else if (gameState.gameMode === '3P' || gameState.sinTargetingMode === 'default') {
                        text = (window.i18n ? window.i18n.t('ui.combat_float.penalty_max') : null) || '-1 GP (最高刻度處決)';
                    } else if (gameState.sinTargetingMode === 'sin') {
                        text = (window.i18n ? window.i18n.t('ui.combat_float.penalty_sin') : null) || '-1 GP (時之惡侵蝕)';
                    }
                }
                pendingEvents.push({
                    playerId: player.id,
                    text,
                    color,
                    type: 'gear',
                    diff: gearDiff
                });
            }

            // 3. MP 變動
            const manaDiff = player.mana - last.mana;
            if (manaDiff !== 0) {
                // 若幼體時魔使用護盾抵免傷害 (mana 耗盡且開啟 shieldUsed)
                if (player.type === '時魔' && player.shieldUsed && !last.shieldUsed && manaDiff < 0 && gearDiff === 0) {
                    const text = (window.i18n ? window.i18n.t('ui.combat_float.shield_block') : null) || '⛨ 護盾抵免!';
                    pendingEvents.push({
                        playerId: player.id,
                        text,
                        color: '#4cd137',
                        type: 'shield',
                        diff: 0
                    });
                } else if (player.type === '時之惡' && manaDiff > 0 && gearDiff === 0) {
                    const tpl = window.i18n ? window.i18n.t('ui.combat_float.sin_recharge') : null;
                    const text = tpl ? tpl.replace('{diff}', manaDiff) : `+${manaDiff} MP (惡念充能)`;
                    pendingEvents.push({
                        playerId: player.id,
                        text,
                        color: '#a29bfe',
                        type: 'mana',
                        diff: manaDiff
                    });
                } else {
                    const text = (manaDiff > 0 ? '+' : '') + manaDiff + ' MP';
                    const color = manaDiff > 0 ? '#4cd137' : '#e17055';
                    pendingEvents.push({
                        playerId: player.id,
                        text,
                        color,
                        type: 'mana',
                        diff: manaDiff
                    });
                }
            }
        }

        // 更新記錄
        lastPlayerStats[player.id] = {
            mana: player.mana,
            gearCards: player.gearCards,
            d6Die: (typeof player.d6Die === 'number') ? player.d6Die : 0,
            shieldUsed: !!player.shieldUsed,
            currentClockPosition: player.currentClockPosition,
            gameRound: currentGameRound
        };
    });

    if (currentGameRound !== null) {
        lastStatsGameRound = currentGameRound;
    }

    if (pendingEvents.length === 0) return;

    // 依序或立即觸發特效
    pendingEvents.forEach(evt => {
        if (window.EffectQueue && window.EffectQueue.isEnabled()) {
            window.EffectQueue.enqueue(() => {
                triggerFloat(evt.playerId, evt.text, evt.color, evt.type, evt.diff);
            });
        } else {
            triggerFloat(evt.playerId, evt.text, evt.color, evt.type, evt.diff);
        }
    });
}

function triggerFloat(playerId, text, color, type, diff) {
    let targetEl = null;
    let cardEl = null;
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1';

    // 僅 GP／護盾損失視為受擊；MP 花費與護盾抵免只顯示浮字，不觸發受擊特效
    const isDamageHit = type !== 'mana' && type !== 'shield_block' &&
        (diff < 0 || (typeof diff === 'undefined' && (color === '#ff4757' || color === '#e17055')));

    // 向 EffectQueue 註冊本次浮字／震動視覺回饋，讓回合末推進等待真正播畢
    const finishVisual = (typeof window !== 'undefined' && window.EffectQueue && typeof window.EffectQueue.beginVisualEffect === 'function')
        ? window.EffectQueue.beginVisualEffect(isDamageHit ? 600 : 380)
        : null;
    if (finishVisual) {
        const floatDurationMs = isDamageHit ? 450 : 280;
        if (typeof window !== 'undefined' && window.EffectQueue && typeof window.EffectQueue.scheduleVisualTimer === 'function') {
            window.EffectQueue.scheduleVisualTimer(finishVisual, floatDurationMs);
        } else {
            setTimeout(finishVisual, floatDurationMs);
        }
    }

    // 受到懲罰／扣除齒輪或護盾時觸發棋子受擊震動
    if (isDamageHit) {
        if (window.ModernBoard && typeof window.ModernBoard.shakeToken === 'function') {
            window.ModernBoard.shakeToken(playerId, true);
        }
        if (window.gameAudio && typeof window.gameAudio.playDamage === 'function') {
            window.gameAudio.playDamage();
        }
    } else if ((diff > 0 && type === 'mana') || type === 'shield_block') {
        if (window.gameAudio && typeof window.gameAudio.playConfirm === 'function') {
            window.gameAudio.playConfirm();
        }
    }

    if (playerId === humanId) {
        if (type === 'mana') {
            targetEl = document.getElementById('h-mana');
        } else if (type === 'shield' || type === 'shield_block') {
            targetEl = document.getElementById('h-dice') || document.querySelector('.human-top-bar .resource-chip--shield');
        } else {
            targetEl = document.getElementById('h-gear');
        }
        cardEl = document.querySelector('.human-top-bar') || document.getElementById('human-player-area');
        if (!targetEl) targetEl = cardEl;
    } else {
        const cards = (typeof document.querySelectorAll === 'function')
            ? document.querySelectorAll('.player-card')
            : [];
        cardEl = Array.from(cards).find(el => ((el.dataset ? el.dataset.id : el.getAttribute?.('data-id')) === String(playerId))) || null;
        targetEl = cardEl;
    }

    // 受到懲罰／扣除齒輪或護盾時觸發卡片受擊震動動態與音效
    if (isDamageHit) {
        if (cardEl && cardEl.classList) {
            if (cardShakeTimers && cardShakeTimers.has(cardEl)) {
                clearTimeout(cardShakeTimers.get(cardEl));
            }
            cardEl.classList.remove('card-damage-shake');
            void cardEl.offsetWidth; // 強制重排以重啟動畫
            cardEl.classList.add('card-damage-shake');
            const tid = setTimeout(() => {
                if (cardShakeTimers) cardShakeTimers.delete(cardEl);
                if (cardEl && cardEl.classList) cardEl.classList.remove('card-damage-shake');
            }, 450);
            if (cardShakeTimers) cardShakeTimers.set(cardEl, tid);
        }

        // 當玩家1齒輪 (GP) 被扣減時，觸發畫面晃動特效
        if (playerId === humanId && type === 'gear' && typeof diff === 'number' && diff < 0) {
            triggerScreenShake();
        }
    }

    // 優先以鐘面上實體角色棋子 (Token) 的螢幕座標作為浮動戰鬥文字起點
    let tokenScreenPos = null;
    if (window.ModernBoard && typeof window.ModernBoard.getTokenScreenPosition === 'function') {
        tokenScreenPos = window.ModernBoard.getTokenScreenPosition(playerId);
    }

    spawnFloatingText(targetEl, text, color, playerId, tokenScreenPos);
}

// 玩家1齒輪扣除畫面震動特效
function triggerScreenShake() {
    if (window.UI_CONFIG && (window.UI_CONFIG.SCREEN_SHAKE === false || window.UI_CONFIG.REDUCED_MOTION === true)) return;
    const body = document.body;
    if (!body || !body.classList) return;
    if (screenShakeTimer !== null) {
        clearTimeout(screenShakeTimer);
        screenShakeTimer = null;
    }
    body.classList.remove('screen-damage-shake');
    void body.offsetWidth; // 強制重排以重新觸發動畫
    body.classList.add('screen-damage-shake');
    screenShakeTimer = setTimeout(() => {
        screenShakeTimer = null;
        body.classList.remove('screen-damage-shake');
    }, 450);
}

function spawnFloatingText(targetEl, text, color, playerId, customScreenPos) {
    let centerX = 0, topY = 0;
    if (customScreenPos && typeof customScreenPos.x === 'number' && typeof customScreenPos.y === 'number') {
        centerX = customScreenPos.x;
        topY = customScreenPos.y - 14;
    } else if (targetEl) {
        const rect = targetEl.getBoundingClientRect();
        centerX = rect.left + rect.width / 2;
        topY = rect.top;
    } else {
        centerX = window.innerWidth / 2;
        topY = window.innerHeight / 2;
    }

    // 計算同一目標短時間內的錯位偏移，避免重疊
    const now = Date.now();
    const key = playerId || 'global';
    let offsetInfo = lastSpawnOffsets.get(key) || { time: 0, count: 0 };
    if (now - offsetInfo.time > 800) {
        offsetInfo = { time: now, count: 0 };
    } else {
        offsetInfo.count++;
        offsetInfo.time = now;
    }
    lastSpawnOffsets.set(key, offsetInfo);

    // 每連續疊加一個數字，Y 軸微幅上移 18px，X 軸微幅交錯 12px
    const offsetY = offsetInfo.count * -18;
    const offsetX = (offsetInfo.count % 2 === 1 ? 14 : (offsetInfo.count === 0 ? 0 : -14));

    const el = document.createElement('div');
    el.className = 'floating-text combat-float-text';
    el.textContent = text;
    el.style.color = color;
    el.style.left = `${centerX + offsetX}px`;
    el.style.top = `${topY + offsetY}px`;
    document.body.appendChild(el);
    setTimeout(() => { el.remove(); }, 1800);
}

// --- 繪製時之惡索命紅線 ---
function drawSinTargetLines(gameState) {
    const svg = document.getElementById('connection-lines');
    if (!svg) return;
    svg.innerHTML = '';

    const sinPlayer = gameState.players.find(p => p.type === '時之惡' && !p.isEjected);
    if (!sinPlayer || !sinPlayer.currentClockPosition) return;

    const mode = gameState.sinTargetingMode || 'default';
    if (mode !== 'sin') return;

    const sinPos = sinPlayer.currentClockPosition;
    const candidates = gameState.players.filter(p => (p.type === '時魔' || p.type === '受詛者' || p.type === '天使') && !p.isEjected && p.currentClockPosition);
    if (candidates.length === 0) return;

    let minDist = 100;
    candidates.forEach(p => {
        const dist = getUIDistance(sinPos, p.currentClockPosition);
        if (dist < minDist) minDist = dist;
    });

    const radius = 190;
    const centerX = 250;
    const centerY = 250;
    const getCoords = (pos) => {
        const angleDeg = pos * 30 - 90;
        const angleRad = angleDeg * (Math.PI / 180);
        return { x: centerX + radius * Math.cos(angleRad), y: centerY + radius * Math.sin(angleRad) };
    };
    const start = getCoords(sinPos);

    candidates.forEach(p => {
        if (getUIDistance(sinPos, p.currentClockPosition) === minDist) {
            const end = getCoords(p.currentClockPosition);
            const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
            line.setAttribute("x1", start.x);
            line.setAttribute("y1", start.y);
            line.setAttribute("x2", end.x);
            line.setAttribute("y2", end.y);
            line.setAttribute("class", "sin-line");
            svg.appendChild(line);
        }
    });
}

// =========================================================
// 重要資訊訊息顯示欄 (MajorEventBanner)
// 僅顯示最新 1 條高影響戰局變化（排除一般流水帳），視窗空間不足時自動隱藏
// =========================================================
const MajorEventBanner = (() => {
    const IDLE_STATE = {
        level: 'idle',
        icon: 'campaign',
        tag: '重要戰報',
        text: '尚未發生重大戰局變化（點擊查看詳細日誌）',
        roundLabel: ''
    };

    let bound = false;
    let lastEvent = { ...IDLE_STATE };

    function cleanDisplayText(raw) {
        return String(raw || '')
            .replace(/^[☠◆※⛨✦◈▲⏱️\s]+/u, '')
            .replace(/齒局/g, 'GP')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function getCurrentRoundLabel() {
        const gs = (typeof window !== 'undefined') ? window.globalGameState : null;
        if (!gs || typeof gs.gameRound !== 'number') return '';
        const r = Math.min(12, Math.max(1, Number(gs.roundMarker) || 1));
        return `第${gs.gameRound}局·R${r}`;
    }

    // 嚴格白名單分類：僅高影響戰局變化回傳事件物件，一般操作日誌回傳 null
    function classifyLogMessage(rawMsg) {
        if (typeof rawMsg !== 'string') return null;
        const msg = rawMsg.trim();
        if (!msg) return null;

        // 排除系統雜訊、失敗提示與一般流水帳
        if (
            msg.startsWith('---') ||
            msg.startsWith('===') ||
            msg.includes('[計時器]') ||
            msg.includes('【自動流程】') ||
            msg.includes('無法發動') ||
            msg.includes('MP 不足') ||
            msg.includes('選擇不消耗護盾') ||
            msg.includes('已使用過')
        ) {
            return null;
        }

        // 1. 危急紅 (danger)：吞噬、勝負揭曉、飢餓懲罰、扣除 GP
        if (msg.includes('【吞噬】') || msg.includes('被吞噬出局')) {
            return { level: 'danger', icon: 'skull', tag: '吞噬', text: cleanDisplayText(msg) };
        }
        if (msg.includes('遊戲結束：')) {
            return { level: 'danger', icon: 'emoji_events', tag: '戰局終結', text: cleanDisplayText(msg) };
        }
        if (msg.includes('【時之惡懲罰】')) {
            return { level: 'danger', icon: 'warning', tag: '飢餓懲罰', text: cleanDisplayText(msg) };
        }
        if (
            msg.includes('扣除 1 齒局') ||
            msg.includes('扣除 1 GP') ||
            msg.includes('扣除 2 GP') ||
            msg.includes('護盾耗盡，扣除') ||
            msg.includes('無可用護盾，扣除')
        ) {
            return { level: 'danger', icon: 'bolt', tag: '扣除 GP', text: cleanDisplayText(msg) };
        }

        // 2. 規則紫 (rule)：時之惡改變受罰規則、能力封鎖、12 死亡時刻
        if (msg.includes('懲罰規則變更為')) {
            return { level: 'rule', icon: 'gavel', tag: '規則異變', text: cleanDisplayText(msg) };
        }
        if (msg.includes('發動「封鎖」')) {
            return { level: 'rule', icon: 'lock', tag: '能力封鎖', text: cleanDisplayText(msg) };
        }
        if (msg.includes('【死亡時刻】')) {
            return { level: 'rule', icon: 'hourglass_disabled', tag: '死亡時刻', text: cleanDisplayText(msg) };
        }
        if (msg.includes('【天使飛翔】')) {
            return { level: 'rule', icon: 'flight', tag: '天使飛翔', text: cleanDisplayText(msg) };
        }
        if (msg.includes('【天使暗標】')) {
            return { level: 'rule', icon: 'visibility_off', tag: '天使暗標', text: cleanDisplayText(msg) };
        }

        // 3. 覺醒金 (gold)：進化成功、天使覺醒、完全狩獵、受詛者任務達成、落後追趕
        if (msg.includes('【進化成功】')) {
            return { level: 'gold', icon: 'auto_awesome', tag: '進化覺醒', text: cleanDisplayText(msg) };
        }
        if (msg.includes('【天使覺醒】')) {
            return { level: 'gold', icon: 'auto_awesome', tag: '天使覺醒', text: cleanDisplayText(msg) };
        }
        if (msg.includes('完全狩獵')) {
            return { level: 'gold', icon: 'military_tech', tag: '完全狩獵', text: cleanDisplayText(msg) };
        }
        if (msg.includes('【受詛者】') && msg.includes('任務達成')) {
            return { level: 'gold', icon: 'stars', tag: '任務達成', text: cleanDisplayText(msg) };
        }
        if (msg.includes('【落後追趕】')) {
            return { level: 'gold', icon: 'trending_up', tag: '落後追趕', text: cleanDisplayText(msg) };
        }

        // 4. 守護青 (shield)：受詛者保護、天使守護、幼體 MP 抵擋、護盾抵消懲罰、受詛者補盾
        if (msg.includes('【受詛者保護】')) {
            return { level: 'shield', icon: 'shield', tag: '護盾守護', text: cleanDisplayText(msg) };
        }
        if (msg.includes('【天使守護】')) {
            return { level: 'shield', icon: 'shield', tag: '天使守護', text: cleanDisplayText(msg) };
        }
        if (msg.includes('【幼體防禦】')) {
            return { level: 'shield', icon: 'security', tag: 'MP 抵擋', text: cleanDisplayText(msg) };
        }
        if (msg.includes('護盾抵消懲罰')) {
            return { level: 'shield', icon: 'verified_user', tag: '護盾抵消', text: cleanDisplayText(msg) };
        }
        if (msg.includes('【受詛者補盾】')) {
            return { level: 'shield', icon: 'add_moderator', tag: '護盾回復', text: cleanDisplayText(msg) };
        }

        return null;
    }

    const SETTLE_DELAY_MS = 3500;
    let settleTimer = null;
    let settlePaused = false;
    let isReadingState = false;

    function notifyReadingPauseChange() {
        if (typeof window !== 'undefined' && window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.syncReadingPause === 'function') {
            window.AutoNextRoundTimer.syncReadingPause();
        }
    }

    function clearSettleTimer() {
        if (settleTimer !== null) {
            clearTimeout(settleTimer);
            settleTimer = null;
        }
    }

    function scheduleSettle(bar) {
        clearSettleTimer();
        if (settlePaused || !bar || !lastEvent || lastEvent.level === 'idle') return;
        settleTimer = setTimeout(() => {
            settleTimer = null;
            if (!settlePaused && bar.classList) {
                bar.classList.add('is-settled');
            }
        }, SETTLE_DELAY_MS);
    }

    function updateSpaceVisibility() {
        if (typeof document === 'undefined' || typeof window === 'undefined') return;
        const bar = document.getElementById('major-event-bar');
        if (!bar) return;

        const w = window.innerWidth || 0;
        const h = window.innerHeight || 0;
        let insufficient = (h > 0 && h <= 600) || (w > 0 && w < 360) || (w > 0 && w <= 480 && h > 0 && h <= 700);

        if (!insufficient) {
            const gameContent = document.getElementById('game-content');
            const isGameVisible = !gameContent || gameContent.classList.contains('active-tab') || gameContent.classList.contains('active');
            if (isGameVisible) {
                const mainArea = document.querySelector('#game-content .main-area');
                if (mainArea && typeof mainArea.getBoundingClientRect === 'function') {
                    const rect = mainArea.getBoundingClientRect();
                    if (rect.height > 0 && rect.height < 320) {
                        insufficient = true;
                    }
                }
            }
        }

        bar.classList.toggle('is-space-hidden', insufficient);
    }

    function ensureBound() {
        if (bound || typeof document === 'undefined') return;
        const bar = document.getElementById('major-event-bar');
        if (!bar) return;
        bound = true;

        // 點擊事件由 ui.js 的 .game-log-open-btn 事件委派統一開啟 #game-log-modal-overlay，避免重複觸發
        if (typeof bar.addEventListener === 'function') {
            bar.addEventListener('mouseenter', () => {
                settlePaused = true;
                isReadingState = true;
                clearSettleTimer();
                notifyReadingPauseChange();
            });
            bar.addEventListener('focusin', () => {
                settlePaused = true;
                isReadingState = true;
                clearSettleTimer();
                notifyReadingPauseChange();
            });
            const resumeSettle = () => {
                settlePaused = false;
                isReadingState = false;
                if (lastEvent && lastEvent.level !== 'idle' && bar.classList && !bar.classList.contains('is-settled')) {
                    scheduleSettle(bar);
                }
                notifyReadingPauseChange();
            };
            bar.addEventListener('mouseleave', resumeSettle);
            bar.addEventListener('focusout', resumeSettle);
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('resize', updateSpaceVisibility);
        }
        updateSpaceVisibility();
    }

    function render(evt, shouldFlash) {
        lastEvent = { ...evt };
        if (typeof document === 'undefined') return;
        ensureBound();

        const bar = document.getElementById('major-event-bar');
        if (!bar) return;

        const iconEl = document.getElementById('major-event-icon');
        const tagEl = document.getElementById('major-event-tag');
        const textEl = document.getElementById('major-event-text');
        const roundEl = document.getElementById('major-event-round');

        bar.setAttribute('data-level', evt.level || 'idle');
        if (iconEl) iconEl.textContent = evt.icon || 'campaign';
        if (tagEl) tagEl.textContent = evt.tag || '重要戰報';
        if (textEl) textEl.textContent = evt.text || '';
        if (roundEl) roundEl.textContent = evt.roundLabel || '';

        const fullTip = evt.level === 'idle'
            ? '點擊開啟完整遊戲日誌'
            : `[${evt.tag}] ${evt.text}${evt.roundLabel ? ` (${evt.roundLabel})` : ''}｜點擊開啟完整遊戲日誌`;
        bar.setAttribute('title', fullTip);

        clearSettleTimer();
        if (bar.classList) {
            bar.classList.remove('is-settled');
        }
        if (shouldFlash && bar.classList) {
            bar.classList.remove('is-flash');
            void bar.offsetWidth;
            bar.classList.add('is-flash');
        }
        if (shouldFlash && evt.level && evt.level !== 'idle') {
            scheduleSettle(bar);
        }
        updateSpaceVisibility();
    }

    function push(evt) {
        if (!evt || !evt.text) return;
        render({
            level: evt.level || 'gold',
            icon: evt.icon || 'campaign',
            tag: evt.tag || '重要戰報',
            text: cleanDisplayText(evt.text),
            roundLabel: evt.roundLabel !== undefined ? evt.roundLabel : getCurrentRoundLabel()
        }, true);
    }

    function parseAndPushFromLog(rawMsg) {
        const classified = classifyLogMessage(rawMsg);
        if (!classified) return false;
        push(classified);
        return true;
    }

    function reset() {
        render(IDLE_STATE, false);
    }

    function getLastEvent() {
        return { ...lastEvent };
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', ensureBound);
        } else {
            ensureBound();
        }
    }

    return {
        SETTLE_DELAY_MS,
        push,
        parseAndPushFromLog,
        classifyLogMessage,
        reset,
        updateSpaceVisibility,
        getLastEvent,
        isReading: () => isReadingState
    };
})();

if (typeof window !== 'undefined') {
    window.processFloatingText = processFloatingText;
    window.resetPlayerStatsTracking = resetPlayerStatsTracking;
    window.triggerFloat = triggerFloat;
    window.spawnFloatingText = spawnFloatingText;
    window.drawSinTargetLines = drawSinTargetLines;
    window.MajorEventBanner = MajorEventBanner;
}

function getUIDistance(pos1, pos2) {
    const diff = Math.abs(pos1 - pos2);
    return Math.min(diff, 12 - diff);
}

