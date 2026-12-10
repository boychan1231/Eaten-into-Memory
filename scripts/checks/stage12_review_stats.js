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

    // 3. 高刻度受罰統計：只計階段 5 實際受罰，刻度必須為 10／11／12。
    gs.roundMarker = 2; gs.players[0].currentClockPosition = 9;
    let snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_1']);
    assert.equal(gs.reviewStats.highClockPenalties.length, 0, '9 號即使受罰也不應計入高刻度受罰');
    for (const [turn, position] of [[3,10],[4,11],[5,12]]) { gs.roundMarker = turn; gs.players[0].currentClockPosition = position; snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_1']); }
    assert.equal(gs.reviewStats.highClockPenalties.length, 3, '10／11／12 號且實際受罰應各記 1 次');
    assert.deepEqual([...gs.reviewStats.highClockPenalties.map(x => x.position)], [10,11,12]);
    gs.roundMarker = 6; gs.players[0].currentClockPosition = 12; snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_2']);
    assert.equal(gs.reviewStats.highClockPenalties.length, 3, '高刻度但未實際受罰不得記錄');
    // 4. 秒針 S1：付費二選一後改打第 3 名，避免進入高危鐘面位置。
    gs.roundMarker = 7; gs.players[0].currentClockPosition = null; gs.players[1].currentClockPosition = 11;
    ReviewStats.recordAbility(gs, { playerId:'SM_1', abilityId:'second_hand_double', mpCost:2, mpBefore:6, mpAfter:4, mpMax:6, posBefore:null, posAfter:null, secondHandPending:true });
    const s1Entry = ReviewStats.recordCardSwitch(gs, { chosenValue:12, unchosenValue:55, otherValues:[40,30], drawnHourNumbers:[11,5] });
    snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_2']);
    assert.equal(s1Entry.evaded, true, '秒針 S1 改打小牌退出鐘面應計為成功避險');
    // 5. 秒針 S2：第一名改選安全小時卡，讓高危卡由受罰者取得。
    gs.roundMarker = 8; gs.players[0].currentClockPosition = 8; gs.players[0].pickedHourCardThisTurnNumber = 8; gs.players[1].currentClockPosition = 12;
    ReviewStats.recordAbility(gs, { playerId:'SM_1', abilityId:'second_hand_double', mpCost:2, mpBefore:4, mpAfter:2, mpMax:6, posBefore:8, posAfter:8, secondHandPending:true });
    const s2Entry = ReviewStats.recordCardSwitch(gs, { chosenValue:60, unchosenValue:55, otherValues:[50,40], drawnHourNumbers:[12,6] });
    snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_2']);
    assert.equal(s2Entry.evaded, true, '秒針 S2 搶到安全小時卡且高危卡由受罰者取得應計為成功避險');
    // 6. 秒針 1／60 互換：獨立驗證換牌結果可觸發 S1 反事實判定。
    gs.roundMarker = 9; gs.players[0].currentClockPosition = null; gs.players[1].currentClockPosition = 11;
    const swapEntry = ReviewStats.recordAbility(gs, { playerId:'SM_1', abilityId:'second_hand_swap', mpCost:1, mpBefore:2, mpAfter:1, mpMax:6, posBefore:null, posAfter:null, chosenValue:1, unchosenValue:60, otherValues:[55,40], drawnHourNumbers:[12,6] });
    snap = ReviewStats.snapshotHumanVitals(gs); ReviewStats.recordPenaltyOutcome(gs, snap, ['SM_2']);
    assert.equal(swapEntry.evaded, true, '秒針 1／60 互換後改打小牌退出鐘面應計為成功避險');
    // 7. MP 上限：局內 GP 下降不改變本局 MP 上限；舊存檔缺欄位時退回 GP。
    assert.equal(ReviewStats.getMpCap({roundStartGearCards:6,gearCards:4}), 6, 'GP 由 6 降至 4 後 MP 上限仍為開局的 6');
    assert.equal(ReviewStats.getMpCap({gearCards:4}), 4, '舊存檔缺少 roundStartGearCards 時應退回當前 GP');

    // 5. freezeForRound 凍結摘要與歸零收集器
    const summary = ReviewStats.freezeForRound(gs);
    assert.equal(summary.gameRound, 2);
    assert.equal(summary.highClockPenaltyCount, 3, '高刻度受罰次數應為 3');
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
    assert(html.includes('高刻度受罰 3 次'), '渲染結果應包含高刻度受罰標籤');

    return '高刻度受罰統計、S1／S2／1-60 避險、MP 上限、MP 比例、快照凍結與渲染檢查全數通過';
}
