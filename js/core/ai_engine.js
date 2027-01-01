// ai_engine.js - 3P / 4P / 5P AI 決策與異能判定引擎
// 依照 penalty.js 的實際結算規則，統一計算本回合受罰對象。
// positionOverrides 可用於評估分針移動後的位置，不會修改玩家狀態。
function getAIPenaltyTargets(gameState, positionOverrides = {}) {
    if (!gameState || !Array.isArray(gameState.players)) return [];

    const mode = gameState.gameMode || (typeof getGameMode === 'function' ? getGameMode() : '5P');
    const targetingMode = gameState.sinTargetingMode || 'default';
    const isPure = typeof mode === 'string' && mode.startsWith('PURE');
    const getPosition = p => Object.prototype.hasOwnProperty.call(positionOverrides, p.id)
        ? positionOverrides[p.id]
        : p.currentClockPosition;

    if (isPure) {
        const candidates = gameState.players.filter(p => !p.isEjected && typeof getPosition(p) === 'number');
        if (candidates.length === 0) return [];
        const maxPos = Math.max(...candidates.map(getPosition));
        return candidates.filter(p => getPosition(p) === maxPos);
    }

    const sinPlayer = gameState.players.find(p => p.type === '時之惡' && !p.isEjected);
    // 非 3P 模式下只要時之惡存活，預設處決（最高刻度）仍照常執行；牽引吞噬若未上鐘面則退回預設處決。
    if (mode !== '3P' && !sinPlayer) return [];
    const sinPosition = sinPlayer ? getPosition(sinPlayer) : null;
    const effectiveMode = (targetingMode === 'sin' && typeof sinPosition === 'number') ? 'sin' : 'default';

    if (effectiveMode === 'default' || mode === '3P') {
        const candidates = gameState.players.filter(p => {
            const allowedType = mode === '3P'
                ? p.type === '時魔'
                : (p.type === '時魔' || p.type === '受詛者' || p.type === '時之惡' || p.type === '天使');
            return allowedType && !p.isEjected && Boolean(getPosition(p));
        });
        if (candidates.length === 0) return [];
        const maxPos = Math.max(0, ...candidates.map(getPosition));
        return candidates.filter(p => getPosition(p) === maxPos);
    }

    const targets = gameState.players.filter(p =>
        (p.type === '時魔' || p.type === '受詛者' || p.type === '天使') &&
        !p.isEjected && Boolean(getPosition(p))
    );
    if (targets.length === 0) return [];

    const closestDistance = Math.min(...targets.map(p => getCircularDistance(getPosition(p), sinPosition)));
    return targets.filter(p => getCircularDistance(getPosition(p), sinPosition) === closestDistance);
}



const AI_ACTION_STRENGTH_LABELS = {
    1: '極度保守',
    2: '保守',
    3: '均衡',
    4: '積極',
    5: '極度積極'
};

const AI_ROLE_BASE_ACTION_STRENGTH = {
    general: { critical: 5, dangerous: 3, safe: 2, advantage: 3 },
    sin: { critical: 5, dangerous: 3, safe: 3, advantage: 5 },
    cursed: { critical: 5, dangerous: 3, safe: 4, advantage: 5 },
    preEvolutionDemon: { critical: 5, dangerous: 3, safe: 3, advantage: 4 },
    evolvedDemon: { critical: 5, dangerous: 3, safe: 2, advantage: 2 }
};

// 判斷候選卡是否推進幼體時魔的既定進化條件。
// 進化條件依 abilities.js：3 個時代＋珍貴、4 個不同數字＋珍貴、
// 5 張卡＋2 張珍貴，或 3 張珍貴。
function isTimeDemonEvolutionTargetCard(player, card) {
    if (!player || !card || player.type !== '時魔') return false;
    const held = Array.isArray(player.hourCards) ? player.hourCards : [];
    if (typeof checkEvolutionCondition === 'function' &&
        checkEvolutionCondition({ hourCards: held }).met) return false;

    const preciousCount = held.filter(c => c && c.isPrecious).length;
    const ageGroups = new Set(held.map(c => c?.ageGroup).filter(Boolean));
    const uniqueNumbers = new Set(held.map(c => c?.number).filter(n => typeof n === 'number'));

    const addsPreciousProgress = card.isPrecious === true && preciousCount < 3;
    const addsAgeProgress =
        ['幼年', '少年', '青年', '中年'].includes(card.ageGroup) &&
        !ageGroups.has(card.ageGroup) &&
        ageGroups.size < 3;
    const addsNumberProgress =
        typeof card.number === 'number' &&
        !uniqueNumbers.has(card.number) &&
        uniqueNumbers.size < 4;
    const addsFiveCardProgress = held.length < 5 && preciousCount >= 2;

    return addsPreciousProgress || addsAgeProgress || addsNumberProgress || addsFiveCardProgress;
}

function isUnEvolvedTimeDemon(player, gameState) {
    return Boolean(
        player &&
        player.type === '時魔' &&
        !['時針', '分針', '秒針'].includes(player.roleCard) &&
        (gameState?.gameMode === '4P' || gameState?.gameMode === '5P' || gameState?.gameMode === '5P_ANGEL')
    );
}

// 依角色既定目標產生「優勢」判斷條件；角色目標只用於分類，不直接改變選牌。
function getAIRoleGoalPredicate(player, gameState) {
    if (!player || !gameState) return null;

    if (player.type === '時之惡') {
        return (card, sinPlayer, state) => {
            const projectedTargets = getAIPenaltyTargets(state, { [sinPlayer.id]: card.number });
            return projectedTargets.some(target =>
                target.id !== sinPlayer.id && (target.type === '時魔' || target.type === '受詛者' || target.type === '天使')
            );
        };
    }

    if (player.type === '受詛者') {
        return card => card.isPrecious === true;
    }

    if (isUnEvolvedTimeDemon(player, gameState)) {
        return (card, demonPlayer) => isTimeDemonEvolutionTargetCard(demonPlayer, card);
    }

    // 進化後時魔以保護現有齒輪分數為主，不額外追求加分目標。
    return null;
}

// 取得角色在指定處境下的基礎行動強度（1–5）。
function getAIBaseActionStrength(player, situationLevel) {
    if (!player) return null;

    let roleKey = 'general';
    if (player.type === '時之惡') {
        roleKey = 'sin';
    } else if (player.type === '受詛者') {
        roleKey = 'cursed';
    } else if (player.type === '時魔') {
        roleKey = ['時針', '分針', '秒針'].includes(player.roleCard)
            ? 'evolvedDemon'
            : 'preEvolutionDemon';
    }

    const roleTable = AI_ROLE_BASE_ACTION_STRENGTH[roleKey];
    return Object.prototype.hasOwnProperty.call(roleTable, situationLevel)
        ? roleTable[situationLevel]
        : null;
}

// 綜合手牌數量與平均強度，計算 0–1 資源係數 R = Q × S。
function getAIResourceCoefficient(player) {
    if (!player) return null;
    const hand = Array.isArray(player.hand) ? player.hand : [];
    const currentCount = hand.length;

    // 舊存檔或測試資料若沒有初始張數，沿用目前張數作基準，避免錯誤地判定資源不足。
    const storedInitialCount = Number(player.initialHandCount);
    const initialCount = Number.isFinite(storedInitialCount) && storedInitialCount > 0
        ? storedInitialCount
        : currentCount;

    if (initialCount <= 0) return 0;

    const quantityRatio = Math.max(0, Math.min(1, currentCount / initialCount));
    const handStrengthScore = getMinuteHandStrengthScore(player);
    const normalizedStrength = typeof handStrengthScore === 'number'
        ? Math.max(0, Math.min(1, handStrengthScore / 100))
        : 0;

    return quantityRatio * normalizedStrength;
}

// 依處境基礎強度及資源係數調整行動強度；危急固定為 5，不受資源不足影響。
function getAIActionStrength(player, gameState, options = {}) {
    const situation = getAIPlayerSituation(player, gameState, options);
    if (!situation) return null;

    const baseStrength = getAIBaseActionStrength(player, situation.level);
    if (typeof baseStrength !== 'number') return null;

    const resourceCoefficient = getAIResourceCoefficient(player);
    let resourceAdjustment = 0;
    let finalStrength = baseStrength;

    if (situation.level === 'critical') {
        finalStrength = 5;
    } else {
        if (typeof resourceCoefficient === 'number') {
            if (resourceCoefficient < 0.35) resourceAdjustment = -1;
            else if (resourceCoefficient > 0.65) resourceAdjustment = 1;
        }
        finalStrength = Math.max(1, Math.min(5, baseStrength + resourceAdjustment));
    }

    return {
        situation,
        baseStrength,
        resourceCoefficient,
        resourceAdjustment,
        actionStrength: finalStrength,
        actionLabel: AI_ACTION_STRENGTH_LABELS[finalStrength]
    };
}

if (typeof window !== 'undefined') {
    window.getAIActionStrength = getAIActionStrength;
    window.getAIResourceCoefficient = getAIResourceCoefficient;
    window.getAIBaseActionStrength = getAIBaseActionStrength;
}

// 評估 AI 玩家目前的四級處境。
// level: critical（危急）、dangerous（危險）、safe（安全）、advantage（優勢）。
// candidateHourCards 可覆寫目前翻開的小時卡；roleGoalPredicate 用來識別符合角色目標的候選卡。
// 優勢必須同時滿足：候選卡符合角色目標，而且取得後不會令自己成為受罰對象。
function getAIPlayerSituation(player, gameState, options = {}) {
    if (!player || !gameState || !Array.isArray(gameState.players)) return null;

    const currentTargets = getAIPenaltyTargets(gameState);
    const isCurrentlyTargeted = currentTargets.some(target => target.id === player.id);
    const candidateCards = Array.isArray(options.candidateHourCards)
        ? options.candidateHourCards
        : (Array.isArray(gameState.currentDrawnHourCards) ? gameState.currentDrawnHourCards : []);
    const safeCandidateCards = [];
    const dangerousCandidateCards = [];
    const roleGoalPredicate = typeof options.roleGoalPredicate === 'function'
        ? options.roleGoalPredicate
        : getAIRoleGoalPredicate(player, gameState);
    const safeRoleGoalCards = [];

    for (const card of candidateCards) {
        if (!card || typeof card.number !== 'number' || !Number.isFinite(card.number)) continue;
        const projectedTargets = getAIPenaltyTargets(gameState, { [player.id]: card.number });
        const becomesTargeted = projectedTargets.some(target => target.id === player.id);

        if (becomesTargeted) {
            dangerousCandidateCards.push(card);
        } else {
            safeCandidateCards.push(card);
            if (roleGoalPredicate && roleGoalPredicate(card, player, gameState)) {
                safeRoleGoalCards.push(card);
            }
        }
    }

    let level;
    if (isCurrentlyTargeted) {
        level = 'critical';
    } else if (dangerousCandidateCards.length > 0) {
        level = 'dangerous';
    } else if (safeRoleGoalCards.length > 0) {
        level = 'advantage';
    } else {
        level = 'safe';
    }

    return {
        level,
        isCurrentlyTargeted,
        safeCandidateCards,
        dangerousCandidateCards,
        roleGoalCards: safeRoleGoalCards
    };
}

if (typeof window !== 'undefined') {
    window.getAIPlayerSituation = getAIPlayerSituation;
}

var GAME_CONFIG = (typeof window !== 'undefined' && window.GAME_CONFIG) ? window.GAME_CONFIG : (typeof GAME_CONFIG !== 'undefined' ? GAME_CONFIG : { enableAbilities: false });

