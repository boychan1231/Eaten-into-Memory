import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT_DIR, readProjectFile, fileExists, collectLocaleKeys } from './utils.js';

// =========================================================
// 關卡 4：無頭對戰壓力測試 (5P × 20 + 5P_ANGEL × 4 + 3P × 20 + 4P × 6 + 純競標 6 = 56 場)
// =========================================================
export function stage4HeadlessStressTest() {
    const rawSeed = process.env.VERIFY_SEED;
    const baseSeed = (rawSeed !== undefined && rawSeed !== '' && Number.isFinite(Number(rawSeed)))
        ? (Number(rawSeed) >>> 0)
        : 20261121;

    const scenarios = [];
    const fivePRoles = ['SM_1', 'sin', 'SCZ'];
    for (let i = 0; i < 15; i++) {
        scenarios.push({ mode: '5P', enableAbilities: true, aiDifficulty: 'normal', humanId: fivePRoles[i % fivePRoles.length], threePRole: '時針' });
    }
    for (let i = 0; i < 5; i++) {
        scenarios.push({ mode: '5P', enableAbilities: false, aiDifficulty: 'easy', humanId: 'SM_1', threePRole: '時針' });
    }
    const fivePAngelRoles = ['SM_1', 'ANGEL', 'sin', 'SCZ'];
    for (let i = 0; i < 4; i++) {
        scenarios.push({ mode: '5P_ANGEL', enableAbilities: true, aiDifficulty: 'normal', humanId: fivePAngelRoles[i % fivePAngelRoles.length], threePRole: '時針' });
    }
    const threePRoles = ['時針', '分針', '秒針'];
    for (let i = 0; i < 15; i++) {
        scenarios.push({ mode: '3P', enableAbilities: true, aiDifficulty: 'normal', humanId: 'SM_1', threePRole: threePRoles[i % threePRoles.length] });
    }
    for (let i = 0; i < 5; i++) {
        scenarios.push({ mode: '3P', enableAbilities: false, aiDifficulty: 'easy', humanId: 'SM_1', threePRole: '時針' });
    }
    const fourPRoles = ['SM_1', 'SM_2', 'SM_3', 'sin'];
    for (let i = 0; i < 6; i++) {
        scenarios.push({ mode: '4P', enableAbilities: true, aiDifficulty: 'normal', humanId: fourPRoles[i % fourPRoles.length], threePRole: '時針' });
    }
    for (const pureMode of ['PURE_3P', 'PURE_4P', 'PURE_5P']) {
        scenarios.push({ mode: pureMode, enableAbilities: false, aiDifficulty: 'normal', humanId: 'SM_1', threePRole: '時針' });
        scenarios.push({ mode: pureMode, enableAbilities: false, aiDifficulty: 'easy', humanId: 'SM_1', threePRole: '時針' });
    }

    assert.equal(scenarios.length, 56, '壓力測試情境總數應為 56 場，新增情境時須同步更新此斷言');

    let totalTurnsSimulated = 0;

    scenarios.forEach((sc, idx) => {
        const scenarioSeed = (baseSeed + idx * 1009) >>> 0;
        const timerQueue = [];
        let nextTimerId = 1;

        const fakeSetTimeout = (fn) => {
            const id = nextTimerId++;
            timerQueue.push({ id, fn });
            return id;
        };
        const fakeClearTimeout = (id) => {
            const pos = timerQueue.findIndex(t => t.id === id);
            if (pos >= 0) timerQueue.splice(pos, 1);
        };
        const flushTimers = (maxFlush = 300) => {
            let count = 0;
            while (timerQueue.length > 0) {
                if (count++ >= maxFlush) {
                    throw new Error(`場次 #${idx + 1} (${sc.mode}, seed=${scenarioSeed}) 發生無限計時器迴圈`);
                }
                const item = timerQueue.shift();
                item.fn();
            }
        };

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
            setTimeout: fakeSetTimeout,
            clearTimeout: fakeClearTimeout,
            appLogger: windowMock.appLogger,
            updateUI: () => {},
            renderGameOverPanel: () => {}
        };
        vm.createContext(ctx);
        for (const rel of ['js/core/config.js', 'js/core/logger.js', 'js/core/abilities.js', 'js/core/game_setup.js', 'js/core/ai_engine.js', 'js/core/penalty.js', 'js/core/game.js']) {
            vm.runInContext(readProjectFile(rel), ctx);
        }

        if (typeof ctx.setRandomSeed === 'function') {
            ctx.setRandomSeed(scenarioSeed);
        }

        ctx.GAME_CONFIG.gameMode = sc.mode;
        ctx.GAME_CONFIG.enableAbilities = sc.enableAbilities;
        ctx.GAME_CONFIG.aiDifficulty = sc.aiDifficulty;
        ctx.GAME_CONFIG.threePStartingRole = sc.threePRole;
        ctx.GAME_CONFIG.testMode = false;
        ctx.GAME_CONFIG.tutorialMode = false;
        if (typeof ctx.setHumanPlayerId === 'function') {
            ctx.setHumanPlayerId(sc.humanId);
        }

        const gs = ctx.initializeGame(sc.mode);
        if (sc.mode.startsWith('PURE')) {
            const expectedPlayers = sc.mode === 'PURE_3P' ? 3 : (sc.mode === 'PURE_5P' ? 5 : 4);
            assert.equal(gs.players.length, expectedPlayers, `${sc.mode} 玩家人數應為 ${expectedPlayers}`);
            assert.equal(gs.hourDeck.length, 24, `${sc.mode} 小時牌庫應為 24 張`);
            gs.players.forEach(p => {
                assert.equal(p.currentClockPosition, null, `${sc.mode} 開局不應隨機指派初始鐘面位置`);
                assert.equal(p.mana, 0, `${sc.mode} 不應有 MP`);
                assert.equal(p.d6Die, null, `${sc.mode} 不應有 d6Die 護盾`);
            });
        }
        let steps = 0;
        const maxSteps = 450;

        while (!gs.gameEnded && steps < maxSteps) {
            steps++;
            totalTurnsSimulated++;
            flushTimers();
            if (gs.gameEnded) break;

            const humanId = typeof ctx.getEffectiveHumanPlayerId === 'function' ? ctx.getEffectiveHumanPlayerId() : sc.humanId;
            const human = gs.players.find(p => p.id === humanId) || gs.players[0];

            if (gs.waitingSinPreRoundDiscard) {
                ctx.handleHumanSinPreRoundDiscard(gs, 'max');
            } else if (gs.waitingSecondHandFinalChoice && Array.isArray(gs.secondHandPendingCards) && gs.secondHandPendingCards.length > 0) {
                ctx.handleHumanSecondHandFinalChoice(gs, gs.secondHandPendingCards[0].value);
            } else if (gs.currentRoundAIChoices !== null) {
                assert(human && Array.isArray(human.hand) && human.hand.length > 0, `場次 #${idx + 1} 等待人類出牌但手牌為空`);
                ctx.handleHumanChoice(gs, human.hand[0].value);
            } else if (gs.waitingHourChoice) {
                ctx.handleHumanHourCardChoice(gs, 0);
            } else if (gs.waitingMinuteHandChoice) {
                const choice = (idx % 3 === 0 && human && human.mana >= 2) ? 'cw' : 'skip';
                ctx.handleHumanAbilityChoice(gs, choice);
            } else if (gs.waitingCursedProtectChoice) {
                const firstTarget = Array.isArray(gs.cursedProtectTargets) && gs.cursedProtectTargets[0];
                const shouldProtect = firstTarget && human && typeof human.d6Die === 'number' && human.d6Die >= 3;
                ctx.handleHumanCursedProtectChoice(gs, shouldProtect ? firstTarget.id : 'skip');
            } else {
                ctx.startRound(gs);
            }

            flushTimers();
        }

        assert.equal(gs.gameEnded, true, `場次 #${idx + 1} (${sc.mode}, abilities=${sc.enableAbilities}) 超過 ${maxSteps} 步仍未結束，疑似狀態機死鎖`);

        // 檢核全場玩家數值與指針身份唯一性
        const advancedRoles = [];
        for (const p of gs.players) {
            assert(Number.isFinite(p.score), `場次 #${idx + 1} 玩家 ${p.id} score 非有效數值: ${p.score}`);
            assert(Number.isFinite(p.gearCards) && p.gearCards >= 0, `場次 #${idx + 1} 玩家 ${p.id} gearCards 異常: ${p.gearCards}`);
            assert(Number.isFinite(p.mana) && p.mana >= 0, `場次 #${idx + 1} 玩家 ${p.id} mana 異常: ${p.mana}`);
            if (p.type === '時魔' && ['時針', '分針', '秒針'].includes(p.roleCard)) {
                advancedRoles.push(p.roleCard);
            }
        }
        const uniqueAdvancedRoles = new Set(advancedRoles);
        assert.equal(uniqueAdvancedRoles.size, advancedRoles.length, `場次 #${idx + 1} 時魔指針身份出現重複: ${advancedRoles.join(', ')}`);
    });

    // 額外回歸檢查：handleHumanChoice 清除時序與 finishHourSelection 前空窗防呆
    {
        const guardTimerQueue = [];
        let guardTimerId = 1;
        const guardWin = {
            appLogger: { log: () => {}, warn: () => {}, error: () => {} },
            AutoNextRoundTimer: { start: () => {}, stop: () => {}, pause: () => {}, resume: () => {} },
            updateUI: () => {},
            renderGameOverPanel: () => {}
        };
        guardWin.window = guardWin;
        const guardDoc = {
            getElementById: () => ({ disabled: false, textContent: '', classList: { add: () => {}, remove: () => {} }, style: {} }),
            querySelector: () => null,
            querySelectorAll: () => []
        };
        const guardCtx = {
            window: guardWin,
            document: guardDoc,
            console: { log: () => {}, warn: () => {}, error: console.error },
            setTimeout: (fn) => { const id = guardTimerId++; guardTimerQueue.push({ id, fn }); return id; },
            clearTimeout: (id) => { const pos = guardTimerQueue.findIndex(t => t.id === id); if (pos >= 0) guardTimerQueue.splice(pos, 1); },
            appLogger: guardWin.appLogger,
            updateUI: () => {},
            renderGameOverPanel: () => {}
        };
        vm.createContext(guardCtx);
        for (const rel of ['js/core/config.js', 'js/core/logger.js', 'js/core/abilities.js', 'js/core/game_setup.js', 'js/core/ai_engine.js', 'js/core/penalty.js', 'js/core/game.js']) {
            vm.runInContext(readProjectFile(rel), guardCtx);
        }
        guardCtx.GAME_CONFIG.gameMode = '5P';
        guardCtx.GAME_CONFIG.enableAbilities = false;
        guardCtx.GAME_CONFIG.testMode = false;
        guardCtx.GAME_CONFIG.tutorialMode = false;
        guardCtx.setHumanPlayerId('SM_1');

        const guardGs = guardCtx.initializeGame('5P');
        const startingSin = guardGs.players.find(p => p.type === '時之惡');
        assert(startingSin, '開局護盾測試需要時之惡角色');
        assert.equal(
            startingSin.d6Die,
            Math.max(2, Math.min(startingSin.gearCards, 6)),
            '時之惡開局護盾應為 clamp(GP, 2, 6)'
        );
        guardCtx.startRound(guardGs);
        const origResolve = guardCtx.resolveMinuteCardSelection;
        let aiChoicesDuringResolve = 'UNSET';
        guardCtx.resolveMinuteCardSelection = (g, c, o) => {
            aiChoicesDuringResolve = g.currentRoundAIChoices;
            return origResolve(g, c, o);
        };
        const humanP = guardGs.players.find(p => p.id === 'SM_1');
        assert(humanP && humanP.hand.length > 0, '回歸檢查需要人類玩家手牌');
        guardCtx.handleHumanChoice(guardGs, humanP.hand[0].value);
        assert.equal(aiChoicesDuringResolve, null, '進入 resolveMinuteCardSelection 時 currentRoundAIChoices 必須已清空為 null');

        // 模擬 AI 剛拿走最後一張小時卡、尚未執行 finishHourSelection() 的空窗期
        guardGs.currentRoundAIChoices = null;
        guardGs.waitingHourChoice = false;
        guardGs.waitingHourChoicePlayerId = null;
        guardGs.waitingAbilityChoice = false;
        guardGs.waitingSecondHandFinalChoice = false;
        guardGs.waitingMinuteHandChoice = false;
        guardGs.isPlayingMinuteClash = false;
        guardGs.currentDrawnHourCards = [];
        guardGs.hourPickOrder = [{ playerId: 'SM_1' }, { playerId: 'AI_1' }];
        guardGs.nextHourPickerIndex = 2;
        const deckLenBefore = guardGs.hourDeck.length;
        const pickOrderBefore = guardGs.hourPickOrder;
        guardCtx.startRound(guardGs);
        assert.equal(guardGs.hourDeck.length, deckLenBefore, 'hourPickOrder 尚未結束時 startRound 不得提前抽牌開新回合');
        assert.equal(guardGs.hourPickOrder, pickOrderBefore, 'hourPickOrder 尚未結束時 startRound 應被防呆攔截');

        // 受詛者護盾抵消與耗盡重置邏輯回歸檢查（無上限，每次受罰消耗 2 點護盾）
        const sczTest = { id: 'SCZ', name: '受詛者', type: '受詛者', gearCards: 6, mana: 6, d6Die: 6 };
        assert.equal(guardCtx.handleDiceDeduction(sczTest), false, '受詛者護盾 6 -> 4 應抵消不扣 GP');
        assert.equal(sczTest.d6Die, 4);
        assert.equal(guardCtx.handleDiceDeduction(sczTest), false, '受詛者護盾 4 -> 2 應抵消不扣 GP');
        assert.equal(sczTest.d6Die, 2);
        assert.equal(sczTest.gearCards, 6);
        assert.equal(sczTest.lastShieldOutcome, 'blocked');
        assert.equal(guardCtx.handleDiceDeduction(sczTest), true, '受詛者剩餘 2 點護盾時受罰 (-2 -> 0) 應破盾並扣 1 GP');
        assert.equal(sczTest.gearCards, 5);
        assert.equal(sczTest.d6Die, 5, '受詛者扣 GP 後護盾應重置為 max(gearCards, 1) 且無上限');
        assert.equal(sczTest.lastShieldOutcome, 'broken');

        const zeroShieldScz = { id: 'SCZ', name: '受詛者', type: '受詛者', gearCards: 2, mana: 2, d6Die: 0 };
        assert.equal(guardCtx.handleDiceDeduction(zeroShieldScz), true, 'd6Die 為 0 時仍應正常扣 GP');
        assert.equal(zeroShieldScz.gearCards, 1);

        // 時之惡單獨受罰：如常先扣盾再扣 GP 並重置，結算後仍存活再回 1 MP
        const sinAloneGs = {
            gameMode: '5P',
            gameRound: 1,
            roundMarker: 1,
            sinTargetingMode: 'default',
            clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
            players: [
                { id: 'sin', name: '時之惡', type: '時之惡', roleCard: '時之惡', isEjected: false, gearCards: 4, mana: 1, d6Die: 3, currentClockPosition: 12, hourCards: [] },
                { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時魔幼體 1', isEjected: false, gearCards: 4, mana: 4, d6Die: null, currentClockPosition: 5, hourCards: [] }
            ]
        };
        guardCtx.deductGearCards(sinAloneGs);
        const sinActor = sinAloneGs.players[0];
        assert.equal(sinActor.d6Die, 1, '時之惡單獨受罰應先扣 2 點護盾 (3 -> 1)');
        assert.equal(sinActor.gearCards, 4, '護盾未歸零時不扣 GP');
        assert.equal(sinActor.mana, 2, '時之惡單獨受罰結算後應恢復 1 MP (1 -> 2)');

        // 剩 1 點護盾時單獨受罰：扣減後低於 0 -> 扣 1 GP 並重置護盾為 clamp(GP, 1, 6) -> 再回 1 MP (上限為新 GP)
        sinActor.d6Die = 1;
        sinActor.mana = 1;
        guardCtx.deductGearCards(sinAloneGs);
        assert.equal(sinActor.gearCards, 3, '時之惡最後 1 點護盾耗盡應扣 1 GP (4 -> 3)');
        assert.equal(sinActor.d6Die, 3, '時之惡護盾應重置為 clamp(3, 1, 6) = 3');
        assert.equal(sinActor.mana, 2, '時之惡扣 GP 並重置後仍應恢復 1 MP (1 -> 2)');

        // 時之惡 GP 降至 1 時，破盾補充依 clamp(GP, 1, 6) 計算
        const exactBreakSin = { id: 'sin-exact-break', name: '護盾剛好歸零的時之惡', type: '時之惡', gearCards: 4, mana: 0, d6Die: 2 };
        assert.equal(guardCtx.handleDiceDeduction(exactBreakSin), false, '時之惡護盾 2 扣 2 後剛好為 0，不應立即扣 GP');
        assert.equal(exactBreakSin.gearCards, 4, '時之惡護盾剛好歸零時 GP 應保持不變');
        assert.equal(exactBreakSin.d6Die, 0, '時之惡護盾剛好歸零後應為 0');
        assert.equal(guardCtx.handleDiceDeduction(exactBreakSin), true, '時之惡在零護盾下再次受罰才扣除 1 GP');
        assert.equal(exactBreakSin.gearCards, 3, '零護盾再次受罰時 GP 應由 4 降至 3');
        assert.equal(exactBreakSin.d6Die, 3, '扣 GP 後應按 clamp(3, 1, 6) 補充 3 點護盾');

        const lowGpSin = { id: 'sin-low-gp', name: '低 GP 時之惡', type: '時之惡', gearCards: 2, mana: 0, d6Die: 1 };
        assert.equal(guardCtx.handleDiceDeduction(lowGpSin), true, '時之惡剩餘 1 點護盾時應扣除 1 GP');
        assert.equal(lowGpSin.gearCards, 1, '低 GP 時之惡應由 2 GP 降至 1 GP');
        assert.equal(lowGpSin.d6Die, 1, '時之惡 GP=1 時破盾補充應為 1');

        const zeroGpSin = { id: 'sin-zero-gp', name: '零 GP 時之惡', type: '時之惡', gearCards: 1, mana: 0, d6Die: 1 };
        assert.equal(guardCtx.handleDiceDeduction(zeroGpSin), true, '時之惡 GP=1 且護盾耗盡時應扣除 1 GP');
        assert.equal(zeroGpSin.gearCards, 0, '零 GP 測試應由 1 GP 降至 0 GP');
        assert.equal(zeroGpSin.d6Die, 1, '時之惡 GP=0 時破盾補充應為最低 1 點');

        const highGpSin = { id: 'sin-high-gp', name: '高 GP 時之惡', type: '時之惡', gearCards: 6, mana: 0, d6Die: 1 };
        assert.equal(guardCtx.handleDiceDeduction(highGpSin), true, '高 GP 時之惡護盾耗盡時應扣除 1 GP');
        assert.equal(highGpSin.gearCards, 5, '高 GP 測試應由 6 GP 降至 5 GP');
        assert.equal(highGpSin.d6Die, 5, '時之惡 GP=5 時破盾補充應為 5 點');

        // 換局重置（第 2～5 局）時之惡護盾亦應統一為 clamp(GP, 2, 6)
        const roundResetGs = guardCtx.initializeGame('5P');
        roundResetGs.roundMarker = 12;
        guardCtx.endGameRound(roundResetGs);
        const nextRoundSin = roundResetGs.players.find(p => p.type === '時之惡');
        assert(nextRoundSin, '換局護盾測試需要時之惡角色');
        assert.equal(
            nextRoundSin.d6Die,
            Math.max(2, Math.min(nextRoundSin.gearCards, 6)),
            '第 2 局起時之惡開局護盾亦應為 clamp(GP, 2, 6)'
        );

        // 受詛者保護 GP=0 鄰近/同格時魔回歸測試
        const sczProtectGs = {
            gameMode: '5P',
            gameRound: 1,
            roundMarker: 1,
            sinTargetingMode: 'default',
            clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
            players: [
                { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時針', isEjected: false, gearCards: 0, mana: 0, d6Die: null, currentClockPosition: 12, hourCards: [] },
                { id: 'SCZ', name: '受詛者', type: '受詛者', roleCard: '受詛者', isEjected: false, gearCards: 5, mana: 5, d6Die: 5, currentClockPosition: 1, hourCards: [], isHuman: true },
                { id: 'sin', name: '時之惡', type: '時之惡', roleCard: '時之惡', isEjected: false, gearCards: 4, mana: 4, d6Die: 5, currentClockPosition: 6, hourCards: [] }
            ]
        };
        guardCtx.deductGearCards(sczProtectGs);
        assert.equal(sczProtectGs.waitingCursedProtectChoice, true, 'GP=0 時魔在位置 12、受詛者在相鄰位置 1 時應觸發保護選擇');
        guardCtx.handleHumanCursedProtectChoice(sczProtectGs, 'SM_1');
        assert.equal(sczProtectGs.waitingCursedProtectChoice, false, '選擇保護後應解除等待並完成結算');
        assert.equal(sczProtectGs.players[0].isEjected, false, '受保護的 0 GP 時魔應免於受罰不被吞噬');
        assert.equal(sczProtectGs.players[0].gearCards, 0);
        assert.equal(sczProtectGs.players[1].d6Die, 3, '受詛者消耗 2 點護盾 (5 -> 3)');
        assert.equal(sczProtectGs.players[1].score, 1, '受詛者守護回饋應獲得 +1 積分');

        // 受詛者消耗 3 MP 補盾 (+1) 回歸測試
        guardCtx.GAME_CONFIG.gameMode = '5P';
        guardCtx.GAME_CONFIG.enableAbilities = true;
        const sczShieldGs = guardCtx.initializeGame('5P');
        const sczActor = sczShieldGs.players.find(p => p.type === '受詛者');
        sczActor.mana = 4;
        sczActor.d6Die = 2;
        sczActor.specialAbilityUsed = false;
        assert.equal(guardCtx.activateCursedShieldAbility(sczShieldGs, sczActor.id), true, '受詛者出牌前應可消耗 3 MP 讓護盾 +2');
        assert.equal(sczActor.mana, 1);
        assert.equal(sczActor.d6Die, 4);
        assert.equal(guardCtx.activateCursedShieldAbility(sczShieldGs, sczActor.id), false, '每回合限一次，重複發動應失敗');

        // 多幼體同回合進化優先序回歸測試：先比當回合出牌點數較大者，同分比 GP 較低者
        guardCtx.GAME_CONFIG.gameMode = '5P';
        const evoOrderGs = guardCtx.initializeGame('5P');
        const sm1 = evoOrderGs.players.find(p => p.id === 'SM_1');
        const sm2 = evoOrderGs.players.find(p => p.id === 'SM_2');
        const precious3 = [
            { type: 'hour', number: 1, ageGroup: '幼年', isPrecious: true },
            { type: 'hour', number: 6, ageGroup: '少年', isPrecious: true },
            { type: 'hour', number: 9, ageGroup: '青年', isPrecious: true }
        ];
        sm1.hourCards = [...precious3];
        sm2.hourCards = [...precious3];
        sm1.targetRoleName = '時針';
        sm2.targetRoleName = '時針';
        sm1.lastTurnBidValue = 20;
        sm1.gearCards = 3;
        sm2.lastTurnBidValue = 50;
        sm2.gearCards = 5;
        evoOrderGs.players.forEach(p => { if (p.id !== 'SM_1' && p.id !== 'SM_2') p.isEjected = true; });
        guardCtx.inRoundEndActions(evoOrderGs);
        assert.equal(sm2.roleCard, '時針', '同回合多幼體進化應由出牌點數較大的 SM_2 (50 > 20) 優先搶下時針');
        assert.notEqual(sm1.roleCard, '時針', 'SM_1 不得重複取得已被搶走的時針身份');

        // 小時卡 12 死亡出現時：時之惡以外角色能力封鎖回歸測試
        guardCtx.GAME_CONFIG.gameMode = '5P';
        guardCtx.GAME_CONFIG.enableAbilities = true;
        const deathGs = guardCtx.initializeGame('5P');
        // 塞入 12 死亡卡在牌庫頂端使 startRound 必定抽出
        deathGs.hourDeck.push({ type: 'hour', number: 12, ageGroup: '死亡', isPrecious: false });
        deathGs.hourDeck.push({ type: 'hour', number: 2, ageGroup: '幼年', isPrecious: false });
        deathGs.players.forEach(p => { p.mana = 4; p.gearCards = 4; });
        const deathSin = deathGs.players.find(p => p.type === '時之惡');
        if (deathSin) deathSin.mana = 2; // 讓 AI 不因封印搶先而直接測 12 死亡觸發
        guardCtx.startRound(deathGs);
        assert.equal(deathGs.abilityMarker, true, '抽出 12 死亡卡時應自動開啟能力封鎖');
        assert.equal(deathGs.deathCardSealedThisRound, true, '應標記 deathCardSealedThisRound');
        // 驗證幼體自動護盾與受詛者保護在封鎖下皆不能觸發
        const youngDemon = deathGs.players.find(p => p.type === '時魔');
        youngDemon.gearCards = 0;
        youngDemon.mana = 4;
        youngDemon.shieldUsed = false;
        youngDemon.currentClockPosition = 12;
        const sczBlocked = deathGs.players.find(p => p.type === '受詛者');
        sczBlocked.currentClockPosition = 1;
        sczBlocked.d6Die = 4;
        if (deathSin) deathSin.currentClockPosition = 6;
        deathGs.sinTargetingMode = 'default';
        guardCtx.deductGearCards(deathGs);
        assert.equal(deathGs.waitingCursedProtectChoice, false, '12 死亡封鎖下受詛者不得發動保護能力');
        assert.equal(youngDemon.shieldUsed, false, '12 死亡封鎖下幼體不得發動自動防禦');
        assert.equal(youngDemon.isEjected, true, '12 死亡封鎖下 0 GP 時魔受罰應被吞噬');

        // 分針目標搜尋輔助函式驗證（僅可移動至緊鄰且有牌的格子，含 1↔12 邊界相連、不跨空格）
        const minTargetClock = Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] }));
        minTargetClock[0].cards.push({ number: 1 });
        minTargetClock[3].cards.push({ number: 4 });
        minTargetClock[5].cards.push({ number: 6 });
        minTargetClock[6].cards.push({ number: 7 });
        minTargetClock[11].cards.push({ number: 12 });
        assert.equal(guardCtx.findMinuteHandTargetPosition({ clockFace: minTargetClock }, 5, 'ccw'), 4);
        assert.equal(guardCtx.findMinuteHandTargetPosition({ clockFace: minTargetClock }, 5, 'cw'), 6);
        assert.equal(guardCtx.findMinuteHandTargetPosition({ clockFace: minTargetClock }, 9, 'ccw'), null);
        assert.equal(guardCtx.findMinuteHandTargetPosition({ clockFace: minTargetClock }, 1, 'ccw'), 12);
        assert.equal(guardCtx.findMinuteHandTargetPosition({ clockFace: minTargetClock }, 12, 'cw'), 1);

        // 5P_ANGEL 天使開局位於鐘面外，受罰應扣除 1 GP
        guardCtx.GAME_CONFIG.gameMode = '5P_ANGEL';
        const angelGs = guardCtx.initializeGame('5P_ANGEL');
        const angelPlayer = angelGs.players.find(p => p.type === '天使');
        assert(angelPlayer, '5P_ANGEL 應產生天使角色');
        assert.equal(angelPlayer.currentClockPosition, null, '天使開局應於鐘面外待命');
        const initAngelGp = angelPlayer.gearCards;
        angelGs.players.forEach(p => {
            p.currentClockPosition = (p.id === angelPlayer.id) ? 12 : 1;
            p.mana = 0;
        });
        angelGs.sinTargetingMode = 'default';
        guardCtx.deductGearCards(angelGs);
        assert.equal(angelPlayer.gearCards, initAngelGp - 1, '天使成為懲罰目標時應扣除 1 GP');

        // 種子亂數可重現性驗證
        guardCtx.setRandomSeed(123456);
        const seqA = [guardCtx.getRandom(), guardCtx.getRandom(), guardCtx.getRandomInt(60)];
        guardCtx.setRandomSeed(123456);
        const seqB = [guardCtx.getRandom(), guardCtx.getRandom(), guardCtx.getRandomInt(60)];
        assert.deepEqual(seqA, seqB, '相同種子應產生完全一致的亂數序列');
        guardCtx.clearRandomSeed();

        // GameScheduler 集中排程與重開新局自動清除驗證
        let staleFired = false;
        const pendingBefore = guardCtx.GameScheduler.pendingCount();
        guardCtx.GameScheduler.schedule(() => { staleFired = true; }, 50);
        assert.equal(guardCtx.GameScheduler.pendingCount(), pendingBefore + 1, 'GameScheduler 應追蹤待執行計時器');
        guardCtx.initializeGame('5P');
        assert.equal(guardCtx.GameScheduler.pendingCount(), 0, 'initializeGame 應清除所有殘留計時器');
        while (guardTimerQueue.length > 0) {
            guardTimerQueue.shift().fn();
        }
        assert.equal(staleFired, false, '重開新局後舊計時器不應再被觸發');
    }

    return `${scenarios.length} 場完整對局壓力測試通過 (seed=${baseSeed})，0 例外 / 0 死鎖 (累計推進 ${totalTurnsSimulated} 步)`;
}

