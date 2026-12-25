import { stage1SyntaxCheck } from './checks/stage1_syntax.js';
import { stage2LocaleAndFormatCheck } from './checks/stage2_locales.js';
import { stage3TutorialBehaviorTest } from './checks/stage3_tutorial.js';
import { stage4HeadlessStressTest } from './checks/stage4_stress.js';
import { stage5HtmlLoadOrderCheck } from './checks/stage5_html.js';
import { stage6UiModulesSmokeTest } from './checks/stage6_ui.js';
import { stage7GameplayInvariantTest } from './checks/stage7_gameplay_invariants.js';
import { stage8VictoryAccountingTest } from './checks/stage8_victory_accounting.js';
import { stage9AbilityAiTest } from './checks/stage9_ability_ai.js';
import { stage10AiDecisionQualityTest } from './checks/stage10_ai_decision_quality.js';
import { stage11AiBehaviorAnalysisTest } from './checks/stage11_ai_behavior_analysis.js';
import { stage12ReviewStatsTest } from './checks/stage12_review_stats.js';

// =========================================================
// 主執行流程（支援 --stage=1..12 單獨執行指定關卡）
// =========================================================
async function main() {
    const stages = [
        [1, '關卡 1/12｜核心 JS 語法檢查', stage1SyntaxCheck],
        [2, '關卡 2/12｜雙語字典、標籤、Emoji 與規範檢查', stage2LocaleAndFormatCheck],
        [3, '關卡 3/12｜新手教學系統行為測試', stage3TutorialBehaviorTest],
        [4, '關卡 4/12｜多模式無頭對戰壓力測試 (56 場)', stage4HeadlessStressTest],
        [5, '關卡 5/12｜單一入口 HTML Script 載入順序檢查', stage5HtmlLoadOrderCheck],
        [6, '關卡 6/12｜UI 拆分模組載入與符號完整性測試', stage6UiModulesSmokeTest],
        [7, '關卡 7/12｜多模式開局、卡牌與 AI 決策不變量測試', stage7GameplayInvariantTest],
        [8, '關卡 8/12｜勝利條件、終局結算與線上結果一致性測試', stage8VictoryAccountingTest],
        [9, '關卡 9/12｜特殊能力限制、MP 消耗與 AI 情境決策測試', stage9AbilityAiTest],
        [10, '關卡 10/12｜AI 戰術決策品質測試', stage10AiDecisionQualityTest],
        [11, '關卡 11/12｜AI 多種子行為分析統計完整性', stage11AiBehaviorAnalysisTest],
        [12, '關卡 12/12｜每局回顧收集器與結算渲染測試', stage12ReviewStatsTest]
    ];

    const stageArg = process.argv.slice(2).find(a => a.startsWith('--stage='));
    const filterNum = stageArg ? Number(stageArg.slice('--stage='.length)) : null;
    const selected = Number.isInteger(filterNum) ? stages.filter(([number]) => number === filterNum) : stages;

    if (selected.length === 0) {
        throw new Error(`找不到指定關卡: ${stageArg} (可用值: 1~12)`);
    }

    console.log('=== 《蝕入記憶》(Eaten into Memory) 自動化驗證開始 ===');
    for (const [, label, fn] of selected) {
        const summary = await fn();
        console.log(`[PASS] ${label}: ${summary}`);
    }
    console.log(filterNum
        ? `=== 指定驗證關卡 ${filterNum}/12 通過 ===`
        : '=== 全部 12 道自動化驗證關卡通過 ===');
}

main().catch((err) => {
    console.error('[FAIL] 自動化驗證失敗：');
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
});