function activateSinTargetingAbility(gameState) {
    if (!GAME_CONFIG.enableAbilities) return;

    const sinPlayer = gameState.players.find(p => p.type === '時之惡' && !p.isEjected);
    if (!sinPlayer) return;
	
    // 如果是人類扮演時之惡，直接退出，不執行 AI 自動判定(人類玩家需透過 UI 按鈕手動發動)
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1';
    if (sinPlayer.id === humanId) {
        // ✅ 保險：人類未手動觸發能力時，回合預設規則應回到接近 12
        gameState.sinTargetingMode = 'default';
        return;
    }

    if (sinPlayer.specialAbilityUsed) return;

    // 場上必須有存活的時魔
    const timeDemons = gameState.players.filter(p => p.type === '時魔' && !p.isEjected);
    if (timeDemons.length === 0) return;

    const COST = window.GAME_DATA?.ABILITY_COSTS?.SIN_PULL || 2;

    if (gameState.isInteractiveTutorial && gameState.gameRound === 1) {
        const roundScript = window.INTERACTIVE_TUTORIAL_SCRIPT?.rounds?.[gameState.roundMarker];
        if (roundScript && roundScript.forceSinPull && sinPlayer.mana >= COST) {
            sinPlayer.mana = Math.max(0, (sinPlayer.mana || 0) - COST);
            sinPlayer.specialAbilityUsed = true;
            gameState.sinPullCostThisTurn = COST;
            gameState.sinTargetingMode = 'sin';
            appLogger.log(`◆【時之惡】(AI) 發動牽引吞噬！若搶到小時卡將站上鐘面處決距離最近者。`);
        } else {
            gameState.sinTargetingMode = 'default';
        }
        return;
    }

    const hand = Array.isArray(sinPlayer.hand) ? sinPlayer.hand : [];
    const maxCardVal = hand.length > 0 ? Math.max(...hand.map(c => c.value)) : 0;
    const isEasy = (window.GAME_CONFIG?.aiDifficulty === 'easy');

    if (isEasy) {
        // 簡單難度：有足夠 MP 且手牌具競標力時 45% 機率發動牽引吞噬
        if (sinPlayer.mana >= COST && hand.length > 0 && maxCardVal >= 35 && checkChance(0.45)) {
            sinPlayer.mana = Math.max(0, (sinPlayer.mana || 0) - COST);
            sinPlayer.specialAbilityUsed = true;
            gameState.sinPullCostThisTurn = COST;
            gameState.sinTargetingMode = 'sin';
            appLogger.log(`◆【時之惡】(AI-簡單) 發動牽引吞噬！消耗 ${COST} MP。`);
        } else {
            gameState.sinTargetingMode = 'default';
        }
        return;
    }

    // 一般難度：評估手牌搶拍能力（至少持有 >= 42 的牌）且翻出小時卡上板後，牽引吞噬能更精準命中時魔
    if (sinPlayer.mana >= COST && hand.length > 0 && maxCardVal >= 42) {
        const defaultTargets = getAIPenaltyTargets({ ...gameState, sinTargetingMode: 'default' });
        const defaultHitsDemon = defaultTargets.some(p => p.type === '時魔');
        const drawnHours = Array.isArray(gameState.currentDrawnHourCards) ? gameState.currentDrawnHourCards : [];
        const canHitDemonAfterLand = drawnHours.some(c => {
            if (!c || typeof c.number !== 'number') return false;
            const simTargets = getAIPenaltyTargets(
                { ...gameState, sinTargetingMode: 'sin' },
                { [sinPlayer.id]: c.number }
            );
            return simTargets.some(p => p.type === '時魔');
        });

        let shouldPull = false;
        if (!defaultHitsDemon && canHitDemonAfterLand) {
            shouldPull = checkChance(0.75);
        } else if (canHitDemonAfterLand && sinPlayer.mana >= COST + 2) {
            shouldPull = checkChance(0.35);
        }

        if (shouldPull) {
            sinPlayer.mana = Math.max(0, (sinPlayer.mana || 0) - COST);
            sinPlayer.specialAbilityUsed = true;
            gameState.sinPullCostThisTurn = COST;
            gameState.sinTargetingMode = 'sin';
            appLogger.log(`◆【時之惡】(AI) 發動牽引吞噬！消耗 ${COST} MP，搶得小時卡後將處決距離最近者。`);
            return;
        }
    }

    gameState.sinTargetingMode = 'default';
}

// AI 時之惡：不參與競標棄牌回能（+1 MP，與封鎖／牽引吞噬互斥）
function activateSinSkipBidRecoverAI(gameState) {
    if (!GAME_CONFIG.enableAbilities) return false;
    if (!gameState || (gameState.isInteractiveTutorial && gameState.gameRound === 1)) return false;

    const sinPlayer = (gameState.players || []).find(p => p.type === '時之惡' && !p.isEjected);
    if (!sinPlayer || sinPlayer.specialAbilityUsed) return false;

    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1';
    if (sinPlayer.id === humanId) return false;

    const hand = Array.isArray(sinPlayer.hand) ? sinPlayer.hand : [];
    if (hand.length === 0) return false;

    const sinMpCap = (typeof window !== 'undefined' && window.ReviewStats && typeof window.ReviewStats.getMpCap === 'function')
        ? window.ReviewStats.getMpCap(sinPlayer)
        : ((typeof sinPlayer.roundStartGearCards === 'number' ? sinPlayer.roundStartGearCards : (sinPlayer.gearCards || 0)) + 2);
    if ((sinPlayer.mana || 0) >= sinMpCap) return false;

    const maxCardVal = Math.max(...hand.map(c => c.value));
    const minCard = hand.reduce((best, c) => (!best || c.value < best.value ? c : best), null);
    if (!minCard) return false;

    const isEasy = (window.GAME_CONFIG?.aiDifficulty === 'easy');
    const shouldRecover = isEasy
        ? (sinPlayer.mana <= 1 && checkChance(0.5))
        : ((sinPlayer.mana <= 2 && maxCardVal < 40) || (sinPlayer.mana === 0 && maxCardVal < 50));

    if (!shouldRecover) return false;

    if (typeof activateSinSkipBidRecover === 'function') {
        return Boolean(activateSinSkipBidRecover(gameState, sinPlayer.id, minCard.value));
    }
    return false;
}


//新增 AI 封印判定函式（統一經由核心入口 activateSinSealAbility 執行，確保冷卻與扣魔一致）
function activateSinSealAI(gameState) {
    if (!GAME_CONFIG.enableAbilities) return;
    if (gameState && gameState.isInteractiveTutorial && gameState.gameRound === 1) return;

    const sinPlayer = gameState.players.find(p => p.type === '時之惡' && !p.isEjected);
    if (!sinPlayer) return;

    // 1. 檢查是否為 AI (人類玩家手動發動，不在此處理)
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1';
    if (sinPlayer.id === humanId) return;

    // 2. 檢查本回合是否已發動過能力或仍在冷卻中
    if (sinPlayer.specialAbilityUsed) return;
    if ((gameState.sinSealCooldown || 0) > 0) return;

    // 3. 條件檢查
    const COST = window.GAME_DATA?.ABILITY_COSTS?.SIN_SEAL || 3;
    
    // 計算場上「已進化」的時魔數量
    const evolvedCount = gameState.players.filter(p => 
        p.type === '時魔' && !p.isEjected && 
        ['時針', '分針', '秒針'].includes(p.roleCard)
    ).length;

    // 觸發條件：MP >= 3, 進化時魔 >= 2, 機率 50%
    if (sinPlayer.mana >= COST && evolvedCount >= 2 && checkChance(0.5)) {
        if (typeof activateSinSealAbility === 'function') {
            activateSinSealAbility(gameState, sinPlayer.id);
        }
    }
}

// 先按時針目前鐘面位置決定下一回合策略：搶奪或置身事外。
// 10–12 為高度風險、採搶奪；1–6 為低風險、採置身事外。
// 7–9 為中度風險，比較 50–60 與 1–49 分鐘卡數量；相同則交由原有小時卡風險判斷。
function getHourHandStrategy(player) {
    const position = player?.currentClockPosition;
    if (typeof position !== 'number' || !Number.isFinite(position)) return 'balanced';
    if (position >= 10 && position <= 12) return 'compete';
    if (position >= 1 && position <= 6) return 'disengage';

    if (position >= 7 && position <= 9) {
        const hand = Array.isArray(player?.hand) ? player.hand : [];
        const validValues = hand
            .map(card => card?.value)
            .filter(value => typeof value === 'number' && value >= 1 && value <= 60);
        const highCount = validValues.filter(value => value >= 50).length;
        const lowCount = validValues.filter(value => value <= 49).length;

        if (highCount > lowCount) return 'compete';
        if (lowCount > highCount) return 'disengage';
    }

    return 'balanced';
}

// 通用分鐘手牌強度分數，供其他 AI 角色的資源係數沿用。
// 四個區間依牌值高低給予 1–4 級分：1–19=1、20–39=2、40–49=3、50–60=4。
function getMinuteHandStrengthScore(player) {
    const hand = Array.isArray(player?.hand) ? player.hand : [];
    if (hand.length === 0) return null;

    const scoreByBand = value => {
        if (typeof value !== 'number' || value < 1 || value > 60) return 0;
        if (value >= 50) return 4;
        if (value >= 40) return 3;
        if (value >= 20) return 2;
        return 1;
    };

    const totalScore = hand.reduce((sum, card) => sum + scoreByBand(card?.value), 0);
    return (totalScore / (hand.length * 4)) * 100;
}

// 時針專用策略分數（0–100）：搶奪策略看 50–60，置身事外看 1–49。
// 分數代表手牌中符合策略的比例；比例越低，越需要移走高風險小時卡。
function getHourHandStrategyScore(player, strategy) {
    if (strategy !== 'compete' && strategy !== 'disengage') return null;

    const hand = Array.isArray(player?.hand) ? player.hand : [];
    const validValues = hand
        .map(card => card?.value)
        .filter(value => typeof value === 'number' && value >= 1 && value <= 60);
    if (validValues.length === 0) return null;

    const favorableCount = validValues.filter(value =>
        strategy === 'compete' ? value >= 50 : value <= 49
    ).length;
    return (favorableCount / validValues.length) * 100;
}

// 手牌越不符合已選策略，越傾向移走高風險小時卡。
// 以 50 分作基準，每相差 10 分調整 5 個百分點；限制於 0.1–0.95。
function getHourHandMoveChance(baseChance, handStrengthScore) {
    if (typeof handStrengthScore !== 'number') return baseChance;
    const adjustedChance = baseChance + (50 - handStrengthScore) / 200;
    return Math.max(0.1, Math.min(0.95, adjustedChance));
}

