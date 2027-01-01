// config.js - 遊戲全域設定檔

window.globalGameState = null; 

// 1. 系統開關 (System Toggles)
// 0. 核心資料識別碼（獨立於自然語言，供邏輯判定與多語系/語音索引使用）
window.GAME_IDS = {
    ROLES: {
        HOUR: 'hour',
        MINUTE: 'min',
        SECOND: 'sec'
    },
    TYPES: {
        TIME_DEMON: 'demon',
        TIME_SIN: 'sin',
        CURSED_ONE: 'scz',
        YOUNG_DEMON: 'young_demon',
        ANGEL: 'angel'
    },
    AGE_GROUPS: {
        CHILD: 'child',
        YOUTH: 'youth',
        ADULT: 'adult',
        MIDDLE: 'middle'
    }
};

// 雙向相容層 (Legacy Adapter)
window.getNormalizedRole = function (role) {
    if (!role) return '';
    if (role === '時針' || role === 'hour' || role === 'Hour Hand') return 'hour';
    if (role === '分針' || role === 'min' || role === 'Minute Hand') return 'min';
    if (role === '秒針' || role === 'sec' || role === 'Second Hand') return 'sec';
    return role;
};

window.getNormalizedType = function (type) {
    if (!type) return '';
    if (type === '時魔' || type === 'demon' || type === 'Time Demon') return 'demon';
    if (type === '時之惡' || type === 'sin' || type === 'Time Sin') return 'sin';
    if (type === '受詛者' || type === 'scz' || type === 'Cursed One') return 'scz';
    if (type === '天使' || type === 'angel' || type === 'Angel') return 'angel';
    if (type === '幼體時魔' || type === '時魔幼體' || type === 'young_demon' || type === 'Young Demon') return 'young_demon';
    return type;
};

function isTimeDemon(player) {
    return Boolean(player && window.getNormalizedType(player.type) === window.GAME_IDS.TYPES.TIME_DEMON);
}

function isEvolvedTimeDemon(player) {
    if (!isTimeDemon(player)) return false;
    const role = window.getNormalizedRole(player.roleCard);
    return role === window.GAME_IDS.ROLES.HOUR || role === window.GAME_IDS.ROLES.MINUTE || role === window.GAME_IDS.ROLES.SECOND;
}

function isYoungTimeDemon(player) {
    if (!isTimeDemon(player) || isEvolvedTimeDemon(player)) return false;
    const roleText = String(player.roleCard || '');
    return roleText.includes('幼') || window.getNormalizedType(roleText) === window.GAME_IDS.TYPES.YOUNG_DEMON;
}

function isTimeSin(player) {
    return Boolean(player && window.getNormalizedType(player.type) === window.GAME_IDS.TYPES.TIME_SIN);
}

function isCursedOne(player) {
    return Boolean(player && window.getNormalizedType(player.type) === window.GAME_IDS.TYPES.CURSED_ONE);
}

function isAngel(player) {
    return Boolean(player && window.getNormalizedType(player.type) === window.GAME_IDS.TYPES.ANGEL);
}

// 唯一待決操作規格表（固定優先序）：統一管理旗標欄位、擁有者欄位、人類歸屬、作用域與專屬暫存清理欄位
const PENDING_PROMPT_SPECS = Object.freeze([
    Object.freeze({
        type: 'sin_pre_round_discard',
        flagField: 'waitingSinPreRoundDiscard',
        ownerField: 'waitingSinPreRoundDiscardPlayerId',
        humanBound: true,
        scope: 'player',
        cleanupFields: Object.freeze(['sinPreRoundDiscardOptions'])
    }),
    Object.freeze({
        type: 'second_hand_final',
        flagField: 'waitingSecondHandFinalChoice',
        ownerField: 'waitingSecondHandFinalChoicePlayerId',
        humanBound: true,
        scope: 'player',
        cleanupFields: Object.freeze(['secondHandPendingCards', 'secondHandRevealedChoices'])
    }),
    Object.freeze({
        type: 'angel_bid_first',
        flagField: 'waitingAngelHumanBidFirst',
        ownerField: null,
        humanBound: true,
        scope: 'player',
        cleanupFields: Object.freeze([])
    }),
    Object.freeze({
        type: 'angel_open_bid_ack',
        flagField: 'waitingAngelOpenBidAck',
        ownerField: null,
        humanBound: true,
        scope: 'shared',
        cleanupFields: Object.freeze([])
    }),
    Object.freeze({
        type: 'minute_bid',
        flagField: 'currentRoundAIChoices',
        ownerField: null,
        humanBound: true,
        scope: 'shared',
        cleanupFields: Object.freeze([])
    }),
    Object.freeze({
        type: 'minute_clash',
        flagField: 'isPlayingMinuteClash',
        ownerField: null,
        humanBound: false,
        scope: 'global',
        cleanupFields: Object.freeze([])
    }),
    Object.freeze({
        type: 'hour_selection',
        flagField: 'waitingHourChoice',
        ownerField: 'waitingHourChoicePlayerId',
        humanBound: true,
        scope: 'shared',
        cleanupFields: Object.freeze([])
    }),
    Object.freeze({
        type: 'minute_hand_move',
        flagField: 'waitingMinuteHandChoice',
        ownerField: 'waitingMinuteHandChoicePlayerId',
        humanBound: true,
        scope: 'player',
        cleanupFields: Object.freeze([])
    }),
    Object.freeze({
        type: 'ability_choice',
        flagField: 'waitingAbilityChoice',
        ownerField: 'waitingAbilityChoicePlayerId',
        humanBound: true,
        scope: 'player',
        cleanupFields: Object.freeze([])
    }),
    Object.freeze({
        type: 'angel_protect',
        flagField: 'waitingAngelProtectChoice',
        ownerField: 'waitingAngelProtectPlayerId',
        humanBound: true,
        scope: 'player',
        cleanupFields: Object.freeze(['angelProtectTargets'])
    }),
    Object.freeze({
        type: 'cursed_protect',
        flagField: 'waitingCursedProtectChoice',
        ownerField: 'waitingCursedProtectPlayerId',
        humanBound: true,
        scope: 'player',
        cleanupFields: Object.freeze(['cursedProtectTargets'])
    }),
    Object.freeze({
        type: 'angel_flight',
        flagField: 'waitingAngelFlightChoice',
        ownerField: 'waitingAngelFlightPlayerId',
        humanBound: true,
        scope: 'player',
        cleanupFields: Object.freeze(['angelFlightTargets'])
    })
]);

