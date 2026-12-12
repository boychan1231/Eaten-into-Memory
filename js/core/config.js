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

function getActivePendingPrompt(gameState, humanId = null) {
    if (!gameState) return null;
    if (gameState.waitingSinPreRoundDiscard) {
        return { type: 'sin_pre_round_discard', playerId: gameState.waitingSinPreRoundDiscardPlayerId || null };
    }
    if (gameState.waitingSecondHandFinalChoice && (!humanId || !gameState.waitingSecondHandFinalChoicePlayerId || gameState.waitingSecondHandFinalChoicePlayerId === humanId)) {
        return { type: 'second_hand_final', playerId: gameState.waitingSecondHandFinalChoicePlayerId || null };
    }
    if (gameState.waitingAngelHumanBidFirst) {
        return { type: 'angel_bid_first', playerId: null };
    }
    if (gameState.currentRoundAIChoices !== null && gameState.currentRoundAIChoices !== undefined) {
        return { type: 'minute_bid', playerId: humanId || null };
    }
    if (gameState.isPlayingMinuteClash) {
        return { type: 'minute_clash', playerId: null };
    }
    if (
        gameState.waitingHourChoice ||
        (Array.isArray(gameState.currentDrawnHourCards) && gameState.currentDrawnHourCards.length > 0) ||
        (Array.isArray(gameState.hourPickOrder) && gameState.hourPickOrder.length > 0)
    ) {
        return { type: 'hour_selection', playerId: gameState.waitingHourChoicePlayerId || null };
    }
    if (gameState.waitingMinuteHandChoice) {
        return { type: 'minute_hand_move', playerId: gameState.waitingMinuteHandChoicePlayerId || null };
    }
    if (gameState.waitingAbilityChoice && (!humanId || !gameState.waitingAbilityChoicePlayerId || gameState.waitingAbilityChoicePlayerId === humanId)) {
        return { type: 'ability_choice', playerId: gameState.waitingAbilityChoicePlayerId || null };
    }
    if (gameState.waitingAngelProtectChoice) {
        return { type: 'angel_protect', playerId: gameState.waitingAngelProtectPlayerId || null };
    }
    if (gameState.waitingCursedProtectChoice) {
        return { type: 'cursed_protect', playerId: gameState.waitingCursedProtectPlayerId || null };
    }
    if (gameState.waitingAngelFlightChoice) {
        return { type: 'angel_flight', playerId: gameState.waitingAngelFlightPlayerId || null };
    }
    return null;
}

function hasActivePendingPrompt(gameState, humanId = null) {
    return getActivePendingPrompt(gameState, humanId) !== null;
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
        angelRevealedBid: null,
        angelSecretBidThisTurn: false,
        angelLastPlaceThisTurn: false,
        angelWantSecretBid: false,
        pendingDeferredPreciousLocks: [],
        isPlayingMinuteClash: false
    };
}

window.isTimeDemon = isTimeDemon;
window.isEvolvedTimeDemon = isEvolvedTimeDemon;
window.isYoungTimeDemon = isYoungTimeDemon;
window.isTimeSin = isTimeSin;
window.isCursedOne = isCursedOne;
window.isAngel = isAngel;
window.getActivePendingPrompt = getActivePendingPrompt;
window.hasActivePendingPrompt = hasActivePendingPrompt;
window.createIdleTransientFlags = createIdleTransientFlags;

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
        SIN_PULL: 2,                // 時之惡：惡之牽引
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
            mapping: { '幼年': [5], '少年': [3, 7, 11, 12], '青年': [1, 8, 9, 10], '中年': [2, 4, 6] }
        }
    ],

    // 卡牌基礎設定 (幼年 5、少年 10、青年 10、中年 10、死亡 1，共 36 張)
    HOUR_CARDS: {
        ageGroups: ['幼年', '少年', '青年', '中年', '死亡'],
        countsPerGroup: { '幼年': 5, '少年': 10, '青年': 10, '中年': 10, '死亡': 1 },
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