// ✅ AI 時針預知與移牌決策函式
function hourHandPreMinuteAI(gameState) {
    if (typeof gameState?.gameMode === 'string' && gameState.gameMode.startsWith('PURE')) return;
    if (!GAME_CONFIG.enableAbilities || gameState.abilityMarker) return;
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;

    // 找出所有非人類、存活且身分為時針（或時針覺醒天使）的玩家
    const hourHandAIs = gameState.players.filter(p =>
        p.id !== humanId &&
        !p.isEjected &&
        (p.roleCard === '時針' || (p.type === '天使' && p.angelAwakening === '時針'))
    );

    if (hourHandAIs.length === 0) return;

    hourHandAIs.forEach(aiPlayer => {
        // 先評估時針（時魔）新能力：3 MP 頂牌置換（高危站位 >=10 且頂牌為低刻度安全卡 <=6 時觸發）
        // 互斥：頂牌置換與頂牌移底同回合只能擇一，發動成功後直接結束本回合評估
        if (aiPlayer.type === '時魔' && aiPlayer.roleCard === '時針' && typeof canUseHourHandSwapTopCard === 'function' && canUseHourHandSwapTopCard(gameState, aiPlayer)) {
            const topCardForSwap = gameState.hourDeck[gameState.hourDeck.length - 1];
            if (topCardForSwap && aiPlayer.currentClockPosition >= 10 && topCardForSwap.number <= 6) {
                if (typeof hourHandSwapTopCard === 'function' && hourHandSwapTopCard(gameState, aiPlayer.id)) {
                    return;
                }
            }
        }
        if (aiPlayer.hourHandSwapUsed) return;

        // 先按自身鐘面位置決定下一回合策略，再以對應方向評估分鐘手牌。
        const handStrategy = getHourHandStrategy(aiPlayer);
        const handStrengthScore = getHourHandStrategyScore(aiPlayer, handStrategy);

        // 時針每回合最多可發動 2 次
        for (let i = 0; i < 2; i++) {
            if (!Array.isArray(gameState.hourDeck) || gameState.hourDeck.length === 0) break;
            const moveCount = aiPlayer.hourHandMoveCount || 0;
            if (moveCount >= 2) break;

            const baseCost = window.GAME_DATA?.ABILITY_COSTS?.TIME_HAND_MOVE || 1;
            const currentCost = (moveCount === 0) ? baseCost : 2;
            if (aiPlayer.mana < currentCost) break;

            // 查看牌庫頂牌（陣列末端）
            const topCard = gameState.hourDeck[gameState.hourDeck.length - 1];
            if (!topCard) break;

            let shouldMove = false;

            if (gameState.gameMode === '3P') {
                // === 3P 時針專屬移牌判定 ===
                // 3P 模式沒有珍貴卡，純粹依據鐘面安全性調度：
                // 12 與 11 是致命大牌，強烈建議移到底部避險
                if (topCard.number >= 11) {
                    shouldMove = true;
                } else if (topCard.number >= 9 && checkChance(getHourHandMoveChance(0.7, handStrengthScore))) {
                    shouldMove = true;
                } else if (aiPlayer.currentClockPosition !== null && topCard.number >= aiPlayer.currentClockPosition && topCard.number >= 8 && checkChance(getHourHandMoveChance(0.6, handStrengthScore))) {
                    // 比自己當前位置大且偏高，移開以策安全
                    shouldMove = true;
                } else {
                    // 1~7 號相對安全或具有優良落點價值，保留在牌頂
                    shouldMove = false;
                }
            } else {
                // 決策：
                // 1. 若頂牌是珍貴卡，時魔視為關鍵獲勝目標，保留在牌頂以供下回合奪取
                if (topCard.isPrecious) {
                    shouldMove = false;
                } else if (topCard.number === 12) {
                    // 2. 12 號是最高危險區，極高風險，強烈建議移到底部
                    shouldMove = true;
                } else if (topCard.number >= 10 && checkChance(getHourHandMoveChance(0.6, handStrengthScore))) {
                    // 3. 高數值卡偏危險；手牌較弱時提高移牌意願，手牌較強時保留原始牌頂競爭機會
                    shouldMove = true;
                } else if (aiPlayer.currentClockPosition !== null && topCard.number === aiPlayer.currentClockPosition && checkChance(getHourHandMoveChance(0.5, handStrengthScore))) {
                    // 4. 與自身位置相同，若抽出無法推進，考慮移開
                    shouldMove = true;
                }
            }

            if (shouldMove && typeof hourHandMoveTopToBottom === 'function') {
                const success = hourHandMoveTopToBottom(gameState, aiPlayer.id);
                if (!success) break;
            } else {
                break; // 頂牌符合預期，不再繼續移
            }
        }
    });
}

if (typeof window !== 'undefined') {
    window.hourHandPreMinuteAI = hourHandPreMinuteAI;
}

function tryApplySecondHandSwapAI(player, gameState, chosenCard) {
    if (!chosenCard || typeof chosenCard.value !== 'number') return chosenCard;
    const isSecondHandOrAwakenedAngel = Boolean(player && (player.roleCard === '秒針' || (player.type === '天使' && player.angelAwakening === '秒針')));
    if (!GAME_CONFIG.enableAbilities || !isSecondHandOrAwakenedAngel) return chosenCard;
    if (!gameState || gameState.abilityMarker || player.specialAbilityUsed) return chosenCard;

    const SWAP_COST = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SWAP) || 1;
    if ((player.mana || 0) < SWAP_COST) return chosenCard;
    if (typeof isMinuteCardPlayedInGame !== 'function') return chosenCard;

    const hand = Array.isArray(player.hand) ? player.hand : [];

    // 直接使用與 penalty.js 相同的受罰對象集合，避免兩套規則分歧。
    const isDangerous = getAIPenaltyTargets(gameState).some(p => p.id === player.id);

    // 細點數分鐘卡定義為 1–15（包含 1 與 15）。
    // chosenCard 已先從手牌移出，因此必須連同它一起計算。
    const hasSmallEscapeCard =
        (chosenCard.value >= 1 && chosenCard.value <= 15) ||
        hand.some(c => c && c.value >= 1 && c.value <= 15);

    // 情境一：目前位置危急，需要搶到新小時卡避開扣分。
    // 若本局較早時已有人打出原始數值為 60 的分鐘卡，則把 1 當成 60，爭取較高出牌順位。
    if (isDangerous && isMinuteCardPlayedInGame(gameState, 60)) {
        if (chosenCard.value === 1) {
            player.mana -= SWAP_COST;
            player.specialAbilityUsed = true;
            if (window.gameAudio) window.gameAudio.playAbility();
            appLogger.log(`⧖【秒針】${player.name} (AI) 耗用 ${SWAP_COST} MP，位置危急，將 [1] 當成 [60] 打出以爭取新小時卡！`);
            return { ...chosenCard, value: 60, originalValue: 1, isSecondHandSwapped: true };
        }

        const oneIdx = hand.findIndex(c => c && c.value === 1);
        if (oneIdx !== -1) {
            const [oneCard] = hand.splice(oneIdx, 1);
            hand.push(chosenCard);
            player.mana -= SWAP_COST;
            player.specialAbilityUsed = true;
            if (window.gameAudio) window.gameAudio.playAbility();
            appLogger.log(`⧖【秒針】${player.name} (AI) 耗用 ${SWAP_COST} MP，位置危急，將手中 [1] 當成 [60] 打出以爭取新小時卡！`);
            return { ...oneCard, value: 60, originalValue: 1, isSecondHandSwapped: true };
        }
        return chosenCard;
    }

    // 情境二：目前位置安全，但手中沒有可置身事外的小點數分鐘牌。
    // 若本局較早時已有人打出原始數值為 1 的分鐘卡，則把 60 當成 1，降低取得小時卡的順位。
    if (!isDangerous && !hasSmallEscapeCard && isMinuteCardPlayedInGame(gameState, 1)) {
        if (chosenCard.value === 60) {
            player.mana -= SWAP_COST;
            player.specialAbilityUsed = true;
            if (window.gameAudio) window.gameAudio.playAbility();
            appLogger.log(`⧖【秒針】${player.name} (AI) 耗用 ${SWAP_COST} MP，位置安全且缺乏小牌，將 [60] 當成 [1] 打出以避免取得危險小時卡！`);
            return { ...chosenCard, value: 1, originalValue: 60, isSecondHandSwapped: true };
        }

        const sixtyIdx = hand.findIndex(c => c && c.value === 60);
        if (sixtyIdx !== -1) {
            const [sixtyCard] = hand.splice(sixtyIdx, 1);
            hand.push(chosenCard);
            player.mana -= SWAP_COST;
            player.specialAbilityUsed = true;
            if (window.gameAudio) window.gameAudio.playAbility();
            appLogger.log(`⧖【秒針】${player.name} (AI) 耗用 ${SWAP_COST} MP，位置安全且缺乏小牌，將手中 [60] 當成 [1] 打出以避免取得危險小時卡！`);
            return { ...sixtyCard, value: 1, originalValue: 60, isSecondHandSwapped: true };
        }
    }

    return chosenCard;
}

// =========================================================
// ⏱️ 3P 競速對抗模式專屬 AI 決策系統 (Dedicated 3P Mode AI)
// =========================================================

