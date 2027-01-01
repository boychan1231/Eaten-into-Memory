import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readProjectFile } from './utils.js';

// =========================================================
// 關卡 12：每局回顧收集器 (ReviewStats) 與結算渲染測試
// =========================================================
export function stage12ReviewStatsTest() {
    const noop = () => {};
    const windowMock = {
        innerWidth: 1280,
        addEventListener: noop,
        removeEventListener: noop,
        localStorage: { getItem: () => null, setItem: noop },
        appLogger: { log: noop, warn: noop, error: noop },
        AutoNextRoundTimer: { start: noop, stop: noop, pause: noop, resume: noop },
        getEffectiveHumanPlayerId: () => 'SM_1',
        getCurrentHumanPlayerId: () => 'SM_1',
        updateUI: noop
    };
    windowMock.window = windowMock;

    const documentMock = {
        readyState: 'complete',
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: noop,
        removeEventListener: noop,
        createElement: () => ({
            id: '',
            innerHTML: '',
            style: {},
            classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
            setAttribute: noop,
            appendChild: noop
        })
    };
    windowMock.document = documentMock;

    const ctx = {
        window: windowMock,
        document: documentMock,
        localStorage: windowMock.localStorage,
        console: { log: noop, warn: noop, error: console.error },
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        TextEncoder,
        TextDecoder,
        btoa,
        atob,
        appLogger: windowMock.appLogger,
        getEffectiveHumanPlayerId: () => 'SM_1',
        getCurrentHumanPlayerId: () => 'SM_1',
        updateUI: noop
    };
    vm.createContext(ctx);

    for (const rel of [
        'locales/zh-TW.js',
        'locales/en-US.js',
        'js/core/i18n.js',
        'js/core/config.js',
        'js/core/logger.js',
        'js/core/review_stats.js',
        'js/core/save_code.js',
        'js/ui/ui_settlement.js'
    ]) {
        vm.runInContext(readProjectFile(rel), ctx);
    }

    const ReviewStats = windowMock.ReviewStats;
    assert(ReviewStats && typeof ReviewStats === 'object', '缺少 window.ReviewStats 導出');
    const renderPostGameReviewHtml = vm.runInContext('renderPostGameReviewHtml', ctx);
    assert.equal(typeof renderPostGameReviewHtml, 'function', '缺少 renderPostGameReviewHtml 函式');

    // 1. 初始化與欄位防呆
    const gs = {
        gameRound: 2,
        roundMarker: 1,
        gameMode: '5P',
        sinTargetingMode: 'default',
        players: [
            { id: 'SM_1', name: '時魔 1', type: '時魔', isHuman: true, isEjected: false, gearCards: 6, mana: 6, currentClockPosition: 8, pickedHourThisTurn: true },
            { id: 'SM_2', name: '時魔 2', type: '時魔', isHuman: false, isEjected: false, gearCards: 5, mana: 5, currentClockPosition: 11 },
            { id: 'sin', name: '時之惡', type: '時之惡', isHuman: false, isEjected: false, gearCards: 5, mana: 5, currentClockPosition: 4 }
        ]
    };
    const stats = ReviewStats.ensureReviewStats(gs);
    assert(Array.isArray(stats.abilityLog) && Array.isArray(stats.highClockPenalties), 'ensureReviewStats 應初始化陣列');

    // 2. recordAbility：僅記錄人類玩家，並正確計算 isKeyTurn
    const aiEntry = ReviewStats.recordAbility(gs, {
        playerId: 'SM_2',
        abilityId: 'hour_hand_move',
        mpCost: 1,
        posBefore: 11,
        posAfter: 11
    });
    assert.equal(aiEntry, null, 'AI 玩家不應寫入人類每局回顧 abilityLog');

    // 人類發動分針移動（發動時為受罰目標、且刻度 >= 7 -> isKeyTurn = true）
    gs.players[0].mana = 4;
    const minEntry = ReviewStats.recordAbility(gs, {
        playerId: 'SM_1',
        abilityId: 'minute_hand_move',
        mpCost: 2,
        mpBefore: 6,
        mpAfter: 4,
        mpMax: 6,
        posBefore: 8,
        posAfter: 6,
        wasPenaltyTargetBefore: true,
        gotPrecious: false
    });
    assert(minEntry && minEntry.isKeyTurn === true, '分針發動應記錄且刻度 >= 7 判定為關鍵回合');

    // 回合 1 結算：人類未受罰 -> 分針成功避險
    const snap1 = ReviewStats.snapshotHumanVitals(gs);
    ReviewStats.recordPenaltyOutcome(gs, snap1, ['SM_2']);
    // 同一回合重複呼叫應被 lastPenaltyTurnKey 去重
    ReviewStats.recordPenaltyOutcome(gs, snap1, ['SM_1']);
    assert.equal(minEntry.evaded, true, '分針離開受罰位置且階段 5 未被扣應計為成功避險');
    assert.equal(gs.reviewStats.highClockPenalties.length, 0, '同回合去重後不應誤記高刻度受罰');

    // 3. 高刻度受罰統計：只計階段 5 實際受罰，不限位置（因高小時被罰即計入，7／9 號也算）。
    gs.roundMarker = 2; gs.players[0].currentClockPosition = 7;
    let snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_1']);
    assert.equal(gs.reviewStats.highClockPenalties.length, 1, '7 號受罰應計入高刻度受罰');
    gs.roundMarker = 3; gs.players[0].currentClockPosition = 9;
    snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_1']);
    assert.equal(gs.reviewStats.highClockPenalties.length, 2, '9 號受罰應計入高刻度受罰');
    for (const [turn, position] of [[4,10],[5,11],[6,12]]) { gs.roundMarker = turn; gs.players[0].currentClockPosition = position; snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_1']); }
    assert.equal(gs.reviewStats.highClockPenalties.length, 5, '10／11／12 號且實際受罰應各記 1 次');
    assert.deepEqual([...gs.reviewStats.highClockPenalties.map(x => x.position)], [7,9,10,11,12]);
    gs.roundMarker = 7; gs.players[0].currentClockPosition = 12; snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_2']);
    assert.equal(gs.reviewStats.highClockPenalties.length, 5, '高刻度但未實際受罰不得記錄');
    // 4. 秒針 S1：付費二選一後改打第 3 名，避免進入高危鐘面位置。
    gs.roundMarker = 8; gs.players[0].currentClockPosition = null; gs.players[1].currentClockPosition = 11;
    ReviewStats.recordAbility(gs, { playerId:'SM_1', abilityId:'second_hand_double', mpCost:2, mpBefore:6, mpAfter:4, mpMax:6, posBefore:null, posAfter:null, secondHandPending:true });
    const s1Entry = ReviewStats.recordCardSwitch(gs, { chosenValue:12, unchosenValue:55, otherValues:[40,30], drawnHourNumbers:[11,5] });
    snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_2']);
    assert.equal(s1Entry.evaded, true, '秒針 S1 改打小牌退出鐘面應計為成功避險');
    // 5. 秒針 S2：第一名改選安全小時卡，讓高危卡由受罰者取得。
    gs.roundMarker = 9; gs.players[0].currentClockPosition = 8; gs.players[0].pickedHourCardThisTurnNumber = 8; gs.players[1].currentClockPosition = 12;
    ReviewStats.recordAbility(gs, { playerId:'SM_1', abilityId:'second_hand_double', mpCost:2, mpBefore:4, mpAfter:2, mpMax:6, posBefore:8, posAfter:8, secondHandPending:true });
    const s2Entry = ReviewStats.recordCardSwitch(gs, { chosenValue:60, unchosenValue:55, otherValues:[50,40], drawnHourNumbers:[12,6] });
    snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_2']);
    assert.equal(s2Entry.evaded, true, '秒針 S2 搶到安全小時卡且高危卡由受罰者取得應計為成功避險');
    // 6. 秒針 1／60 互換：獨立驗證換牌結果可觸發 S1 反事實判定。
    gs.roundMarker = 10; gs.players[0].currentClockPosition = null; gs.players[1].currentClockPosition = 11;
    const swapEntry = ReviewStats.recordAbility(gs, { playerId:'SM_1', abilityId:'second_hand_swap', mpCost:1, mpBefore:2, mpAfter:1, mpMax:6, posBefore:null, posAfter:null, chosenValue:1, unchosenValue:60, otherValues:[55,40], drawnHourNumbers:[12,6] });
    snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_2']);
    assert.equal(swapEntry.evaded, true, '秒針 1／60 互換後改打小牌退出鐘面應計為成功避險');
    // 7. MP 上限：局內 GP 下降不改變本局 MP 上限；時之惡固定為開局 GP + 2；舊存檔缺欄位時退回 GP。
    assert.equal(ReviewStats.getMpCap({roundStartGearCards:6,gearCards:4}), 6, 'GP 由 6 降至 4 後 MP 上限仍為開局的 6');
    assert.equal(ReviewStats.getMpCap({gearCards:4}), 4, '舊存檔缺少 roundStartGearCards 時應退回當前 GP');
    assert.equal(ReviewStats.getMpCap({type:'時之惡',roundStartGearCards:4,gearCards:4}), 6, '時之惡 MP 上限應為開局 GP + 2');
    assert.equal(ReviewStats.getMpCap({type:'時之惡',roundStartGearCards:4,gearCards:1}), 6, '時之惡局內扣 GP 後 MP 上限仍固定為開局 GP + 2');

    // 5. freezeForRound 凍結摘要與歸零收集器
    const summary = ReviewStats.freezeForRound(gs);
    assert.equal(summary.gameRound, 2);
    assert.equal(summary.highClockPenaltyCount, 5, '高刻度受罰次數應為 5');
    assert.deepEqual([...summary.highClockPenaltyDetails.map(x => x.position)], [7,9,10,11,12], '高刻度受罰被罰數字應按回合順序為 7, 9, 10, 11, 12');
    assert.equal(summary.evadedCount, 4, '成功避險次數應為 4（分針 + 秒針 S1 + S2 + 1／60 互換）');
    assert.equal(summary.mpSpent, 7, 'MP 總消耗應為 2 + 2 + 2 + 1 = 7');
    assert.equal(summary.mpKeySpent, 7, '本測試 4 次能力發動均符合關鍵回合定義，合計 7 MP');
    assert.equal(summary.mpKeyPct, 100, '關鍵回合 MP 比例應為 100%');
    assert.deepEqual(gs.lastReviewSummary, summary, 'lastReviewSummary 應保存凍結快照');
    assert.equal(gs.reviewStats.abilityLog.length, 0, 'freezeForRound 後應重置 abilityLog');
    assert.equal(gs.reviewStats.highClockPenalties.length, 0, 'freezeForRound 後應重置 highClockPenalties');

    // 6. renderPostGameReviewHtml 渲染檢查
    assert.equal(renderPostGameReviewHtml({ lastReviewSummary: null }, 'SM_1'), '', '無摘要時應回傳空字串');
    const html = renderPostGameReviewHtml(gs, 'SM_1');
    assert(html.includes('post-game-review'), '有摘要時應輸出 post-game-review 區塊');
    assert(html.includes('100%'), '渲染結果應包含關鍵回合 MP 比例');
    assert(html.includes('高刻度受罰 5 次 ( 7, 9, 10, 11, 12)'), '渲染結果應包含高刻度受罰標籤與被罰數字串');
    const zeroHtml = renderPostGameReviewHtml({ lastReviewSummary: { gameRound: 1, highClockPenaltyCount: 0, highClockPenaltyDetails: [], evadedCount: 0, evadedDetails: [], mpSpent: 0, mpKeyPct: null } }, 'SM_1');
    assert(zeroHtml.includes('高刻度受罰 0 次'), '0 次時應顯示高刻度受罰 0 次');
    assert(!zeroHtml.includes('0 次 ('), '0 次時不應加被罰數字括號');

    // 7. 終局回顧：多局累積、MP 比例整場重算、舊存檔無歷史陣列、純競標隱藏 MP。
    // 第 3 局：人類發動一次非關鍵能力（落子 3 號、對手不在 11/12），花 6 MP；
    // 同局第 1 回合在 12 號受罰，記 1 次高刻度受罰。
    gs.gameRound = 3;
    gs.roundMarker = 1;
    gs.players[0].currentClockPosition = 3;
    gs.players[1].currentClockPosition = 5;
    const r3Entry = ReviewStats.recordAbility(gs, {
        playerId: 'SM_1', abilityId: 'minute_hand_move', mpCost: 6,
        mpBefore: 6, mpAfter: 0, mpMax: 6, posBefore: 3, posAfter: 2,
        wasPenaltyTargetBefore: false, gotPrecious: false
    });
    assert(r3Entry && r3Entry.isKeyTurn === false, '第 3 局非關鍵回合發動不應判定為關鍵回合');
    gs.players[0].currentClockPosition = 12;
    snap = ReviewStats.snapshotHumanVitals(gs);
    ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_1']);
    assert.equal(r3Entry.evaded, false, '第 3 局受罰後發動紀錄不應計為成功避險');
    const summary3 = ReviewStats.freezeForRound(gs);
    assert.equal(summary3.gameRound, 3, '第 3 局摘要局數應為 3');
    assert.equal(summary3.highClockPenaltyCount, 1, '第 3 局高刻度受罰應為 1 次');
    assert.equal(summary3.evadedCount, 0, '第 3 局無成功避險');
    assert.equal(summary3.mpSpent, 6, '第 3 局 MP 總消耗應為 6');
    assert.equal(summary3.mpKeySpent, 0, '第 3 局關鍵回合 MP 應為 0');
    assert.equal(summary3.mpKeyPct, 0, '第 3 局關鍵回合 MP 比例應為 0%');
    assert(Array.isArray(gs.reviewHistory) && gs.reviewHistory.length === 2, '凍結兩局後整場歷史應有 2 筆');
    assert.equal(gs.reviewHistory[0].gameRound, 2, '整場歷史第一筆應為第 2 局');
    assert.equal(gs.reviewHistory[1].gameRound, 3, '整場歷史第二筆應為第 3 局');
    // 同一局重複凍結不重複計入，也不覆寫已記錄的摘要。
    const summary3Again = ReviewStats.freezeForRound(gs);
    assert.equal(gs.reviewHistory.length, 2, '同一局重複凍結不應重複累積整場歷史');
    assert.equal(gs.reviewHistory[1].highClockPenaltyCount, 1, '重複凍結不應覆寫已記錄的第 3 局摘要');
    assert.equal(summary3Again.gameRound, 3, '重複凍結仍回傳第 3 局摘要');

    // 整場加總：三局摘要（第 1 局 100%、第 2 局 0%、第 3 局 25%）整場重算應為 25%，
    // 不是三局百分比平均（(100 + 0 + 25) / 3 ≈ 42%）。
    const gameHistory = [
        {
            gameRound: 1, playerId: 'SM_1', highClockPenaltyCount: 2,
            highClockPenaltyDetails: [{ turn: 3, position: 7 }, { turn: 6, position: 10 }],
            evadedCount: 1, mpSpent: 2, mpKeySpent: 2, mpKeyPct: 100
        },
        {
            gameRound: 2, playerId: 'SM_1', highClockPenaltyCount: 1,
            highClockPenaltyDetails: [{ turn: 4, position: 12 }],
            evadedCount: 0, mpSpent: 6, mpKeySpent: 0, mpKeyPct: 0
        },
        {
            gameRound: 3, playerId: 'SM_1', highClockPenaltyCount: 0,
            highClockPenaltyDetails: [],
            evadedCount: 2, mpSpent: 4, mpKeySpent: 1, mpKeyPct: 25
        }
    ];
    const gameSummary = ReviewStats.computeGameSummary(gameHistory, gs.players[0]);
    assert(gameSummary && typeof gameSummary === 'object', '三局完整歷史應算出整場摘要');
    assert.equal(gameSummary.highClockPenaltyCount, 3, '整場高刻度受罰應為 2 + 1 + 0 = 3');
    assert.deepEqual([...gameSummary.highClockPenaltyDetails.map(d => d.position)], [7, 10, 12], '整場摘要應保留各局被罰刻度順序');
    assert.equal(gameSummary.evadedCount, 3, '整場成功避險應為 1 + 0 + 2 = 3');
    assert.equal(gameSummary.mpSpent, 12, '整場 MP 總消耗應為 2 + 6 + 4 = 12');
    assert.equal(gameSummary.mpKeySpent, 3, '整場關鍵回合 MP 應為 2 + 0 + 1 = 3');
    assert.equal(gameSummary.mpKeyPct, 25, '整場 MP 比例應整場重算為 25%，不是三局百分比平均 42%');
    assert.equal(gameSummary.rounds.length, 3, '整場摘要應附三局對照資料');
    assert.deepEqual([...gameSummary.rounds[0].highClockPenaltyDetails.map(d => d.position)], [7, 10], '對照表第 1 局應附被罰刻度 [7, 10]');
    assert.deepEqual([...gameSummary.rounds[2].highClockPenaltyDetails], [], '對照表第 3 局 0 次受罰應為空陣列');
    assert.equal(gameSummary.rounds[0].mpKeyPct, 100, '對照表第 1 局 MP 比例應為 100%');

    // freezeGameSummary：凍結整場快照。
    gs.reviewHistory = gameHistory;
    const frozenGame = ReviewStats.freezeGameSummary(gs);
    assert.deepEqual(gs.lastGameReviewSummary, frozenGame, 'lastGameReviewSummary 應保存整場凍結快照');
    assert.equal(frozenGame.mpKeyPct, 25, '凍結的整場 MP 比例應為 25%');

    // 舊存檔／不完整歷史：第一局摘要缺失時不顯示不完整加總。
    assert.equal(ReviewStats.computeGameSummary(gameHistory.slice(1), gs.players[0]), null, '歷史缺第 1 局時應回傳 null（顯示無資料）');
    assert.equal(ReviewStats.computeGameSummary([], gs.players[0]), null, '空歷史應回傳 null');
    assert.equal(ReviewStats.computeGameSummary(null, gs.players[0]), null, '無歷史陣列應回傳 null');
    gs.reviewHistory = gameHistory.slice(1);
    assert.equal(ReviewStats.freezeGameSummary(gs), null, '不完整歷史凍結應為 null');
    assert.equal(gs.lastGameReviewSummary, null, '不完整歷史的整場快照應為 null');

    // 8. renderGameEndReviewHtml 渲染檢查
    const renderGameEndReviewHtml = vm.runInContext('renderGameEndReviewHtml', ctx);
    assert.equal(typeof renderGameEndReviewHtml, 'function', '缺少 renderGameEndReviewHtml 函式');
    // 無整場快照：顯示「無資料」。
    const noDataHtml = renderGameEndReviewHtml({ gameMode: '5P', lastGameReviewSummary: null }, 'SM_1');
    assert(noDataHtml.includes('終局回顧'), '無資料時仍應顯示終局回顧標題');
    assert(noDataHtml.includes('無資料'), '無整場歷史時應顯示無資料');
    // 有整場快照：三個數字、各局對照表、被罰數字串與 MP 比例整場重算。
    gs.reviewHistory = gameHistory;
    ReviewStats.freezeGameSummary(gs);
    const gameHtml = renderGameEndReviewHtml(gs, 'SM_1');
    assert(gameHtml.includes('game-end-review'), '有摘要時應輸出 game-end-review 區塊');
    assert(gameHtml.includes('高刻度受罰 3 次 ( 7, 10, 12)'), '終局回顧整場總計應包含被罰數字串 ( 7, 10, 12)');
    assert(gameHtml.includes('>2 ( 7, 10)<'), '各局對照表第 1 局應顯示 2 ( 7, 10)');
    assert(gameHtml.includes('>1 ( 12)<'), '各局對照表第 2 局應顯示 1 ( 12)');
    assert(gameHtml.includes('>0<') && !gameHtml.includes('0 ('), '各局對照表第 3 局 0 次不應附括號');
    assert(gameHtml.includes('成功避險 3 次'), '終局回顧應包含整場成功避險 3 次');
    assert(gameHtml.includes('25%'), '終局回顧 MP 比例應為整場重算的 25%');
    assert(gameHtml.includes('各局對照表'), '終局回顧應包含各局對照表');
    assert(gameHtml.includes('第 1 局'), '對照表應有第 1 局');
    assert(gameHtml.includes('第 3 局'), '對照表應有第 3 局');
    // 純競標模式：顯示回顧，MP 比例那項直接隱藏。
    const pureHtml = renderGameEndReviewHtml({ gameMode: 'PURE_3P', lastGameReviewSummary: frozenGame }, 'SM_1');
    assert(pureHtml.includes('終局回顧'), '純競標模式也應顯示終局回顧');
    assert(pureHtml.includes('高刻度受罰 3 次 ( 7, 10, 12)'), '純競標模式應顯示高刻度受罰與被罰數字串');
    assert(!pureHtml.includes('用在關鍵回合'), '純競標模式應隱藏 MP 比例那項');
    assert(!pureHtml.includes('MP 關鍵比例'), '純競標模式對照表應隱藏 MP 欄');

    // 9. save_code.js 攔截新版等待旗標與保留進行中 reviewStats／玩家旗標測試
    const SaveCodeManager = windowMock.SaveCodeManager;
    assert(SaveCodeManager && typeof SaveCodeManager.exportSaveCode === 'function', '缺少 window.SaveCodeManager 導出');
    const makeSaveableState = () => ({
        gameMode: '5P_ANGEL',
        gameRound: 2,
        roundMarker: 4,
        abilityMarker: false,
        sinTargetingMode: 'default',
        currentRoundAIChoices: null,
        waitingHourChoice: false,
        hourPickOrder: null,
        waitingMinuteHandChoice: false,
        waitingAbilityChoice: false,
        waitingSecondHandFinalChoice: false,
        waitingSinPreRoundDiscard: false,
        waitingCursedProtectChoice: false,
        waitingAngelProtectChoice: false,
        waitingAngelFlightChoice: false,
        waitingAngelHumanBidFirst: false,
        isPlayingMinuteClash: false,
        clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
        minuteDeck: [{ value: 10, gear: 0 }],
        hourDeck: [{ number: 3, ageGroup: '少年', isPrecious: false }],
        minuteDiscard: [],
        originalHandSets: [[], [], [], [], []],
        originalGearSets: [4, 4, 4, 4, 4],
        scoreHistory: [],
        reviewHistory: gameHistory,
        reviewStats: {
            abilityLog: [{ gameRound: 2, turn: 1, abilityId: 'hour_hand_move', mpCost: 1 }],
            highClockPenalties: [{ gameRound: 2, turn: 2, position: 11, enteredThisTurn: true }],
            cardSwitches: [],
            lastPenaltyTurnKey: '2-2'
        },
        players: [
            { id: 'SM_1', name: 'SM1', type: '時魔', roleCard: '時針', gearCards: 4, roundStartGearCards: 4, mana: 3, score: 5, d6Die: null, hourHandSwapUsed: true, hasEvolvedThisGame: true, hand: [{ value: 15, gear: 0.5 }], hourCards: [] },
            { id: 'SM_2', name: 'SM2', type: '時魔', roleCard: '幼體 2', gearCards: 4, roundStartGearCards: 4, mana: 4, score: 4, d6Die: null, hand: [], hourCards: [] },
            { id: 'ANGEL', name: '天使', type: '天使', roleCard: '天使', gearCards: 4, roundStartGearCards: 4, mana: 8, score: 2, d6Die: null, angelFlightUsedThisTurn: true, hand: [], hourCards: [] }
        ]
    });
    for (const flag of ['waitingCursedProtectChoice', 'waitingAngelProtectChoice', 'waitingAngelFlightChoice', 'waitingAngelHumanBidFirst']) {
        const blocked = makeSaveableState();
        blocked[flag] = true;
        assert.equal(SaveCodeManager.canExportSaveCode(blocked).ok, false, `等待狀態 ${flag} 時不得匯出存檔碼`);
    }
    const exported = SaveCodeManager.exportSaveCode(makeSaveableState());
    assert.equal(exported.ok, true, '回合間應可成功匯出存檔碼');
    const imported = SaveCodeManager.importSaveCode(exported.code);
    assert.equal(imported.ok, true, '匯入剛匯出的存檔碼應成功');
    assert.equal(imported.gameState.reviewStats.abilityLog.length, 1, '讀檔後應保留當局進行中 reviewStats.abilityLog');
    assert.equal(imported.gameState.reviewStats.highClockPenalties.length, 1, '讀檔後應保留當局進行中 reviewStats.highClockPenalties');
    assert.equal(imported.gameState.players[0].hourHandSwapUsed, true, '讀檔後應保留 hourHandSwapUsed');
    assert.equal(imported.gameState.players[0].hasEvolvedThisGame, true, '讀檔後應保留 hasEvolvedThisGame');
    assert.equal(imported.gameState.players[2].angelFlightUsedThisTurn, true, '讀檔後應保留 angelFlightUsedThisTurn');
    assert.equal(imported.gameState.waitingAngelProtectChoice, false, '讀檔後應重置天使守護等待旗標');
    assert.equal(imported.gameState.waitingAngelFlightChoice, false, '讀檔後應重置天使飛翔等待旗標');
    assert.equal(imported.gameState.waitingCursedProtectChoice, false, '讀檔後應重置受詛者守護等待旗標');

    return '高刻度受罰統計、S1／S2／1-60 避險、MP 上限、MP 比例、快照凍結、終局回顧多局累積、存檔碼欄位與渲染檢查全數通過';
}
