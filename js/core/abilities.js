// abilities.js (特殊能力定義檔 - 新版進化規則)
var appLogger = window.appLogger || {
    log: (...args) => console.log(...args)
};

// 定義可進化的目標身份 (僅保留名稱，不再綁定特定數字)
const AVAILABLE_ROLES = ['時針', '分針', '秒針'];

// --- 輔助：檢查是否滿足進化條件 (3選1) ---
function checkEvolutionCondition(player) {
    if (!player || !Array.isArray(player.hourCards)) return { met: false, type: null };

    const cards = player.hourCards;
    const preciousCount = cards.filter(c => c.isPrecious).length;
    
    // 條件 1: 3張不同時代 (少年/青年/中年)，至少 1 張珍貴
    const ageGroups = new Set(cards.map(c => c.ageGroup).filter(g => g));
    if (ageGroups.size >= 3 && preciousCount >= 1) {
        return { met: true, type: '久遠一生 (3時代 + 1珍貴)' };
    }

    // 條件 2: 4張不同數字，至少 1 張珍貴
    const uniqueNumbers = new Set(cards.map(c => c.number));
    if (uniqueNumbers.size >= 4 && preciousCount >= 1) {
        return { met: true, type: '命途節錄(4不同數 + 1珍貴)' };
    }

    // 條件 3: 5張任意卡，至少 2 張珍貴
    if (cards.length >= 5 && preciousCount >= 2) {
        return { met: true, type: '漫長生涯 (5張卡 + 2珍貴)' };
    }
	
	// 條件 4: 3 張任意珍貴卡
    if (preciousCount >= 3) {
        return { met: true, type: '銘記珍重 (3張珍貴)' };
    }

    return { met: false, type: null };
}

// --- 特殊能力函式 ---

// 計算鐘面上目前所有小時卡總張數
function countHourCardsOnClockFace(gameState) {
    if (!gameState || !Array.isArray(gameState.clockFace)) return 0;
    return gameState.clockFace.reduce((sum, spot) => {
        return sum + (spot && Array.isArray(spot.cards) ? spot.cards.length : 0);
    }, 0);
}

// 分針發動門檻：鐘面上至少要有等同「玩家/角色人數」的小時卡（例：4P 需 >= 4 張）
function hasEnoughClockCardsForMinuteHand(gameState) {
    if (!gameState || !Array.isArray(gameState.players)) return false;
    const requiredCount = gameState.players.length;
    if (requiredCount <= 0) return false;
    return countHourCardsOnClockFace(gameState) >= requiredCount;
}

// 分針能力：僅可移動至「相連且已有小時卡」的相鄰刻度（例如 9 只能移到 8 或 10，12 與 1 相連，不可跨空格）
function findMinuteHandTargetPosition(gameState, startPos, direction) {
    if (!gameState || !Array.isArray(gameState.clockFace) || typeof startPos !== 'number' || !Number.isFinite(startPos)) {
        return null;
    }
    const checkPos = (direction === 'ccw')
        ? (startPos <= 1 ? 12 : startPos - 1)
        : (startPos >= 12 ? 1 : startPos + 1);
    const spot = gameState.clockFace.find(s => s.position === checkPos);
    if (spot && Array.isArray(spot.cards) && spot.cards.length > 0) {
        return checkPos;
    }
    return null;
}

// 檢查指定鐘面刻度是否已有其他存活玩家站立
function isClockPositionOccupied(gameState, pos, excludePlayerId = null) {
    if (!gameState || !Array.isArray(gameState.players) || typeof pos !== 'number' || !Number.isFinite(pos)) {
        return false;
    }
    return gameState.players.some(p =>
        p &&
        !p.isEjected &&
        p.id !== excludePlayerId &&
        p.currentClockPosition === pos
    );
}

// 計算分針移動所需 MP（全模式統一固定 2 MP，不收目標格擁擠額外成本）
function getMinuteHandJumpCost(gameState, player, directionOrPos) {
    const baseCost = window.GAME_DATA?.ABILITY_COSTS?.MINUTE_HAND_MOVE || 2;

    let targetPos = null;
    if (typeof directionOrPos === 'number' && Number.isFinite(directionOrPos)) {
        targetPos = directionOrPos;
    } else if (player && typeof player.currentClockPosition === 'number' && (directionOrPos === 'cw' || directionOrPos === 'ccw')) {
        targetPos = findMinuteHandTargetPosition(gameState, player.currentClockPosition, directionOrPos);
    }

    const isOccupied = targetPos !== null && isClockPositionOccupied(gameState, targetPos, player ? player.id : null);
    return {
        baseCost,
        extraCost: 0,
        totalCost: baseCost,
        targetPos,
        isOccupied
    };
}