function makeAIChoice3P(player, gameState) {
    if (!player.hand || player.hand.length === 0) return null;
    const sortedHand = [...player.hand].sort((a, b) => a.value - b.value);
    const handSize = sortedHand.length;
    const drawnHours = gameState.currentDrawnHourCards || [];
    const myPos = player.currentClockPosition;
    const isEasy = (window.GAME_CONFIG?.aiDifficulty === 'easy');
    // 簡單難度維持原有選牌；一般難度依處境與資源計算行動強度。
    const actionStrength = !isEasy && typeof getAIActionStrength === 'function'
        ? (getAIActionStrength(player, gameState)?.actionStrength ?? 3)
        : 3;

    function pickIndex(rankA, rankB, isFromSmallest) {
        // 強度只調節策略既定方向上的投入程度，不改變「搶前位／避後位」的目標方向。
        // rank 越接近 1，代表越偏向該方向的極端順位；低強度往中位數收斂但不跨入反方向半區。
        const rankShift = 3 - actionStrength;
        const adjustRank = (rank) => {
            if (rankShift > 0) {
                const cap = Math.min(handSize, Math.max(rank, Math.ceil(handSize / 2)));
                return Math.max(1, Math.min(cap, rank + rankShift));
            }
            return Math.max(1, Math.min(handSize, rank + rankShift));
        };
        const adjustedRankA = adjustRank(rankA);
        const adjustedRankB = adjustRank(rankB);
        const chosenRank = checkChance(0.5) ? adjustedRankA : adjustedRankB;
        if (isFromSmallest) {
            return Math.min(chosenRank - 1, handSize - 1);
        } else {
            return Math.max(handSize - chosenRank, 0);
        }
    }

    let selectedIndex = 0;

    if (isEasy) {
        // === 3P 簡單模式 (基礎啟發式) ===
        // 若自身面臨較高數值 (>= 8)，嘗試出大牌搶翻出的小時卡避險
        if (myPos !== null && myPos >= 8 && drawnHours.some(c => c.number < myPos)) {
            selectedIndex = pickIndex(1, 2, false); // 搶前排
        } else if (drawnHours.every(c => c.number >= 10)) {
            // 場上都是危險大牌，故意出小牌避坑
            selectedIndex = pickIndex(1, 2, true);
        } else {
            // 隨機平均出牌
            selectedIndex = Math.floor(handSize / 2);
        }
    } else {
        // === 3P 一般模式 (新改良三角博弈演算法) ===
        const otherAlive = (gameState.players || []).filter(p => p.id !== player.id && !p.isEjected);
        const otherPositions = otherAlive
            .map(p => p.currentClockPosition)
            .filter(pos => typeof pos === 'number');
        const maxOtherPos = otherPositions.length > 0 ? Math.max(...otherPositions) : null;

        const round = gameState.roundMarker || 1;
        const isEarly = (round <= 4 && handSize >= 5);

        // 輔助函式：出大牌時在前期適度保留王牌 (58-60)
        const pickAggressive = (rankA, rankB, urgent = false) => {
            const rawIdx = pickIndex(rankA, rankB, false);
            if (!urgent && isEarly && rawIdx === handSize - 1) {
                return Math.max(0, handSize - 2);
            }
            return rawIdx;
        };

        const minDrawn = drawnHours.length > 0 ? Math.min(...drawnHours.map(c => c.number)) : 6;

        // 1. 致命毒牌判定 (Poison Hour Check)：
        // 若場上翻出的 2 張小時卡都比其他對手當前位置還要大 (例如對手在 4、6，場上是 10、11)
        // 且自己目前位置安全 (myPos < minDrawn 或尚未落位)
        // 此時若拿小時卡必成最大值受罰，反之拿第 3 名 (不拿牌) 100% 安全！
        const isPoisonTrap = (maxOtherPos !== null && drawnHours.length > 0 &&
            drawnHours.every(c => c.number > maxOtherPos) &&
            (myPos === null || myPos < minDrawn));

        // 2. 救命逃生判定 (Emergency Escape Check)：
        // 若自身當前已經是場上最高位置 (或 >= 9 極高危險)，且場上有更小的小時卡可以逃離
        const isCurrentlyHighest = (maxOtherPos !== null && myPos !== null && myPos >= maxOtherPos);
        const hasEscapeCard = (myPos !== null && minDrawn < myPos);
        const isUrgentEscape = (isCurrentlyHighest || (myPos !== null && myPos >= 9)) && hasEscapeCard;

        // 3. 完美佔點 (Sweet Spot Capture)：
        // 場上有極度安全的低數值卡 (<= 3)，且搶先拿到可以長期處於安全區
        const hasSuperSafeCard = (minDrawn <= 3);

        // 4. 優勢巡航 (Safe Stalling)：
        // 自身當前已在極安全位置 (<= 4)，且其他對手有更高數值擋在前方
        const isComfortablySafe = (myPos !== null && myPos <= 4 && maxOtherPos !== null && maxOtherPos > myPos);

        if (isPoisonTrap) {
            // [陷阱回合]：全力出小牌以求落入第 3 名，讓對手被迫吃毒牌受罰
            selectedIndex = pickIndex(1, 2, true);
        }
        else if (isUrgentEscape) {
            // [逃生回合]：必須擠進前 2 名挑牌以洗掉身上的危險位置
            selectedIndex = pickAggressive(1, 2, true);
        }
        else if (hasSuperSafeCard && (myPos === null || minDrawn < myPos)) {
            // ⭐ 搶佔安全刻度：穩健爭取前 2 名
            selectedIndex = pickAggressive(2, 3, false);
        }
        else if (isComfortablySafe) {
            // [優勢巡航]：自己位置已經很好，出中低牌省大牌，第 2 或第 3 名皆可接受
            selectedIndex = pickIndex(2, 3, true);
        }
        else if (myPos === null) {
            // 開局首輪尚未落點：以中上位牌爭取適中落點
            selectedIndex = pickAggressive(2, 3, false);
        }
        else {
            // 穩健過渡
            selectedIndex = Math.floor(handSize / 2);
        }
    }

    const targetCardValue = sortedHand[selectedIndex].value;
    const originalIndex = player.hand.findIndex(c => c.value === targetCardValue);
    const chosenCard = player.hand.splice(originalIndex, 1)[0];

    // 先判斷 1/60 互換；若已互換，立即回傳該牌，確保本回合必定打出互換牌，
    // 並且不再考慮「蓋放兩張、翻牌後二選一」能力。
    const swappedChoice = tryApplySecondHandSwapAI(player, gameState, chosenCard);
    if (swappedChoice !== chosenCard) return swappedChoice;

    // --- 3P 秒針專屬能力判定 ---
    const SEC_COST = window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT_3P || 2;
    if (
        GAME_CONFIG.enableAbilities &&
        player.roleCard === '秒針' &&
        !gameState.abilityMarker &&
        !player.specialAbilityUsed &&
        player.mana >= SEC_COST &&
        player.hand.length >= 1
    ) {
        let shouldActivateSec = false;
        if (isEasy) {
            shouldActivateSec = checkChance(0.6);
        } else {
            const hasDangerHour = drawnHours.some(c => c.number >= 9);
            const hasSafeHour = drawnHours.some(c => c.number <= 4);
            const isHighStakes = (hasDangerHour && hasSafeHour) || (myPos !== null && myPos >= 8);
            shouldActivateSec = isHighStakes ? checkChance(0.85) : checkChance(0.5);
        }

        if (shouldActivateSec) {
            const remainingSorted = [...player.hand].sort((a, b) => a.value - b.value);
            const altLow = remainingSorted[0];
            const altHigh = remainingSorted[remainingSorted.length - 1];

            const altCard =
                (Math.abs((altHigh?.value ?? 0) - chosenCard.value) >= Math.abs(chosenCard.value - (altLow?.value ?? 0)))
                    ? altHigh
                    : altLow;

            const altIdx = player.hand.indexOf(altCard);
            if (altIdx !== -1) {
                player.hand.splice(altIdx, 1);
                player.mana -= SEC_COST;
                player.specialAbilityUsed = true;
                if (window.gameAudio) window.gameAudio.playAbility();
                appLogger.log(`⧖【秒針】${player.name} (3P AI) 耗用 ${SEC_COST} MP，蓋放 2 張分鐘卡（翻牌後二選一）。`);
                return {
                    type: 'seconds_pending',
                    options: [chosenCard, altCard]
                };
            }
        }
    }

    return chosenCard;
}

