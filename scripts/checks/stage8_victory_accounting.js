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

    // 2. 重製後已移除「吞噬時之惡」時魔特殊勝利：時之惡 GP 歸零或局末飢餓不觸發時魔陣營特殊勝。
    const noDemonSpecialWin = createGame('5P', 20261206);
    const sin = noDemonSpecialWin.players.find(player => player.type === '時之惡');
    sin.gearCards = 1;
    sin.isEjected = false;
    noDemonSpecialWin.roundHadTimeDemonEjection = false;
    ctx.checkEjectionAndWinCondition(noDemonSpecialWin);
    assert.equal(noDemonSpecialWin.gameEnded, false, '時之惡存活且時魔未全滅時不應提前結束遊戲');
    ctx.endGameRound(noDemonSpecialWin);
    assert.equal(noDemonSpecialWin.gameEnded, false, '局末飢餓將時之惡扣至 0 GP 後不可觸發舊時魔特殊勝利');
    assert.equal(sin.isEjected, false, '局末飢餓扣至 0 GP 後時之惡不可被吞噬出局');
    assert.equal(noDemonSpecialWin.scoreHistory.length, 1, '局末飢餓結算後應正常寫入該局分數歷程');
    assert.equal(
        noDemonSpecialWin.scoreHistory[0].players.find(p => p.id === sin.id).roundScore,
        0,
        '局末飢餓扣 2 GP 後最低扣至 0，該局得分為 0'
    );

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

    // 9. 4P 模式：已移除「吞噬時之惡」時魔特殊勝利，並保留「時魔全滅 → 時之惡陣營勝利」。
    const fourPNoDemonSpecial = createGame('4P', 20261213);
    const fourPSin = fourPNoDemonSpecial.players.find(p => p.type === '時之惡');
    fourPSin.gearCards = 0;
    fourPSin.isEjected = false;
    ctx.checkEjectionAndWinCondition(fourPNoDemonSpecial);
    assert.equal(fourPNoDemonSpecial.gameEnded, false, '4P 時之惡 GP 歸零不得觸發舊時魔陣營特殊勝利');
    assert.equal(fourPNoDemonSpecial.victoryType, null, '4P 時之惡 GP 歸零不應寫入陣營勝利');
    fourPNoDemonSpecial.players.filter(p => p.type === '時魔').forEach(p => {
        p.isEjected = true;
        p.hasEverBeenEjected = true;
        p.gearCards = 0;
    });
    ctx.checkEjectionAndWinCondition(fourPNoDemonSpecial);
    assert.equal(fourPNoDemonSpecial.gameEnded, true, '4P 時魔全滅時仍須由時之惡陣營獲勝');
    assert.equal(fourPNoDemonSpecial.victoryType, 'faction', '4P 時魔全滅應記錄陣營勝利');
    assert.equal(fourPNoDemonSpecial.victoryTeam, '時之惡', '4P 時魔全滅應由時之惡陣營獲勝');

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
        assert.equal(snapSin.d6Die, null, '重製後線上視野快照時之惡 d6Die 必為 null');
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

        // 14. 跨局鐘面位置與被吞噬後歸位規則：受詛者保留位置，時之惡與時魔重置為 null，且 removedHourCards 不回洗進小時牌庫
        const crossRoundGs = createGame('5P', 20261221);
        const crossScz = crossRoundGs.players.find(p => p.type === '受詛者');
        const crossSin = crossRoundGs.players.find(p => p.type === '時之惡');
        const crossDemon = crossRoundGs.players.find(p => p.type === '時魔');
        crossScz.isEjected = true;
        crossScz.currentClockPosition = null;
        crossSin.currentClockPosition = 7;
        crossDemon.currentClockPosition = 5;
        const removedCardSentinel = { number: 99, ageGroup: '青年', isPrecious: false };
        crossRoundGs.removedHourCards = [removedCardSentinel];
        ctx.endGameRound(crossRoundGs);
        assert.equal(crossRoundGs.gameRound, 2, 'endGameRound 應進入第 2 局');
        assert.equal(crossScz.isEjected, false, '新一局開始時受詛者應解除被吞噬狀態');
        assert.equal(crossScz.currentClockPosition, 1, '上局被吞噬導致位置為 null 的受詛者，新一局應重返位置 1');
        assert.equal(crossSin.currentClockPosition, null, '跨局不應保留時之惡鐘面位置（須重置為 null）');
        assert.equal(crossSin.d6Die, null, '跨局時之惡護盾須維持 null');
        assert.equal(crossDemon.currentClockPosition, null, '時魔應重置位置為 null 於新一局重新取得');
        assert.equal(
            crossRoundGs.hourDeck.some(c => c && c.number === 99),
            false,
            '已移出遊戲的 removedHourCards 跨局時不得回洗進 hourDeck'
        );
        assert.equal(crossRoundGs.removedHourCards.length, 1, '跨局後 removedHourCards 應保留移出紀錄');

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

    // 16. 時之惡重製規則完整性與線上 SIN_SKIP_BID_RECOVER 暗棄牌安全同步
    {
        // (a) 時之惡平常不在鐘面：未發動牽引吞噬贏得小時卡直接移出遊戲，且階段 5 預設處決仍命中最高刻度
        const offBoardGs = createGame('5P', 20261230);
        const obSin = offBoardGs.players.find(p => p.type === '時之惡');
        const obDemon = offBoardGs.players.find(p => p.type === '時魔');
        const obScz = offBoardGs.players.find(p => p.type === '受詛者');
        assert.equal(obSin.d6Die, null, '時之惡開局 d6Die 必為 null');
        assert.equal(obSin.currentClockPosition, null, '時之惡開局不在鐘面上');
        offBoardGs.sinTargetingMode = 'default';
        const wonCard = { number: 8, ageGroup: '青年', isPrecious: false };
        ctx.placeHourCardForPlayer(offBoardGs, obSin, wonCard);
        assert.equal(obSin.currentClockPosition, null, '未發動牽引吞噬時，時之惡贏得小時卡仍不進入鐘面');
        assert.equal(offBoardGs.removedHourCards.some(c => c.number === 8), true, '未發動牽引吞噬贏得的小時卡應移出至 removedHourCards');
        assert.equal(offBoardGs.clockFace[7].cards.length, 0, '移出遊戲的小時卡不應放上鐘面');

        obDemon.currentClockPosition = 11;
        obDemon.gearCards = 3;
        obDemon.mana = 0;
        obDemon.shieldUsed = true;
        obScz.currentClockPosition = 3;
        offBoardGs.players.forEach(p => { if (p !== obDemon && p !== obScz) p.currentClockPosition = null; });
        ctx.deductGearCards(offBoardGs);
        assert.equal(obDemon.gearCards, 2, '時之惡不在鐘面時，階段 5 預設處決仍須正常懲罰最高刻度時魔');

        // (b) 牽引吞噬成功：小時卡上板、棋子移上該格、處決距離最近者、階段 5 結束後離開鐘面且小時卡保留
        const pullHitGs = createGame('5P', 20261231);
        ctx.GAME_CONFIG.enableAbilities = true;
        const hitSin = pullHitGs.players.find(p => p.type === '時之惡');
        const hitDemons = pullHitGs.players.filter(p => p.type === '時魔');
        const hitScz = pullHitGs.players.find(p => p.type === '受詛者');
        hitSin.mana = 5;
        hitSin.specialAbilityUsed = false;
        pullHitGs.phase = 'preMinute';
        assert.equal(ctx.activateSinAbility(pullHitGs, hitSin.id), true, '時之惡應可發動牽引吞噬');
        assert.equal(hitSin.mana, 3, '牽引吞噬發動時應先扣除 2 MP');
        assert.equal(pullHitGs.sinPullCostThisTurn, 2, '應記錄本次牽引吞噬消耗 2 MP');
        const pullCard = { number: 5, ageGroup: '少年', isPrecious: false };
        ctx.placeHourCardForPlayer(pullHitGs, hitSin, pullCard);
        assert.equal(hitSin.currentClockPosition, 5, '牽引吞噬搶到小時卡時棋子應移上該格');
        assert.equal(pullHitGs.clockFace[4].cards.length, 1, '牽引吞噬搶到的小時卡應放上鐘面');
        hitDemons[0].currentClockPosition = 6; // 距離 1（最近）
        hitDemons[0].gearCards = 3;
        hitDemons[0].mana = 0;
        hitDemons[0].shieldUsed = true;
        hitDemons[1].currentClockPosition = 11; // 距離 6
        hitDemons[1].gearCards = 3;
        hitDemons[1].mana = 0;
        hitDemons[1].shieldUsed = true;
        hitDemons[2].currentClockPosition = null;
        hitScz.currentClockPosition = 12; // 距離 5
        ctx.deductGearCards(pullHitGs);
        assert.equal(hitDemons[0].gearCards, 2, '牽引吞噬成功應處決距離時之惡最近的時魔');
        assert.equal(hitDemons[1].gearCards, 3, '非最近者不應受罰');
        assert.equal(hitSin.currentClockPosition, null, '階段 5 結束後時之惡應離開鐘面');
        assert.equal(pullHitGs.sinPullVisualPosition, 5, '階段 5 結束後應保留純視覺駐留位置 sinPullVisualPosition=5 供繪製');
        assert.equal(pullHitGs.clockFace[4].cards.length, 1, '時之惡離開鐘面後，該張小時卡應保留在鐘面上');
        // 純視覺位置嚴格隔離：AI／處決目標計算不得讀取 sinPullVisualPosition
        const targetsAfterPull = ctx.getAIPenaltyTargets({ ...pullHitGs, sinTargetingMode: 'sin' });
        assert.equal(targetsAfterPull.some(p => p.id === hitSin.id), false, '核心／AI 處決判定不得將 sinPullVisualPosition 視為時之惡在場');
        assert.equal(targetsAfterPull.some(p => p.id === hitScz.id), true, 'currentClockPosition 為 null 時應退回預設處決最高刻度者（受詛者 12），絕不讀 sinPullVisualPosition');
        // 封鎖時魔 1 回合冷卻測試（集中於核心入口 activateSinSealAbility，每回合 moveRoundMarker 僅遞減一次）
        const sealCdGs = createGame('5P', 20270104);
        ctx.GAME_CONFIG.enableAbilities = true;
        const cdSin = sealCdGs.players.find(p => p.type === '時之惡');
        cdSin.mana = 6;
        cdSin.roundStartGearCards = 4;
        cdSin.specialAbilityUsed = false;
        sealCdGs.phase = 'preMinute';
        assert.equal(ctx.activateSinSealAbility(sealCdGs, cdSin.id), true, '第 T 回合應可成功發動封鎖時魔');
        assert.equal(sealCdGs.sinSealCooldown, 2, '封鎖時魔成功發動後應設 sinSealCooldown=2');
        ctx.moveRoundMarker(sealCdGs);
        assert.equal(sealCdGs.sinSealCooldown, 1, '進入第 T+1 回合 moveRoundMarker 僅遞減一次至 1');
        cdSin.specialAbilityUsed = false;
        cdSin.mana = 6;
        sealCdGs.phase = 'preMinute';
        sealCdGs.abilityMarker = false;
        assert.equal(ctx.activateSinSealAbility(sealCdGs, cdSin.id), false, '第 T+1 回合冷卻中核心入口必須拒絕發動封鎖');
        assert.equal(cdSin.mana, 6, '冷卻遭拒時不得扣除 MP');
        ctx.moveRoundMarker(sealCdGs);
        assert.equal(sealCdGs.sinSealCooldown, 0, '進入第 T+2 回合 moveRoundMarker 遞減為 0 恢復可用');
        sealCdGs.phase = 'preMinute';
        assert.equal(ctx.activateSinSealAbility(sealCdGs, cdSin.id), true, '第 T+2 回合冷卻結束應恢復可發動封鎖');

        // (c) 牽引吞噬失敗（未搶到小時卡）：恢復預設處決並全額退還 MP（上限開局 GP + 2，局內不隨扣 GP 變動）
        const pullMissGs = createGame('5P', 20270101);
        ctx.GAME_CONFIG.enableAbilities = true;
        const missSin = pullMissGs.players.find(p => p.type === '時之惡');
        const missDemon = pullMissGs.players.find(p => p.type === '時魔');
        missSin.roundStartGearCards = 3; // MP 上限固定為 3 + 2 = 5
        missSin.gearCards = 1; // 局內扣 GP 不影響開局決定的上限 5
        missSin.mana = 5;
        missSin.specialAbilityUsed = false;
        pullMissGs.phase = 'preMinute';
        assert.equal(ctx.activateSinAbility(pullMissGs, missSin.id), true);
        assert.equal(missSin.mana, 3);
        missSin.currentClockPosition = null; // 本回合未搶到小時卡
        missDemon.currentClockPosition = 10;
        missDemon.gearCards = 3;
        missDemon.mana = 0;
        missDemon.shieldUsed = true;
        pullMissGs.players.forEach(p => { if (p !== missDemon) p.currentClockPosition = null; });
        ctx.deductGearCards(pullMissGs);
        assert.equal(missDemon.gearCards, 2, '牽引吞噬失敗應改回預設處決最高刻度者');
        assert.equal(missSin.mana, 5, '牽引吞噬失敗應全額退還 2 MP 至開局 GP+2 上限 (5)，不受當前 GP (1) 截斷');

        // (d) 時之惡受罰改扣 2 MP（最低扣至 0，不扣 GP）
        const sinHitGs = createGame('5P', 20270102);
        const hitOnlySin = sinHitGs.players.find(p => p.type === '時之惡');
        hitOnlySin.currentClockPosition = 12;
        hitOnlySin.gearCards = 4;
        hitOnlySin.mana = 1;
        sinHitGs.sinTargetingMode = 'default';
        sinHitGs.players.forEach(p => { if (p !== hitOnlySin) p.currentClockPosition = 2; });
        ctx.deductGearCards(sinHitGs);
        assert.equal(hitOnlySin.mana, 0, '時之惡受罰扣 2 MP 最低扣至 0');
        assert.equal(hitOnlySin.gearCards, 4, '時之惡受罰不可扣除 GP');
        assert.equal(hitOnlySin.d6Die, null, '時之惡無護盾');

        // (e) 線上多人 SIN_SKIP_BID_RECOVER：時之惡不參與競標並暗棄 1 張回 +1 MP（無上限），其他玩家看不到牌值且競標照常完成
        const onlineSkip = new HeadlessGameEngine({
            mode: '5P',
            enableAbilities: true,
            seed: 20270103,
            humanPlayers: [
                { controllerId: 'ctrl_p1', name: 'P1' },
                { controllerId: 'ctrl_p2', name: 'P2' },
                { controllerId: 'ctrl_p3', name: 'P3' },
                { controllerId: 'ctrl_p4', name: 'P4' },
                { controllerId: 'ctrl_p5', name: 'P5' }
            ]
        });
        onlineSkip.consumeEvents();
        const oSin = onlineSkip.gs.players.find(p => p.type === '時之惡');
        const oSm1 = onlineSkip.gs.players.find(p => p.type === '時魔');
        const sinCtrlId = onlineSkip.seatToController.get(oSin.id);
        const sm1CtrlId = onlineSkip.seatToController.get(oSm1.id);
        oSin.roundStartGearCards = 3; // MP 上限固定為 3 + 2 = 5
        oSin.mana = 4; // 已高於初始齒輪數 (3)，距上限 (5) 差 1
        const secretCardVal = oSin.hand[0].value;
        const skipRes = onlineSkip.useAbility(sinCtrlId, { ability: 'SIN_SKIP_BID_RECOVER', cardValue: secretCardVal });
        assert.equal(skipRes.ok, true, '線上時之惡應可發動 SIN_SKIP_BID_RECOVER');
        assert.equal(oSin.mana, 5, 'SIN_SKIP_BID_RECOVER 應恢復 +1 MP 至開局 GP+2 上限（4 -> 5）');
        assert.equal(onlineSkip.gs.sinSkippedBidThisTurn, true, '應標記 sinSkippedBidThisTurn');
        const skipEvs = onlineSkip.consumeEvents();
        const abEv = skipEvs.find(e => e.type === 'ABILITY_USED' && e.ability === 'SIN_SKIP_BID_RECOVER');
        assert(abEv, '應廣播 SIN_SKIP_BID_RECOVER 事件');
        assert.equal('cardValue' in abEv, false, '資訊安全：廣播事件絕不可攜帶暗棄牌數值');

        const snapOther = onlineSkip.getStateForController('ROOM_SKIP', sm1CtrlId);
        const snapSin = onlineSkip.getStateForController('ROOM_SKIP', sinCtrlId);
        const otherDiscard = snapOther.minuteDiscard.find(d => d.faceDown === true);
        const ownerDiscard = snapSin.minuteDiscard.find(d => d.faceDown === true);
        assert(otherDiscard, '其他玩家快照應看得到有一筆覆蓋棄牌');
        assert.equal(otherDiscard.value, null, '資訊安全：其他玩家快照中暗棄牌 value 必須為 null');
        assert.equal(otherDiscard.gear, 0, '資訊安全：其他玩家快照中暗棄牌 gear 必須遮罩為 0');
        assert.equal(ownerDiscard && ownerDiscard.value, secretCardVal, '時之惡本人快照應可確認自己暗棄的牌值');
        const sinInOtherSnap = snapOther.players.find(p => p.type === '時之惡');
        assert.equal(sinInOtherSnap.hasPlayedMinute, true, '不參與競標的時之惡應標記為本回合已完成出牌狀態');

        // 其餘 4 名玩家繼續正常出牌，競標不得卡住
        for (const p of onlineSkip.gs.players) {
            if (p.id === oSin.id) continue;
            const cid = onlineSkip.seatToController.get(p.id);
            const r = onlineSkip.playMinuteCard(cid, { value: p.hand[0].value });
            assert.equal(r.ok, true, `時之惡不參與競標後，${p.id} 必須能繼續正常出牌`);
        }
        const revealEv = onlineSkip.consumeEvents().find(e => e.type === 'REVEAL_BIDS');
        assert(revealEv, '時之惡不參與競標後，其餘玩家出完牌必須正常觸發 REVEAL_BIDS');

        // (f) 回歸測試 1 & 2：暗棄 1/60 在單機與線上均不得視為已打出或解鎖秒針/覺醒天使 1↔60 互換；正常明牌 1/60 仍可觸發互換
        const swapGs = createGame('5P', 20270105);
        ctx.GAME_CONFIG.enableAbilities = true;
        const swapSec = swapGs.players.find(p => p.type === '時魔');
        swapSec.roleCard = '秒針';
        swapSec.mana = 3;
        swapSec.specialAbilityUsed = false;
        swapSec.hand = [{ value: 1, gear: 0 }, { value: 60, gear: 0 }];
        swapGs.abilityMarker = false;
        swapGs.minuteDiscard = [
            { value: 1, originalValue: 1, gear: 0, faceDown: true, discardedBy: 'sin', gameRound: swapGs.gameRound },
            { value: 60, originalValue: 60, gear: 0, faceDown: true, discardedBy: 'sin', gameRound: swapGs.gameRound }
        ];
        assert.equal(ctx.isMinuteCardPlayedInGame(swapGs, 1), false, '單機：時之惡面朝下暗棄 1 絕不可被視為已打出 1');
        assert.equal(ctx.isMinuteCardPlayedInGame(swapGs, 60), false, '單機：時之惡面朝下暗棄 60 絕不可被視為已打出 60');
        assert.equal(ctx.canUseSecondHandSwap(swapGs, swapSec, 60, 1), false, '單機：暗棄 1 不得解鎖秒針 60→1 互換');
        assert.equal(ctx.canUseSecondHandSwap(swapGs, swapSec, 1, 60), false, '單機：暗棄 60 不得解鎖秒針 1→60 互換');

        // 正常明牌打出 1 與 60 後仍可觸發互換
        swapGs.minuteDiscard.push(
            { value: 1, originalValue: 1, gear: 0, faceDown: false, gameRound: swapGs.gameRound },
            { value: 60, originalValue: 60, gear: 0, faceDown: false, gameRound: swapGs.gameRound }
        );
        assert.equal(ctx.isMinuteCardPlayedInGame(swapGs, 1), true, '單機：正常明牌打出 1 應視為已打出');
        assert.equal(ctx.isMinuteCardPlayedInGame(swapGs, 60), true, '單機：正常明牌打出 60 應視為已打出');
        assert.equal(ctx.canUseSecondHandSwap(swapGs, swapSec, 60, 1), true, '單機：正常明牌 1 應可觸發秒針 60→1 互換');
        assert.equal(ctx.canUseSecondHandSwap(swapGs, swapSec, 1, 60), true, '單機：正常明牌 60 應可觸發秒針 1→60 互換');

        // 線上多人：時之惡暗棄 1 與 60 均不得解鎖秒針互換，且他方快照遮罩點數；正常明牌 1 可觸發互換
        const onlineSwap = new HeadlessGameEngine({
            mode: '5P',
            enableAbilities: true,
            seed: 20270106,
            humanPlayers: [
                { controllerId: 'os_p1', name: 'P1' },
                { controllerId: 'os_p2', name: 'P2' },
                { controllerId: 'os_p3', name: 'P3' },
                { controllerId: 'os_p4', name: 'P4' },
                { controllerId: 'os_p5', name: 'P5' }
            ]
        });
        onlineSwap.consumeEvents();
        const osSin = onlineSwap.gs.players.find(p => p.type === '時之惡');
        const osSec = onlineSwap.gs.players.find(p => p.type === '時魔');
        osSec.roleCard = '秒針';
        osSec.mana = 3;
        osSec.specialAbilityUsed = false;
        osSec.hand = [{ value: 1, gear: 0 }, { value: 60, gear: 0 }, { value: 30, gear: 0 }];
        const osSinCtrl = onlineSwap.seatToController.get(osSin.id);
        const osSecCtrl = onlineSwap.seatToController.get(osSec.id);
        osSin.hand = [{ value: 1, gear: 0 }, { value: 25, gear: 0 }];
        assert.equal(onlineSwap.useAbility(osSinCtrl, { ability: 'SIN_SKIP_BID_RECOVER', cardValue: 1 }).ok, true);
        onlineSwap.gs.minuteDiscard.push({ value: 60, originalValue: 60, gear: 0, faceDown: true, discardedBy: osSin.id, gameRound: onlineSwap.gs.gameRound });
        assert.equal(onlineSwap.playMinuteCard(osSecCtrl, { value: 60, swapTo: 1 }).ok, false, '線上：暗棄 1 不得解鎖秒針 60→1 互換');
        assert.equal(onlineSwap.playMinuteCard(osSecCtrl, { value: 1, swapTo: 60 }).ok, false, '線上：暗棄 60 不得解鎖秒針 1→60 互換');
        const osSecSnap = onlineSwap.getStateForController('ROOM_SWAP', osSecCtrl);
        assert(osSecSnap.minuteDiscard.every(d => !d.faceDown || (d.value === null && d.gear === 0)), '線上：他方快照不得洩漏暗棄 1/60 點數');
        // 補上正常明牌 1 後，線上秒針 60→1 互換應成功
        onlineSwap.gs.minuteDiscard.push({ value: 1, originalValue: 1, gear: 0, faceDown: false, gameRound: onlineSwap.gs.gameRound });
        assert.equal(onlineSwap.playMinuteCard(osSecCtrl, { value: 60, swapTo: 1 }).ok, true, '線上：正常明牌 1 應可觸發秒針 60→1 互換');

        // (g) 回歸測試 3 & 4：人類天使階段 1A 完成後，已暗棄 AI 時之惡不得再出牌，且同階段其餘存活 AI 均正常出牌
        const angelGs = createGame('5P_ANGEL', 20270107);
        ctx.GAME_CONFIG.enableAbilities = true;
        const humanAngel = angelGs.players.find(p => p.type === '天使');
        const aiSin = angelGs.players.find(p => p.type === '時之惡');
        const otherAis = angelGs.players.filter(p => p.id !== humanAngel.id && p.id !== aiSin.id && !p.isEjected);
        ctx.setHumanPlayerId(humanAngel.id);
        angelGs.waitingAngelHumanBidFirst = true;
        angelGs.sinSkippedBidThisTurn = true;
        const sinHandBefore = aiSin.hand.length;
        const angelCard = humanAngel.hand.splice(0, 1)[0];
        const allChoices = [{ playerId: humanAngel.id, playerName: humanAngel.name, card: angelCard, roleType: humanAngel.type }];
        ctx.finalizeHumanAngelBidIfNeeded(angelGs, humanAngel, angelCard, allChoices);
        assert.equal(aiSin.hand.length, sinHandBefore, '人類天使階段 1B：已暗棄之 AI 時之惡手牌數不可減少');
        assert.equal(allChoices.some(c => c.playerId === aiSin.id), false, '人類天使階段 1B：已暗棄之 AI 時之惡不可再次進入競標');
        for (const otherAi of otherAis) {
            assert.equal(allChoices.some(c => c.playerId === otherAi.id), true, `人類天使階段 1B：其餘 AI (${otherAi.id}) 必須正常完成競標出牌`);
        }
    }

    return '積分平手、4P／5P／5P_ANGEL 陣營與天使積分結算、純競標單局提早結算、3P 全員被吞噬、線上視野快照／異能階段／斷線防死鎖、Phase 3A 同步序號與故障隔離、時之惡重製七條規則與線上暗棄牌安全同步與 GAME_OVER 判定通過';
}