function activateMinuteHandAbility(gameState, playerId, direction) {
    if (!GAME_CONFIG.enableAbilities) return false;
    
    // 取得玩家
    const player = gameState.players.find(p => p.id === playerId);
    if (!player || player.isEjected) return false;

    // 基本檢查
    if (gameState.abilityMarker) {
        appLogger.log("【分針】能力被封鎖，無法發動。");
        return false;
    }
    const clockCardCount = countHourCardsOnClockFace(gameState);
    const requiredCount = Array.isArray(gameState.players) ? gameState.players.length : 0;
    if (!hasEnoughClockCardsForMinuteHand(gameState)) {
        appLogger.log(`【分針】鐘面小時卡不足（目前 ${clockCardCount} / 需要 ${requiredCount} 張），無法發動。`);
        return false;
    }
    
    const oldPos = player.currentClockPosition;
    if (typeof oldPos !== 'number' || !Number.isFinite(oldPos)) {
        appLogger.log("【分針】尚未在鐘面上定位，無法發動移動能力。");
        return false;
    }
    const newPos = findMinuteHandTargetPosition(gameState, oldPos, direction);

    if (newPos === null) {
        appLogger.log(`【分針】發動失敗：${direction === 'ccw' ? '逆' : '順'}時針相鄰格沒有小時卡，無法跨格移動。`);
        return false;
    }

    const costInfo = getMinuteHandJumpCost(gameState, player, newPos);
    const COST = costInfo.totalCost;
    if (player.mana < COST) {
        appLogger.log(`【分針】MP 不足 (需要 ${COST} MP)，無法發動。`);
        return false;
    }

    // M3-1：發動前先記 MP 與是否為受罰目標（移動後位置已變，事後算不到）。
    const _reviewMpBefore = player.mana;
    const _reviewWasTarget = (typeof window !== 'undefined' && window.ReviewStats)
        ? window.ReviewStats.isPenaltyTarget(gameState, player.id) : false;

    // 執行消耗與移動
    player.mana -= COST;
    player.specialAbilityUsed = true; // 標記本回合已用過
    player.currentClockPosition = newPos;
	
	if (window.gameAudio) window.gameAudio.playAbility();

    const dirText = direction === 'ccw' ? '逆時針' : '順時針';
    appLogger.log(`⏱️【分針能力】${player.name} 耗用 ${COST} MP，${dirText}移至相鄰有小時卡的位置 (${oldPos} ➝ ${newPos})。`);

    // M3-1：結構化記錄（用現成變數，不解析 log 文字）。只有人類玩家會被記入。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: player.id, abilityId: 'minute_hand_move', mpCost: COST,
            mpBefore: _reviewMpBefore, mpAfter: player.mana,
            mpMax: window.ReviewStats.getMpCap(player),
            posBefore: oldPos, posAfter: newPos,
            wasPenaltyTargetBefore: _reviewWasTarget,
            gotPrecious: window.ReviewStats.didPickPreciousThisTurn(gameState, player)
        });
    }

    return true;
}

// 確保掛載到 window
if (typeof window !== 'undefined') {
    window.countHourCardsOnClockFace = countHourCardsOnClockFace;
    window.hasEnoughClockCardsForMinuteHand = hasEnoughClockCardsForMinuteHand;
    window.findMinuteHandTargetPosition = findMinuteHandTargetPosition;
    window.isClockPositionOccupied = isClockPositionOccupied;
    window.getMinuteHandJumpCost = getMinuteHandJumpCost;
    window.activateMinuteHandAbility = activateMinuteHandAbility;
}


// 進化檢查
function attemptRoleUpgrade(player, gameState) {
    if (!player || !gameState) return false;

    // 1. 基本資格檢查
    if (!player || player.isEjected) return false;
    if (player.hasEvolvedThisGame) return false;
    const isYoung = (typeof isYoungTimeDemon === 'function')
        ? isYoungTimeDemon(player)
        : (player.type === '時魔' && String(player.roleCard || '').includes('幼'));
    if (!isYoung) return false;
    if (!Array.isArray(player.hourCards) || player.hourCards.length === 0) return false;

    // 2. 檢查是否滿足 3 種條件之一
    const checkResult = checkEvolutionCondition(player);
    if (!checkResult.met) return false;

    // 3. 決定目標身份
    // 人類玩家：讀取 UI 設定的 targetRoleName，若無則預設 '時針'
    // AI 玩家：隨機挑選一個還沒被佔用的身份
    let targetRole = null;
    
    // 判斷是否為人類 (或是透過某些標記)
    const isHuman = (typeof getEffectiveHumanPlayerId === 'function' && player.id === getEffectiveHumanPlayerId());
    
    if (gameState.isInteractiveTutorial) {
        if (player.id === 'SM_1') targetRole = '時針';
        else if (player.id === 'SM_2') targetRole = '分針';
        else if (player.id === 'SM_3') targetRole = '秒針';
    } else if (isHuman && player.targetRoleName && AVAILABLE_ROLES.includes(player.targetRoleName)) {
        targetRole = player.targetRoleName;
    }

    // 找出目前已被佔用的身份
    const takenRoles = gameState.players
        .filter(p => p !== player && p.type === '時魔')
        .map(p => p.roleCard);

    // 如果沒指定，或指定的已被搶走，則自動尋找剩下的
    if (!targetRole || takenRoles.includes(targetRole)) {
        const available = AVAILABLE_ROLES.filter(r => !takenRoles.includes(r));
        if (available.length === 0) return false; // 沒位置了，無法進化
        
        // 如果原本想進化的被搶了，人類玩家自動遞補，AI 隨機
        targetRole = available[0]; 
    }

    // 4. 執行進化
    const oldRole = player.roleCard;
    player.roleCard = targetRole;
    player.hasEvolvedThisGame = true;
    player.justEvolvedFx = true;
    gameState.turnHadEvolution = true;

    // 解析編號 (維持原邏輯)
    const name = String(player.name || '').trim();
    let m = name.match(/時魔\s*幼體\s*(\d+)/);
    if (!m) m = name.match(/時魔\s*(\d+)/);
    if (!m) m = String(player.id || '').match(/SM_(\d+)/);
    const idxText = m ? m[1] : (String(player.id || '').replace(/^SM_/, '') || '');

    player.name = `時魔 ${idxText} (${targetRole})`;

    if (window.gameAudio) window.gameAudio.playEvolve();

    appLogger.log(`✦【進化成功】${oldRole} 達成條件「${checkResult.type}」！變身為：${targetRole}`);

    // 5. 歸還小時卡 (珍貴放上層，普通放下層)
    player.hourCards.forEach(card => {
        const clockSpot = gameState.clockFace.find(s => s.position === card.number);
        if (!clockSpot) return;
        if (card.isPrecious) clockSpot.cards.push(card);
        else clockSpot.cards.unshift(card);
    });

    player.hourCards = [];
	
	// ✅ 新增：進化歸還卡片後，檢查是否有卡片落到了受詛者腳下
    checkAndLockPreciousCards(gameState);

    // ✅ 新增：5P_ANGEL 兩位時魔皆進化完成時，觸發天使覺醒（繼承唯一未選指針，跨局保留）
    checkAndTriggerAngelAwakening(gameState);
	
    return true;
}