function resolveHumanIdForStatus(humanId) {
    if (humanId) return humanId;
    if (typeof window !== 'undefined' && typeof window.getEffectiveHumanPlayerId === 'function') {
        return window.getEffectiveHumanPlayerId();
    }
    if (typeof getEffectiveHumanPlayerId === 'function') {
        return getEffectiveHumanPlayerId();
    }
    return (typeof window !== 'undefined' && window.GAME_CONFIG && window.GAME_CONFIG.defaultHumanId) || 'SM_1';
}

function isSpecActiveGlobal(gameState, spec) {
    if (!gameState || !spec) return false;
    if (spec.type === 'minute_bid') {
        return gameState.currentRoundAIChoices !== null && gameState.currentRoundAIChoices !== undefined;
    }
    if (spec.type === 'hour_selection') {
        return Boolean(
            gameState.waitingHourChoice ||
            (Array.isArray(gameState.currentDrawnHourCards) && gameState.currentDrawnHourCards.length > 0) ||
            (Array.isArray(gameState.hourPickOrder) && gameState.hourPickOrder.length > 0)
        );
    }
    return Boolean(gameState[spec.flagField]);
}

function isSpecBoundToHuman(gameState, spec, humanId, human, isOnline) {
    if (!gameState || !spec || !spec.humanBound) return false;
    if (spec.type === 'minute_bid') {
        if (gameState.currentRoundAIChoices === null || gameState.currentRoundAIChoices === undefined) return false;
        if (human && human.isEjected === true) {
            return !isOnline;
        }
        if (isOnline && human && human.hasPlayedMinute) {
            return false;
        }
        if (human && Array.isArray(human.hand) && human.hand.length === 0) {
            return false;
        }
        return true;
    }
    if (spec.type === 'hour_selection') {
        if (!gameState.waitingHourChoice) return false;
        const ownerId = gameState.waitingHourChoicePlayerId || null;
        return !ownerId || ownerId === humanId;
    }
    if (spec.type === 'angel_bid_first') {
        if (!gameState.waitingAngelHumanBidFirst) return false;
        if (human && Array.isArray(gameState.players)) {
            const hasAngelSeat = gameState.players.some(p => p && isAngel(p));
            if (hasAngelSeat && !isAngel(human)) return false;
        }
        return true;
    }
    if (!gameState[spec.flagField]) return false;
    if (spec.ownerField) {
        const ownerId = gameState[spec.ownerField] || null;
        return !ownerId || ownerId === humanId;
    }
    return true;
}

function inspectPendingPrompts(gameState, humanId, human, isOnline) {
    if (!gameState) {
        return { activePrompt: null, humanMatchedPrompt: null };
    }
    let activePrompt = null;
    let humanMatchedPrompt = null;
    for (let i = 0; i < PENDING_PROMPT_SPECS.length; i++) {
        const spec = PENDING_PROMPT_SPECS[i];
        if (!activePrompt && isSpecActiveGlobal(gameState, spec)) {
            const ownerId = spec.ownerField ? (gameState[spec.ownerField] || null) : null;
            activePrompt = { type: spec.type, playerId: ownerId, scope: spec.scope };
        }
        if (!humanMatchedPrompt && isSpecBoundToHuman(gameState, spec, humanId, human, isOnline)) {
            const ownerId = spec.ownerField ? (gameState[spec.ownerField] || humanId || null) : (humanId || null);
            humanMatchedPrompt = { type: spec.type, playerId: ownerId, scope: spec.scope };
        }
        if (activePrompt && humanMatchedPrompt) break;
    }
    return { activePrompt, humanMatchedPrompt };
}

