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

function resolveHumanPlayedMinuteValue(gameState, humanId, humanPlayer) {
    if (!gameState) return null;
    if (Array.isArray(gameState.currentMinuteChoices)) {
        const hit = gameState.currentMinuteChoices.find(c => c && c.playerId === humanId && c.card && typeof c.card.value === 'number');
        if (hit) return hit.card.value;
    }
    if (gameState.angelRevealedBid && gameState.angelRevealedBid.playerId === humanId && typeof gameState.angelRevealedBid.value === 'number') {
        return gameState.angelRevealedBid.value;
    }
    if (
        gameState.lastPlayedCard &&
        gameState.lastPlayedCard.playerId === humanId &&
        typeof gameState.lastPlayedCard.value === 'number' &&
        (gameState.lastPlayedCard.gameRound === undefined || gameState.lastPlayedCard.gameRound === gameState.gameRound) &&
        (gameState.lastPlayedCard.roundMarker === undefined || gameState.lastPlayedCard.roundMarker === gameState.roundMarker)
    ) {
        return gameState.lastPlayedCard.value;
    }
    if (humanPlayer && humanPlayer.lastPlayedMinuteCard && typeof humanPlayer.lastPlayedMinuteCard.value === 'number') {
        return humanPlayer.lastPlayedMinuteCard.value;
    }
    if (humanPlayer && humanPlayer.playedMinuteCard && typeof humanPlayer.playedMinuteCard.value === 'number') {
        return humanPlayer.playedMinuteCard.value;
    }
    return null;
}

function getHandCompactText(key, params, fallback) {
    if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
        const val = window.i18n.t(key, params);
        if (val && val !== key) return val;
    }
    return fallback;
}

function renderHandCompactBar(gameState, derived, uiCtx = {}) {
    if (typeof document === 'undefined' || !document || typeof document.getElementById !== 'function') return;
    const root = document.getElementById('game-content');
    const playedEl = document.getElementById('hand-compact-played');
    const remainingEl = document.getElementById('hand-compact-remaining');
    const peekBtn = document.getElementById('btn-hand-peek-toggle');

    const safeDerived = derived || deriveUiStage(gameState, uiCtx);
    const hasWindow = typeof window !== 'undefined' && window;
    const humanId = (uiCtx && uiCtx.humanId) ||
        (gameState && gameState.onlineHumanId) ||
        (hasWindow && typeof window.getEffectiveHumanPlayerId === 'function'
            ? window.getEffectiveHumanPlayerId()
            : 'SM_1');
    const humanPlayer = (gameState && Array.isArray(gameState.players))
        ? gameState.players.find(p => p && p.id === humanId) || null
        : null;

    const remainingCount = (humanPlayer && Array.isArray(humanPlayer.hand)) ? humanPlayer.hand.length : 0;

    if (root && typeof root.setAttribute === 'function') {
        if (safeDerived.handMode !== 'compact' || remainingCount === 0) {
            root.setAttribute('data-hand-peek', 'false');
        }
    }

    const isPeeking = Boolean(
        root &&
        typeof root.getAttribute === 'function' &&
        root.getAttribute('data-hand-peek') === 'true' &&
        safeDerived.handMode === 'compact' &&
        remainingCount > 0
    );

    if (playedEl) {
        const playedVal = resolveHumanPlayedMinuteValue(gameState, humanId, humanPlayer);
        playedEl.textContent = (typeof playedVal === 'number')
            ? getHandCompactText('ui.hand_compact.played', { value: playedVal }, `已出 ${playedVal}`)
            : getHandCompactText('ui.hand_compact.standby', null, '本回合待命');
    }
    if (remainingEl) {
        remainingEl.textContent = getHandCompactText('ui.hand_compact.remaining', { count: remainingCount }, `餘 ${remainingCount} 張`);
    }
    if (peekBtn) {
        peekBtn.textContent = isPeeking
            ? getHandCompactText('ui.hand_compact.collapse', null, '收起手牌')
            : getHandCompactText('ui.hand_compact.peek', null, '檢視手牌');
        if (typeof peekBtn.setAttribute === 'function') {
            peekBtn.setAttribute('aria-expanded', isPeeking ? 'true' : 'false');
        }
        peekBtn.disabled = remainingCount === 0;
    }
}

function toggleHandPeekMode() {
    if (typeof document === 'undefined' || !document || typeof document.getElementById !== 'function') return false;
    const root = document.getElementById('game-content');
    if (!root || typeof root.getAttribute !== 'function' || typeof root.setAttribute !== 'function') return false;
    if (root.getAttribute('data-hand-mode') !== 'compact') return false;

    const nextPeek = root.getAttribute('data-hand-peek') !== 'true';
    root.setAttribute('data-hand-peek', nextPeek ? 'true' : 'false');

    const peekBtn = document.getElementById('btn-hand-peek-toggle');
    if (peekBtn) {
        peekBtn.textContent = nextPeek
            ? getHandCompactText('ui.hand_compact.collapse', null, '收起手牌')
            : getHandCompactText('ui.hand_compact.peek', null, '檢視手牌');
        if (typeof peekBtn.setAttribute === 'function') {
            peekBtn.setAttribute('aria-expanded', nextPeek ? 'true' : 'false');
        }
    }
    if (typeof window !== 'undefined' && window.gameAudio && typeof window.gameAudio.playClick === 'function') {
        window.gameAudio.playClick();
    }
    return nextPeek;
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
        renderHandCompactBar(gameState, derived, uiCtx);
    }

    return derived;
}