// 檢查 5P_ANGEL 兩位時魔是否皆已進化，若是則讓天使繼承唯一未被選擇的第 3 根指針（跨局保留）
function checkAndTriggerAngelAwakening(gameState) {
    if (!gameState || gameState.gameMode !== '5P_ANGEL') return null;
    const angel = (gameState.players || []).find(p => p.type === '天使');
    if (!angel || angel.angelAwakening) return angel ? angel.angelAwakening : null;

    const demons = (gameState.players || []).filter(p => p.type === '時魔');
    if (demons.length < 2) return null;

    const allEvolved = demons.every(d => AVAILABLE_ROLES.includes(d.roleCard));
    if (!allEvolved) return null;

    const chosenRoles = new Set(demons.map(d => d.roleCard));
    const unchosenRole = AVAILABLE_ROLES.find(r => !chosenRoles.has(r)) || null;
    if (!unchosenRole) return null;

    angel.angelAwakening = unchosenRole;
    gameState.turnHadEvolution = true;
    if (typeof window !== 'undefined' && window.gameAudio && typeof window.gameAudio.playEvolve === 'function') {
        window.gameAudio.playEvolve();
    }
    const detailMap = {
        '時針': '被動【預知牌庫】＋【頂牌移至底部】',
        '分針': '【飛翔強化】（解鎖逆時針與跨 1 格移動）',
        '秒針': '【明／暗標切換】＋【1/60 轉換】'
    };
    appLogger.log(`✦【天使覺醒】兩位時魔皆已進化，${angel.name} 繼承未選指針「${unchosenRole}」，獲得${detailMap[unchosenRole] || unchosenRole}！`);
    return unchosenRole;
}

// 為了讓 UI 使用條件檢查函式，掛載到 window (如果是瀏覽器環境)
if (typeof window !== 'undefined') {
    window.checkEvolutionCondition = checkEvolutionCondition;
    window.checkAndTriggerAngelAwakening = checkAndTriggerAngelAwakening;
    window.AVAILABLE_ROLES = AVAILABLE_ROLES;
}

// === 連線對戰：將主動異能轉交伺服器權威判定 ===
function tryDelegateOnlineAbility(gameState, ability, extraPayload = null) {
    if (!gameState || !gameState.isOnlineMatch) return null;
    if (typeof window === 'undefined' || !window.OnlineLobbyClient || typeof window.OnlineLobbyClient.sendAction !== 'function') return null;
    const payload = extraPayload && typeof extraPayload === 'object'
        ? Object.assign({ type: 'USE_ABILITY', ability }, extraPayload)
        : { type: 'USE_ABILITY', ability };
    return Boolean(window.OnlineLobbyClient.sendAction(payload));
}