function evaluateSurvivingHumanEligibility(gameState, human) {
    // 手牌資料異常：保守回傳不可觀戰加速
    if (!Array.isArray(human.hand)) {
        return { status: 'active_without_hand', reason: 'malformed_hand' };
    }
    if (human.hand.length > 0) {
        return { status: 'active', reason: 'has_hand_cards' };
    }

    // 兩層式 0 手牌資格判定（能力資格 + 剩餘回合操作機會）
    const isPure = (typeof window !== 'undefined' && typeof window.isPureMode === 'function')
        ? window.isPureMode(gameState.gameMode)
        : (typeof gameState.gameMode === 'string' && gameState.gameMode.startsWith('PURE'));
    if (isPure || human.type === 'pure') {
        return { status: 'no_actions_left', reason: 'pure_no_hand' };
    }

    const abilitiesEnabled = Boolean(
        (typeof GAME_CONFIG !== 'undefined' && GAME_CONFIG)
            ? GAME_CONFIG.enableAbilities
            : (typeof window !== 'undefined' && window.GAME_CONFIG && window.GAME_CONFIG.enableAbilities)
    );
    const mana = (typeof human.mana === 'number' && Number.isFinite(human.mana)) ? human.mana : 0;
    const d6Die = (typeof human.d6Die === 'number' && Number.isFinite(human.d6Die)) ? human.d6Die : 0;
    const hourDeckLen = Array.isArray(gameState.hourDeck) ? gameState.hourDeck.length : null;
    if (hourDeckLen === null) {
        return { status: 'active_without_hand', reason: 'malformed_hour_deck' };
    }

    const costs = (typeof window !== 'undefined' && window.GAME_DATA && window.GAME_DATA.ABILITY_COSTS) || {};
    const roleNorm = (typeof window !== 'undefined' && typeof window.getNormalizedRole === 'function')
        ? window.getNormalizedRole(human.roleCard)
        : human.roleCard;

    // 幼體時魔：幼體防禦為被動自動；若已達成進化條件則保守保留 active_without_hand
    if (isYoungTimeDemon(human)) {
        const evoCheckFn = (typeof window !== 'undefined' && typeof window.checkEvolutionCondition === 'function')
            ? window.checkEvolutionCondition
            : null;
        if (evoCheckFn) {
            try {
                const res = evoCheckFn(human);
                if (res && res.met) {
                    return { status: 'active_without_hand', reason: 'pending_evolution' };
                }
            } catch (_) {
                return { status: 'active_without_hand', reason: 'evolution_check_error' };
            }
        }
        return { status: 'no_actions_left', reason: 'young_demon_no_hand' };
    }

    // 分針：需 pickedHourThisTurn，0 手牌不可能取得小時卡
    if (isTimeDemon(human) && roleNorm === 'min') {
        return { status: 'no_actions_left', reason: 'minute_hand_no_hand' };
    }

    // 秒針：蓋 2 張需 hand.length >= 2，1/60 互換需手牌含 1 或 60
    if (isTimeDemon(human) && roleNorm === 'sec') {
        return { status: 'no_actions_left', reason: 'second_hand_no_hand' };
    }

    // 時針：頂牌移底未鎖 preMinute，只要異能開啟且 MP >= 1 且牌庫非空即可於 idle 操作
    if (isTimeDemon(human) && roleNorm === 'hour') {
        const moveCost = costs.TIME_HAND_MOVE || 1;
        if (abilitiesEnabled && mana >= moveCost && hourDeckLen > 0) {
            return { status: 'active_without_hand', reason: 'hour_hand_top_to_bottom_available' };
        }
        return { status: 'no_actions_left', reason: 'hour_hand_no_actions' };
    }

    // 時之惡：現行引擎於 0 手牌時同步略過 preMinute 暫停，無可點擊操作入口
    if (isTimeSin(human)) {
        return { status: 'no_actions_left', reason: 'sin_no_hand_no_pause' };
    }

    // 受詛者：處決階段遠距守護不受 enableAbilities 限制，只要 d6Die > 0 且場上有存活時魔即可能暫停
    if (isCursedOne(human)) {
        const hasAliveDemon = gameState.players.some(p => p && isTimeDemon(p) && !p.isEjected);
        if (gameState.gameMode !== '3P' && d6Die > 0 && hasAliveDemon) {
            return { status: 'active_without_hand', reason: 'cursed_protect_possible' };
        }
        return { status: 'no_actions_left', reason: 'cursed_no_actions' };
    }

    // 天使：守護（同格隊友、需異能開+MP>=1+已在鐘面）、當回合飛翔尚未結算、或時針覺醒移底
    if (isAngel(human)) {
        const guardCost = costs.ANGEL_GUARDIAN || 1;
        const moveCost = costs.TIME_HAND_MOVE || 1;
        const flightBaseCost = costs.ANGEL_FLIGHT_BASE || 1;
        const hasAliveAlly = gameState.players.some(p => p && !p.isEjected && (isTimeDemon(p) || isCursedOne(p)));
        const canProtect = (
            gameState.gameMode === '5P_ANGEL' &&
            abilitiesEnabled &&
            mana >= guardCost &&
            typeof human.currentClockPosition === 'number' &&
            hasAliveAlly
        );
        const canPendingFlight = Boolean(
            gameState.gameMode === '5P_ANGEL' &&
            abilitiesEnabled &&
            gameState.angelLastPlaceThisTurn &&
            !gameState.angelFlightResolved &&
            mana >= flightBaseCost
        );
        const hourTaken = gameState.players.some(p => p && isTimeDemon(p) && (
            (typeof window !== 'undefined' && typeof window.getNormalizedRole === 'function')
                ? window.getNormalizedRole(p.roleCard) === 'hour'
                : p.roleCard === '時針'
        ));
        const hasAliveYoung = gameState.players.some(p => p && isYoungTimeDemon(p) && !p.isEjected);
        const canHourAwakeMove = (
            abilitiesEnabled &&
            mana >= moveCost &&
            hourDeckLen > 0 &&
            (human.angelAwakening === '時針' || (!human.angelAwakening && !hourTaken && hasAliveYoung))
        );
        if (canProtect || canPendingFlight || canHourAwakeMove) {
            const reason = canProtect
                ? 'angel_protect_possible'
                : (canPendingFlight ? 'angel_flight_possible' : 'angel_hour_awake_possible');
            return { status: 'active_without_hand', reason };
        }
        return { status: 'no_actions_left', reason: 'angel_no_actions' };
    }

    // 未知角色：保守回傳 active_without_hand
    return { status: 'active_without_hand', reason: 'unknown_role' };
}

