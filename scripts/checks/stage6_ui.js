import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT_DIR, readProjectFile, fileExists, collectLocaleKeys } from './utils.js';

// =========================================================
// 關卡 6：UI 拆分模組載入與全域符號完整性煙霧測試
// =========================================================
export function stage6UiModulesSmokeTest() {
    const noop = () => {};
    const nextStepBtnMock = {
        id: 'next-step-btn',
        disabled: false,
        textContent: '',
        onclick: noop,
        style: {},
        classList: { add: noop, remove: noop, toggle: noop, contains: () => false }
    };
    const windowMock = {
        innerWidth: 1280,
        addEventListener: noop,
        removeEventListener: noop,
        localStorage: { getItem: () => null, setItem: noop },
        UI_CONFIG: undefined,
        GAME_CONFIG: undefined,
        getEffectiveHumanPlayerId: () => 'SM_1',
        setHumanPlayerId: noop,
        renderGameOverPanel: noop
    };
    windowMock.window = windowMock;

    let hasModernOverlay = false;
    const documentMock = {
        readyState: 'loading',
        getElementById: (id) => {
            if (id === 'modern-intro-overlay' && hasModernOverlay) return { id: 'modern-intro-overlay' };
            if (id === 'next-step-btn') return nextStepBtnMock;
            return null;
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: noop,
        removeEventListener: noop,
        createElement: () => ({
            className: '',
            style: {},
            classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
            setAttribute: noop,
            appendChild: noop,
            addEventListener: noop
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
        getEffectiveHumanPlayerId: () => 'SM_1',
        setHumanPlayerId: noop,
        renderGameOverPanel: noop
    };
    vm.createContext(ctx);

    const loadOrder = [
        'locales/zh-TW.js',
        'locales/en-US.js',
        'js/core/i18n.js',
        'js/core/config.js',
        'js/ui/ui_modals.js',
        'js/ui/ui_components.js',
        'js/ui/ui_animations.js',
        'js/ui/ui_panels.js',
        'js/ui/ui_panel_score.js',
        'js/ui/ui_panel_discard.js',
        'js/ui/ui_panel_abilities.js',
        'js/ui/ui_hand_drag.js',
        'js/ui/ui_settlement.js',
        'js/ui/ui_hud_fx.js',
        'js/ui/ui_settings.js'
    ];

    for (const rel of loadOrder) {
        vm.runInContext(readProjectFile(rel), ctx);
    }

    // 驗證頂層狀態/函式與 window.* 導出完整無缺（Node vm 中 const/let 位於詞法作用域，需以 runInContext 查驗）
    assert.equal(vm.runInContext('typeof uiState', ctx), 'object', '缺少全域物件 uiState');
    assert.equal(vm.runInContext('typeof ROLE_COLORS', ctx), 'object', '缺少全域物件 ROLE_COLORS');
    assert.equal(vm.runInContext('typeof AnimationController', ctx), 'object', '缺少 AnimationController');
    assert.equal(vm.runInContext('typeof EffectQueue', ctx), 'object', '缺少 EffectQueue');
    assert(windowMock.AnimationController && typeof windowMock.AnimationController === 'object', '缺少 window.AnimationController 導出');
    assert(windowMock.EffectQueue && typeof windowMock.EffectQueue === 'object', '缺少 window.EffectQueue 導出');

    const expectedFunctions = [
        'updateUI',
        'createGearChainHtml',
        'createManaGaugeHtml',
        'renderAIPlayers',
        'renderHumanPlayerArea',
        'bindMinuteCardDragToPlay',
        'renderScorePanel',
        'renderDiscardPileModal',
        'renderEvolutionPanel',
        'resetMinuteHistory',
        'resetRightPanels',
        'applyHandFanLayout',
        'isModernFanHandEnabled'
    ];
    for (const fnName of expectedFunctions) {
        assert.equal(typeof ctx[fnName], 'function', `缺少全域函式 ${fnName}`);
    }

    const expectedWindowExports = [
        'playMinuteClashAnimation',
        'playCardDealAnimation',
        'playHourCardDisintegrateAnimation',
        'createGearChainHtml',
        'createManaGaugeHtml',
        'renderAIPlayers',
        'renderHumanPlayerArea',
        'renderScorePanel',
        'renderDiscardPileModal',
        'applyHandFanLayout',
        'isModernFanHandEnabled'
    ];
    for (const expName of expectedWindowExports) {
        assert.equal(typeof windowMock[expName], 'function', `缺少 window.${expName} 導出`);
    }

    // 扇形手牌列邏輯與斷點/開關測試
    assert.equal(windowMock.UI_CONFIG.FAN_HAND_LAYOUT, true, '預設應開啟 FAN_HAND_LAYOUT');

    function makeStyleBox() {
        const map = new Map();
        return {
            setProperty: (k, v) => map.set(k, String(v)),
            getPropertyValue: (k) => map.get(k) || '',
            removeProperty: (k) => map.delete(k)
        };
    }

    function makeClassBox() {
        const set = new Set();
        return {
            add: (...cls) => cls.forEach(c => set.add(c)),
            remove: (...cls) => cls.forEach(c => set.delete(c)),
            contains: (c) => set.has(c)
        };
    }

    function makeMockHand(count) {
        const cards = Array.from({ length: count }, () => {
            const listeners = {};
            return {
                style: makeStyleBox(),
                classList: makeClassBox(),
                dataset: {},
                addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
                dispatchEvent: (ev) => { (listeners[ev] || []).forEach(fn => fn()); }
            };
        });
        const handListeners = {};
        return {
            cards,
            style: makeStyleBox(),
            classList: makeClassBox(),
            querySelectorAll: (sel) => (sel === '.minute-card' ? cards : []),
            addEventListener: (ev, fn) => { (handListeners[ev] = handListeners[ev] || []).push(fn); },
            dispatchEvent: (ev) => { (handListeners[ev] || []).forEach(fn => fn()); }
        };
    }

    // 1) 現代桌機模式：1 張與 12 張驗證
    hasModernOverlay = true;
    windowMock.innerWidth = 1280;
    windowMock.UI_CONFIG.FAN_HAND_LAYOUT = true;

    const hand1 = makeMockHand(1);
    assert.equal(windowMock.applyHandFanLayout(hand1), true, '現代桌機應啟用扇形手牌列');
    assert.equal(hand1.classList.contains('hand-fan-layout'), true);
    assert.equal(hand1.style.getPropertyValue('--fan-overlap'), '0px', '1 張牌不應重疊');
    assert.equal(hand1.cards[0].style.getPropertyValue('--fan-angle'), '0deg', '1 張牌角度應為 0deg');
    assert.equal(hand1.cards[0].style.getPropertyValue('--fan-y'), '0px', '1 張牌高度偏移應為 0px');

    const hand12 = makeMockHand(12);
    assert.equal(windowMock.applyHandFanLayout(hand12), true);
    assert.equal(hand12.style.getPropertyValue('--fan-overlap'), '-12px', '12 張牌右側交疊負邊距應為 -12px');
    const firstAngle = parseFloat(hand12.cards[0].style.getPropertyValue('--fan-angle'));
    const lastAngle = parseFloat(hand12.cards[11].style.getPropertyValue('--fan-angle'));
    const firstY = parseFloat(hand12.cards[0].style.getPropertyValue('--fan-y'));
    const lastY = parseFloat(hand12.cards[11].style.getPropertyValue('--fan-y'));
    const midY = parseFloat(hand12.cards[5].style.getPropertyValue('--fan-y'));
    assert.equal(firstAngle, -lastAngle, '首尾角度必須嚴格對稱互為相反數');
    assert(lastAngle > 0, '右側末張牌角度應為正值');
    assert.equal(firstY, lastY, '首尾高度偏移必須相等');
    assert(midY < firstY, '中央卡牌應高於兩端卡牌');
    hand12.cards.forEach((c, idx) => {
        assert.equal(c.style.getPropertyValue('--fan-index'), String(idx), '--fan-index 應遞增確保右側疊在左側之上');
    });

    // 懸停撥開鄰牌測試
    hand12.cards[5].dispatchEvent('pointerenter');
    assert.equal(hand12.cards[4].style.getPropertyValue('--fan-spread-x'), '-16px', '左鄰牌應向左撥開');
    assert.equal(hand12.cards[6].style.getPropertyValue('--fan-spread-x'), '18px', '右鄰牌應向右撥開');
    hand12.cards[5].dispatchEvent('pointerleave');
    assert.equal(hand12.cards[4].style.getPropertyValue('--fan-spread-x'), '0px', '離開懸停應重置撥開');

    // 2) 停用設定應移除扇形並清除變數
    windowMock.UI_CONFIG.FAN_HAND_LAYOUT = false;
    assert.equal(windowMock.applyHandFanLayout(hand12), false, '關閉開關時應停用扇形');
    assert.equal(hand12.classList.contains('hand-fan-layout'), false);
    assert.equal(hand12.style.getPropertyValue('--fan-overlap'), '');
    assert.equal(hand12.cards[0].style.getPropertyValue('--fan-angle'), '');

    // 3) 手機寬度 (<= 768) 應維持原本橫向滑動平列
    windowMock.UI_CONFIG.FAN_HAND_LAYOUT = true;
    windowMock.innerWidth = 480;
    assert.equal(windowMock.applyHandFanLayout(hand12), false, '手機端應保持平列不啟用扇形');
    assert.equal(hand12.classList.contains('hand-fan-layout'), false);

    // 4) 經典版 (無現代版 DOM 標識) 不應套用扇形
    hasModernOverlay = false;
    windowMock.innerWidth = 1280;
    assert.equal(windowMock.applyHandFanLayout(hand12), false, '經典版不應套用扇形');
    assert.equal(hand12.classList.contains('hand-fan-layout'), false);

    // 5) next-step-btn 提示與禁用狀態機回歸測試 (9 種狀態)
    assert(windowMock.i18n && typeof windowMock.i18n.setLanguage === 'function', '缺少 window.i18n.setLanguage');
    windowMock.i18n.setLanguage('zh-TW');

    const makeNextBtnGs = (overrides) => Object.assign({
        gameMode: '5P',
        gameRound: 1,
        roundMarker: 1,
        phase: 'idle',
        gameEnded: false,
        hasShownGameOverPanel: false,
        players: [
            {
                id: 'SM_1',
                name: '時魔幼體 1',
                type: '時魔',
                roleCard: '分針',
                isHuman: true,
                isEjected: false,
                gearCards: 5,
                mana: 3,
                score: 0,
                d6Die: null,
                currentClockPosition: null,
                hand: [{ value: 10, gear: true }],
                hourCards: [],
                specialAbilityUsed: false
            },
            {
                id: 'AI_1',
                name: '對手A',
                type: '時魔',
                roleCard: '時針',
                isHuman: false,
                isEjected: false,
                gearCards: 5,
                mana: 3,
                score: 0,
                d6Die: null,
                currentClockPosition: null,
                hand: [],
                hourCards: []
            }
        ],
        hourDeck: [{ number: 1 }, { number: 2 }],
        clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
        minuteDiscard: [],
        currentRoundAIChoices: null,
        currentDrawnHourCards: null,
        currentMinuteChoices: null,
        hourPickOrder: null,
        nextHourPickerIndex: 0,
        waitingHourChoice: false,
        waitingHourChoicePlayerId: null,
        waitingAbilityChoice: false,
        waitingAbilityChoicePlayerId: null,
        waitingSecondHandFinalChoice: false,
        waitingSecondHandFinalChoicePlayerId: null,
        waitingMinuteHandChoice: false,
        isPlayingMinuteClash: false,
        sinTargetingMode: 'default'
    }, overrides);

    const nextBtnCases = [
        ['閒置／回合結束', {}, false, '下一回合'],
        ['等待人類出分鐘卡（已有預覽小時卡）', { currentDrawnHourCards: [{ number: 5 }, { number: 8 }], currentRoundAIChoices: [{ playerId: 'AI_1', card: { value: 12 } }], hourPickOrder: null }, true, '請出牌'],
        ['秒針 2 選 1 階段（尚有預覽小時卡）', { currentDrawnHourCards: [{ number: 5 }, { number: 8 }], currentRoundAIChoices: null, waitingSecondHandFinalChoice: true, waitingSecondHandFinalChoicePlayerId: 'SM_1', secondHandPendingCards: [{ value: 10 }, { value: 20 }] }, true, '請完成秒針 2 選 1'],
        ['分鐘卡比牌動畫中', { currentDrawnHourCards: [{ number: 5 }, { number: 8 }], hourPickOrder: [{ playerId: 'AI_1' }, { playerId: 'SM_1' }], isPlayingMinuteClash: true }, true, '比較分鐘數值中'],
        ['對手挑選小時卡中', { currentDrawnHourCards: [{ number: 5 }, { number: 8 }], isPlayingMinuteClash: false, hourPickOrder: [{ playerId: 'AI_1' }, { playerId: 'SM_1' }], nextHourPickerIndex: 0, waitingHourChoice: false }, true, '等待對手挑選小時卡'],
        ['輪到人類挑選小時卡', { currentDrawnHourCards: [{ number: 5 }], isPlayingMinuteClash: false, hourPickOrder: [{ playerId: 'AI_1' }, { playerId: 'SM_1' }], nextHourPickerIndex: 1, waitingHourChoice: true, waitingHourChoicePlayerId: 'SM_1' }, true, '請挑選小時卡'],
        ['AI 第 2 順位剛拿走最後一張卡至結算前空窗', { currentDrawnHourCards: [], isPlayingMinuteClash: false, hourPickOrder: [{ playerId: 'SM_1' }, { playerId: 'AI_1' }], nextHourPickerIndex: 2, waitingHourChoice: false }, true, '等待對手挑選小時卡'],
        ['分針能力等待中', { currentDrawnHourCards: null, hourPickOrder: null, waitingMinuteHandChoice: true }, false, '下一回合 (略過能力)'],
        ['遊戲結束', { gameEnded: true, hasShownGameOverPanel: true }, true, '遊戲結束']
    ];

    for (const [caseName, overrides, expectedDisabled, expectedText] of nextBtnCases) {
        ctx.updateUI(makeNextBtnGs(overrides));
        assert.equal(nextStepBtnMock.disabled, expectedDisabled, `[${caseName}] next-step-btn.disabled 應為 ${expectedDisabled}`);
        assert.equal(nextStepBtnMock.textContent, expectedText, `[${caseName}] next-step-btn.textContent 應為「${expectedText}」`);
    }

    // 6) 跨局換局數值更換與重開新局不觸發畫面震動／受擊特效回歸測試
    {
        let screenShakeCount = 0;
        let tokenShakeCount = 0;
        let damageSfxCount = 0;
        let floatTextCount = 0;
        const floatTexts = [];

        const bodyClasses = new Set();
        const bodyMock = {
            offsetWidth: 0,
            classList: {
                add: (c) => {
                    bodyClasses.add(c);
                    if (c === 'screen-damage-shake') screenShakeCount++;
                },
                remove: (c) => bodyClasses.delete(c),
                contains: (c) => bodyClasses.has(c)
            },
            appendChild: (el) => {
                floatTextCount++;
                floatTexts.push(el && el.textContent ? el.textContent : '');
            }
        };

        const nextStepBtn2 = {
            id: 'next-step-btn',
            disabled: false,
            textContent: '',
            onclick: noop,
            style: {},
            classList: makeClassBox()
        };

        const uiWin = {
            innerWidth: 1280,
            innerHeight: 800,
            addEventListener: noop,
            removeEventListener: noop,
            localStorage: { getItem: () => null, setItem: noop },
            UI_CONFIG: undefined,
            GAME_CONFIG: undefined,
            getEffectiveHumanPlayerId: () => 'SM_1',
            setHumanPlayerId: noop,
            ModernBoard: {
                shakeToken: () => { tokenShakeCount++; },
                getTokenScreenPosition: () => ({ x: 400, y: 300 })
            },
            gameAudio: {
                playDamage: () => { damageSfxCount++; },
                playConfirm: noop,
                playChime: noop
            }
        };
        uiWin.window = uiWin;

        const uiDoc = {
            readyState: 'loading',
            body: bodyMock,
            documentElement: { style: makeStyleBox() },
            getElementById: (id) => (id === 'next-step-btn' ? nextStepBtn2 : null),
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener: noop,
            removeEventListener: noop,
            createElement: () => ({
                className: '',
                textContent: '',
                style: {},
                classList: makeClassBox(),
                setAttribute: noop,
                appendChild: noop,
                remove: noop,
                addEventListener: noop
            })
        };
        uiWin.document = uiDoc;

        const uiCtx = {
            window: uiWin,
            document: uiDoc,
            localStorage: uiWin.localStorage,
            console: { log: noop, warn: noop, error: console.error },
            setTimeout: noop,
            clearTimeout: noop,
            setInterval: noop,
            clearInterval: noop,
            getEffectiveHumanPlayerId: () => 'SM_1',
            setHumanPlayerId: noop
        };
        vm.createContext(uiCtx);

        const fullLoadOrder = [
            'locales/zh-TW.js',
            'locales/en-US.js',
            'js/core/i18n.js',
            'js/core/config.js',
            'js/ui/ui_modals.js',
            'js/ui/ui_components.js',
            'js/ui/ui_animations.js',
            'js/ui/ui_panels.js',
            'js/ui/ui_panel_score.js',
            'js/ui/ui_panel_discard.js',
            'js/ui/ui_panel_abilities.js',
            'js/ui/ui_hand_drag.js',
            'js/ui/ui_settlement.js',
            'js/ui/ui_hud_fx.js',
            'js/ui/ui_settings.js',
            'js/ui/ui.js'
        ];
        for (const rel of fullLoadOrder) {
            vm.runInContext(readProjectFile(rel), uiCtx);
        }

        uiWin.i18n.setLanguage('zh-TW');
        uiWin.UI_CONFIG.SEQUENTIAL_EFFECTS = false;
        uiWin.UI_CONFIG.SCREEN_SHAKE = true;

        const makeRoundState = (gameRound, humanGear, humanMana, humanDie, aiGear = 4) => ({
            gameMode: '5P',
            gameRound,
            roundMarker: 1,
            phase: 'idle',
            gameEnded: false,
            hasShownGameOverPanel: false,
            players: [
                {
                    id: 'SM_1',
                    name: '時魔幼體 1',
                    type: '時魔',
                    roleCard: '時魔幼體 1',
                    isHuman: true,
                    isEjected: false,
                    gearCards: humanGear,
                    mana: humanMana,
                    score: 0,
                    d6Die: humanDie,
                    shieldUsed: false,
                    currentClockPosition: null,
                    hand: [{ value: 10, gear: true }],
                    hourCards: [],
                    specialAbilityUsed: false
                },
                {
                    id: 'AI_1',
                    name: '對手A',
                    type: '時之惡',
                    roleCard: '時之惡',
                    isHuman: false,
                    isEjected: false,
                    gearCards: aiGear,
                    mana: aiGear,
                    score: 0,
                    d6Die: 3,
                    shieldUsed: false,
                    currentClockPosition: null,
                    hand: [],
                    hourCards: []
                }
            ],
            hourDeck: [{ number: 1 }, { number: 2 }],
            clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
            minuteDiscard: [],
            currentRoundAIChoices: null,
            currentDrawnHourCards: null,
            currentMinuteChoices: null,
            hourPickOrder: null,
            nextHourPickerIndex: 0,
            waitingHourChoice: false,
            waitingHourChoicePlayerId: null,
            waitingAbilityChoice: false,
            waitingAbilityChoicePlayerId: null,
            waitingSecondHandFinalChoice: false,
            waitingSecondHandFinalChoicePlayerId: null,
            waitingMinuteHandChoice: false,
            isPlayingMinuteClash: false,
            sinTargetingMode: 'default'
        });

        // 情境 1：第 1 局初次渲染，建立基準，不觸發震動／受擊／浮字
        uiCtx.updateUI(makeRoundState(1, 5, 5, 3));
        assert.equal(screenShakeCount, 0, '[情境 1] 第 1 局初次渲染不應觸發畫面震動');
        assert.equal(tokenShakeCount, 0, '[情境 1] 第 1 局初次渲染不應觸發棋子震動');
        assert.equal(damageSfxCount, 0, '[情境 1] 第 1 局初次渲染不應播放受擊音效');
        assert.equal(floatTextCount, 0, '[情境 1] 第 1 局初次渲染不應產生浮動文字');

        // 情境 2：同局內人類玩家扣除 GP，應正常觸發一次畫面震動、棋子震動、音效與浮字
        uiCtx.updateUI(makeRoundState(1, 4, 5, 3));
        assert.equal(screenShakeCount, 1, '[情境 2] 同局內扣除 GP 應觸發 1 次畫面震動');
        assert.equal(tokenShakeCount, 1, '[情境 2] 同局內扣除 GP 應觸發 1 次棋子震動');
        assert.equal(damageSfxCount, 1, '[情境 2] 同局內扣除 GP 應播放 1 次受擊音效');
        assert.equal(floatTextCount, 1, '[情境 2] 同局內扣除 GP 應顯示 1 筆浮動文字');

        // 情境 3：直接呼叫 processFloatingText 模擬跨局切換（gameRound: 1 -> 2 且數值降低）
        uiCtx.processFloatingText(makeRoundState(2, 2, 2, 1, 2));
        assert.equal(screenShakeCount, 1, '[情境 3] 直接呼叫 processFloatingText 跨局更換數值不應觸發畫面震動');
        assert.equal(tokenShakeCount, 1, '[情境 3] 直接呼叫 processFloatingText 跨局更換數值不應觸發棋子震動');
        assert.equal(damageSfxCount, 1, '[情境 3] 直接呼叫 processFloatingText 跨局更換數值不應播放受擊音效');
        assert.equal(floatTextCount, 1, '[情境 3] 直接呼叫 processFloatingText 跨局更換數值不應產生浮動文字');

        // 情境 4：先同步第 2 局高數值，再經由完整 updateUI 跨局進入第 3 局低數值（5 -> 2）
        uiCtx.updateUI(makeRoundState(2, 5, 5, 3, 5));
        const beforeR3Screen = screenShakeCount;
        const beforeR3Token = tokenShakeCount;
        const beforeR3Sfx = damageSfxCount;
        const beforeR3Float = floatTextCount;
        uiCtx.updateUI(makeRoundState(3, 2, 2, 1, 2));
        assert.equal(screenShakeCount, beforeR3Screen, '[情境 4] updateUI 進入第 3 局重新分配較低數值不應觸發畫面震動');
        assert.equal(tokenShakeCount, beforeR3Token, '[情境 4] updateUI 進入第 3 局不應觸發棋子受擊震動');
        assert.equal(damageSfxCount, beforeR3Sfx, '[情境 4] updateUI 進入第 3 局不應播放受擊音效');
        assert.equal(floatTextCount, beforeR3Float, '[情境 4] updateUI 進入第 3 局不應產生數值浮動文字');

        // 情境 5：第 3 局內再度扣除 GP，證明新局基準已正確建立
        uiCtx.updateUI(makeRoundState(3, 1, 2, 1, 2));
        assert.equal(screenShakeCount, beforeR3Screen + 1, '[情境 5] 第 3 局內實際扣血應正常觸發畫面震動');
        assert.equal(tokenShakeCount, beforeR3Token + 1, '[情境 5] 第 3 局內實際扣血應正常觸發棋子震動');
        assert.equal(damageSfxCount, beforeR3Sfx + 1, '[情境 5] 第 3 局內實際扣血應正常播放受擊音效');
        assert.equal(floatTextCount, beforeR3Float + 1, '[情境 5] 第 3 局內實際扣血應正常產生浮動文字');

        // 情境 6：透過 resetRightPanels() 重開新局（同為 gameRound=1 但起始 GP 較低），不應觸發震動
        uiCtx.resetRightPanels(makeRoundState(1, 5, 5, 3));
        uiCtx.updateUI(makeRoundState(1, 5, 5, 3));
        const beforeRestartScreen = screenShakeCount;
        const restartGs = makeRoundState(1, 2, 2, 1, 2);
        uiCtx.resetRightPanels(restartGs);
        uiCtx.updateUI(restartGs);
        assert.equal(screenShakeCount, beforeRestartScreen, '[情境 6] resetRightPanels 重開新局不應觸發畫面震動');

        // 情境 7：同局內僅花費 MP（GP 不變），只顯示浮字，不得觸發棋子震動、受擊音效或畫面震動
        const beforeMpScreen = screenShakeCount;
        const beforeMpToken = tokenShakeCount;
        const beforeMpSfx = damageSfxCount;
        const beforeMpFloat = floatTextCount;
        uiCtx.updateUI(makeRoundState(1, 2, 1, 1, 2));
        assert.equal(screenShakeCount, beforeMpScreen, '[情境 7] 花費 MP 不應觸發畫面震動');
        assert.equal(tokenShakeCount, beforeMpToken, '[情境 7] 花費 MP 不應觸發棋子受擊震動');
        assert.equal(damageSfxCount, beforeMpSfx, '[情境 7] 花費 MP 不應播放受擊音效');
        assert.equal(floatTextCount, beforeMpFloat + 1, '[情境 7] 花費 MP 仍應顯示 1 筆浮動文字');

        // 情境 8：重開遊戲流程必須清空首次入鐘面追蹤器（避免模糊浮現特效不再播放）
        const uiSrc = readProjectFile('js/ui/ui.js');
        assert(/uiTokenMemory = \{\};[^\n]*\r?\n\s*trackedEnteredClockPlayerIds\.clear\(\);/.test(uiSrc), '[情境 8] 重開遊戲流程應呼叫 trackedEnteredClockPlayerIds.clear()');

        // 情境 9：玩家操控受詛者時，護盾抵消應顯示「護盾抵免」且不觸發受擊震動／音效；護盾耗盡重置不應顯示 +2 ⛨
        uiWin.getEffectiveHumanPlayerId = () => 'SCZ';
        uiCtx.getEffectiveHumanPlayerId = () => 'SCZ';
        const makeSczRoundState = (gear, die, extra = {}) => ({
            gameMode: '5P',
            gameRound: 1,
            roundMarker: 1,
            phase: 'idle',
            gameEnded: false,
            hasShownGameOverPanel: false,
            players: [
                Object.assign({
                    id: 'SCZ',
                    name: '受詛者',
                    type: '受詛者',
                    roleCard: '受詛者',
                    isHuman: true,
                    isEjected: false,
                    gearCards: gear,
                    mana: gear,
                    score: 0,
                    d6Die: die,
                    shieldUsed: false,
                    currentClockPosition: null,
                    hand: [{ value: 10, gear: true }],
                    hourCards: [],
                    specialAbilityUsed: false
                }, extra)
            ],
            hourDeck: [{ number: 1 }, { number: 2 }],
            clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
            minuteDiscard: [],
            currentRoundAIChoices: null,
            currentDrawnHourCards: null,
            currentMinuteChoices: null,
            hourPickOrder: null,
            nextHourPickerIndex: 0,
            waitingHourChoice: false,
            waitingHourChoicePlayerId: null,
            waitingAbilityChoice: false,
            waitingAbilityChoicePlayerId: null,
            waitingSecondHandFinalChoice: false,
            waitingSecondHandFinalChoicePlayerId: null,
            waitingMinuteHandChoice: false,
            isPlayingMinuteClash: false,
            sinTargetingMode: 'default'
        });
        uiCtx.resetRightPanels(makeSczRoundState(4, 3));
        uiCtx.updateUI(makeSczRoundState(4, 3));

        const beforeSczBlockScreen = screenShakeCount;
        const beforeSczBlockToken = tokenShakeCount;
        const beforeSczBlockSfx = damageSfxCount;
        const beforeSczBlockFloat = floatTexts.length;
        const sczBlockedState = makeSczRoundState(4, 2, { lastShieldOutcome: 'blocked', triggerShieldAnim: true });
        uiCtx.updateUI(sczBlockedState);
        assert.equal(screenShakeCount, beforeSczBlockScreen, '[情境 9] 受詛者護盾抵消不應觸發畫面震動');
        assert.equal(tokenShakeCount, beforeSczBlockToken, '[情境 9] 受詛者護盾抵消不應觸發棋子受擊震動');
        assert.equal(damageSfxCount, beforeSczBlockSfx, '[情境 9] 受詛者護盾抵消不應播放受擊音效');
        const blockTexts = floatTexts.slice(beforeSczBlockFloat);
        assert.equal(blockTexts.length, 1, '[情境 9] 受詛者護盾抵消應顯示 1 筆抵免浮字');
        assert(blockTexts[0].includes('護盾抵免'), `[情境 9] 浮字應包含「護盾抵免」，實為：${blockTexts[0]}`);
        assert.equal(sczBlockedState.players[0].lastShieldOutcome, undefined, '[情境 9] lastShieldOutcome 應已被消費清除');
        assert.equal(sczBlockedState.players[0].triggerShieldAnim, undefined, '[情境 9] triggerShieldAnim 應已被消費清除');

        // 先降到 1 點護盾（再抵消一次），接著觸發最後 1 點護盾破裂重置 (1 -> 0 -> 3, GP 4 -> 3)
        uiCtx.updateUI(makeSczRoundState(4, 1, { lastShieldOutcome: 'blocked', triggerShieldAnim: true }));
        const beforeSczBreakFloat = floatTexts.length;
        uiCtx.updateUI(makeSczRoundState(3, 3, { lastShieldOutcome: 'broken', triggerShieldAnim: true }));
        const breakTexts = floatTexts.slice(beforeSczBreakFloat);
        assert(breakTexts.some(t => t.includes('GP')), `[情境 9] 護盾耗盡應顯示 GP 扣減浮字：${breakTexts.join(', ')}`);
        assert(!breakTexts.some(t => t.includes('⛨') || t.includes('+2')), `[情境 9] 護盾破裂重置不應顯示誤導的 +2 ⛨：${breakTexts.join(', ')}`);

        // 情境 10：分針能力選擇面板應顯示 ↺ 逆時針 ( X ) 與 ↻ 順時針 ( Y ) 預覽目標數字
        const evoChildren = [];
        const evoAreaMock = {
            innerHTML: '',
            appendChild: (node) => {
                evoChildren.push(node);
                return node;
            }
        };
        const origGetById = uiDoc.getElementById;
        const origCreateEl = uiDoc.createElement;
        uiDoc.getElementById = (id) => (id === 'evolution-progress-area' ? evoAreaMock : origGetById(id));
        uiDoc.createElement = (tag) => {
            const el = origCreateEl(tag);
            el.children = [];
            el.appendChild = (child) => { el.children.push(child); return child; };
            return el;
        };
        uiWin.GAME_CONFIG.enableAbilities = true;
        const minClock = Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] }));
        minClock[3].cards.push({ number: 4 });
        minClock[5].cards.push({ number: 6 });
        uiCtx.renderEvolutionPanel({
            gameMode: '5P',
            abilityMarker: false,
            waitingMinuteHandChoice: true,
            clockFace: minClock,
            players: []
        }, {
            id: 'SM_1',
            type: '時魔',
            roleCard: '分針',
            isEjected: false,
            mana: 3,
            currentClockPosition: 5,
            hourCards: []
        });
        uiDoc.getElementById = origGetById;
        uiDoc.createElement = origCreateEl;
        const panelEl = evoChildren[0];
        const btnGroupEl = panelEl && Array.isArray(panelEl.children)
            ? panelEl.children.find(n => Array.isArray(n.children) && n.children.length === 3)
            : null;
        assert(btnGroupEl, '[情境 10] 分針能力應渲染 3 個按鈕');
        assert.equal(btnGroupEl.children[0].textContent, '↺ 逆時針 (→ 4 點)', '[情境 10] 逆時針按鈕應顯示前往刻度 4');
        assert.equal(btnGroupEl.children[1].textContent, '↻ 順時針 (→ 6 點)', '[情境 10] 順時針按鈕應顯示前往刻度 6');

        // 情境 11：escapeHtml 特殊字元轉義驗證
        assert.equal(typeof uiWin.escapeHtml, 'function', '[情境 11] window.escapeHtml 應已導出');
        assert.equal(
            uiWin.escapeHtml(`<script>"a"&'b'</script>`),
            '&lt;script&gt;&quot;a&quot;&amp;&#39;b&#39;&lt;/script&gt;',
            '[情境 11] escapeHtml 應完整轉義 HTML 特殊字元'
        );

        // 情境 12：動態 HTML 插入點 XSS 轉義回歸測試（涵蓋玩家名稱、角色名、追趕橫幅、受詛者監控、棄牌頂牌與比牌舞台）
        {
            const xssPayload = `<img src=x onerror="window.__xss=1">`;
            const attrPayload = `"><svg onload=1>`;
            const escapedXss = uiWin.escapeHtml(xssPayload);
            const escapedAttr = uiWin.escapeHtml(attrPayload);

            const makeXssNode = (tag = 'div') => {
                const node = {
                    tagName: String(tag).toUpperCase(),
                    className: '',
                    id: '',
                    innerHTML: '',
                    textContent: '',
                    style: { cssText: '', display: '', color: '', setProperty() {} },
                    dataset: {},
                    attrs: {},
                    children: [],
                    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
                    setAttribute(k, v) { this.attrs[k] = String(v); },
                    getAttribute(k) { return this.attrs[k] || null; },
                    appendChild(child) { this.children.push(child); return child; },
                    querySelectorAll: () => [],
                    querySelector: () => null,
                    addEventListener() {}
                };
                return node;
            };
            const collectHtmlTree = (node) => {
                if (!node) return '';
                let acc = String(node.innerHTML || '');
                if (Array.isArray(node.children)) {
                    for (const ch of node.children) acc += collectHtmlTree(ch);
                }
                return acc;
            };

            const playersBox = makeXssNode('div');
            const roundScoreBox = makeXssNode('div');
            const roundOverlay = makeXssNode('div');
            const roundTitle = makeXssNode('div');
            const roundSub = makeXssNode('div');
            const discardStack = makeXssNode('div');
            const discardZone = makeXssNode('div');
            const humanRoleEl = makeXssNode('div');
            const evoArea = makeXssNode('div');
            const clashOverlay = makeXssNode('div');

            const origGetById12 = uiDoc.getElementById;
            const origCreateEl12 = uiDoc.createElement;
            const origQuerySel12 = uiDoc.querySelector;
            const idMap12 = {
                'players-section': playersBox,
                'round-ready-score-table': roundScoreBox,
                'round-ready-overlay': roundOverlay,
                'round-ready-title': roundTitle,
                'round-ready-content': roundSub,
                'discard-pile-stack': discardStack,
                'discard-pile-zone': discardZone,
                'human-role-display': humanRoleEl,
                'evolution-progress-area': evoArea,
                'minute-clash-overlay': clashOverlay
            };
            uiDoc.getElementById = (id) => idMap12[id] || null;
            uiDoc.createElement = (tag) => makeXssNode(tag);
            uiDoc.querySelector = (sel) => (sel === '#players-section' ? playersBox : null);

            const xssPlayer = {
                id: 'SM_1',
                name: xssPayload,
                type: '時魔',
                roleCard: `時魔幼體${attrPayload}`,
                gearCards: 3,
                mana: 3,
                score: 5,
                roundScore: 3,
                isEjected: false,
                shieldUsed: false,
                currentClockPosition: 4,
                hand: [{ value: 10, gear: 1 }],
                hourCards: [{ number: 5, ageGroup: `幼年${attrPayload}`, isPrecious: true }]
            };
            const xssState = {
                gameMode: '5P',
                gameRound: 2,
                roundMarker: 3,
                abilityMarker: false,
                players: [
                    xssPlayer,
                    { id: 'SCZ', name: attrPayload, type: '受詛者', roleCard: '受詛者', gearCards: 2, mana: 2, score: 2, isEjected: false, d6Die: 2, currentClockPosition: 1, hand: [], hourCards: [] }
                ],
                clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
                lastCatchUpInfo: { awarded: true, round: 3, playerName: xssPayload, minScore: 2 },
                minuteDiscard: [{ value: 12, gear: 1, playerId: 'AI_OTHER', playerName: attrPayload, isHuman: false }]
            };

            try {
                // 1) ui_components.js: renderAIPlayers (角色狀態卡)
                uiCtx.renderAIPlayers(xssState, 'OTHER');
                const playersHtml = collectHtmlTree(playersBox);
                assert(!playersHtml.includes(xssPayload) && !playersHtml.includes(attrPayload), '[情境 12] renderAIPlayers 不得輸出未轉義 XSS payload');
                assert(playersHtml.includes(escapedXss) && playersHtml.includes(escapedAttr), '[情境 12] renderAIPlayers 應保留轉義後的玩家名稱');

                // 2) ui_settlement.js: showRoundReadyModal (局末結算表與落後追趕橫幅)
                uiWin.showRoundReadyModal('第 2 局準備', '結算完成', null, xssState);
                const scoreHtml = collectHtmlTree(roundScoreBox);
                assert(!scoreHtml.includes(xssPayload) && !scoreHtml.includes(attrPayload), '[情境 12] 局末結算表與追趕橫幅不得輸出未轉義 XSS payload');
                assert(scoreHtml.includes(escapedXss), '[情境 12] 局末結算表應保留轉義後的玩家名稱');

                // 3) ui_panel_abilities.js: renderSczMissionPanel (幼體持卡監控)
                uiCtx.renderSczMissionPanel(xssState, xssState.players[1], evoArea);
                const cursedHtml = collectHtmlTree(evoArea);
                assert(!cursedHtml.includes(xssPayload), '[情境 12] 受詛者監控列表不得輸出未轉義 XSS payload');
                assert(cursedHtml.includes(escapedXss), '[情境 12] 受詛者監控列表應保留轉義後的玩家名稱');

                // 4) ui_panels.js: renderDiscardPile (棄牌堆頂牌 title 屬性)
                uiCtx.renderDiscardPile(xssState, xssPlayer);
                const discardHtml = collectHtmlTree(discardStack);
                assert(!discardHtml.includes(attrPayload), '[情境 12] 棄牌頂牌不得輸出未轉義屬性逸出');
                assert(discardHtml.includes(escapedAttr), '[情境 12] 棄牌頂牌 title 屬性應正確轉義');

                // 5) ui_hand_drag.js: renderHumanPlayerArea (角色顯示)
                uiCtx.renderHumanPlayerArea(xssState, xssPlayer, {
                    isWaitingMinuteInput: false,
                    isWaitingHourInput: false,
                    isWaitingSecondFinalChoice: false
                });
                assert(!String(humanRoleEl.innerHTML || '').includes(attrPayload), '[情境 12] humanRoleEl 不得輸出未轉義角色名');
                assert(String(humanRoleEl.innerHTML || '').includes(escapedAttr), '[情境 12] humanRoleEl 應保留轉義後的角色名稱');

                // 6) ui_animations.js: playMinuteClashAnimation (比牌舞台玩家名)
                const clashChoices = [{ playerId: 'SM_1', playerName: xssPayload, card: { value: 25, gear: 1 } }];
                uiWin.playMinuteClashAnimation(xssState, clashChoices, clashChoices, () => {});
                const clashHtml = collectHtmlTree(clashOverlay);
                assert(!clashHtml.includes(xssPayload), '[情境 12] 比牌舞台不得輸出未轉義 XSS payload');
                assert(clashHtml.includes(escapedXss), '[情境 12] 比牌舞台應保留轉義後的玩家名稱');

                // 7) ui_settlement.js: renderSpecialVictoryProgress (3P 與 5P 角色名/玩家名轉義)
                const svBox = makeXssNode('div');
                uiWin.renderSpecialVictoryProgress({
                    gameMode: '3P',
                    players: [
                        { id: 'SM_1', name: xssPayload, type: '時魔', roleCard: '', isEjected: false, gearCards: 2, score: 4 },
                        { id: 'SM_2', name: attrPayload, type: '時魔', roleCard: '', isEjected: true, gearCards: 0, score: 1 }
                    ]
                }, svBox);
                const sv3pHtml = collectHtmlTree(svBox);
                assert(!sv3pHtml.includes(xssPayload) && !sv3pHtml.includes(attrPayload), '[情境 12] renderSpecialVictoryProgress (3P) 不得輸出未轉義 XSS');
                assert(sv3pHtml.includes(escapedXss) && sv3pHtml.includes(escapedAttr), '[情境 12] renderSpecialVictoryProgress (3P) 應保留轉義後的名稱');

                uiWin.renderSpecialVictoryProgress({
                    gameMode: '5P',
                    gameRound: 2,
                    clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
                    players: [
                        { id: 'SM_1', name: xssPayload, type: '時魔', roleCard: '', isEjected: false, hasEverBeenEjected: false, gearCards: 2 },
                        { id: 'SM_2', name: 'SM2', type: '時魔', roleCard: '時針', isEjected: false, hasEverBeenEjected: false, gearCards: 2 },
                        { id: 'SM_3', name: 'SM3', type: '時魔', roleCard: '分針', isEjected: false, hasEverBeenEjected: false, gearCards: 2 },
                        { id: 'sin', name: attrPayload, type: '時之惡', roleCard: '時之惡', isEjected: false, gearCards: 3 },
                        { id: 'SCZ', name: 'SCZ', type: '受詛者', roleCard: '受詛者', isEjected: false, gearCards: 3 }
                    ]
                }, svBox);
                const sv5pHtml = collectHtmlTree(svBox);
                assert(!sv5pHtml.includes(xssPayload), '[情境 12] renderSpecialVictoryProgress (5P) 不得輸出未轉義 XSS');
                assert(sv5pHtml.includes(escapedXss), '[情境 12] renderSpecialVictoryProgress (5P) 應保留轉義後的名稱');
            } finally {
                uiDoc.getElementById = origGetById12;
                uiDoc.createElement = origCreateEl12;
                uiDoc.querySelector = origQuerySel12;
            }
        }

        // 情境 13：無障礙彈窗 ARIA、焦點管理、Focus Trap、Esc 關閉與 Reduced Motion 回歸測試
        {
            // 1) 靜態檢核雙入口 HTML 所有 .modal-overlay 均具 role="dialog"、aria-modal="true" 及 aria-labelledby/aria-label
            for (const htmlFile of ['index.html', 'classic.html']) {
                const html = readProjectFile(htmlFile);
                const modalTags = html.match(/<div\b[^>]*class="[^"]*\bmodal-overlay\b[^"]*"[^>]*>/g) || [];
                assert(modalTags.length >= 10, `[情境 13] ${htmlFile} 應包含至少 10 個 .modal-overlay`);
                for (const tag of modalTags) {
                    assert(/role="dialog"/.test(tag), `[情境 13] ${htmlFile} 彈窗缺少 role="dialog": ${tag}`);
                    assert(/aria-modal="true"/.test(tag), `[情境 13] ${htmlFile} 彈窗缺少 aria-modal="true": ${tag}`);
                    assert(/aria-label(?:ledby)?="[^"]+"/.test(tag), `[情境 13] ${htmlFile} 彈窗缺少 aria-labelledby 或 aria-label: ${tag}`);
                }
            }

            // 2) 實測 ui_modals.js：openModal 焦點移入、Tab/Shift+Tab Focus Trap、Esc 與 data-no-esc、closeModal 焦點還原
            const keydownHandlers = [];
            const modalDoc = {
                activeElement: null,
                body: {
                    contains(el) { return el === triggerBtn || el === modalA || el === btnFirst || el === btnLast || el === modalNoEsc; },
                    focus() { modalDoc.activeElement = modalDoc.body; }
                },
                documentElement: { setAttribute() {}, style: { setProperty() {} } },
                addEventListener(ev, fn) { if (ev === 'keydown') keydownHandlers.push(fn); },
                getElementById: () => null,
                querySelector: () => null,
                querySelectorAll: () => []
            };
            const makeFocusableBtn = (id) => ({
                id,
                disabled: false,
                offsetParent: {},
                style: {},
                getAttribute: () => null,
                closest: () => null,
                focus() { modalDoc.activeElement = this; },
                blur() { if (modalDoc.activeElement === this) modalDoc.activeElement = modalDoc.body; }
            });
            const triggerBtn = makeFocusableBtn('trigger-btn');
            const btnFirst = makeFocusableBtn('modal-first-btn');
            const btnLast = makeFocusableBtn('modal-last-btn');

            const makeModalOverlay = (id, focusables, noEsc = false) => {
                const attrs = { role: 'dialog', 'aria-modal': 'true', 'aria-hidden': 'true' };
                if (noEsc) attrs['data-no-esc'] = 'true';
                const cls = new Set(['modal-overlay', 'hidden']);
                return {
                    id,
                    style: { display: 'none', setProperty() {} },
                    classList: {
                        add: c => cls.add(c),
                        remove: c => cls.delete(c),
                        contains: c => cls.has(c)
                    },
                    getAttribute: k => (k in attrs ? attrs[k] : null),
                    setAttribute: (k, v) => { attrs[k] = String(v); },
                    querySelector: () => null,
                    querySelectorAll: () => focusables,
                    contains: el => el === this || focusables.includes(el),
                    focus() { modalDoc.activeElement = this; }
                };
            };
            const modalA = makeModalOverlay('a11y-modal-a', [btnFirst, btnLast], false);
            const modalNoEsc = makeModalOverlay('a11y-modal-no-esc', [], true);

            const modalCtx = {
                console,
                document: modalDoc,
                localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
                addEventListener() {},
                getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', position: 'static' })
            };
            modalCtx.window = modalCtx;
            vm.createContext(modalCtx);
            vm.runInContext(readProjectFile('js/ui/ui_modals.js'), modalCtx);

            modalDoc.activeElement = triggerBtn;
            modalCtx.openModal(modalA);
            assert.equal(modalA.getAttribute('aria-hidden'), 'false', '[情境 13] openModal 應設 aria-hidden="false"');
            assert.equal(modalDoc.activeElement, btnFirst, '[情境 13] openModal 應將焦點移入第一個可聚焦元素');

            // Tab 於最後一顆按鈕時循環回第一顆
            modalDoc.activeElement = btnLast;
            let tabPrevented = false;
            keydownHandlers[0]({ key: 'Tab', shiftKey: false, preventDefault() { tabPrevented = true; } });
            assert.equal(tabPrevented, true, '[情境 13] Focus Trap 於尾端按 Tab 應攔截預設行為');
            assert.equal(modalDoc.activeElement, btnFirst, '[情境 13] Focus Trap 於尾端按 Tab 應循環回第一顆按鈕');

            // Shift+Tab 於第一顆按鈕時循環回最後一顆
            let shiftTabPrevented = false;
            keydownHandlers[0]({ key: 'Tab', shiftKey: true, preventDefault() { shiftTabPrevented = true; } });
            assert.equal(shiftTabPrevented, true, '[情境 13] Focus Trap 於首端按 Shift+Tab 應攔截預設行為');
            assert.equal(modalDoc.activeElement, btnLast, '[情境 13] Focus Trap 於首端按 Shift+Tab 應循環回最後一顆按鈕');

            // 開啟無子按鈕且 data-no-esc="true" 的巢狀彈窗：應備援聚焦彈窗本身，且 Esc 不可關閉
            modalCtx.openModal(modalNoEsc);
            assert.equal(modalNoEsc.getAttribute('tabindex'), '-1', '[情境 13] 無可聚焦子按鈕時應設 tabindex="-1"');
            assert.equal(modalDoc.activeElement, modalNoEsc, '[情境 13] 無可聚焦子按鈕時應備援聚焦彈窗本身');
            keydownHandlers[0]({ key: 'Escape', preventDefault() {} });
            assert.equal(modalNoEsc.getAttribute('aria-hidden'), 'false', '[情境 13] data-no-esc="true" 彈窗不得被 Esc 關閉');

            // 關閉巢狀彈窗後，焦點應優先回到下層仍開啟的 modalA
            modalCtx.closeModal(modalNoEsc);
            assert.equal(modalNoEsc.getAttribute('aria-hidden'), 'true', '[情境 13] closeModal 應設 aria-hidden="true"');
            assert.equal(modalDoc.activeElement, btnFirst, '[情境 13] 關閉巢狀彈窗後應將焦點移回下層頂端彈窗');

            // 按 Esc 關閉 modalA 後，焦點應還原到原本的 triggerBtn
            keydownHandlers[0]({ key: 'Escape', preventDefault() {} });
            assert.equal(modalA.getAttribute('aria-hidden'), 'true', '[情境 13] 可關閉彈窗按 Esc 應關閉');
            assert.equal(modalDoc.activeElement, triggerBtn, '[情境 13] 關閉最底層彈窗後應還原至原本觸發焦點');

            // 2b) 同時載入 ui_modals.js 與 ui.js：雙層巢狀彈窗按一次 Esc 僅能關最頂層，且關閉 story-overlay 必切回主 BGM
            const escKeyListeners = [];
            let switchBgmCalls = [];
            const escDoc = {
                activeElement: null,
                body: {
                    contains: () => true,
                    focus() {},
                    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
                    addEventListener() {}
                },
                documentElement: { setAttribute() {}, style: { setProperty() {} } },
                addEventListener(ev, fn) {
                    if (ev === 'keydown') escKeyListeners.push(fn);
                    if (ev === 'DOMContentLoaded') this._ready = fn;
                },
                getElementById: () => null,
                querySelector: () => null,
                querySelectorAll: () => []
            };
            const escCtx = {
                console, setTimeout, clearTimeout, setInterval, clearInterval,
                document: escDoc,
                localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
                addEventListener() {},
                getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', position: 'static' }),
                appLogger: { log() {}, warn() {}, error() {}, setUiSink() {}, logToConsole() {} },
                uiState: {},
                GAME_CONFIG: { gameMode: '5P', enableAbilities: true },
                UI_CONFIG: {},
                setupTabNavigation() {},
                bindNextStepButton() {},
                bindSelectionButtons() {},
                gameAudio: {
                    playClick() {},
                    switchBGM(type) { switchBgmCalls.push(type); }
                }
            };
            escCtx.window = escCtx;
            vm.createContext(escCtx);
            vm.runInContext(readProjectFile('js/ui/ui_modals.js'), escCtx);
            vm.runInContext(readProjectFile('js/ui/ui.js'), escCtx);
            if (typeof escDoc._ready === 'function') {
                try { escDoc._ready(); } catch (_) {}
            }
            const baseOverlay = makeModalOverlay('collection-overlay', [makeFocusableBtn('col-btn')], false);
            const storyOverlay = makeModalOverlay('story-overlay', [makeFocusableBtn('story-btn')], false);
            escCtx.openModal(baseOverlay);
            escCtx.openModal(storyOverlay);
            let escPrevented = false;
            escKeyListeners.forEach(fn => fn({ key: 'Escape', preventDefault() { escPrevented = true; } }));
            assert.equal(escPrevented, true, '[情境 13b] 按 Esc 應呼叫 preventDefault()');
            assert.equal(storyOverlay.getAttribute('aria-hidden'), 'true', '[情境 13b] 按一次 Esc 應關閉頂層 story-overlay');
            assert.equal(baseOverlay.getAttribute('aria-hidden'), 'false', '[情境 13b] 按一次 Esc 不得連關底層 collection-overlay');
            assert.deepEqual(switchBgmCalls, ['main'], '[情境 13b] 按 Esc 關閉 story-overlay 應切回主 BGM');

            // 情境 14：結算面板天使出局得分與終局權威勝利判定一致性回歸測試
            {
                const setNodes = {};
                const makeSetNode = (id) => {
                    const node = {
                        id,
                        innerHTML: '',
                        textContent: '',
                        style: { display: '', color: '', textShadow: '', setProperty() {} },
                        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
                        attrs: {},
                        children: [],
                        open: false,
                        parentNode: null,
                        setAttribute(k, v) { node.attrs[k] = String(v); },
                        getAttribute(k) { return node.attrs[k] || null; },
                        appendChild(ch) { ch.parentNode = node; node.children.push(ch); return ch; },
                        insertBefore(ch) { ch.parentNode = node; node.children.push(ch); return ch; },
                        querySelector: () => null,
                        querySelectorAll: () => [],
                        addEventListener() {},
                        remove() {}
                    };
                    setNodes[id] = node;
                    return node;
                };
                ['round-ready-overlay', 'round-ready-title', 'round-ready-content', 'round-ready-score-table', 'btn-start-next-round',
                    'game-over-overlay', 'winner-title', 'winner-subtitle', 'game-over-ranking-list', 'game-over-mvp-name', 'game-over-mvp-meta', 'btn-restart-game'
                ].forEach(makeSetNode);
                setNodes['winner-subtitle'].parentNode = makeSetNode('go-parent');
                setNodes['game-over-ranking-list'].parentNode = makeSetNode('go-list-parent');

                const origGetId14 = uiDoc.getElementById;
                const origCreate14 = uiDoc.createElement;
                uiDoc.getElementById = (id) => setNodes[id] || null;
                uiDoc.createElement = (tag) => makeSetNode(`dyn_${tag}_${Math.random()}`);
                try {
                    const angelEjectedState = {
                        gameMode: '5P_ANGEL',
                        gameRound: 2,
                        players: [
                            { id: 'ANGEL', name: '天使', type: '天使', roleCard: '天使', isEjected: true, gearCards: 0, deductedGearCount: 5, score: 5 },
                            { id: 'SM_1', name: '時魔1', type: '時魔', roleCard: '時針', isEjected: false, gearCards: 3, score: 3 }
                        ],
                        lastRoundSummary: [
                            { id: 'ANGEL', name: '天使', roleCard: '天使', type: '天使', wasEjected: true, roundScore: 5, totalScore: 5 },
                            { id: 'SM_1', name: '時魔1', roleCard: '時魔', type: '時魔', wasEjected: false, roundScore: 3, totalScore: 3 }
                        ]
                    };
                    uiWin.showRoundReadyModal('第 2 局結算', '準備進入第 3 局', null, angelEjectedState);
                    assert(setNodes['round-ready-score-table'].innerHTML.includes('+5'), '[情境 14] 天使被吞噬時局末得分欄應顯示 +5 而非 +0');

                    // 3P 全員被吞噬：必須顯示積分結算，不得顯示時之惡陣營勝
                    uiWin.renderGameOverPanel({
                        gameMode: '3P',
                        victoryType: 'score',
                        winReason: 'all_time_demons_ejected',
                        winners: ['SM_1'],
                        isScoreTie: false,
                        clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
                        players: [
                            { id: 'SM_1', name: '時針', type: '時魔', roleCard: '時針', isEjected: true, score: 10, hourCards: [] },
                            { id: 'SM_2', name: '分針', type: '時魔', roleCard: '分針', isEjected: true, score: 6, hourCards: [] },
                            { id: 'SM_3', name: '秒針', type: '時魔', roleCard: '秒針', isEjected: true, score: 4, hourCards: [] }
                        ]
                    });
                    assert(!setNodes['winner-title'].textContent.includes('時之惡'), '[情境 14] 3P 全滅不得誤顯時之惡陣營勝');

                    // 雙方同時歸零：不得誤顯時魔陣營勝
                    uiWin.renderGameOverPanel({
                        gameMode: '5P',
                        victoryType: 'score',
                        winReason: 'simultaneous_elimination',
                        winners: ['SCZ'],
                        isScoreTie: false,
                        clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
                        players: [
                            { id: 'SM_1', name: 'SM1', type: '時魔', roleCard: '時針', isEjected: true, score: 5, hourCards: [] },
                            { id: 'sin', name: 'SIN', type: '時之惡', roleCard: '時之惡', isEjected: true, score: 4, hourCards: [] },
                            { id: 'SCZ', name: 'SCZ', type: '受詛者', roleCard: '受詛者', isEjected: false, score: 11, hourCards: [] }
                        ]
                    });
                    assert(!setNodes['winner-title'].textContent.includes('時魔陣營'), '[情境 14] 同時歸零不得誤顯時魔陣營勝');

                    // 受詛者鎖滿 12 張但採一般積分結算：不得覆蓋成「受詛者 記憶解放！」
                    const fullLockedClock = Array.from({ length: 12 }, (_, i) => ({
                        position: i + 1,
                        cards: [{ number: i + 1, isPrecious: true, isLocked: true }]
                    }));
                    uiWin.renderGameOverPanel({
                        gameMode: '5P',
                        victoryType: 'score',
                        winReason: 'final_score',
                        winners: ['SM_1'],
                        isScoreTie: false,
                        clockFace: fullLockedClock,
                        players: [
                            { id: 'SM_1', name: 'SM1', type: '時魔', roleCard: '時針', isEjected: false, score: 20, hourCards: [] },
                            { id: 'sin', name: 'SIN', type: '時之惡', roleCard: '時之惡', isEjected: false, score: 10, hourCards: [] },
                            { id: 'SCZ', name: 'SCZ', type: '受詛者', roleCard: '受詛者', isEjected: false, score: 15, hourCards: [] }
                        ]
                    });
                    assert(!setNodes['winner-title'].textContent.includes('記憶解放'), '[情境 14] 一般積分結算不得誤顯受詛者記憶解放');
                } finally {
                    uiDoc.getElementById = origGetId14;
                    uiDoc.createElement = origCreate14;
                }
            }

            // 3) 實測 Reduced Motion：預設尊重 prefers-reduced-motion: reduce，且手動關閉後寫入 localStorage 並套用 override class
            const rmListeners = {};
            const rmToggle = { checked: false, addEventListener(ev, fn) { rmListeners[ev] = fn; } };
            const bodyClasses = new Set();
            const rmStorage = new Map();
            let mqlChangeCb = null;
            const rmCtx = {
                console, setTimeout, clearTimeout,
                document: {
                    addEventListener(ev, fn) { if (ev === 'DOMContentLoaded') this._ready = fn; },
                    getElementById: (id) => (id === 'reduced-motion-toggle' ? rmToggle : null),
                    querySelectorAll: () => [],
                    querySelector: () => null,
                    body: {
                        classList: {
                            add: c => bodyClasses.add(c),
                            remove: c => bodyClasses.delete(c),
                            toggle: (c, force) => (force ? bodyClasses.add(c) : bodyClasses.delete(c)),
                            contains: c => bodyClasses.has(c)
                        },
                        addEventListener() {}
                    }
                },
                location: { search: '' },
                localStorage: {
                    getItem: k => (rmStorage.has(k) ? rmStorage.get(k) : null),
                    setItem: (k, v) => rmStorage.set(k, String(v)),
                    removeItem: k => rmStorage.delete(k)
                },
                matchMedia: (q) => ({
                    matches: q === '(prefers-reduced-motion: reduce)',
                    addEventListener(ev, fn) { if (ev === 'change') mqlChangeCb = fn; }
                }),
                appLogger: { log() {}, warn() {}, error() {} },
                uiState: {},
                GAME_CONFIG: { gameMode: '5P', enableAbilities: true },
                UI_CONFIG: {},
                setupTabNavigation() {},
                bindSelectionButtons() {},
                bindModalControls() {},
                openModal() {},
                closeModal() {}
            };
            rmCtx.window = rmCtx;
            vm.createContext(rmCtx);
            vm.runInContext(readProjectFile('js/ui/ui_settings.js'), rmCtx);
            vm.runInContext(readProjectFile('js/ui/ui.js'), rmCtx);
            try { rmCtx.document._ready(); } catch (_) {}
            assert.equal(rmCtx.UI_CONFIG.REDUCED_MOTION, true, '[情境 13] 未存偏好時應尊重系統 prefers-reduced-motion: reduce');
            assert.equal(bodyClasses.has('reduced-motion'), true, '[情境 13] 應自動加上 body.reduced-motion');
            assert.equal(rmToggle.checked, true, '[情境 13] 設定開關應同步勾選');
            assert.equal(typeof mqlChangeCb, 'function', '[情境 13] 應監聽系統 prefers-reduced-motion 即時變更');
            // 手動關閉開關
            rmToggle.checked = false;
            rmListeners.change({ target: rmToggle });
            assert.equal(rmCtx.UI_CONFIG.REDUCED_MOTION, false, '[情境 13] 手動關閉後 REDUCED_MOTION 應為 false');
            assert.equal(rmStorage.get('eaten_reduced_motion'), 'false', '[情境 13] 手動切換應持久化至 localStorage');
            assert.equal(bodyClasses.has('reduced-motion-disabled'), true, '[情境 13] 明確關閉時應加上 body.reduced-motion-disabled 覆寫系統預設');
        }

        // 情境 15：i18n 天使映射、幼體戰術配方對齊、天使機制文案與 4P 開局棄牌逾時代打回歸測試
        {
            // 1) i18n 天使角色名稱英文翻譯
            windowMock.i18n.setLanguage('en-US');
            assert.equal(windowMock.i18n.getRoleName('天使'), 'Angel', '[情境 15] 英文語系 getRoleName("天使") 應回傳 Angel');
            windowMock.i18n.setLanguage('zh-TW');

            // 2) assessHourCardTactics 幼體配方預警與現行 4 大進化規則對齊
            const youngDemon = {
                id: 'SM_1',
                type: '時魔',
                roleCard: '時魔幼體 1',
                hourCards: [{ number: 3, ageGroup: '少年', isPrecious: false }]
            };
            const tacticBaseGs = { gameMode: '5P', sinTargetingMode: 'default', players: [youngDemon] };
            const dupNonPrecious = ctx.assessHourCardTactics(tacticBaseGs, { number: 3, ageGroup: '少年', isPrecious: false }, youngDemon);
            assert.equal(dupNonPrecious.isRecipe, false, '[情境 15] 同時代同數字非珍貴卡不應誤標為契合配方');
            const newChildAge = ctx.assessHourCardTactics(tacticBaseGs, { number: 2, ageGroup: '幼年', isPrecious: false }, youngDemon);
            assert.equal(newChildAge.isRecipe, true, '[情境 15] 新增幼年時代或新數字應標記契合配方');

            windowMock.checkEvolutionCondition = (p) => ({
                met: (p.hourCards || []).filter(c => c && c.isPrecious).length >= 3
            });
            const evolvedReadyDemon = {
                id: 'SM_1',
                type: '時魔',
                roleCard: '時魔幼體 1',
                hourCards: [
                    { number: 1, ageGroup: '幼年', isPrecious: true },
                    { number: 2, ageGroup: '幼年', isPrecious: true },
                    { number: 6, ageGroup: '少年', isPrecious: true }
                ]
            };
            const afterReady = ctx.assessHourCardTactics({ gameMode: '5P', sinTargetingMode: 'default', players: [evolvedReadyDemon] }, { number: 8, ageGroup: '青年', isPrecious: false }, evolvedReadyDemon);
            assert.equal(afterReady.isRecipe, false, '[情境 15] 已達進化條件後不應再標記契合配方');
            delete windowMock.checkEvolutionCondition;

            // 3) getFivePRoleMechanicsHtml('ANGEL') 必須反映現行天使機制
            const angelDoc = {
                addEventListener(ev, fn) { if (ev === 'DOMContentLoaded') this._ready = fn; },
                getElementById: () => null,
                querySelector: () => null,
                querySelectorAll: () => [],
                body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {} }
            };
            const angelWin = {
                document: angelDoc,
                GAME_CONFIG: { gameMode: '5P', enableAbilities: true },
                UI_CONFIG: {},
                appLogger: { log() {}, warn() {}, error() {}, setUiSink() {}, logToConsole() {} },
                setupTabNavigation() {},
                bindNextStepButton() {},
                bindSelectionButtons() {}
            };
            angelWin.window = angelWin;
            const angelCtx = {
                console, setTimeout, clearTimeout, setInterval, clearInterval,
                document: angelDoc,
                window: angelWin,
                localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
                appLogger: angelWin.appLogger,
                uiState: {},
                GAME_CONFIG: angelWin.GAME_CONFIG,
                UI_CONFIG: angelWin.UI_CONFIG,
                setupTabNavigation() {},
                bindNextStepButton() {},
                bindSelectionButtons() {}
            };
            vm.createContext(angelCtx);
            vm.runInContext(readProjectFile('js/ui/ui.js'), angelCtx);
            try { angelDoc._ready(); } catch (_) {}
            assert.equal(typeof angelWin.getFivePRoleMechanicsHtml, 'function', '[情境 15] 應存在 getFivePRoleMechanicsHtml');
            const angelCopy = angelWin.getFivePRoleMechanicsHtml('ANGEL');
            assert(!angelCopy.includes('基礎骨架') && !angelCopy.includes('暫無專屬主動異能'), '[情境 15] 天使角色說明不得殘留過期佔位文案');
            assert(angelCopy.includes('1:1') && angelCopy.includes('守護'), '[情境 15] 天使角色說明應包含反轉計分與守護機制');

            // 4) HumanTurnTimeoutGuard 支援 4P 時之惡開局棄牌逾時代打
            let discardCalledWith = null;
            const guardWin = {
                UI_CONFIG: { AUTO_PLAY_TIMEOUT: true },
                GAME_CONFIG: { tutorialMode: false },
                getEffectiveHumanPlayerId: () => 'sin',
                isPlayerAwayFromGame: () => false
            };
            guardWin.window = guardWin;
            const guardCtx = {
                window: guardWin,
                document: { addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
                setTimeout: (fn) => { fn(); return 1; },
                clearTimeout() {},
                appLogger: { log() {}, warn() {}, error() {} },
                handleHumanSinPreRoundDiscard: (gs, choice) => { discardCalledWith = choice; }
            };
            vm.createContext(guardCtx);
            vm.runInContext(readProjectFile('js/ui/ui_settlement.js'), guardCtx);
            guardWin.HumanTurnTimeoutGuard.sync({
                gameEnded: false,
                gameRound: 1,
                roundMarker: 1,
                waitingSinPreRoundDiscard: true,
                waitingSinPreRoundDiscardPlayerId: 'sin',
                players: [{ id: 'sin', type: '時之惡', isEjected: false }]
            });
            assert.equal(discardCalledWith, 'max', '[情境 15] 逾時代打應自動執行 4P 時之惡開局棄牌');

            // 5) renderEvolutionPanel 聚焦 #target-role-select 且狀態未變時不清空重建 DOM
            const selectListeners = {};
            const selectMock = { id: 'target-role-select', value: '時針', addEventListener(type, fn) { selectListeners[type] = fn; } };
            const descriptionMock = { innerHTML: '' };
            const evoFocusArea = {
                dataset: {},
                _html: '',
                clearCount: 0,
                children: [],
                set innerHTML(val) {
                    this._html = val;
                    if (val === '') {
                        this.clearCount++;
                        this.children = [];
                    }
                },
                get innerHTML() { return this._html; },
                appendChild(ch) { this.children.push(ch); return ch; },
                contains(el) { return el === selectMock; }
            };
            const origGetId15 = uiDoc.getElementById;
            const origCreate15 = uiDoc.createElement;
            const origActive15 = uiDoc.activeElement;
            const origCheckEvo15 = uiWin.checkEvolutionCondition;
            const origUpdateUI15 = uiCtx.updateUI;
            const origGlobalGameState15 = uiCtx.globalGameState;
            uiWin.checkEvolutionCondition = () => ({ met: false, type: null });
            uiDoc.getElementById = (id) => (id === 'evolution-progress-area' ? evoFocusArea : (id === 'target-role-select' ? selectMock : (id === 'target-role-description' ? descriptionMock : null)));
            uiDoc.createElement = () => ({ className: '', style: {}, innerHTML: '', textContent: '', children: [], appendChild() {} });
            try {
                const focusPlayer = {
                    id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', targetRoleName: '時針', isEjected: false,
                    hourCards: [{ number: 3, ageGroup: '少年', isPrecious: false }]
                };
                const focusGs = { gameMode: '5P', players: [focusPlayer] };
                uiCtx.globalGameState = focusGs;
                uiCtx.updateUI = () => uiCtx.renderEvolutionPanel(focusGs, focusPlayer);
                uiCtx.renderEvolutionPanel(focusGs, focusPlayer);
                assert.equal(evoFocusArea.clearCount, 1, '[情境 15] 初次渲染應清空並繪製一次');
                uiDoc.activeElement = selectMock;
                uiCtx.renderEvolutionPanel(focusGs, focusPlayer);
                assert.equal(evoFocusArea.clearCount, 1, '[情境 15] 聚焦 target-role-select 且狀態未變時不應清空重繪');
                assert(evoFocusArea._html.includes('target-role-select'), '[情境 15] 未重繪時應保留原本下拉選單 DOM');
                const initialDescription = descriptionMock.innerHTML;
                selectMock.value = '分針';
                assert.equal(typeof selectListeners.change, 'function', '[情境 15] 目標選單應綁定 change 事件');
                selectListeners.change({ target: selectMock });
                assert.equal(focusPlayer.targetRoleName, '分針', '[情境 15] 更改選項後應更新玩家目標身份');
                assert.equal(evoFocusArea.clearCount, 1, '[情境 15] 更改選項後不得清空並重建選單');
                assert.notEqual(descriptionMock.innerHTML, initialDescription, '[情境 15] 更改選項後應即時更新身份說明');
                assert.equal(uiDoc.getElementById('target-role-select'), selectMock, '[情境 15] 更改選項後應保留原 select 節點');

                focusPlayer.hourCards.push({ number: 5, ageGroup: '幼年', isPrecious: true });
                uiCtx.renderEvolutionPanel(focusGs, focusPlayer);
                assert.equal(evoFocusArea.clearCount, 2, '[情境 15] 持卡變更時應重新繪製進度面板');
                assert.equal(evoFocusArea._html.includes('2/4') || evoFocusArea._html.includes('1/3'), true, '[情境 15] 持卡變更時應正常更新進度面板');
            } finally {
                uiDoc.getElementById = origGetId15;
                uiDoc.createElement = origCreate15;
                uiDoc.activeElement = origActive15;
                uiCtx.updateUI = origUpdateUI15;
                if (origGlobalGameState15 === undefined) delete uiCtx.globalGameState;
                else uiCtx.globalGameState = origGlobalGameState15;
                if (origCheckEvo15 === undefined) delete uiWin.checkEvolutionCondition;
                else uiWin.checkEvolutionCondition = origCheckEvo15;
            }

            // 6) audio.js 靜音或音量 0 時應直接短路，不呼叫 Audio.play()
            let audioPlayCount = 0;
            class MockAudio {
                constructor() {
                    this.paused = true;
                    this.currentTime = 0;
                    this.volume = 1;
                    this.loop = false;
                }
                play() {
                    audioPlayCount++;
                    return Promise.resolve();
                }
                pause() {}
            }
            const audioWin = { Audio: MockAudio };
            audioWin.window = audioWin;
            const audioCtx = { window: audioWin, Audio: MockAudio, console, setTimeout, clearTimeout, setInterval, clearInterval };
            vm.createContext(audioCtx);
            vm.runInContext(readProjectFile('js/core/audio.js'), audioCtx);
            audioWin.gameAudio.setSFXMuted(true);
            audioWin.gameAudio.playClick();
            audioWin.gameAudio.playConfirm();
            audioWin.gameAudio.playAbility();
            assert.equal(audioPlayCount, 0, '[情境 15] 靜音時不應呼叫 Audio.play()');
            audioWin.gameAudio.setSFXMuted(false);
            audioWin.gameAudio.setSFXVolume(0);
            audioWin.gameAudio.playClick();
            assert.equal(audioPlayCount, 0, '[情境 15] 音量為 0 時不應呼叫 Audio.play()');
            audioWin.gameAudio.setSFXVolume(0.5);
            audioWin.gameAudio.playClick();
            assert.equal(audioPlayCount, 1, '[情境 15] 解除靜音且音量 > 0 時應正常播放音效');
        }
    }

    return `${loadOrder.length} 個 UI 依賴腳本載入 0 例外，${expectedFunctions.length} 個核心函式、${expectedWindowExports.length} 個 window 導出、扇形手牌、${nextBtnCases.length} 種按鈕狀態、換局震動防護、XSS 轉義與無障礙回歸測試全數通過`;
}