// === 時針能力（含時針覺醒天使）：頂牌放到底 (1 MP / 第 2 次 2 MP) ===
// 互斥：與「頂牌置換」每回合只能使用其中一個（沿用既有計數判定，不新增欄位）。
function hourHandMoveTopToBottom(gameState, playerId) {
    const delegated = tryDelegateOnlineAbility(gameState, 'HOUR_HAND_BOTTOM');
    if (delegated !== null) return delegated;
    if (!GAME_CONFIG.enableAbilities) return false;
    const player = gameState.players.find(p => p.id === playerId);
    if (!player || player.isEjected) return false;

    const canUseTopToBottom = (player.roleCard === '時針') || (player.type === '天使' && player.angelAwakening === '時針');
    if (!canUseTopToBottom) return false;
    if (gameState.abilityMarker) {
        console.warn("能力遭到封鎖，無法發動頂牌移至底部。");
        return false;
    }
    // 互斥：本回合已用「頂牌置換」者，不得再用「頂牌移至底部」。
    if (player.hourHandSwapUsed) {
        console.warn("本回合已使用頂牌置換，頂牌置換與頂牌移至底部每回合只能使用其中一個。");
        return false;
    }

    // 1. 計算當前是第幾次使用 (0=尚未, 1=已用一次)
    const moveCount = player.hourHandMoveCount || 0;

    // 2. 設定消耗：第1次 1 MP，第2次 2 MP
    const baseCost = window.GAME_DATA?.ABILITY_COSTS?.TIME_HAND_MOVE || 1;
    const currentCost = (moveCount === 0) ? baseCost : 2;

    // 3. 檢查限制
    if (moveCount >= 2) {
        console.warn("時針能力每回合限用 2 次。");
        return false;
    }
    if (player.mana < currentCost) {
        console.warn(`MP 不足 (需 ${currentCost})`);
        return false;
    }
    if (!Array.isArray(gameState.hourDeck) || gameState.hourDeck.length < 1) {
        console.warn("牌庫中沒有卡可移動。");
        return false;
    }

    // 4. 執行移動
    const topCard = gameState.hourDeck.pop();
    gameState.hourDeck.unshift(topCard);
    
    // 5. 扣除消耗並更新計數
    // M3-1：先記發動前 MP 與是否為受罰目標。
    const _reviewMpBefore = player.mana;
    const _reviewWasTarget = (typeof window !== 'undefined' && window.ReviewStats)
        ? window.ReviewStats.isPenaltyTarget(gameState, player.id) : false;
    player.mana -= currentCost;
    player.hourHandMoveCount = moveCount + 1;
	
	if (window.gameAudio) window.gameAudio.playAbility(); //音效

    // ✅ 關鍵：如果是第 2 次使用，才將 specialAbilityUsed 設為 true (鎖定)
    // 如果是第 1 次使用，保持 false，讓 UI 允許玩家按第二次
    if (player.hourHandMoveCount >= 2) {
        player.specialAbilityUsed = true;
    } else {
        player.specialAbilityUsed = false; 
    }

    const logSuffix = (player.hourHandMoveCount === 1) ? " (可再消耗 2 MP 發動一次)" : " (次數已達上限)";
    const abilityTag = player.type === '天使' ? '天使覺醒·時針' : '時針能力';
    appLogger.log(`⧖【${abilityTag}】${player.name} 消耗 ${currentCost} MP，將頂牌 (${topCard.number}${topCard.isPrecious ? '★' : ''}) 移至底部。${logSuffix}`);

    // M3-1：結構化記錄（頂牌移底不改變落子位置，避險判定上不會因此計入）。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: player.id, abilityId: 'hour_hand_move', mpCost: currentCost,
            mpBefore: _reviewMpBefore, mpAfter: player.mana,
            mpMax: window.ReviewStats.getMpCap(player),
            posBefore: (typeof player.currentClockPosition === 'number' ? player.currentClockPosition : null),
            posAfter: (typeof player.currentClockPosition === 'number' ? player.currentClockPosition : null),
            wasPenaltyTargetBefore: _reviewWasTarget,
            gotPrecious: !!topCard.isPrecious
        });
    }
    
    return true;
}

// === 時針新能力：頂牌置換（3 MP，新小時卡打出前，每回合限 1 次，全模式適用）===
// 互斥：與「頂牌移至底部」每回合只能使用其中一個（沿用既有計數判定，不新增欄位）。
function canUseHourHandSwapTopCard(gameState, player) {
    if (!gameState || !player || player.isEjected) return false;
    const abilitiesEnabled = typeof GAME_CONFIG !== 'undefined'
        ? Boolean(GAME_CONFIG.enableAbilities)
        : Boolean(window?.GAME_CONFIG?.enableAbilities);
    if (!abilitiesEnabled) return false;
    if (player.roleCard !== '時針' || player.type !== '時魔') return false;
    if (gameState.abilityMarker || player.hourHandSwapUsed) return false;
    // 互斥：本回合已用「頂牌移至底部」者，不得再用「頂牌置換」。
    if ((player.hourHandMoveCount || 0) > 0) return false;

    const cost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.HOUR_HAND_SWAP_TOP) || 3;
    if ((player.mana || 0) < cost) return false;
    if (typeof player.currentClockPosition !== 'number') return false;
    if (!Array.isArray(gameState.hourDeck) || gameState.hourDeck.length < 1) return false;

    const currentSpot = (gameState.clockFace || []).find(s => s.position === player.currentClockPosition);
    if (!currentSpot || !Array.isArray(currentSpot.cards) || currentSpot.cards.length === 0) return false;
    // 所身處的小時卡須存在至少 1 張未鎖定的小時卡
    return currentSpot.cards.some(c => c && !c.isLocked);
}

function hourHandSwapTopCard(gameState, playerId) {
    const delegated = tryDelegateOnlineAbility(gameState, 'HOUR_HAND_SWAP_TOP');
    if (delegated !== null) return delegated;
    const player = (gameState?.players || []).find(p => p.id === playerId);
    if (!canUseHourHandSwapTopCard(gameState, player)) return false;

    const cost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.HOUR_HAND_SWAP_TOP) || 3;
    const oldPos = player.currentClockPosition;
    const currentSpot = gameState.clockFace.find(s => s.position === oldPos);

    // 找出該格最上層的未鎖定小時卡
    let swapIdx = -1;
    for (let i = currentSpot.cards.length - 1; i >= 0; i--) {
        if (currentSpot.cards[i] && !currentSpot.cards[i].isLocked) {
            swapIdx = i;
            break;
        }
    }
    if (swapIdx === -1) return false;

    const _reviewMpBefore = player.mana;
    const _reviewWasTarget = (typeof window !== 'undefined' && window.ReviewStats)
        ? window.ReviewStats.isPenaltyTarget(gameState, player.id) : false;

    const [swappedOutCard] = currentSpot.cards.splice(swapIdx, 1);
    const newTopCard = gameState.hourDeck.pop();
    // 原腳下小時卡放回牌庫頂
    gameState.hourDeck.push(swappedOutCard);

    // 新小時卡放置至鐘面對應刻度（珍貴卡放上層，普通放下層）
    const targetSpot = gameState.clockFace.find(s => s.position === newTopCard.number);
    if (targetSpot) {
        if (newTopCard.isPrecious) targetSpot.cards.push(newTopCard);
        else targetSpot.cards.unshift(newTopCard);
    }

    // 時針同步移動至新小時卡位置，扣除 3 MP 並標記本回合已使用
    player.currentClockPosition = newTopCard.number;
    player.mana -= cost;
    player.hourHandSwapUsed = true;

    // 換上珍貴卡當下不立即鎖定；若受詛者剛好在該格且本回合未移動，於回合結束時再鎖定
    if (newTopCard.isPrecious) {
        if (!Array.isArray(gameState.pendingDeferredPreciousLocks)) {
            gameState.pendingDeferredPreciousLocks = [];
        }
        const sczPlayer = (gameState.players || []).find(p => p.type === '受詛者' && !p.isEjected);
        gameState.pendingDeferredPreciousLocks.push({
            position: newTopCard.number,
            card: newTopCard,
            sczWasOnSpot: Boolean(sczPlayer && sczPlayer.currentClockPosition === newTopCard.number),
            sczMovedThisTurn: false
        });
    }

    if (window.gameAudio) window.gameAudio.playAbility();
    appLogger.log(`⧖【時針頂牌置換】${player.name} 消耗 ${cost} MP，將 ${oldPos} 號未鎖定小時卡與牌庫頂牌 (${newTopCard.number}${newTopCard.isPrecious ? '★' : ''}) 交換，並移動至位置 ${newTopCard.number}！`);

    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: player.id, abilityId: 'hour_hand_swap_top', mpCost: cost,
            mpBefore: _reviewMpBefore, mpAfter: player.mana,
            mpMax: window.ReviewStats.getMpCap(player),
            posBefore: oldPos,
            posAfter: newTopCard.number,
            wasPenaltyTargetBefore: _reviewWasTarget,
            gotPrecious: !!newTopCard.isPrecious
        });
    }

    return true;
}

