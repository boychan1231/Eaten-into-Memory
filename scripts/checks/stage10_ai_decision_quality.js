import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readProjectFile } from './utils.js';

// =========================================================
// 關卡 10：AI 戰術決策品質測試（固定局面、固定隨機分支）
// =========================================================
export function stage10AiDecisionQualityTest() {
    const windowMock = {
        appLogger: { log: () => {}, warn: () => {}, error: () => {} },
        AutoNextRoundTimer: { start: () => {}, stop: () => {}, pause: () => {}, resume: () => {} },
        updateUI: () => {},
        renderGameOverPanel: () => {}
    };
    windowMock.window = windowMock;

    const documentMock = {
        getElementById: () => ({ disabled: false, textContent: '', classList: { add: () => {}, remove: () => {} }, style: {} }),
        querySelector: () => null,
        querySelectorAll: () => []
    };

    const ctx = {
        window: windowMock,
        document: documentMock,
        console: { log: () => {}, warn: () => {}, error: console.error },
        setTimeout: () => 1,
        clearTimeout: () => {},
        appLogger: windowMock.appLogger,
        updateUI: () => {},
        renderGameOverPanel: () => {}
    };
    vm.createContext(ctx);

    for (const rel of [
        'js/core/config.js',
        'js/core/logger.js',
        'js/core/abilities.js',
        'js/core/game_setup.js',
        'js/core/ai_engine.js'
    ]) {
        vm.runInContext(readProjectFile(rel), ctx);
    }

    ctx.setHumanPlayerId('HUMAN');
    ctx.GAME_CONFIG.enableAbilities = false;
    ctx.GAME_CONFIG.aiDifficulty = 'normal';
    ctx.GAME_CONFIG.testMode = false;
    ctx.GAME_CONFIG.tutorialMode = false;
    // 固定選取每組策略的第一個候選順位，讓情境結果可重現。
    ctx.checkChance = () => true;

    const hand = () => [10, 20, 30, 40, 50, 60].map(value => ({ value, gear: 0 }));
    const demon = (id, position, roleCard = '時針') => ({
        id, name: id, type: '時魔', roleCard, currentClockPosition: position,
        isEjected: false, mana: 0, specialAbilityUsed: false,
        hand: hand(), hourCards: []
    });

    let scenarios = 0;

    // 3P：兩張翻牌均高於其他對手，AI 應爭取第三順位避開毒牌。
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = demon('AI_POISON', null);
        const gs = {
            gameMode: '3P',
            roundMarker: 5,
            currentDrawnHourCards: [{ number: 10 }, { number: 11 }],
            players: [ai, demon('P2', 4), demon('P3', 6)]
        };
        const chosen = ctx.makeAIChoice3P(ai, gs);
        assert.equal(chosen.value, 10, '3P 毒牌陷阱應選最小分鐘卡，爭取最後順位');
        assert.equal(ai.hand.length, 5, 'AI 出牌後只應移除一張分鐘卡');
        scenarios++;
    }

    // 3P：自身位於最高危險刻度，場上有更低小時卡時應優先搶牌逃生。
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = demon('AI_ESCAPE', 10);
        const gs = {
            gameMode: '3P',
            roundMarker: 5,
            currentDrawnHourCards: [{ number: 3 }, { number: 8 }],
            players: [ai, demon('P2', 9), demon('P3', 5)]
        };
        const chosen = ctx.makeAIChoice3P(ai, gs);
        assert.equal(chosen.value, 60, '3P 緊急逃生應使用最高順位分鐘卡爭取優先挑牌');
        scenarios++;
    }

    // 3P：已在安全低位且對手位置更高，應以較小分鐘卡維持資源。
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = demon('AI_SAFE', 3);
        const gs = {
            gameMode: '3P',
            roundMarker: 5,
            currentDrawnHourCards: [{ number: 7 }, { number: 9 }],
            players: [ai, demon('P2', 8), demon('P3', 6)]
        };
        const chosen = ctx.makeAIChoice3P(ai, gs);
        assert.equal(ctx.getAIActionStrength(ai, gs).actionStrength, 4,
            '3P 安全巡航測試手牌資源充足，行動強度應提高至積極');
        assert.equal(chosen.value, 10,
            '資源充足時應更積極執行安全巡航，使用更低分鐘牌並保留較大牌');
        scenarios++;
    }

    // 第三階段：3P 一般難度的行動強度調節投入順位，但不改變原策略方向。
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = demon('AI_3P_STRENGTH_HIGH', 3);
        ai.initialHandCount = 6;
        ai.hand = [40, 50, 50, 50, 60, 60].map(value => ({ value }));
        const gs = {
            gameMode: '3P',
            roundMarker: 5,
            currentDrawnHourCards: [{ number: 8 }, { number: 11 }],
            players: [ai, demon('AI_3P_STRENGTH_HIGH_P2', 8), demon('AI_3P_STRENGTH_HIGH_P3', 6)]
        };
        const profile = ctx.getAIActionStrength(ai, gs);
        assert.equal(profile.situation.level, 'dangerous');
        assert.equal(profile.actionStrength, 4, '資源充足時應提高至積極');
        const chosen = ctx.makeAIChoice3P(ai, gs);
        assert.equal(chosen.value, 40,
            '安全巡航策略方向是保留較高牌；強度提高時應投入更低順位牌（小分鐘牌）');
        scenarios++;
    }

    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = demon('AI_3P_STRENGTH_LOW', 3);
        ai.initialHandCount = 20;
        ai.hand = [1, 2, 3, 4, 5, 6].map(value => ({ value }));
        const gs = {
            gameMode: '3P',
            roundMarker: 5,
            currentDrawnHourCards: [{ number: 8 }, { number: 11 }],
            players: [ai, demon('AI_3P_STRENGTH_LOW_P2', 8), demon('AI_3P_STRENGTH_LOW_P3', 6)]
        };
        const profile = ctx.getAIActionStrength(ai, gs);
        assert.equal(profile.situation.level, 'dangerous');
        assert.equal(profile.actionStrength, 2, '資源不足時應降低至保守');
        const chosen = ctx.makeAIChoice3P(ai, gs);
        assert.equal(chosen.value, 3,
            '資源不足時應降低投入，較安全巡航策略會採用較高順位分鐘牌');
        scenarios++;
    }

    // 4P／5P：自身為最高位置且有更低小時卡時，應優先爭取逃生。
    for (const mode of ['4P', '5P']) {
        ctx.GAME_CONFIG.gameMode = mode;
        const ai = demon('AI_ESCAPE_' + mode, 10);
        const gs = {
            gameMode: mode,
            roundMarker: 5,
            currentDrawnHourCards: [{ number: 3 }, { number: 8 }],
            players: [ai, demon('P2_' + mode, 9), demon('P3_' + mode, 5), { id: 'SIN_' + mode, type: '時之惡', currentClockPosition: 3, isEjected: false }]
        };
        const chosen = ctx.makeAIChoice(ai, gs);
        assert.equal(chosen.value, 60, mode + ' 最高位置逃生應優先使用高順位分鐘卡');
        scenarios++;
    }

    // 4P／5P：自身處於安全低位、場上翻出高牌時，應保留大牌。
    for (const mode of ['4P', '5P']) {
        ctx.GAME_CONFIG.gameMode = mode;
        const ai = demon('AI_STALL_' + mode, 3);
        const gs = {
            gameMode: mode,
            roundMarker: 5,
            currentDrawnHourCards: [{ number: 8 }, { number: 11 }],
            players: [ai, demon('P2_' + mode, 9), demon('P3_' + mode, 6), { id: 'SIN_' + mode, type: '時之惡', currentClockPosition: 3, isEjected: false }]
        };
        const profile = ctx.getAIActionStrength(ai, gs);
        assert.equal(profile.actionStrength, 4,
            mode + ' 安全守勢測試手牌資源充足，行動強度應提高至積極');
        const chosen = ctx.makeAIChoice(ai, gs);
        assert.equal(chosen.value, 10,
            mode + ' 資源充足時應更積極執行安全守勢，仍以小分鐘牌保留高牌');
        scenarios++;
    }

    // 第三階段：4P／5P 一般難度以行動強度調節投入順位，不改變角色策略方向。
    for (const mode of ['4P', '5P']) {
        ctx.GAME_CONFIG.gameMode = mode;

        const highDemon = demon('AI_4P5P_HIGH_' + mode, 3);
        highDemon.initialHandCount = 6;
        const highDemonState = {
            gameMode: mode, roundMarker: 5, sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 8 }, { number: 11 }],
            players: [highDemon, demon('AI_4P5P_HIGH_P2_' + mode, 9), demon('AI_4P5P_HIGH_P3_' + mode, 6),
                { id: 'AI_4P5P_HIGH_SIN_' + mode, type: '時之惡', currentClockPosition: 3, isEjected: false }]
        };
        const highDemonProfile = ctx.getAIActionStrength(highDemon, highDemonState);
        assert.equal(highDemonProfile.situation.level, 'dangerous');
        assert.equal(highDemonProfile.actionStrength, 4);
        assert.equal(ctx.makeAIChoice(highDemon, highDemonState).value, 10,
            mode + ' 時魔高強度應更積極爭取安全守勢所指定的小分鐘牌順位');

        const lowDemon = demon('AI_4P5P_LOW_' + mode, 3);
        lowDemon.initialHandCount = 20;
        const lowDemonState = {
            gameMode: mode, roundMarker: 5, sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 8 }, { number: 11 }],
            players: [lowDemon, demon('AI_4P5P_LOW_P2_' + mode, 9), demon('AI_4P5P_LOW_P3_' + mode, 6),
                { id: 'AI_4P5P_LOW_SIN_' + mode, type: '時之惡', currentClockPosition: 3, isEjected: false }]
        };
        const lowDemonProfile = ctx.getAIActionStrength(lowDemon, lowDemonState);
        assert.equal(lowDemonProfile.situation.level, 'dangerous');
        assert.equal(lowDemonProfile.actionStrength, 2);
        assert.equal(ctx.makeAIChoice(lowDemon, lowDemonState).value, 30,
            mode + ' 時魔低強度應降低投入，仍沿用小分鐘牌守勢方向');

        const highSin = { id: 'AI_4P5P_SIN_HIGH_' + mode, type: '時之惡', currentClockPosition: 2,
            isEjected: false, mana: 0, hand: hand(), initialHandCount: 6 };
        const highSinState = {
            gameMode: mode, roundMarker: 5, sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 8 }, { number: 11 }],
            players: [highSin, demon('AI_4P5P_SIN_D1_' + mode, 8), demon('AI_4P5P_SIN_D2_' + mode, 6),
                { id: 'AI_4P5P_SIN_C_' + mode, type: '受詛者', currentClockPosition: 4, isEjected: false }]
        };
        assert.equal(ctx.getAIActionStrength(highSin, highSinState).actionStrength, 4);
        assert.equal(ctx.makeAIChoice(highSin, highSinState).value, 10,
            mode + ' 時之惡高強度應更積極投入攻擊策略指定的順位');

        const lowSin = { ...highSin, id: 'AI_4P5P_SIN_LOW_' + mode, hand: hand(), initialHandCount: 20 };
        const lowSinState = { ...highSinState, players: [lowSin, ...highSinState.players.slice(1)] };
        assert.equal(ctx.getAIActionStrength(lowSin, lowSinState).actionStrength, 2);
        assert.equal(ctx.makeAIChoice(lowSin, lowSinState).value, 30,
            mode + ' 時之惡低強度應降低投入，但仍維持攻擊策略方向');

        const highCursed = { id: 'AI_4P5P_CURSED_HIGH_' + mode, type: '受詛者', currentClockPosition: 1,
            isEjected: false, mana: 0, hand: hand(), initialHandCount: 6 };
        const highCursedState = {
            gameMode: mode, roundMarker: 5, sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 8 }, { number: 11 }],
            players: [highCursed, demon('AI_4P5P_CURSED_D1_' + mode, 8), demon('AI_4P5P_CURSED_D2_' + mode, 6),
                { id: 'AI_4P5P_CURSED_SIN_' + mode, type: '時之惡', currentClockPosition: 12, isEjected: false }]
        };
        assert.equal(ctx.getAIActionStrength(highCursed, highCursedState).actionStrength, 5);
        assert.equal(ctx.makeAIChoice(highCursed, highCursedState).value, 10,
            mode + ' 受詛者高強度在沒有珍貴卡時應更積極保留資源');

        const lowCursed = { ...highCursed, id: 'AI_4P5P_CURSED_LOW_' + mode, hand: hand(), initialHandCount: 20 };
        const lowCursedState = { ...highCursedState, players: [lowCursed, ...highCursedState.players.slice(1)] };
        assert.equal(ctx.getAIActionStrength(lowCursed, lowCursedState).actionStrength, 3);
        assert.equal(ctx.makeAIChoice(lowCursed, lowCursedState).value, 20,
            mode + ' 受詛者低強度應降低投入，仍維持資源保留方向');
        scenarios++;
    }

    // 第三階段：4P／5P 小時卡挑選以行動強度調節非硬性目標的投入程度。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = demon('AI_HOUR_COMMITMENT_LOW', 3, '時針');
        ai.initialHandCount = 20;
        ai.hand = Array.from({ length: 6 }, () => ({ value: 50 }));
        ai.hourCards = [{ number: 1, ageGroup: '少年', isPrecious: false }];
        const gs = {
            gameMode: '5P', sinTargetingMode: 'default',
            players: [ai, demon('AI_HOUR_COMMITMENT_P2', 9), demon('AI_HOUR_COMMITMENT_P3', 7),
                { id: 'AI_HOUR_COMMITMENT_SIN', type: '時之惡', currentClockPosition: 3, isEjected: false }]
        };
        const drawn = [
            { number: 4, ageGroup: '青年', isPrecious: false },
            { number: 5, ageGroup: '少年', isPrecious: false }
        ];
        const profile = ctx.getAIActionStrength(ai, { ...gs, currentDrawnHourCards: drawn });
        assert.equal(profile.situation.level, 'safe');
        assert.equal(profile.actionStrength, 1,
            '資源不足的進化後時魔在安全處境應採極度保守強度');
        ctx.checkChance = () => false;
        const chosen = ctx.chooseHourCardForAI(gs, ai, drawn);
        ctx.checkChance = () => true;
        assert.equal(chosen.number, 5,
            '低強度時可放棄非硬性時代補齊首選，降低對次要目標的投入');
        scenarios++;
    }

    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = demon('AI_HOUR_COMMITMENT_NORMAL', 3, '時針');
        ai.hourCards = [{ number: 1, ageGroup: '少年', isPrecious: false }];
        const gs = {
            gameMode: '5P', sinTargetingMode: 'default',
            players: [ai, demon('AI_HOUR_COMMITMENT_NORMAL_P2', 9), demon('AI_HOUR_COMMITMENT_NORMAL_P3', 7),
                { id: 'AI_HOUR_COMMITMENT_NORMAL_SIN', type: '時之惡', currentClockPosition: 3, isEjected: false }]
        };
        const drawn = [
            { number: 4, ageGroup: '青年', isPrecious: false },
            { number: 5, ageGroup: '少年', isPrecious: false }
        ];
        assert.equal(ctx.getAIActionStrength(ai, { ...gs, currentDrawnHourCards: drawn }).actionStrength, 3);
        const chosen = ctx.chooseHourCardForAI(gs, ai, drawn);
        assert.equal(chosen.number, 4,
            '均衡強度應維持原本優先補齊不同時代的選牌結果');
        scenarios++;
    }

    // 3P：候選小時卡中，低於其他對手最高位置者應優先，避免成為最高值。
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = demon('AI_HOUR_3P', 4);
        const gs = {
            gameMode: '3P',
            players: [ai, demon('P2_HOUR_3P', 5), demon('P3_HOUR_3P', 8)]
        };
        const drawn = [{ number: 10 }, { number: 7 }];
        const chosen = ctx.chooseHourCardForAI(gs, ai, drawn);
        assert.equal(chosen.number, 7, '3P 挑牌應優先選擇低於對手最高位置的安全牌');
        assert.equal(drawn.length, 1, '挑牌後候選清單應只移除被選中的一張');
        scenarios++;
    }

    // 4P／5P：自身處於最高位置時，應挑選數值最低的小時卡避險。
    for (const mode of ['4P', '5P']) {
        ctx.GAME_CONFIG.gameMode = mode;
        const ai = demon('AI_HOUR_' + mode, 10);
        const gs = {
            gameMode: mode,
            players: [ai, demon('P2_HOUR_' + mode, 8), demon('P3_HOUR_' + mode, 6), { id: 'SIN_HOUR_' + mode, type: '時之惡', currentClockPosition: 5, isEjected: false }]
        };
        const drawn = [{ number: 9 }, { number: 3 }];
        const chosen = ctx.chooseHourCardForAI(gs, ai, drawn);
        assert.equal(chosen.number, 3, mode + ' 最高位置挑牌應選數值最低的小時卡');
        scenarios++;
    }


    // 受罰風險判斷必須與 penalty.js 一致：4P／5P 預設模式納入時魔、受詛者、時之惡；牽引模式排除時之惡本人。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const demon = { id: 'RISK_D', type: '時魔', currentClockPosition: 8, isEjected: false };
        const cursed = { id: 'RISK_C', type: '受詛者', currentClockPosition: 11, isEjected: false };
        const sin = { id: 'RISK_S', type: '時之惡', currentClockPosition: 10, isEjected: false };
        const gs = { gameMode: '5P', sinTargetingMode: 'default', players: [demon, cursed, sin] };
        assert.deepEqual(Array.from(ctx.getAIPenaltyTargets(gs), p => p.id), ['RISK_C'], '預設模式最高位候選必須包括受詛者');
        gs.sinTargetingMode = 'sin';
        sin.currentClockPosition = 12;
        cursed.currentClockPosition = 11;
        demon.currentClockPosition = 2;
        assert.deepEqual(Array.from(ctx.getAIPenaltyTargets(gs), p => p.id), ['RISK_C'], '牽引模式只比較時魔與受詛者');
        gs.sinTargetingMode = 'default';
        sin.currentClockPosition = null;
        assert.deepEqual(Array.from(ctx.getAIPenaltyTargets(gs), p => p.id), ['RISK_C'], '非 3P 模式時之惡不在鐘面時，預設處決仍須命中最高刻度玩家');
        scenarios++;
    }


    // 4P／5P：時魔若只有危險進化牌與安全非進化牌，應先避免本回合受罰。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = demon('AI_SAFE_EVOLUTION', 10);
        ai.roleCard = '幼體';
        ai.hourCards = [
            { number: 1, ageGroup: '少年', isPrecious: true },
            { number: 2, ageGroup: '青年', isPrecious: false }
        ];
        const gs = {
            gameMode: '5P', sinTargetingMode: 'default',
            players: [ai, demon('EVO_P2', 8), demon('EVO_P3', 7), { id: 'EVO_SIN', type: '時之惡', currentClockPosition: 5, isEjected: false }]
        };
        const drawn = [
            { number: 11, ageGroup: '中年', isPrecious: false },
            { number: 3, ageGroup: '少年', isPrecious: false }
        ];
        const chosen = ctx.chooseHourCardForAI(gs, ai, drawn);
        assert.equal(chosen.number, 3, '危急時應選擇不會成為受罰對象的安全牌，而非不安全的進化牌');
        scenarios++;
    }

    // 4P／5P：若進化牌本身安全，仍應保留進化優先級。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = demon('AI_SAFE_EVOLUTION_OK', 10);
        ai.roleCard = '幼體';
        ai.hourCards = [
            { number: 1, ageGroup: '少年', isPrecious: true },
            { number: 2, ageGroup: '青年', isPrecious: false }
        ];
        const gs = {
            gameMode: '5P', sinTargetingMode: 'default',
            players: [ai, demon('EVO_OK_P2', 8), demon('EVO_OK_P3', 6), { id: 'EVO_OK_SIN', type: '時之惡', currentClockPosition: 5, isEjected: false }]
        };
        const drawn = [
            { number: 7, ageGroup: '中年', isPrecious: false },
            { number: 11, ageGroup: '中年', isPrecious: false }
        ];
        const chosen = ctx.chooseHourCardForAI(gs, ai, drawn);
        assert.equal(chosen.number, 7, '安全進化牌應優先於會導致受罰的進化牌');
        scenarios++;
    }


    // 共用四級處境判斷：3P 只比較時魔，並按候選小時卡推演受罰結果。
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = demon('SITUATION_3P', 4);
        const gs = {
            gameMode: '3P',
            currentDrawnHourCards: [{ number: 10 }, { number: 3 }],
            players: [ai, demon('SITUATION_3P_P2', 8), demon('SITUATION_3P_P3', 6)]
        };
        assert.equal(ctx.getAIPlayerSituation(ai, gs).level, 'dangerous',
            '目前安全但存在會令自己成為最高位置的候選牌，應判為危險');
        const safeOnly = { ...gs, currentDrawnHourCards: [{ number: 2 }, { number: 3 }] };
        assert.equal(ctx.getAIPlayerSituation(ai, safeOnly).level, 'safe',
            '目前未受罰且候選牌均安全，應判為安全');
        assert.equal(ctx.getAIPlayerSituation(ai, safeOnly, {
            roleGoalPredicate: card => card.number === 3
        }).level, 'advantage',
        '安全候選牌能推進角色目標時，應判為優勢');
        ai.currentClockPosition = 9;
        assert.equal(ctx.getAIPlayerSituation(ai, gs).level, 'critical',
            '目前已是實際受罰對象，應判為危急');
        scenarios++;
    }

    // 4P 預設模式：候選牌推演必須納入時魔、受詛者與時之惡的實際受罰規則。
    {
        ctx.GAME_CONFIG.gameMode = '4P';
        const ai = demon('SITUATION_4P_D', 6);
        const cursed = { id: 'SITUATION_4P_C', type: '受詛者', currentClockPosition: 8, isEjected: false };
        const sin = { id: 'SITUATION_4P_S', type: '時之惡', currentClockPosition: 4, isEjected: false };
        const gs = {
            gameMode: '4P', sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 9 }],
            players: [ai, cursed, sin, demon('SITUATION_4P_OTHER', 3)]
        };
        assert.equal(ctx.getAIPlayerSituation(ai, gs).level, 'dangerous',
            '4P 預設模式應把受詛者納入最高位置比較');
        ai.currentClockPosition = 8;
        assert.equal(ctx.getAIPlayerSituation(ai, gs).level, 'critical',
            '4P 預設模式並列最高亦屬危急');
        scenarios++;
    }

    // 惡之牽引：只比較時魔與受詛者，並按距離時之惡的規則推演。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = demon('SITUATION_PULL_D', 2);
        const cursed = { id: 'SITUATION_PULL_C', type: '受詛者', currentClockPosition: 7, isEjected: false };
        const sin = { id: 'SITUATION_PULL_S', type: '時之惡', currentClockPosition: 6, isEjected: false };
        const gs = {
            gameMode: '5P', sinTargetingMode: 'sin',
            currentDrawnHourCards: [{ number: 5 }, { number: 1 }],
            players: [ai, cursed, sin, demon('SITUATION_PULL_OTHER', 11)]
        };
        assert.equal(ctx.getAIPlayerSituation(ai, gs).level, 'dangerous',
            '牽引模式應按與時之惡的距離判斷候選牌風險');
        assert.equal(ctx.getAIPlayerSituation(ai, { ...gs, currentDrawnHourCards: [{ number: 1 }] }).level, 'safe',
            '牽引模式下遠離時之惡的候選位置應視為安全');
        scenarios++;
    }

    // PURE：以全體玩家最高位置規則判斷，不套用時魔／受詛者角色篩選。
    {
        ctx.GAME_CONFIG.gameMode = 'PURE_3P';
        const ai = { id: 'SITUATION_PURE', type: 'pure', currentClockPosition: 4, isEjected: false };
        const gs = {
            gameMode: 'PURE_3P',
            currentDrawnHourCards: [{ number: 8 }],
            players: [ai, { id: 'SITUATION_PURE_P2', type: 'pure', currentClockPosition: 7, isEjected: false }]
        };
        assert.equal(ctx.getAIPlayerSituation(ai, gs).level, 'dangerous',
            'PURE 模式候選牌應按全體最高位置規則推演');
        ai.currentClockPosition = 8;
        assert.equal(ctx.getAIPlayerSituation(ai, gs).level, 'critical',
            'PURE 模式目前最高位置應判為危急');
        scenarios++;
    }


    // 第二階段：資源係數 R = Q × S，驗證手牌數量與強度乘算。
    {
        const resourcePlayer = {
            initialHandCount: 8,
            hand: [50, 40, 20, 1].map(value => ({ value }))
        };
        assert.equal(ctx.getMinuteHandStrengthScore(resourcePlayer), 62.5,
            '手牌平均強度應按四個既定數值區間計算');
        assert.equal(ctx.getAIResourceCoefficient(resourcePlayer), 0.3125,
            '資源係數應為 (4/8) × 0.625');
        resourcePlayer.hand = [50, 50, 50].map(value => ({ value }));
        resourcePlayer.initialHandCount = 10;
        assert.equal(ctx.getAIResourceCoefficient(resourcePlayer), 0.3,
            'R < 0.35 應正確反映資源不足');
        resourcePlayer.hand = Array.from({ length: 7 }, () => ({ value: 50 }));
        resourcePlayer.initialHandCount = 20;
        assert.equal(ctx.getAIResourceCoefficient(resourcePlayer), 0.35,
            'R = 0.35 屬資源一般，不應判為不足');
        resourcePlayer.hand = Array.from({ length: 13 }, () => ({ value: 50 }));
        assert.equal(ctx.getAIResourceCoefficient(resourcePlayer), 0.65,
            'R = 0.65 屬資源一般，不應判為充足');
        resourcePlayer.hand = Array.from({ length: 14 }, () => ({ value: 50 }));
        assert.equal(ctx.getAIResourceCoefficient(resourcePlayer), 0.7,
            'R > 0.65 應正確反映資源充足');
        scenarios++;
    }

    // 第二階段：五類角色在四級處境下的基礎行動強度。
    {
        const cases = [
            [{ type: 'pure' }, [5, 3, 2, 3]],
            [{ type: '時之惡' }, [5, 3, 3, 5]],
            [{ type: '受詛者' }, [5, 3, 4, 5]],
            [{ type: '時魔', roleCard: '幼體' }, [5, 3, 3, 4]],
            [{ type: '時魔', roleCard: '秒針' }, [5, 3, 2, 2]]
        ];
        const levels = ['critical', 'dangerous', 'safe', 'advantage'];
        for (const [player, expected] of cases) {
            for (let i = 0; i < levels.length; i++) {
                assert.equal(ctx.getAIBaseActionStrength(player, levels[i]), expected[i],
                    player.type + '/' + (player.roleCard || '') + ' 的 ' + levels[i] + ' 基礎強度錯誤');
            }
        }
        scenarios++;
    }

    // 第二階段：資源調整限制於 1–5，且危急時固定維持 5。
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = demon('ACTION_RESOURCE_LOW', 4, '幼體');
        ai.initialHandCount = 20;
        ai.hand = Array.from({ length: 3 }, () => ({ value: 50 }));
        const safeState = {
            gameMode: '3P',
            currentDrawnHourCards: [{ number: 2 }],
            players: [ai, demon('ACTION_RESOURCE_P2', 8), demon('ACTION_RESOURCE_P3', 6)]
        };
        const low = ctx.getAIActionStrength(ai, safeState);
        assert.equal(low.situation.level, 'safe');
        assert.equal(low.baseStrength, 3);
        assert.equal(low.resourceAdjustment, -1);
        assert.equal(low.actionStrength, 2);

        ai.currentClockPosition = 9;
        const critical = ctx.getAIActionStrength(ai, safeState);
        assert.equal(critical.situation.level, 'critical');
        assert.equal(critical.resourceAdjustment, 0);
        assert.equal(critical.actionStrength, 5,
            '危急時即使資源係數不足，行動強度仍必須維持 5');
        assert.equal(critical.actionLabel, '極度積極');
        scenarios++;
    }

    // 第二階段：角色目標只用於判斷「優勢」，不改變候選卡或遊戲狀態。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const cursed = {
            id: 'GOAL_CURSED', type: '受詛者', currentClockPosition: 1,
            isEjected: false, hand: [], hourCards: []
        };
        const demonPlayer = demon('GOAL_CURSED_D', 8);
        const sin = { id: 'GOAL_CURSED_SIN', type: '時之惡', currentClockPosition: 12, isEjected: false };
        const preciousState = {
            gameMode: '5P', sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 2, isPrecious: true }],
            players: [cursed, demonPlayer, sin]
        };
        assert.equal(ctx.getAIPlayerSituation(cursed, preciousState).level, 'advantage',
            '受詛者取得安全珍貴卡應分類為優勢');

        const young = demon('GOAL_YOUNG', 3, '幼體');
        young.hourCards = [{ number: 1, ageGroup: '少年', isPrecious: false }];
        const evolutionState = {
            gameMode: '5P', sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 2, ageGroup: '青年', isPrecious: false }],
            players: [young, demon('GOAL_YOUNG_P2', 8), sin]
        };
        assert.equal(ctx.getAIPlayerSituation(young, evolutionState).level, 'advantage',
            '幼體時魔取得能推進進化條件的安全小時卡應分類為優勢');

        const sinPlayer = { id: 'GOAL_SIN', type: '時之惡', currentClockPosition: 2, isEjected: false };
        const sinTargetState = {
            gameMode: '5P', sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 1, isPrecious: false }],
            players: [sinPlayer, demon('GOAL_SIN_D', 8), { id: 'GOAL_SIN_C', type: '受詛者', currentClockPosition: 4, isEjected: false }]
        };
        assert.equal(ctx.getAIPlayerSituation(sinPlayer, sinTargetState).level, 'advantage',
            '時之惡取得安全位置並使其他合資格角色承受懲罰時應分類為優勢');
        scenarios++;
    }

    // 審查回歸測試：
    // 1. 已進化時魔與非時魔不可誤觸進化短路；2. 低行動強度小手牌不跨過中位數反轉方向；
    // 3. critical 處境仍應正確分類候選安全／危險卡；4. 時之惡在惡之牽引回合挑選能命中時魔之小時卡。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        ctx.checkChance = () => true;

        // 1a. 已進化時魔（時針）持有滿足進化配方之小時卡時，makeAIChoice 不應誤觸 canEvolveSafely 而搶大牌
        const evolved = demon('REV_EVOLVED_BID', 3, '時針');
        evolved.hand = [10, 20, 30, 40, 50, 60].map(v => ({ value: v }));
        evolved.initialHandCount = 6;
        evolved.hourCards = [
            { number: 1, ageGroup: '少年', isPrecious: true },
            { number: 2, ageGroup: '青年', isPrecious: false },
            { number: 3, ageGroup: '中年', isPrecious: false }
        ];
        const evolvedState = {
            gameMode: '5P', roundMarker: 6, sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 7, isPrecious: false }, { number: 11, isPrecious: false }],
            players: [evolved, demon('REV_EVOLVED_P2', 9), demon('REV_EVOLVED_P3', 6),
                { id: 'REV_EVOLVED_SIN', type: '時之惡', currentClockPosition: 2, isEjected: false }]
        };
        const evolvedPlayed = ctx.makeAIChoice(evolved, evolvedState);
        assert.ok(evolvedPlayed.value <= 30,
            `已進化時魔在安全位面對高數值小時卡應維持守勢出小牌，不得誤觸進化搶大牌，實際出牌=${evolvedPlayed.value}`);

        // 1b. 非時魔（受詛者）即使持有滿足進化配方之小時卡，chooseHourCardForAI 也不得誤觸進化短路而跳過珍貴卡
        const cursedWithEvoCards = {
            id: 'REV_CURSED_HOUR', type: '受詛者', roleCard: '受詛者',
            currentClockPosition: 2, isEjected: false, mana: 3,
            hand: [{ value: 50 }, { value: 60 }], initialHandCount: 6,
            hourCards: [
                { number: 1, ageGroup: '少年', isPrecious: true },
                { number: 2, ageGroup: '青年', isPrecious: false },
                { number: 3, ageGroup: '中年', isPrecious: false }
            ]
        };
        const cursedHourState = {
            gameMode: '5P', sinTargetingMode: 'default',
            players: [cursedWithEvoCards, demon('REV_CURSED_D', 9),
                { id: 'REV_CURSED_SIN', type: '時之惡', currentClockPosition: 10, isEjected: false }]
        };
        const cursedDrawn = [
            { number: 8, ageGroup: '少年', isPrecious: false },
            { number: 4, ageGroup: '青年', isPrecious: true }
        ];
        const cursedChosen = ctx.chooseHourCardForAI(cursedHourState, cursedWithEvoCards, cursedDrawn);
        assert.equal(cursedChosen.number, 4,
            '受詛者不得因手牌滿足時魔進化配方而短路選走第 1 張非珍貴卡');

        // 2. 低行動強度 (actionStrength=1) 搭配少量手牌 (4張) 時，小牌守勢不得跨過中位數反轉出最大牌
        const lowSmallHand = demon('REV_MIDPOINT_CAP', 3, '時針');
        lowSmallHand.hand = [10, 20, 30, 40].map(v => ({ value: v }));
        lowSmallHand.initialHandCount = 13;
        const lowSmallState = {
            gameMode: '3P', roundMarker: 9, sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 5 }, { number: 6 }],
            players: [lowSmallHand, demon('REV_MIDPOINT_P2', 8), demon('REV_MIDPOINT_P3', 7)]
        };
        const lowSmallProfile = ctx.getAIActionStrength(lowSmallHand, lowSmallState);
        assert.equal(lowSmallProfile.actionStrength, 1);
        const lowSmallPlayed = ctx.makeAIChoice(lowSmallHand, lowSmallState);
        assert.ok(lowSmallPlayed.value <= 20,
            `低強度在 4 張手牌安全巡航時應停在下半區中位數 (<=20)，不得反轉出大牌，實際出牌=${lowSmallPlayed.value}`);

        // 3. critical 處境仍應正確分類安全與危險候選小時卡
        const critDemon = demon('REV_CRIT_CLASSIFY', 10);
        const critState = {
            gameMode: '5P', sinTargetingMode: 'default',
            currentDrawnHourCards: [{ number: 3 }, { number: 12 }],
            players: [critDemon, demon('REV_CRIT_P2', 7),
                { id: 'REV_CRIT_SIN', type: '時之惡', currentClockPosition: 4, isEjected: false }]
        };
        const critSit = ctx.getAIPlayerSituation(critDemon, critState);
        assert.equal(critSit.level, 'critical');
        assert.deepEqual(Array.from(critSit.safeCandidateCards, c => c.number), [3],
            'critical 處境仍須正確識別安全候選小時卡');
        assert.deepEqual(Array.from(critSit.dangerousCandidateCards, c => c.number), [12],
            'critical 處境仍須正確識別危險候選小時卡');

        // 4. 時之惡於惡之牽引模式挑小時卡，應選擇靠近時魔以命中懲罰的牌，而非遠離自己舊位置
        const sinHunter = {
            id: 'REV_SIN_HUNT', type: '時之惡', roleCard: '時之惡',
            currentClockPosition: 10, isEjected: false, mana: 2,
            hand: [{ value: 50 }], initialHandCount: 6, hourCards: []
        };
        const sinHuntState = {
            gameMode: '5P', sinTargetingMode: 'sin',
            players: [sinHunter, demon('REV_SIN_D1', 11),
                { id: 'REV_SIN_C1', type: '受詛者', currentClockPosition: 4, isEjected: false }]
        };
        const sinDrawn = [
            { number: 4, isPrecious: false }, // 離舊位 10 最遠 (dist 6)，只命中受詛者
            { number: 11, isPrecious: false } // 就在時魔同格 (dist 0)，精準命中時魔
        ];
        const sinChosen = ctx.chooseHourCardForAI(sinHuntState, sinHunter, sinDrawn);
        assert.equal(sinChosen.number, 11,
            '時之惡在惡之牽引回合應挑選能命中時魔的小時卡，而非遠離自己舊位置');
        scenarios++;
    }

    // 第三階段：3P／PURE 小時卡挑選的行動強度，只能在最低風險層級內調節投入。
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        ctx.checkChance = () => false;
        const lowCommitment = {
            id: 'HOUR3P_LOW_COMMITMENT', type: '時魔', roleCard: '時針',
            currentClockPosition: 4, isEjected: false, mana: 0,
            hand: [{ value: 1 }, { value: 5 }], initialHandCount: 12
        };
        const lowState = {
            gameMode: '3P',
            players: [lowCommitment,
                { id: 'HOUR3P_LOW_P2', type: '時魔', currentClockPosition: 8, isEjected: false },
                { id: 'HOUR3P_LOW_P3', type: '時魔', currentClockPosition: 7, isEjected: false }]
        };
        const lowProfile = ctx.getAIActionStrength(lowCommitment, lowState, {
            candidateHourCards: [{ number: 2 }, { number: 3 }, { number: 10 }]
        });
        assert.equal(lowProfile.actionStrength, 2,
            '候選包含危險卡時屬危險處境，進化後時魔低資源強度應由 3 調整為 2');
        const lowDrawn = [{ number: 2 }, { number: 3 }, { number: 10 }];
        const lowChosen = ctx.chooseHourCardForAI3P(lowState, lowCommitment, lowDrawn);
        assert.equal(lowChosen.number, 3,
            '低強度可在同為最低風險的候選中改選次佳牌，但不可選擇更高風險的 10');

        ctx.GAME_CONFIG.gameMode = 'PURE_3P';
        const pureLow = {
            id: 'HOUR_PURE_LOW', type: 'pure',
            currentClockPosition: 4, isEjected: false, mana: 0,
            hand: [{ value: 1 }, { value: 5 }], initialHandCount: 12
        };
        const pureState = {
            gameMode: 'PURE_3P',
            players: [pureLow,
                { id: 'HOUR_PURE_P2', type: 'pure', currentClockPosition: 8, isEjected: false },
                { id: 'HOUR_PURE_P3', type: 'pure', currentClockPosition: 7, isEjected: false }]
        };
        const pureDrawn = [{ number: 2 }, { number: 3 }, { number: 10 }];
        const pureChosen = ctx.chooseHourCardForAI3P(pureState, pureLow, pureDrawn);
        assert.equal(pureChosen.number, 3,
            'PURE 低強度只能在最低風險候選內降低對首選的投入，不可跨越風險層級');

        // 資源一般時行動強度為 3，必須沿用原本最低風險且數值最小的首選。
        ctx.GAME_CONFIG.gameMode = '3P';
        let chanceCalls = 0;
        ctx.checkChance = () => { chanceCalls++; return false; };
        const balanced = {
            id: 'HOUR3P_BALANCED', type: '時魔', roleCard: '幼體',
            currentClockPosition: 4, isEjected: false, mana: 0,
            hand: Array.from({ length: 5 }, () => ({ value: 20 })),
            initialHandCount: 7
        };
        const balancedState = {
            gameMode: '3P',
            players: [balanced,
                { id: 'HOUR3P_BAL_P2', type: '時魔', currentClockPosition: 8, isEjected: false },
                { id: 'HOUR3P_BAL_P3', type: '時魔', currentClockPosition: 7, isEjected: false }]
        };
        const balancedProfile = ctx.getAIActionStrength(balanced, balancedState, {
            candidateHourCards: [{ number: 2 }, { number: 3 }, { number: 10 }]
        });
        assert.equal(balancedProfile.actionStrength, 3);
        const balancedDrawn = [{ number: 2 }, { number: 3 }, { number: 10 }];
        const balancedChosen = ctx.chooseHourCardForAI3P(balancedState, balanced, balancedDrawn);
        assert.equal(balancedChosen.number, 2,
            '行動強度 3 應維持原本最低風險候選中的最小數值首選');
        assert.equal(chanceCalls, 0, '行動強度 3 不應額外呼叫低投入機率判斷');
        scenarios++;
    }

    // 天使專用小時卡挑選：同格守護優先於時代補齊與滿 MP 珍貴卡；MP 缺口時辨識珍貴回能；不為一般受罰站高刻度
    {
        ctx.GAME_CONFIG.gameMode = '5P_ANGEL';
        const angel = {
            id: 'ANGEL_HOUR', type: '天使', roleCard: '天使',
            gearCards: 4, roundStartGearCards: 4, mana: 8, // MP 已滿 (8/8)
            currentClockPosition: 3, isEjected: false,
            hourCards: [{ number: 1, ageGroup: '少年', isPrecious: false }]
        };
        const sm1 = { id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', gearCards: 1, currentClockPosition: 9, isEjected: false };
        const sin = { id: 'sin', type: '時之惡', currentClockPosition: 12, isEjected: false };
        const gs = { gameMode: '5P_ANGEL', roundMarker: 4, players: [angel, sm1, sin] };

        // MP 已滿時，有同格隊友的 9 號普通卡應優先於無隊友的 4 號珍貴卡（且不受時代補齊干擾）
        const pick1 = ctx.chooseHourCardForAI(gs, angel, [
            { number: 4, ageGroup: '青年', isPrecious: true },
            { number: 9, ageGroup: '少年', isPrecious: false }
        ]);
        assert.equal(pick1.number, 9, '天使 MP 已滿時應優先選擇有隊友站立的同格小時卡 (9) 創造守護機會');

        // 無隊友格且 MP 缺口大 (mana=2 / cap=8) 時，應選珍貴卡回能
        sm1.currentClockPosition = 1;
        angel.mana = 2;
        const pick2 = ctx.chooseHourCardForAI(gs, angel, [
            { number: 3, ageGroup: '少年', isPrecious: false },
            { number: 6, ageGroup: '青年', isPrecious: true }
        ]);
        assert.equal(pick2.number, 6, '天使 MP 缺口明顯時應辨識珍貴小時卡回能價值');

        // 無隊友格且無珍貴卡時，不應為一般受罰去搶高刻度 12（一般受罰只扣 MP 不得分）
        const pick3 = ctx.chooseHourCardForAI(gs, angel, [
            { number: 2, ageGroup: '少年', isPrecious: false },
            { number: 12, ageGroup: '死亡', isPrecious: false }
        ]);
        assert.equal(pick3.number, 2, '天使不應追求一般受罰而挑選 12 號高刻度');
        scenarios++;
    }

    // 天使專用分鐘卡出牌：無同格小時卡但可順時針飛翔貼近隊友時，應主動出最小牌爭取最後位飛翔
    {
        ctx.GAME_CONFIG.gameMode = '5P_ANGEL';
        ctx.checkChance = () => true;
        const angel = {
            id: 'ANGEL_BID', type: '天使', roleCard: '天使',
            gearCards: 4, roundStartGearCards: 4, mana: 8,
            currentClockPosition: 6, angelAwakening: null, isEjected: false,
            hand: [5, 18, 32, 47, 58].map(v => ({ value: v })), initialHandCount: 5
        };
        const sm1 = { id: 'SM_1', type: '時魔', gearCards: 1, currentClockPosition: 7, isEjected: false };
        const gs = {
            gameMode: '5P_ANGEL', roundMarker: 5, abilityMarker: false,
            clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [{ number: i + 1 }] })),
            currentDrawnHourCards: [{ number: 2, isPrecious: false }, { number: 10, isPrecious: false }],
            players: [angel, sm1]
        };
        const played = ctx.makeAIChoice(angel, gs);
        assert.equal(played.value, 5, '天使場上無同格目標但順時針飛翔可落到隊友格 7 時，應打最小牌爭最後位飛翔');
        scenarios++;
    }

    // 明牌資訊互動與暗標不洩漏：受詛者依天使明牌精準壓牌；時之惡見天使低明牌截斷最後位；暗標時 angelRevealedBid=null 不洩漏
    {
        ctx.GAME_CONFIG.gameMode = '5P_ANGEL';
        ctx.checkChance = () => true;

        // 受詛者搶珍貴卡：天使明牌 40 → 受詛者精準用 42 壓過，不必浪費 59
        const cursed = {
            id: 'SCZ_OPEN', type: '受詛者', roleCard: '受詛者',
            currentClockPosition: 1, isEjected: false, mana: 3,
            hand: [12, 25, 42, 59].map(v => ({ value: v })), initialHandCount: 4
        };
        const gsOpen = {
            gameMode: '5P_ANGEL', roundMarker: 5, sinTargetingMode: 'default',
            angelRevealedBid: { playerId: 'ANGEL', value: 40 },
            currentDrawnHourCards: [{ number: 3, isPrecious: true }, { number: 9, isPrecious: false }],
            players: [cursed, { id: 'ANGEL', type: '天使', currentClockPosition: 6, isEjected: false }]
        };
        const sczPlayed = ctx.makeAIChoice(cursed, gsOpen);
        assert.equal(sczPlayed.value, 42, '受詛者看見天使明牌 40 時應精準出 42 壓牌而非浪費 59');

        // 暗標時 angelRevealedBid 為 null：受詛者仍按原本高牌邏輯搶珍貴卡（不讀任何天使牌值）
        const cursedSecret = {
            id: 'SCZ_SECRET', type: '受詛者', roleCard: '受詛者',
            currentClockPosition: 1, isEjected: false, mana: 3,
            hand: [12, 25, 42, 59].map(v => ({ value: v })), initialHandCount: 4
        };
        const gsSecret = {
            ...gsOpen,
            angelRevealedBid: null,
            players: [cursedSecret, { id: 'ANGEL', type: '天使', currentClockPosition: 6, isEjected: false }]
        };
        const sczSecretPlayed = ctx.makeAIChoice(cursedSecret, gsSecret);
        assert.equal(sczSecretPlayed.value, 59, '天使暗標時 angelRevealedBid 為 null，受詛者不應讀到天使數值');

        // 時之惡看見天使亮極低明牌 (10) 欲爭最後位飛翔，且場上有危險大牌讓時之惡不急搶時，應出更小牌 (4) 截斷最後位
        const sin = {
            id: 'SIN_OPEN', type: '時之惡', roleCard: '時之惡',
            currentClockPosition: 3, isEjected: false, mana: 4,
            hand: [4, 15, 30, 50].map(v => ({ value: v })), initialHandCount: 4
        };
        const gsSinOpen = {
            gameMode: '5P_ANGEL', roundMarker: 6, sinTargetingMode: 'default',
            angelRevealedBid: { playerId: 'ANGEL', value: 10 },
            currentDrawnHourCards: [{ number: 9, isPrecious: false }, { number: 11, isPrecious: false }],
            players: [sin, { id: 'SM_1', type: '時魔', currentClockPosition: 8, isEjected: false }, { id: 'ANGEL', type: '天使', currentClockPosition: 6, isEjected: false }]
        };
        const sinPlayed = ctx.makeAIChoice(sin, gsSinOpen);
        assert.equal(sinPlayed.value, 4, '時之惡看見天使亮低明牌 10 時應以更小牌 4 截斷其最後位飛翔');
        scenarios++;
    }

    // 項目 13｜秒針 AI 翻牌二選一：僅 1 張安全小時卡時須搶第 1 名；2 張皆安全時小牌保送第 2 名省大牌；必輸時認賠保大牌
    {
        const gameCtx = {
            window: {
                appLogger: { log: () => {}, warn: () => {}, error: () => {} },
                AutoNextRoundTimer: { start: () => {}, stop: () => {}, pause: () => {}, resume: () => {} },
                updateUI: () => {},
                renderGameOverPanel: () => {}
            },
            document: {
                getElementById: () => ({ disabled: false, textContent: '', classList: { add: () => {}, remove: () => {} }, style: {} }),
                querySelector: () => null,
                querySelectorAll: () => []
            },
            console: { log: () => {}, warn: () => {}, error: console.error },
            setTimeout: () => 1,
            clearTimeout: () => {},
            appLogger: { log: () => {}, warn: () => {}, error: () => {} },
            updateUI: () => {},
            renderGameOverPanel: () => {}
        };
        gameCtx.window.window = gameCtx.window;
        vm.createContext(gameCtx);
        for (const rel of ['js/core/config.js', 'js/core/logger.js', 'js/core/abilities.js', 'js/core/game_setup.js', 'js/core/ai_engine.js', 'js/core/penalty.js', 'js/core/game.js']) {
            vm.runInContext(readProjectFile(rel), gameCtx);
        }
        gameCtx.GAME_CONFIG.aiDifficulty = 'normal';
        gameCtx.GAME_CONFIG.enableAbilities = true;
        gameCtx.setHumanPlayerId('HUMAN');

        const runSecondHandFinal = ({ drawnCards, otherBids, secOptions }) => {
            const sec = { id: 'SEC_AI', name: '秒針', type: '時魔', roleCard: '秒針', currentClockPosition: 10, gearCards: 3, mana: 2, isEjected: false, hand: [], hourCards: [] };
            const p1 = { id: 'P1', name: '對手1', type: '時魔', roleCard: '時針', currentClockPosition: 8, gearCards: 3, mana: 2, isEjected: false, hand: [], hourCards: [] };
            const p2 = { id: 'P2', name: '對手2', type: '受詛者', roleCard: '受詛者', currentClockPosition: 5, gearCards: 3, mana: 2, isEjected: false, hand: [], hourCards: [] };
            const sin = { id: 'SIN', name: '時之惡', type: '時之惡', roleCard: '時之惡', currentClockPosition: 4, gearCards: 3, mana: 2, isEjected: false, hand: [], hourCards: [] };
            const gs = {
                gameMode: '5P', gameRound: 1, roundMarker: 4, abilityMarker: false, sinTargetingMode: 'default',
                currentDrawnHourCards: drawnCards,
                clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
                minuteDiscard: [],
                playedMinuteCardsHistory: [],
                players: [sec, p1, p2, sin]
            };
            const choices = [
                { playerId: 'SEC_AI', playerName: '秒針', card: { type: 'seconds_pending', options: secOptions.map(v => ({ value: v, gear: 0 })) }, roleType: '時魔' },
                { playerId: 'P1', playerName: '對手1', card: { value: otherBids[0], gear: 0 }, roleType: '時魔' },
                { playerId: 'P2', playerName: '對手2', card: { value: otherBids[1], gear: 0 }, roleType: '受詛者' },
                { playerId: 'SIN', playerName: '時之惡', card: { value: otherBids[2], gear: 0 }, roleType: '時之惡' }
            ];
            gameCtx.resolveMinuteCardSelection(gs, choices);
            return choices.find(c => c.playerId === 'SEC_AI')?.card?.value;
        };

        // 情境 A：場上僅 1 張安全卡 (3)，另 1 張為受罰危險卡 (11)；對手最高 45、次高 20，秒針手握 [30, 52]
        // 30 雖可拿第 2 名，但唯一安全卡會被第 1 名挑走，必須出 52 搶第 1 名！
        const pickedFirst = runSecondHandFinal({
            drawnCards: [{ number: 3, isPrecious: false }, { number: 11, isPrecious: false }],
            otherBids: [45, 20, 10],
            secOptions: [30, 52]
        });
        assert.equal(pickedFirst, 52, '場上僅 1 張安全小時卡時，秒針應出大牌 52 搶第 1 名，而非出 30 只拿第 2 名');

        // 情境 B：場上 2 張皆安全 (2, 4)；對手最高 45、次高 20，秒針手握 [30, 52] → 出 30 保送第 2 名並省下 52
        const pickedSave = runSecondHandFinal({
            drawnCards: [{ number: 2, isPrecious: false }, { number: 4, isPrecious: false }],
            otherBids: [45, 20, 10],
            secOptions: [30, 52]
        });
        assert.equal(pickedSave, 30, '場上兩張皆安全且小牌 30 已能保送第 2 名時，應省下大牌 52');

        // 情境 C：場上兩張皆安全，但對手前兩高為 [58, 55]，秒針手握 [15, 50] 連大牌也進不了前 2 名 → 認賠出 15 保留 50
        const pickedFold = runSecondHandFinal({
            drawnCards: [{ number: 2, isPrecious: false }, { number: 4, isPrecious: false }],
            otherBids: [58, 55, 10],
            secOptions: [15, 50]
        });
        assert.equal(pickedFold, 15, '即使出大牌 50 也進不了前 2 名時，秒針應出 15 認賠保留大牌');
        scenarios++;
    }

    // 幼體時魔 AI 進化條件判定必須包含「幼年」時代（1~5 號卡）
    {
        const young = {
            id: 'SM_YOUNG_CHILD_AGE',
            type: '時魔',
            roleCard: '時魔幼體 1',
            hourCards: [
                { number: 6, ageGroup: '少年', isPrecious: true },
                { number: 7, ageGroup: '青年', isPrecious: false }
            ]
        };
        assert.equal(
            ctx.isTimeDemonEvolutionTargetCard(young, { number: 6, ageGroup: '幼年', isPrecious: false }),
            true,
            '幼體持有少年／青年時代時，幼年時代小時卡必須視為可推進 3 時代進化條件'
        );
        const youngHasChild = {
            id: 'SM_YOUNG_HAS_CHILD',
            type: '時魔',
            roleCard: '時魔幼體 1',
            hourCards: [
                { number: 2, ageGroup: '幼年', isPrecious: false }
            ]
        };
        assert.equal(
            ctx.isTimeDemonEvolutionTargetCard(youngHasChild, { number: 2, ageGroup: '幼年', isPrecious: false }),
            false,
            '重複幼年時代與重複數字且非珍貴卡不應誤判為推進進化'
        );
        scenarios++;
    }

    return `${scenarios} 個固定情境通過：3P 毒牌避讓／逃生／安全巡航、4P／5P 逃生與資源保留、秒針翻牌二選一、5P_ANGEL 天使策略與明牌互動，以及各模式小時卡風險選擇`;
}
