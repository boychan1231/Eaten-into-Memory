// js/ui/ui_stage.js
// Phase 0：唯讀 UI 工作流階段推導層（無副作用、不修改 gameState、不影響規則或連線協定）

function deriveUiStage(gameState, uiCtx = {}) {
    const ctx = (uiCtx && typeof uiCtx === 'object') ? uiCtx : {};
    const hasWindow = typeof window !== 'undefined' && window;

    if (
        !gameState ||
        (!gameState.gameEnded && (
            gameState.phase === 'idle' ||
            !Array.isArray(gameState.players) ||
            gameState.players.length === 0
        ))
    ) {
        return {
            stage: 'idle',
            isMyTurn: false,
            boardInteractive: true,
            handMode: 'full',
            showPreBidAbilityStrip: false,
            urgentTimer: false
        };
    }

    const humanId = ctx.humanId ||
        gameState.onlineHumanId ||
        (hasWindow && typeof window.getEffectiveHumanPlayerId === 'function'
            ? window.getEffectiveHumanPlayerId()
            : 'SM_1');

    const humanPlayer = gameState.players.find(p => p && p.id === humanId) || null;
    const isHumanEjected = Boolean(humanPlayer && humanPlayer.isEjected);
    const isPureMode = typeof gameState.gameMode === 'string' && gameState.gameMode.startsWith('PURE');
    const abilitiesEnabled = gameState.enableAbilities !== undefined
        ? Boolean(gameState.enableAbilities)
        : Boolean(
            typeof GAME_CONFIG !== 'undefined'
                ? GAME_CONFIG.enableAbilities
                : (hasWindow && window.GAME_CONFIG ? window.GAME_CONFIG.enableAbilities : false)
        );
    const isOnline = Boolean(gameState.isOnlineMatch);
    const onlineAction = isOnline ? String(gameState.pendingOnlineActionType || '') : '';
    const hasUrgentRemaining = (
        typeof ctx.remainingTimeoutSec === 'number' &&
        ctx.remainingTimeoutSec > 0 &&
        ctx.remainingTimeoutSec <= 10
    );

    const canUsePreBidAbility = Boolean(!isPureMode && abilitiesEnabled && !gameState.abilityMarker);

    // 2. 局末結算／終局／線上推進投票
    if (
        gameState.gameEnded ||
        gameState.roundEnded ||
        onlineAction === 'NEXT_ROUND' ||
        onlineAction === 'GAME_OVER'
    ) {
        const isMyTurn = Boolean(
            !gameState.gameEnded &&
            !isHumanEjected &&
            (onlineAction === 'NEXT_ROUND'
                ? !(gameState.nextRoundVote && gameState.nextRoundVote.votedByMe)
                : Boolean(gameState.roundEnded))
        );
        return {
            stage: 'round_end_or_vote',
            isMyTurn,
            boardInteractive: false,
            handMode: 'hidden',
            showPreBidAbilityStrip: false,
            urgentTimer: false
        };
    }

    // 3. 放牌後／處決前主動能力（分針移動、受詛者守護、天使守護、天使飛翔）
    const isPostAbilityState = Boolean(
        gameState.waitingMinuteHandChoice ||
        gameState.waitingCursedProtectChoice ||
        gameState.waitingAngelProtectChoice ||
        gameState.waitingAngelFlightChoice ||
        onlineAction === 'MINUTE_HAND_MOVE' ||
        onlineAction === 'CURSED_PROTECT' ||
        onlineAction === 'ANGEL_PROTECT' ||
        onlineAction === 'ANGEL_FLIGHT'
    );
    if (isPostAbilityState) {
        let isMyTurn = false;
        if (!isHumanEjected) {
            if (isOnline) {
                isMyTurn = Boolean(
                    gameState.waitingMinuteHandChoice ||
                    gameState.waitingCursedProtectChoice ||
                    gameState.waitingAngelProtectChoice ||
                    gameState.waitingAngelFlightChoice
                );
            } else {
                const matchOwner = (flag, ownerId) => Boolean(flag && (!ownerId || ownerId === humanId));
                isMyTurn = (
                    matchOwner(gameState.waitingMinuteHandChoice, gameState.waitingMinuteHandChoicePlayerId) ||
                    matchOwner(gameState.waitingCursedProtectChoice, gameState.waitingCursedProtectPlayerId) ||
                    matchOwner(gameState.waitingAngelProtectChoice, gameState.waitingAngelProtectPlayerId) ||
                    matchOwner(gameState.waitingAngelFlightChoice, gameState.waitingAngelFlightPlayerId)
                );
            }
        }
        return {
            stage: 'post_ability',
            isMyTurn,
            boardInteractive: true,
            handMode: 'compact',
            showPreBidAbilityStrip: false,
            urgentTimer: Boolean(isMyTurn && hasUrgentRemaining)
        };
    }

    // 4. 秒針翻牌二選一
    if (gameState.waitingSecondHandFinalChoice || onlineAction === 'SECOND_HAND_FINAL') {
        const isMyTurn = Boolean(
            !isHumanEjected &&
            gameState.waitingSecondHandFinalChoice &&
            (!gameState.waitingSecondHandFinalChoicePlayerId || gameState.waitingSecondHandFinalChoicePlayerId === humanId)
        );
        return {
            stage: 'second_hand_final',
            isMyTurn,
            boardInteractive: true,
            handMode: 'compact',
            showPreBidAbilityStrip: false,
            urgentTimer: Boolean(isMyTurn && hasUrgentRemaining)
        };
    }

    // 5. 比牌揭曉動畫舞台
    if (ctx.isRevealStageActive || gameState.isPlayingMinuteClash || (ctx.flags && ctx.flags.isPlayingMinuteClash)) {
        return {
            stage: 'reveal',
            isMyTurn: false,
            boardInteractive: true,
            handMode: 'compact',
            showPreBidAbilityStrip: false,
            urgentTimer: false
        };
    }

    // 6. 挑選小時卡
    if (
        gameState.waitingHourChoice ||
        (Array.isArray(gameState.hourPickOrder) && gameState.hourPickOrder.length > 0) ||
        onlineAction === 'PICK_HOUR_CARD'
    ) {
        const isMyTurn = Boolean(
            !isHumanEjected &&
            gameState.waitingHourChoice &&
            gameState.waitingHourChoicePlayerId === humanId
        );
        return {
            stage: 'pick_hour',
            isMyTurn,
            boardInteractive: true,
            handMode: 'compact',
            showPreBidAbilityStrip: false,
            urgentTimer: Boolean(isMyTurn && hasUrgentRemaining)
        };
    }

    // 7. 4P 時之惡局初棄牌
    if (gameState.waitingSinPreRoundDiscard || onlineAction === 'SIN_PRE_ROUND_DISCARD') {
        const isMyTurn = Boolean(
            !isHumanEjected &&
            gameState.waitingSinPreRoundDiscard &&
            (!gameState.waitingSinPreRoundDiscardPlayerId || gameState.waitingSinPreRoundDiscardPlayerId === humanId)
        );
        return {
            stage: 'sin_pre_discard',
            isMyTurn,
            boardInteractive: true,
            handMode: 'full',
            showPreBidAbilityStrip: false,
            urgentTimer: Boolean(isMyTurn && hasUrgentRemaining)
        };
    }

    // 8. 5P_ANGEL 階段 1A 人類天使先出明牌
    if (gameState.waitingAngelHumanBidFirst) {
        const isMyTurn = Boolean(
            !isHumanEjected &&
            humanPlayer &&
            humanPlayer.type === '天使' &&
            (!isOnline || gameState.currentRoundAIChoices !== null)
        );
        return {
            stage: 'angel_open_bid',
            isMyTurn,
            boardInteractive: true,
            handMode: 'full',
            showPreBidAbilityStrip: Boolean(isMyTurn && canUsePreBidAbility),
            urgentTimer: Boolean(isMyTurn && hasUrgentRemaining)
        };
    }

    // 9. 階段 1B 暗拍（含出牌前主動異能）
    if (
        (gameState.currentRoundAIChoices !== null && gameState.currentRoundAIChoices !== undefined) ||
        onlineAction === 'PLAY_MINUTE_CARD' ||
        gameState.phase === 'preMinute'
    ) {
        const isMyTurn = Boolean(
            !isHumanEjected &&
            (isOnline
                ? (gameState.currentRoundAIChoices !== null && !(humanPlayer && humanPlayer.hasPlayedMinute))
                : (gameState.currentRoundAIChoices !== null && gameState.currentRoundAIChoices !== undefined))
        );
        return {
            stage: 'bid',
            isMyTurn,
            boardInteractive: true,
            handMode: 'full',
            showPreBidAbilityStrip: Boolean(isMyTurn && canUsePreBidAbility),
            urgentTimer: Boolean(isMyTurn && hasUrgentRemaining)
        };
    }

    // 10. 處決結算／回合收尾（預設後備）
    return {
        stage: 'resolve',
        isMyTurn: Boolean(!isHumanEjected && !isOnline && !ctx.isResolvingPenalty),
        boardInteractive: true,
        handMode: 'compact',
        showPreBidAbilityStrip: false,
        urgentTimer: false
    };
}

function syncUiStageAttributes(gameState, uiCtx = {}) {
    const derived = deriveUiStage(gameState, uiCtx);

    if (typeof window !== 'undefined' && window) {
        window.__currentUiStage = derived;
    }

    if (typeof document !== 'undefined' && document && typeof document.getElementById === 'function') {
        const root = document.getElementById('game-content');
        if (root && typeof root.setAttribute === 'function') {
            root.setAttribute('data-ui-stage', derived.stage);
            root.setAttribute('data-hand-mode', derived.handMode);
            root.setAttribute('data-is-my-turn', String(derived.isMyTurn));
            root.setAttribute('data-board-interactive', String(derived.boardInteractive));
            root.setAttribute('data-prebid-ability-strip', String(derived.showPreBidAbilityStrip));
            root.setAttribute('data-urgent-timer', String(derived.urgentTimer));
        }
    }

    return derived;
}

if (typeof window !== 'undefined') {
    window.deriveUiStage = deriveUiStage;
    window.syncUiStageAttributes = syncUiStageAttributes;
}