// 統一狀態判定入口（Single Source of Truth）：固定 9 層優先序，核心／UI／快進／線上共同依據
function evaluateTurnControlState(gameState, humanId = null) {
    const effHumanId = resolveHumanIdForStatus(humanId);
    const isOnline = Boolean(gameState && gameState.isOnlineMatch);

    // 1. 遊戲已結束（ended）
    if (gameState && (gameState.gameEnded || gameState.endGameFinalized)) {
        const { activePrompt } = inspectPendingPrompts(gameState, effHumanId, null, isOnline);
        return {
            validity: 'ended',
            humanId: effHumanId,
            isOnline,
            isHumanEjected: false,
            activePrompt,
            humanPendingPrompt: null,
            staleHumanPrompt: null,
            coreBusy: { code: 'game_ended', category: 'terminal' },
            spectator: { status: 'ended', isSpectator: false, canAccelerate: false, canFastForward: false, reason: 'game_ended' },
            fastForwardBlock: { code: 'game_ended', category: 'terminal' }
        };
    }

    // 2. 遊戲狀態無效（invalid）
    if (
        !gameState ||
        !Array.isArray(gameState.players) ||
        typeof gameState.roundMarker !== 'number' ||
        !Number.isFinite(gameState.roundMarker) ||
        typeof gameState.gameRound !== 'number' ||
        !Number.isFinite(gameState.gameRound)
    ) {
        const { activePrompt } = inspectPendingPrompts(gameState, effHumanId, null, isOnline);
        return {
            validity: 'invalid',
            humanId: effHumanId,
            isOnline,
            isHumanEjected: false,
            activePrompt,
            humanPendingPrompt: null,
            staleHumanPrompt: null,
            coreBusy: null,
            spectator: { status: 'invalid', isSpectator: false, canAccelerate: false, canFastForward: false, reason: 'invalid_state' },
            fastForwardBlock: isOnline
                ? { code: 'online_match', category: 'invalid_state' }
                : { code: 'invalid_state', category: 'invalid_state' }
        };
    }

    // 3. 缺少必要的人類玩家資料（missing_human）
    const human = gameState.players.find(p => p && p.id === effHumanId) || null;
    if (!human) {
        const { activePrompt } = inspectPendingPrompts(gameState, effHumanId, null, isOnline);
        return {
            validity: 'missing_human',
            humanId: effHumanId,
            isOnline,
            isHumanEjected: false,
            activePrompt,
            humanPendingPrompt: null,
            staleHumanPrompt: null,
            coreBusy: null,
            spectator: { status: 'invalid', isSpectator: false, canAccelerate: false, canFastForward: false, reason: 'missing_human' },
            fastForwardBlock: isOnline
                ? { code: 'online_match', category: 'invalid_state' }
                : { code: 'missing_human', category: 'invalid_state' }
        };
    }

    // 4 & 5 & 6. 分開計算全場待決（activePrompt）、人類待決（humanPendingPrompt）與吞噬殘留待決（staleHumanPrompt）
    const isHumanEjected = human.isEjected === true;
    const { activePrompt, humanMatchedPrompt } = inspectPendingPrompts(gameState, effHumanId, human, isOnline);
    const staleHumanPrompt = isHumanEjected ? humanMatchedPrompt : null;
    const humanPendingPrompt = isHumanEjected ? null : humanMatchedPrompt;

    // 7. 核心流程忙碌判定
    let coreBusy = null;
    if (gameState.roundMarker > 12) {
        coreBusy = { code: 'round_over_12', category: 'terminal' };
    } else if (gameState.isPlayingMinuteClash) {
        coreBusy = { code: 'minute_clash', category: 'core_busy' };
    } else if (
        gameState.waitingHourChoice ||
        (Array.isArray(gameState.hourPickOrder) && gameState.hourPickOrder.length > 0) ||
        (Array.isArray(gameState.currentDrawnHourCards) && gameState.currentDrawnHourCards.length > 0)
    ) {
        coreBusy = { code: 'hour_selection_in_progress', category: 'core_busy' };
    } else if (gameState.phase && gameState.phase !== 'idle') {
        coreBusy = { code: 'phase_busy', category: 'core_busy', detail: gameState.phase };
    } else if (activePrompt && !humanPendingPrompt && !staleHumanPrompt) {
        coreBusy = { code: activePrompt.type, category: 'core_busy' };
    }

    // 8. 人類玩家資格判定：已吞噬直接保留 status: 'ejected'，絕不進入存活玩家手牌／能力資格判定
    let baseStatus;
    let baseReason;
    if (isHumanEjected) {
        baseStatus = 'ejected';
        baseReason = staleHumanPrompt ? 'stale_prompt_for_ejected_human' : 'human_ejected';
    } else if (humanPendingPrompt) {
        baseStatus = 'active';
        baseReason = `pending_${humanPendingPrompt.type}`;
    } else {
        const elig = evaluateSurvivingHumanEligibility(gameState, human);
        baseStatus = elig.status;
        baseReason = elig.reason;
    }

    // 9. 分開計算觀戰身分、動畫加速與快進模式權限，並產出一致的 fastForwardBlock
    const isSpectator = Boolean(
        !humanPendingPrompt &&
        !staleHumanPrompt &&
        (baseStatus === 'ejected' || baseStatus === 'no_actions_left')
    );
    const canAccelerate = isSpectator;
    const canFastForward = Boolean(!isOnline && isSpectator);
    const spectator = {
        status: baseStatus,
        isSpectator,
        canAccelerate,
        canFastForward,
        reason: baseReason
    };

    let fastForwardBlock = null;
    if (isOnline) {
        fastForwardBlock = { code: 'online_match', category: 'invalid_state' };
    } else if (staleHumanPrompt) {
        fastForwardBlock = { code: 'stale_prompt_for_ejected_human', category: 'invalid_state', detail: staleHumanPrompt.type };
    } else if (humanPendingPrompt) {
        fastForwardBlock = { code: humanPendingPrompt.type, category: 'human_input' };
    } else if (coreBusy) {
        fastForwardBlock = coreBusy;
    } else if (!canFastForward) {
        fastForwardBlock = { code: 'human_still_eligible', category: 'human_input', detail: baseStatus };
    }

    return {
        validity: 'ok',
        humanId: effHumanId,
        isOnline,
        isHumanEjected,
        activePrompt,
        humanPendingPrompt,
        staleHumanPrompt,
        coreBusy,
        spectator,
        fastForwardBlock
    };
}

