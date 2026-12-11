import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readProjectFile } from './utils.js';

// =========================================================
// 關卡 7：多模式開局、卡牌分配與 AI 決策不變量測試
// =========================================================
export function stage7GameplayInvariantTest() {
    const modes = [
        { mode: '5P', players: 5, cardsPerPlayer: 12, hourCards: 36 },
        { mode: '5P_ANGEL', players: 5, cardsPerPlayer: 12, hourCards: 36 },
        { mode: '4P', players: 4, cardsPerPlayer: 13, hourCards: 36 },
        { mode: '3P', players: 3, cardsPerPlayer: 13, hourCards: 24 },
        { mode: 'PURE_3P', players: 3, cardsPerPlayer: 13, hourCards: 24 },
        { mode: 'PURE_4P', players: 4, cardsPerPlayer: 13, hourCards: 24 },
        { mode: 'PURE_5P', players: 5, cardsPerPlayer: 12, hourCards: 24 }
    ];

    let timerId = 0;
    const timerQueue = [];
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
        setTimeout: (fn) => { const id = ++timerId; timerQueue.push({ id, fn }); return id; },
        clearTimeout: (id) => {
            const index = timerQueue.findIndex(item => item.id === id);
            if (index >= 0) timerQueue.splice(index, 1);
        },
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
        'js/core/ai_engine.js',
        'js/core/penalty.js',
        'js/core/game.js'
    ]) {
        vm.runInContext(readProjectFile(rel), ctx);
    }

    let checkedModes = 0;
    for (const scenario of modes) {
        const { mode, players: expectedPlayers, cardsPerPlayer, hourCards: expectedHourCards } = scenario;
        ctx.setRandomSeed(20261205 + checkedModes * 997);
        ctx.GAME_CONFIG.gameMode = mode;
        ctx.GAME_CONFIG.enableAbilities = true;
        ctx.GAME_CONFIG.aiDifficulty = 'normal';
        ctx.GAME_CONFIG.testMode = false;
        ctx.GAME_CONFIG.tutorialMode = false;
        ctx.GAME_CONFIG.threePStartingRole = '時針';
        ctx.setHumanPlayerId('SM_1');

        const gs = ctx.initializeGame(mode);
        assert.equal(gs.gameMode, mode, `${mode} 初始化後的模式識別必須保持一致`);
        assert.equal(gs.players.length, expectedPlayers, `${mode} 玩家數量錯誤`);
        assert.equal(gs.hourDeck.length, expectedHourCards, `${mode} 小時牌庫張數錯誤`);

        const minuteCards = [...gs.minuteDeck, ...gs.players.flatMap(player => player.hand)];
        assert.equal(minuteCards.length, 60, `${mode} 開局分鐘卡總數必須為 60`);
        assert.equal(new Set(minuteCards.map(card => card.value)).size, 60, `${mode} 開局分鐘卡不得重複或遺失`);
        assert.deepEqual(
            minuteCards.map(card => card.value).sort((a, b) => a - b),
            Array.from({ length: 60 }, (_, index) => index + 1),
            `${mode} 開局分鐘卡必須完整涵蓋 1 至 60`
        );

        for (const player of gs.players) {
            assert.equal(player.hand.length, cardsPerPlayer, `${mode} 玩家 ${player.id} 起始手牌張數錯誤`);
            const expectedGear = Math.floor(player.hand.reduce((sum, card) => sum + card.gear, 0));
            assert.equal(player.gearCards, expectedGear, `${mode} 玩家 ${player.id} 起始 GP 與手牌齒輪總值不一致`);
            assert(Number.isFinite(player.mana) && player.mana >= 0, `${mode} 玩家 ${player.id} 初始 MP 無效`);
            if (mode.startsWith('PURE')) {
                assert.equal(player.mana, 0, `${mode} 純競標玩家不得持有 MP`);
                assert.equal(player.d6Die, null, `${mode} 純競標玩家不得持有護盾骰`);
                assert.equal(player.currentClockPosition, null, `${mode} 純競標玩家開局不得預先佔據鐘面`);
                assert.equal(player.type, 'pure', `${mode} 玩家類型必須為 pure`);
            } else {
                const expectedInitMp = player.type === '天使' ? player.gearCards * 2 : player.gearCards;
                assert.equal(player.mana, expectedInitMp, `${mode} 玩家 ${player.id} 初始 MP 必須等於預期開局 MP 上限`);
            }
        }

        const hourCounts = new Map();
        for (const card of gs.hourDeck) {
            assert.equal(card.type, 'hour', `${mode} 小時牌庫含有非小時卡`);
            assert(Number.isInteger(card.number) && card.number >= 1 && card.number <= 12, `${mode} 小時卡刻度超出 1 至 12`);
            hourCounts.set(card.number, (hourCounts.get(card.number) || 0) + 1);
        }
        for (let number = 1; number <= 12; number++) {
            assert.equal(hourCounts.get(number), (mode === '4P' || mode === '5P' || mode === '5P_ANGEL') ? 3 : 2, `${mode} 刻度 ${number} 的小時卡張數錯誤`);
        }

        if (mode === '4P' || mode === '5P' || mode === '5P_ANGEL') {
            assert.equal(gs.hourDeck.filter(card => card.isPrecious).length, 12, `${mode} 小時牌庫應有 12 張珍貴卡`);
            for (let number = 1; number <= 12; number++) {
                assert.equal(gs.hourDeck.filter(card => card.number === number && card.isPrecious).length, 1, `${mode} 刻度 ${number} 應恰有 1 張珍貴卡`);
            }
            const ageCounts = Object.fromEntries(['幼年', '少年', '青年', '中年', '死亡'].map(age => [age, gs.hourDeck.filter(card => card.ageGroup === age).length]));
            assert.deepEqual(ageCounts, { 幼年: 5, 少年: 10, 青年: 10, 中年: 10, 死亡: 1 }, `${mode} 小時卡時代分布錯誤`);
            assert.equal(gs.hourDeck.filter(card => card.ageGroup === '死亡' && card.number === 12).length, 1, `${mode} 小時牌庫應有唯一一張 12 號死亡卡`);
        } else {
            assert.equal(gs.hourDeck.filter(card => card.isPrecious).length, 0, `${mode} 不應使用珍貴小時卡`);
        }

        if (mode === '5P_ANGEL') {
            assert.equal(gs.players.filter(p => p.type === '時魔').length, 2, '5P_ANGEL 應有 2 名時魔');
            assert.equal(gs.players.filter(p => p.type === '時之惡').length, 1, '5P_ANGEL 應有 1 名時之惡');
            assert.equal(gs.players.filter(p => p.type === '受詛者').length, 1, '5P_ANGEL 應有 1 名受詛者');
            assert.equal(gs.players.filter(p => p.type === '天使').length, 1, '5P_ANGEL 應有 1 名天使');
        }
        if (mode === '3P') {
            const roles = gs.players.map(player => player.roleCard);
            assert.equal(new Set(roles).size, 3, '3P 三種指針身份必須各自唯一');
            assert(gs.players.every(player => player.type === '時魔'), '3P 模式只能包含時魔玩家');
        }
        if (mode === '4P') {
            assert(!gs.players.some(player => player.type === '受詛者'), '4P 模式不得包含受詛者');
            assert.equal(ctx.getClockSpotEraDotsState(gs, 12).length, 3, '4P 應提供時代微光點狀態');
            const youngDemon = gs.players.find(player => player.id === 'SM_1');
            youngDemon.hourCards = gs.hourDeck.filter(card => card.isPrecious).slice(0, 3).map(card => ({ ...card }));
            assert.equal(ctx.checkEvolutionCondition(youngDemon).met, true, '4P 幼體收集 3 張珍貴卡應達成銘記珍重');
            assert.equal(ctx.attemptRoleUpgrade(youngDemon, gs), true, '4P 幼體應可依珍貴卡配方進化');
            assert(['時針', '分針', '秒針'].includes(youngDemon.roleCard), '4P 幼體進化後應取得指針身份');
            assert.equal(youngDemon.hourCards.length, 0, '4P 幼體進化後應交還收集的小時卡');
        }

        const player = gs.players[0];
        const originalHandValues = player.hand.map(card => card.value);
        const aiPlayer = { ...player, hand: player.hand.map(card => ({ ...card })), hourCards: [] };
        const chosenMinute = ctx.makeAIChoice(aiPlayer, gs);
        assert(chosenMinute && Number.isInteger(chosenMinute.value), `${mode} AI 必須選出有效分鐘卡`);
        assert(originalHandValues.includes(chosenMinute.value), `${mode} AI 選出的分鐘卡必須來自原始手牌`);
        assert.equal(aiPlayer.hand.length, cardsPerPlayer - 1, `${mode} AI 出牌後應只移除一張測試手牌`);
        assert.deepEqual(player.hand.map(card => card.value), originalHandValues, `${mode} AI 測試不得修改原始玩家手牌`);

        const drawnCards = gs.hourDeck.slice(0, 2).map(card => ({ ...card }));
        const drawnValues = drawnCards.map(card => card.number);
        const chosenHour = ctx.chooseHourCardForAI(gs, player, drawnCards);
        assert(chosenHour && drawnValues.includes(chosenHour.number), `${mode} AI 必須從候選小時卡中挑選`);
        assert.equal(drawnCards.length, 1, `${mode} AI 挑牌後候選清單必須只減少一張`);

        checkedModes++;
    }

    return `${checkedModes} 種模式開局資料、分鐘卡完整性、小時卡配置及 AI 出牌／挑牌不變量通過`;
}
