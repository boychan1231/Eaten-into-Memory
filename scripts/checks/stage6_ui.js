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
        'js/ui/ui_stage.js',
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
        'deriveUiStage',
        'syncUiStageAttributes',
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
        'renderAngelOpenBidUI',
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

    // 4) 缺少現代版 DOM 標識時不應套用扇形（防禦性守衛）
    hasModernOverlay = false;
    windowMock.innerWidth = 1280;
    assert.equal(windowMock.applyHandFanLayout(hand12), false, '缺少現代版 DOM 標識時不應套用扇形');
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
        ['分針能力等待中', { currentDrawnHourCards: null, hourPickOrder: null, waitingMinuteHandChoice: true }, true, '請決定是否發動分針移動...'],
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
            // 1) 靜態檢核單一正式入口 (index.html) 所有 .modal-overlay 均具 role="dialog"、aria-modal="true" 及 aria-labelledby/aria-label
            for (const htmlFile of ['index.html']) {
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

            // 4) renderEvolutionPanel 聚焦 #target-role-select 且狀態未變時不清空重建 DOM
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

            // 6) audio.js 靜音或音量 0 時應直接短路，不呼叫 Audio.play()，且不得殘留 BGM_story.mp3
            const audioSource = readProjectFile('js/core/audio.js');
            assert(!audioSource.includes('BGM_story.mp3'), '[情境 15] audio.js 不應再引用已移除的 BGM_story.mp3');
            let audioPlayCount = 0;
            class MockAudio {
                constructor(src = '') {
                    this.src = src || '';
                    this.loadCount = 0;
                    this.paused = true;
                    this.currentTime = 0;
                    this.volume = 1;
                    this.loop = false;
                }
                load() {
                    this.loadCount++;
                }
                play() {
                    audioPlayCount++;
                    return Promise.resolve();
                }
                pause() {
                    this.paused = true;
                }
            }
            const audioWin = { Audio: MockAudio };
            audioWin.window = audioWin;
            const audioCtx = { window: audioWin, Audio: MockAudio, console, setTimeout, clearTimeout, setInterval, clearInterval };
            vm.createContext(audioCtx);
            vm.runInContext(audioSource, audioCtx);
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

            audioWin.gameAudio.switchBGM('story', { ageGroup: '幼年', number: 1, isPrecious: false }, 0, 0);
            assert.equal(audioWin.gameAudio.bgm.src, 'SFX/BGM.mp3', '[情境 15] 一般故事應沿用主 BGM 而不切換至 BGM_story.mp3');
            assert.equal(audioWin.gameAudio.bgm.loadCount, 0, '[情境 15] 同為 BGM.mp3 時不應重載音軌');
            assert.equal(audioWin.gameAudio.currentBgmType, 'story', '[情境 15] 進入一般故事時應更新 currentBgmType');

            audioWin.gameAudio.switchBGM('story', { ageGroup: '幼年', number: 1, isPrecious: true }, 0, 0);
            assert.equal(audioWin.gameAudio.bgm.src, 'SFX/BGM_emotional.mp3', '[情境 15] 珍貴卡故事應切換至 BGM_emotional.mp3');
            assert.equal(audioWin.gameAudio.bgm.loadCount, 1, '[情境 15] 切換至珍貴卡專屬 BGM 應重載音軌');

            audioWin.gameAudio.switchBGM('main', null, 0, 0);
            assert.equal(audioWin.gameAudio.bgm.src, 'SFX/BGM.mp3', '[情境 15] 關閉故事應切回主 BGM');
            assert.equal(audioWin.gameAudio.bgm.loadCount, 2, '[情境 15] 從專屬 BGM 切回主 BGM 應重載音軌');

            audioWin.gameAudio.switchBGM('story', { ageGroup: '幼年', number: 4, isPrecious: false }, 0, 0);
            assert.equal(audioWin.gameAudio.bgm.src, 'SFX/BGM_emotional.mp3', '[情境 15] 幼年 4 號故事應切換至 BGM_emotional.mp3');

            audioWin.gameAudio.switchBGM('main', null, 0, 0);
            assert.equal(audioWin.gameAudio.bgm.src, 'SFX/BGM.mp3', '[情境 15] 切換回主 BGM');
            audioWin.gameAudio.switchBGM('story', { ageGroup: '幼年', number: 5, isPrecious: false }, 0, 0);
            assert.equal(audioWin.gameAudio.bgm.src, 'SFX/BGM_emotional.mp3', '[情境 15] 幼年 5 號故事應切換至 BGM_emotional.mp3');

            const storyWin = {};
            const storyCtx = vm.createContext({ window: storyWin });
            vm.runInContext(readProjectFile('locales/stories_data.js'), storyCtx);
            const zhChild = storyWin.HOUR_STORIES_DATA['zh-TW']['幼年'];
            const enChild = storyWin.HOUR_STORIES_DATA['en-US']['child'];
            for (let n = 1; n <= 6; n++) {
                assert.equal(typeof zhChild[n], 'string', `[情境 15] 繁中幼年 #${n} 應為字串`);
                assert(zhChild[n].length > 200, `[情境 15] 繁中幼年 #${n} 內容過短`);
                assert.equal(typeof enChild[n], 'string', `[情境 15] 英文 child #${n} 應為字串`);
                assert(enChild[n].length > 200, `[情境 15] 英文 child #${n} 內容過短`);
            }
            assert(/linen/i.test(enChild[4]) && /sponge cake/i.test(enChild[4]), '[情境 15] 英文 child #4 應對應亞麻布／海綿蛋糕篇');
            assert(/scone/i.test(enChild[5]) && /train/i.test(enChild[5]), '[情境 15] 英文 child #5 應對應司康／車站回憶篇');
            assert(/baby was born/i.test(enChild[6]), '[情境 15] 英文 child #6 應對應嬰孩出生篇');
        }

        // 情境 16：第四、五批改良回歸驗證（modern_board、ui_settings、ui_panel_score、天使文案、EffectQueue、戰報、棄牌 XSS 與 index.html 必要元件）
        {
            // 1) modern_board.js：3P 受罰標示、記憶晶石／計數器非 NaN、外框調色盤、小時卡單擊防連發、預設尺寸夾限
            let hourPickCallCount = 0;
            const makeMockGfx = () => {
                const calls = [];
                const g = {
                    calls,
                    lineStyleArgs: [],
                    position: { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } },
                    scale: { x: 1, y: 1, set(v) { this.x = v; this.y = v; } },
                    alpha: 1,
                    lineStyle(w, col, a) { this.lineStyleArgs.push({ w, col, a }); return this; },
                    beginFill() { return this; },
                    endFill() { return this; },
                    drawCircle(x, y, r) { calls.push(['drawCircle', x, y, r]); return this; },
                    drawRoundedRect(x, y, w, h, r) { calls.push(['drawRoundedRect', x, y, w, h, r]); return this; },
                    drawPolygon(pts) { calls.push(['drawPolygon', pts]); return this; },
                    moveTo(x, y) { calls.push(['moveTo', x, y]); return this; },
                    lineTo(x, y) { calls.push(['lineTo', x, y]); return this; },
                    closePath() { return this; },
                    clear() { return this; },
                    destroy() {}
                };
                return g;
            };
            class MockPixiContainer {
                constructor() {
                    this.children = [];
                    this.position = { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } };
                    this.scale = { x: 1, y: 1, set(v) { this.x = v; this.y = v; } };
                    this.alpha = 1;
                    this.worldTransform = { apply: (pt) => pt };
                    this.destroyed = false;
                    this.transform = {};
                    this._listeners = {};
                }
                addChild(...items) { this.children.push(...items); }
                on(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); }
                emit(ev, payload) { (this._listeners[ev] || []).forEach(fn => fn(payload)); }
                removeAllListeners() { this._listeners = {}; }
                toGlobal(pt) { return { x: pt.x, y: pt.y }; }
                destroy() {
                    this.destroyed = true;
                    this.transform = null;
                    this.children = [];
                }
            }
            class MockPixiText extends MockPixiContainer {
                constructor(str, style) {
                    super();
                    this.text = str;
                    this.style = style;
                    this.anchor = { set() {} };
                }
            }
            const penaltyBadgeMock = {
                dataset: {},
                innerHTML: '',
                classList: { remove() {}, add() {}, toggle() {} }
            };
            const presetBtnMock = {
                dataset: { size: 'lg' },
                _listeners: {},
                addEventListener(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); }
            };
            const presetDrawerClasses = new Set();
            const presetDrawerStyles = new Map();
            const presetDrawerMock = {
                id: 'evo-panel-details',
                tagName: 'DETAILS',
                open: true,
                style: {
                    setProperty: (k, v) => presetDrawerStyles.set(k, v),
                    removeProperty: (k) => presetDrawerStyles.delete(k)
                },
                classList: {
                    add: c => presetDrawerClasses.add(c),
                    remove: c => presetDrawerClasses.delete(c),
                    toggle: (c, f) => (f ? presetDrawerClasses.add(c) : presetDrawerClasses.delete(c)),
                    contains: c => presetDrawerClasses.has(c)
                },
                children: [],
                querySelector: () => null,
                querySelectorAll: (sel) => (sel === '.btn-size-preset' ? [presetBtnMock] : []),
                addEventListener() {},
                appendChild() {},
                getBoundingClientRect: () => ({ width: 220, height: 220 })
            };
            presetBtnMock.closest = () => presetDrawerMock;
            const leftStackMock = {
                children: [presetDrawerMock],
                getBoundingClientRect: () => ({ width: 240, height: 390 }),
                querySelectorAll: (sel) => (sel === ':scope > details.hud-drawer' ? [presetDrawerMock] : [])
            };
            const mbStorage = new Map();
            const mbDoc = {
                documentElement: { dataset: {} },
                body: { dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
                addEventListener(ev, fn) { if (ev === 'DOMContentLoaded') this._ready = fn; },
                getElementById: (id) => (id === 'round-penalty-display' ? penaltyBadgeMock : null),
                querySelector: (sel) => (sel === '.hud-drawer-left' ? leftStackMock : null),
                querySelectorAll: (sel) => (sel === '.drawer-size-btn-group' ? [{ querySelectorAll: () => [presetBtnMock], closest: () => presetDrawerMock }] : []),
                createElement: () => ({ className: '', title: '', innerHTML: '', style: {}, addEventListener() {}, appendChild() {} })
            };
            const mbWin = {
                innerWidth: 1280,
                innerHeight: 600,
                document: mbDoc,
                localStorage: {
                    getItem: k => (mbStorage.has(k) ? mbStorage.get(k) : null),
                    setItem: (k, v) => mbStorage.set(k, String(v)),
                    removeItem: k => mbStorage.delete(k)
                },
                PIXI: {
                    Container: MockPixiContainer,
                    Graphics: function () { return makeMockGfx(); },
                    Text: MockPixiText,
                    Point: function (x, y) { this.x = x; this.y = y; },
                    BaseTexture: { from: () => ({ valid: false, once() {} }) },
                    Texture: function () {},
                    Rectangle: function () {},
                    Application: function () {
                        return {
                            view: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) },
                            renderer: { resize() {}, screen: { width: 800, height: 600 } },
                            screen: { width: 800, height: 600 },
                            stage: new MockPixiContainer(),
                            ticker: { add() {} }
                        };
                    }
                },
                UI_CONFIG: { ROLE_COLORS: { '時魔': '#ff6b6b', '受詛者': '#54a0ff' } },
                addEventListener() {},
                removeEventListener() {},
                getEffectiveHumanPlayerId: () => 'SM_1',
                handleHumanHourCardChoice: () => { hourPickCallCount++; }
            };
            mbWin.window = mbWin;
            const mbTimers = [];
            let mbTimerSeq = 1;
            const mockSetTimeout = (fn) => {
                const id = mbTimerSeq++;
                mbTimers.push({ id, fn });
                return id;
            };
            const mockClearTimeout = (id) => {
                const idx = mbTimers.findIndex(t => t.id === id);
                if (idx >= 0) mbTimers.splice(idx, 1);
            };
            const flushMbTimers = () => {
                while (mbTimers.length > 0) {
                    const timer = mbTimers.shift();
                    timer.fn();
                }
            };
            const mbCtx = {
                window: mbWin,
                document: mbDoc,
                PIXI: mbWin.PIXI,
                localStorage: mbWin.localStorage,
                navigator: { maxTouchPoints: 0 },
                console, setTimeout: mockSetTimeout, clearTimeout: mockClearTimeout,
                getEffectiveHumanPlayerId: mbWin.getEffectiveHumanPlayerId,
                handleHumanHourCardChoice: mbWin.handleHumanHourCardChoice
            };
            vm.createContext(mbCtx);
            vm.runInContext(readProjectFile('js/core/config.js'), mbCtx);
            vm.runInContext(readProjectFile('js/modern/modern_board.js'), mbCtx);
            assert(Boolean(mbWin.HIT_SPARK_BASE64), '[情境 16] config.js 應集中提供 HIT_SPARK_BASE64');

            mbWin.Board.updatePenaltyBadge({ gameMode: '3P', sinTargetingMode: 'default' });
            assert.equal(penaltyBadgeMock.dataset.penaltyMode, 'time', '[情境 16] 3P 模式受罰膠囊應維持最高小時值判定');
            assert(!penaltyBadgeMock.innerHTML.includes('無受罰'), '[情境 16] 3P 模式不得誤顯示「無受罰」');

            mbWin.Board.app = {
                view: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 800 }) },
                renderer: { screen: { width: 800, height: 800 } },
                screen: { width: 800, height: 800 }
            };
            mbWin.Board.stage = { scale: { x: 1.5 }, position: { set() {} } };
            mbWin.Board.L = {
                spots: new MockPixiContainer(),
                center: new MockPixiContainer()
            };
            const boardGs = {
                gameMode: '5P',
                waitingHourChoice: true,
                waitingHourChoicePlayerId: 'SM_1',
                players: [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1' }],
                currentDrawnHourCards: [{ number: 3, ageGroup: '幼年', isPrecious: true }],
                clockFace: Array.from({ length: 12 }, (_, idx) => ({
                    position: idx + 1,
                    cards: idx + 1 === 3 ? [{ number: 3, isPrecious: true, isLocked: true }] : []
                }))
            };
            mbWin.Board.gs = boardGs;
            mbWin.Board.drawSpots(boardGs, boardGs.currentDrawnHourCards);
            const spot3Node = mbWin.Board.L.spots.children[2];
            const gemChild = spot3Node.children.find(ch => Array.isArray(ch.calls) && ch.calls.some(c => c[0] === 'drawPolygon'));
            assert(gemChild, '[情境 16] 鎖定珍貴卡所在格位應繪製記憶晶石多邊形');
            const polyPts = gemChild.calls.find(c => c[0] === 'drawPolygon')[1];
            assert(polyPts.every(n => Number.isFinite(n)), '[情境 16] 記憶晶石頂點座標不得出現 NaN');
            const lockMeter = mbWin.Board.L.spots.children.find(ch => typeof ch.text === 'string' && ch.text.includes('記憶鎖定'));
            assert(lockMeter && Number.isFinite(lockMeter.position.x) && Number.isFinite(lockMeter.position.y), '[情境 16] 記憶鎖定計數器座標必須為有限數值');

            assert.equal(typeof spot3Node._listeners.click, 'undefined', '[情境 16] 小時格不應重複綁定 click 造成三連發');
            assert.equal(typeof spot3Node._listeners.pointertap, 'undefined', '[情境 16] 小時格不應重複綁定 pointertap 造成三連發');
            spot3Node.emit('pointerdown', { global: { x: 20, y: 20 }, pointerId: 1 });
            spot3Node.emit('pointerup', { global: { x: 20, y: 20 }, pointerId: 1 });
            spot3Node.emit('pointertap', {});
            spot3Node.emit('click', {});
            assert.equal(hourPickCallCount, 0, '[情境 16] 小時格選卡應推遲出 PixiJS pointerup 事件棧後執行');
            flushMbTimers();
            assert.equal(hourPickCallCount, 1, '[情境 16] 單擊鐘面小時格應僅觸發一次選卡');

            mbWin.Board._lastHourPickTs = 0;
            mbWin.Board.drawCenter(boardGs, boardGs.currentDrawnHourCards, true);
            const centerCard = mbWin.Board.L.center.children[1];
            const centerCardBorder = centerCard.children[0].lineStyleArgs.find(arg => arg.w >= 1.5)?.col;
            assert.equal(typeof centerCardBorder, 'number', '[情境 16] 中央小時卡外框應有定義 PAL 色彩數值而非 undefined');
            centerCard.emit('pointerdown', { global: { x: 30, y: 30 }, pointerId: 2 });
            centerCard.emit('pointerup', { global: { x: 30, y: 30 }, pointerId: 2 });
            assert.equal(hourPickCallCount, 1, '[情境 16] 中央小時卡選卡應推遲出 PixiJS pointerup 事件棧後執行');
            flushMbTimers();
            assert.equal(hourPickCallCount, 2, '[情境 16] 單擊中央小時卡應僅觸發一次選卡');

            const spotRect = mbWin.Board.getSpotScreenRect(3);
            assert(spotRect && spotRect.width > 72, '[情境 16] getSpotScreenRect 應依 stage.scale.x 正確縮放');

            // 驗證 4cfb33b PixiJS 銷毀節點安全防護（safeDestroyNode、onTick 清理、shakeToken 守衛）
            mbWin.Board.safeDestroyNode(spot3Node);
            assert.equal(spot3Node.destroyed, true, '[情境 16] safeDestroyNode 應將節點標記為 destroyed');
            assert.equal(spot3Node.transform, null, '[情境 16] safeDestroyNode 銷毀後應將 transform 設為 null');

            const deadContainer = new MockPixiContainer();
            deadContainer.destroy();
            mbWin.Board.gears = [];
            mbWin.Board.dusts = [];
            mbWin.Board.pulses = [];
            mbWin.Board.sinPairs = [];
            mbWin.Board.lineG = null;
            mbWin.Board.tokens = new Map([['DEAD_T', { c: deadContainer }]]);
            mbWin.Board.onTick(1);
            assert.equal(mbWin.Board.tokens.has('DEAD_T'), false, '[情境 16] onTick 應安全略過並清理已銷毀棋子節點');
            mbWin.Board.shakeToken('DEAD_T');
            mbWin.Board.tokens.set('DEAD_T2', { c: deadContainer });
            mbWin.Board.shakeToken('DEAD_T2');
            mbWin.Board.tokens.delete('DEAD_T2');

            // 測試抽屜預設尺寸 L 按鈕在 600px 矮視窗會進行夾限並加上 has-custom-size
            mbWin.document.addEventListener = () => {};
            const origMbGetById = mbDoc.getElementById;
            mbDoc.getElementById = (id) => {
                if (id === 'modern-board') {
                    return {
                        clientWidth: 800,
                        clientHeight: 600,
                        appendChild() {},
                        addEventListener() {},
                        classList: { add() {}, remove() {}, toggle() {} }
                    };
                }
                return origMbGetById(id);
            };
            mbDoc.querySelector = (sel) => (sel === '.hud-drawer-left' ? leftStackMock : null);
            mbDoc.querySelectorAll = (sel) => {
                if (sel === '.drawer-size-btn-group') return [{ querySelectorAll: () => [presetBtnMock], closest: () => presetDrawerMock }];
                return [];
            };
            mbWin.Board.app = null;
            mbDoc._ready();
            presetBtnMock._listeners.click[0]({ preventDefault() {}, stopPropagation() {} });
            const savedDrawerSize = JSON.parse(mbStorage.get('eaten_hud_drawer_size_evo-panel-details'));
            assert(savedDrawerSize.height <= 390, '[情境 16] 點擊預設大尺寸時應夾限於左側欄可用高度');
            assert.equal(presetDrawerClasses.has('has-custom-size'), true, '[情境 16] 套用預設尺寸後應標記 has-custom-size');

            // 2) ui_settings.js：無 #log-speed-slider 時手牌排序／音量初始化／存檔碼仍應正常綁定
            const setStorage = new Map();
            const sortListeners = {};
            const sortAsc = { value: 'asc', checked: false, addEventListener(ev, fn) { if (ev === 'change') sortListeners.asc = fn; } };
            const sortDesc = { value: 'desc', checked: false, addEventListener(ev, fn) { if (ev === 'change') sortListeners.desc = fn; } };
            const bgmSlider = { value: '', addEventListener() {} };
            const bgmDisp = { textContent: '' };
            const sfxSlider = { value: '', addEventListener() {} };
            const sfxDisp = { textContent: '' };
            let exportBound = false;
            const exportBtn = { addEventListener() { exportBound = true; } };
            const sDoc = {
                addEventListener() {},
                getElementById(id) {
                    if (id === 'bgm-volume-slider') return bgmSlider;
                    if (id === 'bgm-volume-value') return bgmDisp;
                    if (id === 'sfx-volume-slider') return sfxSlider;
                    if (id === 'sfx-volume-value') return sfxDisp;
                    if (id === 'export-save-code-btn') return exportBtn;
                    return null;
                },
                querySelector: () => null,
                querySelectorAll: (sel) => (sel === 'input[name="hand-sort"]' ? [sortAsc, sortDesc] : []),
                body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }
            };
            const sWin = {
                document: sDoc,
                localStorage: {
                    getItem: k => (setStorage.has(k) ? setStorage.get(k) : null),
                    setItem: (k, v) => setStorage.set(k, String(v)),
                    removeItem: k => setStorage.delete(k)
                },
                UI_CONFIG: { HAND_SORT_ORDER: 'asc' },
                GAME_CONFIG: { tutorialMode: true },
                gameAudio: { bgmVolume: 0.35, sfxVolume: 0.8, isBGMMuted: false, isSFXMuted: false, setBGMVolume() {}, setSFXVolume() {} }
            };
            sWin.window = sWin;
            const sCtx = {
                window: sWin,
                document: sDoc,
                localStorage: sWin.localStorage,
                console, setTimeout, clearTimeout,
                appLogger: { log() {}, warn() {}, error() {} },
                globalGameState: null,
                updateUI() {}
            };
            vm.createContext(sCtx);
            vm.runInContext(readProjectFile('js/ui/ui_settings.js'), sCtx);
            sCtx.initSettingsPanel();
            assert.equal(exportBound, true, '[情境 16] 缺少 log-speed-slider 時匯出存檔碼按鈕仍須正常綁定');
            assert.equal(bgmSlider.value, '35', '[情境 16] BGM 音量滑桿應依 gameAudio.bgmVolume 初始化為 35');
            assert.equal(bgmDisp.textContent, '35%', '[情境 16] BGM 音量顯示應初始化為 35%');
            assert.equal(sfxSlider.value, '80', '[情境 16] SFX 音量滑桿應依 gameAudio.sfxVolume 初始化為 80');
            sortDesc.checked = true;
            sortListeners.desc({ target: sortDesc });
            assert.equal(sWin.UI_CONFIG.HAND_SORT_ORDER, 'desc', '[情境 16] 缺少 log-speed-slider 時手牌排序切換仍須生效');
            assert.equal(setStorage.get('eaten_hand_sort_order'), 'desc', '[情境 16] 手牌排序偏好應持久化至 localStorage');

            // 3) ui_panel_score.js：天使被吞噬得分顯示與 4P 隱藏記憶鎖定進度
            const scoreHistEl = { innerHTML: '', children: [], appendChild(ch) { this.children.push(ch); } };
            const miniBarEl = {
                innerHTML: '',
                _bound: false,
                addEventListener() {},
                closest: () => null
            };
            const origQsa16 = documentMock.querySelectorAll;
            const origCe16 = documentMock.createElement;
            documentMock.querySelectorAll = (sel) => {
                if (sel === '#score-history-list') return [scoreHistEl];
                if (sel === '#score-special-victory-mini') return [miniBarEl];
                return [];
            };
            documentMock.createElement = () => {
                const el = { className: '', innerHTML: '', textContent: '', style: {}, children: [], setAttribute() {} };
                el.appendChild = (ch) => { el.children.push(ch); el.innerHTML += ch.innerHTML || ''; };
                return el;
            };
            try {
                ctx.renderScorePanel({
                    gameMode: '4P',
                    gameRound: 2,
                    players: [
                        { id: 'ANGEL', name: '天使', type: '天使', roleCard: '天使', isEjected: true, score: 5, gearCards: 0 },
                        { id: 'SM_1', name: 'SM1', type: '時魔', roleCard: '時針', isEjected: false, score: 4, gearCards: 4 },
                        { id: 'sin', name: 'SIN', type: '時之惡', roleCard: '時之惡', isEjected: false, score: 3, gearCards: 3 }
                    ],
                    clockFace: Array.from({ length: 12 }, (_, idx) => ({ position: idx + 1, cards: [] })),
                    scoreHistory: [{
                        round: 1,
                        players: [
                            { id: 'ANGEL', name: '天使', roleCard: '天使', wasEjected: true, roundScore: 5, totalScore: 5 },
                            { id: 'SM_1', name: 'SM1', roleCard: '時針', wasEjected: false, roundScore: 4, totalScore: 4 }
                        ]
                    }]
                });
                const combinedHist = scoreHistEl.children.map(c => c.innerHTML).join('');
                assert(combinedHist.includes('+5 GP'), '[情境 16] 積分面板應顯示被吞噬天使的實際 +5 GP 得分');
                assert(!combinedHist.includes('0齒'), '[情境 16] 積分面板不應使用舊單位「0齒」或誤顯示天使 0 分');
                assert(!miniBarEl.innerHTML.includes('記憶'), '[情境 16] 4P 模式迷你狀態條不應顯示受詛者記憶鎖定進度');
            } finally {
                documentMock.querySelectorAll = origQsa16;
                documentMock.createElement = origCe16;
            }

            // 4) 天使文案同步（zh-TW / en-US / tutorial_mode.js fallback）
            const zhAngelRole = windowMock.i18n.locales['zh-TW'].tutorial.role_scoring_angel;
            const enAngelRole = windowMock.i18n.locales['en-US'].tutorial.role_scoring_angel;
            const tutSrc = readProjectFile('js/ui/tutorial_mode.js');
            assert(!zhAngelRole.includes('基礎骨架') && !zhAngelRole.includes('後續版本') && zhAngelRole.includes('守護'), '[情境 16] zh-TW 天使指南應更新為現行機制');
            assert(!enAngelRole.includes('skeleton') && !enAngelRole.includes('coming soon') && enAngelRole.includes('Guardian'), '[情境 16] en-US 天使指南應更新為 English 現行機制');
            assert(!tutSrc.includes('基礎骨架') && !tutSrc.includes('暫無專屬主動異能'), '[情境 16] tutorial_mode.js 天使後備文案應移除過期骨架文字');

            // 5) ui_animations.js：EffectQueue 執行完畢清理 pendingTimers，並跟隨 AnimationController 暫停／恢復
            const fakeQueueTimers = new Map();
            let fakeSeqId = 1;
            const animWin = {};
            animWin.window = animWin;
            const animCtx = {
                window: animWin,
                document: { addEventListener() {}, getElementById: () => null },
                console,
                UI_CONFIG: { SEQUENTIAL_EFFECTS: true, EFFECT_INTERVAL_MS: 50 },
                setTimeout(fn) { const id = fakeSeqId++; fakeQueueTimers.set(id, fn); return id; },
                clearTimeout(id) { fakeQueueTimers.delete(id); }
            };
            animWin.UI_CONFIG = animCtx.UI_CONFIG;
            vm.createContext(animCtx);
            vm.runInContext(readProjectFile('js/ui/ui_animations.js'), animCtx);
            let eqCount = 0;
            animWin.EffectQueue.enqueue(() => { eqCount++; }, { delayAfter: 50 });
            animWin.EffectQueue.enqueue(() => { eqCount++; }, { delayAfter: 50 });
            assert.equal(eqCount, 1, '[情境 16] 第一項特效應立即執行');
            assert.equal(animWin.AnimationController.pendingTimers.size, 1, '[情境 16] 第一項排程計時器應註冊於 pendingTimers');
            animWin.AnimationController.pauseAll();
            assert.equal(animWin.AnimationController.pendingTimers.size, 0, '[情境 16] pauseAll 應同步暫停 EffectQueue 並移除待執行 timerId');
            animWin.AnimationController.resumeAll();
            assert.equal(eqCount, 2, '[情境 16] resumeAll 應繼續執行 EffectQueue 剩餘項目');
            const remainingTimers = Array.from(fakeQueueTimers.values());
            remainingTimers.forEach(fn => fn());
            assert.equal(animWin.AnimationController.pendingTimers.size, 0, '[情境 16] EffectQueue 結束後應徹底清空 pendingTimers');

            // 6) ui_hud_fx.js：MajorEventBanner 收錄天使事件
            assert.equal(windowMock.MajorEventBanner.classifyLogMessage('⛨【天使守護】天使代替時魔承受處決！')?.tag, '天使守護', '[情境 16] MajorEventBanner 應收錄天使守護戰報');
            assert.equal(windowMock.MajorEventBanner.classifyLogMessage('✦【天使覺醒】天使覺醒成為秒針能力！')?.tag, '天使覺醒', '[情境 16] MajorEventBanner 應收錄天使覺醒戰報');
            assert.equal(windowMock.MajorEventBanner.classifyLogMessage('✦【天使飛翔】天使移動至安全格！')?.tag, '天使飛翔', '[情境 16] MajorEventBanner 應收錄天使飛翔戰報');

            // 7) ui_panel_discard.js：矩陣 subTag 防 XSS 轉義
            const matrixGridMock = { innerHTML: '', appendChild(ch) { this.innerHTML += ch.innerHTML || ''; } };
            const origGetId16 = documentMock.getElementById;
            const origCe16b = documentMock.createElement;
            documentMock.getElementById = (id) => (id === 'discard-pile-overlay' ? {} : (id === 'discard-matrix-grid' ? matrixGridMock : null));
            documentMock.createElement = () => ({ className: '', title: '', innerHTML: '', textContent: '', style: {} });
            try {
                ctx.renderDiscardPileModal({
                    gameMode: '5P',
                    gameRound: 1,
                    roundMarker: 1,
                    players: [{ id: 'P2', name: '<img src=x onerror=1>', roleCard: '時魔', type: '時魔' }],
                    minuteDiscard: [{ playerId: 'P2', playerName: '<img src=x onerror=1>', roleType: '時魔', card: { value: 15, gear: 0.5 }, roundMarker: 1 }],
                    currentMinuteChoices: []
                });
                assert(!matrixGridMock.innerHTML.includes('<img'), '[情境 16] 棄牌矩陣 subTag 不得注入未轉義 HTML');
                assert(matrixGridMock.innerHTML.includes('&lt;'), '[情境 16] 棄牌矩陣 subTag 應正確轉義特殊字元');
            } finally {
                documentMock.getElementById = origGetId16;
                documentMock.createElement = origCe16b;
            }

            // 8) index.html 單一入口必要元件補齊檢查
            const indexHtml16 = readProjectFile('index.html');
            ['sin-discard-overlay', 'one-sixty-status-pill', 'second-hand-swap-inline-btn', 'export-save-code-btn', 'import-save-code-btn'].forEach(reqId => {
                assert(indexHtml16.includes(`id="${reqId}"`), `[情境 16] index.html 應包含 #${reqId}`);
            });
        }

        // 情境 17：#deck-info 小時牌庫公開統計彈窗與雙入口綁定回歸測試
        {
            const hdOverlay = { classList: { contains: () => true, add() {}, remove() {} }, addEventListener() {} };
            const hdRemBadge = { textContent: '' };
            const hdLockBadge = { textContent: '', style: { display: '' } };
            const hdEraSummary = { innerHTML: '' };
            const hdGrid = { innerHTML: '' };
            const origGetId17 = documentMock.getElementById;
            documentMock.getElementById = (id) => {
                if (id === 'hour-deck-overlay') return hdOverlay;
                if (id === 'hour-deck-remaining-badge') return hdRemBadge;
                if (id === 'hour-deck-locked-badge') return hdLockBadge;
                if (id === 'hour-deck-era-summary') return hdEraSummary;
                if (id === 'hour-deck-spot-grid') return hdGrid;
                return origGetId17(id);
            };
            try {
                // 1) 本機 5P：僅顯示公開剩餘與鐘面鎖定狀態，嚴格不得洩漏牌庫內未翻出珍貴卡的 ★
                const clockFace5P = Array.from({ length: 12 }, (_, idx) => ({
                    position: idx + 1,
                    cards: idx + 1 === 3 ? [{ number: 3, ageGroup: '少年', isPrecious: true, isLocked: true }] : []
                }));
                ctx.renderHourDeckModal({
                    gameMode: '5P',
                    isOnlineMatch: false,
                    clockFace: clockFace5P,
                    hourDeck: [{ number: 5, ageGroup: '幼年', isPrecious: true }]
                });
                assert(hdRemBadge.textContent.includes('1 / 36'), '[情境 17] 5P 模式應顯示 1 / 36 張');
                assert(hdLockBadge.textContent.includes('1 / 12'), '[情境 17] 5P 模式應顯示 1 / 12 已鎖定珍貴卡');
                assert(hdEraSummary.innerHTML.includes('幼年: 1') || hdEraSummary.innerHTML.includes('Youth'), '[情境 17] 時代摘要應正確計數剩餘幼年卡');
                const spot5CardHtml = hdGrid.innerHTML.split('hour-deck-spot-card').find(seg => seg.includes('>5<')) || '';
                assert(!spot5CardHtml.includes('★'), '[情境 17] 不得洩漏牌庫內未翻出珍貴卡（刻度 5 不得出現 ★）');

                // 2) 線上模式使用 hourDeckRemainingAges
                ctx.renderHourDeckModal({
                    gameMode: '5P_ANGEL',
                    isOnlineMatch: true,
                    clockFace: clockFace5P,
                    hourDeck: [{}, {}],
                    hourDeckRemainingAges: { 1: ['幼年'], 12: ['死亡'] }
                });
                assert(hdRemBadge.textContent.includes('2 / 36'), '[情境 17] 線上 5P_ANGEL 模式應依 hourDeckCount 顯示 2 / 36');
                assert(hdEraSummary.innerHTML.includes('死亡: 1'), '[情境 17] 線上模式應依 hourDeckRemainingAges 計數死亡卡');

                // 3) 3P 24 張模式：隱藏珍貴鎖定徽章且顯示各刻度剩餘張數
                ctx.renderHourDeckModal({
                    gameMode: '3P',
                    isOnlineMatch: false,
                    clockFace: Array.from({ length: 12 }, (_, idx) => ({ position: idx + 1, cards: [] })),
                    hourDeck: [{ number: 2 }, { number: 2 }]
                });
                assert.equal(hdLockBadge.style.display, 'none', '[情境 17] 3P 模式應隱藏珍貴鎖定進度徽章');
                assert(hdGrid.innerHTML.includes('2 / 2'), '[情境 17] 3P 本機模式應顯示各刻度餘 2 / 2 張');
            } finally {
                documentMock.getElementById = origGetId17;
            }

            // 4) ui.js 點擊 #deck-info 開啟 #hour-deck-overlay 與關閉鈕測試
            const deckListeners = {};
            const closeListeners = {};
            const deckElMock = { addEventListener(ev, fn) { deckListeners[ev] = fn; } };
            const closeElMock = { addEventListener(ev, fn) { closeListeners[ev] = fn; } };
            const modalOverlayMock = { addEventListener() {} };
            let openedModal = null;
            let closedModal = null;
            let renderedModalCount = 0;
            const dDoc = {
                addEventListener(ev, fn) { if (ev === 'DOMContentLoaded') this._ready = fn; },
                getElementById(id) {
                    if (id === 'deck-info') return deckElMock;
                    if (id === 'hour-deck-overlay') return modalOverlayMock;
                    if (id === 'hour-deck-close-btn') return closeElMock;
                    return null;
                },
                querySelector: () => null,
                querySelectorAll: () => [],
                body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {} }
            };
            const dWin = {
                document: dDoc,
                GAME_CONFIG: { gameMode: '5P', enableAbilities: true },
                UI_CONFIG: {},
                globalGameState: { gameMode: '5P', clockFace: [], hourDeck: [] },
                appLogger: { log() {}, warn() {}, error() {}, setUiSink() {}, logToConsole() {} },
                openModal(ov) { openedModal = ov; },
                closeModal(ov) { closedModal = ov; },
                renderHourDeckModal() { renderedModalCount++; },
                setupTabNavigation() {},
                bindNextStepButton() {},
                bindSelectionButtons() {}
            };
            dWin.window = dWin;
            const dCtx = {
                window: dWin,
                document: dDoc,
                console, setTimeout, clearTimeout, setInterval, clearInterval,
                localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
                appLogger: dWin.appLogger,
                uiState: {},
                GAME_CONFIG: dWin.GAME_CONFIG,
                UI_CONFIG: dWin.UI_CONFIG,
                globalGameState: dWin.globalGameState,
                openModal: dWin.openModal,
                closeModal: dWin.closeModal,
                renderHourDeckModal: dWin.renderHourDeckModal,
                setupTabNavigation() {},
                bindNextStepButton() {},
                bindSelectionButtons() {}
            };
            vm.createContext(dCtx);
            vm.runInContext(readProjectFile('js/ui/ui.js'), dCtx);
            try { dDoc._ready(); } catch (_) {}
            assert.equal(typeof deckListeners.click, 'function', '[情境 17] ui.js 應為 #deck-info 綁定 click 事件');
            deckListeners.click();
            assert.equal(renderedModalCount, 1, '[情境 17] 點擊 #deck-info 應渲染小時牌庫公開統計');
            assert.equal(openedModal, modalOverlayMock, '[情境 17] 點擊 #deck-info 應開啟 #hour-deck-overlay');
            closeListeners.click();
            assert.equal(closedModal, modalOverlayMock, '[情境 17] 點擊關閉鈕應關閉 #hour-deck-overlay');

            // 5) 單一入口 (index.html) 結構一致性檢查
            for (const htmlFile of ['index.html']) {
                const html = readProjectFile(htmlFile);
                assert(html.includes('id="hour-deck-overlay"'), `[情境 17] ${htmlFile} 應包含 #hour-deck-overlay`);
                assert(html.includes('id="hour-deck-close-btn"'), `[情境 17] ${htmlFile} 應包含 #hour-deck-close-btn`);
                const deckMatch = html.match(/<div\s+id="deck-info"[^>]*>/);
                assert(deckMatch && !deckMatch[0].includes('no-click') && deckMatch[0].includes('is-clickable'), `[情境 17] ${htmlFile} 的 #deck-info 應移除 no-click 並標記 is-clickable`);
            }
        }

        // 情境 18：拖放「放開出牌」與鐘面點擊出牌守衛回歸測試（不可被 minute_bid / angel_bid_first 自我誤擋）
        {
            const winListeners = new Map();
            const docListeners = new Map();
            let playedCalls = [];
            let haloEl = null;

            const makeClassList = () => {
                const set = new Set();
                return {
                    add: (...cls) => cls.forEach(c => set.add(c)),
                    remove: (...cls) => cls.forEach(c => set.delete(c)),
                    toggle: (c, force) => {
                        if (force === undefined) {
                            if (set.has(c)) { set.delete(c); return false; }
                            set.add(c); return true;
                        }
                        if (force) set.add(c); else set.delete(c);
                        return Boolean(force);
                    },
                    contains: (c) => set.has(c)
                };
            };

            const makeEl = (id = '') => ({
                id,
                className: '',
                innerHTML: '',
                textContent: '',
                dataset: {},
                classList: makeClassList(),
                style: { setProperty() {}, removeProperty() {} },
                children: [],
                _listeners: {},
                addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); },
                removeEventListener(type, fn) {
                    if (this._listeners[type]) this._listeners[type] = this._listeners[type].filter(f => f !== fn);
                },
                querySelector() { return null; },
                querySelectorAll() { return []; },
                appendChild(child) { this.children.push(child); return child; },
                setPointerCapture() {},
                closest(sel) {
                    if (sel === '#clock-face' && this.id === 'clock-face') return this;
                    return null;
                }
            });

            const handElMock = makeEl('human-hand');
            handElMock.getBoundingClientRect = () => ({ left: 100, right: 600, top: 560, bottom: 720 });
            const clockElMock = makeEl('clock-face');
            clockElMock.getBoundingClientRect = () => ({ left: 150, right: 450, top: 80, bottom: 380 });

            const d18Doc = {
                body: {
                    classList: makeClassList(),
                    appendChild(el) { if (el && el.id === 'drop-play-halo') haloEl = el; return el; },
                    addEventListener() {}
                },
                getElementById(id) {
                    if (id === 'human-hand') return handElMock;
                    if (id === 'clock-face') return clockElMock;
                    if (id === 'drop-play-halo') return haloEl;
                    return null;
                },
                createElement: () => makeEl(),
                querySelector: () => null,
                querySelectorAll: () => [],
                addEventListener(type, fn) {
                    if (!docListeners.has(type)) docListeners.set(type, new Set());
                    docListeners.get(type).add(fn);
                },
                removeEventListener(type, fn) {
                    docListeners.get(type)?.delete(fn);
                }
            };

            const d18Win = {
                document: d18Doc,
                innerWidth: 1280,
                innerHeight: 800,
                isDraggingCard: false,
                UI_CONFIG: { FAN_HAND_LAYOUT: false },
                GAME_CONFIG: { gameMode: '5P_ANGEL', enableAbilities: true },
                ModernBoard: {
                    isInsideClock: (x, y) => Math.hypot(x - 300, y - 230) <= 180,
                    getClockCenter: () => ({ x: 300, y: 230, radius: 180 }),
                    setDropHighlight() {},
                    isPanActive: () => false
                },
                addEventListener(type, fn) {
                    if (!winListeners.has(type)) winListeners.set(type, new Set());
                    winListeners.get(type).add(fn);
                },
                removeEventListener(type, fn) {
                    winListeners.get(type)?.delete(fn);
                },
                handleHumanChoice(gs, val) {
                    playedCalls.push({ gs, val });
                    gs.currentRoundAIChoices = null;
                    return true;
                },
                updateUI() {}
            };
            d18Win.window = d18Win;

            const d18Ctx = {
                window: d18Win,
                document: d18Doc,
                console, setTimeout, clearTimeout,
                HUMAN_PLAYER_ID: 'HUMAN',
                uiState: { selectedCardValue: null, selectedCardValues: [], isSecondHandSelectingTwo: false },
                getEffectiveHumanPlayerId: () => 'HUMAN',
                handleHumanChoice: d18Win.handleHumanChoice,
                updateUI: d18Win.updateUI,
                syncOneSixtyStatusAndSwapBtn() {},
                GAME_CONFIG: d18Win.GAME_CONFIG,
                UI_CONFIG: d18Win.UI_CONFIG
            };
            vm.createContext(d18Ctx);
            vm.runInContext(readProjectFile('js/core/config.js'), d18Ctx);
            vm.runInContext(readProjectFile('js/ui/ui_hand_drag.js'), d18Ctx);

            const simulateDragRelease = (gs, cardVal) => {
                d18Win.globalGameState = gs;
                const cardEl = makeEl();
                cardEl.parentElement = handElMock;
                d18Ctx.bindMinuteCardDragToPlay(cardEl, cardVal, gs);
                const downFns = cardEl._listeners.pointerdown || [];
                assert(downFns.length > 0, '[情境 18] bindMinuteCardDragToPlay 應綁定 pointerdown');
                downFns.forEach(fn => fn({ button: 0, pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 620 }));
                Array.from(winListeners.get('pointermove') || []).forEach(fn => fn({ pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 260 }));
                Array.from(winListeners.get('pointerup') || []).forEach(fn => fn({ pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 260 }));
                return cardEl;
            };

            // 1) 一般出牌（minute_bid）：hasActivePendingPrompt 為 true，但放開出牌必須成功打出
            playedCalls = [];
            const bidGs = { gameMode: '5P', currentRoundAIChoices: [], currentDrawnHourCards: [{ number: 5 }] };
            assert.equal(d18Win.hasActivePendingPrompt(bidGs, 'HUMAN'), true);
            simulateDragRelease(bidGs, 28);
            assert.equal(playedCalls.length, 1, '[情境 18] 一般出牌階段拖曳至鐘面放開必須觸發 handleHumanChoice');
            assert.equal(playedCalls[0].val, 28);

            // 2) 5P_ANGEL 天使先出牌（angel_bid_first）：放開出牌必須成功打出
            playedCalls = [];
            const angelFirstGs = { gameMode: '5P_ANGEL', waitingAngelHumanBidFirst: true, currentRoundAIChoices: [] };
            assert.equal(d18Win.hasActivePendingPrompt(angelFirstGs, 'HUMAN'), true);
            simulateDragRelease(angelFirstGs, 35);
            assert.equal(playedCalls.length, 1, '[情境 18] 天使先出牌階段拖曳至鐘面放開必須觸發 handleHumanChoice');
            assert.equal(playedCalls[0].val, 35);

            // 3) 4P 開局棄牌中：放開出牌必須被攔截並彈回手牌
            playedCalls = [];
            const sinDiscardGs = { gameMode: '4P', waitingSinPreRoundDiscard: true, currentRoundAIChoices: [] };
            const sinCardEl = simulateDragRelease(sinDiscardGs, 14);
            assert.equal(playedCalls.length, 0, '[情境 18] waitingSinPreRoundDiscard=true 時不得放開出牌');
            assert.equal(sinCardEl.classList.contains('is-returning'), true, '[情境 18] 被攔截的卡牌應執行彈回手牌動畫');

            // 4) 比牌中：放開出牌必須被攔截
            playedCalls = [];
            const clashGs = { gameMode: '5P', isPlayingMinuteClash: true, currentRoundAIChoices: [] };
            simulateDragRelease(clashGs, 19);
            assert.equal(playedCalls.length, 0, '[情境 18] isPlayingMinuteClash=true 時不得放開出牌');

            // 5) 選小時卡中：放開出牌必須被攔截
            playedCalls = [];
            const hourGs = { gameMode: '5P', waitingHourChoice: true, currentRoundAIChoices: [] };
            simulateDragRelease(hourGs, 42);
            assert.equal(playedCalls.length, 0, '[情境 18] waitingHourChoice=true 時不得放開出牌');

            // 6) 雙擊卡牌後備途徑於一般出牌階段亦應可出牌
            playedCalls = [];
            const dblGs = { gameMode: '5P', currentRoundAIChoices: [] };
            d18Win.globalGameState = dblGs;
            const dblCardEl = makeEl();
            d18Ctx.bindMinuteCardDragToPlay(dblCardEl, 47, dblGs);
            (dblCardEl._listeners.dblclick || []).forEach(fn => fn());
            assert.equal(playedCalls.length, 1, '[情境 18] 一般出牌階段雙擊卡牌必須可觸發 handleHumanChoice');
            assert.equal(playedCalls[0].val, 47);

            // 7) 點擊鐘面確認出牌途徑（ensureClockTapConfirmListener）於一般出牌階段亦應生效
            playedCalls = [];
            const tapGs = { gameMode: '5P', currentRoundAIChoices: [] };
            d18Win.globalGameState = tapGs;
            d18Ctx.uiState.selectedCardValue = 51;
            Array.from(docListeners.get('pointerdown') || []).forEach(fn => fn({ target: clockElMock, pointerId: 2, clientX: 300, clientY: 230 }));
            Array.from(docListeners.get('pointerup') || []).forEach(fn => fn({ target: clockElMock, pointerId: 2, clientX: 300, clientY: 230 }));
            assert.equal(playedCalls.length, 1, '[情境 18] 選牌後點擊鐘面確認出牌必須可觸發 handleHumanChoice');
            assert.equal(playedCalls[0].val, 51);
        }

        // 19) 天使明牌展示視窗、常駐標示、零洩漏、線上排程與雙入口回歸測試
        {
            const makeDomNode = (id = '', initialHidden = false) => {
                const attrs = {};
                const cls = new Set(initialHidden ? ['hidden'] : []);
                let _innerHTML = '';
                const node = {
                    id,
                    nodeType: 1,
                    disabled: false,
                    textContent: '',
                    get innerHTML() { return _innerHTML; },
                    set innerHTML(v) {
                        _innerHTML = String(v ?? '');
                        if (_innerHTML === '') node.children = [];
                    },
                    children: [],
                    style: makeStyleBox(),
                    dataset: {},
                    focusCount: 0,
                    blurCount: 0,
                    _listeners: {},
                    classList: {
                        add: (...names) => names.forEach(n => cls.add(n)),
                        remove: (...names) => names.forEach(n => cls.delete(n)),
                        toggle: (n, force) => {
                            if (force === undefined) {
                                if (cls.has(n)) { cls.delete(n); return false; }
                                cls.add(n); return true;
                            }
                            if (force) cls.add(n); else cls.delete(n);
                            return Boolean(force);
                        },
                        contains: (n) => cls.has(n)
                    },
                    setAttribute: (k, v) => { attrs[k] = String(v); },
                    getAttribute: (k) => (k in attrs ? attrs[k] : null),
                    appendChild: (child) => {
                        node.children.push(child);
                        child.parentNode = node;
                        return child;
                    },
                    removeChild: (child) => {
                        node.children = node.children.filter(c => c !== child);
                        return child;
                    },
                    contains: (target) => target === node || node.children.some(c => c === target),
                    focus: () => { node.focusCount++; aDoc.activeElement = node; },
                    blur: () => { node.blurCount++; if (aDoc.activeElement === node) aDoc.activeElement = null; },
                    addEventListener: (t, fn) => {
                        if (!node._listeners[t]) node._listeners[t] = [];
                        node._listeners[t].push(fn);
                    },
                    closest: () => null,
                    getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 })
                };
                return node;
            };

            const aNodes = {
                'angel-open-bid-panel': makeDomNode('angel-open-bid-panel', true),
                'angel-open-bid-title': makeDomNode('angel-open-bid-title', false),
                'angel-open-bid-compact-val': makeDomNode('angel-open-bid-compact-val', false),
                'angel-open-bid-seat': makeDomNode('angel-open-bid-seat', false),
                'angel-open-bid-card-val': makeDomNode('angel-open-bid-card-val', false),
                'angel-open-bid-desc': makeDomNode('angel-open-bid-desc', false),
                'angel-open-bid-toggle-btn': makeDomNode('angel-open-bid-toggle-btn', false),
                'angel-open-bid-badge': makeDomNode('angel-open-bid-badge', true),
                'angel-open-bid-hand-badge': makeDomNode('angel-open-bid-hand-badge', true),
                'human-hand': makeDomNode('human-hand', false),
                'confirm-move-btn': makeDomNode('confirm-move-btn', false),
                'next-step-btn': makeDomNode('next-step-btn', false),
                'players-section': makeDomNode('players-section', false),
                'minute-clash-overlay': makeDomNode('minute-clash-overlay', true),
                'online-match-log': makeDomNode('online-match-log', false)
            };
            aNodes['angel-open-bid-panel'].appendChild(aNodes['angel-open-bid-toggle-btn']);

            const aDoc = {
                readyState: 'complete',
                activeElement: null,
                body: { classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, appendChild: noop },
                getElementById: (id) => aNodes[id] || null,
                querySelector: () => null,
                querySelectorAll: () => [],
                addEventListener: noop,
                removeEventListener: noop,
                createElement: () => makeDomNode('', false)
            };

            let clashPlayedCount = 0;
            const aWin = {
                document: aDoc,
                innerWidth: 1280,
                innerHeight: 800,
                localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
                appLogger: { log: noop },
                GAME_CONFIG: { gameMode: '5P_ANGEL', enableAbilities: true, tutorialMode: false, aiDifficulty: 'normal' },
                UI_CONFIG: { FAN_HAND_LAYOUT: false, HAND_SORT_ORDER: 'asc' },
                getEffectiveHumanPlayerId: () => aWin.HUMAN_PLAYER_ID || 'ANGEL',
                setHumanPlayerId: (id) => { aWin.HUMAN_PLAYER_ID = id; },
                HUMAN_PLAYER_ID: 'ANGEL',
                addEventListener: noop,
                removeEventListener: noop,
                playMinuteClashAnimation: (gs, pre, sorted, done) => {
                    clashPlayedCount++;
                    if (typeof done === 'function') done();
                },
                renderGameOverPanel: noop
            };
            aWin.window = aWin;

            const aCtx = {
                window: aWin,
                document: aDoc,
                localStorage: aWin.localStorage,
                console: { log: noop, warn: noop, error: console.error },
                appLogger: aWin.appLogger,
                setTimeout: () => 777,
                clearTimeout: () => {},
                setInterval,
                clearInterval,
                WebSocket: { OPEN: 1 },
                HUMAN_PLAYER_ID: 'ANGEL',
                getEffectiveHumanPlayerId: () => aCtx.HUMAN_PLAYER_ID,
                setHumanPlayerId: (id) => { aCtx.HUMAN_PLAYER_ID = id; aWin.HUMAN_PLAYER_ID = id; }
            };
            vm.createContext(aCtx);
            const angelLoadFiles = [
                'locales/zh-TW.js',
                'locales/en-US.js',
                'js/core/i18n.js',
                'js/core/config.js',
                'js/core/abilities.js',
                'js/core/game_setup.js',
                'js/core/ai_engine.js',
                'js/core/penalty.js',
                'js/core/game.js',
                'js/ui/ui_components.js',
                'js/ui/ui_animations.js',
                'js/ui/ui_panels.js',
                'js/ui/ui_panel_score.js',
                'js/ui/ui_panel_discard.js',
                'js/ui/ui_panel_abilities.js',
                'js/ui/ui_hand_drag.js',
                'js/ui/ui_settlement.js',
                'js/ui/ui_online_lobby.js'
            ];
            for (const f of angelLoadFiles) {
                vm.runInContext(readProjectFile(f), aCtx);
            }
            aWin.GAME_CONFIG.tutorialMode = false;
            aWin.playMinuteClashAnimation = (gs, pre, sorted, done) => {
                clashPlayedCount++;
                if (typeof done === 'function') done();
            };

            // 1) 單機 5P_ANGEL 人類天使明牌 → 不阻塞流程，直接完成 1B 與比牌動畫
            aCtx.setHumanPlayerId('ANGEL');
            aWin.GAME_CONFIG.defaultHumanId = 'ANGEL';
            const gsHumanAngel = aCtx.initializeGame('5P_ANGEL');
            gsHumanAngel.players.forEach(p => {
                if (p.id === 'ANGEL') {
                    p.name = '天使<img src=x>';
                    p.hand = [{ value: 42, gear: 1 }, { value: 15, gear: 1 }];
                } else if (p.hand.length === 0) {
                    p.hand = [{ value: 25, gear: 1 }];
                }
            });
            gsHumanAngel.hourDeck = [
                { number: 3, ageGroup: '幼年', isPrecious: false },
                { number: 7, ageGroup: '少年', isPrecious: false },
                { number: 9, ageGroup: '青年', isPrecious: false }
            ];
            aWin.globalGameState = gsHumanAngel;
            aCtx.startRound(gsHumanAngel);
            assert.equal(gsHumanAngel.waitingAngelHumanBidFirst, true, '[情境 19] 5P_ANGEL 人類天使應先進入階段 1A');
            assert.equal(aNodes['angel-open-bid-panel'].classList.contains('hidden'), true, '[情境 19] 天使尚未出牌前不應開啟展示視窗');

            clashPlayedCount = 0;
            const playedOk = aCtx.handleHumanChoice(gsHumanAngel, 42);
            assert.equal(playedOk, true, '[情境 19] 人類天使打出明牌應成功');
            assert.equal(Boolean(gsHumanAngel.waitingAngelOpenBidAck), false, '[情境 19] 人類天使明牌後無須按確認即推進流程');
            assert.equal(clashPlayedCount, 1, '[情境 19] 人類天使明牌後應直接銜接 AI 暗拍與比牌動畫');

            // 2) 單機 AI 天使明牌 → 視窗顯示於 1B 暗拍前且手牌可正常出牌（免按確認）、可縮小為文字簡約版
            aCtx.setHumanPlayerId('SM_1');
            aWin.GAME_CONFIG.defaultHumanId = 'SM_1';
            const gsAiAngel = aCtx.initializeGame('5P_ANGEL');
            const aiAngelObj = gsAiAngel.players.find(p => p.type === '天使');
            aiAngelObj.name = '天使<img src=x>';
            aiAngelObj.hand = [{ value: 37, gear: 1 }];
            gsAiAngel.hourDeck = [
                { number: 4, ageGroup: '幼年', isPrecious: false },
                { number: 8, ageGroup: '少年', isPrecious: false }
            ];
            aWin.globalGameState = gsAiAngel;
            aCtx.startRound(gsAiAngel);
            aCtx.updateUI(gsAiAngel);
            assert.equal(gsAiAngel.angelRevealedBid.value, 37, '[情境 19] AI 天使明牌應寫入 angelRevealedBid');
            assert.equal(Boolean(gsAiAngel.waitingAngelOpenBidAck), false, '[情境 19] 不得卡在強制確認狀態');
            assert.equal(aNodes['angel-open-bid-panel'].classList.contains('hidden'), false, '[情境 19] AI 天使明牌視窗應開啟於 1B 暗拍期間');
            assert.equal(aNodes['angel-open-bid-card-val'].textContent, '37', '[情境 19] 展示視窗數值應為 37');
            assert.equal(aNodes['angel-open-bid-compact-val'].textContent, '37', '[情境 19] 簡約版數值應為 37');
            assert.equal(aNodes['angel-open-bid-seat'].textContent, '天使<img src=x>', '[情境 19] 名稱應以 textContent 安全呈現');
            assert.equal(aNodes['angel-open-bid-toggle-btn'].textContent, '縮小', '[情境 19] 展開態按鈕應顯示「縮小」');
            assert.equal(aCtx.isMinuteCardPlayBlocked(gsAiAngel, 'SM_1'), false, '[情境 19] 視窗開啟期間手牌必須可正常出牌');
            assert.equal(aNodes['human-hand'].classList.contains('is-locked-by-angel-bid'), false, '[情境 19] 手牌區不得被鎖定');
            assert.equal(aNodes['angel-open-bid-badge'].classList.contains('hidden'), false, '[情境 19] 常駐鐘面旁標示應顯示');
            assert.equal(aNodes['angel-open-bid-badge'].textContent, '明牌 37', '[情境 19] 常駐標示應顯示「明牌 37」');
            assert.equal(aNodes['angel-open-bid-hand-badge'].textContent, '明牌 37', '[情境 19] 手牌區常駐標示應顯示「明牌 37」');
            const collectHtmlTree = (node) => [
                node.innerHTML || '',
                ...(node.children || []).map(collectHtmlTree)
            ].join('\n');
            const seatCardsHtml = collectHtmlTree(aNodes['players-section']);
            assert(seatCardsHtml.includes('angel-open-bid-seat-badge') && seatCardsHtml.includes('明牌 37'), '[情境 19] 天使對手卡座位旁應顯示明牌 37 常駐標籤');

            // 縮小／展開切換與雙語切換
            aNodes['angel-open-bid-panel'].classList.add('is-compact');
            aCtx.updateUI(gsAiAngel);
            assert.equal(aNodes['angel-open-bid-toggle-btn'].textContent, '展開', '[情境 19] 簡約態按鈕應顯示「展開」');
            assert.equal(aNodes['angel-open-bid-toggle-btn'].getAttribute('aria-expanded'), 'false', '[情境 19] 簡約態 aria-expanded 應為 false');

            aWin.i18n.setLanguage('en-US');
            aCtx.updateUI(gsAiAngel);
            assert.equal(aNodes['angel-open-bid-title'].textContent, "The Angel's Open Bid", '[情境 19] 英文標題應顯示 The Angel\'s Open Bid');
            assert.equal(aNodes['angel-open-bid-badge'].textContent, 'Open bid 37', '[情境 19] 英文常駐標籤應顯示 Open bid 37');
            assert.equal(aNodes['angel-open-bid-toggle-btn'].textContent, 'Expand', '[情境 19] 英文簡約態按鈕應顯示 Expand');
            aNodes['angel-open-bid-panel'].classList.remove('is-compact');
            aCtx.updateUI(gsAiAngel);
            assert.equal(aNodes['angel-open-bid-toggle-btn'].textContent, 'Compact', '[情境 19] 英文展開態按鈕應顯示 Compact');
            aWin.i18n.setLanguage('zh-TW');

            // 進入比牌階段：視窗自動隱藏，常駐標示維持可見至比較結束
            gsAiAngel.currentRoundAIChoices = null;
            gsAiAngel.isPlayingMinuteClash = true;
            aCtx.updateUI(gsAiAngel);
            assert.equal(aNodes['angel-open-bid-panel'].classList.contains('hidden'), true, '[情境 19] 比牌動畫期間視窗應隱藏');
            assert.equal(aNodes['angel-open-bid-badge'].classList.contains('hidden'), false, '[情境 19] 比牌期間常駐標示仍維持可見');

            // 4) 比較結束進入挑小時卡與回合推進清除
            gsAiAngel.isPlayingMinuteClash = false;
            gsAiAngel.waitingHourChoice = true;
            aCtx.updateUI(gsAiAngel);
            assert.equal(aNodes['angel-open-bid-badge'].classList.contains('hidden'), true, '[情境 19] 比較結束進挑小時卡後常駐標示應立即隱藏');
            assert.equal(aNodes['angel-open-bid-badge'].textContent, '', '[情境 19] 比較結束後常駐標示應清空文字');
            assert.equal(aNodes['angel-open-bid-hand-badge'].classList.contains('hidden'), true, '[情境 19] 比較結束後手牌列標示應隱藏');
            aCtx.moveRoundMarker(gsAiAngel);
            assert.equal(gsAiAngel.angelRevealedBid, null, '[情境 19] moveRoundMarker 後 angelRevealedBid 應重置為 null');
            assert.equal(gsAiAngel.waitingAngelOpenBidAck, false, '[情境 19] moveRoundMarker 後 waitingAngelOpenBidAck 應重置為 false');

            // 3) 秒針覺醒天使暗標（零洩漏）
            aCtx.setHumanPlayerId('SM_1');
            const gsSecret = aCtx.initializeGame('5P_ANGEL');
            const secAngel = gsSecret.players.find(p => p.type === '天使');
            secAngel.angelAwakening = '秒針';
            secAngel.mana = 4;
            gsSecret.angelSecretBidThisTurn = true;
            gsSecret.angelRevealedBid = null;
            gsSecret.currentRoundAIChoices = [{ playerId: secAngel.id, card: { value: 55 } }];
            gsSecret.waitingAngelOpenBidAck = false;
            aCtx.updateUI(gsSecret);
            assert.equal(aNodes['angel-open-bid-panel'].classList.contains('hidden'), true, '[情境 19] 暗標時展示視窗必須保持隱藏');
            assert.equal(aNodes['angel-open-bid-card-val'].textContent, '', '[情境 19] 暗標時視窗不得殘留數值');
            assert.equal(aNodes['angel-open-bid-compact-val'].textContent, '', '[情境 19] 暗標時簡約數值不得殘留');
            assert.equal(aNodes['angel-open-bid-badge'].classList.contains('hidden'), true, '[情境 19] 暗標時常駐標示必須隱藏');
            assert.equal(aNodes['angel-open-bid-badge'].textContent, '', '[情境 19] 暗標時常駐標示不得含任何文字');
            assert.equal(aNodes['angel-open-bid-hand-badge'].textContent, '', '[情境 19] 暗標時手牌區不得含任何數值');
            assert.equal(collectHtmlTree(aNodes['players-section']).includes('angel-open-bid-seat-badge'), false, '[情境 19] 暗標時對手卡不得顯示明牌標籤');

            // 5) 單一入口 (index.html) HTML 與樣式防踩雷靜態檢核
            for (const htmlFile of ['index.html']) {
                const html = readProjectFile(htmlFile);
                for (const reqId of ['angel-open-bid-panel', 'angel-open-bid-toggle-btn', 'angel-open-bid-compact-val', 'angel-open-bid-badge', 'angel-open-bid-hand-badge']) {
                    assert(html.includes(`id="${reqId}"`), `[情境 19] ${htmlFile} 應包含 #${reqId}`);
                }
                assert(!html.includes('id="angel-open-bid-confirm-btn"'), `[情境 19] ${htmlFile} 不應再包含確認按鈕`);
            }
            const extrasCss = readProjectFile('styles/style_extras.css');
            const panelCssMatch = extrasCss.match(/\.angel-open-bid-panel\s*\{[\s\S]*?\}/);
            assert(panelCssMatch && panelCssMatch[0].includes('#0e1426'), '[情境 19] .angel-open-bid-panel 必須使用實色 #0e1426');
            assert(panelCssMatch && panelCssMatch[0].includes('margin-inline: auto'), '[情境 19] .angel-open-bid-panel 必須置中定位');
            assert(!panelCssMatch[0].includes('backdrop-filter'), '[情境 19] .angel-open-bid-panel 不可使用 backdrop-filter');
            assert(extrasCss.includes('.angel-open-bid-panel.is-compact'), '[情境 19] 應包含文字簡約版樣式 .is-compact');
            assert(extrasCss.includes('@media (max-width: 768px) and (min-height: 521px)') && extrasCss.includes('.angel-open-bid-panel'), '[情境 19] 應包含手機直屏斷點排版');
            assert(extrasCss.includes('@media (max-height: 520px)') && extrasCss.includes('.angel-open-bid-panel'), '[情境 19] 應包含極矮橫屏斷點排版');

            // 6) 線上客戶端（ANGEL_OPEN_BID 直接顯示不阻塞、同幀 REVEAL_BIDS 正常播放、暗標、RESUMED 重連恢復）
            aCtx.setHumanPlayerId('SM_1');
            const onlineBaseState = {
                roomId: 'TESTRM',
                mySeatId: 'SM_1',
                gameMode: '5P_ANGEL',
                enableAbilities: true,
                gameRound: 1,
                roundMarker: 1,
                phase: 'minute',
                pendingAction: { type: 'PLAY_MINUTE_CARD', waitingSeatIds: ['SM_1'] },
                angelRevealedBid: { playerId: 'ANGEL', playerName: '天使玩家', value: 44 },
                waitingAngelHumanBidFirst: false,
                players: [
                    { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時魔幼體 1', hand: [{ value: 12, gear: 1 }], gearCards: 3, mana: 3, hourCards: [], score: 0 },
                    { id: 'ANGEL', name: '天使玩家', type: '天使', roleCard: '天使', hand: [], gearCards: 3, mana: 6, hourCards: [], score: 0 }
                ],
                clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
                hourDeck: [{ number: 5, ageGroup: '幼年', isPrecious: false }, { number: 9, ageGroup: '少年', isPrecious: false }]
            };
            clashPlayedCount = 0;
            aWin.OnlineLobbyClient.handleServerMessage({
                type: 'GAME_STATE',
                state: onlineBaseState,
                events: [
                    { type: 'ANGEL_OPEN_BID', seatId: 'ANGEL', name: '天使玩家', value: 44 },
                    { type: 'REVEAL_BIDS', gameRound: 1, roundMarker: 1, bids: [{ seatId: 'ANGEL', name: '天使玩家', value: 44, gear: 1 }, { seatId: 'SM_1', name: '時魔 1', value: 12, gear: 1 }] }
                ]
            });
            assert.equal(Boolean(aWin.globalGameState.waitingAngelOpenBidAck), false, '[情境 19] 連線收到 ANGEL_OPEN_BID 不應鎖定確認');
            assert.equal(clashPlayedCount, 1, '[情境 19] 連線收到 REVEAL_BIDS 應正常播放比牌動畫不延遲');

            // 暗標連線狀態
            aWin.OnlineLobbyClient.handleServerMessage({
                type: 'GAME_STATE',
                state: { ...onlineBaseState, roundMarker: 2, angelRevealedBid: null },
                events: []
            });
            assert.equal(aNodes['angel-open-bid-badge'].classList.contains('hidden'), true, '[情境 19] 連線暗標不應顯示常駐標籤');

            // RESUMED 重連進 1B：恢復視窗（非阻塞）與常駐標籤
            aWin.OnlineLobbyClient.handleServerMessage({ type: 'RESUMED', roomId: 'TESTRM', playerId: 'SM_1', resumeToken: 'tok-2' });
            aWin.OnlineLobbyClient.handleServerMessage({
                type: 'GAME_STATE',
                state: { ...onlineBaseState, roundMarker: 3, angelRevealedBid: { playerId: 'ANGEL', playerName: '天使玩家', value: 29 } },
                events: []
            });
            assert.equal(Boolean(aWin.globalGameState.waitingAngelOpenBidAck), false, '[情境 19] RESUMED 重連進 1B 不應鎖定出牌');
            assert.equal(aNodes['angel-open-bid-panel'].classList.contains('hidden'), false, '[情境 19] RESUMED 重連進 1B 應呈現明牌視窗');
            assert.equal(aNodes['angel-open-bid-badge'].classList.contains('hidden'), false, '[情境 19] RESUMED 重連進 1B 應恢復常駐標籤');
            assert.equal(aNodes['angel-open-bid-badge'].textContent, '明牌 29', '[情境 19] RESUMED 重連恢復常駐標籤數值正確');
        }
    }

    // 情境 20：Phase 0 唯讀階段推導層 deriveUiStage 與 syncUiStageAttributes 完整單元測試
    {
        const sAttrs = new Map();
        const gameContentMock = {
            setAttribute: (k, v) => sAttrs.set(k, v),
            getAttribute: (k) => sAttrs.get(k)
        };
        const sWin = {
            GAME_CONFIG: { enableAbilities: true },
            getEffectiveHumanPlayerId: () => 'SM_1'
        };
        const sDoc = {
            getElementById: (id) => (id === 'game-content' ? gameContentMock : null)
        };
        const sCtx = vm.createContext({ window: sWin, document: sDoc });
        vm.runInContext(readProjectFile('js/ui/ui_stage.js'), sCtx);
        assert.equal(typeof sWin.deriveUiStage, 'function', '[情境 20] 應導出 window.deriveUiStage');
        assert.equal(typeof sWin.syncUiStageAttributes, 'function', '[情境 20] 應導出 window.syncUiStageAttributes');

        // 1) 空狀態與 idle
        assert.deepEqual(
            JSON.parse(JSON.stringify(sWin.deriveUiStage(null))),
            { stage: 'idle', isMyTurn: false, boardInteractive: true, handMode: 'full', showPreBidAbilityStrip: false, urgentTimer: false },
            '[情境 20] null 狀態應回傳 idle'
        );
        assert.equal(sWin.deriveUiStage({ phase: 'idle', players: [] }).stage, 'idle', '[情境 20] phase=idle 應回傳 idle');

        const basePlayers = [
            { id: 'SM_1', type: '時魔', isEjected: false, hasPlayedMinute: false },
            { id: 'ANGEL', type: '天使', isEjected: false, hasPlayedMinute: false },
            { id: 'sin', type: '時之惡', isEjected: false, hasPlayedMinute: false }
        ];
        const baseGs = {
            gameMode: '5P_ANGEL',
            enableAbilities: true,
            players: basePlayers,
            abilityMarker: null,
            phase: 'minute',
            currentRoundAIChoices: {},
            gameEnded: false,
            roundEnded: false
        };

        // 2) sin_pre_discard
        const sinDiscardGs = { ...baseGs, waitingSinPreRoundDiscard: true, waitingSinPreRoundDiscardPlayerId: 'sin' };
        const sinDiscardRes = sWin.deriveUiStage(sinDiscardGs, { humanId: 'sin' });
        assert.equal(sinDiscardRes.stage, 'sin_pre_discard', '[情境 20] 4P 局初棄牌階段');
        assert.equal(sinDiscardRes.handMode, 'full', '[情境 20] 棄牌階段不可收起手牌');
        assert.equal(sinDiscardRes.isMyTurn, true, '[情境 20] 時之惡本人棄牌應為 isMyTurn');
        assert.equal(sWin.deriveUiStage(sinDiscardGs, { humanId: 'SM_1' }).isMyTurn, false, '[情境 20] 非棄牌對象不應為 isMyTurn');

        // 3) angel_open_bid（天使 vs 非天使）
        const angelGs = { ...baseGs, waitingAngelHumanBidFirst: true };
        const angelSelf = sWin.deriveUiStage(angelGs, { humanId: 'ANGEL' });
        assert.equal(angelSelf.stage, 'angel_open_bid', '[情境 20] 天使先出明牌階段');
        assert.equal(angelSelf.handMode, 'full', '[情境 20] 天使出明牌階段不可收起手牌');
        assert.equal(angelSelf.isMyTurn, true, '[情境 20] 天使本人應為 isMyTurn');
        assert.equal(angelSelf.showPreBidAbilityStrip, true, '[情境 20] 未封鎖時應顯示出牌前主動異能條');
        const angelOther = sWin.deriveUiStage(angelGs, { humanId: 'SM_1' });
        assert.equal(angelOther.isMyTurn, false, '[情境 20] 非天使在 1A 不應為 isMyTurn');
        assert.equal(angelOther.showPreBidAbilityStrip, false, '[情境 20] 非天使在 1A 不顯示主動異能條');

        // 4) bid（單機本人、線上已出牌等待、純競標與封鎖）
        const bidSelf = sWin.deriveUiStage(baseGs, { humanId: 'SM_1' });
        assert.equal(bidSelf.stage, 'bid', '[情境 20] 暗拍階段');
        assert.equal(bidSelf.handMode, 'full', '[情境 20] 暗拍階段不可收起手牌');
        assert.equal(bidSelf.boardInteractive, true, '[情境 20] 暗拍階段鐘面必須維持可互動');
        assert.equal(bidSelf.isMyTurn, true, '[情境 20] 單機暗拍應為 isMyTurn');
        assert.equal(bidSelf.showPreBidAbilityStrip, true, '[情境 20] 異能開啟且未封鎖應顯示主動異能條');
        assert.equal(sWin.deriveUiStage({ ...baseGs, gameMode: 'PURE_5P' }, { humanId: 'SM_1' }).showPreBidAbilityStrip, false, '[情境 20] 純競標不顯示主動異能條');
        assert.equal(sWin.deriveUiStage({ ...baseGs, abilityMarker: true }, { humanId: 'SM_1' }).showPreBidAbilityStrip, false, '[情境 20] 封印時不顯示主動異能條');
        const onlineAlreadyBid = sWin.deriveUiStage({
            ...baseGs,
            isOnlineMatch: true,
            pendingOnlineActionType: 'PLAY_MINUTE_CARD',
            players: [{ id: 'SM_1', type: '時魔', isEjected: false, hasPlayedMinute: true }]
        }, { humanId: 'SM_1' });
        assert.equal(onlineAlreadyBid.stage, 'bid', '[情境 20] 線上已出牌仍維持 bid 脈絡');
        assert.equal(onlineAlreadyBid.isMyTurn, false, '[情境 20] 線上已出牌等待對手應為 isMyTurn=false');

        // 5) second_hand_final
        const shGs = { ...baseGs, waitingSecondHandFinalChoice: true, waitingSecondHandFinalChoicePlayerId: 'SM_1' };
        assert.equal(sWin.deriveUiStage(shGs, { humanId: 'SM_1' }).stage, 'second_hand_final', '[情境 20] 秒針二選一階段');
        assert.equal(sWin.deriveUiStage(shGs, { humanId: 'SM_1' }).handMode, 'full', '[情境 20] 秒針二選一手牌常駐顯示');

        // 6) reveal
        const revRes = sWin.deriveUiStage({ ...baseGs, isPlayingMinuteClash: true }, { humanId: 'SM_1' });
        assert.equal(revRes.stage, 'reveal', '[情境 20] 揭曉比牌階段');
        assert.equal(revRes.handMode, 'full', '[情境 20] 揭曉比牌手牌常駐顯示');
        assert.equal(revRes.isMyTurn, false, '[情境 20] 揭曉比牌非輪到玩家操作');

        // 7) pick_hour（本人 vs 對手）
        const pickGs = { ...baseGs, currentRoundAIChoices: null, waitingHourChoice: true, waitingHourChoicePlayerId: 'SM_1', hourPickOrder: ['SM_1', 'ANGEL'] };
        assert.equal(sWin.deriveUiStage(pickGs, { humanId: 'SM_1' }).stage, 'pick_hour', '[情境 20] 挑選小時卡階段');
        assert.equal(sWin.deriveUiStage(pickGs, { humanId: 'SM_1' }).isMyTurn, true, '[情境 20] 本人挑卡應為 isMyTurn');
        assert.equal(sWin.deriveUiStage(pickGs, { humanId: 'ANGEL' }).isMyTurn, false, '[情境 20] 對手挑卡時應為 isMyTurn=false');
        assert.equal(sWin.deriveUiStage(pickGs, { humanId: 'SM_1' }).handMode, 'full', '[情境 20] 挑小時卡手牌常駐顯示');

        // 8) post_ability（分針、受詛者守護、天使守護、天使飛翔）
        for (const [flagKey, ownerKey] of [
            ['waitingMinuteHandChoice', 'waitingMinuteHandChoicePlayerId'],
            ['waitingCursedProtectChoice', 'waitingCursedProtectPlayerId'],
            ['waitingAngelProtectChoice', 'waitingAngelProtectPlayerId'],
            ['waitingAngelFlightChoice', 'waitingAngelFlightPlayerId']
        ]) {
            const paGs = { ...baseGs, currentRoundAIChoices: null, [flagKey]: true, [ownerKey]: 'SM_1' };
            const paRes = sWin.deriveUiStage(paGs, { humanId: 'SM_1' });
            assert.equal(paRes.stage, 'post_ability', `[情境 20] ${flagKey} 應推導為 post_ability`);
            assert.equal(paRes.boardInteractive, true, `[情境 20] ${flagKey} 鐘面維持可互動`);
            assert.equal(paRes.handMode, 'full', `[情境 20] ${flagKey} 手牌常駐顯示`);
            assert.equal(paRes.isMyTurn, true, `[情境 20] ${flagKey} 本人應為 isMyTurn`);
        }

        // 9) resolve（預設結算後備）
        const resolveRes = sWin.deriveUiStage({ ...baseGs, phase: 'resolve', currentRoundAIChoices: null }, { humanId: 'SM_1', isResolvingPenalty: true });
        assert.equal(resolveRes.stage, 'resolve', '[情境 20] 處決結算階段');
        assert.equal(resolveRes.handMode, 'full', '[情境 20] 處決結算手牌常駐顯示');
        assert.equal(resolveRes.isMyTurn, false, '[情境 20] 動畫結算中 isMyTurn 應為 false');

        // 10) round_end_or_vote（終局＋線上投票）
        const endRes = sWin.deriveUiStage({ ...baseGs, gameEnded: true }, { humanId: 'SM_1' });
        assert.equal(endRes.stage, 'round_end_or_vote', '[情境 20] 終局階段');
        assert.equal(endRes.handMode, 'full', '[情境 20] 終局手牌維持常駐顯示');
        assert.equal(endRes.boardInteractive, false, '[情境 20] 終局不開放鐘面互動');
        const voteBefore = sWin.deriveUiStage({ ...baseGs, isOnlineMatch: true, pendingOnlineActionType: 'NEXT_ROUND', nextRoundVote: { votedByMe: false } }, { humanId: 'SM_1' });
        const voteAfter = sWin.deriveUiStage({ ...baseGs, isOnlineMatch: true, pendingOnlineActionType: 'NEXT_ROUND', nextRoundVote: { votedByMe: true } }, { humanId: 'SM_1' });
        assert.equal(voteBefore.isMyTurn, true, '[情境 20] 尚未投票應為 isMyTurn');
        assert.equal(voteAfter.isMyTurn, false, '[情境 20] 已投票應為 isMyTurn=false');

        // 11) 邊界：已出局玩家 & 逾時倒數 10 秒門檻
        const ejectedRes = sWin.deriveUiStage({
            ...baseGs,
            players: [{ id: 'SM_1', type: '時魔', isEjected: true, hasPlayedMinute: false }]
        }, { humanId: 'SM_1', remainingTimeoutSec: 5 });
        assert.equal(ejectedRes.isMyTurn, false, '[情境 20] 已出局玩家不應為 isMyTurn');
        assert.equal(ejectedRes.urgentTimer, false, '[情境 20] 非本人回合不應觸發 urgentTimer');
        assert.equal(sWin.deriveUiStage(baseGs, { humanId: 'SM_1', remainingTimeoutSec: 11 }).urgentTimer, false, '[情境 20] 剩餘 11 秒不應標記緊急倒數');
        assert.equal(sWin.deriveUiStage(baseGs, { humanId: 'SM_1', remainingTimeoutSec: 10 }).urgentTimer, true, '[情境 20] 剩餘 10 秒應標記緊急倒數');

        // 12) syncUiStageAttributes 寫入 6 項 data-* 屬性且不變動 gameState
        const snapshotBefore = JSON.stringify(baseGs);
        const synced = sWin.syncUiStageAttributes(baseGs, { humanId: 'SM_1', remainingTimeoutSec: 8 });
        assert.equal(JSON.stringify(baseGs), snapshotBefore, '[情境 20] deriveUiStage/syncUiStageAttributes 不得修改 gameState');
        assert.equal(synced.stage, 'bid');
        assert.equal(sWin.__currentUiStage.stage, 'bid');
        assert.equal(sAttrs.get('data-ui-stage'), 'bid');
        assert.equal(sAttrs.get('data-hand-mode'), 'full');
        assert.equal(sAttrs.get('data-is-my-turn'), 'true');
        assert.equal(sAttrs.get('data-board-interactive'), 'true');
        assert.equal(sAttrs.get('data-prebid-ability-strip'), 'true');
        assert.equal(sAttrs.get('data-urgent-timer'), 'true');

        // 13) Phase 1：手牌壓縮列 #hand-compact-bar 渲染、窺視切換與切回 bid 自動重置
        const playedEl = { textContent: '' };
        const remainEl = { textContent: '' };
        const peekAttrs = new Map();
        const peekBtn = {
            textContent: '',
            disabled: false,
            setAttribute: (k, v) => peekAttrs.set(k, v),
            getAttribute: (k) => peekAttrs.get(k)
        };
        const pWin = {
            GAME_CONFIG: { enableAbilities: true },
            getEffectiveHumanPlayerId: () => 'SM_1',
            i18n: ctx.window.i18n
        };
        const pDoc = {
            getElementById: (id) => {
                if (id === 'game-content') return gameContentMock;
                if (id === 'hand-compact-played') return playedEl;
                if (id === 'hand-compact-remaining') return remainEl;
                if (id === 'btn-hand-peek-toggle') return peekBtn;
                return null;
            }
        };
        const pCtx = vm.createContext({ window: pWin, document: pDoc });
        vm.runInContext(readProjectFile('js/ui/ui_stage.js'), pCtx);
        pWin.i18n.setLanguage('zh-TW');
        const compactGs = {
            ...baseGs,
            currentRoundAIChoices: null,
            waitingHourChoice: true,
            waitingHourChoicePlayerId: 'SM_1',
            hourPickOrder: ['SM_1'],
            currentMinuteChoices: [{ playerId: 'SM_1', card: { value: 37 } }],
            players: [{ id: 'SM_1', type: '時魔', isEjected: false, hand: [{ value: 12 }, { value: 24 }, { value: 50 }] }]
        };
        pWin.syncUiStageAttributes(compactGs, { humanId: 'SM_1' });
        assert.equal(sAttrs.get('data-hand-mode'), 'full', '[情境 20] pick_hour 出牌後手牌必須維持常駐 full');
        assert.equal(sAttrs.get('data-hand-peek'), 'false', '[情境 20] 常駐手牌模式不應開啟窺視');
        assert.equal(playedEl.textContent, '已出 37', '[情境 20] 輔助列應正確計算已出分鐘卡點數');
        assert.equal(remainEl.textContent, '餘 3 張', '[情境 20] 輔助列應正確計算剩餘手牌數');
        assert.equal(peekBtn.textContent, '檢視手牌', '[情境 20] 窺視鈕初始應為檢視手牌');
        assert.equal(peekAttrs.get('aria-expanded'), 'false', '[情境 20] aria-expanded 初始應為 false');
        assert.equal(pWin.toggleHandPeekMode(), false, '[情境 20] handMode=full 時不應進入壓縮窺視切換');
        pWin.renderHandCompactBar(compactGs, { handMode: 'compact' }, { humanId: 'SM_1' });
        sAttrs.set('data-hand-mode', 'compact');
        assert.equal(pWin.toggleHandPeekMode(), true, '[情境 20] 手動切至 compact 時仍可正常切換窺視');
        assert.equal(sAttrs.get('data-hand-peek'), 'true', '[情境 20] 開啟窺視應設 data-hand-peek=true');
        assert.equal(peekBtn.textContent, '收起手牌', '[情境 20] 開啟窺視後按鈕文字應為收起手牌');
        assert.equal(peekAttrs.get('aria-expanded'), 'true', '[情境 20] aria-expanded 開啟後應為 true');
        pWin.syncUiStageAttributes({ ...baseGs, players: [{ id: 'SM_1', type: '時魔', isEjected: false, hand: [{ value: 12 }] }] }, { humanId: 'SM_1' });
        assert.equal(sAttrs.get('data-hand-mode'), 'full', '[情境 20] 切回 bid 必須維持 full');
        assert.equal(sAttrs.get('data-hand-peek'), 'false', '[情境 20] 切回 bid 應自動重置 data-hand-peek=false');

        // 14) Phase 1：MajorEventBanner 3.5 秒自動歸靜 (.is-settled) 與懸停暫停／離開重排程
        const fakeTimers = [];
        let fakeTimerId = 1;
        const barClasses = new Set();
        const barListeners = {};
        const barMock = {
            offsetWidth: 100,
            setAttribute: noop,
            getAttribute: () => '',
            classList: {
                add: (c) => barClasses.add(c),
                remove: (c) => barClasses.delete(c),
                toggle: (c, f) => (f ? barClasses.add(c) : barClasses.delete(c)),
                contains: (c) => barClasses.has(c)
            },
            addEventListener: (ev, fn) => { barListeners[ev] = fn; }
        };
        const evtWin = { innerWidth: 1280, innerHeight: 800, addEventListener: noop };
        const evtDoc = {
            readyState: 'complete',
            getElementById: (id) => (id === 'major-event-bar' ? barMock : null),
            querySelector: () => null,
            addEventListener: noop
        };
        const evtCtx = vm.createContext({
            window: evtWin,
            document: evtDoc,
            setTimeout: (fn, ms) => {
                const entry = { id: fakeTimerId++, fn, ms, cleared: false };
                fakeTimers.push(entry);
                return entry.id;
            },
            clearTimeout: (id) => {
                const hit = fakeTimers.find(t => t.id === id);
                if (hit) hit.cleared = true;
            }
        });
        vm.runInContext(readProjectFile('js/ui/ui_hud_fx.js'), evtCtx);
        assert.equal(evtWin.MajorEventBanner.SETTLE_DELAY_MS, 3500, '[情境 20] 戰報自動歸靜延遲應為 3500ms');
        evtWin.MajorEventBanner.push({ level: 'danger', tag: '吞噬', text: '測試重大戰報' });
        assert.equal(barClasses.has('is-settled'), false, '[情境 20] 新事件觸發時不應處於歸靜狀態');
        const firstTimer = fakeTimers[fakeTimers.length - 1];
        assert.equal(firstTimer.ms, 3500, '[情境 20] 應排程 3500ms 歸靜計時器');
        barListeners.mouseenter();
        assert.equal(firstTimer.cleared, true, '[情境 20] 滑鼠懸停應暫停並取消歸靜計時器');
        barListeners.mouseleave();
        const secondTimer = fakeTimers[fakeTimers.length - 1];
        assert(secondTimer !== firstTimer && !secondTimer.cleared && secondTimer.ms === 3500, '[情境 20] 滑鼠移開應重新排程 3500ms 歸靜');
        secondTimer.fn();
        assert.equal(barClasses.has('is-settled'), true, '[情境 20] 計時到期應加上 is-settled');
        evtWin.MajorEventBanner.push({ level: 'gold', tag: '進化', text: '再次觸發' });
        assert.equal(barClasses.has('is-settled'), false, '[情境 20] 新戰報應清除 is-settled 重新高亮');

        // 15) 單一入口 (index.html) 包含 #hand-compact-bar 且無行內尺寸 style
        for (const htmlRel of ['index.html']) {
            const htmlTxt = readProjectFile(htmlRel);
            const barTag = htmlTxt.match(/<div\s+[^>]*id=["']hand-compact-bar["'][^>]*>/i);
            const btnTag = htmlTxt.match(/<button\s+[^>]*id=["']btn-hand-peek-toggle["'][^>]*>/i);
            assert(barTag, `[情境 20] ${htmlRel} 缺少 #hand-compact-bar`);
            assert(btnTag, `[情境 20] ${htmlRel} 缺少 #btn-hand-peek-toggle`);
            assert(!/\bstyle\s*=/i.test(barTag[0]), `[情境 20] ${htmlRel} 的 #hand-compact-bar 不可寫死行內 style`);
            assert(!/\bstyle\s*=/i.test(btnTag[0]), `[情境 20] ${htmlRel} 的 #btn-hand-peek-toggle 不可寫死行內 style`);
        }

        // 16) Phase 2：#prebid-ability-strip 鏡像委派與 #hud-score-quick-pill 計算
        const stripChildren = [];
        const stripClasses = new Set();
        const stripMock = {
            _html: '',
            get innerHTML() { return this._html; },
            set innerHTML(v) { this._html = v; if (v === '') stripChildren.length = 0; },
            children: stripChildren,
            classList: {
                add: (c) => stripClasses.add(c),
                remove: (c) => stripClasses.delete(c),
                toggle: (c, f) => (f ? stripClasses.add(c) : stripClasses.delete(c)),
                contains: (c) => stripClasses.has(c)
            },
            appendChild: (el) => { stripChildren.push(el); return el; }
        };
        let srcClickCount = 0;
        const srcPrebidBtn = {
            textContent: '1 MP\n將頂牌移至底部',
            disabled: false,
            title: '移動頂牌',
            classList: { contains: (c) => c === 'is-active' },
            click: () => { srcClickCount++; }
        };
        const progAreaMock = {
            querySelectorAll: (sel) => (sel === 'button[data-prebid-action="true"]' ? [srcPrebidBtn] : [])
        };
        const scorePillMock = { textContent: '' };
        const p2Win = {
            GAME_CONFIG: { enableAbilities: true },
            getEffectiveHumanPlayerId: () => 'HOUR',
            i18n: ctx.window.i18n
        };
        const p2Doc = {
            getElementById: (id) => {
                if (id === 'prebid-ability-strip') return stripMock;
                if (id === 'evolution-progress-area') return progAreaMock;
                if (id === 'hud-score-quick-pill') return scorePillMock;
                return null;
            },
            createElement: (tag) => {
                const classes = new Set();
                const listeners = {};
                return {
                    tagName: tag.toUpperCase(),
                    type: '',
                    className: '',
                    textContent: '',
                    disabled: false,
                    title: '',
                    classList: {
                        add: (c) => classes.add(c),
                        contains: (c) => classes.has(c)
                    },
                    addEventListener: (ev, fn) => { listeners[ev] = fn; },
                    _trigger: (ev) => { if (listeners[ev]) listeners[ev](); }
                };
            }
        };
        const p2Ctx = vm.createContext({ window: p2Win, document: p2Doc });
        vm.runInContext(readProjectFile('js/ui/ui_stage.js'), p2Ctx);
        p2Win.i18n.setLanguage('zh-TW');
        const hourHuman = { id: 'HOUR', type: '時魔', roleCard: '時針', isEjected: false, score: 8 };
        const hourGs = {
            gameMode: '3P',
            enableAbilities: true,
            phase: 'preMinute',
            currentRoundAIChoices: {},
            abilityMarker: null,
            hourDeck: [{ number: 12, ageGroup: '死亡', isPrecious: true }],
            players: [
                { id: 'MIN', score: 12 },
                hourHuman,
                { id: 'SEC', score: 8 }
            ]
        };
        const hourDerived = p2Win.deriveUiStage(hourGs, { humanId: 'HOUR' });
        p2Win.renderPreBidAbilityStrip(hourGs, hourHuman, hourDerived);
        assert.equal(stripClasses.has('is-empty'), false, '[情境 20] 時針 bid 應顯示 #prebid-ability-strip');
        assert.equal(stripChildren.length, 2, '[情境 20] 時針應含頂牌預知 chip + 1 顆鏡像按鈕');
        assert(stripChildren[0].textContent.includes('12') && stripChildren[0].textContent.includes('★'), '[情境 20] 頂牌 chip 應顯示牌號與珍貴標記');
        assert.equal(stripChildren[1].textContent, '1 MP 將頂牌移至底部', '[情境 20] 鏡像按鈕應收合為單行文案');
        assert.equal(stripChildren[1].classList.contains('is-active'), true, '[情境 20] 鏡像按鈕應同步 is-active 態');
        stripChildren[1]._trigger('click');
        assert.equal(srcClickCount, 1, '[情境 20] 點擊鏡像按鈕應委派觸發原 .evo-btn');

        // 封鎖或非出牌階段自動隱藏
        p2Win.renderPreBidAbilityStrip({ ...hourGs, abilityMarker: true }, hourHuman, p2Win.deriveUiStage({ ...hourGs, abilityMarker: true }, { humanId: 'HOUR' }));
        assert.equal(stripClasses.has('is-empty'), true, '[情境 20] 封印時應隱藏 #prebid-ability-strip');
        assert.equal(stripChildren.length, 0, '[情境 20] 封印時應清空鏡像按鈕');

        // 即時積分徽章
        p2Win.renderScoreQuickPill(hourGs, hourHuman);
        assert.equal(scorePillMock.textContent, '#2 · 8', '[情境 20] 並列第 2 名應顯示 #2 · 8');

        // 17) Phase 2：index.html 單側情報中樞結構檢核
        const idxHtml = readProjectFile('index.html');
        assert(!idxHtml.includes('hud-drawer-right'), '[情境 20] index.html 應已移除空的 .hud-drawer-right');
        const hubTag = idxHtml.match(/<div\s+[^>]*id=["']intel-hub-tabs["'][^>]*>/i);
        const stripTag = idxHtml.match(/<div\s+[^>]*id=["']prebid-ability-strip["'][^>]*>/i);
        assert(hubTag && !/\bstyle\s*=/i.test(hubTag[0]), '[情境 20] index.html 應含無行內 style 的 #intel-hub-tabs');
        assert(stripTag && !/\bstyle\s*=/i.test(stripTag[0]), '[情境 20] index.html 應含無行內 style 的 #prebid-ability-strip');
        assert(idxHtml.includes('id="hud-score-quick-pill"'), '[情境 20] index.html 應含 #hud-score-quick-pill');
        for (const dId of ['scores-panel-details', 'players-panel-details', 'evo-panel-details', 'played-panel-details']) {
            assert(idxHtml.includes(`id="${dId}"`), `[情境 20] index.html 應保留 #${dId}`);
        }
        const evoIdx = idxHtml.indexOf('id="evo-panel-details"');
        const clockIdx = idxHtml.indexOf('class="clock-panel"');
        assert(evoIdx > 0 && clockIdx > evoIdx, '[情境 20] #evo-panel-details 應已移入鐘面左側單側情報中樞');
        assert.equal(ctx.window.I18N_LOCALES['zh-TW'].ui.mobile_bar.played, '本回合', '[情境 20] mobile_bar.played 應與本回合出牌一致');
        assert.equal(ctx.window.I18N_LOCALES['en-US'].ui.mobile_bar.played, 'This Turn', '[情境 20] 英文 mobile_bar.played 應為 This Turn');

        // 18) Phase 3：局末結算三焦點總覽 (.round-ready-focus-grid) — 5P 與 3P 分支
        const rrScoreEl = { innerHTML: '' };
        const rrOverlayEl = { classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, style: {}, setAttribute: noop };
        const rrWin = {
            i18n: ctx.window.i18n,
            openModal: noop,
            UI_CONFIG: { ROLE_COLORS: {} },
            getEffectiveHumanPlayerId: () => 'SM_1'
        };
        const rrDoc = {
            addEventListener: noop,
            getElementById: (id) => {
                if (id === 'round-ready-overlay') return rrOverlayEl;
                if (id === 'round-ready-title') return { textContent: '' };
                if (id === 'round-ready-content') return { textContent: '' };
                if (id === 'round-ready-score-table') return rrScoreEl;
                if (id === 'btn-start-next-round') return { focus: noop };
                return null;
            }
        };
        const rrCtx = vm.createContext({
            window: rrWin,
            document: rrDoc,
            getEffectiveHumanPlayerId: () => 'SM_1',
            openModal: noop
        });
        vm.runInContext(readProjectFile('js/ui/ui_settlement.js'), rrCtx);
        rrWin.i18n.setLanguage('zh-TW');
        rrWin.showRoundReadyModal('第 2 局結算', '準備進入第 3 局', null, {
            gameMode: '5P',
            gameRound: 2,
            players: [
                { id: 'SM_1', name: '我方', type: '時魔', roleCard: '時魔幼體 1', score: 8, gearCards: 3, isEjected: false },
                { id: 'SM_2', name: '隊友', type: '時魔', roleCard: '時魔幼體 2', score: 5, gearCards: 2, hasEverBeenEjected: true },
                { id: 'SM_3', name: '時魔3', type: '時魔', roleCard: '時魔幼體 3', score: 4, gearCards: 1, isEjected: false },
                { id: 'sin', name: '時之惡', type: '時之惡', roleCard: '時之惡', score: 6, gearCards: 3, isEjected: false },
                { id: 'SCZ', name: '受詛者', type: '受詛者', roleCard: '受詛者', score: 7, gearCards: 2, isEjected: false }
            ],
            lastRoundSummary: [
                { id: 'SM_1', name: '我方', type: '時魔', roleCard: '時魔幼體 1', wasEjected: false, roundScore: 3, totalScore: 8 },
                { id: 'SCZ', name: '受詛者', type: '受詛者', roleCard: '受詛者', wasEjected: false, roundScore: 2, totalScore: 7 },
                { id: 'sin', name: '時之惡', type: '時之惡', roleCard: '時之惡', wasEjected: false, roundScore: 3, totalScore: 6 },
                { id: 'SM_2', name: '隊友', type: '時魔', roleCard: '時魔幼體 2', wasEjected: true, roundScore: 0, totalScore: 5 },
                { id: 'SM_3', name: '時魔3', type: '時魔', roleCard: '時魔幼體 3', wasEjected: false, roundScore: 1, totalScore: 4 }
            ],
            clockFace: [{ position: 1, cards: [{ isPrecious: true, isLocked: true }, { isPrecious: true, isLocked: true }] }]
        });
        assert(rrScoreEl.innerHTML.includes('round-ready-focus-grid'), '[情境 20] 5P 結算應包含 .round-ready-focus-grid');
        assert.equal((rrScoreEl.innerHTML.match(/rr-focus-card /g) || []).length, 3, '[情境 20] 結算總覽應含 3 張焦點卡');
        assert(rrScoreEl.innerHTML.includes('鎖卡 2/12') && rrScoreEl.innerHTML.includes('狩獵 1/3'), '[情境 20] 5P 第 3 張焦點卡應含鎖卡與狩獵進度');

        rrWin.showRoundReadyModal('第 1 局結算', '準備進入第 2 局', null, {
            gameMode: '3P',
            gameRound: 1,
            players: [
                { id: 'SM_1', name: '時針', type: '時魔', roleCard: '時針', score: 6, gearCards: 3, isEjected: false },
                { id: 'MIN', name: '分針', type: '時魔', roleCard: '分針', score: 9, gearCards: 4, isEjected: false },
                { id: 'SEC', name: '秒針', type: '時魔', roleCard: '秒針', score: 4, gearCards: 2, isEjected: false }
            ],
            lastRoundSummary: [
                { id: 'SM_1', name: '時針', type: '時魔', roleCard: '時針', wasEjected: false, roundScore: 3, totalScore: 6 },
                { id: 'MIN', name: '分針', type: '時魔', roleCard: '分針', wasEjected: false, roundScore: 4, totalScore: 9 },
                { id: 'SEC', name: '秒針', type: '時魔', roleCard: '秒針', wasEjected: false, roundScore: 2, totalScore: 4 }
            ]
        });
        assert(rrScoreEl.innerHTML.includes('距第 1 名 -3 分'), '[情境 20] 3P 第 3 張焦點卡應顯示與領先者分差');

        // 19) Phase 3：單一入口 (index.html) 線上大廳三區工作流與摺疊低頻區結構檢核
        for (const htmlRel of ['index.html']) {
            const htmlTxt = readProjectFile(htmlRel);
            assert(htmlTxt.includes('online-lobby-zone is-quick'), `[情境 20] ${htmlRel} 缺少快速配對區`);
            assert(htmlTxt.includes('online-lobby-zone is-public'), `[情境 20] ${htmlRel} 缺少公開房區`);
            assert(htmlTxt.includes('online-lobby-zone is-room'), `[情境 20] ${htmlRel} 缺少指定房號區`);
            const advTag = htmlTxt.match(/<details\s+[^>]*class=["'][^"']*online-advanced-drawer[^"']*["'][^>]*>/i);
            assert(advTag && !/\bopen\b/i.test(advTag[0]), `[情境 20] ${htmlRel} 的伺服器網址進階抽屜應預設摺疊`);
            assert(htmlTxt.includes('id="online-server-url"'), `[情境 20] ${htmlRel} 應保留 #online-server-url`);
        }
        const emoteTag = idxHtml.match(/<details\s+[^>]*class=["'][^"']*online-emote-drawer[^"']*["'][^>]*>/i);
        assert(emoteTag && !/\bopen\b/i.test(emoteTag[0]), '[情境 20] index.html 的房間快捷表情抽屜應預設摺疊');
        assert(!idxHtml.includes('style="margin-top:8px;">純競標模式'), '[情境 20] index.html 應移除純競標模式標題的行內 margin-top');

        // 20) 審查修補回歸：時針覺醒天使頂牌預知、線上佔位頂牌守衛、lastPlayedCard 後備與結算焦點卡 i18n／快照／負數格式
        const prevP2I18n = p2Win.i18n;
        const prevLang = ctx.window.i18n.getLanguage ? ctx.window.i18n.getLanguage() : 'zh-TW';
        try {
            p2Win.i18n = ctx.window.i18n;
            ctx.window.i18n.setLanguage('en-US');

            // 20-a) 時針覺醒天使（angelAwakening === '時針'）在英文語系下應渲染翻譯後的頂牌預知 chip
            const angelHourHuman = { id: 'ANGEL', type: '天使', roleCard: '天使', angelAwakening: '時針', isEjected: false, mana: 3, score: 2 };
            const angelHourGs = {
                gameMode: '5P_ANGEL',
                enableAbilities: true,
                abilityMarker: false,
                waitingAngelHumanBidFirst: true,
                currentRoundAIChoices: [],
                hourDeck: [{ number: 3, ageGroup: '幼年', isPrecious: false }],
                players: [angelHourHuman]
            };
            p2Win.renderPreBidAbilityStrip(angelHourGs, angelHourHuman, p2Win.deriveUiStage(angelHourGs, { humanId: 'ANGEL' }));
            assert(stripChildren.length >= 1, '[情境 20] 時針覺醒天使應渲染頂牌預知 chip');
            assert(stripChildren[0].textContent.includes('3'), '[情境 20] 時針覺醒天使頂牌 chip 應顯示牌號 3');
            assert(!stripChildren[0].textContent.includes('幼年'), '[情境 20] 英文語系頂牌 chip 不得殘留原始中文「幼年」');

            // 20-b) 線上未揭露佔位頂牌 { hidden: true }（無數值 number）不得渲染 undefined chip
            const hiddenTopGs = { ...angelHourGs, isOnlineMatch: true, hourDeck: [{ hidden: true }] };
            p2Win.renderPreBidAbilityStrip(hiddenTopGs, angelHourHuman, p2Win.deriveUiStage(hiddenTopGs, { humanId: 'ANGEL' }));
            const hasUndefinedChip = stripChildren.some(ch => ch && ch.className && ch.className.includes('prebid-peek-chip'));
            assert.equal(hasUndefinedChip, false, '[情境 20] 線上佔位頂牌 { hidden: true } 不得渲染頂牌預知 chip');

            // 20-c) renderHandCompactBar 於 currentMinuteChoices=null 時應能由 gameState.lastPlayedCard 顯示已出點數
            const playedMock = { textContent: '' };
            const remMock = { textContent: '' };
            const peekMock = { textContent: '', disabled: false, setAttribute: noop };
            const origP2GetId = p2Doc.getElementById;
            p2Doc.getElementById = (id) => {
                if (id === 'hand-compact-played') return playedMock;
                if (id === 'hand-compact-remaining') return remMock;
                if (id === 'btn-hand-peek-toggle') return peekMock;
                return origP2GetId(id);
            };
            try {
                p2Win.renderHandCompactBar(
                    {
                        gameMode: '5P',
                        gameRound: 2,
                        roundMarker: 4,
                        currentMinuteChoices: null,
                        lastPlayedCard: { playerId: 'ANGEL', value: 44, gameRound: 2, roundMarker: 4 },
                        players: [{ id: 'ANGEL', type: '天使', hand: [{ value: 12 }] }]
                    },
                    { handMode: 'compact' },
                    { humanId: 'ANGEL' }
                );
                assert(playedMock.textContent.includes('44'), '[情境 20] currentMinuteChoices=null 時應能從 lastPlayedCard 回顯已出 44');
            } finally {
                p2Doc.getElementById = origP2GetId;
            }

            // 20-d) 英文語系下 5P 結算第 3 張焦點卡不得殘留中文，且時之惡 GP 應優先讀取 lastRoundSummary 快照而非重置後 gearCards
            rrWin.i18n.setLanguage('en-US');
            rrWin.showRoundReadyModal('Game 2 Complete', 'Ready for Game 3', null, {
                gameMode: '5P',
                gameRound: 2,
                players: [
                    { id: 'SM_1', name: 'Me', type: '時魔', roleCard: '時魔幼體 1', score: 8, gearCards: 5, isEjected: false },
                    { id: 'SM_2', name: 'Ally', type: '時魔', roleCard: '時魔幼體 2', score: 5, gearCards: 5, hasEverBeenEjected: true },
                    { id: 'SM_3', name: 'Demon3', type: '時魔', roleCard: '時魔幼體 3', score: 4, gearCards: 5, isEjected: false },
                    { id: 'sin', name: 'Sin', type: '時之惡', roleCard: '時之惡', score: 6, gearCards: 5, isEjected: false },
                    { id: 'SCZ', name: 'Cursed', type: '受詛者', roleCard: '受詛者', score: 7, gearCards: 5, isEjected: false }
                ],
                lastRoundSummary: [
                    { id: 'SM_1', name: 'Me', type: '時魔', roleCard: '時魔幼體 1', wasEjected: false, roundScore: -2, totalScore: 8 },
                    { id: 'SCZ', name: 'Cursed', type: '受詛者', roleCard: '受詛者', wasEjected: false, roundScore: 2, totalScore: 7 },
                    { id: 'sin', name: 'Sin', type: '時之惡', roleCard: '時之惡', wasEjected: false, roundScore: 3, totalScore: 6 },
                    { id: 'SM_2', name: 'Ally', type: '時魔', roleCard: '時魔幼體 2', wasEjected: true, roundScore: 0, totalScore: 5 },
                    { id: 'SM_3', name: 'Demon3', type: '時魔', roleCard: '時魔幼體 3', wasEjected: false, roundScore: 1, totalScore: 4 }
                ],
                clockFace: [{ position: 1, cards: [{ isPrecious: true, isLocked: true }, { isPrecious: true, isLocked: true }] }]
            });
            assert(rrScoreEl.innerHTML.includes('Locked 2/12'), '[情境 20] 英文語系結算焦點卡應顯示 Locked 2/12');
            assert(rrScoreEl.innerHTML.includes('Hunted 1/3'), '[情境 20] 英文語系結算焦點卡應顯示 Hunted 1/3');
            assert(rrScoreEl.innerHTML.includes('Time Sin 3 GP'), '[情境 20] 結算焦點卡應優先讀 lastRoundSummary 快照 3 GP 而非重置後 5 GP');
            assert(!rrScoreEl.innerHTML.includes('鎖卡') && !rrScoreEl.innerHTML.includes('狩獵') && !rrScoreEl.innerHTML.includes('時之惡'), '[情境 20] 英文語系結算焦點卡不得殘留硬編碼中文');
            assert(rrScoreEl.innerHTML.includes('>-2<') && !rrScoreEl.innerHTML.includes('+-2'), '[情境 20] 負數局分應顯示 -2 而非 +-2');
        } finally {
            p2Win.i18n = prevP2I18n;
            ctx.window.i18n.setLanguage(prevLang);
        }

        // 21) 左側欄 4 組設定開關：預設皆關閉（進化與能力／遊戲日誌常駐）、持久化、自動收合已展開抽屜與純競標隱藏空切換列
        {
            const sbStorage = new Map();
            const bodyClassSet = new Set();
            const hubClassSet = new Set();
            const sbToggles = {};
            const sbListeners = {};
            let maxHCallCount = 0;

            for (const tid of [
                'sidebar-phase-tracker-toggle',
                'sidebar-scores-toggle',
                'sidebar-players-toggle',
                'sidebar-played-toggle'
            ]) {
                sbToggles[tid] = {
                    checked: false,
                    addEventListener: (ev, fn) => { sbListeners[`${tid}:${ev}`] = fn; }
                };
            }
            const scoresDrawerMock = { open: true };
            const evoDrawerMock = { open: false, style: { display: '' } };
            const hubMock = {
                classList: {
                    add: (c) => hubClassSet.add(c),
                    remove: (c) => hubClassSet.delete(c),
                    toggle: (c, f) => (f ? hubClassSet.add(c) : hubClassSet.delete(c)),
                    contains: (c) => hubClassSet.has(c)
                }
            };
            const tabBtnClasses = new Set(['is-active']);
            const tabBtnMock = {
                classList: { remove: (c) => tabBtnClasses.delete(c) },
                setAttribute: noop
            };
            const sbWin = {
                UI_CONFIG: {},
                GAME_CONFIG: {},
                globalGameState: { gameMode: '5P' },
                syncDesktopDrawerMaxHeights: () => { maxHCallCount++; },
                document: null
            };
            const sbDoc = {
                body: {
                    classList: {
                        add: (c) => bodyClassSet.add(c),
                        remove: (c) => bodyClassSet.delete(c),
                        toggle: (c, f) => (f ? bodyClassSet.add(c) : bodyClassSet.delete(c)),
                        contains: (c) => bodyClassSet.has(c)
                    }
                },
                getElementById: (id) => {
                    if (sbToggles[id]) return sbToggles[id];
                    if (id === 'scores-panel-details') return scoresDrawerMock;
                    if (id === 'evo-panel-details') return evoDrawerMock;
                    if (id === 'intel-hub-tabs') return hubMock;
                    return null;
                },
                querySelector: () => null,
                querySelectorAll: (sel) => (sel.includes('scores-panel-details') ? [tabBtnMock] : [])
            };
            sbWin.document = sbDoc;
            const sbCtx = vm.createContext({
                window: sbWin,
                document: sbDoc,
                console, setTimeout, clearTimeout,
                appLogger: { log: noop, warn: noop, error: noop },
                globalGameState: sbWin.globalGameState,
                localStorage: {
                    getItem: (k) => (sbStorage.has(k) ? sbStorage.get(k) : null),
                    setItem: (k, v) => { sbStorage.set(k, String(v)); }
                }
            });
            vm.runInContext(readProjectFile('js/ui/ui_settings.js'), sbCtx);
            sbCtx.initSettingsPanel();

            for (const cls of [
                'hide-sidebar-phase-tracker',
                'hide-sidebar-scores',
                'hide-sidebar-players',
                'hide-sidebar-played'
            ]) {
                assert.equal(bodyClassSet.has(cls), true, `[情境 21] 預設應加上 ${cls}`);
            }
            assert.equal(scoresDrawerMock.open, false, '[情境 21] 隱藏積分面板時若原本開啟應自動收合');
            assert.equal(tabBtnClasses.has('is-active'), false, '[情境 21] 自動收合後應移除按鈕 is-active');
            assert.equal(hubClassSet.has('is-all-hidden'), false, '[情境 21] 5P 模式仍有常駐「進度（進化與能力）」分頁，不應隱藏切換列');
            assert(maxHCallCount >= 1, '[情境 21] 套用左側欄開關後應重算 syncDesktopDrawerMaxHeights');

            // 切換開啟積分面板 -> 應立即移除 hide-sidebar-scores 並寫入 localStorage
            sbToggles['sidebar-scores-toggle'].checked = true;
            sbListeners['sidebar-scores-toggle:change']({ target: sbToggles['sidebar-scores-toggle'] });
            assert.equal(bodyClassSet.has('hide-sidebar-scores'), false, '[情境 21] 開啟積分開關後應移除 hide-sidebar-scores');
            assert.equal(sbStorage.get('eaten_sidebar_show_scores'), 'true', '[情境 21] 應將顯示偏好持久化至 localStorage');

            // 關閉積分面板並切至純競標模式 -> #intel-hub-tabs 應加上 is-all-hidden
            sbToggles['sidebar-scores-toggle'].checked = false;
            sbListeners['sidebar-scores-toggle:change']({ target: sbToggles['sidebar-scores-toggle'] });
            sbWin.globalGameState = { gameMode: 'PURE_5P' };
            sbWin.syncLeftSidebarVisibility();
            assert.equal(hubClassSet.has('is-all-hidden'), true, '[情境 21] 純競標且 4 開關皆關時應隱藏空切換列');

            // 檢核 index.html 包含 4 組未預設勾選的 checkbox，且不含行內 style
            for (const tid of [
                'sidebar-phase-tracker-toggle',
                'sidebar-scores-toggle',
                'sidebar-players-toggle',
                'sidebar-played-toggle'
            ]) {
                const inputMatch = idxHtml.match(new RegExp(`<input[^>]*id=["']${tid}["'][^>]*>`, 'i'));
                assert(inputMatch, `[情境 21] index.html 應包含 #${tid}`);
                assert(!/\bchecked\b/i.test(inputMatch[0]), `[情境 21] index.html 的 #${tid} 預設必須為關閉（無 checked）`);
            }
        }
    }

    // 22) 第一階段回合推進改良回歸測試：
    //     (a) 分針略過分離，不偷跑 startRound
    //     (b) startRound 防重入 + 純競標 endGameRound 歸回 phase='idle'
    //     (c) EffectQueue.whenIdle 追蹤佇列與視覺動畫 + 4s Watchdog 超時解除
    //     (d) AutoNextRoundTimer 毫秒級排程（2000ms / 2500ms / manual / 暫停恢復 / 戰報閱讀 / 單一開局入口）
    {
        // (a) 分針略過分離（點擊 #next-step-btn 不呼叫 skip 或 startRound）
        const uiSrc = readProjectFile('js/ui/ui.js');
        assert(
            !/if\s*\(\s*currentGs\.waitingMinuteHandChoice\s*\)\s*\{[\s\S]{0,400}handleHumanAbilityChoice\s*\(\s*currentGs\s*,\s*['"]skip['"]\s*\)/.test(uiSrc),
            '[情境 22a] ui.js bindNextStepButton 不應再於 waitingMinuteHandChoice 時兼任略過並呼叫 startRound'
        );
        let skipCalls = 0;
        let startRoundCalls = 0;
        const p22NextBtn = { id: 'next-step-btn', disabled: false, textContent: '下一回合', onclick: null };
        const p22Doc = {
            getElementById: (id) => (id === 'next-step-btn' ? p22NextBtn : null),
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener: (ev, fn) => {
                if (ev === 'DOMContentLoaded') p22Doc._domReady = fn;
            },
            body: { addEventListener: noop }
        };
        const p22Win = {
            innerWidth: 1280,
            innerHeight: 800,
            addEventListener: noop,
            removeEventListener: noop,
            GAME_CONFIG: { enableAbilities: true, tutorialMode: false, gameMode: '5P' },
            getEffectiveHumanPlayerId: () => 'SM_1',
            startRound: () => { startRoundCalls++; },
            AutoNextRoundTimer: { stop: noop },
            TutorialModeManager: { clearTutorialPointers: noop }
        };
        p22Win.window = p22Win;
        p22Win.document = p22Doc;
        const p22Gs = makeNextBtnGs({ waitingMinuteHandChoice: true, phase: 'postMinute' });
        p22Win.globalGameState = p22Gs;
        const p22Ctx = vm.createContext({
            window: p22Win,
            document: p22Doc,
            console, setTimeout, clearTimeout,
            appLogger: { log: noop, warn: noop, error: noop },
            globalGameState: p22Gs,
            uiState: { isSecondHandSelectingTwo: false, selectedCardValue: null, selectedCardValues: [] },
            setupTabNavigation: noop,
            updateUI: noop,
            openModal: noop,
            closeModal: noop,
            handleHumanAbilityChoice: () => { skipCalls++; },
            startRound: p22Win.startRound
        });
        vm.runInContext(uiSrc, p22Ctx);
        p22Doc._domReady();
        p22NextBtn.onclick();
        assert.equal(skipCalls, 0, '[情境 22a] 等待分針選擇時點擊 #next-step-btn 不得觸發 skip');
        assert.equal(startRoundCalls, 0, '[情境 22a] 等待分針選擇時點擊 #next-step-btn 不得觸發 startRound');

        // (b) startRound 防重入 + 純競標 endGameRound 歸回 phase='idle'
        const gWin = {
            GAME_CONFIG: { enableAbilities: true, tutorialMode: false, gameMode: 'PURE_3P' },
            AutoNextRoundTimer: { stop: noop, scheduleOpeningStart: noop }
        };
        gWin.window = gWin;
        const gCtx = vm.createContext({
            window: gWin,
            document: { getElementById: () => null },
            console, setTimeout, clearTimeout,
            appLogger: { log: noop, warn: noop, error: noop }
        });
        for (const rel of ['js/core/config.js', 'js/core/game_setup.js', 'js/core/abilities.js', 'js/core/ai_engine.js', 'js/core/penalty.js', 'js/core/game.js']) {
            vm.runInContext(readProjectFile(rel), gCtx);
        }
        const pureGs = gCtx.initializeGame('PURE_3P');
        pureGs.phase = 'postMinute';
        const deckBeforeGuard = pureGs.hourDeck.length;
        gCtx.startRound(pureGs);
        assert.equal(pureGs.hourDeck.length, deckBeforeGuard, '[情境 22b] phase 非 idle 時 startRound 應拒絕重入');

        pureGs.gameRound = 1;
        pureGs.roundMarker = 5;
        pureGs.currentRoundAIChoices = null;
        pureGs.currentDrawnHourCards = [];
        pureGs.hourPickOrder = null;
        pureGs.players[0].isEjected = true;
        pureGs.players[1].isEjected = true;
        gCtx.endGameRound(pureGs);
        assert.equal(pureGs.phase, 'idle', '[情境 22b] endGameRound 準備下一局完成後必須將 phase 設回 idle');
        assert.equal(pureGs.gameRound, 2, '[情境 22b] 應推進至第 2 局');
        const deckBeforeR2 = pureGs.hourDeck.length;
        gCtx.startRound(pureGs);
        assert(pureGs.hourDeck.length < deckBeforeR2, '[情境 22b] 純競標換局後 startRound 應可正常開始第 2 局 R1');

        // 驗證 4P 時之惡開局棄牌等待不被 startRound 略過
        pureGs.phase = 'idle';
        pureGs.waitingSinPreRoundDiscard = true;
        const deckBeforeSin = pureGs.hourDeck.length;
        gCtx.startRound(pureGs);
        assert.equal(pureGs.hourDeck.length, deckBeforeSin, '[情境 22b] waitingSinPreRoundDiscard 期間 startRound 應阻擋');

        // (c) EffectQueue.whenIdle 追蹤佇列與視覺動畫 + Watchdog 逾時解除
        let fakeNow = 1000;
        let nextTid = 1;
        const fakeTimers = new Map();
        const fakeSetTimeout = (fn, ms) => {
            const id = nextTid++;
            fakeTimers.set(id, { id, fn, at: fakeNow + Math.max(0, ms || 0), interval: null });
            return id;
        };
        const fakeSetInterval = (fn, ms) => {
            const id = nextTid++;
            const step = Math.max(1, ms || 1);
            fakeTimers.set(id, { id, fn, at: fakeNow + step, interval: step });
            return id;
        };
        const fakeClearTimer = (id) => { fakeTimers.delete(id); };
        const advanceFakeClock = (deltaMs) => {
            const target = fakeNow + deltaMs;
            while (true) {
                let earliest = null;
                for (const t of fakeTimers.values()) {
                    if (t.at <= target && (!earliest || t.at < earliest.at || (t.at === earliest.at && t.id < earliest.id))) {
                        earliest = t;
                    }
                }
                if (!earliest) break;
                fakeNow = earliest.at;
                if (earliest.interval !== null) {
                    earliest.at += earliest.interval;
                } else {
                    fakeTimers.delete(earliest.id);
                }
                earliest.fn();
            }
            fakeNow = target;
        };
        const FakeDate = { now: () => fakeNow };

        const animWin = { UI_CONFIG: { SEQUENTIAL_EFFECTS: true, EFFECT_INTERVAL_MS: 100 } };
        animWin.window = animWin;
        const animCtx = vm.createContext({
            window: animWin,
            document: { getElementById: () => null },
            console,
            Date: FakeDate,
            setTimeout: fakeSetTimeout,
            clearTimeout: fakeClearTimer,
            setInterval: fakeSetInterval,
            clearInterval: fakeClearTimer
        });
        vm.runInContext(readProjectFile('js/ui/ui_animations.js'), animCtx);
        const eq = animWin.EffectQueue;

        let idleResult = null;
        eq.enqueue(() => {}, { delayAfter: 100 });
        const doneVis = eq.beginVisualEffect(5000);
        eq.whenIdle((res) => { idleResult = res; }, { maxWaitMs: 4000 });
        advanceFakeClock(150); // 佇列已空但視覺動畫未完成
        assert.equal(idleResult, null, '[情境 22c] 佇列雖空但視覺動畫仍在進行，whenIdle 不應提前觸發');
        doneVis();
        assert(idleResult && idleResult.timedOut === false, '[情境 22c] 視覺動畫完成後 whenIdle 應以 timedOut:false 觸發');

        // Watchdog 逾時解除
        let wdResult = null;
        eq.beginVisualEffect(99999);
        eq.whenIdle((res) => { wdResult = res; }, { maxWaitMs: 4000 });
        advanceFakeClock(3999);
        assert.equal(wdResult, null, '[情境 22c] Watchdog 未到 4000ms 前不應逾時');
        advanceFakeClock(1);
        assert(wdResult && wdResult.timedOut === true, '[情境 22c] Watchdog 到 4000ms 應安全解除等待並回報 timedOut:true');
        assert.equal(eq.activeVisualEffects.size, 0, '[情境 22c] Watchdog 逾時後應清除殘留視覺鎖');

        // 視覺兜底計時器隨 pause() 凍結，resume() 依剩餘毫秒釋放
        eq.beginVisualEffect(600);
        advanceFakeClock(200);
        eq.pause();
        advanceFakeClock(5000);
        assert.equal(eq.activeVisualEffects.size, 1, '[情境 22c] EffectQueue 暫停期間視覺兜底計時器不得提前釋放');
        eq.resume();
        advanceFakeClock(399);
        assert.equal(eq.activeVisualEffects.size, 1, '[情境 22c] EffectQueue 恢復後 399ms 尚未滿剩餘 400ms 不應釋放');
        advanceFakeClock(1);
        assert.equal(eq.activeVisualEffects.size, 0, '[情境 22c] EffectQueue 恢復後滿剩餘 400ms 應安全釋放視覺鎖');

        // (d) AutoNextRoundTimer 毫秒級排程、暫停恢復、戰報閱讀暫停與單一開局入口
        let startedRounds = 0;
        let readingBanner = false;
        let awayFlag = false;
        const timerBtnMock = { id: 'next-step-btn', disabled: false, textContent: '下一回合' };
        const timerWin = {
            UI_CONFIG: {
                AUTO_NEXT_ROUND_MODE: 'smooth',
                AUTO_NEXT_ROUND_PRESETS: {
                    smooth: { normalMs: 2000, majorMs: 2500 },
                    relaxed: { normalMs: 3500, majorMs: 5000 },
                    manual: { normalMs: null, majorMs: null }
                }
            },
            GAME_CONFIG: { tutorialMode: false },
            EffectQueue: eq,
            MajorEventBanner: { isReading: () => readingBanner },
            isPlayerAwayFromGame: () => awayFlag,
            getEffectiveHumanPlayerId: () => 'SM_1',
            hasActivePendingPrompt: () => false,
            startRound: () => { startedRounds++; },
            updateUI: noop
        };
        timerWin.window = timerWin;
        const timerDoc = {
            getElementById: (id) => (id === 'next-step-btn' ? timerBtnMock : null),
            addEventListener: noop
        };
        const timerCtx = vm.createContext({
            window: timerWin,
            document: timerDoc,
            console,
            Date: FakeDate,
            setTimeout: fakeSetTimeout,
            clearTimeout: fakeClearTimer,
            setInterval: fakeSetInterval,
            clearInterval: fakeClearTimer,
            appLogger: { log: noop, warn: noop, error: noop },
            updateUI: noop
        });
        vm.runInContext(readProjectFile('js/ui/ui_settlement.js'), timerCtx);
        const timer = timerWin.AutoNextRoundTimer;

        const makeTimerGs = (extra = {}) => Object.assign({
            isOnlineMatch: false,
            gameEnded: false,
            phase: 'idle',
            gameRound: 1,
            roundMarker: 2,
            turnHadEjection: false,
            turnHadEvolution: false
        }, extra);

        // 一般回合：2000ms
        const tgs1 = makeTimerGs();
        timerWin.globalGameState = tgs1;
        timer.start(tgs1);
        advanceFakeClock(1999);
        assert.equal(startedRounds, 0, '[情境 22d] smooth 一般回合 1999ms 不應提前推進');
        advanceFakeClock(1);
        assert.equal(startedRounds, 1, '[情境 22d] smooth 一般回合應於 2000ms 精準推進');

        // 重大事件回合：2500ms（含暫停保留剩餘毫秒與戰報閱讀暫停）
        startedRounds = 0;
        const tgs2 = makeTimerGs({ turnHadEjection: true });
        timerWin.globalGameState = tgs2;
        timer.start(tgs2);
        advanceFakeClock(1000);
        readingBanner = true;
        timer.syncReadingPause();
        advanceFakeClock(5000);
        assert.equal(startedRounds, 0, '[情境 22d] 懸停戰報欄閱讀時應暫停推進');
        readingBanner = false;
        timer.syncReadingPause();
        advanceFakeClock(1499);
        assert.equal(startedRounds, 0, '[情境 22d] 恢復後 1499ms 尚未滿剩餘 1500ms 不應推進');
        advanceFakeClock(1);
        assert.equal(startedRounds, 1, '[情境 22d] 重大事件恢復後應精準在剩餘 1500ms 處推進（總計 2500ms）');

        // manual 模式不自動推進
        startedRounds = 0;
        timerWin.UI_CONFIG.AUTO_NEXT_ROUND_MODE = 'manual';
        timer.start(makeTimerGs());
        advanceFakeClock(10000);
        assert.equal(startedRounds, 0, '[情境 22d] manual 模式絕不自動推進');
        timerWin.UI_CONFIG.AUTO_NEXT_ROUND_MODE = 'smooth';

        // 世代防重入：手動 stop() 後舊計時器絕不觸發
        startedRounds = 0;
        const tgs3 = makeTimerGs();
        timerWin.globalGameState = tgs3;
        timer.start(tgs3);
        advanceFakeClock(500);
        timer.stop();
        advanceFakeClock(5000);
        assert.equal(startedRounds, 0, '[情境 22d] stop() 後舊計時器必須失效');

        // 單一開局入口：教學指南模式第 1 局不搶跑，一般模式與第 2 局開局自動進 R1
        startedRounds = 0;
        timerWin.GAME_CONFIG.tutorialMode = true;
        const openTutGs = makeTimerGs({ gameRound: 1, roundMarker: 1, isInteractiveTutorial: false });
        timerWin.globalGameState = openTutGs;
        timer.scheduleOpeningStart(openTutGs, { source: 'init', delayMs: 350 });
        advanceFakeClock(1000);
        assert.equal(startedRounds, 0, '[情境 22d] 教學指南模式第 1 局開局不應搶先翻開 R1');

        const openR2Gs = makeTimerGs({ gameRound: 2, roundMarker: 1, isInteractiveTutorial: false });
        timerWin.globalGameState = openR2Gs;
        timer.scheduleOpeningStart(openR2Gs, { source: 'round_ready', delayMs: 350 });
        advanceFakeClock(349);
        assert.equal(startedRounds, 0, '[情境 22d] 換局開局排程 349ms 不應提前觸發');
        advanceFakeClock(1);
        assert.equal(startedRounds, 1, '[情境 22d] 換局準備完成後應於 350ms 自動進入新局 R1');

        startedRounds = 0;
        timerWin.GAME_CONFIG.tutorialMode = false;
        const openNormGs = makeTimerGs({ gameRound: 1, roundMarker: 1, isInteractiveTutorial: false });
        timerWin.globalGameState = openNormGs;
        timer.scheduleOpeningStart(openNormGs, { source: 'init', delayMs: 350 });
        advanceFakeClock(350);
        assert.equal(startedRounds, 1, '[情境 22d] 一般遊戲模式開局應於 350ms 自動進入 R1');

        // 開局排程期間暫停／恢復（不得遺失開局排程）
        startedRounds = 0;
        const openPauseGs = makeTimerGs({ gameRound: 1, roundMarker: 1, isInteractiveTutorial: false });
        timerWin.globalGameState = openPauseGs;
        timer.scheduleOpeningStart(openPauseGs, { source: 'init', delayMs: 350 });
        advanceFakeClock(150);
        readingBanner = true;
        timer.syncReadingPause();
        advanceFakeClock(5000);
        assert.equal(startedRounds, 0, '[情境 22d] 開局等待期間進入戰報閱讀應暫停進入 R1');
        readingBanner = false;
        timer.syncReadingPause();
        advanceFakeClock(199);
        assert.equal(startedRounds, 0, '[情境 22d] 開局恢復後 199ms 尚未滿剩餘 200ms 不應啟動 R1');
        advanceFakeClock(1);
        assert.equal(startedRounds, 1, '[情境 22d] 開局恢復後應於剩餘 200ms 精準啟動 R1');

        // GameOpeningCoordinator 單一開局責任點驗證
        startedRounds = 0;
        timerWin.ModernIntro = { state: 'SWINGING' };
        const coord = timerWin.GameOpeningCoordinator;
        assert(coord && typeof coord.notify === 'function', '[情境 22d] 應匯出 GameOpeningCoordinator.notify');
        const coordGs = makeTimerGs({ gameRound: 1, roundMarker: 1, isInteractiveTutorial: false });
        timerWin.globalGameState = coordGs;
        assert.equal(coord.notify('initialized', coordGs), false, '[情境 22d] 開場動畫進行中 notify(initialized) 不應立即排程');
        advanceFakeClock(1000);
        assert.equal(startedRounds, 0, '[情境 22d] 開場動畫未結束前不得偷跑 R1');
        timerWin.ModernIntro.state = 'DONE';
        assert.equal(coord.notify('intro_closed', coordGs), true, '[情境 22d] 開場動畫退場後 notify(intro_closed) 應由協調器統一排程');
        advanceFakeClock(449);
        assert.equal(startedRounds, 0, '[情境 22d] intro_closed 排程 449ms 不應提前觸發');
        advanceFakeClock(1);
        assert.equal(startedRounds, 1, '[情境 22d] intro_closed 應於 450ms 恰好啟動 R1 一次');

        // 確認外部模組不得再繞過 GameOpeningCoordinator 直接呼叫 scheduleOpeningStart
        for (const rel of ['js/core/game.js', 'js/ui/ui.js', 'js/modern/modern_intro.js', 'js/ui/dev_mode_picker.js', 'js/ui/tutorial_mode.js']) {
            const src = readProjectFile(rel);
            assert(!src.includes('scheduleOpeningStart('), `[情境 22d] ${rel} 不得直接呼叫 scheduleOpeningStart，應統一經由 GameOpeningCoordinator.notify`);
        }
    }

    // 情境 23：第二階段（單一 PixiJS 入口）— 觀戰四態／阻擋分類、EffectQueue、三排程、快進狀態機、比牌外部時序與設定頁
    {
        // --- 23a: getHumanSpectatorStatus & getFastForwardBlockReason ---
        const cfgWin = { GAME_CONFIG: { enableAbilities: true, defaultHumanId: 'SM_1' }, UI_CONFIG: {}, GAME_DATA: {} };
        const cfgCtx = { window: cfgWin, console, Math, Number, Array, Object, String, Boolean };
        cfgCtx.GAME_CONFIG = cfgWin.GAME_CONFIG;
        cfgCtx.UI_CONFIG = cfgWin.UI_CONFIG;
        cfgCtx.GAME_DATA = cfgWin.GAME_DATA;
        vm.createContext(cfgCtx);
        vm.runInContext(readProjectFile('js/core/config.js'), cfgCtx);

        assert.equal(cfgWin.UI_CONFIG.SPECTATOR_AUTO_NEXT_MS, 900, '[情境 23a] SPECTATOR_AUTO_NEXT_MS 應為 900');
        assert.equal(cfgWin.UI_CONFIG.MINUTE_CLASH_TIMING.normal.tailSec, 2.0, '[情境 23a] 一般比牌尾段應為 2.0s');
        assert.equal(cfgWin.UI_CONFIG.MINUTE_CLASH_TIMING.normal.watchdogMs, 8500, '[情境 23a] 一般比牌 Watchdog 應為 8500ms');
        assert.equal(cfgWin.UI_CONFIG.MINUTE_CLASH_TIMING.spectator.tailSec, 0.8, '[情境 23a] 觀戰比牌尾段應為 0.8s');
        assert.equal(cfgWin.UI_CONFIG.MINUTE_CLASH_TIMING.spectator.watchdogMs, 7500, '[情境 23a] 觀戰比牌 Watchdog 應為 7500ms');

        const mkGs = (overrides, players) => Object.assign({
            gameMode: '5P',
            gameRound: 1,
            roundMarker: 2,
            phase: 'idle',
            gameEnded: false,
            endGameFinalized: false,
            isOnlineMatch: false,
            hourDeck: [{ number: 5, ageGroup: '少年', isPrecious: false }],
            currentRoundAIChoices: null,
            currentDrawnHourCards: [],
            hourPickOrder: [],
            waitingHourChoice: false,
            waitingHourChoicePlayerId: null,
            isPlayingMinuteClash: false,
            players: players || [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: false, hand: [], mana: 0, d6Die: 0 }]
        }, overrides || {});

        // 終局 / 無效狀態
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({ gameEnded: true }), 'SM_1').status, 'ended', '[情境 23a] 終局應回傳 ended');
        assert.equal(cfgWin.getFastForwardBlockReason(mkGs({ gameEnded: true }), 'SM_1').category, 'terminal', '[情境 23a] 終局阻擋分類應為 terminal');
        assert.equal(cfgWin.getHumanSpectatorStatus(null, 'SM_1').status, 'invalid', '[情境 23a] null 狀態應回傳 invalid');
        assert.equal(cfgWin.getFastForwardBlockReason(mkGs({ isOnlineMatch: true }), 'SM_1').category, 'invalid_state', '[情境 23a] 連線對局應回傳 invalid_state');
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({}, [{ id: 'OTHER', type: '時魔', roleCard: '時針', hand: [], isEjected: false }]), 'SM_1').status, 'invalid', '[情境 23a] 缺少人類應回傳 invalid');

        // 被吞噬 + 殘留過期旗標 vs 僅殘留 ID
        const ejectedGs = mkGs({}, [{ id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: true, hand: [{ value: 10 }], mana: 3 }]);
        assert.equal(cfgWin.getHumanSpectatorStatus(ejectedGs, 'SM_1').status, 'ejected', '[情境 23a] 被吞噬應回傳 ejected');
        assert.equal(cfgWin.getFastForwardBlockReason(ejectedGs, 'SM_1'), null, '[情境 23a] 乾淨被吞噬玩家應可快進');
        const staleIdOnlyGs = mkGs({ waitingHourChoice: false, waitingHourChoicePlayerId: 'SM_1' }, [{ id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: true, hand: [], mana: 0 }]);
        assert.equal(cfgWin.getFastForwardBlockReason(staleIdOnlyGs, 'SM_1'), null, '[情境 23a] 僅殘留過期 playerId (boolean=false) 不應阻擋');
        const staleBoolGs = mkGs({ waitingHourChoice: true, waitingHourChoicePlayerId: 'SM_1' }, [{ id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: true, hand: [], mana: 0 }]);
        const staleBlock = cfgWin.getFastForwardBlockReason(staleBoolGs, 'SM_1');
        assert(staleBlock && staleBlock.category === 'invalid_state' && staleBlock.code === 'stale_prompt_for_ejected_human', '[情境 23a] 已吞噬且布林待決旗標為 true 應回傳 invalid_state (stale_prompt_for_ejected_human)');

        // 核心忙碌 (非 human_input)
        const coreBusyGs = mkGs({ phase: 'postMinute', isPlayingMinuteClash: true }, [{ id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: true, hand: [], mana: 0 }]);
        assert.equal(cfgWin.getFastForwardBlockReason(coreBusyGs, 'SM_1').category, 'core_busy', '[情境 23a] 比牌中應歸類為 core_busy');
        const aiPickGs = mkGs({ hourPickOrder: [{ playerId: 'SM_2' }], waitingHourChoice: false }, [{ id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: true, hand: [], mana: 0 }]);
        assert.equal(cfgWin.getFastForwardBlockReason(aiPickGs, 'SM_1').category, 'core_busy', '[情境 23a] AI 挑小時卡應歸類為 core_busy 而非 human_input');

        // 7 類角色 0 手牌資格表
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({ gameMode: 'PURE_3P' }, [{ id: 'P1', type: 'pure', roleCard: 'pure', isEjected: false, hand: [], mana: 0 }]), 'P1').status, 'no_actions_left', '[情境 23a] 純競標 0 手牌應為 no_actions_left');
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({}, [{ id: 'SM_1', type: '時魔', roleCard: '分針', isEjected: false, hand: [], mana: 5 }]), 'SM_1').status, 'no_actions_left', '[情境 23a] 分針 0 手牌即使有 MP 亦為 no_actions_left');
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({}, [{ id: 'SM_1', type: '時魔', roleCard: '秒針', isEjected: false, hand: [], mana: 5 }]), 'SM_1').status, 'no_actions_left', '[情境 23a] 秒針 0 手牌即使有 MP 亦為 no_actions_left');
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({}, [{ id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: false, hand: [], mana: 1 }]), 'SM_1').status, 'active_without_hand', '[情境 23a] 時針 0 手牌但有 MP+牌庫應保守回傳 active_without_hand');
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({ hourDeck: [] }, [{ id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: false, hand: [], mana: 3 }]), 'SM_1').status, 'no_actions_left', '[情境 23a] 時針 0 手牌且牌庫空應回傳 no_actions_left');
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({}, [{ id: 'sin', type: '時之惡', roleCard: '時之惡', isEjected: false, hand: [], mana: 4 }]), 'sin').status, 'no_actions_left', '[情境 23a] 時之惡 0 手牌於現行引擎不會暫停，應為 no_actions_left');
        // 受詛者守護不受 enableAbilities 限制
        cfgWin.GAME_CONFIG.enableAbilities = false;
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({}, [
            { id: 'SCZ', type: '受詛者', roleCard: '受詛者', isEjected: false, hand: [], mana: 0, d6Die: 2 },
            { id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: false, hand: [] }
        ]), 'SCZ').status, 'active_without_hand', '[情境 23a] 受詛者即使關閉異能，只要有護盾與存活時魔仍為 active_without_hand');
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({}, [
            { id: 'SCZ', type: '受詛者', roleCard: '受詛者', isEjected: false, hand: [], mana: 0, d6Die: 0 },
            { id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: false, hand: [] }
        ]), 'SCZ').status, 'no_actions_left', '[情境 23a] 受詛者無護盾 0 手牌應為 no_actions_left');
        cfgWin.GAME_CONFIG.enableAbilities = true;
        // 天使 0 手牌
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({ gameMode: '5P_ANGEL' }, [
            { id: 'ANGEL', type: '天使', roleCard: '天使', angelAwakening: null, isEjected: false, hand: [], mana: 1, currentClockPosition: 3 },
            { id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: false, hand: [] }
        ]), 'ANGEL').status, 'active_without_hand', '[情境 23a] 天使在鐘面有 MP>=1 且有隊友應為 active_without_hand');
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({ gameMode: '5P_ANGEL' }, [
            { id: 'ANGEL', type: '天使', roleCard: '天使', angelAwakening: null, isEjected: false, hand: [], mana: 0, currentClockPosition: 3 },
            { id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: false, hand: [] }
        ]), 'ANGEL').status, 'no_actions_left', '[情境 23a] 天使 MP=0 且 0 手牌應為 no_actions_left');
        // 資料殘缺保守回傳
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({}, [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: false, hand: 'bad' }]), 'SM_1').status, 'active_without_hand', '[情境 23a] hand 非陣列應保守回傳 active_without_hand');
        assert.equal(cfgWin.getHumanSpectatorStatus(mkGs({ hourDeck: null }, [{ id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: false, hand: [], mana: 2 }]), 'SM_1').status, 'active_without_hand', '[情境 23a] hourDeck 異常應保守回傳 active_without_hand');

        // --- 23b: EffectQueue scheduleVisualTimer / cancelVisualEffects / whenIdle 5 路 / clear / 比牌外部時序 ---
        let eqClock = 0;
        let eqSeq = 1;
        const eqTimers = new Map();
        const eqSetTimeout = (fn, ms) => {
            const id = eqSeq++;
            eqTimers.set(id, { id, fn, at: eqClock + Math.max(0, ms || 0) });
            return id;
        };
        const eqClearTimeout = (id) => eqTimers.delete(id);
        const eqAdvance = (ms) => {
            const target = eqClock + ms;
            let guard = 0;
            while (guard++ < 500) {
                let next = null;
                for (const t of eqTimers.values()) {
                    if (t.at <= target && (!next || t.at < next.at || (t.at === next.at && t.id < next.id))) next = t;
                }
                if (!next) break;
                eqClock = next.at;
                eqTimers.delete(next.id);
                next.fn();
            }
            eqClock = target;
        };
        const eqWin = {
            UI_CONFIG: { SEQUENTIAL_EFFECTS: true, EFFECT_INTERVAL_MS: 200, MINUTE_CLASH_TIMING: cfgWin.UI_CONFIG.MINUTE_CLASH_TIMING },
            GAME_DATA: {},
            addEventListener() {},
            removeEventListener() {}
        };
        const eqCtx = {
            window: eqWin,
            document: { getElementById: () => null, createElement: () => ({ classList: { add() {}, remove() {}, toggle() {} }, style: {}, appendChild() {} }) },
            Date: { now: () => eqClock },
            setTimeout: eqSetTimeout,
            clearTimeout: eqClearTimeout,
            console, Math, Number, Array, Object, Set, Map, String, Boolean
        };
        eqCtx.ROLE_COLORS = {};
        vm.createContext(eqCtx);
        vm.runInContext(readProjectFile('js/ui/ui_animations.js'), eqCtx);

        // scheduleVisualTimer 暫停與恢復
        let visFired = 0;
        const doneVis = eqWin.EffectQueue.beginVisualEffect(1000);
        eqWin.EffectQueue.scheduleVisualTimer(() => { visFired++; doneVis(); }, 400);
        eqAdvance(150);
        eqWin.EffectQueue.pause();
        eqAdvance(2000);
        assert.equal(visFired, 0, '[情境 23b] 暫停期間 scheduleVisualTimer 不應觸發');
        assert.equal(eqWin.EffectQueue.activeVisualEffects.size, 1, '[情境 23b] 暫停期間視覺鎖不應提前釋放');
        eqWin.EffectQueue.resume();
        eqAdvance(240);
        assert.equal(visFired, 0, '[情境 23b] 恢復後未滿剩餘 250ms 不應提前觸發');
        eqAdvance(20);
        assert.equal(visFired, 1, '[情境 23b] 恢復後應於剩餘時間觸發並釋放視覺鎖');
        assert.equal(eqWin.EffectQueue.activeVisualEffects.size, 0, '[情境 23b] 觸發後應清除視覺鎖');

        // cancelVisualEffects 保留 flow 項目並解除等待者
        let flowRan = 0;
        let idleCb = 0;
        eqWin.EffectQueue.enqueue(() => { flowRan++; }, { category: 'flow', delayAfter: 100 });
        eqWin.EffectQueue.enqueue(() => { assert.fail('純視覺項目應已被取消'); }, { category: 'visual', delayAfter: 500 });
        eqWin.EffectQueue.whenIdle(() => { idleCb++; }, { maxWaitMs: 3000 });
        eqAdvance(10);
        eqWin.EffectQueue.cancelVisualEffects('test');
        eqAdvance(200);
        assert.equal(flowRan, 1, '[情境 23b] cancelVisualEffects 應保留 category=flow 項目');
        assert.equal(idleCb, 1, '[情境 23b] cancelVisualEffects 後 flow 完成應正常喚醒 whenIdle');

        // clear() 確定性觸發 onCancel 且不重複執行 cb
        let clearCb = 0;
        let clearCancelled = 0;
        eqWin.EffectQueue.beginVisualEffect(2000);
        eqWin.EffectQueue.whenIdle(() => { clearCb++; }, { maxWaitMs: 3000, onCancel: () => { clearCancelled++; } });
        eqAdvance(10);
        eqWin.EffectQueue.clear('reset');
        eqAdvance(4000);
        assert.equal(clearCb, 0, '[情境 23b] clear 後不得再執行 whenIdle callback');
        assert.equal(clearCancelled, 1, '[情境 23b] clear 應恰好觸發一次 onCancel');

        // Phase 2.5：cancelVisualEffects() 與 clear() 移除未執行項目時應呼叫 item.onCancel，不呼叫 item.onComplete
        let dropVisCompleted = 0;
        let dropVisCancelReason = null;
        let keepFlowCompleted = 0;
        eqWin.EffectQueue.enqueue(() => {}, { category: 'flow', delayAfter: 200, onComplete: () => { keepFlowCompleted++; } });
        eqWin.EffectQueue.enqueue(() => {}, {
            category: 'visual',
            delayAfter: 200,
            onComplete: () => { dropVisCompleted++; },
            onCancel: (r) => { dropVisCancelReason = r; }
        });
        eqWin.EffectQueue.cancelVisualEffects('ff_cut');
        assert.equal(dropVisCancelReason, 'ff_cut', '[情境 23b] cancelVisualEffects 應傳遞 reason 呼叫被移除項目之 onCancel');
        assert.equal(dropVisCompleted, 0, '[情境 23b] cancelVisualEffects 不應呼叫被移除項目之 onComplete');
        eqAdvance(300);
        assert.equal(keepFlowCompleted, 1, '[情境 23b] flow 項目應照常完成');

        let clearItemCompleted = 0;
        let clearItemCancelReason = null;
        eqWin.EffectQueue.pause();
        eqWin.EffectQueue.enqueue(() => {}, {
            category: 'flow',
            delayAfter: 100,
            onComplete: () => { clearItemCompleted++; },
            onCancel: (r) => { clearItemCancelReason = r; }
        });
        eqWin.EffectQueue.clear('hard_reset');
        assert.equal(clearItemCancelReason, 'hard_reset', '[情境 23b] clear 應傳遞 reason 呼叫未執行項目之 onCancel');
        assert.equal(clearItemCompleted, 0, '[情境 23b] clear 不應呼叫未執行項目之 onComplete');

        // playMinuteClashAnimation 無 overlay 時單次完成
        let clashDoneCount = 0;
        eqWin.playMinuteClashAnimation(mkGs(), [], [], () => { clashDoneCount++; }, { stageEndSec: 4.25, tailSec: 0.8, watchdogMs: 7500 });
        assert.equal(clashDoneCount, 1, '[情境 23b] 比牌無 overlay 時應恰好回呼一次 onComplete');

        // --- 23c/d/e: AutoNextRoundTimer 三排程、模式切換剩餘時間、startRound 兩段式與快進狀態機 ---
        let p2Clock = 0;
        let p2Seq = 1;
        const p2Timeouts = new Map();
        const p2Intervals = new Map();
        const p2SetTimeout = (fn, ms) => { const id = p2Seq++; p2Timeouts.set(id, { id, fn, at: p2Clock + Math.max(0, ms || 0) }); return id; };
        const p2ClearTimeout = (id) => p2Timeouts.delete(id);
        const p2SetInterval = (fn, ms) => { const id = p2Seq++; p2Intervals.set(id, { id, fn, every: Math.max(10, ms || 10), next: p2Clock + Math.max(10, ms || 10) }); return id; };
        const p2ClearInterval = (id) => p2Intervals.delete(id);
        const p2Advance = (ms) => {
            const target = p2Clock + ms;
            let guard = 0;
            while (guard++ < 1000) {
                let best = null;
                for (const t of p2Timeouts.values()) {
                    if (t.at <= target && (!best || t.at < best.at)) best = { kind: 'to', obj: t, at: t.at };
                }
                for (const iv of p2Intervals.values()) {
                    if (iv.next <= target && (!best || iv.next < best.at)) best = { kind: 'iv', obj: iv, at: iv.next };
                }
                if (!best) break;
                p2Clock = best.at;
                if (best.kind === 'to') {
                    p2Timeouts.delete(best.obj.id);
                    best.obj.fn();
                } else {
                    best.obj.next += best.obj.every;
                    best.obj.fn();
                }
            }
            p2Clock = target;
        };

        let p2Starts = 0;
        let p2ModeGs = null;
        let p2BannerReading = false;
        const p2NextBtn = { disabled: false, textContent: '下一回合' };
        const p2Win = {
            GAME_CONFIG: { enableAbilities: true, tutorialMode: false, defaultHumanId: 'SM_1' },
            UI_CONFIG: {
                AUTO_NEXT_ROUND_MODE: 'smooth',
                AUTO_NEXT_ROUND_PRESETS: { smooth: { normalMs: 2000, majorMs: 2500 }, relaxed: { normalMs: 3500, majorMs: 5000 }, manual: { normalMs: null, majorMs: null } },
                SPECTATOR_AUTO_NEXT_MS: 900,
                MINUTE_CLASH_TIMING: cfgWin.UI_CONFIG.MINUTE_CLASH_TIMING
            },
            GAME_DATA: {},
            MajorEventBanner: { isReading: () => p2BannerReading },
            ModernIntro: { state: 'DONE' },
            EffectQueue: {
                isFullyIdle: () => true,
                whenIdle: (cb) => { cb({ timedOut: false, cancelled: false }); return () => {}; },
                cancelVisualEffects: () => {}
            },
            getHumanSpectatorStatus: cfgWin.getHumanSpectatorStatus,
            getFastForwardBlockReason: cfgWin.getFastForwardBlockReason,
            hasActivePendingPrompt: cfgWin.hasActivePendingPrompt,
            getEffectiveHumanPlayerId: () => 'SM_1',
            startRound: (gs) => {
                p2Starts++;
                if (typeof p2Win._onStartRoundHook === 'function') p2Win._onStartRoundHook(gs);
            },
            updateUI: () => {},
            _onStartRoundHook: null
        };
        const p2Ctx = {
            window: p2Win,
            document: { addEventListener() {}, getElementById: (id) => id === 'next-step-btn' ? p2NextBtn : null },
            Date: { now: () => p2Clock },
            setTimeout: p2SetTimeout,
            clearTimeout: p2ClearTimeout,
            setInterval: p2SetInterval,
            clearInterval: p2ClearInterval,
            console, Math, Number, Array, Object, Set, Map, String, Boolean,
            appLogger: { log() {} }
        };
        vm.createContext(p2Ctx);
        vm.runInContext(readProjectFile('js/ui/ui_settlement.js'), p2Ctx);
        const t2 = p2Win.AutoNextRoundTimer;

        // smooth (2000/2500), relaxed (3500/5000), manual (不推進但保留 opening), spectator (900ms)
        p2ModeGs = mkGs({ roundMarker: 2, phase: 'idle', turnHadEjection: false, turnHadEvolution: false }, [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: false, hand: [{ value: 5 }] }]);
        p2Win.globalGameState = p2ModeGs;
        t2.start(p2ModeGs);
        p2Advance(1999);
        assert.equal(p2Starts, 0, '[情境 23c] smooth 一般回合 1999ms 不應推進');
        p2Advance(1);
        assert.equal(p2Starts, 1, '[情境 23c] smooth 一般回合 2000ms 應推進');

        // relaxed -> smooth 剩餘時間上限收斂；smooth -> relaxed 保留已經過時間
        p2Starts = 0;
        p2Win.UI_CONFIG.AUTO_NEXT_ROUND_MODE = 'relaxed';
        t2.start(p2ModeGs);
        p2Advance(500); // 剩 3000ms
        t2.applyModeChange('smooth', p2ModeGs); // 上限 2000ms -> 收斂為 <= 2000ms
        assert(t2.remainingMs <= 2000, `[情境 23c] relaxed->smooth 剩餘時間應收斂至 <=2000ms，實為 ${t2.remainingMs}`);
        p2Advance(500); // 已經過 500ms，剩 1500ms
        t2.applyModeChange('relaxed', p2ModeGs); // newTotal 3500 - elapsed 500 = 3000ms
        assert(t2.remainingMs >= 2950 && t2.remainingMs <= 3050, `[情境 23c] smooth->relaxed 應保留已經過時間(~3000ms)，實為 ${t2.remainingMs}`);
        t2.applyModeChange('manual', p2ModeGs);
        assert.equal(t2.isCountdownActive, false, '[情境 23c] 切至 manual 應停止 roundEnd 倒數');

        // manual 不會取消合法 openingStart
        p2Starts = 0;
        const openManualGs = mkGs({ gameRound: 1, roundMarker: 1, phase: 'idle' }, [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: false, hand: [{ value: 5 }] }]);
        p2Win.globalGameState = openManualGs;
        t2.scheduleOpeningStart(openManualGs, { delayMs: 350 });
        t2.applyModeChange('manual', openManualGs);
        p2Advance(400);
        assert.equal(p2Starts, 1, '[情境 23c] manual 絕不可取消合法 openingStart');

        // 確認觀戰：非 manual 900ms，manual 永不推進
        p2Starts = 0;
        const specGs = mkGs({ roundMarker: 3, phase: 'idle' }, [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: true, hand: [] }]);
        p2Win.globalGameState = specGs;
        p2Win.UI_CONFIG.AUTO_NEXT_ROUND_MODE = 'relaxed';
        t2.start(specGs);
        p2Advance(899);
        assert.equal(p2Starts, 0, '[情境 23c] 確認觀戰 899ms 不應提前推進');
        p2Advance(1);
        assert.equal(p2Starts, 1, '[情境 23c] 確認觀戰非 manual 應於 900ms 推進');

        p2Starts = 0;
        p2Win.UI_CONFIG.AUTO_NEXT_ROUND_MODE = 'manual';
        t2.start(specGs);
        p2Advance(5000);
        assert.equal(p2Starts, 0, '[情境 23c] manual 下觀戰亦不得自動推進');

        // Phase 2.5：isWaitingEffects === true 期間切換 smooth <-> relaxed，特效結束後依新模式時長倒數
        p2Starts = 0;
        p2Win.globalGameState = p2ModeGs;
        let pendingWhenIdleCb = null;
        const origWhenIdle = p2Win.EffectQueue.whenIdle;
        p2Win.EffectQueue.whenIdle = (cb) => { pendingWhenIdleCb = cb; return () => { pendingWhenIdleCb = null; }; };
        p2Win.UI_CONFIG.AUTO_NEXT_ROUND_MODE = 'relaxed';
        t2.start(p2ModeGs);
        assert.equal(t2.isWaitingEffects, true, '[情境 23c] 應處於 isWaitingEffects 狀態');
        t2.applyModeChange('smooth', p2ModeGs);
        assert.equal(t2.totalMs, 2000, '[情境 23c] 等待特效期間 relaxed->smooth 應更新 totalMs 為 2000');
        assert.equal(t2.remainingMs, 2000, '[情境 23c] 等待特效期間 relaxed->smooth 應更新 remainingMs 為 2000');
        t2.applyModeChange('relaxed', p2ModeGs);
        assert.equal(t2.totalMs, 3500, '[情境 23c] 等待特效期間 smooth->relaxed 應更新 totalMs 為 3500');
        assert.equal(t2.remainingMs, 3500, '[情境 23c] 等待特效期間 smooth->relaxed 應更新 remainingMs 為 3500');
        pendingWhenIdleCb({ timedOut: false, cancelled: false });
        p2Advance(2500);
        assert.equal(p2Starts, 0, '[情境 23c] 切換為 relaxed 後 2500ms 不應提前推進');
        p2Advance(1000);
        assert.equal(p2Starts, 1, '[情境 23c] 切換為 relaxed 後應於 3500ms 推進');
        p2Win.EffectQueue.whenIdle = origWhenIdle;

        // 23e: 快進至局末 completed、使用者取消 cancelled、安全步數上限 blocked、終局 ended、閱讀暫停保留
        p2Starts = 0;
        const ffGs = mkGs({ gameRound: 1, roundMarker: 10, phase: 'idle' }, [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: true, hand: [] }]);
        p2Win.globalGameState = ffGs;
        p2Win._onStartRoundHook = (gs) => {
            t2.onRoundStarting(gs); // 驗證 onRoundStarting 不會取消快進
            gs.phase = 'postMinute';
            p2SetTimeout(() => {
                gs.roundMarker++;
                gs.phase = 'idle';
                if (gs.roundMarker > 12) t2.onRoundEnded(gs);
                else t2.onTurnCompleted(gs);
            }, 10);
        };
        assert.equal(t2.startFastForward(ffGs), true, '[情境 23e] 被吞噬應成功啟動快進');
        p2Advance(200);
        assert.equal(t2.isFastForwardActive(), false, '[情境 23e] 抵達局末後快進應自動結束');
        assert.equal(t2.getFastForwardState().status, 'completed', '[情境 23e] 正常抵達局末狀態應為 completed');
        assert.equal(p2Starts, 3, '[情境 23e] 第 10~12 回合應恰好執行 3 次 startRound');

        // 使用者取消
        const ffCancelGs = mkGs({ gameRound: 1, roundMarker: 5, phase: 'idle' }, [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: true, hand: [] }]);
        p2Win.globalGameState = ffCancelGs;
        p2Win._onStartRoundHook = (gs) => { t2.onRoundStarting(gs); gs.phase = 'postMinute'; };
        t2.startFastForward(ffCancelGs);
        assert.equal(t2.cancelFastForward(ffCancelGs, { reason: 'user_cancel', finalStatus: 'cancelled' }), true);
        assert.equal(t2.getFastForwardState().status, 'cancelled', '[情境 23e] 使用者取消應設為 cancelled');

        // 安全步數上限原子設為 blocked（絕非先 cancelled 再 blocked）
        const ffLimitGs = mkGs({ gameRound: 1, roundMarker: 12, phase: 'idle' }, [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: true, hand: [] }]);
        p2Win.globalGameState = ffLimitGs;
        p2Win._onStartRoundHook = (gs) => {
            t2.onRoundStarting(gs);
            p2SetTimeout(() => { gs.phase = 'idle'; t2.onTurnCompleted(gs); }, 5);
        };
        t2.startFastForward(ffLimitGs);
        p2Advance(200);
        assert.equal(t2.getFastForwardState().status, 'blocked', '[情境 23e] 安全步數上限應原子設為 blocked');
        assert.equal(t2.getFastForwardState().blockReason, 'safety_step_limit', '[情境 23e] blockReason 應為 safety_step_limit');

        // 終局設為 ended
        const ffEndGs = mkGs({ gameRound: 1, roundMarker: 5, phase: 'idle' }, [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: true, hand: [] }]);
        p2Win.globalGameState = ffEndGs;
        p2Win._onStartRoundHook = (gs) => { t2.onRoundStarting(gs); gs.phase = 'postMinute'; };
        t2.startFastForward(ffEndGs);
        t2.onGameEnded(ffEndGs);
        assert.equal(t2.getFastForwardState().status, 'ended', '[情境 23e] 終局應設為 ended');

        // 閱讀暫停保留快進，結束閱讀後恢復
        const ffPauseGs = mkGs({ gameRound: 1, roundMarker: 11, phase: 'idle' }, [{ id: 'SM_1', type: '時魔', roleCard: '時魔幼體 1', isEjected: true, hand: [] }]);
        p2Win.globalGameState = ffPauseGs;
        p2Win._onStartRoundHook = (gs) => { t2.onRoundStarting(gs); gs.roundMarker++; t2.onRoundEnded(gs); };
        p2BannerReading = true;
        t2.startFastForward(ffPauseGs);
        p2Advance(500);
        assert.equal(t2.isFastForwardActive(), true, '[情境 23e] 閱讀戰報暫停時應保留快進 active');
        assert.equal(t2.getFastForwardState().paused, true, '[情境 23e] 閱讀戰報期間 fastForward.paused 應為 true');
        p2BannerReading = false;
        t2.syncReadingPause();
        p2Advance(100);
        assert.equal(t2.getFastForwardState().status, 'completed', '[情境 23e] 恢復後應繼續完成至局末');

        // --- 23d: 靜態確認 game.js startRound 兩段式（防呆先於 onRoundStarting）與核心通知點 ---
        const gameSrc23 = readProjectFile('js/core/game.js');
        const srBody = gameSrc23.slice(gameSrc23.indexOf('function startRound(gameState)'), gameSrc23.indexOf('function maybeTriggerSinPreRoundDiscard'));
        assert(srBody.indexOf('if (hasPending)') < srBody.indexOf('onRoundStarting'), '[情境 23d] startRound() 必須在通過 hasPending 防呆後才呼叫 onRoundStarting');
        assert(!srBody.includes('onRoundStarting?.(gameState) ??'), '[情境 23d] startRound() 不得使用錯誤的 ?? fallback');
        assert(gameSrc23.includes('onTurnCompleted'), '[情境 23d] moveRoundMarker() 應呼叫 onTurnCompleted');
        assert(gameSrc23.includes('onRoundEnded'), '[情境 23d] endGameRound() 應呼叫 onRoundEnded');
        assert(gameSrc23.includes('onGameEnded'), '[情境 23d] endGame() 應呼叫 onGameEnded');
        assert(gameSrc23.includes('completeMinuteClashPhase'), '[情境 23d] 比牌流程應分離出 completeMinuteClashPhase');

        // --- 23f: index.html 三模式 Radio、快進按鈕（零行內 style）與 localStorage 異常降級 ---
        const idxHtml23 = readProjectFile('index.html');
        for (const val of ['smooth', 'relaxed', 'manual']) {
            assert(new RegExp(`name=["']auto-next-mode["'][^>]*value=["']${val}["']`).test(idxHtml23), `[情境 23f] index.html 缺少 auto-next-mode=${val} Radio`);
        }
        const ffBtnTag = idxHtml23.match(/<button\s+[^>]*id=["']fast-forward-round-btn["'][^>]*>/i);
        assert(ffBtnTag && !/\bstyle\s*=/i.test(ffBtnTag[0]), '[情境 23f] #fast-forward-round-btn 存在且不可寫死行內 style');

        // localStorage 無效值回退 smooth + setItem 拋錯仍能切換
        const listeners23 = [];
        const radios23 = ['smooth', 'relaxed', 'manual'].map(value => ({
            value, checked: false, _autoNextBound: false,
            addEventListener(ev, fn) { if (ev === 'change') listeners23.push({ value, fn, el: this }); }
        }));
        let appliedModes23 = [];
        const setWin23 = {
            GAME_CONFIG: { tutorialMode: false },
            UI_CONFIG: { AUTO_NEXT_ROUND_MODE: 'relaxed' },
            AutoNextRoundTimer: { applyModeChange: (m) => appliedModes23.push(m) }
        };
        const setCtx23 = {
            window: setWin23,
            document: {
                body: { classList: { toggle() {}, add() {}, remove() {} } },
                getElementById: () => null,
                querySelectorAll: (sel) => sel === 'input[name="auto-next-mode"]' ? radios23 : [],
                querySelector: () => null,
                addEventListener() {}
            },
            localStorage: {
                getItem: (k) => k === 'eaten_auto_next_round_mode' ? 'bogus_value' : null,
                setItem: () => { throw new Error('quota exceeded'); }
            },
            appLogger: { log() {} },
            console, Math, Number, Array, Object, String, Boolean
        };
        vm.createContext(setCtx23);
        vm.runInContext(readProjectFile('js/ui/ui_settings.js'), setCtx23);
        setWin23.initSettingsPanel();
        assert.equal(setWin23.UI_CONFIG.AUTO_NEXT_ROUND_MODE, 'smooth', '[情境 23f] localStorage 無效值應回退 smooth');
        const manualItem = listeners23.find(x => x.value === 'manual');
        manualItem.el.checked = true;
        manualItem.fn({ target: manualItem.el });
        assert.equal(setWin23.UI_CONFIG.AUTO_NEXT_ROUND_MODE, 'manual', '[情境 23f] localStorage.setItem 失敗時頁內仍應切換模式');
        assert.equal(appliedModes23[appliedModes23.length - 1], 'manual', '[情境 23f] 切換模式應通知 AutoNextRoundTimer.applyModeChange');
    }

    // 情境 24：單一 PixiJS 入口就緒時，renderClockFace／renderDrawnHourCards 短路略過隱藏 DOM 重建，首輪清完後 O(1) 返回，無 Board 時仍相容
    {
        let blurCalls24 = 0;
        let spotCreated24 = 0;
        let staleRemoved24 = 0;
        let cardCreated24 = 0;
        let spotQueryCalls24 = 0;
        let centerQueryCalls24 = 0;
        const staleSpot24 = { remove() { staleRemoved24++; } };
        const staleArrow24 = { remove() { staleRemoved24++; } };
        const staleCounter24 = { remove() { staleRemoved24++; } };
        const mockClockFace24 = {
            querySelectorAll(sel) {
                spotQueryCalls24++;
                if (sel === '.clock-spot') return [staleSpot24];
                if (sel === '.active-round-arrow') return [staleArrow24];
                if (sel === '.clock-locked-counter') return [staleCounter24];
                return [];
            },
            appendChild() { spotCreated24++; }
        };
        const mockClockCenter24 = {
            childNodes: [{}],
            innerHTML: '<span>stale</span>',
            appendChild() { cardCreated24++; }
        };
        const mockWin24 = {
            Board: { app: {} },
            UI_CONFIG: { HAND_SORT_ORDER: 'asc' },
            GAME_CONFIG: { gameMode: '5P', enableAbilities: true },
            addEventListener() {},
            removeEventListener() {},
            localStorage: { getItem: () => null, setItem() {} },
            checkAndTriggerClockBlurIn: () => { blurCalls24++; },
            getEffectiveHumanPlayerId: () => 'SM_1',
            getClockSpotEraDotsState: () => []
        };
        const mockDoc24 = {
            getElementById(id) {
                if (id === 'clock-face') return mockClockFace24;
                if (id === 'modern-board') return { id: 'modern-board' };
                return null;
            },
            querySelector(sel) {
                if (sel === '.clock-center') {
                    centerQueryCalls24++;
                    return mockClockCenter24;
                }
                return null;
            },
            querySelectorAll: () => [],
            addEventListener() {},
            removeEventListener() {},
            createElement() {
                return {
                    className: '',
                    dataset: {},
                    style: { setProperty() {} },
                    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
                    setAttribute() {},
                    appendChild() {},
                    addEventListener() {}
                };
            }
        };
        mockWin24.window = mockWin24;
        mockWin24.document = mockDoc24;
        const ctx24 = {
            window: mockWin24,
            document: mockDoc24,
            localStorage: mockWin24.localStorage,
            console, Math, Number, Array, Object, String, Boolean, Set, Map, Date
        };
        ctx24.checkAndTriggerClockBlurIn = mockWin24.checkAndTriggerClockBlurIn;
        ctx24.getEffectiveHumanPlayerId = mockWin24.getEffectiveHumanPlayerId;
        vm.createContext(ctx24);
        vm.runInContext(readProjectFile('js/ui/ui_components.js'), ctx24);

        const gs24 = {
            gameMode: '5P',
            roundMarker: 1,
            players: [{ id: 'SM_1', name: 'P1', type: '時魔', roleCard: '時魔幼體 1', currentClockPosition: 1, isEjected: false }],
            clockFace: [{ position: 1, cards: [] }],
            currentDrawnHourCards: [{ number: 1, ageGroup: '幼年', isPrecious: false }]
        };
        const flags24 = { isWaitingHourInput: true };
        ctx24.renderClockFace(gs24, flags24);
        ctx24.renderDrawnHourCards(gs24, flags24);

        assert.equal(blurCalls24, 1, '[情境 24] PixiJS 就緒短路時仍應呼叫 checkAndTriggerClockBlurIn');
        assert.equal(staleRemoved24, 3, '[情境 24] 短路時應清除殘留 .clock-spot / .active-round-arrow / .clock-locked-counter');
        assert.equal(spotCreated24, 0, '[情境 24] PixiJS 就緒時不應重建 .clock-spot DOM');
        assert.equal(mockClockCenter24.innerHTML, '', '[情境 24] 短路時應清空殘留 .clock-center 子節點');
        assert.equal(cardCreated24, 0, '[情境 24] PixiJS 就緒時不應重建 .drawn-hour-card DOM');
        assert.equal(spotQueryCalls24, 3, '[情境 24] 首輪清理應恰好查詢 3 次鐘面殘留節點');
        assert.equal(centerQueryCalls24, 1, '[情境 24] 首輪清理應恰好查詢 1 次 .clock-center');

        // 第二次呼叫：PixiJS 維持就緒時應 O(1) 返回，不再重複查詢 DOM
        ctx24.renderClockFace(gs24, flags24);
        ctx24.renderDrawnHourCards(gs24, flags24);
        assert.equal(blurCalls24, 2, '[情境 24] 第二次呼叫仍應執行 checkAndTriggerClockBlurIn');
        assert.equal(spotQueryCalls24, 3, '[情境 24] 第二次短路不應重複執行 querySelectorAll');
        assert.equal(centerQueryCalls24, 1, '[情境 24] 第二次短路不應重複執行 querySelector(.clock-center)');

        // 無 window.Board 時保留 DOM 降級路徑不拋錯，並重置清理旗標
        mockWin24.Board = null;
        ctx24.renderClockFace(gs24, flags24);
        ctx24.renderDrawnHourCards(gs24, flags24);
        assert(spotCreated24 > 0, '[情境 24] 無 window.Board 時應保留 DOM 備援渲染');
        assert(cardCreated24 > 0, '[情境 24] 無 window.Board 時應保留中央小時卡 DOM 備援渲染');

        // 降級後重新恢復 PixiJS：應再執行一次殘留清理
        const spotQueriesBeforeRestore = spotQueryCalls24;
        const centerQueriesBeforeRestore = centerQueryCalls24;
        const staleBeforeRestore = staleRemoved24;
        mockClockCenter24.innerHTML = '<span>stale-again</span>';
        mockClockCenter24.childNodes = [{}];
        mockWin24.Board = { app: {} };
        ctx24.renderClockFace(gs24, flags24);
        ctx24.renderDrawnHourCards(gs24, flags24);
        assert.equal(spotQueryCalls24, spotQueriesBeforeRestore + 3, '[情境 24] 恢復 PixiJS 後應重新清理一次鐘面');
        assert.equal(centerQueryCalls24, centerQueriesBeforeRestore + 1, '[情境 24] 恢復 PixiJS 後應重新清理一次 .clock-center');
        assert.equal(staleRemoved24, staleBeforeRestore + 3, '[情境 24] 恢復 PixiJS 後應移除殘留節點');
        assert.equal(mockClockCenter24.innerHTML, '', '[情境 24] 恢復 PixiJS 後應再次清空 .clock-center');
    }

    // 情境 25：Phase 3A 雙版本水位、比牌前暫緩、事件缺口三類分級補救、RESUMED 水位保留與 ROUND_ENDED 防重複投票
    {
        const sentPayloads25 = [];
        let activeWsListeners25 = {};
        class MockWebSocket25 {
            constructor() {
                this.readyState = 1;
                this.url = 'wss://example.test';
                activeWsListeners25 = {};
            }
            addEventListener(type, fn) {
                activeWsListeners25[type] = fn;
            }
            send(raw) {
                sentPayloads25.push(JSON.parse(raw));
            }
            close() {
                this.readyState = 3;
            }
        }
        MockWebSocket25.OPEN = 1;

        const roundReadyOverlay25 = {
            id: 'round-ready-overlay',
            nodeType: 1,
            classList: {
                _set: new Set(['hidden']),
                add(c) { this._set.add(c); },
                remove(c) { this._set.delete(c); },
                contains(c) { return this._set.has(c); }
            },
            setAttribute() {},
            getAttribute() { return null; }
        };
        const clashOverlay25 = {
            id: 'minute-clash-overlay',
            nodeType: 1,
            classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
            style: {}
        };
        const mockDoc25 = {
            readyState: 'loading',
            addEventListener() {},
            getElementById(id) {
                if (id === 'minute-clash-overlay') return clashOverlay25;
                if (id === 'round-ready-overlay') return roundReadyOverlay25;
                return null;
            },
            querySelectorAll: () => [],
            createElement: () => ({
                className: '',
                textContent: '',
                style: {},
                classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
                appendChild() {},
                addEventListener() {},
                setAttribute() {}
            })
        };

        let clashCallCount25 = 0;
        let lastClashOnComplete25 = null;
        let statsResetCount25 = 0;
        let roundReadyCalls25 = [];
        let closeModalCalls25 = [];
        const mockWin25 = {
            document: mockDoc25,
            WebSocket: MockWebSocket25,
            globalGameState: null,
            GAME_CONFIG: { enableAbilities: true, defaultHumanId: 'SM_1' },
            UI_CONFIG: { MINUTE_CLASH_TIMING: { normal: { speed: 1 }, spectator: { speed: 2 } } },
            appLogger: { log() {}, warn() {}, error() {} },
            localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
            setHumanPlayerId() {},
            updateUI(gs) { mockWin25.globalGameState = gs; },
            resetPlayerStatsTracking() { statsResetCount25 += 1; },
            closeModal(el) {
                closeModalCalls25.push(el?.id || '');
                if (el && el.classList) el.classList.add('hidden');
            },
            showRoundReadyModal(title, subtitle, onConfirm, gs) {
                roundReadyCalls25.push({ title, subtitle, onConfirm, gs });
                roundReadyOverlay25.classList.remove('hidden');
            },
            playMinuteClashAnimation(_gs, _pre, _sorted, onComplete) {
                clashCallCount25 += 1;
                lastClashOnComplete25 = onComplete;
            }
        };
        mockWin25.window = mockWin25;

        const ctx25 = vm.createContext({
            window: mockWin25,
            document: mockDoc25,
            WebSocket: MockWebSocket25,
            localStorage: mockWin25.localStorage,
            console, Math, Number, Array, Object, String, Boolean, Set, Map, Date, JSON,
            setTimeout, clearTimeout,
            fetch: async () => ({ ok: true, json: async () => ({ rooms: [] }) })
        });
        vm.runInContext(readProjectFile('js/ui/ui_online_lobby.js'), ctx25);

        // 透過真實 connectAndJoin() 流程建立已連線 state.ws / state.isConnected
        mockWin25.OnlineLobbyClient.connectAndJoin();
        assert(typeof activeWsListeners25.open === 'function', '[情境 25] 應註冊 WebSocket open 監聽器');
        activeWsListeners25.open();
        sentPayloads25.length = 0;

        const makeSnap25 = (overrides = {}) => ({
            roomId: 'SYNC25',
            matchId: 'M_ALPHA',
            mySeatId: 'SM_1',
            gameMode: '5P',
            enableAbilities: true,
            status: 'playing',
            gameRound: 1,
            roundMarker: 1,
            phase: 'minute',
            pendingAction: { type: 'PLAY_MINUTE_CARD', waitingSeatIds: ['SM_1'] },
            players: [
                { seatId: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時魔幼體 1', hand: [{ value: 15, gear: 1 }], gearCards: 3, mana: 3, score: 0, isEjected: false },
                { seatId: 'SM_2', name: '時魔 2', type: '時魔', roleCard: '時魔幼體 2', hand: null, handCount: 3, gearCards: 3, mana: 3, score: 0, isEjected: false }
            ],
            clockFace: Array.from({ length: 12 }, (_, i) => ({ position: i + 1, cards: [] })),
            hourDeckCount: 10,
            currentDrawnHourCards: [{ number: 3, ageGroup: '幼年', isPrecious: false }],
            ...overrides
        });

        // (1) 雙版本水位閘門與比牌前暫緩（已提交 v13 → 暫存 v14 → 合併 v15 → 丟棄亂序 v14）
        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 13,
            eventThroughId: 20,
            state: makeSnap25({ stateVersion: 13, eventThroughId: 20 }),
            events: []
        });
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().highestReceivedStateVersion, 13, '[情境 25] 初始提交應設 highestReceivedStateVersion=13');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastAppliedStateVersion, 13, '[情境 25] 初始提交應設 lastAppliedStateVersion=13');
        assert.equal(mockWin25.globalGameState.players[0].gearCards, 3, '[情境 25] v13 GP 應為 3');

        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 14,
            eventThroughId: 21,
            state: makeSnap25({
                stateVersion: 14,
                eventThroughId: 21,
                players: [
                    { seatId: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時魔幼體 1', hand: [{ value: 15, gear: 1 }], gearCards: 1, mana: 3, score: 0, isEjected: false },
                    { seatId: 'SM_2', name: '時魔 2', type: '時魔', roleCard: '時魔幼體 2', hand: null, handCount: 3, gearCards: 3, mana: 3, score: 0, isEjected: false }
                ]
            }),
            events: [{ eventId: 21, stateVersion: 14, type: 'REVEAL_BIDS', gameRound: 1, roundMarker: 1, bids: [{ seatId: 'SM_1', name: '時魔 1', value: 15, gear: 1 }, { seatId: 'SM_2', name: '時魔 2', value: 8, gear: 1 }] }]
        });
        assert.equal(clashCallCount25, 1, '[情境 25] 收到 REVEAL_BIDS 應播放比牌動畫');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().isClashDeferring, true, '[情境 25] 比牌期間應處於終態暫緩');
        assert.equal(mockWin25.globalGameState.players[0].gearCards, 3, '[情境 25] 比牌動畫完成前不得提前覆蓋終態 GP');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().highestReceivedStateVersion, 14, '[情境 25] highestReceivedStateVersion 應推進至 14');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastAppliedStateVersion, 13, '[情境 25] lastAppliedStateVersion 應停留在 13');

        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 15,
            eventThroughId: 22,
            state: makeSnap25({
                stateVersion: 15,
                eventThroughId: 22,
                players: [
                    { seatId: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時魔幼體 1', hand: [{ value: 15, gear: 1 }], gearCards: 0, mana: 2, score: 0, isEjected: true },
                    { seatId: 'SM_2', name: '時魔 2', type: '時魔', roleCard: '時魔幼體 2', hand: null, handCount: 3, gearCards: 3, mana: 3, score: 0, isEjected: false }
                ]
            }),
            events: [{ eventId: 22, stateVersion: 15, type: 'EATEN', seatId: 'SM_1', name: '時魔 1' }]
        });
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().highestReceivedStateVersion, 15, '[情境 25] 暫存期間新封包應推進 highestReceivedStateVersion=15');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastAppliedStateVersion, 13, '[情境 25] 動畫未結束前 lastAppliedStateVersion 仍為 13');
        assert.equal(mockWin25.globalGameState.players[0].gearCards, 3, '[情境 25] 動畫未結束前畫面仍應保留比牌前 GP=3');

        // 亂序舊封包 v14 再次抵達：必須被 highestReceivedStateVersion(15) 阻擋，不得覆蓋已暫存的 v15
        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 14,
            eventThroughId: 21,
            state: makeSnap25({
                stateVersion: 14,
                eventThroughId: 21,
                players: [
                    { seatId: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時魔幼體 1', hand: [{ value: 15, gear: 1 }], gearCards: 2, mana: 3, score: 0, isEjected: false },
                    { seatId: 'SM_2', name: '時魔 2', type: '時魔', roleCard: '時魔幼體 2', hand: null, handCount: 3, gearCards: 3, mana: 3, score: 0, isEjected: false }
                ]
            }),
            events: [{ eventId: 21, stateVersion: 14, type: 'MOVE_TOKEN', seatId: 'SM_1', from: 1, to: 2 }]
        });
        assert(typeof lastClashOnComplete25 === 'function', '[情境 25] 應捕獲比牌 onComplete 回呼');
        lastClashOnComplete25();
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().isClashDeferring, false, '[情境 25] 比牌結束後應解除暫緩');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastAppliedStateVersion, 15, '[情境 25] 比牌結束後應提交 v15 而非被亂序 v14 覆蓋');
        assert.equal(mockWin25.globalGameState.players[0].gearCards, 0, '[情境 25] 最終畫面 GP 應為 v15 的 0');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastReplayedEventId, 22, '[情境 25] 重播水位應推進至 22');

        // (2) 事件缺口偵測與三類分級補救（缺 eventId 23；不得播過期比牌動畫、不得補開過期結算彈窗）
        const resetsBeforeGap = statsResetCount25;
        const clashBeforeGap = clashCallCount25;
        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 16,
            eventThroughId: 26,
            state: makeSnap25({
                stateVersion: 16,
                eventThroughId: 26,
                gameRound: 2,
                roundMarker: 2,
                pendingAction: { type: 'PLAY_MINUTE_CARD', waitingSeatIds: ['SM_1'] },
                lastRoundSummary: [{ id: 'SM_1', name: '時魔 1', roleCard: '時魔幼體 1', type: '時魔', wasEjected: false, roundScore: 2, totalScore: 2 }]
            }),
            events: [
                { eventId: 24, type: 'MOVE_TOKEN', seatId: 'SM_1', name: '時魔 1', from: 1, to: 4 },
                { eventId: 25, type: 'REVEAL_BIDS', gameRound: 1, roundMarker: 3, bids: [{ seatId: 'SM_1', name: '時魔 1', value: 40, gear: 1 }] },
                { eventId: 26, type: 'ROUND_ENDED', completedGameRound: 1, nextGameRound: 2 }
            ]
        });
        assert.equal(statsResetCount25, resetsBeforeGap + 1, '[情境 25] 事件缺口後應呼叫 resetPlayerStatsTracking');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastGapReport.hasGap, true, '[情境 25] 應偵測到 eventId 23 缺口');
        assert.equal(clashCallCount25, clashBeforeGap, '[情境 25] 缺口後禁止重播過期比牌動畫');
        assert.equal(roundReadyCalls25.length, 0, '[情境 25] 已離開封存等待期的過期 ROUND_ENDED 不得補開結算彈窗');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastAppliedStateVersion, 16, '[情境 25] 缺口後應提交權威快照 v16');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastReplayedEventId, 26, '[情境 25] 缺口後事件水位應推進至 eventThroughId=26');

        // (3) RESUMED 保留整場事件水位 vs 新 matchId 完整重置
        mockWin25.OnlineLobbyClient.handleServerMessage({ type: 'RESUMED', roomId: 'SYNC25', playerId: 'P_NEW', resumeToken: 'tok-resume' });
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().highestReceivedStateVersion, null, '[情境 25] RESUMED 應重置 highestReceivedStateVersion');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastAppliedStateVersion, null, '[情境 25] RESUMED 應重置 lastAppliedStateVersion');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastReplayedEventId, 26, '[情境 25] RESUMED 不得重置整場對局的 lastReplayedEventId');

        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 18,
            eventThroughId: 28,
            state: makeSnap25({ stateVersion: 18, eventThroughId: 28, gameRound: 2 }),
            events: [{ eventId: 25, type: 'REVEAL_BIDS', gameRound: 1, roundMarker: 3, bids: [{ seatId: 'SM_1', name: '時魔 1', value: 40, gear: 1 }] }]
        });
        assert.equal(clashCallCount25, clashBeforeGap, '[情境 25] RESUMED 基準快照不得補播重連前比牌動畫');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastAppliedStateVersion, 18, '[情境 25] RESUMED 基準快照應提交 v18');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastReplayedEventId, 28, '[情境 25] RESUMED 基準快照應對齊水位至 28');

        // 切換新 matchId：應觸發完整重置並接受 stateVersion=1
        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 1,
            eventThroughId: 1,
            state: makeSnap25({ matchId: 'M_NEW', stateVersion: 1, eventThroughId: 1, gameRound: 1 }),
            events: [{ eventId: 1, stateVersion: 1, type: 'ROUND_STARTED', gameRound: 1, roundMarker: 1 }]
        });
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().matchId, 'M_NEW', '[情境 25] 新 matchId 應切換並完整重置');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().highestReceivedStateVersion, 1, '[情境 25] 新對局 highestReceivedStateVersion 應為 1');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastAppliedStateVersion, 1, '[情境 25] 新對局 lastAppliedStateVersion 應為 1');
        assert.equal(mockWin25.OnlineLobbyClient.getSyncState().lastReplayedEventId, 1, '[情境 25] 新對局事件水位應為 1');

        // (4) ROUND_ENDED 凍結 lastRoundSummary 彈窗、防重複投票與 ROUND_STARTED 自動關閉
        const summaryR1 = [{ id: 'SM_1', name: '時魔 1', roleCard: '時魔幼體 1', type: '時魔', wasEjected: false, roundScore: 3, totalScore: 3 }];
        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 2,
            eventThroughId: 2,
            state: makeSnap25({
                matchId: 'M_NEW',
                stateVersion: 2,
                eventThroughId: 2,
                gameRound: 2,
                pendingAction: { type: 'NEXT_ROUND', waitingSeatIds: [] },
                nextRoundVote: { eligible: 2, votes: 0, required: 2, votedByMe: false },
                lastRoundSummary: summaryR1,
                scoreHistory: [{ round: 1, timestamp: 1, players: summaryR1 }]
            }),
            events: [{ eventId: 2, stateVersion: 2, type: 'ROUND_ENDED', completedGameRound: 1, nextGameRound: 2, summary: summaryR1 }]
        });
        assert.equal(roundReadyCalls25.length, 1, '[情境 25] ROUND_ENDED 應開啟局末結算彈窗一次');
        assert.equal(roundReadyCalls25[0].gs.pendingAction.type, 'NEXT_ROUND', '[情境 25] adaptServerStateToLocal 應映射 pendingAction');
        assert.deepEqual(
            JSON.parse(JSON.stringify(roundReadyCalls25[0].gs.lastRoundSummary)),
            summaryR1,
            '[情境 25] 局末彈窗應取得凍結 lastRoundSummary'
        );

        // 彈窗開啟後收到已投票狀態 v3，再按確認不得重複送出 NEXT_ROUND
        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 3,
            eventThroughId: 2,
            state: makeSnap25({
                matchId: 'M_NEW',
                stateVersion: 3,
                eventThroughId: 2,
                gameRound: 2,
                pendingAction: { type: 'NEXT_ROUND', waitingSeatIds: [] },
                nextRoundVote: { eligible: 2, votes: 1, required: 2, votedByMe: true },
                lastRoundSummary: summaryR1
            }),
            events: []
        });
        roundReadyCalls25[0].onConfirm();
        assert.equal(sentPayloads25.length, 0, '[情境 25] votedByMe=true 時確認回呼不得重複送出 NEXT_ROUND');

        // 第 2 局結束且尚未投票時按確認，應送出明確 withdraw:false
        const summaryR2 = [{ id: 'SM_1', name: '時魔 1', roleCard: '時魔幼體 1', type: '時魔', wasEjected: false, roundScore: 4, totalScore: 7 }];
        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 4,
            eventThroughId: 3,
            state: makeSnap25({
                matchId: 'M_NEW',
                stateVersion: 4,
                eventThroughId: 3,
                gameRound: 3,
                pendingAction: { type: 'NEXT_ROUND', waitingSeatIds: [] },
                nextRoundVote: { eligible: 2, votes: 0, required: 2, votedByMe: false },
                lastRoundSummary: summaryR2
            }),
            events: [{ eventId: 3, stateVersion: 4, type: 'ROUND_ENDED', completedGameRound: 2, nextGameRound: 3, summary: summaryR2 }]
        });
        assert.equal(roundReadyCalls25.length, 2, '[情境 25] 新一局 ROUND_ENDED 應開啟第 2 局結算彈窗');
        roundReadyCalls25[1].onConfirm();
        assert.equal(sentPayloads25.length, 1, '[情境 25] 尚未投票且位於 NEXT_ROUND 時按確認應送出投票');
        assert.deepEqual(sentPayloads25[0], { type: 'NEXT_ROUND', withdraw: false }, '[情境 25] 確認投票封包應帶 withdraw:false');

        // 下一局開始事件到達時自動關閉 #round-ready-overlay
        closeModalCalls25.length = 0;
        mockWin25.OnlineLobbyClient.handleServerMessage({
            type: 'GAME_STATE',
            stateVersion: 5,
            eventThroughId: 4,
            state: makeSnap25({
                matchId: 'M_NEW',
                stateVersion: 5,
                eventThroughId: 4,
                gameRound: 3,
                roundMarker: 1,
                pendingAction: { type: 'PLAY_MINUTE_CARD', waitingSeatIds: ['SM_1'] }
            }),
            events: [{ eventId: 4, stateVersion: 5, type: 'ROUND_STARTED', gameRound: 3, roundMarker: 1 }]
        });
        assert(closeModalCalls25.includes('round-ready-overlay'), '[情境 25] ROUND_STARTED 到達後應自動關閉 #round-ready-overlay');
    }

    // 情境 26：鐘面正常顯示（移除預設超框放大）、確認出牌禁用引導、戰報閒置去重、縮放倍率與分頁名稱對齊
    {
        const boardSrc26 = readProjectFile('js/modern/modern_board.js');
        const introSrc26 = readProjectFile('js/modern/modern_intro.js');
        const indexHtml26 = readProjectFile('index.html');
        const modernCss26 = readProjectFile('styles/modern.css');
        const extrasCss26 = readProjectFile('styles/style_extras.css');
        const handRespCss26 = readProjectFile('styles/modern_hand_responsive.css');

        // 1) 鐘面初始倍率不應硬乘 1.38 / 1.28，且開場退場維持 scale 1.0
        assert(!boardSrc26.includes('baseDiameter * (isMobile ? 1.28 : 1.38)'), '[情境 26] modern_board.js 不應對初始鐘面硬乘 1.38/1.28 超框放大');
        assert(!introSrc26.includes('this.clockStage.scale.set(1.0 + ep * 0.12)'), '[情境 26] modern_intro.js 開場退場不應推鏡放大至 1.12');

        // 實例化 ModernBoard 驗證桌機與手機直屏初始 zoom=1.0 時外圈羅馬數字不超出畫布
        const zoomLevelNode26 = { textContent: '1.0×' };
        const recenterBtnNode26 = {
            _classes: new Set(),
            classList: {
                toggle(cls, force) {
                    if (force) recenterBtnNode26._classes.add(cls);
                    else recenterBtnNode26._classes.delete(cls);
                }
            }
        };
        const mbCtx26 = {
            window: {
                UI_CONFIG: { ROLE_COLORS: {} },
                innerWidth: 1920,
                innerHeight: 1080,
                addEventListener: () => {},
                requestAnimationFrame: (fn) => fn()
            },
            document: {
                readyState: 'loading',
                addEventListener: () => {},
                querySelector: () => null,
                querySelectorAll: () => [],
                getElementById: (id) => {
                    if (id === 'clock-zoom-level') return zoomLevelNode26;
                    if (id === 'clock-recenter-btn') return recenterBtnNode26;
                    return null;
                }
            },
            console: { log: () => {}, warn: () => {}, error: () => {} }
        };
        mbCtx26.window.window = mbCtx26.window;
        vm.createContext(mbCtx26);
        vm.runInContext(boardSrc26, mbCtx26);
        const board26 = mbCtx26.window.Board;
        assert(board26 && typeof board26.getStageMetrics === 'function', '[情境 26] 應導出 window.Board.getStageMetrics');

        // 桌機 1280×600 畫布區（約 1280×390）與手機 375×667 畫布區（約 375×410）
        board26.app = { screen: { width: 1280, height: 390 } };
        board26.pan.zoom = 1.0;
        board26.pan.targetZoom = 1.0;
        const mDesk26 = board26.getStageMetrics();
        const outerRomanDiamDesk26 = (222 + 56) * 2 * mDesk26.scale;
        assert(outerRomanDiamDesk26 <= 390, `[情境 26] 桌機初始鐘面外圈直徑 (${outerRomanDiamDesk26.toFixed(1)}) 不應超出畫布高度 390`);

        board26.app = { screen: { width: 375, height: 410 } };
        const mMob26 = board26.getStageMetrics();
        const outerRomanDiamMob26 = (222 + 56) * 2 * mMob26.scale;
        assert(outerRomanDiamMob26 <= 375, `[情境 26] 手機初始鐘面外圈直徑 (${outerRomanDiamMob26.toFixed(1)}) 不應超出畫布寬度 375`);

        // 倍率同步與置中狀態
        board26.zoomBy(1.22);
        assert.equal(zoomLevelNode26.textContent, '1.2×', '[情境 26] 放大一次後 #clock-zoom-level 應同步為 1.2×');
        assert.equal(recenterBtnNode26._classes.has('is-active'), true, '[情境 26] 縮放後置中鈕應標記 is-active');
        board26.recenter();
        assert.equal(zoomLevelNode26.textContent, '1.0×', '[情境 26] 置中後 #clock-zoom-level 應還原為 1.0×');
        assert.equal(recenterBtnNode26._classes.has('is-active'), false, '[情境 26] 置中後置中鈕應移除 is-active');

        // 2) 確認出牌按鈕禁用引導文案（一般 1 張、秒針 2 張、已選牌與中英切換）
        assert.equal(typeof ctx.window.syncConfirmMoveButtonState, 'function', '[情境 26] 應導出 window.syncConfirmMoveButtonState');
        const uiState26 = vm.runInContext('uiState', ctx);
        const btn26 = { disabled: false, textContent: '', style: {} };
        ctx.window.i18n.setLanguage('zh-TW');
        uiState26.isSecondHandSelectingTwo = false;
        uiState26.selectedCardValue = null;
        ctx.window.syncConfirmMoveButtonState(btn26, true);
        assert.equal(btn26.disabled, true, '[情境 26] 未選牌時確認鈕應禁用');
        assert.equal(btn26.textContent, '先選一張牌', '[情境 26] 中文未選牌時按鈕應顯示「先選一張牌」');

        uiState26.selectedCardValue = 35;
        ctx.window.syncConfirmMoveButtonState(btn26, true);
        assert.equal(btn26.disabled, false, '[情境 26] 選牌後確認鈕應啟用');
        assert.equal(btn26.textContent, '確認出牌', '[情境 26] 中文選牌後按鈕應顯示「確認出牌」');

        uiState26.isSecondHandSelectingTwo = true;
        uiState26.selectedCardValues = [10];
        ctx.window.syncConfirmMoveButtonState(btn26, true);
        assert.equal(btn26.disabled, true, '[情境 26] 秒針雙牌只選 1 張時應禁用');
        assert.equal(btn26.textContent, '請選 2 張牌', '[情境 26] 秒針雙牌不足 2 張應顯示「請選 2 張牌」');

        ctx.window.i18n.setLanguage('en-US');
        uiState26.isSecondHandSelectingTwo = false;
        uiState26.selectedCardValue = null;
        ctx.window.syncConfirmMoveButtonState(btn26, true);
        assert.equal(btn26.textContent, 'Select a Card', '[情境 26] 英文未選牌時按鈕應顯示 Select a Card');
        ctx.window.i18n.setLanguage('zh-TW');

        // 3) 重要戰報閒置去重複提示、HTML/CSS 契約與分頁名稱對齊
        ctx.window.MajorEventBanner.reset();
        const idleEvt26 = ctx.window.MajorEventBanner.getLastEvent();
        assert.equal(idleEvt26.level, 'idle', '[情境 26] MajorEventBanner 重置後應為 idle');
        assert(!idleEvt26.text.includes('點擊查看詳細日誌'), '[情境 26] 重要戰報閒置文案不應重複「點擊查看詳細日誌」');
        assert(indexHtml26.includes('id="clock-zoom-level"'), '[情境 26] index.html 應包含 #clock-zoom-level');
        assert(indexHtml26.includes('data-i18n="ui.hud.round_label"'), '[情境 26] 頂欄局次標籤應掛載 data-i18n');
        assert.equal(ctx.window.i18n.t('ui.intel_hub.progress'), '能力與進化', '[情境 26] 中文左側分頁名稱應為「能力與進化」');
        assert(modernCss26.includes(':not(.start-game-btn):not(.intel-hub-tab)'), '[情境 26] modern.css 應排除開新遊戲與情報分頁於金色實心按鈕規則');
        assert(extrasCss26.includes('@media (max-width: 1180px), (max-height: 520px)'), '[情境 26] style_extras.css 應僅於窄視窗隱藏頂欄資源標籤');
        assert(handRespCss26.includes('#major-event-bar.major-event-bar[data-level="idle"]'), '[情境 26] modern_hand_responsive.css 應包含戰報閒置單行收合規則');

        // 4) 單機 45 秒逾時自動代打移除防回歸斷言與舊 localStorage 鍵例外安全清理
        assert.equal(typeof ctx.window.HumanTurnTimeoutGuard, 'undefined', '[情境 26] 不應再導出 window.HumanTurnTimeoutGuard');
        assert.equal(typeof ctx.window.UI_CONFIG.AUTO_PLAY_TIMEOUT, 'undefined', '[情境 26] UI_CONFIG 不應再包含 AUTO_PLAY_TIMEOUT');
        assert(!indexHtml26.includes('auto-play-timeout-toggle'), '[情境 26] index.html 不應再包含 #auto-play-timeout-toggle');
        {
            const removedKeys26 = [];
            let queriedFanHandAfterCleanup = false;
            const setWin26 = { UI_CONFIG: {}, GAME_CONFIG: {} };
            setWin26.window = setWin26;
            const setCtx26 = {
                window: setWin26,
                document: {
                    readyState: 'loading',
                    addEventListener: () => {},
                    querySelector: () => null,
                    querySelectorAll: () => [],
                    getElementById: (id) => {
                        if (id === 'fan-hand-toggle') queriedFanHandAfterCleanup = true;
                        return null;
                    }
                },
                localStorage: {
                    getItem: () => null,
                    setItem: () => {},
                    removeItem: (k) => {
                        removedKeys26.push(k);
                        throw new Error('localStorage blocked');
                    }
                },
                appLogger: { log: () => {}, warn: () => {}, error: () => {} },
                console: { log: () => {}, warn: () => {}, error: () => {} }
            };
            vm.createContext(setCtx26);
            vm.runInContext(readProjectFile('js/ui/ui_settings.js'), setCtx26);
            assert.doesNotThrow(() => setCtx26.initSettingsPanel(), '[情境 26] localStorage.removeItem 拋出例外時 initSettingsPanel 不應中斷');
            assert(removedKeys26.includes('eaten_auto_play_timeout'), '[情境 26] initSettingsPanel 應嘗試清理舊鍵 eaten_auto_play_timeout');
            assert.equal(queriedFanHandAfterCleanup, true, '[情境 26] removeItem 拋錯後仍須繼續完成後續設定初始化');
            assert.equal(typeof setWin26.UI_CONFIG.AUTO_PLAY_TIMEOUT, 'undefined', '[情境 26] initSettingsPanel 不得重新寫入 AUTO_PLAY_TIMEOUT');
        }
    }

    // 情境 27：統一待決狀態判定（evaluateTurnControlState）、12 種待決狀態轉移、雙吞噬清理、0 手牌邊界、快進門檻與線上觀戰加速一致性
    {
        const evalFn = ctx.window.evaluateTurnControlState;
        const clearFn = ctx.window.clearPendingPromptsForPlayer;
        const specs = ctx.window.PENDING_PROMPT_SPECS;
        assert.equal(typeof evalFn, 'function', '[情境 27] 應導出 window.evaluateTurnControlState');
        assert.equal(typeof clearFn, 'function', '[情境 27] 應導出 window.clearPendingPromptsForPlayer');
        assert(Array.isArray(specs) && specs.length === 12, '[情境 27] PENDING_PROMPT_SPECS 應定義全部 12 種待決操作');
        for (const s of specs) {
            assert(typeof s.type === 'string' && typeof s.flagField === 'string', '[情境 27] 規格條目應具 type 與 flagField');
            assert('ownerField' in s && typeof s.humanBound === 'boolean', '[情境 27] 規格條目應具 ownerField 與 humanBound');
            assert(['player', 'shared', 'global'].includes(s.scope), '[情境 27] 規格條目 scope 應為 player/shared/global');
            assert(Array.isArray(s.cleanupFields), '[情境 27] 規格條目應具 cleanupFields 陣列');
        }

        const makeGs27 = (overrides = {}, playersOverride = null) => Object.assign(
            ctx.window.createIdleTransientFlags(),
            {
                gameMode: '5P',
                gameRound: 1,
                roundMarker: 2,
                phase: 'idle',
                gameEnded: false,
                endGameFinalized: false,
                isOnlineMatch: false,
                hourDeck: [{ number: 1 }, { number: 2 }],
                clockSpots: Array.from({ length: 12 }, (_, idx) => ({ position: idx + 1, cards: [] })),
                minuteDiscardPile: [],
                players: playersOverride || [
                    { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時針', isEjected: false, hand: [{ value: 15 }], mana: 3, gearCards: 3, d6Die: 0, currentClockPosition: 3 },
                    { id: 'SM_2', name: '時魔 2', type: '時魔', roleCard: '分針', isEjected: false, hand: [{ value: 25 }], mana: 2, gearCards: 3, d6Die: 0, currentClockPosition: 5 }
                ]
            },
            overrides
        );

        // 1) 12 種待決狀態逐一驗證「建立 -> 三方判定一致 -> 清除回 idle」
        const promptCases27 = [
            { type: 'sin_pre_round_discard', setup: { waitingSinPreRoundDiscard: true, waitingSinPreRoundDiscardPlayerId: 'SM_1', sinPreRoundDiscardOptions: [1, 2] }, humanBound: true },
            { type: 'second_hand_final', setup: { waitingSecondHandFinalChoice: true, waitingSecondHandFinalChoicePlayerId: 'SM_1', secondHandPendingCards: [10, 20] }, humanBound: true },
            { type: 'angel_bid_first', setup: { waitingAngelHumanBidFirst: true }, humanBound: true },
            { type: 'angel_open_bid_ack', setup: { waitingAngelOpenBidAck: true }, humanBound: true },
            { type: 'minute_bid', setup: { currentRoundAIChoices: [{ playerId: 'SM_2', card: { value: 25 } }] }, humanBound: true },
            { type: 'minute_clash', setup: { isPlayingMinuteClash: true }, humanBound: false },
            { type: 'hour_selection', setup: { waitingHourChoice: true, waitingHourChoicePlayerId: 'SM_1', currentDrawnHourCards: [{ number: 4 }] }, humanBound: true },
            { type: 'minute_hand_move', setup: { waitingMinuteHandChoice: true, waitingMinuteHandChoicePlayerId: 'SM_1' }, humanBound: true },
            { type: 'ability_choice', setup: { waitingAbilityChoice: true, waitingAbilityChoicePlayerId: 'SM_1' }, humanBound: true },
            { type: 'angel_protect', setup: { waitingAngelProtectChoice: true, waitingAngelProtectPlayerId: 'SM_1', angelProtectTargets: ['SM_2'] }, humanBound: true },
            { type: 'cursed_protect', setup: { waitingCursedProtectChoice: true, waitingCursedProtectPlayerId: 'SM_1', cursedProtectTargets: ['SM_2'] }, humanBound: true },
            { type: 'angel_flight', setup: { waitingAngelFlightChoice: true, waitingAngelFlightPlayerId: 'SM_1', angelFlightTargets: [{ position: 4, cost: 1 }] }, humanBound: true }
        ];
        for (const tc of promptCases27) {
            const gs = makeGs27(tc.setup);
            const ctrl = evalFn(gs, 'SM_1');
            assert.equal(ctrl.activePrompt && ctrl.activePrompt.type, tc.type, `[情境 27] ${tc.type} 應命中 activePrompt`);
            assert.equal(ctx.window.hasActivePendingPrompt(gs, 'SM_1'), true, `[情境 27] ${tc.type} hasActivePendingPrompt 應為 true`);
            if (tc.humanBound) {
                assert.equal(ctrl.humanPendingPrompt && ctrl.humanPendingPrompt.type, tc.type, `[情境 27] ${tc.type} 應命中 humanPendingPrompt`);
                assert.equal(ctrl.fastForwardBlock && ctrl.fastForwardBlock.category, 'human_input', `[情境 27] ${tc.type} 應歸類為 human_input`);
            } else {
                assert.equal(ctrl.humanPendingPrompt, null, `[情境 27] ${tc.type} 不應命中 humanPendingPrompt`);
                assert.equal(ctrl.fastForwardBlock && ctrl.fastForwardBlock.category, 'core_busy', `[情境 27] ${tc.type} 應歸類為 core_busy`);
            }
            // 清除回 idle
            const idleGs = makeGs27();
            const idleCtrl = evalFn(idleGs, 'SM_1');
            assert.equal(idleCtrl.activePrompt, null, `[情境 27] ${tc.type} 清除後 activePrompt 應為 null`);
            assert.equal(idleCtrl.humanPendingPrompt, null, `[情境 27] ${tc.type} 清除後 humanPendingPrompt 應為 null`);
        }

        // 2) AI 擁有 vs 無 owner ID 舊式狀態 vs minute_bid 顯式人類參與條件
        const aiOwnedGs = makeGs27({ waitingMinuteHandChoice: true, waitingMinuteHandChoicePlayerId: 'SM_2' });
        const aiOwnedCtrl = evalFn(aiOwnedGs, 'SM_1');
        assert.equal(aiOwnedCtrl.activePrompt && aiOwnedCtrl.activePrompt.type, 'minute_hand_move', '[情境 27] AI 擁有待決時 activePrompt 仍應非空');
        assert.equal(aiOwnedCtrl.humanPendingPrompt, null, '[情境 27] AI 擁有待決時不可誤判為 humanPendingPrompt');
        assert.equal(aiOwnedCtrl.fastForwardBlock && aiOwnedCtrl.fastForwardBlock.category, 'core_busy', '[情境 27] AI 擁有待決應歸類為 core_busy');

        const legacyNoOwnerGs = makeGs27({ waitingMinuteHandChoice: true, waitingMinuteHandChoicePlayerId: null });
        const legacyCtrl = evalFn(legacyNoOwnerGs, 'SM_1');
        assert.equal(legacyCtrl.humanPendingPrompt && legacyCtrl.humanPendingPrompt.type, 'minute_hand_move', '[情境 27] 無 owner ID 之舊式玩家待決應維持歸屬人類');

        const zeroHandMinuteBidGs = makeGs27(
            { currentRoundAIChoices: [{ playerId: 'SM_2', card: { value: 12 } }] },
            [
                { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '分針', isEjected: false, hand: [], mana: 0 },
                { id: 'SM_2', name: '時魔 2', type: '時魔', roleCard: '時針', isEjected: false, hand: [{ value: 12 }], mana: 0 }
            ]
        );
        const zeroHandMbCtrl = evalFn(zeroHandMinuteBidGs, 'SM_1');
        assert.equal(zeroHandMbCtrl.activePrompt && zeroHandMbCtrl.activePrompt.type, 'minute_bid', '[情境 27] 0 手牌遇 currentRoundAIChoices 仍應於 activePrompt 回報');
        assert.equal(zeroHandMbCtrl.humanPendingPrompt, null, '[情境 27] 0 手牌人類不可被 minute_bid 誤判為 humanPendingPrompt');

        const onlinePlayedMbGs = makeGs27(
            { isOnlineMatch: true, currentRoundAIChoices: {} },
            [
                { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '分針', isEjected: false, hand: [{ value: 10 }], hasPlayedMinute: true, mana: 0 },
                { id: 'SM_2', name: '時魔 2', type: '時魔', roleCard: '時針', isEjected: false, hand: [{ value: 12 }], mana: 0 }
            ]
        );
        assert.equal(evalFn(onlinePlayedMbGs, 'SM_1').humanPendingPrompt, null, '[情境 27] 線上人類已出牌（hasPlayedMinute=true）不應再判為 minute_bid 人類待決');

        // 3) 多個待決同時存在時的固定優先序
        const multiGs = makeGs27({
            waitingSinPreRoundDiscard: true,
            waitingSinPreRoundDiscardPlayerId: 'SM_1',
            currentRoundAIChoices: [],
            waitingHourChoice: true,
            waitingHourChoicePlayerId: 'SM_1'
        });
        assert.equal(evalFn(multiGs, 'SM_1').activePrompt.type, 'sin_pre_round_discard', '[情境 27] sin_pre_round_discard 應優先於 minute_bid 與 hour_selection');

        const multiGs2 = makeGs27({
            waitingSecondHandFinalChoice: true,
            waitingSecondHandFinalChoicePlayerId: 'SM_1',
            waitingHourChoice: true,
            waitingHourChoicePlayerId: 'SM_1',
            waitingAngelFlightChoice: true,
            waitingAngelFlightPlayerId: 'SM_1'
        });
        assert.equal(evalFn(multiGs2, 'SM_1').humanPendingPrompt.type, 'second_hand_final', '[情境 27] second_hand_final 應優先於 hour_selection 與 angel_flight');

        // 4) 被吞噬玩家殘留專屬待決 + 雙吞噬路徑（處決／飢餓）清理與冪等／共享保護
        const staleEjectedGs = makeGs27(
            { waitingMinuteHandChoice: true, waitingMinuteHandChoicePlayerId: 'SM_1' },
            [
                { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '分針', isEjected: true, hand: [], mana: 0 },
                { id: 'SM_2', name: '時魔 2', type: '時魔', roleCard: '時針', isEjected: false, hand: [{ value: 12 }], mana: 0 }
            ]
        );
        const staleCtrl = evalFn(staleEjectedGs, 'SM_1');
        assert.equal(staleCtrl.spectator.status, 'ejected', '[情境 27] 被吞噬殘留待決時 status 仍應保留 ejected');
        assert.equal(staleCtrl.staleHumanPrompt && staleCtrl.staleHumanPrompt.type, 'minute_hand_move', '[情境 27] 應偵測 staleHumanPrompt');
        assert.equal(staleCtrl.spectator.isSpectator, false, '[情境 27] 殘留待決時不可標記 isSpectator');
        assert.equal(staleCtrl.spectator.canFastForward, false, '[情境 27] 殘留待決時不可開放 canFastForward');
        assert.equal(staleCtrl.fastForwardBlock && staleCtrl.fastForwardBlock.code, 'stale_prompt_for_ejected_human', '[情境 27] fastForwardBlock 應回報 stale_prompt_for_ejected_human');

        // clearPendingPromptsForPlayer 邊界與冪等性：只清專屬、保護全域/共享/其他玩家/無關數值
        const sharedSafeGs = makeGs27({
            waitingAngelProtectChoice: true,
            waitingAngelProtectPlayerId: 'SM_1',
            angelProtectTargets: ['SM_2'],
            angelProtectedIds: ['SM_2'],
            waitingHourChoice: true,
            waitingHourChoicePlayerId: 'SM_1',
            currentDrawnHourCards: [{ number: 5 }],
            hourPickOrder: [{ playerId: 'SM_2' }],
            isPlayingMinuteClash: true,
            waitingCursedProtectChoice: true,
            waitingCursedProtectPlayerId: 'SM_2',
            cursedProtectTargets: ['SM_1']
        });
        const r1 = clearFn(sharedSafeGs, 'SM_1');
        assert(r1.cleared.includes('angel_protect') && r1.cleared.includes('hour_selection'), '[情境 27] 應清除 SM_1 專屬與其個人 waitingHourChoice');
        assert.equal(sharedSafeGs.waitingAngelProtectChoice, false, '[情境 27] 專屬旗標應歸 false');
        assert.equal(sharedSafeGs.waitingAngelProtectPlayerId, null, '[情境 27] 專屬 ownerId 應歸 null');
        assert.equal(sharedSafeGs.angelProtectTargets, null, '[情境 27] 專屬暫存目標應歸 null');
        assert.deepEqual(sharedSafeGs.angelProtectedIds, ['SM_2'], '[情境 27] 不得清除共享結算紀錄 angelProtectedIds');
        assert.equal(sharedSafeGs.isPlayingMinuteClash, true, '[情境 27] 不得清除全域旗標 isPlayingMinuteClash');
        assert.equal(sharedSafeGs.currentDrawnHourCards.length, 1, '[情境 27] 不得清除共享牌陣 currentDrawnHourCards');
        assert.equal(sharedSafeGs.hourPickOrder.length, 1, '[情境 27] 不得清除共享順序 hourPickOrder');
        assert.equal(sharedSafeGs.waitingCursedProtectChoice, true, '[情境 27] 不得清除其他玩家（SM_2）的待決旗標');
        assert.equal(sharedSafeGs.players[0].gearCards, 3, '[情境 27] 不得修改 GP');
        assert.equal(sharedSafeGs.players[0].mana, 3, '[情境 27] 不得修改 MP');
        // 冪等與安全返回
        const r2 = clearFn(sharedSafeGs, 'SM_1');
        assert.equal(r2.cleared.length, 0, '[情境 27] 重複呼叫 clearPendingPromptsForPlayer 必須冪等');
        assert.doesNotThrow(() => clearFn(null, 'SM_1'), '[情境 27] null gameState 應安全返回');
        assert.doesNotThrow(() => clearFn(sharedSafeGs, 'NON_EXISTENT'), '[情境 27] 不存在玩家 ID 應安全返回');

        // 處決吞噬路徑（penalty.js checkEjectionAndWinCondition）與飢餓吞噬路徑（game.js endGameRound）
        {
            const ejWin27 = { GAME_CONFIG: { enableAbilities: true, defaultHumanId: 'SM_1', gameMode: '5P' }, UI_CONFIG: {} };
            ejWin27.window = ejWin27;
            const ejCtx27 = {
                window: ejWin27,
                document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
                appLogger: { log: () => {}, warn: () => {}, error: () => {} },
                console: { log: () => {}, warn: () => {}, error: () => {} },
                setTimeout: () => 1,
                clearTimeout: () => {},
                moveRoundMarker: () => {},
                recordGameVictory: (gs, info) => { gs.gameEnded = true; gs.victoryInfo = info; },
                endGame: () => {},
                updateUI: () => {},
                showRoundReadyModal: () => {},
                renderGameOverPanel: () => {}
            };
            vm.createContext(ejCtx27);
            vm.runInContext(readProjectFile('js/core/config.js'), ejCtx27);
            vm.runInContext(readProjectFile('js/core/penalty.js'), ejCtx27);
            vm.runInContext(readProjectFile('js/core/game.js'), ejCtx27);
            // 覆寫 moveRoundMarker 以單獨驗證 checkEjectionAndWinCondition 吞噬清理不依賴完整盤面
            ejCtx27.moveRoundMarker = () => {};

            const execGs = makeGs27(
                { waitingMinuteHandChoice: true, waitingMinuteHandChoicePlayerId: 'SM_1', roundMarker: 5 },
                [
                    { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '分針', isEjected: false, gearCards: -1, mana: 2, hand: [], score: 0 },
                    { id: 'SM_2', name: '時魔 2', type: '時魔', roleCard: '時針', isEjected: false, gearCards: 3, mana: 2, hand: [], score: 0 },
                    { id: 'sin', name: '時之惡', type: '時之惡', roleCard: '時之惡', isEjected: false, gearCards: 3, mana: 2, hand: [], score: 0 }
                ]
            );
            ejCtx27.checkEjectionAndWinCondition(execGs);
            assert.equal(execGs.players[0].isEjected, true, '[情境 27] 處決吞噬應將 SM_1 標記為 isEjected');
            assert.equal(execGs.waitingMinuteHandChoice, false, '[情境 27] 處決吞噬應同步清除 SM_1 專屬待決旗標');
            assert.equal(execGs.waitingMinuteHandChoicePlayerId, null, '[情境 27] 處決吞噬應同步清除 SM_1 ownerId');

            const hungerGs = makeGs27(
                {
                    gameRound: 5,
                    waitingSinPreRoundDiscard: false,
                    waitingSinPreRoundDiscardPlayerId: null,
                    roundHadTimeDemonEjection: false,
                    clockFace: [],
                    hourDeck: [],
                    minuteDeck: [],
                    scoreHistory: []
                },
                [
                    { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時針', isEjected: false, gearCards: 3, mana: 2, hand: [], score: 0 },
                    { id: 'sin', name: '時之惡', type: '時之惡', roleCard: '時之惡', isEjected: false, gearCards: 1, mana: 2, hand: [], score: 0 }
                ]
            );
            ejCtx27.endGameRound(hungerGs);
            assert.equal(hungerGs.players[1].gearCards, 0, '[情境 27] 局末飢餓懲罰應扣 2 GP 且最低扣至 0');
            assert.equal(hungerGs.players[1].isEjected, false, '[情境 27] 局末飢餓懲罰不可使時之惡出局');
            assert.notEqual(hungerGs.winReason, 'sin_hunger_ejected', '[情境 27] 局末飢餓不可觸發舊時魔特殊勝利');
        }

        // 5) 0 手牌邊界：時針移牌、天使守護／覺醒／飛翔未結算
        const origEnableAb27 = ctx.window.GAME_CONFIG.enableAbilities;
        ctx.window.GAME_CONFIG.enableAbilities = true;
        try {
            const hourCanMoveGs = makeGs27({}, [{ id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: false, hand: [], mana: 1 }]);
            assert.equal(evalFn(hourCanMoveGs, 'SM_1').spectator.status, 'active_without_hand', '[情境 27] 0 手牌時針有 MP+牌庫應為 active_without_hand');
            const hourNoDeckGs = makeGs27({ hourDeck: [] }, [{ id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: false, hand: [], mana: 3 }]);
            assert.equal(evalFn(hourNoDeckGs, 'SM_1').spectator.status, 'no_actions_left', '[情境 27] 0 手牌時針牌庫空應為 no_actions_left');

            const angelFlightPendingGs = makeGs27(
                { gameMode: '5P_ANGEL', angelLastPlaceThisTurn: true, angelFlightResolved: false, hourDeck: [] },
                [
                    { id: 'ANGEL', type: '天使', roleCard: '天使', isEjected: false, hand: [], mana: 1, currentClockPosition: null },
                    { id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: false, hand: [{ value: 10 }], mana: 0 }
                ]
            );
            const afCtrl = evalFn(angelFlightPendingGs, 'ANGEL');
            assert.equal(afCtrl.spectator.status, 'active_without_hand', '[情境 27] 0 手牌天使飛翔尚未結算時不可提前進入觀戰');
            assert.equal(afCtrl.spectator.reason, 'angel_flight_possible', '[情境 27] 天使飛翔未結算應標示 angel_flight_possible');
            assert.equal(afCtrl.spectator.canFastForward, false, '[情境 27] 天使飛翔未結算不可快進');

            angelFlightPendingGs.angelFlightResolved = true;
            const afDoneCtrl = evalFn(angelFlightPendingGs, 'ANGEL');
            assert.equal(afDoneCtrl.spectator.status, 'no_actions_left', '[情境 27] 天使飛翔結算且無其他動作後應轉為 no_actions_left');
            assert.equal(afDoneCtrl.spectator.canFastForward, true, '[情境 27] 天使飛翔結算後單機應具快進權限');
        } finally {
            ctx.window.GAME_CONFIG.enableAbilities = origEnableAb27;
        }

        // 6) 快進權限與執行一致性規則（canFastForward === true && fastForwardBlock === null）
        const ejectedBusyGs = makeGs27(
            { isPlayingMinuteClash: true, phase: 'postMinute' },
            [
                { id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: true, hand: [], mana: 0 },
                { id: 'SM_2', type: '時魔', roleCard: '分針', isEjected: false, hand: [{ value: 20 }], mana: 0 }
            ]
        );
        const busyCtrl = evalFn(ejectedBusyGs, 'SM_1');
        assert.equal(busyCtrl.spectator.status, 'ejected', '[情境 27] 被吞噬遇核心忙碌時 status 仍保留 ejected');
        assert.equal(busyCtrl.spectator.isSpectator, true, '[情境 27] 被吞噬且無殘留待決時 isSpectator 為 true');
        assert.equal(busyCtrl.spectator.canAccelerate, true, '[情境 27] 被吞噬遇比牌時應允許動畫加速');
        assert.equal(busyCtrl.spectator.canFastForward, true, '[情境 27] 單機被吞噬具備快進模式權限');
        assert.equal(busyCtrl.fastForwardBlock && busyCtrl.fastForwardBlock.category, 'core_busy', '[情境 27] 核心忙碌時 fastForwardBlock 應為 core_busy');

        // 驗證 UI 按鈕隱藏 + startFastForward() 拒絕啟動 + 回到 idle 後顯示並啟動 + 進行中仍顯示取消鈕
        const makeMockBtn27 = () => {
            const cls = new Set(['hidden']);
            return {
                disabled: false,
                textContent: '',
                onclick: () => {},
                classList: {
                    add: (c) => cls.add(c),
                    remove: (c) => cls.delete(c),
                    contains: (c) => cls.has(c),
                    toggle: (c, force) => (force ? cls.add(c) : cls.delete(c))
                }
            };
        };
        const ffBtn27 = makeMockBtn27();
        const nextBtn27 = makeMockBtn27();
        const origGetById27 = ctx.document.getElementById;
        const origGetHumanId27 = ctx.window.getEffectiveHumanPlayerId;
        ctx.document.getElementById = (id) => {
            if (id === 'fast-forward-round-btn') return ffBtn27;
            if (id === 'next-step-btn') return nextBtn27;
            return origGetById27.call(ctx.document, id);
        };
        ctx.window.getEffectiveHumanPlayerId = () => 'SM_1';
        try {
            ctx.window.AutoNextRoundTimer.cancelFastForward(null, { reason: 'test_reset', finalStatus: 'idle' });
            ctx.updateNextStepButton(ejectedBusyGs, { gameEnded: false });
            assert.equal(ffBtn27.classList.contains('hidden'), true, '[情境 27] 核心忙碌時不可顯示新的快進按鈕');
            assert.equal(ctx.window.AutoNextRoundTimer.startFastForward(ejectedBusyGs), false, '[情境 27] 核心忙碌時 startFastForward() 必須拒絕啟動');

            const ejectedIdleGs = makeGs27(
                { phase: 'idle', roundMarker: 10 },
                [
                    { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時針', isEjected: true, hand: [], hourCards: [], mana: 0, gearCards: 0, score: 0, d6Die: null },
                    { id: 'SM_2', name: '時魔 2', type: '時魔', roleCard: '分針', isEjected: false, hand: [{ value: 20 }], hourCards: [], mana: 0, gearCards: 3, score: 0, d6Die: null }
                ]
            );
            const idleEjectedCtrl = evalFn(ejectedIdleGs, 'SM_1');
            assert.equal(idleEjectedCtrl.spectator.canFastForward, true, '[情境 27] 單機被吞噬 idle 應具快進權限');
            assert.equal(idleEjectedCtrl.fastForwardBlock, null, '[情境 27] 單機被吞噬 idle 不應有快進阻擋');
            ctx.updateNextStepButton(ejectedIdleGs, { gameEnded: false });
            assert.equal(ffBtn27.classList.contains('hidden'), false, '[情境 27] canFastForward && fastForwardBlock===null 時應顯示快進鈕');
            assert.equal(ctx.window.AutoNextRoundTimer.startFastForward(ejectedIdleGs), true, '[情境 27] 滿足雙條件時 startFastForward() 應成功啟動');
            // 快進進行中即使遇到核心忙碌，按鈕仍應維持顯示（「取消快進」）且 _stepFastForward 保留 waiting_core
            ejectedIdleGs.isPlayingMinuteClash = true;
            ctx.updateNextStepButton(ejectedIdleGs, { gameEnded: false });
            assert.equal(ffBtn27.classList.contains('hidden'), false, '[情境 27] 快進進行中即使核心忙碌仍須顯示取消快進按鈕');
            assert.equal(ffBtn27.classList.contains('is-active'), true, '[情境 27] 快進進行中按鈕應維持 is-active');
            ctx.window.AutoNextRoundTimer._stepFastForward(ejectedIdleGs, ctx.window.AutoNextRoundTimer.fastForward.gen);
            assert.equal(ctx.window.AutoNextRoundTimer.fastForward.status, 'waiting_core', '[情境 27] 已啟動的快進遇核心忙碌應保留 waiting_core');
            ctx.window.AutoNextRoundTimer.cancelFastForward(null, { reason: 'test_cleanup', finalStatus: 'idle' });
        } finally {
            ctx.document.getElementById = origGetById27;
            ctx.window.getEffectiveHumanPlayerId = origGetHumanId27;
        }

        // 7) 線上模式只允許動畫加速、絕不允許客戶端快進，並驗證 ui_online_lobby.js buildClashTimingOpts 使用 canAccelerate
        const onlineEjectedGs = makeGs27(
            { isOnlineMatch: true, phase: 'idle' },
            [
                { id: 'SM_1', type: '時魔', roleCard: '時針', isEjected: true, hand: [], mana: 0 },
                { id: 'SM_2', type: '時魔', roleCard: '分針', isEjected: false, hand: [{ value: 20 }], mana: 0 }
            ]
        );
        const onlineCtrl = evalFn(onlineEjectedGs, 'SM_1');
        assert.equal(onlineCtrl.spectator.isSpectator, true, '[情境 27] 線上被吞噬應為觀戰身分');
        assert.equal(onlineCtrl.spectator.canAccelerate, true, '[情境 27] 線上觀戰應允許動畫加速');
        assert.equal(onlineCtrl.spectator.canFastForward, false, '[情境 27] 線上模式絕不可開放客戶端快進權限');
        assert.equal(onlineCtrl.fastForwardBlock && onlineCtrl.fastForwardBlock.code, 'online_match', '[情境 27] 線上模式 fastForwardBlock 應為 online_match');
        const onlineLobbySrc27 = readProjectFile('js/ui/ui_online_lobby.js');
        assert(
            onlineLobbySrc27.includes('spec.canAccelerate') && !onlineLobbySrc27.includes('spec.isSpectator'),
            '[情境 27] ui_online_lobby.js buildClashTimingOpts 應以 spec.canAccelerate 判斷而非 spec.isSpectator'
        );
    }

    // 情境 28：時之惡重製 UI（三能力按鈕互斥、MP 無上限條不出現 NaN/Infinity、暗棄牌於棄牌面板與 60 格矩陣完整遮罩）
    {
        // 1) createManaGaugeHtml 支援 Infinity 上限且無 NaN / Infinity 字樣
        const infGauge = ctx.createManaGaugeHtml(9, Infinity);
        assert(!infGauge.includes('NaN') && !infGauge.includes('Infinity'), '[情境 28] 時之惡無上限 MP 條不得渲染 NaN 或 Infinity');
        assert(infGauge.includes('9'), '[情境 28] 時之惡 MP 條應顯示正確當前 MP 數值 9');

        // 2) 人類時之惡異能面板渲染三選一按鈕（牽引吞噬／封鎖時魔／不競標暗棄回能）且受 specialAbilityUsed 互斥鎖定
        const makeRecNode = (tag) => ({
            tagName: String(tag || 'DIV').toUpperCase(),
            id: '', className: '', innerHTML: '', textContent: '', title: '', disabled: false,
            style: {}, dataset: {}, children: [],
            setAttribute() {}, getAttribute() { return ''; }, addEventListener() {},
            appendChild(ch) { this.children.push(ch); return ch; }
        });
        const evoContent28 = makeRecNode('div');
        evoContent28.id = 'evolution-progress-area';
        const origGetById28 = ctx.document.getElementById;
        const origCreateEl28 = ctx.document.createElement;
        const origGetHumanId28 = ctx.window.getEffectiveHumanPlayerId;
        const origEnableAb28 = ctx.window.GAME_CONFIG.enableAbilities;
        ctx.window.GAME_CONFIG.enableAbilities = true;
        ctx.window.getEffectiveHumanPlayerId = () => 'sin';
        ctx.document.createElement = makeRecNode;
        ctx.document.getElementById = (id) => (id === 'evolution-progress-area' ? evoContent28 : origGetById28(id));
        try {
            const sinHuman = {
                id: 'sin', name: '時之惡', type: '時之惡', roleCard: '時之惡', isHuman: true, isEjected: false,
                mana: 4, gearCards: 4, roundStartGearCards: 4, d6Die: null, currentClockPosition: null,
                specialAbilityUsed: false, hand: [{ value: 17, gear: 0.5 }, { value: 42, gear: 1 }], hourCards: []
            };
            const gsSinUi = {
                gameMode: '5P', gameRound: 1, roundMarker: 2, phase: 'preMinute',
                abilityMarker: false, sinTargetingMode: 'default', sinSkippedBidThisTurn: false,
                currentDrawnHourCards: [{ number: 3 }, { number: 8 }],
                players: [sinHuman, { id: 'SM_1', name: '時魔 1', type: '時魔', roleCard: '時魔幼體 1', isEjected: false, hand: [{ value: 20 }] }],
                minuteDiscard: []
            };
            const collectNodes = (root, acc = []) => {
                if (!root) return acc;
                acc.push(root);
                if (Array.isArray(root.children)) {
                    for (const ch of root.children) collectNodes(ch, acc);
                }
                return acc;
            };
            vm.runInContext('if (typeof uiState !== "undefined") uiState.selectedCardValue = 17;', ctx);
            ctx.renderEvolutionPanel(gsSinUi, sinHuman);
            const nodes1 = collectNodes(evoContent28);
            const pullBtn = nodes1.find(n => n.tagName === 'BUTTON' && String(n.innerHTML || '').includes('牽引吞噬'));
            const sealBtn = nodes1.find(n => n.tagName === 'BUTTON' && String(n.innerHTML || '').includes('封鎖時魔'));
            const skipBtn = nodes1.find(n => n.id === 'sin-skip-bid-recover-btn');
            assert(pullBtn, '[情境 28] 人類時之惡面板應渲染牽引吞噬按鈕');
            assert(sealBtn, '[情境 28] 人類時之惡面板應渲染封鎖時魔按鈕');
            assert(skipBtn, '[情境 28] 人類時之惡面板應渲染不競標暗棄回能按鈕');
            assert.equal(Boolean(pullBtn.disabled), false, '[情境 28] 未發動能力且 MP 足夠時牽引吞噬應可點');
            assert.equal(Boolean(sealBtn.disabled), false, '[情境 28] 未發動能力且 MP 足夠時封鎖時魔應可點');
            assert.equal(Boolean(skipBtn.disabled), false, '[情境 28] 已選好手牌時不競標暗棄回能應可點');

            // 標記 specialAbilityUsed=true 後，三個按鈕皆須禁用（互斥）
            evoContent28.children = [];
            sinHuman.specialAbilityUsed = true;
            ctx.renderEvolutionPanel(gsSinUi, sinHuman);
            const nodes2 = collectNodes(evoContent28);
            const disabledBtns = nodes2.filter(n => n.tagName === 'BUTTON' && n.disabled === true);
            assert(disabledBtns.length >= 3, '[情境 28] 已發動任一能力後，時之惡三按鈕應全數進入 disabled 互斥狀態');
        } finally {
            ctx.document.createElement = origCreateEl28;
            ctx.document.getElementById = origGetById28;
            ctx.window.getEffectiveHumanPlayerId = origGetHumanId28;
            ctx.window.GAME_CONFIG.enableAbilities = origEnableAb28;
        }

        // 3) 棄牌面板與 60 格矩陣資訊安全：faceDown:true 不洩漏牌值
        const gsDiscard28 = {
            gameMode: '5P', gameRound: 1, roundMarker: 2,
            minuteDiscard: [
                { value: 12, gear: 0.5, gameRound: 1, roundMarker: 1, playerName: '時魔 1' },
                { value: 59, gear: 2, faceDown: true, gameRound: 1, roundMarker: 2, playerName: '時之惡' }
            ],
            players: []
        };
        const topVisible = ctx.getTopDiscardCard(gsDiscard28);
        assert.equal(topVisible && topVisible.value, 12, '[情境 28] getTopDiscardCard 必須略過 faceDown 暗棄牌，不得洩漏 59');
        const played28 = ctx.getAllPlayedCardsInCurrentGameRound(gsDiscard28);
        const hiddenItem = played28.find(x => x.faceDown === true);
        assert(hiddenItem, '[情境 28] getAllPlayedCardsInCurrentGameRound 應保留 faceDown 紀錄以供時間軸顯示');
        assert.equal(hiddenItem.value, null, '[情境 28] faceDown 紀錄的 value 必須遮罩為 null');
        assert.equal(played28.some(x => x.value === 59), false, '[情境 28] 60 格矩陣與棄牌清單絕不可洩漏暗棄牌數值 59');
    }

    // 情境 29：恢復 .evo-desc 能力說明文字 ＋ 詳細日誌回歸左側統一抽屜（無舊彈窗殘留、單一 #log-list、#discard-pile-overlay 拖曳保留）
    {
        const html29 = readProjectFile('index.html');
        const styleExtras29 = readProjectFile('styles/style_extras.css');
        const modernBoard29 = readProjectFile('js/modern/modern_board.js');
        const ui29 = readProjectFile('js/ui/ui.js');
        const uiModals29 = readProjectFile('js/ui/ui_modals.js');

        assert(!/#evolution-progress-area\s+\.evo-desc\s*\{[^}]*display\s*:\s*none/i.test(styleExtras29), '[情境 29] style_extras.css 不得隱藏 #evolution-progress-area .evo-desc');
        assert(!html29.includes('id="game-log-modal-overlay"'), '[情境 29] index.html 不得殘留舊獨立日誌彈窗 #game-log-modal-overlay');
        assert.equal((html29.match(/id="log-list"/g) || []).length, 1, '[情境 29] 全站 #log-list 必須僅保留唯一一份 DOM');
        assert(html29.includes('<details id="log-panel-details" class="side-panel-group hud-drawer">'), '[情境 29] 詳細日誌必須為左側統一 details.hud-drawer 抽屜');
        assert(html29.includes('id="major-event-bar"') && html29.includes('data-drawer-target="log-panel-details"'), '[情境 29] 重要戰報條與日誌分頁必須共用 data-drawer-target="log-panel-details"');
        assert(!ui29.includes('handleOpenLogModal') && !ui29.includes('game-log-modal-overlay'), '[情境 29] ui.js 不得殘留舊日誌彈窗事件綁定');
        assert(!modernBoard29.includes('game-log-modal-overlay'), '[情境 29] modern_board.js 不得殘留日誌改開彈窗特例');
        assert(uiModals29.includes("'discard-pile-overlay'") && !uiModals29.includes("'game-log-modal-overlay'"), '[情境 29] ui_modals.js 應保留 discard-pile-overlay 拖曳並移除舊日誌彈窗');
    }

    return `${loadOrder.length} 個 UI 依賴腳本載入 0 例外，${expectedFunctions.length} 個核心函式、${expectedWindowExports.length} 個 window 導出、扇形手牌、${nextBtnCases.length} 種按鈕狀態、換局震動防護、XSS 轉義與無障礙回歸測試全數通過`;
}