// 掛載至 window
if (typeof window !== 'undefined') {
    window.hourHandMoveTopToBottom = hourHandMoveTopToBottom;
    window.canUseHourHandSwapTopCard = canUseHourHandSwapTopCard;
    window.hourHandSwapTopCard = hourHandSwapTopCard;
}

function isPreMinuteAbilityPhase(gameState) {
    if (!gameState) return false;
    if (gameState.phase === 'preMinute') return true;
    return Array.isArray(gameState.__serverHumanSeatIds) && gameState.phase === 'minute';
}

//時之惡能力
function activateSinAbility(gameState, playerId) {
    const delegated = tryDelegateOnlineAbility(gameState, 'SIN_TARGETING');
    if (delegated !== null) return delegated;
    if (!GAME_CONFIG.enableAbilities) return false;

    const player = gameState.players.find(p => p.id === playerId);
    if (!player || player.isEjected || player.type !== '時之惡') return false;
	
    // 限制只能在出牌前使用
    if (!isPreMinuteAbilityPhase(gameState)) {
        appLogger.log("※「牽引吞噬」只能在選擇分鐘卡（出牌）前使用");
        return false;
    }

    // 檢查限制（與封鎖、棄牌回能互斥）
    if (player.specialAbilityUsed) {
        appLogger.log("※ 本回合已經發動過能力了");
        return false;
    }
    const COST = window.GAME_DATA?.ABILITY_COSTS?.SIN_PULL || 2;
    if (player.mana < COST) {
        appLogger.log("※ MP 不足，無法發動。");
        return false;
    }

    // 執行能力
    // M3-1：先記發動前 MP 與是否為受罰目標（規則變更後再算就不是發動前狀態）。
    const _reviewMpBefore = player.mana;
    const _reviewWasTarget = (typeof window !== 'undefined' && window.ReviewStats)
        ? window.ReviewStats.isPenaltyTarget(gameState, player.id) : false;
    player.mana = Math.max(0, (player.mana || 0) - COST);
    if (window.gameAudio) window.gameAudio.playAbility();
    player.specialAbilityUsed = true; // 標記已使用（三選一互斥）
    gameState.sinPullCostThisTurn = COST;
    // M3-1：結構化記錄（牽引吞噬改的是懲罰規則與本回合上鐘面資格，不計入避險）。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: player.id, abilityId: 'sin_pull', mpCost: COST,
            mpBefore: _reviewMpBefore, mpAfter: player.mana,
            mpMax: window.ReviewStats.getMpCap(player),
            posBefore: (typeof player.currentClockPosition === 'number' ? player.currentClockPosition : null),
            posAfter: (typeof player.currentClockPosition === 'number' ? player.currentClockPosition : null),
            wasPenaltyTargetBefore: _reviewWasTarget,
            gotPrecious: false
        });
    }
    gameState.sinTargetingMode = 'sin'; // 改變全域變數：本回合改為牽引吞噬（搶到小時卡上鐘面並處決距離最近者；未搶到則退回預設並退還 MP）

    appLogger.log(`◆【時之惡】發動「牽引吞噬」！消耗 ${COST} MP（搶到小時卡則上鐘面處決最近者，未搶到則改回預設處決並全額退還 MP）。`);

    return true;
}

