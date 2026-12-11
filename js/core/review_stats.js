// js/core/review_stats.js
// M3-1 每局回顧：輕量收集器（只做每局回顧，不做整場回顧）。
//
// 選擇理由：收集與計算放 js/core（與 penalty.js / abilities.js 同層、不碰 DOM），
// 渲染放 js/ui/ui_settlement.js；不解析 appLogger.log 文字，結構化記錄只在發動點
// 旁邊用現成變數（cost / oldPos / newPos / topCard）另外記一筆。
//
// 已確認的定義（2026-12-10）：
// - 齒輪同時是生命值與局末分數；MP 上限在開局時以齒輪數決定，之後上限不會再增減
//   直至開新局，消耗 MP 不扣齒輪、不扣分數。
//   顯示名稱是 MP，程式欄位是 player.mana（js/core/game_setup.js：
//   player.mana = isPure ? 0 : player.gearCards；開局齒輪數另記於
//   player.roundStartGearCards，供回能與 mpMax 取用）。
// - (1) 高刻度受罰：人類玩家在鐘面 10/11/12，且階段 5 實際被扣 GP 或護盾的回合數；不要求因此出局。
//   「在鐘面」以階段 5 結算當下的 currentClockPosition 為準（程式裡位置會跨回合
//   保留，不以 pickedHourThisTurn 限縮，否則會漏記上一回合留在 12 號又被罰的情況；
//   highClockPenalties 內仍附 enteredThisTurn 供日後對照）。
// - (2) 成功避險：算進鐘面後在階段 4 用能力離開受罰位置／搶到安全小時卡（S2），
//   以及付費發動秒針能力看牌後改打小牌退出鐘面（S1，原本會進前 2 名且場上有高危牌）。
//   免費打小牌不上鐘面不算，幼體絕境防禦（被動自動觸發）不算。
//   實務上能命中的只有兩種：分針相鄰移動（離開受罰位置）、秒針二選一／1-60 互換
//   （改變出牌，見 evaluateCardSwitches 的 S1/S2 反事實判定）。
// - (3) MP 用在關鍵回合的比例：人類玩家發動能力花的 player.mana 總量中，用在
//   關鍵回合的比例。關鍵回合：發動時落子刻度 >= 7，或對手有人在 11/12。
//   注意：出牌前發動的能力（時針、時之惡牽引／封鎖、受詛者補盾）發動時還沒挑本
//   回合的小時卡，posBefore 是上一回合留下的位置，對手位置亦同，判定上較寬鬆，
//   此為現有流程限制，不另外模擬。
(function () {
    'use strict';

    function getHumanId() {
        if (typeof getEffectiveHumanPlayerId === 'function') return getEffectiveHumanPlayerId();
        if (typeof getCurrentHumanPlayerId === 'function') return getCurrentHumanPlayerId();
        return 'SM_1';
    }

    function getHumanPlayer(gameState) {
        if (!gameState || !Array.isArray(gameState.players)) return null;
        const id = getHumanId();
        return gameState.players.find(p => p.id === id)
            || gameState.players.find(p => p.isHuman)
            || null;
    }

    function createReviewStats() {
        return {
            abilityLog: [],   // 每次人類能力發動一筆（結構化，不解析 log 文字）
            highClockPenalties: [], // { gameRound, turn, position, enteredThisTurn }
            cardSwitches: [], // 保留欄位：秒針換牌事件另記於 abilityLog，本陣列暫未使用
            lastPenaltyTurnKey: null // 同回合只記一次階段 5 結果（防受詛者保護重入）
        };
    }

    function ensureReviewStats(gameState) {
        if (!gameState) return null;
        if (!gameState.reviewStats || !Array.isArray(gameState.reviewStats.abilityLog)) {
            gameState.reviewStats = createReviewStats();
        }
        if (!Array.isArray(gameState.reviewStats.highClockPenalties)) {
            gameState.reviewStats.highClockPenalties = Array.isArray(gameState.reviewStats.poisonHits) ? gameState.reviewStats.poisonHits.slice() : [];
        }
        if (!Array.isArray(gameState.reviewStats.cardSwitches)) gameState.reviewStats.cardSwitches = [];
        return gameState.reviewStats;
    }

    // 受罰目標判定：與 js/core/penalty.js deductGearCards 同規則。
    // 優先沿用 ai_engine.js 的 getAIPenaltyTargets（同一份規則、支援位置覆寫）；
    // 若 ai_engine 未載入，才用本檔後備實作。
    function computePenaltyTargets(gameState, positionOverrides) {
        if (typeof getAIPenaltyTargets === 'function') {
            return getAIPenaltyTargets(gameState, positionOverrides || {});
        }
        if (!gameState || !Array.isArray(gameState.players)) return [];
        const mode = gameState.gameMode || (typeof getGameMode === 'function' ? getGameMode() : '5P');
        const targetingMode = gameState.sinTargetingMode || 'default';
        const isPure = typeof mode === 'string' && mode.startsWith('PURE');
        const getPosition = p => (positionOverrides && Object.prototype.hasOwnProperty.call(positionOverrides, p.id))
            ? positionOverrides[p.id]
            : p.currentClockPosition;
        const dist = (typeof getCircularDistance === 'function')
            ? getCircularDistance
            : (a, b) => { const d = Math.abs(a - b); return Math.min(d, 12 - d); };
        if (isPure) {
            const candidates = gameState.players.filter(p => !p.isEjected && typeof getPosition(p) === 'number');
            if (candidates.length === 0) return [];
            const maxPos = Math.max.apply(null, candidates.map(getPosition));
            return candidates.filter(p => getPosition(p) === maxPos);
        }
        const sinPlayer = gameState.players.find(p => p.type === '時之惡' && !p.isEjected);
        if (mode !== '3P' && (!sinPlayer || !getPosition(sinPlayer))) return [];
        if (targetingMode === 'default' || mode === '3P') {
            const candidates = gameState.players.filter(p => {
                const allowedType = mode === '3P'
                    ? p.type === '時魔'
                    : (p.type === '時魔' || p.type === '受詛者' || p.type === '時之惡' || p.type === '天使');
                return allowedType && !p.isEjected && Boolean(getPosition(p));
            });
            if (candidates.length === 0) return [];
            const maxPos = Math.max.apply(null, [0].concat(candidates.map(getPosition)));
            return candidates.filter(p => getPosition(p) === maxPos);
        }
        const targets = gameState.players.filter(p =>
            (p.type === '時魔' || p.type === '受詛者' || p.type === '天使') &&
            !p.isEjected && Boolean(getPosition(p)));
        if (targets.length === 0) return [];
        const sinPosition = getPosition(sinPlayer);
        const closestDistance = Math.min.apply(null, targets.map(p => dist(getPosition(p), sinPosition)));
        return targets.filter(p => dist(getPosition(p), sinPosition) === closestDistance);
    }

    function isPenaltyTarget(gameState, playerId) {
        return computePenaltyTargets(gameState).some(p => p.id === playerId);
    }

    // 關鍵回合：發動時自身落子刻度 >= 7，或任一未出局對手當時在 11/12。
    function isKeyTurn(gameState, player, posBefore) {
        if (typeof posBefore === 'number' && posBefore >= 7) return true;
        return (gameState.players || []).some(p =>
            p.id !== player.id && !p.isEjected &&
            typeof p.currentClockPosition === 'number' && p.currentClockPosition >= 11);
    }

    // 本回合挑的小時卡是否為珍貴卡（分針移動後判定用；幼體的卡在 hourCards，否則在鐘面）。
    function didPickPreciousThisTurn(gameState, player) {
        if (!gameState || !player || typeof player.pickedHourCardThisTurnNumber !== 'number') return false;
        const num = player.pickedHourCardThisTurnNumber;
        const spot = Array.isArray(gameState.clockFace)
            ? gameState.clockFace.find(s => s.position === num)
            : null;
        if (spot && (spot.cards || []).some(c => c.isPrecious)) return true;
        return (player.hourCards || []).some(c => c.number === num && c.isPrecious);
    }

    // MP 上限取開局齒輪數（天使為開局齒輪數 × 2；舊存檔／舊測試資料缺失時退回當時 gearCards）。
    function getMpCap(player) {
        if (!player) return 0;

        const base = (typeof player.roundStartGearCards === 'number') ? player.roundStartGearCards : player.gearCards;
        const multiplier = player.type === '天使' ? 2 : 1;

        return Math.max(0, Math.floor(base || 0) * multiplier);
    }

    // 在能力發動點旁邊記一筆。只記人類玩家；AI、連線代管（已提前 return）不會進到這裡。
    // mpBefore / mpAfter 讀 player.mana，mpMax 讀開局齒輪數（見 getMpCap）。
    function recordAbility(gameState, fields) {
        const stats = ensureReviewStats(gameState);
        if (!stats || !fields || !fields.playerId) return null;
        const human = getHumanPlayer(gameState);
        if (!human || human.id !== fields.playerId) return null;
        const posBefore = (typeof fields.posBefore === 'number') ? fields.posBefore : null;
        const entry = {
            gameRound: Number(gameState.gameRound) || 0,
            turn: Number(gameState.roundMarker) || 0,
            playerId: fields.playerId,
            abilityId: fields.abilityId || 'unknown',
            mpCost: Number(fields.mpCost) || 0,
            mpBefore: (typeof fields.mpBefore === 'number') ? fields.mpBefore : (human.mana ?? null),
            mpAfter: (typeof fields.mpAfter === 'number') ? fields.mpAfter : (human.mana ?? null),
            mpMax: (typeof fields.mpMax === 'number') ? fields.mpMax : getMpCap(human),
            posBefore: posBefore,
            posAfter: (typeof fields.posAfter === 'number') ? fields.posAfter : null,
            wasPenaltyTargetBefore: !!fields.wasPenaltyTargetBefore,
            penalizedAfter: null, // 階段 5 結算後由 recordPenaltyOutcome 回填
            gotPrecious: !!fields.gotPrecious,
            evaded: false,
            isKeyTurn: isKeyTurn(gameState, human, posBefore),
            secondHandPending: !!fields.secondHandPending,
            chosenValue: (fields.chosenValue ?? null),
            unchosenValue: (fields.unchosenValue ?? null),
            otherValues: Array.isArray(fields.otherValues) ? fields.otherValues.slice() : null,
            drawnHourNumbers: Array.isArray(fields.drawnHourNumbers) ? fields.drawnHourNumbers.slice() : null
        };
        stats.abilityLog.push(entry);
        return entry;
    }

    // 秒針二選一「最終選擇點」：把換牌資訊補進蓋放時記的那筆（abilityId 為 second_hand_double、
    // 同局同回合、尚未填 chosenValue 的那筆）。秒針日誌本身只記「蓋放 2 張」，最終選哪一張
    // 要在這裡另外記，避險判定才有「改變出牌」的依據。
    function recordCardSwitch(gameState, info) {
        const stats = ensureReviewStats(gameState);
        if (!stats || !info) return null;
        const gameRound = Number(gameState.gameRound) || 0;
        const turn = Number(gameState.roundMarker) || 0;
        for (let i = stats.abilityLog.length - 1; i >= 0; i--) {
            const entry = stats.abilityLog[i];
            if (entry.gameRound === gameRound && entry.turn === turn &&
                entry.abilityId === 'second_hand_double' && entry.chosenValue == null) {
                entry.chosenValue = info.chosenValue ?? null;
                entry.unchosenValue = info.unchosenValue ?? null;
                entry.otherValues = Array.isArray(info.otherValues) ? info.otherValues.slice() : null;
                entry.drawnHourNumbers = Array.isArray(info.drawnHourNumbers) ? info.drawnHourNumbers.slice() : null;
                entry.secondHandPending = false;
                return entry;
            }
        }
        return null;
    }

    // 階段 5 執行前的快照（供 recordPenaltyOutcome 比對有沒有真的被扣）。
    function snapshotHumanVitals(gameState) {
        const human = getHumanPlayer(gameState);
        if (!human) return null;
        return {
            playerId: human.id,
            gearCards: human.gearCards,
            d6Die: (typeof human.d6Die === 'number') ? human.d6Die : null
        };
    }

    // 階段 5 結算後呼叫（由 deductGearCards 在實際扣除後觸發；受詛者保護重入時靠
    // lastPenaltyTurnKey 去重）。penalizedIds 為本回合實際被扣齒輪或護盾的玩家 id。
    function recordPenaltyOutcome(gameState, before, penalizedIds) {
        const stats = ensureReviewStats(gameState);
        if (!stats || !before) return;
        const human = getHumanPlayer(gameState);
        if (!human || human.id !== before.playerId) return;
        const turnKey = (gameState.gameRound || 0) + '-' + (gameState.roundMarker || 0);
        if (stats.lastPenaltyTurnKey === turnKey) return;
        stats.lastPenaltyTurnKey = turnKey;

        const penalizedList = Array.isArray(penalizedIds) ? penalizedIds : [];
        const penalized = penalizedList.indexOf(human.id) !== -1;
        const pos = (typeof human.currentClockPosition === 'number') ? human.currentClockPosition : null;

        // (1) 高刻度受罰：在鐘面 10/11/12 且階段 5 實際被扣 GP 或護盾。
        if (penalized && pos !== null && pos >= 10) {
            stats.highClockPenalties.push({
                gameRound: Number(gameState.gameRound) || 0,
                turn: Number(gameState.roundMarker) || 0,
                position: pos,
                enteredThisTurn: !!human.pickedHourThisTurn
            });
        }

        // (2) 回填本回合能力紀錄：分針「離開受罰位置」即符合避險三條件。
        const gameRound = Number(gameState.gameRound) || 0;
        const turn = Number(gameState.roundMarker) || 0;
        stats.abilityLog.forEach(entry => {
            if (entry.gameRound !== gameRound || entry.turn !== turn) return;
            if (entry.penalizedAfter !== null && entry.penalizedAfter !== undefined) return;
            entry.penalizedAfter = penalized;
            if (entry.abilityId === 'minute_hand_move') {
                entry.evaded = !!entry.wasPenaltyTargetBefore && !penalized;
            }
        });

        // (3) 秒針「改變出牌」的反事實判定。
        evaluateCardSwitches(gameState, stats, human, penalized, penalizedList);
    }

    // 秒針換牌避險：人類未被扣，且換牌前後名次變化符合以下任一情況才算。
    // S1 換成小牌退出鐘面：選的牌排第 3 名或更後、沒選的牌本可進前 2 名，當回合翻出的
    //   小時卡含 10/11/12，且本回合確實有人被罰（以付費能力＋看牌後換牌與免費打小牌區分）。
    // S2 換牌搶到安全小時卡：第 1 名挑走 <= 9 的小時卡，剩下的 >= 10 小時卡由受罰者拿走。
    function evaluateCardSwitches(gameState, stats, human, penalized, penalizedIds) {
        const gameRound = Number(gameState.gameRound) || 0;
        const turn = Number(gameState.roundMarker) || 0;
        stats.abilityLog.forEach(entry => {
            if (entry.gameRound !== gameRound || entry.turn !== turn) return;
            if (entry.abilityId !== 'second_hand_double' && entry.abilityId !== 'second_hand_swap') return;
            if (entry.chosenValue == null || entry.unchosenValue == null || !Array.isArray(entry.otherValues)) return;
            if (penalized) { entry.evaded = false; return; }
            const rankOf = v => 1 + entry.otherValues.filter(o => typeof o === 'number' && o > v).length;
            const rankChosen = rankOf(entry.chosenValue);
            const rankUnchosen = rankOf(entry.unchosenValue);
            const maxDrawn = (Array.isArray(entry.drawnHourNumbers) && entry.drawnHourNumbers.length > 0)
                ? Math.max.apply(null, entry.drawnHourNumbers)
                : null;
            if (maxDrawn === null || maxDrawn < 10) return;
            if (penalizedIds.length === 0) return;
            if (rankChosen > 2 && rankUnchosen <= 2) {
                entry.evaded = true; // S1
                return;
            }
            if (rankChosen === 1 && rankUnchosen <= 2) {
                const picked = (typeof human.pickedHourCardThisTurnNumber === 'number')
                    ? human.pickedHourCardThisTurnNumber
                    : null;
                if (picked !== null && picked <= 9) {
                    const dangerousTaken = (gameState.players || []).some(p =>
                        p.id !== human.id && penalizedIds.indexOf(p.id) !== -1 &&
                        p.currentClockPosition === maxDrawn);
                    if (dangerousTaken) entry.evaded = true; // S2
                }
            }
        });
    }

    function computeSummary(stats, human, gameRound) {
        const log = (stats && Array.isArray(stats.abilityLog)) ? stats.abilityLog : [];
        const highClockPenalties = (stats && Array.isArray(stats.highClockPenalties)) ? stats.highClockPenalties : [];
        const mpSpent = log.reduce((s, e) => s + (Number(e.mpCost) || 0), 0);
        const mpKeySpent = log.filter(e => e.isKeyTurn).reduce((s, e) => s + (Number(e.mpCost) || 0), 0);
        const evadedEntries = log.filter(e => e.evaded);
        const summary = {
            gameRound: Number(gameRound) || 0,
            playerId: human ? human.id : null,
            highClockPenaltyCount: highClockPenalties.length,
            highClockPenaltyDetails: highClockPenalties.map(h => ({ turn: h.turn, position: h.position })),
            evadedCount: evadedEntries.length,
            evadedDetails: evadedEntries.map(e => ({
                turn: e.turn,
                abilityId: e.abilityId,
                posBefore: e.posBefore,
                posAfter: e.posAfter,
                chosenValue: e.chosenValue
            })),
            mpSpent: mpSpent,
            mpKeySpent: mpKeySpent,
            mpKeyPct: mpSpent > 0 ? Math.round((mpKeySpent / mpSpent) * 100) : null
        };
        return summary;
    }

    // 在 endGameRound 建立 lastRoundSummary 的同一位置呼叫：先凍結本局摘要，
    // 再把收集器歸零，下一局重新累計。摘要是純資料快照，結算彈窗只讀它。
    function freezeForRound(gameState) {
        if (!gameState) return null;
        const stats = ensureReviewStats(gameState);
        const human = getHumanPlayer(gameState);
        const summary = computeSummary(stats, human, gameState.gameRound);
        gameState.lastReviewSummary = summary;
        gameState.reviewStats = createReviewStats();
        return summary;
    }

    if (typeof window !== 'undefined') {
        window.ReviewStats = {
            createReviewStats: createReviewStats,
            ensureReviewStats: ensureReviewStats,
            getHumanId: getHumanId,
            computePenaltyTargets: computePenaltyTargets,
            isPenaltyTarget: isPenaltyTarget,
            didPickPreciousThisTurn: didPickPreciousThisTurn,
            getMpCap: getMpCap,
            recordAbility: recordAbility,
            recordCardSwitch: recordCardSwitch,
            snapshotHumanVitals: snapshotHumanVitals,
            recordPenaltyOutcome: recordPenaltyOutcome,
            computeSummary: computeSummary,
            freezeForRound: freezeForRound
        };
    }
})();