function makeAIChoice(player, gameState) {
    if (player.hand.length === 0) return null;

    if (gameState.isInteractiveTutorial && gameState.gameRound === 1) {
        const roundScript = window.INTERACTIVE_TUTORIAL_SCRIPT?.rounds?.[gameState.roundMarker];
        if (roundScript) {
            if (roundScript.forceSecondHandDouble && roundScript.forceSecondHandDouble.playerId === player.id) {
                const { keep, backup } = roundScript.forceSecondHandDouble;
                const keepIdx = player.hand.findIndex(c => c.value === keep);
                const backupIdx = player.hand.findIndex(c => c.value === backup);
                const COST = window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT || 3;
                if (keepIdx !== -1 && backupIdx !== -1 && player.mana >= COST) {
                    const keepCard = player.hand.splice(keepIdx, 1)[0];
                    const nextBackupIdx = player.hand.findIndex(c => c.value === backup);
                    const backupCard = player.hand.splice(nextBackupIdx, 1)[0];
                    player.mana -= COST;
                    player.specialAbilityUsed = true;
                    if (window.gameAudio) window.gameAudio.playAbility();
                    appLogger.log(`⧖【秒針】${player.name} (AI) 耗用 ${COST} MP，蓋放 2 張分鐘卡（翻牌後二選一）。`);
                    return { type: 'seconds_pending', options: [keepCard, backupCard] };
                }
            }
            const forcedVal = roundScript.aiBids?.[player.id];
            if (typeof forcedVal === 'number') {
                const idx = player.hand.findIndex(c => c.value === forcedVal);
                if (idx !== -1) {
                    return player.hand.splice(idx, 1)[0];
                }
            }
        }
    }

    // ✅ 3P 與純競標模式分流至純位置避險 AI 決策
    if (gameState.gameMode === '3P' || (typeof gameState.gameMode === 'string' && gameState.gameMode.startsWith('PURE'))) {
        return makeAIChoice3P(player, gameState);
    }
    const sortedHand = [...player.hand].sort((a, b) => a.value - b.value);
    const handSize = sortedHand.length;
    const drawnHours = gameState.currentDrawnHourCards || [];
    const myPos = player.currentClockPosition; 
    const hasPosition = myPos !== null;

    const isEasy = (window.GAME_CONFIG?.aiDifficulty === 'easy');
    let actionStrength = 3;
    let selectedIndex = 0;

    function pickIndex(rankA, rankB, isFromSmallest) {
        // 一般難度以行動強度調節策略指定方向的投入順位；簡單難度維持原有順位。
        // 低強度往中位數收斂但不跨入反方向半區。
        const rankShift = isEasy ? 0 : 3 - actionStrength;
        const adjustRank = (rank) => {
            if (rankShift > 0) {
                const cap = Math.min(handSize, Math.max(rank, Math.ceil(handSize / 2)));
                return Math.max(1, Math.min(cap, rank + rankShift));
            }
            return Math.max(1, Math.min(handSize, rank + rankShift));
        };
        const adjustedRankA = adjustRank(rankA);
        const adjustedRankB = adjustRank(rankB);
        const chosenRank = checkChance(0.5) ? adjustedRankA : adjustedRankB;
        if (isFromSmallest) {
            return Math.min(chosenRank - 1, handSize - 1);
        } else {
            return Math.max(handSize - chosenRank, 0);
        }
    } 

    if (isEasy) {
        // === 原始基礎行為 (簡單) ===
        if (player.type === '時魔') {
            if (!hasPosition && drawnHours.some(c => c.number > 6)) {
                if (handSize > 8) selectedIndex = pickIndex(3, 4, true);
                else if (handSize >= 5) selectedIndex = pickIndex(2, 3, true);
                else selectedIndex = pickIndex(1, 2, true);
            }
            else if (hasPosition && drawnHours.some(c => c.number > myPos)) {
                if (handSize > 8) selectedIndex = pickIndex(2, 3, true);
                else if (handSize >= 5) selectedIndex = pickIndex(1, 2, true);
                else selectedIndex = pickIndex(1, 1, true);
            }
            else if (hasPosition && drawnHours.length > 0 && drawnHours.every(c => c.number < myPos)) {
                if (handSize > 8) selectedIndex = pickIndex(2, 3, false);
                else if (handSize >= 5) selectedIndex = pickIndex(1, 2, false);
                else selectedIndex = pickIndex(1, 1, false);
            }
            else if (!hasPosition && drawnHours.length > 0 && drawnHours.every(c => c.number < 5)) {
                if (handSize > 8) selectedIndex = pickIndex(3, 4, false);
                else if (handSize >= 5) selectedIndex = pickIndex(2, 3, false);
                else selectedIndex = pickIndex(1, 2, false);
            }
            else {
                selectedIndex = Math.floor(handSize / 2);
            }
        } 
        else if (player.type === '時之惡') {
            const timeDemons = gameState.players.filter(p => p.type === '時魔' && !p.isEjected);
            const demonsNoPosCount = timeDemons.filter(p => p.currentClockPosition === null).length;
            const demonsLowPosCount = timeDemons.filter(p => p.currentClockPosition !== null && p.currentClockPosition < 4).length;
            
            const hasHourOver6 = drawnHours.some(c => c.number > 6);
            const allHoursUnder6 = drawnHours.length > 0 && drawnHours.every(c => c.number < 6);
            const allHoursOver8 = drawnHours.length > 0 && drawnHours.every(c => c.number > 8);

            if ( (demonsNoPosCount >= 2 && hasHourOver6) || (demonsLowPosCount >= 2) ) {
                if (handSize > 8) selectedIndex = pickIndex(3, 4, true);
                else if (handSize >= 5) selectedIndex = pickIndex(2, 3, true);
                else selectedIndex = pickIndex(1, 2, true);
            }
            else if (allHoursUnder6) {
                if (handSize > 8) selectedIndex = pickIndex(3, 4, false);
                else if (handSize >= 5) selectedIndex = pickIndex(2, 3, false);
                else selectedIndex = pickIndex(1, 2, false);
            }
            else if (allHoursOver8) {
                if (handSize > 8) selectedIndex = pickIndex(2, 3, true);
                else if (handSize >= 5) selectedIndex = pickIndex(1, 2, true);
                else selectedIndex = pickIndex(1, 1, true);
            }
            else {
                selectedIndex = handSize - 1; 
            }
        }
        else if (player.type === '受詛者') {
            const preciousCount = drawnHours.filter(c => c.isPrecious).length;
            if (preciousCount === 2) {
                if (handSize > 8) selectedIndex = pickIndex(2, 3, false); 
                else if (handSize >= 5) selectedIndex = pickIndex(1, 2, false); 
                else selectedIndex = pickIndex(1, 1, false); 
            }
            else if (preciousCount === 0) {
                if (handSize > 8) selectedIndex = pickIndex(3, 4, true); 
                else if (handSize >= 5) selectedIndex = pickIndex(2, 3, true); 
                else selectedIndex = pickIndex(1, 2, true); 
            }
            else {
                if (handSize > 8) selectedIndex = pickIndex(3, 4, false); 
                else if (handSize >= 5) selectedIndex = pickIndex(2, 3, false); 
                else selectedIndex = pickIndex(1, 2, false); 
            }
        }
        else {
            selectedIndex = handSize - 1; 
        }
    } else {
        // 一般難度：以共用處境及資源模型取得投入強度；失效時回退均衡值。
        const actionProfile = getAIActionStrength(player, gameState);
        actionStrength = actionProfile?.actionStrength ?? 3;

        // === 新改良演算法 (一般) ===
        // 手牌長線節奏控制輔助：前 4 回合若非關鍵救命或立即進化，保留最強殺手牌 (58-60)
        const round = gameState.roundMarker || 1;
        const isEarlyGame = (round <= 4 && handSize >= 5);

        const pickHighPaced = (rankA, rankB, urgent = false) => {
            const rawIdx = pickIndex(rankA, rankB, false);
            if (!urgent && isEarlyGame && rawIdx === handSize - 1) {
                // 節奏保留：將王牌留待中後期關鍵局
                return Math.max(0, handSize - 2);
            }
            return rawIdx;
        };

        if (player.type === '時魔') {
            const heldCards = player.hourCards || [];
            const heldPrecious = heldCards.filter(c => c.isPrecious).length;
            const hasPreciousOnBoard = drawnHours.some(c => c.isPrecious);

            // 1. 僅針對 4P／5P 尚未進化的幼體時魔評估進化候選，避免已進化時魔誤觸短路。
            let canEvolveNow = false;
            let canEvolveSafely = false;
            const canYoungDemonBlockPenalty =
                !gameState.abilityMarker &&
                typeof player.roleCard === 'string' && player.roleCard.includes('幼') &&
                !player.shieldUsed && (player.mana || 0) >= 3;
            if (
                isUnEvolvedTimeDemon(player, gameState) &&
                typeof checkEvolutionCondition === 'function' &&
                !checkEvolutionCondition({ hourCards: heldCards })?.met
            ) {
                const evolutionCards = drawnHours.filter(card =>
                    checkEvolutionCondition({ hourCards: [...heldCards, card] })?.met
                );
                canEvolveNow = evolutionCards.length > 0;
                canEvolveSafely = evolutionCards.some(card =>
                    canYoungDemonBlockPenalty ||
                    !getAIPenaltyTargets(gameState, { [player.id]: card.number }).some(p => p.id === player.id)
                );
            }

            // 2. 評估取得任何一張候選小時卡後，能否避開實際懲罰。
            const isDemonAtMax = getAIPenaltyTargets(gameState).some(p => p.id === player.id);
            const hasSafeHourCard = drawnHours.some(card =>
                canYoungDemonBlockPenalty ||
                !getAIPenaltyTargets(gameState, { [player.id]: card.number }).some(p => p.id === player.id)
            );
            const maxDrawnHour = drawnHours.length > 0 ? Math.max(...drawnHours.map(c => c.number)) : 6;

            if (canEvolveSafely) {
                // [安全進化]：有能完成進化且不會承受本回合懲罰的候選牌，優先爭取。
                selectedIndex = pickHighPaced(1, 2, true);
            }
            else if (isDemonAtMax && hasSafeHourCard) {
                // [生存優先]：目前是實際受罰對象，且至少有一張取得後安全的牌，先確保逃生。
                selectedIndex = pickHighPaced(1, 2, true);
            }
            else if (canEvolveNow) {
                // [進化優先]：沒有可用的安全逃生牌時，仍保留原有進化目標優先級。
                selectedIndex = pickHighPaced(1, 2, true);
            }
            else if (hasPreciousOnBoard && heldPrecious < 2) {
                // ⭐ 珍貴卡渴求：進化必備珍貴卡，高順位搶奪
                if (handSize > 8) selectedIndex = pickHighPaced(2, 3, false);
                else if (handSize >= 5) selectedIndex = pickHighPaced(1, 2, false);
                else selectedIndex = pickHighPaced(1, 2, true);
            }
            else if (hasPosition && myPos <= 4 && maxDrawnHour > 6) {
                // [守勢避險]：自身已在極安全位置 (<= 4)，場上小時卡數值偏高，故意出小/中牌避免被迫拿大數值
                if (handSize > 8) selectedIndex = pickIndex(3, 4, true);
                else if (handSize >= 5) selectedIndex = pickIndex(2, 3, true);
                else selectedIndex = pickIndex(1, 2, true);
            }
            else if (hasPosition && drawnHours.length > 0 && drawnHours.every(c => c.number < myPos)) {
                // 場上牌全部比自己目前位置好，搶先出牌以改善位置
                selectedIndex = pickHighPaced(2, 3, false);
            }
            else if (!hasPosition && drawnHours.length > 0 && drawnHours.every(c => c.number <= 5)) {
                // 首次落位且場上都是優質低數值，積極爭取優良落點
                selectedIndex = pickHighPaced(2, 3, false);
            }
            else {
                // 穩健過渡牌
                selectedIndex = Math.floor(handSize / 2);
            }
        }
        else if (player.type === '時之惡') {
            const timeDemons = gameState.players.filter(p => p.type === '時魔' && !p.isEjected);
            const demonsWithPos = timeDemons.filter(p => typeof p.currentClockPosition === 'number');
            const maxDemonPos = demonsWithPos.length > 0 ? Math.max(...demonsWithPos.map(d => d.currentClockPosition)) : null;
            const minDrawn = drawnHours.length > 0 ? Math.min(...drawnHours.map(c => c.number)) : 6;
            const maxDrawn = drawnHours.length > 0 ? Math.max(...drawnHours.map(c => c.number)) : 6;

            const isSinPenaltyMode = (gameState.sinTargetingMode === 'sin');

            if (isSinPenaltyMode) {
                // 惡之牽引模式：距離時之惡最近者受罰
                selectedIndex = pickHighPaced(2, 3, false);
            }
            else {
                // 預設模式：最大數值 (接近 12) 受罰
                const sinPos = player.currentClockPosition;
                const sinInDanger = (typeof sinPos === 'number' && (sinPos >= 10 || (maxDemonPos !== null && sinPos >= maxDemonPos)));

                if (sinInDanger && minDrawn < (sinPos ?? 12)) {
                    // 時之惡自身受罰危險，搶小牌避險
                    selectedIndex = pickHighPaced(1, 2, true);
                }
                else if (demonsWithPos.length > 0 && maxDrawn >= 8) {
                    // 場上有危險大牌，故意出小牌讓時魔被迫拿走大牌受罰
                    if (handSize > 8) selectedIndex = pickIndex(3, 4, true);
                    else if (handSize >= 5) selectedIndex = pickIndex(2, 3, true);
                    else selectedIndex = pickIndex(1, 2, true);
                }
                else if (minDrawn <= 4) {
                    // 場上有安全牌，時之惡嘗試掠奪，封死時魔逃生路徑
                    selectedIndex = pickHighPaced(2, 3, false);
                }
                else {
                    selectedIndex = pickHighPaced(2, 3, false);
                }
            }
        }
        else if (player.type === '受詛者') {
            const preciousCount = drawnHours.filter(c => c.isPrecious).length;
            if (preciousCount > 0) {
                // 受詛者接觸珍貴卡即鎖定，全力爭奪！
                selectedIndex = pickHighPaced(1, 2, true);
            } else {
                // 無珍貴卡時積蓄手牌資源
                if (handSize > 8) selectedIndex = pickIndex(3, 4, true);
                else if (handSize >= 5) selectedIndex = pickIndex(2, 3, true);
                else selectedIndex = pickIndex(1, 2, true);
            }
        }
        else if (player.type === '天使') {
            // 天使專用分鐘卡出牌：以「同格守護機會、珍貴回能缺口、最後位飛翔佈局、保留高牌」為核心效用
            const allies = (gameState.players || []).filter(
                p => p && !p.isEjected && (p.type === '時魔' || p.type === '受詛者') && typeof p.currentClockPosition === 'number'
            );
            const allyPositions = new Set(allies.map(a => a.currentClockPosition));
            const highRiskAllyPositions = new Set(
                allies
                    .filter(a => (a.gearCards || 0) <= 1 || a.currentClockPosition >= 9)
                    .map(a => a.currentClockPosition)
            );
            const hasHighRiskAllyOnBoard = drawnHours.some(c => highRiskAllyPositions.has(c.number));
            const hasAllyMatchOnBoard = drawnHours.some(c => allyPositions.has(c.number));

            const mpCap = (typeof window !== 'undefined' && window.ReviewStats && typeof window.ReviewStats.getMpCap === 'function')
                ? window.ReviewStats.getMpCap(player)
                : Math.max(0, Math.floor(((typeof player.roundStartGearCards === 'number' ? player.roundStartGearCards : player.gearCards) || 0) * 2));
            const mpGap = Math.max(0, mpCap - (player.mana || 0));
            const hasPreciousOnBoard = drawnHours.some(c => c.isPrecious);

            // 評估若本回合故意拿最後一名，飛翔是否能直接落到隊友格（同時保留至少 1 MP 給下回合守護）
            let canFlightToAlly = false;
            if (!gameState.abilityMarker && typeof player.currentClockPosition === 'number' && (player.mana || 0) >= 2) {
                const pos = player.currentClockPosition;
                const deltas = player.angelAwakening === '分針'
                    ? [{ d: 1, cost: 1 }, { d: -1, cost: 1 }, { d: 2, cost: 2 }, { d: -2, cost: 2 }]
                    : [{ d: 1, cost: 1 }];
                canFlightToAlly = deltas.some(({ d, cost }) => {
                    if ((player.mana || 0) < cost + 1) return false; // 飛完須至少留 1 MP 守護
                    const targetPos = ((pos - 1 + d + 12) % 12) + 1;
                    if (!allyPositions.has(targetPos)) return false;
                    const spot = (gameState.clockFace || []).find(s => s.position === targetPos);
                    return Boolean(spot && Array.isArray(spot.cards) && spot.cards.length > 0);
                });
            }

            if (hasHighRiskAllyOnBoard) {
                // 場上有高危隊友同格落點：積極搶進同格創造守護機會
                selectedIndex = pickHighPaced(1, 2, true);
            } else if (hasAllyMatchOnBoard || (hasPreciousOnBoard && mpGap >= 2)) {
                // 有隊友落點或 MP 缺口明顯且有珍貴卡回能
                selectedIndex = pickHighPaced(1, 2, false);
            } else if (canFlightToAlly) {
                // 場上無理想落點，主動打最小牌爭取最後一名觸發飛翔貼近隊友
                selectedIndex = 0;
            } else if (hasPreciousOnBoard && mpGap === 1) {
                selectedIndex = pickHighPaced(2, 3, false);
            } else {
                // 保留高牌，避免無謂消耗王牌
                selectedIndex = Math.min(handSize - 1, Math.floor(handSize / 3));
            }
        }
        else {
            selectedIndex = pickHighPaced(1, 2, false);
        }

        // 其他角色 AI 讀取天使公開明牌（僅在 angelRevealedBid 非 null 時生效；暗標時為 null 絕不洩漏）
        if (player.type !== '天使' && gameState.angelRevealedBid && typeof gameState.angelRevealedBid.value === 'number') {
            const angelVal = gameState.angelRevealedBid.value;
            const justBeatIdx = sortedHand.findIndex(c => c && c.value > angelVal);
            const hasPreciousDrawn = drawnHours.some(c => c && c.isPrecious);
            const minDrawnNum = drawnHours.length > 0 ? Math.min(...drawnHours.map(c => c.number)) : 12;

            if (player.type === '受詛者' && hasPreciousDrawn) {
                if (justBeatIdx !== -1 && sortedHand[selectedIndex].value > sortedHand[justBeatIdx].value) {
                    // 精準壓過天使明牌，省下多餘王牌
                    selectedIndex = justBeatIdx;
                } else if (justBeatIdx === -1) {
                    // 無法壓過天使超高明牌，改出中牌保留手牌
                    selectedIndex = Math.min(selectedIndex, Math.floor(handSize / 2));
                }
            } else if (player.type === '時之惡') {
                if (angelVal >= 45 && justBeatIdx !== -1 && (hasPreciousDrawn || minDrawnNum <= 4)) {
                    // 天使亮大牌搶珍貴卡／低刻度：時之惡以最小代價壓牌反制
                    selectedIndex = justBeatIdx;
                } else if (angelVal <= 12) {
                    // 天使亮極小牌意圖拿最後一名觸發飛翔：若時之惡不急需搶牌，嘗試出更小牌截斷最後位
                    const undercutIdx = sortedHand.findIndex(c => c && c.value < angelVal);
                    if (undercutIdx !== -1 && selectedIndex <= Math.floor(handSize / 2)) {
                        selectedIndex = undercutIdx;
                    }
                }
            } else if (player.type === '時魔') {
                // 時魔欲搶牌時，若天使已公開明牌且有更省牌的壓過選項，避免浪費頂級王牌
                if (justBeatIdx !== -1 && selectedIndex >= handSize - 2 && sortedHand[selectedIndex].value > sortedHand[justBeatIdx].value + 8) {
                    selectedIndex = justBeatIdx;
                }
            }
        }
    }

    const targetCardValue = sortedHand[selectedIndex].value;
    const originalIndex = player.hand.findIndex(c => c.value === targetCardValue);
    const chosenCard = player.hand.splice(originalIndex, 1)[0];

    // 先判斷 1/60 互換；若已互換，立即回傳該牌，確保本回合必定打出互換牌，
    // 並且不再考慮「蓋放兩張、翻牌後二選一」能力。
    const swappedChoice = tryApplySecondHandSwapAI(player, gameState, chosenCard);
    if (swappedChoice !== chosenCard) return swappedChoice;
    
	// ✅ 秒針能力：消耗 3 MP 蓋放 2 張，翻牌後二選一（AI 也可用）
	const COST = window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT || 3;	
	if (
		GAME_CONFIG.enableAbilities &&
		player.roleCard === '秒針' &&
		!gameState.abilityMarker &&
		!player.specialAbilityUsed &&
		player.mana >= COST &&
		player.hand.length >= 1 // chosenCard 已拿走後，還要至少 1 張當第二張
	) {
		const useChance = isEasy ? 0.7 : 0.8;
		const usinbility = checkChance(useChance);

		if (usinbility) {
			const remainingSorted = [...player.hand].sort((a, b) => a.value - b.value);
			const altLow = remainingSorted[0];
			const altHigh = remainingSorted[remainingSorted.length - 1];

			// 選跟 chosenCard 差距較大的那張，讓 AI 有彈性
			const altCard =
				(Math.abs((altHigh?.value ?? 0) - chosenCard.value) >= Math.abs(chosenCard.value - (altLow?.value ?? 0)))
					? altHigh
					: altLow;

			const altIdx = player.hand.indexOf(altCard);
			if (altIdx !== -1) {
				player.hand.splice(altIdx, 1);
				player.mana -= COST;
				player.specialAbilityUsed = true;
				if (window.gameAudio) window.gameAudio.playAbility();
				appLogger.log(`⧖【秒針】${player.name} (AI) 耗用 ${COST} MP，蓋放 2 張分鐘卡（翻牌後二選一）。`);
				return {
					type: 'seconds_pending',
					options: [chosenCard, altCard]
				};
			} else {
				appLogger.log("AI 秒針能力發動失敗：找不到第二張牌");
			}
		}
	}
    return chosenCard;
}

