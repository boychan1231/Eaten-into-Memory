import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readProjectFile } from './utils.js';

export function stage9AbilityAiTest() {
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
        window: windowMock, document: documentMock,
        console: { log: () => {}, warn: () => {}, error: console.error },
        setTimeout: () => 1, clearTimeout: () => {},
        appLogger: windowMock.appLogger, updateUI: () => {}, renderGameOverPanel: () => {}
    };
    vm.createContext(ctx);
    for (const rel of ['js/core/config.js', 'js/core/logger.js', 'js/core/abilities.js', 'js/core/game_setup.js', 'js/core/ai_engine.js']) {
        vm.runInContext(readProjectFile(rel), ctx);
    }
    ctx.setHumanPlayerId('HUMAN');
    ctx.checkChance = () => true;
    ctx.GAME_CONFIG.enableAbilities = true;
    ctx.GAME_CONFIG.aiDifficulty = 'normal';
    ctx.GAME_CONFIG.testMode = false;
    ctx.GAME_CONFIG.tutorialMode = false;

    const clockFace = positions => Array.from({ length: 12 }, (_, i) => ({
        position: i + 1,
        cards: positions.includes(i + 1) ? [{ type: 'hour', number: i + 1 }] : []
    }));

    // 5P minute hand: flat 2 MP even when occupied, and cannot skip over an empty spot.
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = { id: 'MIN5', type: '時魔', roleCard: '分針', currentClockPosition: 4, mana: 1, isEjected: false };
        const occupied = { id: 'OCC5', type: '時魔', currentClockPosition: 5, isEjected: false };
        const gs = { gameMode: '5P', players: [ai, occupied, { id: 'P3' }, { id: 'P4' }, { id: 'P5' }], clockFace: clockFace([5, 6, 7, 8, 9]) };
        assert.equal(ctx.getMinuteHandJumpCost(gs, ai, 5).totalCost, 2);
        assert.equal(ctx.activateMinuteHandAbility(gs, ai.id, 'cw'), false);
        assert.equal(ai.currentClockPosition, 4);
        ai.mana = 2;
        assert.equal(ctx.activateMinuteHandAbility(gs, ai.id, 'cw'), true);
        assert.equal(ai.currentClockPosition, 5);
        assert.equal(ai.mana, 0);

        // Non-adjacent spot (9 -> ccw when 8 is empty and 7 has a card) must be unreachable.
        ai.currentClockPosition = 9;
        ai.mana = 2;
        gs.clockFace = clockFace([7, 10]);
        assert.equal(ctx.findMinuteHandTargetPosition(gs, 9, 'ccw'), null);
        assert.equal(ctx.activateMinuteHandAbility(gs, ai.id, 'ccw'), false);
        assert.equal(ai.currentClockPosition, 9);
    }

    // 3P minute hand: flat 2 MP even when occupied (no 3P surcharge, no occupied surcharge).
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = { id: 'MIN3', type: '時魔', roleCard: '分針', currentClockPosition: 4, mana: 1, isEjected: false };
        const occupied = { id: 'OCC3', type: '時魔', currentClockPosition: 5, isEjected: false };
        const gs = { gameMode: '3P', players: [ai, occupied, { id: 'P3', type: '時魔', currentClockPosition: 2, isEjected: false }], clockFace: clockFace([5, 6, 7]) };
        assert.equal(ctx.getMinuteHandJumpCost(gs, ai, 5).totalCost, 2);
        assert.equal(ctx.activateMinuteHandAbility(gs, ai.id, 'cw'), false);
        ai.mana = 2;
        assert.equal(ctx.activateMinuteHandAbility(gs, ai.id, 'cw'), true);
        assert.equal(ai.currentClockPosition, 5);
        assert.equal(ai.mana, 0);
    }

    // 3P hour-hand AI moves two dangerous top cards, paying 1 MP then 2 MP.
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = { id: 'HOUR3', type: '時魔', roleCard: '時針', isEjected: false, currentClockPosition: null, mana: 3, hourHandMoveCount: 0, specialAbilityUsed: false };
        const gs = { gameMode: '3P', abilityMarker: false, players: [ai, { id: 'HUMAN', type: '時魔', isEjected: false }], hourDeck: [{ number: 2 }, { number: 4 }, { number: 10 }, { number: 12 }] };
        ctx.hourHandPreMinuteAI(gs);
        assert.equal(ai.hourHandMoveCount, 2);
        assert.equal(ai.mana, 0);
        assert.equal(ai.specialAbilityUsed, true);
        assert.equal(gs.hourDeck[0].number, 10);
    }

    // 時之惡 AI：手牌搶拍力不足或牽引只會命中受詛者時，不應浪費 MP 發動牽引吞噬。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const sin = { id: 'SIN_TARGET_AI', type: '時之惡', isEjected: false, currentClockPosition: null, mana: 2, hand: [{ value: 10 }, { value: 12 }], specialAbilityUsed: false };
        const demon = { id: 'SIN_TARGET_D', type: '時魔', isEjected: false, currentClockPosition: 11, gearCards: 3 };
        const cursed = { id: 'SIN_TARGET_C', type: '受詛者', isEjected: false, currentClockPosition: 4, gearCards: 3 };
        const gs = { gameMode: '5P', sinTargetingMode: 'default', currentDrawnHourCards: [{ number: 5 }, { number: 4 }], players: [sin, demon, cursed] };
        ctx.activateSinTargetingAbility(gs);
        assert.equal(gs.sinTargetingMode, 'default');
        assert.equal(sin.mana, 2);
    }

    // 時之惡 AI：持有高牌且抽出的小時卡靠近時魔（且預設處決未命中時魔）時，應發動牽引吞噬並記錄消耗。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const sin = { id: 'SIN_PULL_GOOD', type: '時之惡', isEjected: false, currentClockPosition: null, mana: 2, hand: [{ value: 55 }, { value: 48 }], specialAbilityUsed: false };
        const demon = { id: 'SIN_PULL_D', type: '時魔', isEjected: false, currentClockPosition: 5, gearCards: 0 };
        const cursed = { id: 'SIN_PULL_C', type: '受詛者', isEjected: false, currentClockPosition: 11, gearCards: 3 };
        const gs = { gameMode: '5P', sinTargetingMode: 'default', currentDrawnHourCards: [{ number: 5 }, { number: 2 }], players: [sin, demon, cursed] };
        ctx.activateSinTargetingAbility(gs);
        assert.equal(gs.sinTargetingMode, 'sin');
        assert.equal(sin.mana, 0);
        assert.equal(gs.sinPullCostThisTurn, 2);
        assert.equal(sin.specialAbilityUsed, true);
    }

    // 時之惡 AI：低 MP 且手牌弱時應發動「不競標暗棄回能 (+1 MP)」，面朝下棄 1 張牌且不影響其他角色競標。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const sin = { id: 'SIN_SKIP_AI', type: '時之惡', isHuman: false, isEjected: false, currentClockPosition: null, roundStartGearCards: 2, gearCards: 2, mana: 1, hand: [{ value: 4 }, { value: 9 }, { value: 18 }], specialAbilityUsed: false };
        const demon = { id: 'SIN_SKIP_D', type: '時魔', isHuman: false, isEjected: false, currentClockPosition: 6, hand: [{ value: 40 }] };
        const gs = {
            gameMode: '5P',
            gameRound: 1,
            roundMarker: 3,
            phase: 'preMinute',
            sinTargetingMode: 'default',
            sinSkippedBidThisTurn: false,
            sinSealCooldown: 0,
            minuteDiscard: [],
            players: [sin, demon]
        };
        const skipped = ctx.activateSinSkipBidRecoverAI(gs);
        assert.equal(skipped, true, 'AI 時之惡低 MP 且手牌弱時應發動不競標暗棄回能');
        assert.equal(sin.mana, 2, '不競標暗棄回能應 +1 MP');
        assert.equal(sin.hand.length, 2, '應棄掉 1 張分鐘卡');
        assert.equal(sin.specialAbilityUsed, true, '發動後應標記 specialAbilityUsed 並與其他能力互斥');
        assert.equal(gs.sinSkippedBidThisTurn, true, '應標記 sinSkippedBidThisTurn=true');
        assert.equal(gs.minuteDiscard.length, 1, '棄牌區應新增 1 筆紀錄');
        assert.equal(gs.minuteDiscard[0].faceDown, true, '暗棄牌紀錄必須標記 faceDown=true');
        // MP 上限夾限驗證：開局 GP=2 時上限為 4，滿池時 AI 不再暗棄回能
        sin.specialAbilityUsed = false;
        sin.mana = 4;
        assert.equal(ctx.activateSinSkipBidRecoverAI(gs), false, 'MP 已達開局 GP+2 上限時 AI 不應再發動暗棄回能');
        // 互斥與冷卻驗證：已暗棄回能或冷卻中均不可再發動封鎖
        sin.specialAbilityUsed = true;
        sin.mana = 4;
        ctx.activateSinTargetingAbility(gs);
        assert.equal(gs.sinTargetingMode, 'default', '已暗棄回能後不可再發動牽引吞噬');
        ctx.activateSinSealAI(gs);
        assert.notEqual(gs.abilityMarker, true, '已暗棄回能後不可再發動封鎖');
        sin.specialAbilityUsed = false;
        gs.sinSealCooldown = 1;
        ctx.activateSinSealAI(gs);
        assert.notEqual(gs.abilityMarker, true, 'sinSealCooldown > 0 時 AI 不得繞過冷卻發動封鎖');

        // 回歸測試 5 & 6：AI 時之惡離板 (currentClockPosition=null) 發動牽引吞噬時，應模擬落位挑獵殺小時卡；
        // 未發動牽引吞噬時維持原預設策略，且兩者皆不得讀取 sinPullVisualPosition。
        const huntSin = { id: 'SIN_HUNT', type: '時之惡', isHuman: false, isEjected: false, currentClockPosition: null, hourCards: [], mana: 3 };
        const huntDemon = { id: 'D_HUNT', type: '時魔', roleCard: '時針', isHuman: false, isEjected: false, currentClockPosition: 8, gearCards: 2 };
        const huntScz = { id: 'SCZ_HUNT', type: '受詛者', roleCard: '受詛者', isHuman: false, isEjected: false, currentClockPosition: 2, gearCards: 3 };
        const pullGs = {
            gameMode: '5P',
            sinTargetingMode: 'sin',
            sinPullVisualPosition: 2, // 純視覺干擾值，AI 絕不可讀取
            players: [huntSin, huntDemon, huntScz]
        };
        const pullPicked = ctx.chooseHourCardForAI(
            pullGs,
            huntSin,
            [{ number: 2, ageGroup: '少年', isPrecious: false }, { number: 8, ageGroup: '中年', isPrecious: false }]
        );
        assert.equal(pullPicked.number, 8, '牽引吞噬下離板 AI 時之惡應模擬落位並挑選能命中時魔的 8 號小時卡');

        const defaultGs = {
            gameMode: '5P',
            sinTargetingMode: 'default',
            sinPullVisualPosition: 8, // 純視覺干擾值，未發動牽引時更不可影響預設選牌
            players: [huntSin, huntDemon, huntScz]
        };
        const defaultPicked = ctx.chooseHourCardForAI(
            defaultGs,
            huntSin,
            [{ number: 2, ageGroup: '少年', isPrecious: false }, { number: 8, ageGroup: '中年', isPrecious: false }]
        );
        assert.equal(defaultPicked.number, 2, '未發動牽引吞噬時，AI 時之惡應維持原有常規選牌策略（不進入牽引獵殺分支）');
    }

    // 時針策略先看鐘面位置：10–12 搶奪、1–6 置身事外；7–9 比較兩類手牌數量。
    {
        const makePlayer = (position, values) => ({
            currentClockPosition: position,
            hand: values.map(value => ({ value }))
        });
        assert.equal(ctx.getHourHandStrategy(makePlayer(12, [1, 2])), 'compete');
        assert.equal(ctx.getHourHandStrategy(makePlayer(10, [1, 2])), 'compete');
        assert.equal(ctx.getHourHandStrategy(makePlayer(6, [50, 52])), 'disengage');
        assert.equal(ctx.getHourHandStrategy(makePlayer(1, [50, 52])), 'disengage');
        assert.equal(ctx.getHourHandStrategy(makePlayer(7, [50, 52, 56, 1])), 'compete');
        assert.equal(ctx.getHourHandStrategy(makePlayer(8, [1, 2, 3, 50])), 'disengage');
        assert.equal(ctx.getHourHandStrategy(makePlayer(9, [50, 52, 1, 2])), 'balanced');

        // 通用分數仍維持既有定義，避免改變分針等其他 AI 角色的資源係數。
        assert.equal(ctx.getMinuteHandStrengthScore({ hand: [{ value: 1 }, { value: 19 }] }), 25);
        assert.equal(ctx.getMinuteHandStrengthScore({ hand: [{ value: 20 }, { value: 39 }] }), 50);
        assert.equal(ctx.getMinuteHandStrengthScore({ hand: [{ value: 40 }, { value: 49 }] }), 75);
        assert.equal(ctx.getMinuteHandStrengthScore({ hand: [{ value: 50 }, { value: 60 }] }), 100);
        assert.equal(ctx.getMinuteHandStrengthScore({ hand: [] }), null);

        assert.equal(ctx.getHourHandStrategyScore(makePlayer(10, [50, 52, 1, 2]), 'compete'), 50);
        assert.equal(ctx.getHourHandStrategyScore(makePlayer(6, [50, 52, 1, 2]), 'disengage'), 50);
        assert.equal(ctx.getHourHandStrategyScore(makePlayer(9, [50, 52, 1, 2]), 'balanced'), null);
        assert.equal(ctx.getHourHandStrategyScore({ hand: [] }, 'compete'), null);
    }

    // 時針移牌機率依策略評分：搶奪看 50–60，置身事外看 1–49；符合策略的牌越少，越積極移牌。
    {
        const chances = [];
        ctx.checkChance = chance => { chances.push(chance); return false; };
        const makeHourAI = (id, position, values) => ({
            id, type: '時魔', roleCard: '時針', isEjected: false,
            currentClockPosition: position, mana: 1, hourHandMoveCount: 0,
            hand: values.map(value => ({ value }))
        });
        const makeState = ai => ({
            gameMode: '5P', abilityMarker: false, players: [ai],
            // 使用 11 號避免同時觸發「頂牌等於自身位置」的第二個既有判斷分支。
            hourDeck: [{ number: 11 }]
        });

        // 高度風險：固定搶奪；高數值分鐘卡充足時移牌傾向降低。
        ctx.hourHandPreMinuteAI(makeState(makeHourAI('HOUR_DANGER_STRONG', 10, [50, 52, 56, 60])));
        ctx.hourHandPreMinuteAI(makeState(makeHourAI('HOUR_DANGER_WEAK', 12, [1, 5, 10, 15])));
        assert.equal(chances[0], 0.35);
        assert.equal(chances[1], 0.85);

        // 低風險：固定置身事外；低數值分鐘卡充足時移牌傾向降低。
        ctx.hourHandPreMinuteAI(makeState(makeHourAI('HOUR_SAFE_STRONG', 6, [1, 5, 10, 15])));
        ctx.hourHandPreMinuteAI(makeState(makeHourAI('HOUR_SAFE_WEAK', 3, [50, 52, 56, 60])));
        assert.equal(chances[2], 0.35);
        assert.equal(chances[3], 0.85);

        // 中度風險 7–9：高牌較多採搶奪，低牌較多採置身事外；數量相同則沿用原本 60% 判斷。
        ctx.hourHandPreMinuteAI(makeState(makeHourAI('HOUR_MID_COMPETE', 7, [50, 52, 56, 1])));
        ctx.hourHandPreMinuteAI(makeState(makeHourAI('HOUR_MID_DISENGAGE', 8, [1, 2, 3, 50])));
        ctx.hourHandPreMinuteAI(makeState(makeHourAI('HOUR_MID_TIE', 9, [50, 52, 1, 2])));
        assert.equal(chances[4], 0.475);
        assert.equal(chances[5], 0.475);
        assert.equal(chances[6], 0.6);
        ctx.checkChance = () => true;
    }

    // 5P hour-hand AI preserves a precious top card.
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = { id: 'HOUR5', type: '時魔', roleCard: '時針', isEjected: false, currentClockPosition: 3, mana: 3, hourHandMoveCount: 0, specialAbilityUsed: false };
        const precious = { number: 7, isPrecious: true };
        const gs = { gameMode: '5P', abilityMarker: false, players: [ai, { id: 'HUMAN', type: '時魔', isEjected: false }], hourDeck: [{ number: 2 }, precious] };
        ctx.hourHandPreMinuteAI(gs);
        assert.equal(ai.hourHandMoveCount, 0);
        assert.equal(ai.mana, 3);
        assert.equal(gs.hourDeck.at(-1), precious);
    }

    // 4P young-demon AI prioritizes an evolution-completing precious card.
    {
        ctx.GAME_CONFIG.gameMode = '4P';
        const ai = {
            id: 'YOUNG4', type: '時魔', roleCard: '時魔幼體 1', isEjected: false,
            currentClockPosition: null, mana: 0, shieldUsed: true,
            hourCards: [
                { type: 'hour', number: 2, ageGroup: '少年', isPrecious: true },
                { type: 'hour', number: 4, ageGroup: '少年', isPrecious: true }
            ]
        };
        const safeAgeCard = { type: 'hour', number: 5, ageGroup: '青年', isPrecious: false };
        const evolutionCard = { type: 'hour', number: 3, ageGroup: '少年', isPrecious: true };
        const gs = {
            gameMode: '4P', abilityMarker: false, sinTargetingMode: 'default', roundMarker: 6,
            players: [ai, { id: 'SIN4', type: '時之惡', currentClockPosition: 12, isEjected: false }],
            clockFace: clockFace([12])
        };
        const drawn = [safeAgeCard, evolutionCard];
        assert.equal(ctx.chooseHourCardForAI(gs, ai, drawn), evolutionCard, '4P 幼體 AI 應優先挑選可完成進化的珍貴卡');
    }

    // Seconds AI: 3P spends 2 MP; 4P and 5P spend 3 MP.
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai3 = {
            id: 'SEC3', name: 'AI 秒針 3P', type: '時魔', roleCard: '秒針', isEjected: false,
            currentClockPosition: 9, mana: 2, specialAbilityUsed: false,
            hand: [1, 12, 24, 36, 48, 60].map(value => ({ value, gear: 0 })), hourCards: []
        };
        const gs3 = { gameMode: '3P', abilityMarker: false, roundMarker: 5, currentDrawnHourCards: [{ number: 2 }, { number: 11 }], players: [ai3, { id: 'HUMAN', type: '時魔', currentClockPosition: 4, isEjected: false }] };
        const choice3 = ctx.makeAIChoice(ai3, gs3);
        assert.equal(choice3.type, 'seconds_pending');
        assert.equal(choice3.options.length, 2);
        assert.notEqual(choice3.options[0].value, choice3.options[1].value);
        assert.equal(ai3.mana, 0);
        assert.equal(ai3.specialAbilityUsed, true);

        for (const mode of ['4P', '5P']) {
            ctx.GAME_CONFIG.gameMode = mode;
            const ai = {
                id: 'SEC' + mode, name: 'AI 秒針 ' + mode, type: '時魔', roleCard: '秒針', isEjected: false,
                currentClockPosition: null, mana: 3, specialAbilityUsed: false,
                hand: [2, 8, 16, 24, 32, 40, 48, 56].map(value => ({ value, gear: 0 })), hourCards: []
            };
            const gs = { gameMode: mode, abilityMarker: false, roundMarker: 2, currentDrawnHourCards: [{ number: 3 }, { number: 9 }], players: [ai, { id: 'HUMAN', type: '時魔', currentClockPosition: 5, isEjected: false }] };
            const choice = ctx.makeAIChoice(ai, gs);
            assert.equal(choice.type, 'seconds_pending', mode + ' seconds AI should use double selection');
            assert.equal(choice.options.length, 2);
            assert.equal(ai.mana, 0);
            assert.equal(ai.specialAbilityUsed, true);
        }
    }

    // Seconds AI swaps 1 -> 60 when its current clock position is exposed to the penalty.
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = {
            id: 'SECDANGER', name: 'AI 秒針危急', type: '時魔', roleCard: '秒針',
            currentClockPosition: 10, mana: 1, specialAbilityUsed: false,
            hand: [{ value: 4 }, { value: 60 }]
        };
        const gs = {
            gameMode: '3P', gameRound: 1, roundMarker: 6, abilityMarker: false,
            minuteDiscard: [{ value: 60, originalValue: 60, gameRound: 1, roundMarker: 2 }],
            players: [ai, { id: 'OPP', type: '時魔', currentClockPosition: 8, isEjected: false }]
        };
        const swapped = ctx.tryApplySecondHandSwapAI(ai, gs, { value: 1 });
        assert.equal(swapped.value, 60);
        assert.equal(swapped.originalValue, 1);
        assert.equal(ai.mana, 0);
        assert.equal(ai.specialAbilityUsed, true);
    }

    // 1/60 互換的歷史紀錄以「局」為單位，並以卡牌原始數值判斷。
    {
        const gs = {
            gameRound: 3,
            roundMarker: 9,
            minuteDiscard: [
                { value: 60, originalValue: 1, gameRound: 3, roundMarker: 2 },
                { value: 60, originalValue: 60, gameRound: 2, roundMarker: 12 }
            ]
        };
        assert.equal(ctx.isMinuteCardPlayedInGame(gs, 1), true);
        assert.equal(ctx.isMinuteCardPlayedInGame(gs, 60), false);
        assert.equal(ctx.isMinuteCardPlayedInGame({ ...gs, gameRound: 2 }, 60), true);
    }

    // 秒針兩種能力互斥範圍僅限本回合：已使用互換時不可再使用雙牌能力；
    // 新回合重置 specialAbilityUsed 後，符合條件便可再次使用。
    {
        const player = {
            id: 'SECMUTUAL',
            roleCard: '秒針',
            isEjected: false,
            mana: 3,
            hand: [{ value: 1 }],
            specialAbilityUsed: true
        };
        const gs = {
            gameRound: 3,
            abilityMarker: false,
            minuteDiscard: [{ value: 60, originalValue: 60, gameRound: 3, roundMarker: 2 }]
        };
        assert.equal(ctx.canUseSecondHandSwap(gs, player, 1, 60), false);
        player.specialAbilityUsed = false;
        assert.equal(ctx.canUseSecondHandSwap(gs, player, 1, 60), true);
    }

    // 秒針本局較早回合已有人打出 60，AI 互換後必定直接打出該牌，不再發動二選一。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = {
            id: 'SECSWAPPRIORITY', name: 'AI 秒針互換優先', type: '時魔', roleCard: '秒針',
            currentClockPosition: 10, mana: 4, specialAbilityUsed: false,
            hand: [{ value: 1 }, { value: 60 }], hourCards: []
        };
        const gs = {
            gameMode: '5P', gameRound: 4, roundMarker: 8, abilityMarker: false,
            currentDrawnHourCards: [{ number: 2 }, { number: 3 }],
            minuteDiscard: [{ value: 60, originalValue: 60, gameRound: 4, roundMarker: 2 }],
            players: [
                ai,
                { id: 'OPP', type: '時魔', currentClockPosition: 8, isEjected: false },
                { id: 'SIN', type: '時之惡', currentClockPosition: 5, isEjected: false }
            ]
        };
        const originalCheckChance = ctx.checkChance;
        let calls = 0;
        ctx.checkChance = () => (++calls === 1 ? false : true);
        const result = ctx.makeAIChoice(ai, gs);
        ctx.checkChance = originalCheckChance;
        assert.equal(result.value, 60);
        assert.equal(result.originalValue, 1);
        assert.equal(result.isSecondHandSwapped, true);
        assert.notEqual(result.type, 'seconds_pending');
        assert.equal(ai.usedSecondHandDoubleThisTurn, undefined);
        assert.equal(ai.specialAbilityUsed, true);
    }

    // Seconds AI swaps 60 -> 1 when safe but no low-value escape card is available.
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = {
            id: 'SECSAFE', name: 'AI 秒針安全', type: '時魔', roleCard: '秒針',
            currentClockPosition: 3, mana: 1, specialAbilityUsed: false,
            hand: [{ value: 22 }, { value: 44 }]
        };
        const gs = {
            gameMode: '5P', gameRound: 2, roundMarker: 7, abilityMarker: false,
            minuteDiscard: [{ value: 1, originalValue: 1, gameRound: 2, roundMarker: 1 }],
            players: [ai, { id: 'OPP', type: '時魔', currentClockPosition: 8, isEjected: false }]
        };
        const swapped = ctx.tryApplySecondHandSwapAI(ai, gs, { value: 60 });
        assert.equal(swapped.value, 1);
        assert.equal(swapped.originalValue, 60);
        assert.equal(ai.mana, 0);
        assert.equal(ai.specialAbilityUsed, true);
    }

    // A safe seconds AI keeps its 60 when a low-value card (including boundary 15) is available.
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = {
            id: 'SECSAFELOW', name: 'AI 秒針有小牌', type: '時魔', roleCard: '秒針',
            currentClockPosition: 3, mana: 1, specialAbilityUsed: false,
            hand: [{ value: 15 }, { value: 44 }]
        };
        const gs = {
            gameMode: '5P', gameRound: 2, roundMarker: 7, abilityMarker: false,
            minuteDiscard: [{ value: 1, originalValue: 1, gameRound: 2, roundMarker: 1 }],
            players: [ai, { id: 'OPP', type: '時魔', currentClockPosition: 8, isEjected: false }]
        };
        const chosen = { value: 60 };
        const result = ctx.tryApplySecondHandSwapAI(ai, gs, chosen);
        assert.equal(result, chosen);
        assert.equal(ai.mana, 1);
        assert.equal(ai.specialAbilityUsed, false);
    }

    // 3P minute-hand AI escapes from the highest position (12) to adjacent safe position (1) using 2 MP.
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = { id: 'MINAI3', type: '時魔', roleCard: '分針', isEjected: false, currentClockPosition: 12, mana: 3, specialAbilityUsed: false, pickedHourThisTurn: true };
        const gs = {
            gameMode: '3P', abilityMarker: false, sinTargetingMode: 'default',
            players: [ai, { id: 'D2', type: '時魔', currentClockPosition: 9, isEjected: false }, { id: 'HUMAN', type: '時魔', currentClockPosition: 7, isEjected: false }],
            clockFace: clockFace([1, 4, 11])
        };
        ctx.minuteHandPostHourAI(gs);
        assert.equal(ai.currentClockPosition, 1);
        assert.equal(ai.mana, 1);
        assert.equal(ai.specialAbilityUsed, true);
    }

    // Sin AI: pull when holding high bid card near demon; seal when two demons have evolved.
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const sin = { id: 'SINAI', type: '時之惡', currentClockPosition: null, mana: 5, hand: [{ value: 58 }, { value: 42 }], isEjected: false, specialAbilityUsed: false };
        const gs = { gameMode: '5P', sinTargetingMode: 'default', currentDrawnHourCards: [{ number: 4 }, { number: 2 }], players: [sin, { id: 'D1', type: '時魔', roleCard: '時針', currentClockPosition: 4, gearCards: 0, isEjected: false }, { id: 'D2', type: '受詛者', roleCard: '受詛者', currentClockPosition: 10, gearCards: 3, isEjected: false }], abilityMarker: false };
        ctx.activateSinTargetingAbility(gs);
        assert.equal(gs.sinTargetingMode, 'sin');
        assert.equal(sin.mana, 3);

        const sealSin = { id: 'SINSEAL', type: '時之惡', currentClockPosition: null, mana: 3, isEjected: false, specialAbilityUsed: false };
        const sealState = { gameMode: '5P', phase: 'preMinute', sinSealCooldown: 0, players: [sealSin, { id: 'E1', type: '時魔', roleCard: '時針', isEjected: false }, { id: 'E2', type: '時魔', roleCard: '秒針', isEjected: false }], abilityMarker: false };
        ctx.activateSinSealAI(sealState);
        assert.equal(sealState.abilityMarker, true);
        assert.equal(sealState.sinSealCooldown, 2);
        assert.equal(sealSin.mana, 0);
        assert.equal(sealSin.specialAbilityUsed, true);
    }

    // Cursed AI raises its shield by the current rule's +2 and pays 3 MP.
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const cursed = { id: 'SCZAI', type: '受詛者', isHuman: false, isEjected: false, mana: 3, d6Die: 1, specialAbilityUsed: false };
        const gs = { gameMode: '5P', abilityMarker: false, currentDrawnHourCards: [{ number: 8, isPrecious: true }], players: [cursed, { id: 'HUMAN', type: '時魔', isEjected: false }] };
        ctx.cursedPreMinuteAI(gs);
        assert.equal(cursed.d6Die, 3);
        assert.equal(cursed.mana, 0);
        assert.equal(cursed.specialAbilityUsed, true);
    }

    // Ability seal blocks movement; pure bidding mode never invokes hour-hand powers.
    {
        ctx.GAME_CONFIG.gameMode = '3P';
        const ai = { id: 'BLOCKED', type: '時魔', roleCard: '分針', currentClockPosition: 4, mana: 5, isEjected: false };
        const blocked = { gameMode: '3P', abilityMarker: true, players: [ai, { id: 'P2' }, { id: 'P3' }], clockFace: clockFace([5, 6, 7]) };
        assert.equal(ctx.activateMinuteHandAbility(blocked, ai.id, 'cw'), false);
        assert.equal(ai.currentClockPosition, 4);
        assert.equal(ai.mana, 5);

        ctx.GAME_CONFIG.gameMode = 'PURE_3P';
        const pureAi = { id: 'PUREAI', type: 'pure', roleCard: '時針', currentClockPosition: null, mana: 0, hourHandMoveCount: 0, isEjected: false };
        const pureState = { gameMode: 'PURE_3P', abilityMarker: false, players: [pureAi, { id: 'HUMAN', type: 'pure' }], hourDeck: [{ number: 2 }, { number: 12 }] };
        ctx.hourHandPreMinuteAI(pureState);
        assert.equal(pureAi.hourHandMoveCount, 0);
        assert.equal(pureState.hourDeck.at(-1).number, 12);
    }


    // 分針 AI：危急時即使只有基本能力成本的 MP，也必須優先相鄰逃生。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const ai = {
            id: 'MIN_ESCAPE', type: '時魔', roleCard: '分針',
            currentClockPosition: 12, mana: 2, isEjected: false,
            specialAbilityUsed: false, pickedHourThisTurn: true,
            hand: [1, 2, 3, 4].map(value => ({ value })), initialHandCount: 4
        };
        const gs = {
            gameMode: '5P', abilityMarker: false,
            players: [
                ai,
                { id: 'MIN_ESCAPE_D', type: '時魔', currentClockPosition: 8, isEjected: false },
                { id: 'MIN_ESCAPE_C', type: '受詛者', currentClockPosition: 6, isEjected: false },
                { id: 'MIN_ESCAPE_S', type: '時之惡', currentClockPosition: 4, isEjected: false },
                { id: 'HUMAN', type: '時魔', currentClockPosition: 2, isEjected: false }
            ],
            clockFace: clockFace([1, 2, 3, 4, 5, 11])
        };
        ctx.minuteHandPostHourAI(gs);
        assert.equal(ai.currentClockPosition, 1,
            '分針目前是受罰對象時，即使只有 2 MP 也必須使用可支付成本的安全相鄰逃生方向');
        assert.equal(ai.mana, 0);
        assert.equal(ai.specialAbilityUsed, true);
    }

    // 分針 AI：安全位置但 MP 少於 4 時，不得主動改善位置。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        let chanceCalls = 0;
        ctx.checkChance = () => { chanceCalls++; return true; };
        const ai = {
            id: 'MIN_NO_RESERVE', type: '時魔', roleCard: '分針',
            currentClockPosition: 5, mana: 3, isEjected: false,
            specialAbilityUsed: false, pickedHourThisTurn: true,
            hand: [50, 52, 56, 60].map(value => ({ value })), initialHandCount: 4
        };
        const gs = {
            gameMode: '5P', abilityMarker: false,
            players: [
                ai,
                { id: 'MIN_NO_RESERVE_D', type: '時魔', currentClockPosition: 8, isEjected: false },
                { id: 'MIN_NO_RESERVE_C', type: '受詛者', currentClockPosition: 3, isEjected: false },
                { id: 'MIN_NO_RESERVE_S', type: '時之惡', currentClockPosition: 2, isEjected: false },
                { id: 'HUMAN', type: '時魔', currentClockPosition: 1, isEjected: false }
            ],
            clockFace: clockFace([1, 2, 3, 4, 6])
        };
        ctx.minuteHandPostHourAI(gs);
        assert.equal(ai.currentClockPosition, 5);
        assert.equal(ai.mana, 3);
        assert.equal(chanceCalls, 0, 'MP 少於 4 時不應進入主動改善機率判斷');
    }

    // 分針 AI：MP 充足時，主動改善機率由五級行動強度調節。
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        const chances = [];
        ctx.checkChance = chance => { chances.push(chance); return true; };

        const makeSafeMinuteHand = (id, values) => ({
            id, type: '時魔', roleCard: '分針',
            currentClockPosition: 5, mana: 4, isEjected: false,
            specialAbilityUsed: false, pickedHourThisTurn: true,
            hand: values.map(value => ({ value })), initialHandCount: values.length
        });
        const makeState = ai => ({
            gameMode: '5P', abilityMarker: false,
            players: [
                ai,
                { id: ai.id + '_D', type: '時魔', currentClockPosition: 8, isEjected: false },
                { id: ai.id + '_C', type: '受詛者', currentClockPosition: 3, isEjected: false },
                { id: ai.id + '_S', type: '時之惡', currentClockPosition: 2, isEjected: false },
                { id: 'HUMAN', type: '時魔', currentClockPosition: 1, isEjected: false }
            ],
            clockFace: clockFace([1, 2, 3, 4, 6])
        });

        const lowResource = makeSafeMinuteHand('MIN_STRENGTH_LOW', [1, 2, 3, 4]);
        ctx.minuteHandPostHourAI(makeState(lowResource));
        assert.equal(chances[0], 0.1,
            '低分鐘牌資源使行動強度降至 1，主動改善機率應為 10%');

        const highResource = makeSafeMinuteHand('MIN_STRENGTH_HIGH', [50, 52, 56, 60]);
        ctx.minuteHandPostHourAI(makeState(highResource));
        assert.equal(chances[1], 0.4,
            '高分鐘牌資源使行動強度升至 3，主動改善機率應為 40%');
        assert.equal(lowResource.currentClockPosition, 4);
        assert.equal(highResource.currentClockPosition, 4);
    }

    // 天使守護 AI：安全換分、局初 0 GP 不盲目殉道、唯一存活時魔防全滅殉道、局末殉道、受詛者接手禮讓
    {
        ctx.GAME_CONFIG.gameMode = '5P_ANGEL';
        ctx.GAME_CONFIG.enableAbilities = true;
        const angel = { id: 'ANGEL', type: '天使', gearCards: 2, mana: 3, currentClockPosition: 12, isEjected: false };
        const sm1 = { id: 'SM_1', type: '時魔', roleCard: '時針', gearCards: 0, mana: 0, currentClockPosition: 12, isEjected: false };
        const sm2 = { id: 'SM_2', type: '時魔', roleCard: '分針', gearCards: 2, mana: 2, currentClockPosition: 5, isEjected: false };
        const scz = { id: 'SCZ', type: '受詛者', gearCards: 3, d6Die: 2, currentClockPosition: 1, isEjected: false };
        const gsBase = {
            gameMode: '5P_ANGEL', roundMarker: 3, abilityMarker: false,
            clockFace: clockFace([1, 5, 12]),
            players: [angel, sm1, sm2, scz]
        };

        // 正向：同格 0 GP 時魔受罰、天使 2 GP 足夠 → 應守護
        assert.equal(ctx.chooseAngelProtectTargetAI(gsBase, angel, [sm1])?.id, 'SM_1', '天使 GP>=1 時應守護同格 0 GP 時魔換分');

        // 反向：局初 (R3) 天使 0 GP、另一位時魔 SM_2 仍存活 → 不應無條件殉道
        angel.gearCards = 0;
        assert.equal(ctx.chooseAngelProtectTargetAI(gsBase, angel, [sm1]), null, '局初 0 GP 且仍有另一位存活時魔時不應盲目殉道');

        // 邊界：SM_2 已離局，SM_1 為最後 1 名存活時魔且受詛者無法接手 → 天使 0 GP 應殉道防時之惡直接陣營勝
        sm2.isEjected = true;
        assert.equal(ctx.chooseAngelProtectTargetAI(gsBase, angel, [sm1])?.id, 'SM_1', '唯一存活 0 GP 時魔將被吞噬時，天使 0 GP 應殉道防全滅');

        // 邊界：局末 (R11) 天使 0 GP → 主動殉道換最後 1 分
        sm2.isEjected = false;
        gsBase.roundMarker = 11;
        assert.equal(ctx.chooseAngelProtectTargetAI(gsBase, angel, [sm1])?.id, 'SM_1', '局末第 11 回合 0 GP 應主動殉道換最後 1 分');

        // 反向：局初 (R2) 受詛者於已鎖定珍貴格可免費接手 (d6Die>=3)，天使剩 1 GP 時禮讓不重複守護
        gsBase.roundMarker = 2;
        angel.gearCards = 1;
        scz.d6Die = 4;
        gsBase.clockFace.find(s => s.position === 12).cards = [{ number: 12, isPrecious: true, isLocked: true }];
        assert.equal(ctx.chooseAngelProtectTargetAI(gsBase, angel, [sm1]), null, '受詛者可於已鎖定珍貴格接手遠距守護時，局初低 GP 天使不應重複守護');
    }

    // 天使飛翔 AI 與暗標 AI：優先隊友格、無隊友格保留守護 MP、秒針覺醒暗標門檻與封鎖
    {
        const angel = { id: 'ANGEL', type: '天使', gearCards: 3, mana: 2, currentClockPosition: 6, angelAwakening: '分針', isEjected: false };
        const sm1 = { id: 'SM_1', type: '時魔', gearCards: 1, currentClockPosition: 7, isEjected: false };
        const gsFlight = {
            gameMode: '5P_ANGEL', abilityMarker: false,
            players: [angel, sm1]
        };
        // 正向：有隊友在 7 格 → 應飛往 7 格而非低刻度 5 格
        assert.equal(
            ctx.chooseAngelFlightTargetAI(gsFlight, angel, [{ position: 5, cost: 1, delta: -1 }, { position: 7, cost: 1, delta: 1 }]),
            7,
            '飛翔應優先貼近隊友站立格而非單純低刻度格'
        );

        // 反向：無隊友格且 MP=2（花 1 MP 後剩 1 MP < 2）→ 不為降低刻度消耗守護 MP
        sm1.currentClockPosition = 11;
        assert.equal(
            ctx.chooseAngelFlightTargetAI(gsFlight, angel, [{ position: 5, cost: 1, delta: -1 }]),
            null,
            '無隊友格且會耗損守護 MP 預算時，不應只為降低刻度飛翔'
        );

        // 秒針覺醒暗標：高牌 >=48 且 MP>=3 才暗標；MP=2 保留預算；封鎖時禁用
        angel.angelAwakening = '秒針';
        angel.mana = 3;
        assert.equal(ctx.chooseAngelSecretBidAI(gsFlight, angel, { value: 55 }), true, '秒針覺醒高牌且 MP 充足應選暗標');
        angel.mana = 2;
        assert.equal(ctx.chooseAngelSecretBidAI(gsFlight, angel, { value: 55 }), false, 'MP 不足保留門檻時不應暗標');
        angel.mana = 5;
        gsFlight.abilityMarker = true;
        assert.equal(ctx.chooseAngelSecretBidAI(gsFlight, angel, { value: 55 }), false, '能力封鎖時不得暗標');
    }

    // 項目 13｜秒針 AI 邊界：能力封鎖、MP 不足、僅剩 1 張手牌皆不得發動雙牌或 1/60 互換
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        ctx.checkChance = () => true;
        const makeSec = (overrides = {}) => ({
            id: 'SEC_EDGE', name: 'AI 秒針邊界', type: '時魔', roleCard: '秒針', isEjected: false,
            currentClockPosition: 11, mana: 5, specialAbilityUsed: false,
            hand: [{ value: 1 }, { value: 30 }, { value: 55 }], hourCards: [],
            ...overrides
        });
        const baseGs = (ai, overrides = {}) => ({
            gameMode: '5P', gameRound: 2, roundMarker: 6, abilityMarker: false,
            currentDrawnHourCards: [{ number: 3 }, { number: 11 }],
            minuteDiscard: [{ value: 60, originalValue: 60, gameRound: 2, roundMarker: 1 }],
            players: [ai, { id: 'OPP', type: '時魔', currentClockPosition: 8, isEjected: false }, { id: 'SIN', type: '時之惡', currentClockPosition: 4, isEjected: false }],
            ...overrides
        });

        // 1. 能力封鎖時不得互換亦不得雙牌
        const sealedSec = makeSec();
        const sealedChoice = ctx.makeAIChoice(sealedSec, baseGs(sealedSec, { abilityMarker: true }));
        assert.notEqual(sealedChoice.type, 'seconds_pending', '能力封鎖時秒針不得發動雙牌');
        assert.notEqual(sealedChoice.isSecondHandSwapped, true, '能力封鎖時秒針不得發動 1/60 互換');
        assert.equal(sealedSec.mana, 5);

        // 2. 5P MP=2 不足 3 MP 不得發動雙牌；MP=0 不得發動 1/60 互換
        const lowMpSec = makeSec({ mana: 2, hand: [{ value: 12 }, { value: 30 }, { value: 55 }] });
        const lowMpChoice = ctx.makeAIChoice(lowMpSec, baseGs(lowMpSec));
        assert.notEqual(lowMpChoice.type, 'seconds_pending', '5P 秒針僅 2 MP 不足 3 MP 時不得發動雙牌');
        assert.equal(lowMpSec.mana, 2);

        const zeroMpSec = makeSec({ mana: 0 });
        const zeroMpSwap = ctx.tryApplySecondHandSwapAI(zeroMpSec, baseGs(zeroMpSec), { value: 1 });
        assert.equal(zeroMpSwap.value, 1, 'MP=0 時秒針不得發動 1/60 互換');
        assert.equal(zeroMpSec.mana, 0);

        // 3. 僅剩 1 張手牌時不得發動雙牌
        const oneCardSec = makeSec({ hand: [{ value: 35 }] });
        const oneCardChoice = ctx.makeAIChoice(oneCardSec, baseGs(oneCardSec));
        assert.notEqual(oneCardChoice.type, 'seconds_pending', '僅剩 1 張手牌時秒針不得發動雙牌');
        assert.equal(oneCardSec.mana, 5);
    }

    // 項目 14｜分針 AI 邊界：惡之牽引模式往遠離時之惡方向逃生、未拿小時卡禁用、無合法相鄰格不浪費 MP
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        ctx.checkChance = () => true;

        // 1. 惡之牽引：時之惡在 6 格、分針在 7 格（距離 1 受罰）、對手 D2 在 5 格（距離 1）
        // 順時針 8 格距離時之惡 2（大於 D2 距離 1 → 安全，雖數字較大），逆時針 6 格距離 0（仍受罰）→ 應往 8 格逃生
        const pullMin = {
            id: 'MIN_PULL', type: '時魔', roleCard: '分針', isEjected: false,
            currentClockPosition: 7, mana: 2, specialAbilityUsed: false, pickedHourThisTurn: true
        };
        const pullGs = {
            gameMode: '5P', abilityMarker: false, sinTargetingMode: 'sin',
            players: [
                pullMin,
                { id: 'SIN', type: '時之惡', currentClockPosition: 6, isEjected: false },
                { id: 'D2', type: '時魔', currentClockPosition: 5, isEjected: false },
                { id: 'HUMAN', type: '受詛者', currentClockPosition: 2, isEjected: false }
            ],
            clockFace: clockFace([5, 6, 7, 8])
        };
        ctx.minuteHandPostHourAI(pullGs);
        assert.equal(pullMin.currentClockPosition, 8, '惡之牽引模式下分針應往遠離時之惡的相鄰安全格 (8) 逃生');
        assert.equal(pullMin.mana, 0);

        // 2. 本回合未取得小時卡 (pickedHourThisTurn = false) 不得發動移動
        const noPickMin = {
            id: 'MIN_NOPICK', type: '時魔', roleCard: '分針', isEjected: false,
            currentClockPosition: 12, mana: 4, specialAbilityUsed: false, pickedHourThisTurn: false
        };
        ctx.minuteHandPostHourAI({
            gameMode: '5P', abilityMarker: false, sinTargetingMode: 'default',
            players: [noPickMin, { id: 'D2', type: '時魔', currentClockPosition: 5, isEjected: false }, { id: 'SIN', type: '時之惡', currentClockPosition: 3, isEjected: false }],
            clockFace: clockFace([1, 5, 11, 12])
        });
        assert.equal(noPickMin.currentClockPosition, 12, '未取得小時卡時分針不得發動移動');
        assert.equal(noPickMin.mana, 4);

        // 3. 左右緊鄰格皆無小時卡（跨空格不可跳）時不浪費 MP
        const isolatedMin = {
            id: 'MIN_ISO', type: '時魔', roleCard: '分針', isEjected: false,
            currentClockPosition: 11, mana: 4, specialAbilityUsed: false, pickedHourThisTurn: true
        };
        ctx.minuteHandPostHourAI({
            gameMode: '5P', abilityMarker: false, sinTargetingMode: 'default',
            players: [isolatedMin, { id: 'D2', type: '時魔', currentClockPosition: 5, isEjected: false }, { id: 'SIN', type: '時之惡', currentClockPosition: 3, isEjected: false }],
            clockFace: clockFace([2, 5, 9, 11])
        });
        assert.equal(isolatedMin.currentClockPosition, 11, '左右相鄰格皆空時不可跨空格且不得消耗 MP');
        assert.equal(isolatedMin.mana, 4);
    }

    // 項目 15｜時針 AI 邊界：3 MP 頂牌置換正向＋同回合互斥不移底、已鎖定珍貴卡反向、封鎖與空手牌邊界
    {
        ctx.GAME_CONFIG.gameMode = '5P';
        ctx.checkChance = () => true;

        // 1. 正向＋互斥：站位 11（未鎖定卡）、頂牌為 3 號安全卡、MP=5 → 發動頂牌置換至 3 號並扣 3 MP，且不繼續發動移底
        const swapHour = {
            id: 'HOUR_SWAP_OK', type: '時魔', roleCard: '時針', isEjected: false,
            currentClockPosition: 11, mana: 5, hourHandMoveCount: 0, hourHandSwapUsed: false,
            hand: [{ value: 10 }, { value: 20 }]
        };
        const swapClock = clockFace([3, 11]);
        const swapGs = {
            gameMode: '5P', abilityMarker: false,
            clockFace: swapClock,
            hourDeck: [{ number: 12 }, { number: 3 }],
            players: [swapHour, { id: 'HUMAN', type: '時魔', isEjected: false }]
        };
        ctx.hourHandPreMinuteAI(swapGs);
        assert.equal(swapHour.currentClockPosition, 3, '時針站位 11 且頂牌為 3 時應發動頂牌置換移至 3 號');
        assert.equal(swapHour.mana, 2, '頂牌置換應扣除 3 MP（不應再扣移底 MP）');
        assert.equal(swapHour.hourHandSwapUsed, true);
        assert.equal(swapHour.hourHandMoveCount, 0, '發動頂牌置換後同回合互斥不得再執行頂牌移底');

        // 2. 反向：腳下僅有已鎖定珍貴卡 → 不得發動頂牌置換
        const lockedHour = {
            id: 'HOUR_SWAP_LOCKED', type: '時魔', roleCard: '時針', isEjected: false,
            currentClockPosition: 11, mana: 4, hourHandMoveCount: 0, hourHandSwapUsed: false,
            hand: []
        };
        const lockedClock = clockFace([3]);
        lockedClock.find(s => s.position === 11).cards = [{ type: 'hour', number: 11, isPrecious: true, isLocked: true }];
        const lockedGs = {
            gameMode: '5P', abilityMarker: false,
            clockFace: lockedClock,
            hourDeck: [{ number: 3 }],
            players: [lockedHour, { id: 'HUMAN', type: '時魔', isEjected: false }]
        };
        ctx.hourHandPreMinuteAI(lockedGs);
        assert.equal(lockedHour.currentClockPosition, 11, '腳下僅有已鎖定珍貴卡時不得發動頂牌置換');
        assert.equal(lockedHour.hourHandSwapUsed, false);
        assert.equal(lockedHour.mana, 4);

        // 3. 能力封鎖時不改牌庫、不扣 MP；空手牌呼叫 getHourHandStrategy 不拋錯
        const sealedHour = {
            id: 'HOUR_SEALED', type: '時魔', roleCard: '時針', isEjected: false,
            currentClockPosition: 12, mana: 5, hourHandMoveCount: 0, hourHandSwapUsed: false,
            hand: []
        };
        assert.equal(ctx.getHourHandStrategy(sealedHour), 'compete');
        const sealedGs = {
            gameMode: '5P', abilityMarker: true,
            clockFace: clockFace([2, 12]),
            hourDeck: [{ number: 12 }, { number: 2 }],
            players: [sealedHour, { id: 'HUMAN', type: '時魔', isEjected: false }]
        };
        ctx.hourHandPreMinuteAI(sealedGs);
        assert.equal(sealedHour.currentClockPosition, 12);
        assert.equal(sealedHour.mana, 5);
        assert.equal(sealedHour.hourHandMoveCount, 0);

        // 4. 邊界斷言：undefined、null、非陣列 hand、無效牌值，以及資源不足（MP=0 移底／MP=2 置換）
        assert.equal(ctx.getHourHandStrategy(undefined), 'balanced', 'undefined 玩家應安全回退 balanced');
        assert.equal(ctx.getHourHandStrategy(null), 'balanced', 'null 玩家應安全回退 balanced');
        assert.equal(ctx.getHourHandStrategy({ currentClockPosition: 8, hand: 'not-an-array' }), 'balanced', '非陣列 hand 應安全回退 balanced');
        assert.equal(ctx.getHourHandStrategy({ currentClockPosition: 8, hand: [null, undefined, { value: NaN }, { value: 'abc' }] }), 'balanced', '僅含無效牌值時應安全回退 balanced');
        assert.equal(ctx.getHourHandStrategyScore(undefined, 'compete'), null, 'undefined 玩家評分應回傳 null');
        assert.equal(ctx.getHourHandStrategyScore({ hand: 'not-an-array' }, 'compete'), null, '非陣列 hand 評分應回傳 null');
        assert.equal(ctx.getHourHandStrategyScore({ hand: [null, { value: NaN }, { value: 'bad' }] }, 'compete'), null, '無效牌值評分應回傳 null');

        // 資源不足：MP=0 不得移底；MP=2 不足 3 MP 不得頂牌置換
        const noMpHour = {
            id: 'HOUR_NO_MP', type: '時魔', roleCard: '時針', isEjected: false,
            currentClockPosition: 12, mana: 0, hourHandMoveCount: 0, hourHandSwapUsed: false, hand: []
        };
        const noMpGs = {
            gameMode: '5P', abilityMarker: false,
            clockFace: clockFace([3, 12]),
            hourDeck: [{ number: 12 }],
            players: [noMpHour, { id: 'HUMAN', type: '時魔', isEjected: false }]
        };
        ctx.hourHandPreMinuteAI(noMpGs);
        assert.equal(noMpHour.hourHandMoveCount, 0, 'MP=0 時不得發動頂牌移底');
        assert.equal(noMpHour.hourHandSwapUsed, false, 'MP=0 時不得發動頂牌置換');

        const twoMpHour = {
            id: 'HOUR_TWO_MP', type: '時魔', roleCard: '時針', isEjected: false,
            currentClockPosition: 11, mana: 2, hourHandMoveCount: 0, hourHandSwapUsed: false, hand: []
        };
        const twoMpGs = {
            gameMode: '5P', abilityMarker: false,
            clockFace: clockFace([3, 11]),
            hourDeck: [{ number: 3 }],
            players: [twoMpHour, { id: 'HUMAN', type: '時魔', isEjected: false }]
        };
        ctx.hourHandPreMinuteAI(twoMpGs);
        assert.equal(twoMpHour.hourHandSwapUsed, false, 'MP=2 不足 3 MP 時不得發動頂牌置換');
        assert.equal(twoMpHour.currentClockPosition, 11);
        assert.equal(twoMpHour.mana, 2);
    }

    // 能力開關關閉（enableAbilities = false）時，核心能力函式入口必須全面攔截且不得扣除資源
    {
        if (typeof ctx.executeAngelProtect !== 'function') {
            vm.runInContext(readProjectFile('js/core/penalty.js'), ctx);
        }
        const prevEnableAbilities = ctx.GAME_CONFIG.enableAbilities;
        ctx.GAME_CONFIG.enableAbilities = false;
        try {
            ctx.GAME_CONFIG.gameMode = '5P_ANGEL';

            const hourPlayer = {
                id: 'DISABLED_HOUR', name: '關閉時針', type: '時魔', roleCard: '時針',
                isEjected: false, mana: 3, hourHandMoveCount: 0, hourHandSwapUsed: false
            };
            const minutePlayer = {
                id: 'DISABLED_MIN', name: '關閉分針', type: '時魔', roleCard: '分針',
                isEjected: false, currentClockPosition: 5, mana: 3, specialAbilityUsed: false
            };
            const angelPlayer = {
                id: 'DISABLED_ANGEL', name: '關閉天使', type: '天使', roleCard: '天使',
                isEjected: false, currentClockPosition: 7, mana: 4, gearCards: 3, deductedGearCount: 0
            };
            const targetPlayer = {
                id: 'DISABLED_TARGET', name: '同格目標', type: '時魔', roleCard: '時魔幼體 1',
                isEjected: false, currentClockPosition: 7, mana: 1, gearCards: 2
            };

            const gs = {
                gameMode: '5P_ANGEL',
                abilityMarker: false,
                hourDeck: [{ number: 2 }, { number: 12 }],
                clockFace: clockFace([4, 5, 6, 7]),
                angelProtectedIds: [],
                players: [hourPlayer, minutePlayer, angelPlayer, targetPlayer]
            };

            assert.equal(ctx.hourHandMoveTopToBottom(gs, hourPlayer.id), false, 'enableAbilities=false 時時針移底不得發動');
            assert.equal(hourPlayer.mana, 3, 'enableAbilities=false 時時針 MP 不得被扣除');
            assert.equal(hourPlayer.hourHandMoveCount, 0, 'enableAbilities=false 時時針計數不得增加');
            assert.deepEqual(gs.hourDeck.map(c => c.number), [2, 12], 'enableAbilities=false 時牌庫順序不得改變');

            assert.equal(ctx.activateMinuteHandAbility(gs, minutePlayer.id, 'ccw'), false, 'enableAbilities=false 時分針移動不得發動');
            assert.equal(minutePlayer.mana, 3, 'enableAbilities=false 時分針 MP 不得被扣除');
            assert.equal(minutePlayer.currentClockPosition, 5, 'enableAbilities=false 時分針位置不得改變');
            assert.equal(minutePlayer.specialAbilityUsed, false, 'enableAbilities=false 時分針不得標記已用能力');

            assert.equal(ctx.executeAngelProtect(gs, angelPlayer, targetPlayer), false, 'enableAbilities=false 時天使守護不得發動');
            assert.equal(angelPlayer.mana, 4, 'enableAbilities=false 時天使 MP 不得被扣除');
            assert.equal(angelPlayer.gearCards, 3, 'enableAbilities=false 時天使 GP 不得被扣除');
            assert.equal(angelPlayer.deductedGearCount, 0, 'enableAbilities=false 時天使扣齒輪累計不得增加');
            assert.deepEqual(gs.angelProtectedIds, [], 'enableAbilities=false 時守護清單不得新增目標');
        } finally {
            ctx.GAME_CONFIG.enableAbilities = prevEnableAbilities;
        }
    }

    return '5P_ANGEL／5P／4P／3P 特殊能力消耗、封印限制及各角色 AI 情境判斷通過';
}