function extractAbilityButtonText(node) {
    if (!node) return '';
    if (node.nodeType === 3) return node.nodeValue || '';
    if (String(node.tagName || '').toUpperCase() === 'BR') return ' ';
    if (node.childNodes && node.childNodes.length > 0) {
        let out = '';
        for (let i = 0; i < node.childNodes.length; i++) {
            out += extractAbilityButtonText(node.childNodes[i]);
        }
        return out;
    }
    return typeof node.textContent === 'string' ? node.textContent : '';
}

function normalizeAbilityButtonLabel(btn) {
    if (!btn) return '';
    const raw = extractAbilityButtonText(btn);
    return raw.replace(/\s+/g, ' ').trim();
}

function renderPreBidAbilityStrip(gameState, humanPlayer, derived) {
    if (typeof document === 'undefined' || !document || typeof document.getElementById !== 'function') return;
    const strip = document.getElementById('prebid-ability-strip');
    if (!strip) return;

    strip.innerHTML = '';
    const progressArea = document.getElementById('evolution-progress-area');
    const safeDerived = derived || deriveUiStage(gameState);

    if (!safeDerived || !safeDerived.showPreBidAbilityStrip || !humanPlayer || humanPlayer.isEjected) {
        if (strip.classList) strip.classList.add('is-empty');
        return;
    }

    const isHourLike = (
        humanPlayer.roleCard === '時針' ||
        (humanPlayer.type === '天使' && humanPlayer.angelAwakening === '時針')
    );
    if (
        isHourLike &&
        !gameState.abilityMarker &&
        Array.isArray(gameState.hourDeck) &&
        gameState.hourDeck.length > 0 &&
        typeof document.createElement === 'function'
    ) {
        const topCard = gameState.hourDeck[gameState.hourDeck.length - 1];
        if (topCard && typeof topCard.number === 'number') {
            const chip = document.createElement('span');
            chip.className = 'prebid-peek-chip' + (topCard.isPrecious ? ' is-precious' : '');
            const rawAge = topCard.ageGroup || '';
            const ageText = (typeof window !== 'undefined' && window.i18n && typeof window.i18n.getAgeGroupName === 'function' && rawAge)
                ? window.i18n.getAgeGroupName(rawAge)
                : rawAge;
            const star = topCard.isPrecious ? ' ★' : '';
            chip.textContent = getHandCompactText(
                'ui.intel_hub.top_card_peek',
                { num: topCard.number, age: ageText },
                `頂牌 ${topCard.number} (${ageText})`
            ) + star;
            strip.appendChild(chip);
        }
    }

    if (progressArea && typeof progressArea.querySelectorAll === 'function' && typeof document.createElement === 'function') {
        const sourceButtons = Array.from(progressArea.querySelectorAll('button[data-prebid-action="true"]'));
        sourceButtons.forEach(srcBtn => {
            if (!srcBtn) return;
            const mirror = document.createElement('button');
            mirror.type = 'button';
            mirror.className = 'prebid-ability-btn';
            if (srcBtn.classList && srcBtn.classList.contains('is-active')) {
                mirror.classList.add('is-active');
            }
            mirror.textContent = normalizeAbilityButtonLabel(srcBtn);
            mirror.disabled = Boolean(srcBtn.disabled);
            if (srcBtn.title) {
                mirror.title = srcBtn.title;
            }
            if (typeof mirror.addEventListener === 'function') {
                mirror.addEventListener('click', () => {
                    if (!srcBtn.disabled && typeof srcBtn.click === 'function') {
                        srcBtn.click();
                    }
                });
            }
            strip.appendChild(mirror);
        });
    }

    const childCount = strip.children ? strip.children.length : 0;
    if (strip.classList) {
        strip.classList.toggle('is-empty', childCount === 0);
    }
}

function renderScoreQuickPill(gameState, humanPlayer) {
    if (typeof document === 'undefined' || !document || typeof document.getElementById !== 'function') return;
    const pill = document.getElementById('hud-score-quick-pill');
    if (!pill) return;

    if (!gameState || !humanPlayer || !Array.isArray(gameState.players) || gameState.players.length === 0) {
        pill.textContent = '';
        return;
    }

    const myScore = typeof humanPlayer.score === 'number' ? humanPlayer.score : 0;
    const rank = 1 + gameState.players.filter(p => p && (typeof p.score === 'number' ? p.score : 0) > myScore).length;
    pill.textContent = `#${rank} · ${myScore}`;
}

if (typeof window !== 'undefined') {
    window.deriveUiStage = deriveUiStage;
    window.syncUiStageAttributes = syncUiStageAttributes;
    window.renderHandCompactBar = renderHandCompactBar;
    window.toggleHandPeekMode = toggleHandPeekMode;
    window.renderPreBidAbilityStrip = renderPreBidAbilityStrip;
    window.renderScoreQuickPill = renderScoreQuickPill;
}