// =========================================================
// ⏱️ 3P 模式專屬小時卡挑選演算法 (3P Hour Card Selection)
// =========================================================
function chooseHourCardForAI3P(gameState, player, drawnCards) {
    if (!drawnCards || drawnCards.length === 0) return null;

    const isEasy = (window.GAME_CONFIG?.aiDifficulty === 'easy');
    const otherAlive = (gameState?.players || []).filter(p => p.id !== player.id && !p.isEjected);
    const otherPositions = otherAlive
        .map(p => p.currentClockPosition)
        .filter(pos => typeof pos === 'number');

    if (isEasy || otherPositions.length === 0) {
        // 簡單模式或對手尚未落位：純粹挑選數值最小的小時卡 (離 12 越遠越好)
        const sorted = drawnCards.slice().sort((a, b) => a.number - b.number);
        const target = sorted[0];
        const idx = drawnCards.findIndex(c => c === target);
        if (idx !== -1) return drawnCards.splice(idx, 1)[0];
        return null;
    }

    // === 3P 一般模式：精準避罰與位置控制演算法 ===
    const otherMax = Math.max(...otherPositions);

    // 評估每張候選牌的受罰風險：
    // 若 card.number < otherMax -> 風險 0 (其他對手比我高，本回合絕對安全)
    // 若 card.number === otherMax -> 風險 1 (並列最高，會受罰)
    // 若 card.number > otherMax -> 風險 2 (全場最高，必受罰)
    const scoredCards = drawnCards.slice().map(c => {
        let risk = 0;
        if (c.number > otherMax) risk = 2;
        else if (c.number === otherMax) risk = 1;
        else risk = 0;

        // 分針專屬加權：若身為分針且 MP 與鐘面小時卡張數達門檻，評估相鄰換格逃生彈性
        const minuteCost = window.GAME_DATA?.ABILITY_COSTS?.MINUTE_HAND_MOVE || 2;
        const clockCardsAfterPlace = (typeof countHourCardsOnClockFace === 'function')
            ? countHourCardsOnClockFace(gameState) + 1
            : 0;
        const requiredClockCards = Array.isArray(gameState.players) ? gameState.players.length : 0;
        if (player.roleCard === '分針' && player.mana >= minuteCost && clockCardsAfterPlace >= requiredClockCards && risk > 0) {
            risk = 0.5; // 分針可透過技能跳走，風險折半
        }

        return { card: c, risk, number: c.number };
    });

    // 排序優先序：風險低者優先；同風險時數值小者優先 (離 12 越遠越好)
    scoredCards.sort((a, b) => {
        if (a.risk !== b.risk) return a.risk - b.risk;
        return a.number - b.number;
    });

    // 行動強度只調節同一最低風險層級內的軟性選擇，不可跨越風險層級。
    // 強度 3–5 沿用最小數值首選；強度 1–2 才有機會改選同風險的次佳牌。
    const actionProfile = getAIActionStrength(player, gameState, { candidateHourCards: drawnCards });
    const actionStrength = actionProfile?.actionStrength ?? 3;
    const lowestRisk = scoredCards[0].risk;
    const safestCandidates = scoredCards.filter(entry => entry.risk === lowestRisk);
    let chosen = safestCandidates[0].card;

    if (actionStrength < 3 && safestCandidates.length > 1) {
        const alternative = safestCandidates[1].card;
        const preferredChance = actionStrength === 1 ? 0.55 : 0.7;
        if (!checkChance(preferredChance)) chosen = alternative;
    }

    const idx = drawnCards.findIndex(c => c === chosen);
    if (idx !== -1) {
        return drawnCards.splice(idx, 1)[0];
    }
    return null;
}