// 玩家被吞噬時清除其明確專屬之待決狀態（冪等、不碰全域／共享狀態與無關數值）
function clearPendingPromptsForPlayer(gameState, playerId) {
    if (!gameState || !playerId) return { cleared: [] };
    const cleared = [];
    const targetPlayer = Array.isArray(gameState.players)
        ? gameState.players.find(p => p && p.id === playerId) || null
        : null;

    for (let i = 0; i < PENDING_PROMPT_SPECS.length; i++) {
        const spec = PENDING_PROMPT_SPECS[i];
        if (spec.scope === 'global') continue;

        if (spec.scope === 'player') {
            if (spec.ownerField) {
                if (gameState[spec.ownerField] === playerId) {
                    const hadAny = Boolean(gameState[spec.flagField]) || gameState[spec.ownerField] !== null;
                    gameState[spec.flagField] = false;
                    gameState[spec.ownerField] = null;
                    for (let j = 0; j < spec.cleanupFields.length; j++) {
                        const field = spec.cleanupFields[j];
                        if (field in gameState) gameState[field] = null;
                    }
                    if (hadAny) cleared.push(spec.type);
                }
            } else if (spec.type === 'angel_bid_first') {
                if (gameState.waitingAngelHumanBidFirst && targetPlayer && isAngel(targetPlayer)) {
                    gameState.waitingAngelHumanBidFirst = false;
                    cleared.push(spec.type);
                }
            }
            continue;
        }

        // shared 作用域：僅在 hour_selection 明確指向該玩家時，只清除其個人等待旗標與 ownerId，絕不清除共享牌陣／順序
        if (spec.type === 'hour_selection' && gameState.waitingHourChoicePlayerId === playerId) {
            const hadAny = Boolean(gameState.waitingHourChoice) || gameState.waitingHourChoicePlayerId !== null;
            gameState.waitingHourChoice = false;
            gameState.waitingHourChoicePlayerId = null;
            if (hadAny) cleared.push(spec.type);
        }
    }

    return { cleared };
}

function getActivePendingPrompt(gameState, humanId = null) {
    if (!gameState) return null;
    const ctrl = evaluateTurnControlState(gameState, humanId);
    return ctrl.activePrompt ? { type: ctrl.activePrompt.type, playerId: ctrl.activePrompt.playerId } : null;
}

function hasActivePendingPrompt(gameState, humanId = null) {
    return getActivePendingPrompt(gameState, humanId) !== null;
}

function getHumanSpectatorStatus(gameState, humanId = null) {
    return evaluateTurnControlState(gameState, humanId).spectator;
}

function getFastForwardBlockReason(gameState, humanId = null) {
    return evaluateTurnControlState(gameState, humanId).fastForwardBlock;
}

function createIdleTransientFlags() {
    return {
        currentRoundAIChoices: null,
        currentMinuteChoices: null,
        currentDrawnHourCards: [],
        hourPickOrder: null,
        nextHourPickerIndex: 0,
        waitingHourChoice: false,
        waitingHourChoicePlayerId: null,
        waitingMinuteHandChoice: false,
        waitingMinuteHandChoicePlayerId: null,
        waitingAbilityChoice: false,
        waitingAbilityChoicePlayerId: null,
        waitingSecondHandFinalChoice: false,
        waitingSecondHandFinalChoicePlayerId: null,
        secondHandPendingCards: null,
        secondHandRevealedChoices: null,
        waitingSinPreRoundDiscard: false,
        waitingSinPreRoundDiscardPlayerId: null,
        sinPreRoundDiscardOptions: null,
        waitingCursedProtectChoice: false,
        waitingCursedProtectPlayerId: null,
        cursedProtectTargets: null,
        cursedProtectedIds: null,
        cursedProtectResolved: false,
        waitingAngelProtectChoice: false,
        waitingAngelProtectPlayerId: null,
        angelProtectTargets: null,
        angelProtectedIds: null,
        angelProtectResolved: false,
        waitingAngelFlightChoice: false,
        waitingAngelFlightPlayerId: null,
        angelFlightTargets: null,
        angelFlightResolved: false,
        waitingAngelHumanBidFirst: false,
        waitingAngelOpenBidAck: false,
        pendingAngelOpenBidResolveChoices: null,
        angelRevealedBid: null,
        angelSecretBidThisTurn: false,
        angelLastPlaceThisTurn: false,
        angelWantSecretBid: false,
        pendingDeferredPreciousLocks: [],
        sinPullCostThisTurn: 0,
        sinSkippedBidThisTurn: false,
        sinPullVisualPosition: null,
        isPlayingMinuteClash: false,
        turnHadEjection: false,
        turnHadEvolution: false
    };
}

