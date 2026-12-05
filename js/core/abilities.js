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

// 分針能力
function findMinuteHandTargetPosition(gameState, startPos, direction) {
    if (!gameState || !Array.isArray(gameState.clockFace) || typeof startPos !== 'number' || !Number.isFinite(startPos)) {
        return null;
    }
    let checkPos = startPos;
    // 搜尋迴圈：最多找 11 次 (排除自己原本的位置)
    for (let i = 0; i < 11; i++) {
        if (direction === 'ccw') {
            checkPos--;
            if (checkPos < 1) checkPos = 12;
        } else {
            checkPos++;
            if (checkPos > 12) checkPos = 1;
        }
        const spot = gameState.clockFace.find(s => s.position === checkPos);
        if (spot && Array.isArray(spot.cards) && spot.cards.length > 0) {
            return checkPos;
        }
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

// 計算分針跳格所需 MP（若目標格已有其他玩家則額外 +1 MP）
function getMinuteHandJumpCost(gameState, player, directionOrPos) {
    const is3PMode = gameState?.gameMode === '3P';
    const baseCost = is3PMode
        ? (window.GAME_DATA?.ABILITY_COSTS?.MINUTE_HAND_MOVE_3P || 3)
        : (window.GAME_DATA?.ABILITY_COSTS?.MINUTE_HAND_MOVE || 2);

    let targetPos = null;
    if (typeof directionOrPos === 'number' && Number.isFinite(directionOrPos)) {
        targetPos = directionOrPos;
    } else if (player && typeof player.currentClockPosition === 'number' && (directionOrPos === 'cw' || directionOrPos === 'ccw')) {
        targetPos = findMinuteHandTargetPosition(gameState, player.currentClockPosition, directionOrPos);
    }

    const isOccupied = targetPos !== null && isClockPositionOccupied(gameState, targetPos, player ? player.id : null);
    const extraCost = isOccupied ? 1 : 0;
    return {
        baseCost,
        extraCost,
        totalCost: baseCost + extraCost,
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
        appLogger.log(`【分針】發動失敗：${direction === 'ccw' ? '逆' : '順'}時針方向找不到其他有牌的格子。`);
        return false;
    }

    const costInfo = getMinuteHandJumpCost(gameState, player, newPos);
    const COST = costInfo.totalCost;
    if (player.mana < COST) {
        const occupiedHint = costInfo.isOccupied ? '（目標格已有其他角色，需額外 +1 MP）' : '';
        appLogger.log(`【分針】MP 不足 (需要 ${COST} MP${occupiedHint})，無法發動。`);
        return false;
    }

    // 執行消耗與移動
    player.mana -= COST;
    player.specialAbilityUsed = true; // 標記本回合已用過
    player.currentClockPosition = newPos;
	
	if (window.gameAudio) window.gameAudio.playAbility();

    const dirText = direction === 'ccw' ? '逆時針' : '順時針';
    const extraText = costInfo.isOccupied ? '（目標格已有角色，含額外 +1 MP）' : '';
    appLogger.log(`⏱️【分針能力】${player.name} 耗用 ${COST} MP${extraText}，${dirText}移至下一個有小時卡的位置 (${oldPos} ➝ ${newPos})。`);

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
    if (player.type !== '時魔' || player.isEjected) return false;
    const roleText = String(player.roleCard || '');
    if (!roleText.includes('幼體')) return false;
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
    
    if (isHuman && player.targetRoleName && AVAILABLE_ROLES.includes(player.targetRoleName)) {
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
	
    return true;
}

// 為了讓 UI 使用條件檢查函式，掛載到 window (如果是瀏覽器環境)
if (typeof window !== 'undefined') {
    window.checkEvolutionCondition = checkEvolutionCondition;
    window.AVAILABLE_ROLES = AVAILABLE_ROLES;
}

// === 連線對戰：將主動異能轉交伺服器權威判定 ===
function tryDelegateOnlineAbility(gameState, ability) {
    if (!gameState || !gameState.isOnlineMatch) return null;
    if (typeof window === 'undefined' || !window.OnlineLobbyClient || typeof window.OnlineLobbyClient.sendAction !== 'function') return null;
    return Boolean(window.OnlineLobbyClient.sendAction({ type: 'USE_ABILITY', ability }));
}

// === 時針能力：頂牌放到底 (1 MP 消耗) ===
function hourHandMoveTopToBottom(gameState, playerId) {
    const delegated = tryDelegateOnlineAbility(gameState, 'HOUR_HAND_BOTTOM');
    if (delegated !== null) return delegated;
    const player = gameState.players.find(p => p.id === playerId);
    if (!player) return false;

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
    appLogger.log(`⧖【時針能力】${player.name} 消耗 ${currentCost} MP，將頂牌 (${topCard.number}${topCard.isPrecious ? '★' : ''}) 移至底部。${logSuffix}`);
    
    return true;
}

// 掛載至 window
if (typeof window !== 'undefined') {
    window.hourHandMoveTopToBottom = hourHandMoveTopToBottom;
}

//時之惡能力
function activateSinAbility(gameState, playerId) {
    const delegated = tryDelegateOnlineAbility(gameState, 'SIN_TARGETING');
    if (delegated !== null) return delegated;
    if (!GAME_CONFIG.enableAbilities) return false;

    const player = gameState.players.find(p => p.id === playerId);
    if (!player || player.isEjected || player.type !== '時之惡') return false;
	
	// --- 限制只能在出牌前使用 ---
    if (gameState.phase !== 'preMinute') {
        appLogger.log("※「惡之牽引」只能在選擇分鐘卡（出牌）前使用");
        return false;
    }

    // 檢查限制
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
    player.mana -= COST;
	if (window.gameAudio) window.gameAudio.playAbility();
    player.specialAbilityUsed = true; // 標記已使用
    gameState.sinTargetingMode = 'sin'; // 改變全域變數：懲罰模式改為「距離最近」

    appLogger.log(`◆【時之惡】發動能力！消耗 ${COST} MP。`);
    appLogger.log(`※ 本回合懲罰規則變更為：距離「時之惡」最近者受罰。`);

    return true;
}

// 掛載到 window
if (typeof window !== 'undefined') {
    window.activateSinAbility = activateSinAbility;
}

// abilities.js (請加在檔案最下方)

// === 時之惡能力：封鎖 ===
function activateSinSealAbility(gameState, playerId) {
    const delegated = tryDelegateOnlineAbility(gameState, 'SIN_SEAL');
    if (delegated !== null) return delegated;
    if (!GAME_CONFIG.enableAbilities) return false;

    const player = gameState.players.find(p => p.id === playerId);
    if (!player || player.isEjected || player.type !== '時之惡') return false;

    // 限制只能在出牌前使用
    if (gameState.phase !== 'preMinute') {
        appLogger.log("※「封鎖」只能在選擇分鐘卡（出牌）前使用");
        return false;
    }

    // 1. 基本檢查
    if (player.specialAbilityUsed) {
        appLogger.log("※ 本回合已經發動過能力了");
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

    // 4. 執行效果
    player.mana -= COST;
	if (window.gameAudio) window.gameAudio.playAbility();
    player.specialAbilityUsed = true;
    gameState.abilityMarker = true; // 開啟封印標記

    appLogger.log(`◆【時之惡】耗用 ${COST} MP 發動「封鎖」！本回合所有時魔能力已被封印。`);
    return true;
}

// ============================================================================
// 5. 秒針能力：1 / 60 互換打出判斷
// ============================================================================
function isMinuteCardPlayedInGame(gameState, targetValue) {
    if (!gameState || !Array.isArray(gameState.minuteDiscard)) return false;
    return gameState.minuteDiscard.some(d =>
        d &&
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
    if (!abilitiesEnabled || player.roleCard !== '秒針') return false;
    if (gameState.abilityMarker || player.specialAbilityUsed) return false;
    const cost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SWAP) || 1;
    if ((player.mana || 0) < cost) return false;
    if (!Array.isArray(player.hand) || !player.hand.some(c => c && c.value === fromValue)) return false;
    return isMinuteCardPlayedInGame(gameState, toValue);
}

// ============================================================================
// 6. 受詛者能力：出牌前消耗 3 MP 讓自身護盾 +1（每回合限一次）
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

    player.mana -= COST;
    player.d6Die = (typeof player.d6Die === 'number' ? player.d6Die : 0) + 2;
    player.specialAbilityUsed = true;

    if (window.gameAudio) window.gameAudio.playAbility();
    appLogger.log(`⛨【受詛者補盾】${player.name} 消耗 ${COST} MP，自身護盾 +2 (目前護盾: ${player.d6Die})。`);
    return true;
}

// 掛載到 window
if (typeof window !== 'undefined') {
    window.activateSinSealAbility = activateSinSealAbility;
    window.isMinuteCardPlayedInGame = isMinuteCardPlayedInGame;
    window.canUseSecondHandSwap = canUseSecondHandSwap;
    window.activateCursedShieldAbility = activateCursedShieldAbility;
}