function chooseHourCardForAI(gameState, player, drawnCards) {
    if (!drawnCards || drawnCards.length === 0) return null;

    if (gameState.isInteractiveTutorial && gameState.gameRound === 1) {
        const roundScript = window.INTERACTIVE_TUTORIAL_SCRIPT?.rounds?.[gameState.roundMarker];
        const forcedHourNum = roundScript?.aiHourPicks?.[player.id];
        if (typeof forcedHourNum === 'number') {
            const found = drawnCards.find(c => c && c.number === forcedHourNum);
            if (found) return found;
        }
    }

    // ✅ 3P 與純競標模式分流至專屬挑牌演算法
    if (gameState.gameMode === '3P' || (typeof gameState.gameMode === 'string' && gameState.gameMode.startsWith('PURE'))) {
        return chooseHourCardForAI3P(gameState, player, drawnCards);
    }

    // ✅ 天使專屬小時卡挑選：同格守護價值優先於時代／不重複數字，珍貴卡依 MP 缺口評估
    if (player && player.type === '天使') {
        return chooseHourCardForAngelAI(gameState, player, drawnCards);
    }

    const isEasy = (window.GAME_CONFIG?.aiDifficulty === 'easy');
    if (isEasy) {
        // === 原始基礎行為 (簡單) ===
        const isAtMaxHourValue = getAIPenaltyTargets(gameState).some(p => p.id === player?.id);

        const heldCards = (player && Array.isArray(player.hourCards)) ? player.hourCards : [];
        const heldNumbers = new Set(heldCards.map(c => c.number));
        const heldPreciousCount = heldCards.filter(c => c.isPrecious).length;

        if (isAtMaxHourValue) {
            const sorted = drawnCards.slice().sort((a, b) => {
                if (a.number !== b.number) return a.number - b.number;
                if (heldPreciousCount < 2) {
                    return (b.isPrecious === true) - (a.isPrecious === true);
                }
                return 0;
            });
            const target = sorted[0];
            const idx = drawnCards.findIndex(c => c === target);
            if (idx === -1) return null;
            return drawnCards.splice(idx, 1)[0];
        }

        let candidate = drawnCards.slice();
        const nonDuplicate = candidate.filter(c => !heldNumbers.has(c.number));
        if (nonDuplicate.length > 0) {
            candidate = nonDuplicate;
        }

        let pool = candidate;
        if (heldPreciousCount < 2) {
            const precious = candidate.filter(c => c.isPrecious);
            if (precious.length > 0) {
                pool = precious;
            }
        }

        const targetCard = pool.slice().sort((a, b) => a.number - b.number)[0];
        const idx = drawnCards.findIndex(c => c === targetCard);
        if (idx === -1) return null;
        return drawnCards.splice(idx, 1)[0];
    }

    // === 新改良演算法 (一般) ===
    const actionProfile = getAIActionStrength(player, gameState, { candidateHourCards: drawnCards });
    const actionStrength = actionProfile?.actionStrength ?? 3;
    const heldCards = (player && Array.isArray(player.hourCards)) ? player.hourCards : [];
    const canYoungDemonBlockPenalty =
        player?.type === '時魔' && !gameState.abilityMarker &&
        typeof player.roleCard === 'string' && player.roleCard.includes('幼') &&
        !player.shieldUsed && (player.mana || 0) >= 3;
    const safeDrawnCards = player?.type === '時魔'
        ? drawnCards.filter(card =>
            canYoungDemonBlockPenalty ||
            !getAIPenaltyTargets(gameState, { [player.id]: card.number }).some(p => p.id === player.id)
        )
        : drawnCards;
    // 有安全選項時先排除會令自己成為受罰對象的牌；只有全部選項都危險時才回到完整候選集。
    const strategicDrawnCards = safeDrawnCards.length > 0 ? safeDrawnCards : drawnCards;
    const heldNumbers = new Set(heldCards.map(c => c.number));
    const heldPreciousCount = heldCards.filter(c => c.isPrecious).length;

    // 1. 進化條件立即達成檢查：僅限 4P／5P 尚未進化的幼體時魔，避免已進化時魔或非時魔誤觸短路。
    if (
        isUnEvolvedTimeDemon(player, gameState) &&
        typeof checkEvolutionCondition === 'function' &&
        !checkEvolutionCondition({ hourCards: heldCards })?.met
    ) {
        const evoCandidate = strategicDrawnCards.find(card => {
            return checkEvolutionCondition({ hourCards: [...heldCards, card] })?.met;
        });
        if (evoCandidate) {
            const idx = drawnCards.findIndex(c => c === evoCandidate);
            if (idx !== -1) return drawnCards.splice(idx, 1)[0];
        }
    }

    // 2. 鐘面受罰危險判定
    const targetingMode = gameState.sinTargetingMode || 'default';
    const sinPlayer = gameState.players.find(p => p.type === '時之惡' && !p.isEjected);
    const sinPos = sinPlayer?.currentClockPosition ?? null;

    const clockDist = (a, b) => {
        if (typeof a !== 'number' || typeof b !== 'number') return 999;
        const diff = Math.abs(a - b);
        return Math.min(diff, 12 - diff);
    };

    const isAtMaxHourValue = getAIPenaltyTargets(gameState).some(p => p.id === player?.id);

    if (targetingMode === 'sin' && sinPos !== null) {
        if (player?.type === '時之惡') {
            // 惡之牽引模式下的時之惡：優先挑選落位後能命中時魔（其次受詛者）的獵殺位置
            const sorted = strategicDrawnCards.slice().sort((a, b) => {
                const targetsA = getAIPenaltyTargets(gameState, { [player.id]: a.number });
                const targetsB = getAIPenaltyTargets(gameState, { [player.id]: b.number });
                const hitsDemonA = targetsA.some(t => t.type === '時魔') ? 1 : 0;
                const hitsDemonB = targetsB.some(t => t.type === '時魔') ? 1 : 0;
                if (hitsDemonA !== hitsDemonB) return hitsDemonB - hitsDemonA;
                const hitsAnyA = targetsA.some(t => t.id !== player.id) ? 1 : 0;
                const hitsAnyB = targetsB.some(t => t.id !== player.id) ? 1 : 0;
                if (hitsAnyA !== hitsAnyB) return hitsAnyB - hitsAnyA;
                return a.number - b.number;
            });
            const target = sorted[0];
            const idx = drawnCards.findIndex(c => c === target);
            if (idx !== -1) return drawnCards.splice(idx, 1)[0];
        } else {
            // 惡之牽引模式下的時魔／受詛者：避開離時之惡最近的位置，挑選離時之惡最遠的卡牌
            const sorted = strategicDrawnCards.slice().sort((a, b) => {
                const distA = clockDist(a.number, sinPos);
                const distB = clockDist(b.number, sinPos);
                if (distA !== distB) return distB - distA; // 距離遠者優先
                if (heldPreciousCount < 2) return (b.isPrecious === true) - (a.isPrecious === true);
                return a.number - b.number;
            });
            const target = sorted[0];
            const idx = drawnCards.findIndex(c => c === target);
            if (idx !== -1) return drawnCards.splice(idx, 1)[0];
        }
    } else if (isAtMaxHourValue) {
        // 預設模式且自身在最高位：優先挑選數值最小的卡牌避險
        const sorted = strategicDrawnCards.slice().sort((a, b) => {
            if (a.number !== b.number) return a.number - b.number;
            if (heldPreciousCount < 2) return (b.isPrecious === true) - (a.isPrecious === true);
            return 0;
        });
        const target = sorted[0];
        const idx = drawnCards.findIndex(c => c === target);
        if (idx !== -1) return drawnCards.splice(idx, 1)[0];
    }

    // 3. 常規挑選：珍貴卡優先 (未滿 2 張時)，並儘量挑選不重複數字與補齊時代
    let candidate = strategicDrawnCards.slice();
    const nonDuplicate = candidate.filter(c => !heldNumbers.has(c.number));
    if (nonDuplicate.length > 0) {
        candidate = nonDuplicate;
    }

    if (heldPreciousCount < 2) {
        const precious = candidate.filter(c => c.isPrecious);
        if (precious.length > 0) {
            candidate = precious;
        }
    }

    // 時代補齊加權（進化條件 1：3 種不同時代）
    const heldAges = new Set(heldCards.map(c => c.ageGroup).filter(Boolean));
    const sortedByAgeNeed = candidate.slice().sort((a, b) => {
        const aNewAge = !heldAges.has(a.ageGroup) ? 1 : 0;
        const bNewAge = !heldAges.has(b.ageGroup) ? 1 : 0;
        if (aNewAge !== bNewAge) return bNewAge - aNewAge;
        return a.number - b.number;
    });

    const finalTarget = sortedByAgeNeed[0];

    // 行動強度只調節非硬性目標的投入程度：
    // 均衡或更高沿用原本首選；低強度時，才有機會改選次佳候選以保留策略彈性。
    let committedTarget = finalTarget;
    if (actionStrength < 3 && sortedByAgeNeed.length > 1) {
        const alternativeTarget = sortedByAgeNeed[1];
        const preferredChance = actionStrength === 1 ? 0.55 : 0.7;
        if (!checkChance(preferredChance)) committedTarget = alternativeTarget;
    }

    const finalIdx = drawnCards.findIndex(c => c === committedTarget);
    if (finalIdx === -1) return null;
    return drawnCards.splice(finalIdx, 1)[0];
}

// ✅ AI 分針移動能力判定函式
function minuteHandPostHourAI(gameState) {
    if (typeof gameState?.gameMode === 'string' && gameState.gameMode.startsWith('PURE')) return;
    if (!GAME_CONFIG.enableAbilities || gameState.abilityMarker) return;
    if (typeof hasEnoughClockCardsForMinuteHand === 'function' && !hasEnoughClockCardsForMinuteHand(gameState)) return;
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    const COST = window.GAME_DATA?.ABILITY_COSTS?.MINUTE_HAND_MOVE || 2;

    const minuteHandAIs = gameState.players.filter(p =>
        p.id !== humanId &&
        !p.isEjected &&
        p.roleCard === '分針' &&
        p.mana >= COST &&
        !p.specialAbilityUsed &&
        p.pickedHourThisTurn === true &&
        typeof p.currentClockPosition === 'number'
    );

    minuteHandAIs.forEach(aiPlayer => {
        if (gameState.isInteractiveTutorial && gameState.gameRound === 1) {
            const roundScript = window.INTERACTIVE_TUTORIAL_SCRIPT?.rounds?.[gameState.roundMarker];
            const jumpSpec = roundScript?.forceMinuteHandJump;
            if (jumpSpec && jumpSpec.playerId === aiPlayer.id) {
                activateMinuteHandAbility(gameState, aiPlayer.id, jumpSpec.direction || 'ccw');
            }
            return;
        }
        const oldPos = aiPlayer.currentClockPosition;

        // 搜尋指定方向緊鄰相連且已有小時卡的格子（不可跨空格）
        const findAdjacentPos = (dir) => {
            if (typeof findMinuteHandTargetPosition === 'function') {
                return findMinuteHandTargetPosition(gameState, oldPos, dir);
            }
            const adj = (dir === 'ccw')
                ? (oldPos <= 1 ? 12 : oldPos - 1)
                : (oldPos >= 12 ? 1 : oldPos + 1);
            const spot = gameState.clockFace.find(s => s.position === adj);
            return (spot && spot.cards && spot.cards.length > 0) ? adj : null;
        };

        const posCW = findAdjacentPos('cw');
        const posCCW = findAdjacentPos('ccw');

        const costCW = (posCW !== null && typeof getMinuteHandJumpCost === 'function')
            ? getMinuteHandJumpCost(gameState, aiPlayer, posCW).totalCost
            : COST;
        const costCCW = (posCCW !== null && typeof getMinuteHandJumpCost === 'function')
            ? getMinuteHandJumpCost(gameState, aiPlayer, posCCW).totalCost
            : COST;

        const canCW = posCW !== null && aiPlayer.mana >= costCW;
        const canCCW = posCCW !== null && aiPlayer.mana >= costCCW;

        if (!canCW && !canCCW) return;

        // 評估移動後是否會成為實際懲罰對象，包含並列受罰情況。
        const evaluatePenaltyRisk = testPos =>
            getAIPenaltyTargets(gameState, { [aiPlayer.id]: testPos })
                .some(p => p.id === aiPlayer.id) ? 2 : 0;

        const currentRisk = evaluatePenaltyRisk(oldPos);
        const riskCW = canCW ? evaluatePenaltyRisk(posCW) : 999;
        const riskCCW = canCCW ? evaluatePenaltyRisk(posCCW) : 999;

        let bestChoice = null;

        if (currentRisk > 0) {
            // 緊急逃生：不要求保留 4 MP，也不受行動強度或機率限制；只需支付 2 MP。
            if (riskCCW === 0 && riskCW === 0) {
                bestChoice = (posCCW < posCW) ? 'ccw' : 'cw';
            } else if (riskCCW < currentRisk) {
                bestChoice = 'ccw';
            } else if (riskCW < currentRisk) {
                bestChoice = 'cw';
            }
        } else if (aiPlayer.mana >= 4) {
            // 安全位置：至少持有 4 MP 才考慮主動改善至較小數字的相鄰安全格。
            const safeImprovementOptions = [];
            if (canCW && costCW === COST && posCW < oldPos && riskCW === 0) {
                safeImprovementOptions.push({ direction: 'cw', position: posCW });
            }
            if (canCCW && costCCW === COST && posCCW < oldPos && riskCCW === 0) {
                safeImprovementOptions.push({ direction: 'ccw', position: posCCW });
            }

            if (safeImprovementOptions.length > 0) {
                // 行動強度只調節主動改善意願，不改變安全條件或移動方向的合法性。
                const actionProfile = typeof getAIActionStrength === 'function'
                    ? getAIActionStrength(aiPlayer, gameState)
                    : null;
                const actionStrength = Number.isInteger(actionProfile?.actionStrength)
                    ? Math.max(1, Math.min(5, actionProfile.actionStrength))
                    : 3;
                const improvementChanceByStrength = {
                    1: 0.1,
                    2: 0.25,
                    3: 0.4,
                    4: 0.6,
                    5: 0.8
                };
                const improvementChance = improvementChanceByStrength[actionStrength];

                // 若兩個方向都能安全改善，選擇數值較小的位置；強度只決定是否投入能力。
                safeImprovementOptions.sort((a, b) => a.position - b.position);
                if (checkChance(improvementChance)) {
                    bestChoice = safeImprovementOptions[0].direction;
                }
            }
        }

        if (bestChoice && typeof activateMinuteHandAbility === 'function') {
            activateMinuteHandAbility(gameState, aiPlayer.id, bestChoice);
        }
    });
}

