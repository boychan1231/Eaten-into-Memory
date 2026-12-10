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
    assert(Array.isArray(stats.abilityLog) && Array.isArray(stats.poisonHits), 'ensureReviewStats 應初始化陣列');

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
    assert.equal(gs.reviewStats.poisonHits.length, 0, '同回合去重後不應誤記被吞噬');

    // 3. 回合 2：人類位於 11 號且被扣 -> 計入被時惡吞噬（對手都在低刻度 -> 非關鍵回合）
    gs.roundMarker = 2;
    gs.players[0].currentClockPosition = 11;
    gs.players[1].currentClockPosition = 4;
    gs.players[0].mana = 3;
    ReviewStats.recordAbility(gs, {
        playerId: 'SM_1',
        abilityId: 'hour_hand_move',
        mpCost: 1,
        mpBefore: 4,
        mpAfter: 3,
        mpMax: 6,
        posBefore: 5,
        posAfter: 5,
        wasPenaltyTargetBefore: false
    });
    const snap2 = ReviewStats.snapshotHumanVitals(gs);
    ReviewStats.recordPenaltyOutcome(gs, snap2, ['SM_1']);
    assert.equal(gs.reviewStats.poisonHits.length, 1, '鐘面 10/11/12 且階段 5 被扣應記 1 次被時惡吞噬');
    assert.equal(gs.reviewStats.poisonHits[0].position, 11, '應記錄正確被吞噬刻度');

    // 4. 回合 3：秒針 S1 換牌反事實避險（原牌前 2 名、改打第 3 名後退出鐘面，場上有 >=10 小時卡且有人被罰；對手在 11 -> 關鍵回合）
    gs.roundMarker = 3;
    gs.players[0].currentClockPosition = null;
    gs.players[1].currentClockPosition = 11;
    gs.players[0].mana = 1;
    ReviewStats.recordAbility(gs, {
        playerId: 'SM_1',
        abilityId: 'second_hand_double',
        mpCost: 2,
        mpBefore: 3,
        mpAfter: 1,
        mpMax: 6,
        posBefore: null,
        posAfter: null,
        secondHandPending: true
    });
    const updatedSecond = ReviewStats.recordCardSwitch(gs, {
        chosenValue: 12,
        unchosenValue: 55,
        otherValues: [40, 30],
        drawnHourNumbers: [11, 5]
    });
    assert(updatedSecond && updatedSecond.secondHandPending === false, 'recordCardSwitch 應回填秒針二選一結果');
    const snap3 = ReviewStats.snapshotHumanVitals(gs);
    ReviewStats.recordPenaltyOutcome(gs, snap3, ['SM_2']);
    assert.equal(updatedSecond.evaded, true, '秒針 S1 換成小牌退出鐘面應計為成功避險');

    // 5. freezeForRound 凍結摘要與歸零收集器
    const summary = ReviewStats.freezeForRound(gs);
    assert.equal(summary.gameRound, 2);
    assert.equal(summary.devouredCount, 1, '被時惡吞噬次數應為 1');
    assert.equal(summary.evadedCount, 2, '成功避險次數應為 2（分針 + 秒針 S1）');
    assert.equal(summary.mpSpent, 5, 'MP 總消耗應為 2 + 1 + 2 = 5');
    assert.equal(summary.mpKeySpent, 4, '關鍵回合 MP 消耗應為 2（刻度 8）+ 2（對手 SM_2 在 11）= 4');
    assert.equal(summary.mpKeyPct, 80, '關鍵回合 MP 比例應為 80%');
    assert.deepEqual(gs.lastReviewSummary, summary, 'lastReviewSummary 應保存凍結快照');
    assert.equal(gs.reviewStats.abilityLog.length, 0, 'freezeForRound 後應重置 abilityLog');
    assert.equal(gs.reviewStats.poisonHits.length, 0, 'freezeForRound 後應重置 poisonHits');

    // 6. renderPostGameReviewHtml 渲染檢查
    assert.equal(renderPostGameReviewHtml({ lastReviewSummary: null }, 'SM_1'), '', '無摘要時應回傳空字串');
    const html = renderPostGameReviewHtml(gs, 'SM_1');
    assert(html.includes('post-game-review'), '有摘要時應輸出 post-game-review 區塊');
    assert(html.includes('80%'), '渲染結果應包含關鍵回合 MP 比例');
    assert(html.includes('11'), '渲染結果應包含被吞噬刻度');

    return 'ReviewStats 收集、S1/S2 避險、MP 比例計算、快照凍結與渲染檢查全數通過';
}
