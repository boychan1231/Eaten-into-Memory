import assert from 'node:assert/strict';
import {
    createBehaviorMetrics,
    recordBehaviorDecision,
    recordBehaviorAbility,
    mergeBehaviorMetrics,
    formatBehaviorReport
} from '../balance_report.js';

// =========================================================
// 關卡 11：AI 多種子行為分析統計完整性
// =========================================================
export function stage11AiBehaviorAnalysisTest() {
    const metrics = createBehaviorMetrics();
    const hourHand = { type: '時魔', roleCard: '時針' };
    const minuteHand = { type: '時魔', roleCard: '分針' };
    const secondHand = { type: '時魔', roleCard: '秒針' };
    const sin = { type: '時之惡' };
    const cursed = { type: '受詛者' };

    recordBehaviorDecision(metrics, 'minute', hourHand, { value: 42, contextTags: ['dangerEscapeOpportunity'] });
    recordBehaviorDecision(metrics, 'minute', minuteHand, { value: 18, contextTags: ['safeStall', 'lowHourOpportunity'] });
    recordBehaviorDecision(metrics, 'minute', secondHand, { values: [12, 58], doubleSelection: true, contextTags: ['poisonTrap'] });
    recordBehaviorDecision(metrics, 'minute', secondHand, { value: 60, swappedSelection: true });
    assert.equal(metrics.totals.minuteDecisions, 4);
    assert.equal(metrics.minute['時魔/秒針'].doubleSelections, 1);
    assert.equal(metrics.minute['時魔/秒針'].swappedSelections, 1);
    assert.equal(metrics.minute['時魔/秒針'].valueCounts[58], 1);

    recordBehaviorDecision(metrics, 'hour', hourHand, { value: 3, contextTags: ['highestPosition', 'lowerEscapeCardAvailable'] });
    recordBehaviorDecision(metrics, 'hour', cursed, { value: 9, contextTags: ['preciousAvailable'] });
    assert.equal(metrics.totals.hourDecisions, 2);
    assert.equal(metrics.hour['時魔/時針'].valueTotal, 3);

    recordBehaviorAbility(metrics, 'hourHandMove', hourHand, 1);
    recordBehaviorAbility(metrics, 'hourHandMove', hourHand, 2);
    recordBehaviorAbility(metrics, 'sinPull', sin, 2);
    recordBehaviorAbility(metrics, 'cursedShield', cursed, 3);
    recordBehaviorAbility(metrics, 'minuteHandMove', minuteHand, 3);
    recordBehaviorAbility(metrics, 'secondHandDouble', secondHand, 3);
    assert.equal(metrics.totals.abilityUses, 6);
    assert.equal(metrics.totals.abilityMpSpent, 14);
    assert.equal(metrics.abilities['hourHandMove | 時魔/時針'].uses, 2);
    assert.equal(metrics.abilities['hourHandMove | 時魔/時針'].mpSpent, 3);

    const nextBatch = createBehaviorMetrics();
    recordBehaviorDecision(nextBatch, 'minute', hourHand, { value: 30, contextTags: ['safeStall'] });
    recordBehaviorAbility(nextBatch, 'hourHandMove', hourHand, 1);
    mergeBehaviorMetrics(metrics, nextBatch);
    assert.equal(metrics.totals.minuteDecisions, 5);
    assert.equal(metrics.totals.abilityUses, 7);
    assert.equal(metrics.abilities['hourHandMove | 時魔/時針'].mpSpent, 4);
    assert.equal(metrics.minute['時魔/時針'].contextCounts.safeStall, 1);

    const report = formatBehaviorReport('5P', metrics);
    assert(report.includes('分鐘決策 5 次'));
    assert(report.includes('小時挑牌 2 次'));
    assert(report.includes('異能發動 7 次'));
    assert(report.includes('dangerEscapeOpportunity'));
    assert(report.includes('hourHandMove | 時魔/時針'));

    for (const mode of ['3P', '4P', '5P']) {
        const sample = createBehaviorMetrics();
        recordBehaviorDecision(sample, 'minute', { type: '時魔', roleCard: mode === '3P' ? '秒針' : '時針' }, { value: 24 });
        assert.equal(sample.totals.minuteDecisions, 1, mode + ' 行為資料應可累計');
    }

    return '分鐘／小時決策分類、異能發動與 MP 統計、多場次合併及報告輸出通過';
}