// === 時之惡新能力：不參與競標棄牌回能（+1 MP，無上限，面朝下棄 1 張分鐘卡） ===
function activateSinSkipBidRecover(gameState, playerId, cardValue) {
    const numCardVal = Number(cardValue);
    const delegated = tryDelegateOnlineAbility(gameState, 'SIN_SKIP_BID_RECOVER', { cardValue: numCardVal });
    if (delegated !== null) return delegated;
    if (!GAME_CONFIG.enableAbilities) return false;
    if (!gameState || !Array.isArray(gameState.players)) return false;

    const player = gameState.players.find(p => p && p.id === playerId);
    if (!player || player.isEjected || player.type !== '時之惡') return false;

    if (!isPreMinuteAbilityPhase(gameState)) {
        appLogger.log("※「不參與競標棄牌回能」只能在翻出小時卡後、出分鐘卡前使用");
        return false;
    }
    if (player.specialAbilityUsed) {
        appLogger.log("※ 本回合已經發動過能力了（與牽引吞噬／封鎖互斥）");
        return false;
    }
    if (!Array.isArray(player.hand) || player.hand.length === 0) {
        appLogger.log("※ 手牌為空，無法棄牌回能。");
        return false;
    }

    const cardIdx = player.hand.findIndex(c => c && c.value === numCardVal);
    if (cardIdx === -1) {
        appLogger.log("※ 找不到指定的分鐘手牌，無法棄牌回能。");
        return false;
    }

    const _reviewMpBefore = player.mana || 0;
    const _reviewWasTarget = (typeof window !== 'undefined' && window.ReviewStats)
        ? window.ReviewStats.isPenaltyTarget(gameState, player.id) : false;

    const [discarded] = player.hand.splice(cardIdx, 1);
    if (!Array.isArray(gameState.minuteDiscard)) gameState.minuteDiscard = [];
    gameState.minuteDiscard.push({
        ...discarded,
        faceDown: true,
        discardedBy: player.id,
        gameRound: gameState.gameRound,
        roundMarker: gameState.roundMarker
    });

    // 時之惡 MP 上限固定為開局 GP + 2（下限 0，局內不隨扣 GP 變動）
    const sinMpCap = (typeof window !== 'undefined' && window.ReviewStats && typeof window.ReviewStats.getMpCap === 'function')
        ? window.ReviewStats.getMpCap(player)
        : ((typeof player.roundStartGearCards === 'number' ? player.roundStartGearCards : (player.gearCards || 0)) + 2);
    player.mana = Math.min(sinMpCap, Math.max(0, (player.mana || 0) + 1));
    player.specialAbilityUsed = true;
    gameState.sinSkippedBidThisTurn = true;
    if (window.gameAudio) window.gameAudio.playAbility();

    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: player.id, abilityId: 'sin_skip_bid_recover', mpCost: 0,
            mpBefore: _reviewMpBefore, mpAfter: player.mana,
            mpMax: window.ReviewStats.getMpCap(player),
            posBefore: (typeof player.currentClockPosition === 'number' ? player.currentClockPosition : null),
            posAfter: (typeof player.currentClockPosition === 'number' ? player.currentClockPosition : null),
            wasPenaltyTargetBefore: _reviewWasTarget,
            gotPrecious: false
        });
    }

    appLogger.log(`◆【時之惡】宣告不參與本回合競標，面朝下棄掉 1 張分鐘卡並恢復 +1 MP（目前 MP: ${player.mana}/${sinMpCap}），其餘角色繼續競標。`);

    // 單機人類時之惡：立刻以其他 AI 已蓋好的牌推進本回合比牌與挑小時卡流程
    const humanId = (typeof getEffectiveHumanPlayerId === 'function')
        ? getEffectiveHumanPlayerId()
        : ((typeof window !== 'undefined' && window.GAME_CONFIG && window.GAME_CONFIG.defaultHumanId) || 'SM_1');
    if (
        !gameState.isOnlineMatch &&
        player.id === humanId &&
        gameState.currentRoundAIChoices !== null &&
        gameState.currentRoundAIChoices !== undefined
    ) {
        const aiChoices = gameState.currentRoundAIChoices;
        gameState.currentRoundAIChoices = null;
        if (typeof resolveMinuteCardSelection === 'function') {
            resolveMinuteCardSelection(gameState, aiChoices);
        }
    }

    return true;
}

// 掛載到 window
if (typeof window !== 'undefined') {
    window.activateSinAbility = activateSinAbility;
    window.activateSinSkipBidRecover = activateSinSkipBidRecover;
}

// abilities.js (請加在檔案最下方)