if (typeof window !== 'undefined') {
    window.minuteHandPostHourAI = minuteHandPostHourAI;
}

// ✅ AI 受詛者出牌前補盾判定（消耗 3 MP 讓護盾 +1）
function cursedPreMinuteAI(gameState) {
    if (!gameState || !GAME_CONFIG.enableAbilities || gameState.abilityMarker) return;
    if (gameState.isInteractiveTutorial && gameState.gameRound === 1) return;
    const mode = gameState.gameMode || '';
    if (mode === '3P' || (typeof mode === 'string' && mode.startsWith('PURE'))) return;

    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    const serverHumanIds = Array.isArray(gameState.__serverHumanSeatIds) ? gameState.__serverHumanSeatIds : null;
    const cost = window.GAME_DATA?.ABILITY_COSTS?.CURSED_SHIELD_UP || 3;

    const sczAI = gameState.players.find(p =>
        p &&
        p.type === '受詛者' &&
        !p.isEjected &&
        !p.isHuman &&
        !(serverHumanIds ? serverHumanIds.includes(p.id) : p.id === humanId) &&
        !p.specialAbilityUsed &&
        (p.mana || 0) >= cost
    );
    if (!sczAI) return;

    const currentShield = typeof sczAI.d6Die === 'number' ? sczAI.d6Die : 0;
    const hasHighPrecious = Array.isArray(gameState.currentDrawnHourCards) &&
        gameState.currentDrawnHourCards.some(c => c && c.isPrecious && c.number >= 7);

    // 護盾 <= 2（將被一擊破盾）或場上有高危珍貴卡且護盾 <= 4 時發動補盾 (+2)
    if (currentShield <= 2 || (hasHighPrecious && currentShield <= 4)) {
        if (typeof activateCursedShieldAbility === 'function') {
            activateCursedShieldAbility(gameState, sczAI.id);
        }
    }
}

// === 天使 AI 決策：秒針覺醒是否花 1 MP 選擇暗標 ===
function chooseAngelSecretBidAI(gameState, angelPlayer, angelCard) {
    if (!gameState || !angelPlayer || !angelCard) return false;
    if (angelPlayer.angelAwakening !== '秒針' || gameState.abilityMarker) return false;
    const cost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.ANGEL_SECRET_BID) || 1;
    if ((angelPlayer.mana || 0) < cost + 2) return false; // 保留至少 2 MP 給守護與飛翔
    // 準備出極大牌搶珍貴卡，或極小牌爭取最後位飛翔時，選擇暗標避免被針對
    return angelCard.value >= 48 || angelCard.value <= 8;
}

// === 天使 AI 決策：專屬小時卡挑選（同格守護價值 > 珍貴卡 MP 缺口回能 > 節省 MP 站位；不看時代補齊）===
function chooseHourCardForAngelAI(gameState, player, drawnCards) {
    if (!Array.isArray(drawnCards) || drawnCards.length === 0) return null;

    const allies = (gameState.players || []).filter(
        p => p && !p.isEjected && (p.type === '時魔' || p.type === '受詛者') && typeof p.currentClockPosition === 'number'
    );
    const mpCap = (typeof window !== 'undefined' && window.ReviewStats && typeof window.ReviewStats.getMpCap === 'function')
        ? window.ReviewStats.getMpCap(player)
        : Math.max(0, Math.floor(((typeof player.roundStartGearCards === 'number' ? player.roundStartGearCards : player.gearCards) || 0) * 2));
    const mpGap = Math.max(0, mpCap - (player.mana || 0));

    let bestCard = drawnCards[0];
    let bestScore = -Infinity;

    drawnCards.forEach(card => {
        if (!card) return;
        let score = 0;

        // 1. 同格守護價值（最高權重）
        const alliesOnPos = allies.filter(a => a.currentClockPosition === card.number);
        if (alliesOnPos.length > 0) {
            const hasZeroDemon = alliesOnPos.some(a => a.type === '時魔' && a.gearCards === 0);
            const hasLowDemon = alliesOnPos.some(a => a.type === '時魔' && (a.gearCards || 0) <= 1);
            const hasAnyDemon = alliesOnPos.some(a => a.type === '時魔');
            const hasCursed = alliesOnPos.some(a => a.type === '受詛者');

            if (hasZeroDemon) score += 110;
            else if (hasLowDemon) score += 85;
            else if (hasAnyDemon) score += 65;
            else if (hasCursed) score += 50;

            // 隊友站在較高刻度時受罰機率較高，同格守護更容易觸發
            if (card.number >= 8) score += 12;
        }

        // 2. 珍貴小時卡回能價值（依 MP 缺口評估；MP 已滿時不為回能犧牲守護站位）
        if (card.isPrecious) {
            if (mpGap >= 2) score += 45;
            else if (mpGap === 1) score += 25;
            else score += 5;
        }

        // 3. 一般受罰只扣 MP 不得分：MP 偏低時微幅偏好較低刻度以減少 MP 消耗
        const mpLowFactor = (player.mana || 0) <= 2 ? 2.0 : 0.6;
        score -= card.number * mpLowFactor;

        if (score > bestScore) {
            bestScore = score;
            bestCard = card;
        }
    });

    const idx = drawnCards.findIndex(c => c === bestCard);
    if (idx !== -1) {
        return drawnCards.splice(idx, 1)[0];
    }
    return drawnCards.splice(0, 1)[0];
}

// === 天使 AI 決策：階段 5 同格守護目標選擇（守護是天使唯一得分途徑，兼顧邊際價值與受詛者接手）===
function chooseAngelProtectTargetAI(gameState, angelPlayer, targets) {
    if (!gameState || !angelPlayer || !Array.isArray(targets) || targets.length === 0) return null;

    const aliveDemons = (gameState.players || []).filter(p => p && p.type === '時魔' && !p.isEjected);
    const sczPlayer = (gameState.players || []).find(p => p && p.type === '受詛者' && !p.isEjected);

    // 檢查受詛者是否可在不破盾 (d6Die >= 3) 的前提下，透過「已鎖定珍貴回憶格」接手遠距守護該 0 GP 時魔
    const canCursedTakeOver = (t) => {
        if (!sczPlayer || typeof sczPlayer.d6Die !== 'number' || sczPlayer.d6Die < 3) return false;
        if (!t || t.type !== '時魔' || t.gearCards !== 0 || typeof t.currentClockPosition !== 'number') return false;
        const spot = (gameState.clockFace || []).find(s => s.position === t.currentClockPosition);
        return Boolean(spot && Array.isArray(spot.cards) && spot.cards.some(c => c && c.isPrecious && c.isLocked));
    };

    // 1. 天使自身 GP >= 1（安全守護不殉道）：積極守護換分，優先救「受詛者無法接手」與 0 GP 時魔
    if ((angelPlayer.gearCards || 0) >= 1) {
        const sorted = targets.slice().sort((a, b) => {
            const aTakenOver = canCursedTakeOver(a) ? 1 : 0;
            const bTakenOver = canCursedTakeOver(b) ? 1 : 0;
            if (aTakenOver !== bTakenOver) return aTakenOver - bTakenOver;

            const aZeroDemon = (a.type === '時魔' && a.gearCards === 0) ? 0 : 1;
            const bZeroDemon = (b.type === '時魔' && b.gearCards === 0) ? 0 : 1;
            if (aZeroDemon !== bZeroDemon) return aZeroDemon - bZeroDemon;

            const typeScoreA = a.type === '時魔' ? 0 : 1;
            const typeScoreB = b.type === '時魔' ? 0 : 1;
            if (typeScoreA !== typeScoreB) return typeScoreA - typeScoreB;
            return (a.gearCards || 0) - (b.gearCards || 0);
        });
        // 若唯一目標是受詛者可免費接手遠距守護的 0 GP 時魔，且天使僅剩 1 GP 仍在局初 (roundMarker <= 4)，可禮讓給受詛者
        if (sorted.length === 1 && canCursedTakeOver(sorted[0]) && (angelPlayer.gearCards || 0) <= 1 && (gameState.roundMarker || 1) <= 4) {
            return null;
        }
        return sorted[0];
    }

    // 2. 天使自身 0 GP（發動即扣至 -1 殉道離局）：僅在防時魔全滅或局末鎖定最後 1 分時主動殉道
    const criticalLastDemon = targets.find(
        t => t && t.type === '時魔' && t.gearCards === 0 && aliveDemons.length <= 1 && !canCursedTakeOver(t)
    );
    if (criticalLastDemon) return criticalLastDemon;

    // 局末（第 10 回合以後）：主動殉道守護換取當局最後 1 分
    if ((gameState.roundMarker || 1) >= 10) {
        const nonRedundant = targets.find(t => !canCursedTakeOver(t));
        return nonRedundant || targets[0];
    }

    return null;
}

// === 天使 AI 決策：階段 5.5 最後位「飛翔」目標選擇（以守護佈局為主、嚴格保留守護 MP 預算）===
function chooseAngelFlightTargetAI(gameState, angelPlayer, targets) {
    if (!gameState || !angelPlayer || !Array.isArray(targets) || targets.length === 0) return null;

    const allies = (gameState.players || []).filter(
        p => p && !p.isEjected && (p.type === '時魔' || p.type === '受詛者') && typeof p.currentClockPosition === 'number'
    );
    const allyPosMap = new Map();
    allies.forEach(a => {
        const cur = allyPosMap.get(a.currentClockPosition) || [];
        cur.push(a);
        allyPosMap.set(a.currentClockPosition, cur);
    });

    // 1. 優先飛到「有隊友站立」的格子，為下回合創造同格守護換分機會（優先 0 GP 時魔所在格，其次低消耗 1 MP）
    const allyTargets = targets.filter(t => allyPosMap.has(t.position));
    if (allyTargets.length > 0) {
        allyTargets.sort((a, b) => {
            const aHasZeroDemon = (allyPosMap.get(a.position) || []).some(p => p.type === '時魔' && p.gearCards === 0) ? 0 : 1;
            const bHasZeroDemon = (allyPosMap.get(b.position) || []).some(p => p.type === '時魔' && p.gearCards === 0) ? 0 : 1;
            if (aHasZeroDemon !== bHasZeroDemon) return aHasZeroDemon - bHasZeroDemon;
            if (a.cost !== b.cost) return a.cost - b.cost;
            return b.position - a.position;
        });
        return allyTargets[0].position;
    }

    // 2. 無隊友格時：絕不為了單純降低刻度而耗掉守護 MP；僅在飛翔後仍保留 >= 2 MP 時才考慮調整站位
    const safeBudgetTargets = targets.filter(t => ((angelPlayer.mana || 0) - t.cost) >= 2);
    if (safeBudgetTargets.length > 0) {
        const cheapest = safeBudgetTargets.slice().sort((a, b) => (a.cost - b.cost) || (a.position - b.position));
        if (cheapest[0] && cheapest[0].position < (angelPlayer.currentClockPosition || 13)) {
            return cheapest[0].position;
        }
    }

    return null;
}

if (typeof window !== 'undefined') {
    window.cursedPreMinuteAI = cursedPreMinuteAI;
    window.chooseHourCardForAngelAI = chooseHourCardForAngelAI;
    window.chooseAngelSecretBidAI = chooseAngelSecretBidAI;
    window.chooseAngelProtectTargetAI = chooseAngelProtectTargetAI;
    window.chooseAngelFlightTargetAI = chooseAngelFlightTargetAI;
}
