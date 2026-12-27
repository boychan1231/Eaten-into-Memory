import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readProjectFile } from './utils.js';
import { resolveMatchOutcome } from '../balance_report.js';
import { HeadlessGameEngine } from '../../server/game_engine.js';

// =========================================================
// 關卡 8：勝利條件、終局結算與線上結果一致性測試
// =========================================================
export async function stage8VictoryAccountingTest() {
    function assertSameIds(actual, expected, message) {
        const actualIds = Array.from(actual);
        const expectedIds = Array.from(expected);
        assert.equal(actualIds.length, expectedIds.length, message);
        for (const id of expectedIds) {
            assert(actualIds.includes(id), message);
        }
    }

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

    function createGame(mode, seed) {
        ctx.setRandomSeed(seed);
        ctx.GAME_CONFIG.gameMode = mode;
        ctx.GAME_CONFIG.enableAbilities = false;
        ctx.GAME_CONFIG.aiDifficulty = 'normal';
        ctx.GAME_CONFIG.testMode = false;
        ctx.GAME_CONFIG.tutorialMode = false;
        ctx.GAME_CONFIG.threePStartingRole = '時針';
        ctx.setHumanPlayerId('SM_1');
        return ctx.initializeGame(mode);
    }

    // 1. 純競標最終積分相同時，沿用遊戲既有的吞噬次數及單局最高 GP 平手判定。
    const pureTie = createGame('PURE_3P', 20261205);
    pureTie.players.forEach((player, index) => {
        player.score = index < 2 ? 9 : 3;
        player.ejectionCount = 0;
        player.bestRoundGear = 4;
    });
    ctx.endGame(pureTie);
    assertSameIds(pureTie.winners, pureTie.players.slice(0, 2).map(player => player.id), '純競標積分與平手條件應產生一致的勝者名單');
    assert.equal(pureTie.victoryType, 'score', '純競標終局應標記為積分勝利');
    assert.equal(pureTie.winReason, 'pure_final_score', '純競標終局應保留專屬勝利原因');
    assert.equal(pureTie.isScoreTie, true, '純競標同分且平手條件相同時應標記平手');
    const pureOutcome = resolveMatchOutcome(pureTie);
    assert.equal(pureOutcome.isTie, true, '平衡報告必須識別純競標積分平手');

    // 2. 時之惡被吞噬時，時魔陣營獲勝，且本局 GP 必須先完成結算。
    const demonWin = createGame('5P', 20261206);
    const sin = demonWin.players.find(player => player.type === '時之惡');
    sin.isEjected = true;
    sin.gearCards = 0;
    ctx.checkEjectionAndWinCondition(demonWin);
    const demonIds = demonWin.players.filter(player => player.type === '時魔').map(player => player.id).sort();
    assert.equal(demonWin.gameEnded, true, '時之惡被吞噬後必須結束遊戲');
    assert.equal(demonWin.victoryType, 'faction', '時之惡被吞噬後應記錄陣營勝利');
    assert.equal(demonWin.victoryTeam, '時魔', '時之惡被吞噬後應由時魔陣營獲勝');
    assertSameIds(demonWin.winners, demonIds, '時魔陣營勝者應包含所有時魔席位');
    assert.equal(demonWin.scoreHistory.length, 1, '特殊勝利必須先完成當局分數歷程');
    assert.equal(demonWin.endGameFinalized, true, '特殊勝利完成當局結算後應只終結一次');

    // 3. 時魔全數被吞噬時，時之惡獲勝，且勝者名單不依最高總分重新覆寫。
    const sinWin = createGame('5P', 20261207);
    const timeDemons = sinWin.players.filter(player => player.type === '時魔');
    timeDemons.forEach(player => {
        player.isEjected = true;
        player.hasEverBeenEjected = true;
        player.gearCards = 0;
    });
    sinWin.roundHadTimeDemonEjection = true;
    ctx.checkEjectionAndWinCondition(sinWin);
    const sinWinnerIds = sinWin.players.filter(player => player.type === '時之惡').map(player => player.id);
    assert.equal(sinWin.victoryType, 'faction', '時魔全滅後應記錄陣營勝利');
    assert.equal(sinWin.victoryTeam, '時之惡', '時魔全滅後應由時之惡陣營獲勝');
    assertSameIds(sinWin.winners, sinWinnerIds, '時之惡陣營勝者名單必須保留');
    assert.equal(resolveMatchOutcome(sinWin).winTag, '時之惡陣營勝利', '平衡報告必須正確分類時之惡陣營勝利');

    // 4. 純競標只剩一名存活者屬於「本局提早結束」，不應誤判為整場遊戲結束。
    const pureRound = createGame('PURE_3P', 20261208);
    pureRound.players[0].gearCards = 3;
    pureRound.players[1].isEjected = true;
    pureRound.players[1].gearCards = 0;
    pureRound.players[2].isEjected = true;
    pureRound.players[2].gearCards = 0;
    ctx.checkEjectionAndWinCondition(pureRound);
    assert.equal(pureRound.gameEnded, false, '純競標提早結束只應結算當局，不應提前結束整場遊戲');
    assert.equal(pureRound.gameRound, 2, '純競標提早結算後應推進下一局');
    assert.equal(pureRound.scoreHistory.length, 1, '純競標提早結束必須寫入當局分數歷程');
    assert.equal(pureRound.scoreHistory[0].players.find(player => player.id === pureRound.players[0].id).roundScore, 3, '純競標存活者應依當局 GP 得分');
    assert.deepEqual(Array.from(pureRound.winners), [], '純競標單局生存結果不可提前寫成整場勝者');

    // 5. 3P 全員被吞噬時，仍須結算當局並以累積積分產生最終勝者。
    const threeP = createGame('3P', 20261209);
    threeP.players.forEach((player, index) => {
        player.isEjected = true;
        player.hasEverBeenEjected = true;
        player.gearCards = 0;
        player.score = index === 1 ? 7 : 10;
    });
    ctx.checkEjectionAndWinCondition(threeP);
    assert.equal(threeP.gameEnded, true, '3P 全員被吞噬時必須結束遊戲');
    assert.equal(threeP.winReason, 'all_time_demons_ejected', '3P 終局原因必須保留全員被吞噬');
    assertSameIds(threeP.winners, [threeP.players[0].id, threeP.players[2].id], '3P 全員被吞噬後應按累積積分判定勝者');
    assert.equal(threeP.scoreHistory.length, 1, '3P 特殊終局必須完成當局分數歷程');

    // 6. 線上 GAME_OVER 事件必須沿用核心勝者與勝利類型。
    const online = new HeadlessGameEngine({ mode: 'PURE_3P', seed: 20261210 });
    const onlineWinnerId = online.gs.players[0].id;
    online._runWithDiff(() => {
        online.ctx.recordGameVictory(online.gs, {
            type: 'score',
            reason: 'pure_final_score',
            winnerIds: [onlineWinnerId]
        });
    });
    const gameOver = online.consumeEvents().find(event => event.type === 'GAME_OVER');
    assert(gameOver, '線上引擎必須發出 GAME_OVER 事件');
    assertSameIds(gameOver.winners, [onlineWinnerId], '線上 GAME_OVER 勝者必須採用核心勝者名單');
    assert.equal(gameOver.victoryType, 'score', '線上 GAME_OVER 必須包含勝利類型');
    assert.equal(gameOver.winReason, 'pure_final_score', '線上 GAME_OVER 必須包含勝利原因');

    // 7. 舊資料沒有勝者欄位時，報告仍可按正式積分規則回退判定。
    const legacyOutcome = resolveMatchOutcome({
        gameMode: '5P',
        players: [{ id: 'A', score: 5 }, { id: 'B', score: 5 }, { id: 'C', score: 1 }]
    });
    assert.equal(legacyOutcome.isTie, true, '舊版無勝者欄位的積分平手資料仍須正確識別');

    // 8. 5P_ANGEL 勝利口徑：時魔全滅時之惡陣營勝、時之惡被吞噬時魔陣營勝（不含天使），以及天使被扣 GP 1:1 終局積分勝。
    const angelSinWin = createGame('5P_ANGEL', 20261211);
    angelSinWin.players.filter(p => p.type === '時魔').forEach(p => {
        p.isEjected = true;
        p.hasEverBeenEjected = true;
        p.gearCards = 0;
    });
    angelSinWin.roundHadTimeDemonEjection = true;
    ctx.checkEjectionAndWinCondition(angelSinWin);
    assert.equal(angelSinWin.victoryType, 'faction', '5P_ANGEL 時魔全滅後應記錄陣營勝利');
    assert.equal(angelSinWin.victoryTeam, '時之惡', '5P_ANGEL 時魔全滅後應由時之惡陣營獲勝');
    assert.equal(resolveMatchOutcome(angelSinWin).winTag, '時之惡陣營勝利', '5P_ANGEL 時之惡陣營勝必須正確分類');

    const angelScoreWin = createGame('5P_ANGEL', 20261212);
    const angelPlayer = angelScoreWin.players.find(p => p.type === '天使');
    angelScoreWin.players.forEach(p => { p.score = 2; p.gearCards = 1; p.deductedGearCount = 0; });
    angelPlayer.score = 0;
    angelPlayer.gearCards = 0;
    angelPlayer.deductedGearCount = 8; // 局終以被扣 GP 1:1 換分 → 8 分獨佔最高
    angelScoreWin.roundHadTimeDemonEjection = true;
    angelScoreWin.gameRound = 5;
    ctx.endGameRound(angelScoreWin);
    assert.equal(angelScoreWin.gameEnded, true, '5P_ANGEL 第 5 局結算後必須結束遊戲');
    assert.equal(angelPlayer.score, 8, '天使局終必須以被扣 GP 1:1 計分');
    assertSameIds(angelScoreWin.winners, [angelPlayer.id], '5P_ANGEL 天使最高分時必須列入積分勝者');

    // 9. 4P 模式時之惡被吞噬時，3 位時魔皆須列入時魔陣營勝者。
    const fourPDemonWin = createGame('4P', 20261213);
    const fourPSin = fourPDemonWin.players.find(p => p.type === '時之惡');
    fourPSin.isEjected = true;
    fourPSin.gearCards = 0;
    ctx.checkEjectionAndWinCondition(fourPDemonWin);
    const fourPDemonIds = fourPDemonWin.players.filter(p => p.type === '時魔').map(p => p.id);
    assert.equal(fourPDemonWin.victoryType, 'faction', '4P 時之惡被吞噬後應記錄陣營勝利');
    assert.equal(fourPDemonWin.victoryTeam, '時魔', '4P 時之惡被吞噬後應由時魔陣營獲勝');
    assertSameIds(fourPDemonWin.winners, fourPDemonIds, '4P 時魔陣營勝者應包含全體 3 名時魔');

    // 10. 線上引擎視野快照應包含 d6Die／hasEverBeenEjected／shieldUsed，且支援出牌前時之惡異能與出牌後階段攔截
    {
        const online5p = new HeadlessGameEngine({
            mode: '5P',
            enableAbilities: true,
            seed: 20261214,
            humanPlayers: [
                { controllerId: 'c1', name: 'P1' },
                { controllerId: 'c2', name: 'P2' },
                { controllerId: 'c3', name: 'P3' },
                { controllerId: 'c4', name: 'P4' },
                { controllerId: 'c5', name: 'P5' }
            ]
        });
        const sinSeat = online5p.gs.players.find(p => p.type === '時之惡');
        const sczSeat = online5p.gs.players.find(p => p.type === '受詛者');
        const demonSeat = online5p.gs.players.find(p => p.type === '時魔');
        sinSeat.mana = 5;
        online5p.gs.abilityMarker = false;
        online5p.gs.deathCardSealedThisRound = false;

        const snap = online5p.getStateForController('R1', 'c4');
        const snapSin = snap.players.find(p => p.seatId === sinSeat.id);
        const snapScz = snap.players.find(p => p.seatId === sczSeat.id);
        const snapDemon = snap.players.find(p => p.seatId === demonSeat.id);
        assert.equal(typeof snapSin.d6Die, 'number', '線上視野快照應包含時之惡 d6Die');
        assert.equal(typeof snapScz.d6Die, 'number', '線上視野快照應包含受詛者 d6Die');
        assert.equal(snapDemon.d6Die, null, '線上視野快照中時魔 d6Die 應為 null');
        assert.equal(typeof snapDemon.hasEverBeenEjected, 'boolean', '線上視野快照應包含 hasEverBeenEjected');
        assert.equal(typeof snapDemon.shieldUsed, 'boolean', '線上視野快照應包含 shieldUsed');

        const sinCtrl = online5p.seatToController.get(sinSeat.id);
        const pullRes = online5p.useAbility(sinCtrl, { ability: 'SIN_TARGETING' });
        assert.equal(pullRes.ok, true, '線上時之惡於 phase=minute 出牌前應可成功發動惡之牽引');
        assert.equal(online5p.gs.sinTargetingMode, 'sin', '發動惡之牽引後應切換 sinTargetingMode');

        // 出牌離開 pendingMinuteSeatIds 後，應禁止再發動出牌前異能
        const bidRes = online5p.playMinuteCard(sinCtrl, { value: sinSeat.hand[0].value });
        assert.equal(bidRes.ok, true);
        const pullAfterBid = online5p.useAbility(sinCtrl, { ability: 'SIN_TARGETING' });
        assert.equal(pullAfterBid.ok, false, '出牌後不得再發動惡之牽引');

        // 另開一局測試線上時之惡 SIN_SEAL 及時針 HOUR_HAND_BOTTOM 階段檢核
        const onlineSeal = new HeadlessGameEngine({
            mode: '5P',
            enableAbilities: true,
            seed: 20261215,
            humanPlayers: [
                { controllerId: 'c1', name: 'P1' },
                { controllerId: 'c2', name: 'P2' },
                { controllerId: 'c3', name: 'P3' },
                { controllerId: 'c4', name: 'P4' }
            ]
        });
        const sealSin = onlineSeal.gs.players.find(p => p.type === '時之惡');
        sealSin.mana = 5;
        onlineSeal.gs.abilityMarker = false;
        const sealCtrl = onlineSeal.seatToController.get(sealSin.id);
        const sealRes = onlineSeal.useAbility(sealCtrl, { ability: 'SIN_SEAL' });
        assert.equal(sealRes.ok, true, '線上時之惡於 phase=minute 出牌前應可成功發動封鎖');
        assert.equal(onlineSeal.gs.abilityMarker, true, '發動封鎖後應開啟 abilityMarker');

        const online3p = new HeadlessGameEngine({
            mode: '3P',
            enableAbilities: true,
            seed: 20261216,
            humanPlayers: [{ controllerId: 'c1', name: 'P1' }]
        });
        const p1Seat = online3p.gs.players[0];
        p1Seat.roleCard = '時針';
        p1Seat.mana = 5;
        online3p.gs.abilityMarker = false;
        assert.equal(online3p.useAbility('c1', { ability: 'HOUR_HAND_BOTTOM' }).ok, true, '線上時針出牌前應可發動頂牌移底');
        assert.equal(online3p.playMinuteCard('c1', { value: p1Seat.hand[0].value }).ok, true);
        assert.equal(online3p.useAbility('c1', { ability: 'HOUR_HAND_BOTTOM' }).ok, false, '線上時針出牌後不得再發動頂牌移底');
    }

    // 11. 線上受詛者面對 2 名可守護的 0 GP 時魔時斷線接管，必須全部處理完畢不死鎖
    {
        const onlineScz = new HeadlessGameEngine({
            mode: '5P',
            enableAbilities: true,
            seed: 20261217,
            humanPlayers: [
                { controllerId: 'c1', name: 'D1' },
                { controllerId: 'c2', name: 'D2' },
                { controllerId: 'c3', name: 'D3' },
                { controllerId: 'c4', name: 'SIN' },
                { controllerId: 'c5', name: 'SCZ' }
            ]
        });
        const gs = onlineScz.gs;
        const scz = gs.players.find(p => p.type === '受詛者');
        const demons = gs.players.filter(p => p.type === '時魔');
        const sinP = gs.players.find(p => p.type === '時之惡');
        scz.d6Die = 4;
        scz.gearCards = 3;
        scz.currentClockPosition = 2;
        sinP.currentClockPosition = 1;
        demons[0].gearCards = 0;
        demons[0].mana = 0;
        demons[0].currentClockPosition = 10;
        demons[1].gearCards = 0;
        demons[1].mana = 0;
        demons[1].currentClockPosition = 10;
        demons[2].gearCards = 3;
        demons[2].currentClockPosition = 3;
        const spot10 = gs.clockFace.find(s => s.position === 10);
        spot10.cards.push({ number: 10, ageGroup: '少年', isPrecious: true, isLocked: true });

        gs.abilityMarker = false;
        gs.sinTargetingMode = 'default';
        onlineScz.pendingMinuteSeatIds.clear();
        onlineScz.ctx.deductGearCards(gs);
        assert.equal(gs.waitingCursedProtectChoice, true, '應先進入受詛者守護等待');
        assert.equal(gs.cursedProtectTargets.length, 2, '應有 2 名可守護的 0 GP 時魔');

        onlineScz.convertControllerToAI('c5');
        assert.equal(gs.waitingCursedProtectChoice, false, '受詛者斷線後應清空等待狀態，不得死鎖');
        assert.equal(gs.waitingCursedProtectPlayerId, null, '受詛者斷線後等待玩家 ID 應清空');
    }

    // 12. 語言無關角色純函式（isYoungTimeDemon / isEvolvedTimeDemon）與單一待命狀態（hasActivePendingPrompt / startRound）測試
    {
        assert.equal(ctx.isYoungTimeDemon({ type: '時魔', roleCard: '時魔幼體 1' }), true, '時魔幼體 1 應判為幼體時魔');
        assert.equal(ctx.isYoungTimeDemon({ type: '時魔', roleCard: '幼體 2' }), true, '幼體 2 應判為幼體時魔');
        assert.equal(ctx.isYoungTimeDemon({ type: '時魔', roleCard: 'Young Demon' }), true, 'Young Demon 應判為幼體時魔');
        assert.equal(ctx.isYoungTimeDemon({ type: '時魔', roleCard: '時針' }), false, '已進化時針不得判為幼體時魔');
        assert.equal(ctx.isEvolvedTimeDemon({ type: '時魔', roleCard: '時針' }), true, '時針應判為已進化時魔');
        assert.equal(ctx.isEvolvedTimeDemon({ type: '時魔', roleCard: 'Second Hand' }), true, 'Second Hand 應判為已進化時魔');

        assert.equal(ctx.hasActivePendingPrompt({ waitingSinPreRoundDiscard: true }), true, '4P 時之惡開局棄牌應判為待命狀態');
        assert.equal(ctx.hasActivePendingPrompt({ waitingAngelHumanBidFirst: true }), true, '5P_ANGEL 階段 1A 天使先出牌應判為待命狀態');
        assert.equal(ctx.hasActivePendingPrompt({ currentRoundAIChoices: null }), false, '空閒回合不應判為待命狀態');

        const blockedByDiscard = createGame('4P', 20261218);
        const beforeDeckLen = blockedByDiscard.hourDeck.length;
        blockedByDiscard.waitingSinPreRoundDiscard = true;
        blockedByDiscard.waitingSinPreRoundDiscardPlayerId = 'sin';
        ctx.startRound(blockedByDiscard);
        assert.equal(blockedByDiscard.hourDeck.length, beforeDeckLen, 'waitingSinPreRoundDiscard=true 時 startRound 不得抽牌推進');

        const blockedByAngelFirst = createGame('5P_ANGEL', 20261219);
        const beforeAngelDeckLen = blockedByAngelFirst.hourDeck.length;
        blockedByAngelFirst.waitingAngelHumanBidFirst = true;
        ctx.startRound(blockedByAngelFirst);
        assert.equal(blockedByAngelFirst.hourDeck.length, beforeAngelDeckLen, 'waitingAngelHumanBidFirst=true 時 startRound 不得抽牌推進');

        // 13. 已進化時魔單局及跨局不可再次進化或更換進化方向（含 hasEvolvedThisGame 雙重守衛）
        const noReEvolveGs = createGame('5P', 20261220);
        const evolvedDemon = noReEvolveGs.players.find(p => p.id === 'SM_1');
        evolvedDemon.roleCard = '時針';
        evolvedDemon.name = '時魔 1 (時針)';
        evolvedDemon.hasEvolvedThisGame = true;
        evolvedDemon.targetRoleName = '分針';
        evolvedDemon.hourCards = [
            { number: 1, ageGroup: '幼年', isPrecious: true },
            { number: 6, ageGroup: '少年', isPrecious: true },
            { number: 10, ageGroup: '中年', isPrecious: true }
        ];
        assert.equal(ctx.attemptRoleUpgrade(evolvedDemon, noReEvolveGs), false, '已進化時魔湊齊新條件時不得再次進化或更換方向');
        assert.equal(evolvedDemon.roleCard, '時針', '已進化時魔的 roleCard 不得被改寫');

        evolvedDemon.roleCard = '時魔幼體 1';
        assert.equal(ctx.attemptRoleUpgrade(evolvedDemon, noReEvolveGs), false, '即使 roleCard 異常殘留幼體字樣，hasEvolvedThisGame=true 仍必須攔截二次進化');

        // 14. 跨局鐘面位置與被吞噬後歸位規則：時之惡／受詛者保留位置，時魔重置為 null；若受詛者上局被吞噬（位置為 null），新一局回到位置 1
        const crossRoundGs = createGame('5P', 20261221);
        const crossScz = crossRoundGs.players.find(p => p.type === '受詛者');
        const crossSin = crossRoundGs.players.find(p => p.type === '時之惡');
        const crossDemon = crossRoundGs.players.find(p => p.type === '時魔');
        crossScz.isEjected = true;
        crossScz.currentClockPosition = null;
        crossSin.currentClockPosition = 7;
        crossDemon.currentClockPosition = 5;
        ctx.endGameRound(crossRoundGs);
        assert.equal(crossRoundGs.gameRound, 2, 'endGameRound 應進入第 2 局');
        assert.equal(crossScz.isEjected, false, '新一局開始時受詛者應解除被吞噬狀態');
        assert.equal(crossScz.currentClockPosition, 1, '上局被吞噬導致位置為 null 的受詛者，新一局應重返位置 1');
        assert.equal(crossSin.currentClockPosition, 7, '時之惡應保留上一局鐘面位置');
        assert.equal(crossDemon.currentClockPosition, null, '時魔應重置位置為 null 於新一局重新取得');

        const survivedSczGs = createGame('5P', 20261222);
        const survivedScz = survivedSczGs.players.find(p => p.type === '受詛者');
        survivedScz.isEjected = false;
        survivedScz.currentClockPosition = 9;
        ctx.endGameRound(survivedSczGs);
        assert.equal(survivedScz.currentClockPosition, 9, '上一局存活的受詛者應保留上一局鐘面位置 9');
    }

    // 15. Phase 3A：matchId、stateVersion 單一權威、eventId/eventThroughId、凍結局末摘要與 Fail-Closed 故障隔離
    {
        const syncEngine = new HeadlessGameEngine({
            mode: '5P',
            enableAbilities: true,
            seed: 20261227,
            humanPlayers: [
                { controllerId: 'sync_c1', name: '同步測試A' },
                { controllerId: 'sync_c2', name: '同步測試B' },
            ],
        });
        assert.equal(typeof syncEngine.matchId, 'string', 'HeadlessGameEngine 應簽發非空 matchId');
        assert(syncEngine.matchId.length > 0, 'matchId 不得為空字串');
        assert.equal(syncEngine.stateVersion, 1, '開局完成後 stateVersion 應為 1');
        const initEvents = syncEngine.consumeEvents();
        assert(initEvents.length >= 1, '開局應至少產生 ROUND_STARTED 事件');
        let lastInitEvId = 0;
        for (const ev of initEvents) {
            assert(Number.isInteger(ev.eventId) && ev.eventId > lastInitEvId, '開局 eventId 必須嚴格單調遞增');
            assert.equal(ev.stateVersion, 1, '開局事件應標記 stateVersion=1');
            lastInitEvId = ev.eventId;
        }
        const sInit = syncEngine.getStateForController('SYNC01', 'sync_c1');
        assert.equal(sInit.matchId, syncEngine.matchId, '快照應導出 matchId');
        assert.equal(sInit.stateVersion, 1, '快照應導出 stateVersion=1');
        assert.equal(sInit.eventThroughId, lastInitEvId, '快照 eventThroughId 應等於最後簽發之 eventId');
        assert.equal(sInit.isFaulted, false, '正常引擎 isFaulted 應為 false');
        const c2Seat = sInit.players.find(p => p.controllerId === 'sync_c2');
        assert.equal(c2Seat.hand, null, '戰爭迷霧：不得洩漏對手手牌');

        const bumpedVer = syncEngine.bumpRoomStateVersion();
        assert.equal(bumpedVer, 2, '受控 bumpRoomStateVersion() 應將版本推進至 2');
        assert.equal(syncEngine.stateVersion, 2, 'engine.stateVersion 應為 2');

        // 執行局末結算並確認凍結 lastRoundSummary / scoreHistory / lastCatchUpInfo / ROUND_ENDED.summary
        syncEngine._runWithDiff(() => {
            syncEngine.ctx.endGameRound(syncEngine.gs);
        });
        assert.equal(syncEngine.stateVersion, 3, 'endGameRound 交易完成後 stateVersion 應為 3');
        const roundEvents = syncEngine.consumeEvents();
        const roundEndedEv = roundEvents.find(e => e.type === 'ROUND_ENDED');
        assert(roundEndedEv, '跨局應產生 ROUND_ENDED 事件');
        assert(Array.isArray(roundEndedEv.summary) && roundEndedEv.summary.length === 5, 'ROUND_ENDED 應附帶凍結的 5 人 summary');
        assert.equal(roundEndedEv.stateVersion, 3, 'ROUND_ENDED 應標記 stateVersion=3');

        const sPostRound = syncEngine.getStateForController('SYNC01', 'sync_c1');
        assert.equal(sPostRound.eventThroughId, syncEngine.lastEmittedEventId, '快照 eventThroughId 應與引擎一致');
        assert(Array.isArray(sPostRound.lastRoundSummary) && sPostRound.lastRoundSummary.length === 5, '快照應導出 lastRoundSummary');
        assert(Array.isArray(sPostRound.scoreHistory) && sPostRound.scoreHistory.length >= 1, '快照應導出 scoreHistory');
        assert('lastCatchUpInfo' in sPostRound, '快照應包含 lastCatchUpInfo 欄位');
        assert.deepEqual(sPostRound.lastRoundSummary, roundEndedEv.summary, '快照 lastRoundSummary 應與 ROUND_ENDED.summary 一致');
        assert.equal(sPostRound.players.find(p => p.controllerId === 'sync_c2').hand, null, '跨局結算後仍不得洩漏對手手牌');

        // Fail-Closed 故障隔離測試（含內層重入拋錯冒泡）
        const verBeforeFault = syncEngine.stateVersion;
        const evIdBeforeFault = syncEngine.lastEmittedEventId;
        const evBufLenBeforeFault = syncEngine.eventBuffer.length;
        let caughtFault = null;
        try {
            syncEngine._runWithDiff(() => {
                syncEngine._emitEvent({ type: 'ABILITY_USED', seatId: 'SM_1', ability: 'FAULT_TEST' });
                syncEngine._runWithDiff(() => {
                    throw new Error('simulated_engine_fault');
                });
            });
        } catch (err) {
            caughtFault = err;
        }
        assert(caughtFault && caughtFault.message === 'simulated_engine_fault', '例外應向上拋出');
        assert.equal(syncEngine.isFaulted, true, '交易失敗後應永久進入 isFaulted=true');
        assert.equal(syncEngine._diffDepth, 0, 'finally 必須還原 _diffDepth=0');
        assert.equal(syncEngine.stateVersion, verBeforeFault, '失敗交易不得推進 stateVersion');
        assert.equal(syncEngine.lastEmittedEventId, evIdBeforeFault, '失敗交易應丟棄未提交 eventId');
        assert.equal(syncEngine.eventBuffer.length, evBufLenBeforeFault, '失敗交易應丟棄未提交事件');
        assert.equal(syncEngine.bumpRoomStateVersion(), null, '故障後 bumpRoomStateVersion 必須回傳 null');
        assert.equal(syncEngine.playMinuteCard('sync_c1', { value: 1 }).code, 'ENGINE_FAULTED', '故障後 playMinuteCard 必須拒絕');
        assert.equal(syncEngine.pickHourCard('sync_c1', 0).code, 'ENGINE_FAULTED', '故障後 pickHourCard 必須拒絕');
        assert.equal(syncEngine.useAbility('sync_c1', { ability: 'SET_TARGET_ROLE', role: '時針' }).code, 'ENGINE_FAULTED', '故障後 useAbility 必須拒絕');
        assert.equal(syncEngine.advanceNextRound().code, 'ENGINE_FAULTED', '故障後 advanceNextRound 必須拒絕');
        assert.equal(syncEngine.convertControllerToAI('sync_c1'), false, '故障後 convertControllerToAI 必須回傳 false');
        assert.equal(syncEngine.restoreControllerFromAI('sync_c3', 'SM_3'), false, '故障後 restoreControllerFromAI 必須回傳 false');
    }

    return '積分平手、4P／5P／5P_ANGEL 陣營與天使積分結算、純競標單局提早結算、3P 全員被吞噬、線上視野快照／異能階段／斷線防死鎖、Phase 3A 同步序號與故障隔離與 GAME_OVER 判定通過';
}