// === 時之惡能力：封鎖（含 1 回合冷卻，核心唯一檢核入口） ===
function activateSinSealAbility(gameState, playerId) {
    const delegated = tryDelegateOnlineAbility(gameState, 'SIN_SEAL');
    if (delegated !== null) return delegated;
    if (!GAME_CONFIG.enableAbilities) return false;

    const player = gameState.players.find(p => p.id === playerId);
    if (!player || player.isEjected || player.type !== '時之惡') return false;

    // 限制只能在出牌前使用
    if (!isPreMinuteAbilityPhase(gameState)) {
        appLogger.log("※「封鎖」只能在選擇分鐘卡（出牌）前使用");
        return false;
    }

    // 1. 基本與冷卻檢查（人類／AI／線上共用此核心入口，禁止繞過）
    if (player.specialAbilityUsed) {
        appLogger.log("※ 本回合已經發動過能力了");
        return false;
    }
    if ((gameState.sinSealCooldown || 0) > 0) {
        appLogger.log(`※「封鎖時魔」冷卻中（尚餘 ${gameState.sinSealCooldown} 回合），本回合無法發動。`);
        return false;
    }
    
    // 2. 讀取消耗 (預設 3 MP)
    const COST = window.GAME_DATA?.ABILITY_COSTS?.SIN_SEAL || 3;
    if (player.mana < COST) {
        appLogger.log(`※ MP 不足 (需 ${COST})，無法發動封印。`);
        return false;
    }

    // 3. 條件檢查：場上必須有 2 名以上已進化的時魔 (保留原本 game.js 的設計精隨)
    //const evolvedCount = gameState.players.filter(p => 
    //    p.type === '時魔' && 
    //    !p.isEjected && 
    //    ['時針', '分針', '秒針'].includes(p.roleCard)
    //).length;
    //if (evolvedCount < 2) {
    //    appLogger.log(`條件未達成：場上已進化時魔僅 ${evolvedCount} 名 (需 >= 2)。`);
    //    return false;}

    // 4. 執行效果（成功發動後才設定冷卻 sinSealCooldown = 2，回合末遞減 1）
    // M3-1：先記發動前 MP 與是否為受罰目標。
    const _reviewMpBefore = player.mana;
    const _reviewWasTarget = (typeof window !== 'undefined' && window.ReviewStats)
        ? window.ReviewStats.isPenaltyTarget(gameState, player.id) : false;
    player.mana = Math.max(0, (player.mana || 0) - COST);
	if (window.gameAudio) window.gameAudio.playAbility();
    player.specialAbilityUsed = true;
    gameState.abilityMarker = true; // 開啟封印標記
    gameState.sinSealCooldown = 2;  // 本回合末遞減為 1（下回合冷卻），下下回合遞減為 0（恢復可用）

    appLogger.log(`◆【時之惡】耗用 ${COST} MP 發動「封鎖」！本回合所有時魔能力已被封印（下回合冷卻）。`);

    // M3-1：結構化記錄（封鎖不改變落子位置，故不計入避險）。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: player.id, abilityId: 'sin_seal', mpCost: COST,
            mpBefore: _reviewMpBefore, mpAfter: player.mana,
            mpMax: window.ReviewStats.getMpCap(player),
            posBefore: (typeof player.currentClockPosition === 'number' ? player.currentClockPosition : null),
            posAfter: (typeof player.currentClockPosition === 'number' ? player.currentClockPosition : null),
            wasPenaltyTargetBefore: _reviewWasTarget,
            gotPrecious: false
        });
    }
    return true;
}

// ============================================================================
// 5. 秒針能力：1 / 60 互換打出判斷
// ============================================================================
function isMinuteCardPlayedInGame(gameState, targetValue) {
    if (!gameState || !Array.isArray(gameState.minuteDiscard)) return false;
    return gameState.minuteDiscard.some(d =>
        d &&
        !d.faceDown &&
        (typeof d.gameRound !== 'number' || d.gameRound === gameState.gameRound) &&
        ((d.originalValue ?? d.value) === targetValue)
    );
}

function canUseSecondHandSwap(gameState, player, fromValue, toValue) {
    if (!((fromValue === 60 && toValue === 1) || (fromValue === 1 && toValue === 60))) return false;
    if (!gameState || !player || player.isEjected) return false;
    const abilitiesEnabled = typeof GAME_CONFIG !== 'undefined'
        ? Boolean(GAME_CONFIG.enableAbilities)
        : Boolean(window?.GAME_CONFIG?.enableAbilities);
    const isSecondHandOrAwakenedAngel = (player.roleCard === '秒針') || (player.type === '天使' && player.angelAwakening === '秒針');
    if (!abilitiesEnabled || !isSecondHandOrAwakenedAngel) return false;
    if (gameState.abilityMarker || player.specialAbilityUsed) return false;
    const cost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SWAP) || 1;
    if ((player.mana || 0) < cost) return false;
    if (!Array.isArray(player.hand) || !player.hand.some(c => c && c.value === fromValue)) return false;
    return isMinuteCardPlayedInGame(gameState, toValue);
}

// ============================================================================
// 6. 受詛者能力：出牌前消耗 3 MP 讓自身護盾 +2（每回合限一次）
// ============================================================================
function activateCursedShieldAbility(gameState, playerId) {
    if (!gameState || !GAME_CONFIG.enableAbilities) return false;
    const mode = gameState.gameMode || '';
    if (mode === '3P' || (typeof mode === 'string' && mode.startsWith('PURE'))) return false;

    const player = Array.isArray(gameState.players) ? gameState.players.find(p => p.id === playerId) : null;
    if (!player || player.isEjected || player.type !== '受詛者') return false;

    if (gameState.abilityMarker) {
        appLogger.log('【受詛者】能力被封鎖，無法發動補盾。');
        return false;
    }
    if (player.specialAbilityUsed) {
        appLogger.log('【受詛者】本回合已使用過補盾能力。');
        return false;
    }

    const COST = window.GAME_DATA?.ABILITY_COSTS?.CURSED_SHIELD_UP || 3;
    if ((player.mana || 0) < COST) {
        appLogger.log(`【受詛者】MP 不足 (需要 ${COST} MP)，無法補盾。`);
        return false;
    }

    // M3-1：先記發動前 MP 與是否為受罰目標。
    const _reviewMpBefore = player.mana;
    const _reviewWasTarget = (typeof window !== 'undefined' && window.ReviewStats)
        ? window.ReviewStats.isPenaltyTarget(gameState, player.id) : false;
    player.mana -= COST;
    player.d6Die = (typeof player.d6Die === 'number' ? player.d6Die : 0) + 2;
    player.specialAbilityUsed = true;

    if (window.gameAudio) window.gameAudio.playAbility();
    appLogger.log(`⛨【受詛者補盾】${player.name} 消耗 ${COST} MP，自身護盾 +2 (目前護盾: ${player.d6Die})。`);

    // M3-1：結構化記錄（補盾不改變落子位置，故不計入避險）。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: player.id, abilityId: 'cursed_shield', mpCost: COST,
            mpBefore: _reviewMpBefore, mpAfter: player.mana,
            mpMax: window.ReviewStats.getMpCap(player),
            posBefore: (typeof player.currentClockPosition === 'number' ? player.currentClockPosition : null),
            posAfter: (typeof player.currentClockPosition === 'number' ? player.currentClockPosition : null),
            wasPenaltyTargetBefore: _reviewWasTarget,
            gotPrecious: false
        });
    }
    return true;
}