window.PENDING_PROMPT_SPECS = PENDING_PROMPT_SPECS;
window.isTimeDemon = isTimeDemon;
window.isEvolvedTimeDemon = isEvolvedTimeDemon;
window.isYoungTimeDemon = isYoungTimeDemon;
window.isTimeSin = isTimeSin;
window.isCursedOne = isCursedOne;
window.isAngel = isAngel;
window.evaluateTurnControlState = evaluateTurnControlState;
window.clearPendingPromptsForPlayer = clearPendingPromptsForPlayer;
window.getActivePendingPrompt = getActivePendingPrompt;
window.hasActivePendingPrompt = hasActivePendingPrompt;
window.createIdleTransientFlags = createIdleTransientFlags;
window.getHumanSpectatorStatus = getHumanSpectatorStatus;
window.getFastForwardBlockReason = getFastForwardBlockReason;

window.isPureMode = function (mode) {
    return typeof mode === 'string' && mode.startsWith('PURE');
};

window.isFivePMode = function (mode) {
    return mode === '5P' || mode === '5P_ANGEL';
};

window.getPurePlayerCount = function (mode) {
    if (mode === 'PURE_3P') return 3;
    if (mode === 'PURE_4P') return 4;
    if (mode === 'PURE_5P') return 5;
    return 4;
};

window.GAME_CONFIG = {
    enableAbilities: false, // 預設是否啟用特殊能力 (可被 UI 開關覆蓋)
    testMode: false,        // 預設是否開啟測試模式 (可被 UI 開關覆蓋)
    tutorialMode: true,     // 預設是否開啟新手教學引導模式
    colorblindMode: false,   // 預設是否開啟色盲模式（幾何剪影底盤與高對比角色角標）
    defaultHumanId: 'SM_1',  // 預設人類玩家 ID
    gameMode: '5P',          // 遊戲模式: '5P' (預設)、'5P_ANGEL' (1之惡+1受詛+2時魔+1天使)、'4P' (時魔×3+時之惡×1)、'3P' 或 'PURE_3P' / 'PURE_4P' / 'PURE_5P'
    threePStartingRole: '時針', // 3P 模式下人類玩家初始身份
    purePlayerCount: 4,      // 純競標模式預設人數 (3 / 4 / 5)
    aiDifficulty: 'normal',  // AI 對戰難度: 'normal' (一般，新改良演算法) 或 'easy' (簡單，原始基礎行為)
    interactiveTutorial: false // 是否處於互動式實戰教學關卡
};

// 2. 介面外觀 (UI Appearance)
window.UI_CONFIG = {
    SEQUENTIAL_EFFECTS: true,  // 預設是否啟用「特效依序播放 (逐一發生)」
    EFFECT_INTERVAL_MS: 260,   // 特效逐一播放間隔時間 (毫秒，推薦 200~300ms 輕快節奏)
    SCREEN_SHAKE: true,        // 預設是否啟用「扣除 GP 時畫面震動特效」
    FAN_HAND_LAYOUT: true,     // 預設是否於現代版桌機啟用「扇形手牌列」
    AUTO_NEXT_ROUND_MODE: 'smooth', // 回合自動推進模式: 'smooth' (2.0s/2.5s) | 'relaxed' (3.5s/5.0s) | 'manual'
    AUTO_NEXT_ROUND_PRESETS: {
        smooth: { normalMs: 2000, majorMs: 2500 },
        relaxed: { normalMs: 3500, majorMs: 5000 },
        manual: { normalMs: null, majorMs: null }
    },
    SPECTATOR_AUTO_NEXT_MS: 900, // 確認觀戰且非 manual 時之回合自動推進時間 (毫秒)
    MINUTE_CLASH_TIMING: {
        stageEndSec: 4.25,
        normal: { tailSec: 2.0, totalSec: 6.25, watchdogMs: 8500 },
        spectator: { tailSec: 0.8, totalSec: 5.05, watchdogMs: 7500 }
    },
    LOG_SPEED: 360,          // 日誌顯示速度 (毫秒，越小越快)
    LOG_RETENTION_LIMIT: 200, // 日誌保留上限 (DOM)
    HISTORY_LIMIT: 12,       // 右側歷史記錄顯示的回合數
    LOG_TO_UI: true,         // 是否輸出日誌到 UI
    LOG_TO_CONSOLE: true,    // 是否輸出日誌到瀏覽器 Console
	
	// 手牌排序預設值 ('asc' = 由小到大, 'desc' = 由大到小)
    HAND_SORT_ORDER: 'asc',
    
    // 角色顏色定義
    ROLE_COLORS: {
        '時魔': '#ff6b6b',
        '時之惡': '#feca57',
        '受詛者': '#54a0ff',
        '天使': '#d6f5ff',
        '時針': '#ff9ff3',
        '分針': '#f368e0',
        '秒針': '#00d2d3',
        'demon': '#ff6b6b',
        'sin': '#feca57',
        'scz': '#54a0ff',
        'angel': '#d6f5ff',
        'hour': '#ff9ff3',
        'min': '#f368e0',
        'sec': '#00d2d3',
        'pure': '#a29bfe',
        '純競標': '#a29bfe'
    }
};

