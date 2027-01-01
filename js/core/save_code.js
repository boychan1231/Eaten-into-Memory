// save_code.js - 單人未完成遊戲存檔碼（匯出 / 驗證 / 匯入）

(function () {
    const SAVE_PREFIX = 'EIM1:';

    function fnv1aHex(str) {
        let hash = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) {
            hash ^= str.charCodeAt(i);
            hash = Math.imul(hash, 0x01000193);
        }
        return (hash >>> 0).toString(16).padStart(8, '0');
    }

    function utf8ToBase64Url(str) {
        const bytes = new TextEncoder().encode(str);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) {
            bin += String.fromCharCode(bytes[i]);
        }
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    }

    function base64UrlToUtf8(b64u) {
        const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
        const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
        const bin = atob(b64 + pad);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
        }
        return new TextDecoder().decode(bytes);
    }

    function clonePlain(val) {
        return val === undefined ? undefined : JSON.parse(JSON.stringify(val));
    }

    function canExportSaveCode(gameState) {
        if (!gameState || !Array.isArray(gameState.players) || gameState.players.length === 0) {
            return { ok: false, reason: '目前沒有進行中的單人對局' };
        }
        if (gameState.isOnlineMatch) {
            return { ok: false, reason: '連線對戰不支援匯出存檔碼' };
        }
        if (gameState.gameEnded) {
            return { ok: false, reason: '遊戲已結束，無法匯出未完成存檔碼' };
        }
        const isMidTurn = (typeof window !== 'undefined' && typeof window.hasActivePendingPrompt === 'function')
            ? window.hasActivePendingPrompt(gameState)
            : ((typeof hasActivePendingPrompt === 'function')
                ? hasActivePendingPrompt(gameState)
                : Boolean(
                    gameState.currentRoundAIChoices !== null ||
                    gameState.waitingHourChoice ||
                    (Array.isArray(gameState.hourPickOrder) && gameState.hourPickOrder.length > 0) ||
                    gameState.waitingMinuteHandChoice ||
                    gameState.waitingAbilityChoice ||
                    gameState.waitingSecondHandFinalChoice ||
                    gameState.waitingSinPreRoundDiscard ||
                    gameState.waitingCursedProtectChoice ||
                    gameState.waitingAngelProtectChoice ||
                    gameState.waitingAngelFlightChoice ||
                    gameState.waitingAngelHumanBidFirst ||
                    gameState.waitingAngelOpenBidAck ||
                    gameState.isPlayingMinuteClash
                ));

        if (isMidTurn) {
            return { ok: false, reason: '請於本回合結算完成後（每回合開始前／結束後）再匯出存檔碼' };
        }
        return { ok: true };
    }

    function exportSaveCode(gameState) {
        const check = canExportSaveCode(gameState);
        if (!check.ok) {
            return { ok: false, error: check.reason };
        }

        const cfg = (typeof window !== 'undefined' && window.GAME_CONFIG)
            ? window.GAME_CONFIG
            : (typeof GAME_CONFIG !== 'undefined' ? GAME_CONFIG : {});
        const humanId = (typeof window !== 'undefined' && typeof window.getEffectiveHumanPlayerId === 'function')
            ? window.getEffectiveHumanPlayerId()
            : ((typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : (cfg.defaultHumanId || 'SM_1'));

        const payloadObj = {
            v: 1,
            ts: Date.now(),
            config: {
                gameMode: gameState.gameMode || cfg.gameMode || '5P',
                enableAbilities: Boolean(cfg.enableAbilities),
                aiDifficulty: cfg.aiDifficulty || 'normal',
                humanId: humanId,
                threePStartingRole: cfg.threePStartingRole || '時針',
                purePlayerCount: Number(cfg.purePlayerCount || 4)
            },
            state: {
                gameMode: gameState.gameMode || cfg.gameMode || '5P',
                gameRound: Number(gameState.gameRound || 1),
                roundMarker: Number(gameState.roundMarker || 1),
                phase: 'idle',
                abilityMarker: Boolean(gameState.abilityMarker),
                sinTargetingMode: gameState.sinTargetingMode || 'default',
                sinSealCooldown: Number(gameState.sinSealCooldown || 0),
                roundHadTimeDemonEjection: Boolean(gameState.roundHadTimeDemonEjection),
                sinHuntLogged: Boolean(gameState.sinHuntLogged),
                sinHuntBonusAwarded: Boolean(gameState.sinHuntBonusAwarded),
                sczMissionBonusAwarded: Boolean(gameState.sczMissionBonusAwarded),
                sinPreRoundDiscardDoneRound: gameState.sinPreRoundDiscardDoneRound ?? null,
                lastCatchUpInfo: clonePlain(gameState.lastCatchUpInfo ?? null),
                hourPreciousConfig: clonePlain(gameState.hourPreciousConfig ?? null),
                minuteDeck: clonePlain(gameState.minuteDeck || []),
                hourDeck: clonePlain(gameState.hourDeck || []),
                minuteDiscard: clonePlain(gameState.minuteDiscard || []),
                clockFace: clonePlain(gameState.clockFace || []),
                removedHourCards: clonePlain(gameState.removedHourCards || []),
                originalHandSets: clonePlain(gameState.originalHandSets || []),
                originalGearSets: clonePlain(gameState.originalGearSets || []),
                scoreHistory: clonePlain(gameState.scoreHistory || []),
                lastRoundSummary: clonePlain(gameState.lastRoundSummary ?? null),
                // 終局回顧整場歷史：讀檔續玩後繼續累積，否則整場加總會漏掉讀檔前的局數；
                // 舊存檔缺此欄位時為空陣列，freezeGameSummary 會因歷史不完整顯示「無資料」。
                reviewHistory: clonePlain(gameState.reviewHistory || []),
                reviewStats: clonePlain(gameState.reviewStats ?? null),
                lastPlayedCard: clonePlain(gameState.lastPlayedCard ?? null),
                players: gameState.players.map(p => ({
                    id: p.id,
                    name: p.name,
                    type: p.type,
                    roleCard: p.roleCard,
                    gearCards: Number(p.gearCards || 0),
                    // MP 上限取開局齒輪數：存檔需一併保存，否則讀檔續玩後回能與 mpMax
                    // 會因欄位缺失退回當前齒輪數（退路，不報錯）。
                    roundStartGearCards: Number.isFinite(Number(p.roundStartGearCards)) ? Number(p.roundStartGearCards) : Number(p.gearCards || 0),
                    mana: Number(p.mana || 0),
                    score: Number(p.score || 0),
                    d6Die: p.d6Die !== undefined ? p.d6Die : null,
                    isEjected: Boolean(p.isEjected),
                    hasEverBeenEjected: Boolean(p.hasEverBeenEjected),
                    ejectionCount: Number(p.ejectionCount || 0),
                    bestRoundGear: Number(p.bestRoundGear || 0),
                    shieldUsed: Boolean(p.shieldUsed),
                    specialAbilityUsed: Boolean(p.specialAbilityUsed),
                    deductedGearCount: Number(p.deductedGearCount || 0),
                    angelAwakening: p.angelAwakening || null,
                    hourHandSwapUsed: Boolean(p.hourHandSwapUsed),
                    angelFlightUsedThisTurn: Boolean(p.angelFlightUsedThisTurn),
                    hasEvolvedThisGame: Boolean(p.hasEvolvedThisGame),
                    hourHandMoveCount: Number(p.hourHandMoveCount || 0),
                    targetRoleName: p.targetRoleName || '時針',
                    currentClockPosition: p.currentClockPosition !== undefined ? p.currentClockPosition : null,
                    initialHandCount: Number.isFinite(Number(p.initialHandCount)) && Number(p.initialHandCount) > 0
                        ? Number(p.initialHandCount)
                        : (Array.isArray(p.hand) ? p.hand.length : 0),
                    hand: clonePlain(p.hand || []),
                    hourCards: clonePlain(p.hourCards || []),
                    giftCards: clonePlain(p.giftCards || [])
                }))
            }
        };

        const jsonStr = JSON.stringify(payloadObj);
        const encoded = utf8ToBase64Url(jsonStr);
        const checksum = fnv1aHex(encoded);
        return {
            ok: true,
            code: `${SAVE_PREFIX}${encoded}.${checksum}`
        };
    }

    function parseSaveCode(rawCode) {
        const trimmed = String(rawCode || '').trim();
        if (!trimmed.startsWith(SAVE_PREFIX)) {
            return { ok: false, error: '存檔碼格式錯誤（必須以 EIM1: 開頭）' };
        }
        const body = trimmed.slice(SAVE_PREFIX.length);
        const dotIdx = body.lastIndexOf('.');
        if (dotIdx <= 0) {
            return { ok: false, error: '存檔碼格式不完整（缺少校驗碼）' };
        }
        const encoded = body.slice(0, dotIdx);
        const checksum = body.slice(dotIdx + 1);
        if (fnv1aHex(encoded) !== checksum) {
            return { ok: false, error: '存檔碼校驗失敗，請確認複製是否完整' };
        }

        let data;
        try {
            data = JSON.parse(base64UrlToUtf8(encoded));
        } catch (_) {
            return { ok: false, error: '存檔碼解碼失敗，內容已損毀' };
        }

        if (!data || data.v !== 1 || !data.state || !Array.isArray(data.state.players) || data.state.players.length < 3) {
            return { ok: false, error: '存檔碼內容無效（玩家資料異常）' };
        }
        if (!Array.isArray(data.state.clockFace) || data.state.clockFace.length !== 12) {
            return { ok: false, error: '存檔碼內容無效（鐘面資料異常）' };
        }
        if (data.state.gameEnded) {
            return { ok: false, error: '該存檔為已結束的對局，無法續玩' };
        }

        const humanId = data.config?.humanId || 'SM_1';
        const humanPlayer = data.state.players.find(p => p.id === humanId) || data.state.players[0];
        return {
            ok: true,
            data,
            summary: {
                gameMode: data.state.gameMode || data.config?.gameMode || '5P',
                gameRound: data.state.gameRound || 1,
                roundMarker: data.state.roundMarker || 1,
                humanName: humanPlayer?.name || '玩家',
                humanRole: humanPlayer?.roleCard || humanPlayer?.type || '',
                humanScore: Number(humanPlayer?.score || 0)
            }
        };
    }

    function importSaveCode(rawCode) {
        const parsed = parseSaveCode(rawCode);
        if (!parsed.ok) return parsed;

        const { config, state } = parsed.data;

        if (typeof window !== 'undefined') {
            if (window.GameScheduler && typeof window.GameScheduler.clearAll === 'function') {
                window.GameScheduler.clearAll();
            }
            if (window.AnimationController && typeof window.AnimationController.killAll === 'function') {
                window.AnimationController.killAll();
            }
            window.GAME_CONFIG = window.GAME_CONFIG || {};
            window.GAME_CONFIG.gameMode = config.gameMode || state.gameMode || '5P';
            window.GAME_CONFIG.enableAbilities = Boolean(config.enableAbilities);
            window.GAME_CONFIG.aiDifficulty = config.aiDifficulty || 'normal';
            window.GAME_CONFIG.threePStartingRole = config.threePStartingRole || '時針';
            window.GAME_CONFIG.purePlayerCount = Number(config.purePlayerCount || 4);
            window.GAME_CONFIG.testMode = false;
            if (typeof window.setHumanPlayerId === 'function') {
                window.setHumanPlayerId(config.humanId || 'SM_1');
            }
        }
        if (typeof GAME_CONFIG !== 'undefined') {
            GAME_CONFIG.gameMode = config.gameMode || state.gameMode || '5P';
            GAME_CONFIG.enableAbilities = Boolean(config.enableAbilities);
            GAME_CONFIG.aiDifficulty = config.aiDifficulty || 'normal';
            GAME_CONFIG.threePStartingRole = config.threePStartingRole || '時針';
            GAME_CONFIG.purePlayerCount = Number(config.purePlayerCount || 4);
            GAME_CONFIG.testMode = false;
        }
        if (typeof setHumanPlayerId === 'function') {
            setHumanPlayerId(config.humanId || 'SM_1');
        }

        const rawState = clonePlain(state);
        const restoredReviewStats = (rawState.reviewStats && typeof rawState.reviewStats === 'object')
            ? {
                abilityLog: Array.isArray(rawState.reviewStats.abilityLog) ? rawState.reviewStats.abilityLog : [],
                highClockPenalties: Array.isArray(rawState.reviewStats.highClockPenalties) ? rawState.reviewStats.highClockPenalties : [],
                cardSwitches: Array.isArray(rawState.reviewStats.cardSwitches) ? rawState.reviewStats.cardSwitches : [],
                lastPenaltyTurnKey: rawState.reviewStats.lastPenaltyTurnKey ?? null
            }
            : ((typeof window !== 'undefined' && window.ReviewStats && typeof window.ReviewStats.createReviewStats === 'function')
                ? window.ReviewStats.createReviewStats()
                : { abilityLog: [], highClockPenalties: [], cardSwitches: [], lastPenaltyTurnKey: null });

        const idleFlags = (typeof window !== 'undefined' && typeof window.createIdleTransientFlags === 'function')
            ? window.createIdleTransientFlags()
            : ((typeof createIdleTransientFlags === 'function')
                ? createIdleTransientFlags()
                : {
                    currentRoundAIChoices: null,
                    currentMinuteChoices: null,
                    currentDrawnHourCards: [],
                    hourPickOrder: null,
                    nextHourPickerIndex: 0,
                    waitingHourChoice: false,
                    waitingHourChoicePlayerId: null,
                    waitingMinuteHandChoice: false,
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
                    isPlayingMinuteClash: false
                });

        const restored = {
            ...rawState,
            ...idleFlags,
            sinSealCooldown: Math.max(0, Number(rawState.sinSealCooldown || 0)),
            sinPullVisualPosition: null,
            removedHourCards: Array.isArray(rawState.removedHourCards) ? rawState.removedHourCards : [],
            reviewStats: restoredReviewStats,
            isOnlineMatch: false,
            gameEnded: false,
            hasShownGameOverPanel: false,
            activePlayerIndex: 0,
            needsHandDealAnimation: true
        };

        if (typeof window !== 'undefined') {
            window.globalGameState = restored;
            if (typeof window.resetMinuteHistory === 'function') window.resetMinuteHistory(restored);
            if (typeof window.resetRightPanels === 'function') window.resetRightPanels(restored);
            if (typeof window.updateUI === 'function') window.updateUI(restored);
        }

        return { ok: true, gameState: restored, summary: parsed.summary };
    }

    const api = {
        canExportSaveCode,
        exportSaveCode,
        parseSaveCode,
        importSaveCode
    };

    if (typeof window !== 'undefined') {
        window.SaveCodeManager = api;
    }
    if (typeof globalThis !== 'undefined') {
        globalThis.SaveCodeManager = api;
    }
})();