// ============================================================================
// 7. 天使能力：「飛翔」（最後位移動，階段 5 處決之後、回合結束前）
//    基礎：順時針 +1 格 (1 MP)
//    分針覺醒：解鎖順／逆時針 ±1 格 (1 MP) 與跨 1 格 ±2 格 (2 MP)
// ============================================================================
function getAngelFlightTargets(gameState, angel) {
    if (!gameState || !angel || angel.isEjected || angel.type !== '天使') return [];
    const abilitiesEnabled = typeof GAME_CONFIG !== 'undefined'
        ? Boolean(GAME_CONFIG.enableAbilities)
        : Boolean(window?.GAME_CONFIG?.enableAbilities);
    if (!abilitiesEnabled || gameState.abilityMarker) return [];
    if (angel.angelFlightUsedThisTurn) return [];
    if (typeof angel.currentClockPosition !== 'number') return [];

    const pos = angel.currentClockPosition;
    const penaltySet = new Set(Array.isArray(gameState.lastTurnPenaltyPositions) ? gameState.lastTurnPenaltyPositions : []);
    const isMinuteAwakened = angel.angelAwakening === '分針';
    const baseCost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.ANGEL_FLIGHT_BASE) || 1;
    const crossCost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.ANGEL_FLIGHT_CROSS) || 2;

    const candidates = isMinuteAwakened
        ? [
            { delta: 1, cost: baseCost },
            { delta: -1, cost: baseCost },
            { delta: 2, cost: crossCost },
            { delta: -2, cost: crossCost }
        ]
        : [
            { delta: 1, cost: baseCost }
        ];

    const results = [];
    for (const cand of candidates) {
        if ((angel.mana || 0) < cand.cost) continue;
        const targetPos = ((pos - 1 + cand.delta + 12) % 12) + 1;
        if (penaltySet.has(targetPos)) continue;
        const spot = (gameState.clockFace || []).find(s => s.position === targetPos);
        if (!spot || !Array.isArray(spot.cards) || spot.cards.length === 0) continue;
        results.push({
            position: targetPos,
            cost: cand.cost,
            delta: cand.delta
        });
    }
    return results;
}

function activateAngelFlight(gameState, playerId, targetPos) {
    if (!gameState) return false;
    const angel = (gameState.players || []).find(p => p.id === playerId && p.type === '天使' && !p.isEjected);
    if (!angel) return false;

    const targets = getAngelFlightTargets(gameState, angel);
    const chosen = targets.find(t => t.position === Number(targetPos));
    if (!chosen) return false;

    const oldPos = angel.currentClockPosition;
    const _reviewMpBefore = angel.mana;
    angel.mana -= chosen.cost;
    angel.currentClockPosition = chosen.position;
    angel.angelFlightUsedThisTurn = true;

    if (window.gameAudio) window.gameAudio.playAbility();
    const dirLabel = chosen.delta > 0 ? '順時針' : '逆時針';
    const stepLabel = Math.abs(chosen.delta) === 2 ? '跨 1 格' : '1 格';
    appLogger.log(`✦【天使飛翔】${angel.name} 消耗 ${chosen.cost} MP，${dirLabel}移動${stepLabel}：位置 ${oldPos} ➔ ${chosen.position}（不觸發珍貴卡鎖定）。`);

    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: angel.id, abilityId: 'angel_flight', mpCost: chosen.cost,
            mpBefore: _reviewMpBefore, mpAfter: angel.mana,
            mpMax: window.ReviewStats.getMpCap(angel),
            posBefore: oldPos,
            posAfter: chosen.position,
            wasPenaltyTargetBefore: false,
            gotPrecious: false
        });
    }
    return true;
}

// 回合結束時檢核時針「頂牌置換」換上的珍貴卡：若受詛者剛好在該格且整回合未移動，則於回合結束時鎖定
function resolveDeferredPreciousLocks(gameState) {
    if (!gameState || !Array.isArray(gameState.pendingDeferredPreciousLocks) || gameState.pendingDeferredPreciousLocks.length === 0) {
        return;
    }
    const sczPlayer = (gameState.players || []).find(p => p.type === '受詛者' && !p.isEjected);
    gameState.pendingDeferredPreciousLocks.forEach(item => {
        if (!item || !item.card || item.card.isLocked) return;
        if (sczPlayer && item.sczWasOnSpot && !item.sczMovedThisTurn && sczPlayer.currentClockPosition === item.position) {
            item.card.isLocked = true;
            appLogger.log(`◈【受詛者】回合結束時仍停留於置換上來的珍貴小時卡 [${item.card.number}★] 格上，觸發鎖定！`);
        }
    });
    gameState.pendingDeferredPreciousLocks = [];
}

// 掛載至 window
if (typeof window !== 'undefined') {
    window.activateSinSealAbility = activateSinSealAbility;
    window.isMinuteCardPlayedInGame = isMinuteCardPlayedInGame;
    window.canUseSecondHandSwap = canUseSecondHandSwap;
    window.activateCursedShieldAbility = activateCursedShieldAbility;
    window.getAngelFlightTargets = getAngelFlightTargets;
    window.activateAngelFlight = activateAngelFlight;
    window.resolveDeferredPreciousLocks = resolveDeferredPreciousLocks;
}