// 3. 遊戲核心數據 (Game Data)
window.GAME_DATA = {
    // 角色列表定義 (5P 標準陣容)
    PLAYER_ROLES: [
        { id: 'SM_1', name: '時魔幼體 1', type: '時魔' },
        { id: 'SM_2', name: '時魔幼體 2', type: '時魔' },
        { id: 'SM_3', name: '時魔幼體 3', type: '時魔' },
        { id: 'sin', name: '時之惡', type: '時之惡' },
        { id: 'SCZ', name: '受詛者', type: '受詛者' }
    ],

    // 5P 天使陣容定義 (1 時之惡 + 1 受詛者 + 2 時魔 + 1 天使)
    PLAYER_ROLES_5P_ANGEL: [
        { id: 'SM_1', name: '時魔幼體 1', type: '時魔' },
        { id: 'SM_2', name: '時魔幼體 2', type: '時魔' },
        { id: 'ANGEL', name: '天使', type: '天使' },
        { id: 'sin', name: '時之惡', type: '時之惡' },
        { id: 'SCZ', name: '受詛者', type: '受詛者' }
    ],
    
    // 能力消耗與參數設定 (集中管理平衡數值)
    ABILITY_COSTS: {
        TIME_HAND_MOVE: 1,          // 時針：移牌到底部
        HOUR_HAND_SWAP_TOP: 3,      // 時針：頂牌置換（腳下未鎖定小時卡與牌庫頂牌交換）
        MINUTE_HAND_MOVE: 2,        // 分針：移動至相鄰有牌小時格（全模式統一 2 MP）
        MINUTE_HAND_MOVE_3P: 2,     // 保留相容鍵名，全模式統一 2 MP
        SECOND_HAND_SELECT: 3,      // 秒針：二選一 (5P)
        SECOND_HAND_SELECT_3P: 2,   // 秒針：二選一 (3P 平衡：提昇雙牌伏擊可用性)
        SECOND_HAND_SWAP: 1,        // 秒針：1/60 互換打出
        SIN_PULL: 2,                // 時之惡：牽引吞噬
        SIN_SEAL: 3,                // 時之惡：全場封印
        YOUNG_SHIELD: 3,            // 幼體：護盾
        CURSED_SHIELD_UP: 3,        // 受詛者：消耗 MP 補盾 (+2)
        ANGEL_GUARDIAN: 1,          // 天使：守護同格時魔或受詛者（1 MP + 扣 1 GP）
        ANGEL_FLIGHT_BASE: 1,       // 天使：飛翔移動 1 格
        ANGEL_FLIGHT_CROSS: 2,      // 天使：分針覺醒跨 1 格飛翔（1 + 1 MP）
        ANGEL_SECRET_BID: 1         // 天使：秒針覺醒選擇暗標打出分鐘卡
    },

    // ✅ 小時卡珍貴配置 (幼年 1、少年 4、青年 4、中年 3、死亡 0；共 12 張珍貴卡，1~12 每刻度恰好 1 張)
    HOUR_PRECIOUS_CONFIGS: [
        {   id: 'CFG_1', label: 'hour_rot1',
            mapping: { '幼年': [1], '少年': [3, 6, 10, 12], '青年': [4, 7, 9, 11], '中年': [2, 5, 8] }
        },
        {   id: 'CFG_2', label: 'hour_rot2',
            mapping: { '幼年': [2], '少年': [1, 3, 7, 9], '青年': [4, 6, 11, 12], '中年': [5, 8, 10] }
        },
        {   id: 'CFG_3', label: 'hour_rot3',
            mapping: { '幼年': [3], '少年': [6, 8, 11, 12], '青年': [1, 5, 7, 10], '中年': [2, 4, 9] }
        },
        {   id: 'CFG_4', label: 'hour_rot4',
            mapping: { '幼年': [4], '少年': [1, 2, 8, 10], '青年': [6, 7, 9, 12], '中年': [3, 5, 11] }
        },
        {   id: 'CFG_5', label: 'hour_rot5',
            mapping: { '幼年': [5], '少年': [3, 7, 11, 12], '青年': [1, 6, 8, 9], '中年': [2, 4, 10] }
        },
        {   id: 'CFG_6', label: 'hour_rot6',
            mapping: { '幼年': [6], '少年': [1, 3, 9, 12], '青年': [4, 7, 10, 11], '中年': [2, 5, 8] }
        }
    ],

    // 卡牌基礎設定 (幼年 6、少年 10、青年 10、中年 9、死亡 1，共 36 張)
    HOUR_CARDS: {
        ageGroups: ['幼年', '少年', '青年', '中年', '死亡'],
        countsPerGroup: { '幼年': 6, '少年': 10, '青年': 10, '中年': 9, '死亡': 1 },
        total: 36
    },
    MINUTE_CARDS: { total: 60 }
};

    // 小時卡故事庫已獨立至 locales/stories_data.js，由 window.getHourCardStory 統一存取
    window.GAME_DATA.HOUR_STORIES = window.GAME_DATA.HOUR_STORIES || {};

    // ✅ 互動式實戰教學劇本 (5P 陣容，第 1 局 R1~R12 + 第 2 局 R1)
    window.INTERACTIVE_TUTORIAL_SCRIPT = {
        preciousConfigId: 'CFG_2',
        // 5 位玩家固定手牌（合計 1~60 不重複，順序即各回合出牌參考）
        hands: {
            SM_1: [15, 3, 58, 55, 52, 48, 38, 10, 6, 30, 26, 22],
            SM_2: [59, 50, 36, 54, 4, 25, 32, 21, 57, 29, 56, 46],
            SM_3: [42, 11, 51, 13, 14, 16, 17, 18, 49, 47, 27, 45],
            sin:  [12, 60, 19, 20, 41, 43, 44, 34, 23, 24, 39, 33],
            SCZ:  [9, 53, 1, 2, 7, 5, 40, 37, 8, 35, 28, 31]
        },
        // 依 pop() 順序：陣列前兩張為 R1 翻牌，依此類推
        // R6 特別安排 3 張：翻出 7(青年) 與 3(少年★)，此時牌庫頂為 12(死亡) 供時針移底
        drawnSequenceTopToBottom: [
            // R1
            { number: 3, ageGroup: '幼年' }, { number: 9, ageGroup: '少年' },
            // R2 (雙毒牌避險)
            { number: 11, ageGroup: '少年' }, { number: 12, ageGroup: '青年' },
            // R3 (競標搶進鐘面：2 幼年★)
            { number: 2, ageGroup: '幼年' }, { number: 4, ageGroup: '青年' },
            // R4 (跨時代：6 少年 + 說明時代)
            { number: 6, ageGroup: '少年' }, { number: 8, ageGroup: '中年' },
            // R5 (進化時針：5 中年★)
            { number: 5, ageGroup: '中年' }, { number: 12, ageGroup: '少年' },
            // R6 (翻出 7 青年與 3 少年★，此時牌庫頂為 12 死亡供時針移底)
            { number: 7, ageGroup: '青年' }, { number: 3, ageGroup: '少年' }, { number: 12, ageGroup: '死亡' },
            // R7 (時之惡惡之牽引 + 受詛者鎖 6 青年★)
            { number: 2, ageGroup: '中年' }, { number: 6, ageGroup: '青年' },
            // R8 (受詛者鎖 1 少年★)
            { number: 1, ageGroup: '少年' }, { number: 9, ageGroup: '中年' },
            // R9 (SM_2 進化分針, SM_3 進化秒針)
            { number: 7, ageGroup: '少年' }, { number: 3, ageGroup: '中年' },
            // R10 (秒針雙牌伏擊 + 受詛者鎖 10 中年★)
            { number: 4, ageGroup: '幼年' }, { number: 10, ageGroup: '中年' },
            // R11 (分針跳躍移動)
            { number: 11, ageGroup: '中年' }, { number: 5, ageGroup: '青年' },
            // R12 (最後回合結算)
            { number: 2, ageGroup: '少年' }, { number: 1, ageGroup: '幼年' }
        ],
        rounds: {
            1: {
                humanForcedBid: 15,
                aiBids: { SM_2: 59, SM_3: 42, sin: 12, SCZ: 9 },
                aiHourPicks: { SM_2: 3, SM_3: 9 }
            },
            2: {
                humanForcedBid: 3,
                aiBids: { SM_2: 50, SM_3: 11, sin: 60, SCZ: 53 },
                aiHourPicks: { sin: 12, SCZ: 11 }
            },
            3: {
                humanForcedBid: 58,
                humanForcedHour: 2,
                aiBids: { SM_2: 36, SM_3: 51, sin: 19, SCZ: 1 },
                aiHourPicks: { SM_3: 4 }
            },
            4: {
                humanForcedBid: 55,
                humanForcedHour: 6,
                aiBids: { SM_2: 54, SM_3: 13, sin: 20, SCZ: 2 },
                aiHourPicks: { SM_2: 8 }
            },
            5: {
                humanForcedBid: 52,
                humanForcedHour: 5,
                aiBids: { SM_2: 4, SM_3: 14, sin: 41, SCZ: 7 },
                aiHourPicks: { sin: 12 }
            },
            6: {
                requireHourHandMove: true,
                humanForcedBid: 48,
                humanForcedHour: 3,
                aiBids: { SM_2: 25, SM_3: 16, sin: 43, SCZ: 5 },
                aiHourPicks: { sin: 7 }
            },
            7: {
                forceSinPull: true,
                humanForcedBid: 38,
                aiBids: { SM_2: 32, SM_3: 17, sin: 44, SCZ: 40 },
                aiHourPicks: { sin: 2, SCZ: 6 }
            },
            8: {
                humanForcedBid: 10,
                aiBids: { SM_2: 21, SM_3: 18, sin: 34, SCZ: 37 },
                aiHourPicks: { SCZ: 1, sin: 9 }
            },
            9: {
                humanForcedBid: 6,
                aiBids: { SM_2: 57, SM_3: 49, sin: 23, SCZ: 8 },
                aiHourPicks: { SM_2: 7, SM_3: 3 }
            },
            10: {
                forceSecondHandDouble: { playerId: 'SM_3', keep: 47, backup: 27 },
                humanForcedBid: 30,
                aiBids: { SM_2: 29, SM_3: 47, sin: 24, SCZ: 35 },
                aiHourPicks: { SM_3: 4, SCZ: 10 }
            },
            11: {
                forceMinuteHandJump: { playerId: 'SM_2', direction: 'ccw' },
                humanForcedBid: 26,
                aiBids: { SM_2: 56, SM_3: 27, sin: 39, SCZ: 28 },
                aiHourPicks: { SM_2: 11, sin: 5 }
            },
            12: {
                humanForcedBid: 22,
                aiBids: { SM_2: 46, SM_3: 45, sin: 33, SCZ: 31 },
                aiHourPicks: { SM_2: 2, SM_3: 1 }
            }
        }
    };

const DEFAULT_HIT_SPARK_BASE64 = 'data:image/png;base64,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';
if (typeof window !== 'undefined' && !window.HIT_SPARK_BASE64) {
    window.HIT_SPARK_BASE64 = DEFAULT_HIT_SPARK_BASE64;
}
