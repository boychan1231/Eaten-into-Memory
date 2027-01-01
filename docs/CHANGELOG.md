# 《蝕入記憶》(Eaten into Memory) — 變更日誌與設計決策備忘 (CHANGELOG)

本文件供開發者、Antigravity 與外部 AI 工具（ChatGPT、Claude、AI Studio 等）快速掌握本專案的**核心設計決策、歷史防踩雷規範**，以及每次重大修改的**問題原因、修改目標與改動摘要**。

---

## 一、核心設計決策與防踩雷清單（AI 必讀）

> [!IMPORTANT]
> 進行任何 UI、CSS、教學或互動修改前，請務必先檢視以下已定案規範，避免改動回潮或重踩歷史地雷：

1. **教學指南（`#tutorial-pointer-tooltip`）不可使用半透明背景、CSS `backdrop-filter` 或 `transform` 淡入動畫**：
   - **原因**：在 Windows 瀏覽器（Chrome / Edge）硬體加速的 PixiJS WebGL `<canvas>`（`#modern-board canvas`）上方，對 `position: fixed` 元素套用半透明＋`backdrop-filter`／`transform` 動畫會觸發 Chromium GPU 合成層缺陷，導致教學指南在遊戲頁閃現一瞬間後消失（切到規則／設定分頁時因畫布隱藏又重新出現）。
   - **現行規格**：維持 100% 不透明實色 `#0e1426`、無 `backdrop-filter`、無 `tutorial-fade-in` 動畫、`z-index: var(--z-tutorial-tooltip, 7020)`（高於 `.tutorial-spotlight: 7000`）。
2. **教學指南同階段防秒殺機制（`activeTutorialContext`）**：
   - **原因**：`updateUI()` 在自動倒數或結算刷新時會重複觸發 `updateTutorialPointers()`，原本單次步驟在 `shownSteps.add()` 後第二次呼叫會直接落入 `clearTutorialPointers()` 而瞬間消失。
   - **現行規格**：於 `js/ui/tutorial_mode.js` 透過 `activeTutorialContext` 與 `isKeepingActiveStep(stage, gameState)` 保護同局同回合同階段正在閱讀的教學指南。
3. **教學指南寬螢幕避讓左側選單（方案 A）**：
   - **現行規格**：視窗寬度 ≥ `1000px` 時動態量測 `.hud-drawer-left` 子元素實佔底緣與右緣；收合時置於左側選單正下方，抽屜展開空間不足時即時往右側讓位。
4. **推進遊戲主按鈕統一「翡翠金框」強調色＋「方案 1」階段獨顯**：
   - **現行規格**：`#confirm-move-btn` 與 `#next-step-btn` 在桌機與行動端一律採用翡翠綠漸層＋`#ffd166` 金框（不可被 `modern_hand_responsive.css` 舊版紅色規則覆蓋）。出牌／選卡階段隱藏 `#next-step-btn`，結算推進階段隱藏 `#confirm-move-btn`，消除與左上角提示燈文案重複。
5. **側邊抽屜停靠排版與標題欄風格**：
   - **現行規格**：取消自由浮動拖曳，維持左右停靠堆疊且同側單一展開防重疊；所有抽屜展開標題列統一採用 **方案 B（一體化標題欄：`border-radius: 10px 10px 0 0` + 底部暗金分隔線）**；「角色狀態」內的角色卡片頂部 `.player-card-header` 採用 **方案 A（卡片化圓角：`border-radius: 9px`）**。
6. **彈窗關閉無障礙焦點順序（`closeModal`）**：
   - **原因**：在焦點仍位於彈窗內按鈕時就設定 `aria-hidden="true"` 會觸發瀏覽器 `Blocked aria-hidden` 警告。
   - **現行規格**：`js/ui/ui_modals.js` 的 `closeModal()` 必須先對內部焦點執行 `blur()` 並移回可視安全元素，最後才設定 `display: none`、`hidden` 與 `aria-hidden="true"`。
7. **行動裝置橫屏與直屏防溢出規範**：
   - 橫屏（`max-height: 520px`）中 `#human-controls.hand-controls` 必須顯式宣告 `width: auto !important`，避免繼承 `style_extras.css` 在 `@media (max-width: 900px)` 下的 `width: 100%` 而將手牌區壓扁並把按鈕推出視窗外。
   - 行動端 `.human-stats-row` 具 `overflow-x: auto` 時必須使用 `justify-content: flex-start !important`（不可用 `center`），防止左側 `#btn-replay-tutorial` 按鈕被擠出負座標畫面外。
8. **`file://` 本機協議字型載入潔淨原則**：
   - `styles/style.css` 與 `styles/modern.css` 之 `@font-face` 不可引用儲存庫內不存在的本地 `.ttf` 或過期 `gstatic` `.woff2` 連結，由頂部 Google Fonts `@import` 與系統 `local()` 負責載入。
9. **開局遊戲模式與角色選擇視窗（`#game-mode-overlay` / `#role-choice-overlay`）設計規範**：
   - 採「星夜暗金漸層底色 ＋ 方案 B 一體化暗金標題欄 ＋ 翡翠金框主按鈕（`#game-mode-confirm`、`#role-choice-confirm`）」。
   - 5P 模式卡片跨滿首列，**不附加「推薦」標籤**；其餘 4 模式對稱雙欄排布，選中態以右上角獨立圓形勾選徽章標示避免壓字；「匯入存檔碼」採可摺疊 `<details>` 避免干擾主選單。
   - 採頂欄／底欄固定、中段 `.setup-modal-body` 獨立捲動結構，確保小螢幕直屏、橫屏與連線大廳展開時操作按鈕絕不溢出視口。
10. **禁止使用「高權重 ID ＋ `!important`」全域隱藏元件**：
    - **原因**：`styles/style_extras.css` 曾以 `#round-phase-tracker .step-title { display: none !important; }` 精簡介面，導致流程欄 1~4 膠囊名稱被誤殺且壓死行動端顯示當前步驟名稱規則。
    - **現行規格**：隱藏或精簡規則須限定於語意狀態 class 或特定斷點，修改前必先檢查該選擇器在全部 `styles/*.css` 中的互動與斷點規則。
11. **隱藏操作入口時必須「成對補齊」替代關閉路徑與斷點重置**：
    - **原因**：極矮／寬橫屏（`max-height: 520px` 且 `width > 768px`）隱藏桌機 `<summary>` 時曾遺漏開啟 `.drawer-mobile-header`（`✕` 鈕）與 `.hud-drawer-backdrop`，且未於縮矮進橫屏時自動收合抽屜，導致能力視窗卡死遮擋畫面。
    - **現行規格**：任一斷點隱藏原生開關時，須同步確認常駐 `sticky` 關閉鈕、遮罩關閉、`Esc`／手勢關閉與 `resize` 跨斷點自動收合 4 項閉環。
12. **全畫面覆蓋層一律置於頂層容器，不得嵌於局部堆疊上下文**：
    - **原因**：`#minute-clash-overlay` 原嵌於 `z-index: 10; overflow: hidden;` 的 `.clock-panel` 內，必然被 `z-index: 60` 的手牌區壓蓋截斷。
    - **現行規格**：彈窗、比牌舞台、教學引導與遮罩一律掛載於 `#game-content` 或 `<body>` 直接子層並採 `position: fixed`，定位動態扣除頂欄與底部手牌區實測邊界，禁止硬編碼固定偏移。
13. **禁止在 HTML 寫死尺寸／字級行內樣式，彈窗統一採「頭尾固定、中段單一捲動」**：
    - **原因**：`index.html`／`classic.html` 曾於 `#story-overlay`、`#round-ready-overlay` 寫死 `max-height: 65vh`、`font-size: 2rem` 等行內樣式引發雙重捲軸，`.quick-cheat-modal` 未固定標題列導致捲動後關閉鈕消失。
    - **現行規格**：尺寸與字級一律收歸 CSS class 並採 `dvh`／`clamp()`／`--modal-avail-*`；所有可捲動彈窗採 `display: flex; flex-direction: column; overflow: hidden`，僅中段主體獨立捲動。
14. **同側堆疊資料欄高度上限必須動態扣減同側常駐元件，拖曳記憶須隨視口自限**：
    - **原因**：左側移入 `#major-event-bar` 後抽屜仍沿用固定 `calc(100vh - 220px)`，在 `521px～700px` 高度視窗展開時被靜默裁切。
    - **現行規格**：桌機左右側欄由 `js/modern/modern_board.js` 的 `syncDesktopDrawerMaxHeights()` 實測扣減並寫入 `--drawer-avail-max-h`／`--drawer-body-max-h`；所有 `localStorage` 手動拖曳尺寸於 `resize` 必重夾限、進入行動端／極矮模式自動清除。
15. **修改任何 UI 前必須先核對近期變更紀錄與 `index.html` 單一正式入口一致性**：
    - **現行規格**：動工前必讀本文件防踩雷清單與近期紀錄防改動互打；`classic.html` 已退役，`index.html` 為唯一正式入口（原雙入口一致性要求已由單一 PixiJS 入口決策取代）。
16. **UI 改動必檢「5 組視口矩陣」與「3 類邊界」**：
    - **現行規格**：每次 UI 修改須核對寬桌機（`1920×1080`）、矮筆電（`1280×600`）、中寬視窗（`1024×680`）、手機直屏（`375×667`）、手機／極矮橫屏（`844×390`、`900×480`），並驗證頭尾與主按鈕可見、`resize`／旋轉不卡死及 WebGL 合成安全。
17. **禁用詞增量位置檢查守則**：
    - **原因**：過去 `stage2LocaleAndFormatCheck()` 對固定 20 支檔案執行全文掃描，即便本次未修改該行段也會重掃全檔。
    - **現行規格**：禁用詞檢查**僅在有新增或修改文字時，才針對該新增／修改的位置檢查**（含本機工作區 `git diff`＋未追蹤新文字檔、以及 CI 的 PR／提交 diff），純刪除或未異動文字不掃描也不改寫，無新增／修改文字時自動略過；`.github/workflows/verify.yml` 須維持 `fetch-depth: 0`。
18. **設計理據優先（不以勝率綁架設計）**：
    - **現行規格**：勝率與模擬統計僅用於診斷問題，不是強行拉齊的目標；任何規則與能力修改皆須基於玩法體驗、互動博弈與角色定位的設計理據，不得僅為了讓角色勝率相同而改規則。
19. **零建置、雙擊即玩底線**：
    - **現行規格**：任何新功能與修改前必檢三項：(1) `file://` 直接雙擊開啟 `index.html` 仍可完整遊玩；(2) `modern.html` 舊連結仍可正確轉向 `index.html`（原 `classic.html` 經典版已由單一 PixiJS 入口決策退役）；(3) 中英文語系鍵值（`locales/zh-TW.js`／`locales/en-US.js`）維持 100% 對齊。
20. **PixiJS 節點銷毀安全規範（防 `pixi.min.js:529` 空 `transform` 崩潰）**：
    - **原因**：PixiJS v7 在 `DisplayObject.destroy()` 時會將 `this.transform` 設為 `null`；若仍有進行中的 GSAP tween 持續寫入 `.x` / `.y`，或在 `pointerup` 事件回呼棧內同步銷毀觸發節點，就會觸發 `Cannot read properties of null (reading 'position')`。
    - **現行規格**：銷毀鐘面節點一律經由 `ModernBoard.safeDestroyNode()` 先行中止 `gsap` tween 與事件監聽再 `destroy`；`pointerup` 觸發選卡重繪一律以 `setTimeout(..., 0)` 推遲出當前 PixiJS 事件傳播棧；所有 `onTick`／`pointerover`／`pointerout`／`shakeToken` 存取座標與縮放前皆須檢查 `!obj.destroyed && obj.transform`。
21. **附條件同意與分階段二次確認規範**：
    - **原因**：代理曾將「原則同意＋補充條件（文末提及可先推進第一階段）」誤判為已放行修改，跳過了補齊修訂規格並再次確認的程序。
    - **現行規格**：凡使用者對修改計劃回覆「原則同意但附帶補充條件、修正意見或待釐清規格」，一律視為尚未放行修改（即使文末提到可先推進某階段亦同）；代理必須先輸出逐條納入所有條件的修訂版實施規格（含改動檔案、函式與驗收標準），待使用者再次明確確認後方可開始修改任何檔案。分階段任務進入下一階段前亦同。
22. **單一 PixiJS 入口退役防踩雷規範**：
    - **原因**：為減少未來開發時的分支判斷、雙入口同步與重複驗收，已退役 `classic.html` 並以 `index.html` 作為唯一正式入口。
    - **現行規格**：保留 `modern.html`（舊連結相容跳轉至 `index.html`）以及仍被 `index.html` 引用的共用樣式（`styles/style.css`、`styles/style_modals_fx.css`、`styles/style_extras.css`）與共用 UI 模組；不得誤刪共用檔案，亦不得於正式入口或授權頁回流 `classic.html` 切換連結。

---

## 二、近期更新紀錄（原因、目標與改動）

### 2027-01-01
- **`fix(core,ai,server): 修復時之惡與秒針／天使／AI 牽引選牌三項角色互動錯誤並補齊 6 項回歸測試`**
  - **問題原因**：(1) `js/core/abilities.js` `isMinuteCardPlayedInGame` 與 `server/game_engine.js` `playMinuteCard`（`isSwap`）未排除 `faceDown: true`，導致時之惡暗棄 `1`／`60` 時誤觸發秒針／覺醒天使互換並洩漏暗棄牌值；(2) `js/core/game.js` `finalizeHumanAngelBidIfNeeded` 階段 1B 未跳過 `sinSkippedBidThisTurn === true` 的 AI 時之惡，導致單機人類天使回合下已暗棄之時之惡重複出牌；(3) `js/core/ai_engine.js` `chooseHourCardAI` 將時之惡牽引獵殺選牌置於 `sinPos !== null` 內，造成重製後離板（`currentClockPosition === null`）的 AI 時之惡永遠無法進入獵殺選牌分支。
  - **修改目標**：(1) 單機與線上 1／60 互換檢核一致補上 `!d.faceDown`，暗棄 `1`／`60` 絕不視為已打出且明牌 `1`／`60` 維持可互換；(2) `finalizeHumanAngelBidIfNeeded` 於 `.filter` 僅排除已暗棄之時之惡，確保其餘 AI 正常競標；(3) 抽離 `targetingMode === 'sin' && player?.type === '時之惡'` 獵殺選牌分支，維持其餘角色避讓邏輯不變且絕不讀取 `sinPullVisualPosition`；(4) 補齊 6 項跨角色互動回歸斷言。
  - **改動檔案**：`js/core/abilities.js`、`server/game_engine.js`、`js/core/game.js`、`js/core/ai_engine.js`、`scripts/checks/stage8_victory_accounting.js`、`scripts/checks/stage9_ability_ai.js`、`docs/CHANGELOG.md`。
- **`feat(core,modern,ui,locales): 時之惡 MP 上限改為開局 GP+2、封鎖加入 1 回合 CD、修復牽引吞噬棋子視覺駐留並全面對齊文字說明`**
  - **問題原因**：(1) 時之惡原為無限 MP 上限且封鎖時魔無冷卻，連續壓制空間過大；(2) 使用牽引吞噬並搶到小時卡後，`placeHourCardForPlayer` → `finishHourSelection` → `deductGearCards` 在同一同步堆疊中即清除 `sinPlayer.currentClockPosition = null`，導致 `ModernBoard` 渲染時完全看不見時之惡棋子與牽引連線；(3) 開場選角卡、5P 角色機制說明、規則速查卡備援、護盾 tooltip 與教學模式仍殘留多處舊版護盾／吞噬勝／幼體次數文案。
  - **修改目標**：(1) 採方案 A：時之惡起始 MP 等於開局 GP、MP 上限固定為 `開局 GP + 2`（局內不隨扣 GP 變動，暗棄回能與退費均夾限）；(2) 封鎖時魔加入 1 回合冷卻，將冷卻檢核集中於核心入口 `activateSinSealAbility`（人類／AI／線上共用，`activateSinSealAI` 改經核心入口呼叫），僅發動成功後寫入 `sinSealCooldown = 2`，僅於 `moveRoundMarker` 每次遞減一次並於換局歸 0；(3) 嚴格區分 `currentClockPosition`（真實遊戲位置，階段 5 結束必為 `null`）與 `sinPullVisualPosition`（純視覺駐留位置，僅供 `ModernBoard` 繪製階段 5 結算棋子與牽引線，下一回合 `runTurnPhase` 清除，核心與 AI 絕不讀取）；(4) 全面同步 HTML、UI、雙語字典與規則手冊文字說明。
  - **改動檔案**：`js/core/game_setup.js`、`js/core/config.js`、`js/core/review_stats.js`、`js/core/abilities.js`、`js/core/ai_engine.js`、`js/core/penalty.js`、`js/core/game.js`、`js/core/save_code.js`、`server/game_engine.js`、`js/modern/modern_board.js`、`js/ui/ui_online_lobby.js`、`js/ui/ui_panel_abilities.js`、`js/ui/ui.js`、`js/ui/ui_components.js`、`js/ui/tutorial_mode.js`、`index.html`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage8_victory_accounting.js`、`scripts/checks/stage9_ability_ai.js`、`scripts/checks/stage12_review_stats.js`、`docs/GAMEPLAY.md`、`docs/CHANGELOG.md`。
- **`feat(ui,css,modern): 恢復能力面板 .evo-desc 說明文字並將詳細日誌改回左側統一展開抽屜`**
  - **問題原因**：(1) `styles/style_extras.css` 遺留全域高權重規則 `#evolution-progress-area .evo-desc { display: none !important; }`，導致桌機與行動端展開能力面板後原說明文字皆不可見；(2) 詳細日誌原以獨立彈窗 `#game-log-modal-overlay` 顯示，與左側統一情報中樞其他抽屜操作不一致。
  - **修改目標**：(1) 移除 `.evo-desc` 強制隱藏並補上緊湊易讀排版（兼容桌機與行動端斷點、不擠壓能力按鈕）；(2) 徹底移除 `#game-log-modal-overlay` 與舊彈窗事件綁定，將唯一 `#game-log-container`／`#log-list` 與「跳至最新」鈕遷入 `<details id="log-panel-details" class="side-panel-group hud-drawer">`，並於 `#intel-hub-tabs` 加入日誌分頁；(3) 讓 `#major-event-bar`、日誌分頁與行動端捷徑鍵共用 `modern_board.js` 單一抽屜手風琴控制器與 `aria-expanded` 同步；(4) 以 `hud-drawer-body` `overflow: hidden` ＋固定工具列／行動端標題＋唯一捲動區 `#game-log-container` 杜絕雙重捲軸；(5) 保留 `#discard-pile-overlay` 拖拉縮放，不更動核心規則與角色能力。
  - **改動檔案**：`index.html`、`js/modern/modern_board.js`、`js/ui/ui.js`、`js/ui/ui_modals.js`、`js/ui/ui_hud_fx.js`、`styles/style_extras.css`、`styles/modern.css`、`styles/modern_hand_responsive.css`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`（共 12 檔）。
- **`chore(ui,locales,docs): 清理時之惡重製殘留文案與舊特殊勝利卡片`**（分支：`feat/sin-rework`）
  - **問題原因**：規則與 UI 殘留檢核發現 (1) `js/ui/ui_settlement.js` 特殊勝利面板仍渲染已移除之「時魔陣營：吞噬時之惡」卡片及對應 4 組雙語鍵；(2) `js/ui/ui_hud_fx.js` 與雙語 `sin_recharge` 仍顯示舊名「惡念充能」；(3) `docs/GAMEPLAY.md` 後半段兩處仍寫舊名「惡之牽引」。
  - **修改目標**：移除 `ui_settlement.js` 舊特殊勝利卡片（無卡片時自動隱藏容器防 4P 空白）與 4 組廢棄雙語鍵，將 `sin_recharge` 改為「時之惡回能／Sin Recharge」，並同步更新 `docs/GAMEPLAY.md` 兩處殘留用詞。
  - **改動檔案**：`js/ui/ui_settlement.js`、`js/ui/ui_hud_fx.js`、`js/ui/tutorial_mode.js`、`locales/zh-TW.js`、`locales/en-US.js`、`docs/GAMEPLAY.md`、`docs/CHANGELOG.md`。
- **`feat(core,ai,ui,server): 重製時之惡核心規則（無護盾扣 2 MP、無上限 MP、平常離板、牽引吞噬與不競標暗棄回能）`**（分支：`feat/sin-rework`）
  - **問題原因**：舊版時之惡常駐鐘面、持有護盾且綁定「單獨受罰回 1 MP」與「吞噬時之惡」特殊勝利，導致機制與受詛者重疊且缺乏擇機進場與能量經營的博弈深度。
  - **修改目標**：依七條定案規格完整重製時之惡：(1) 僅時之惡 MP 上限為 `Infinity`、下限 `0`，不被開局齒輪數截斷且 HUD／統計／AI 不產生 `NaN`；(2) 移除時之惡護盾（`d6Die` 一律 `null`），任何受罰改扣 `2 MP`（最低 `0`、不扣 GP）；(3) 移除「吞噬時之惡」時魔特殊勝利，保留時魔全滅勝與完全狩獵獎勵分，局末飢餓扣 `2 GP` 最低扣至 `0` 且不出局；(4) 平常不在鐘面上（跨局不保留位置），未發動牽引吞噬贏得的小時卡移出遊戲至 `removedHourCards`（換局不回洗、存檔碼同步保存），只要時之惡存活預設處決仍正常執行，並移除舊單獨受罰回 `1 MP`；(5) 「牽引吞噬（2 MP）」出牌前發動（三選一互斥），搶到小時卡上板並處決最近者、階段 5 結束後離開鐘面且小時卡保留，未搶到則改回預設處決並全額退還 MP；(6) 新增「不參與競標棄牌回能（+1 MP）」（`activateSinSkipBidRecover`／`SIN_SKIP_BID_RECOVER`），僅時之惡跳過本回合競標、面朝下棄 1 張分鐘卡並立即 +1 MP（無上限），其他玩家照常競標且伺服器廣播／快照／棄牌面板／60 格矩陣全程對他方隱藏牌值。
  - **改動檔案**：`js/core/game_setup.js`、`js/core/config.js`、`js/core/review_stats.js`、`js/core/abilities.js`、`js/core/penalty.js`、`js/core/ai_engine.js`、`js/core/game.js`、`js/core/save_code.js`、`js/ui/ui_components.js`、`js/ui/ui_panel_abilities.js`、`js/ui/ui_hand_drag.js`、`js/ui/ui_panel_discard.js`、`js/ui/ui_online_lobby.js`、`server/game_engine.js`、`server/test_client.js`、`index.html`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage4_stress.js`、`scripts/checks/stage6_ui.js`、`scripts/checks/stage8_victory_accounting.js`、`scripts/checks/stage9_ability_ai.js`、`scripts/checks/stage10_ai_decision_quality.js`、`scripts/checks/stage12_review_stats.js`、`docs/GAMEPLAY.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 牽引吞噬結算順序必須嚴格遵守「發動扣 2 MP → 搶到上板 → 階段 5 處決最近者 → 階段 5 完成後離開鐘面（小時卡保留）」；禁止在階段 5 結束前提前清除 `sinPlayer.currentClockPosition`。
    2. `minuteDiscard` 中 `faceDown: true` 紀錄在伺服器快照（非本人）必須遮罩 `value: null, originalValue: null, gear: 0`，`ABILITY_USED` 事件絕不可攜帶 `cardValue`，前端 `getTopDiscardCard`／`getAllPlayedCardsInCurrentGameRound`／60 格矩陣亦須同步遮罩。
    3. `removedHourCards` 僅在開新局初始化時清空，`prepareNextGameRound()` 換局時不得回洗進 `hourDeck`。
- **`chore(ui,scripts): 移除正式入口兩處行內字級並將 clean 腳本改為跨平台 Node 指令`**
  - **問題原因**：外部檢視指出 (1) `index.html` 的 `#intro-5p-role-note`（L118）與 `#btn-toggle-sort`（L498）帶有行內 `font-size`（及間距），不符合專案 UI 規範第 4 條「字級與尺寸收歸 CSS class」；(2) `package.json` 的 `clean` 腳本使用 `rm -rf dist`，在 Windows `cmd.exe` 無法直接執行。（`tsconfig.json` 開啟 `allowJs` 而未開 `checkJs` 屬全專案免建置全域 `<script>` 架構取捨，本次維持現況。）
  - **修改目標**：(1) 移除 `index.html` 該兩處行內 `style="..."`，改為 `.intro-role-note`（定義於 `styles/modern_components.css`）與 `.btn-toggle-sort`（定義於 `styles/modern_hand_responsive.css`），維持原字級、色彩與間距不變且無須 `!important`；(2) 將 `package.json` `clean` 改用 Node 內建 `fs.rmSync('dist', { recursive: true, force: true })`，零額外依賴支援 Windows `cmd`／PowerShell／macOS／Linux。
  - **改動檔案**：`index.html`、`styles/modern_components.css`、`styles/modern_hand_responsive.css`、`package.json`、`docs/CHANGELOG.md`。

### 2026-12-31
- **`docs(plan): 同步 IMPROVEMENT_PLAN.md 最新盤點日期、近期進度與發佈前暫留項備註`**
  - **問題原因**：`docs/IMPROVEMENT_PLAN.md` 頂部盤點日期與摘要仍停留在 `2026-12-27`（Phase 3A），尚未補記 `12-29` 至 `12-31` 已落地的 4 項更新（`ae704e4`、`81f0265`、`d0e5920`、`fe0492b`），且階段對照表仍稱 Phase 3A 為「本次完成」，亦缺少暫時開發啟動選單（`js/ui/dev_mode_picker.js`）待發佈前清理之盤點備註。
  - **修改目標**：將最近盤點更新至 `2026-12-31`，補齊 4 項最新進度與階段編號對照表 Commit 標註，並於「6. 文件與開發工具」盤點表增列暫時開發啟動選單待清理備註；不更動既有歷史條目與規則定義。
  - **改動檔案**：`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`（共 2 檔）。
- **`fix(ui): 補齊 spawnFloatingText 的 DOM 掛載與節點移除防呆檢查`**
  - **問題原因**：`js/ui/ui_hud_fx.js` 的 `spawnFloatingText()` 未先確認 `document`、`document.body` 與 `appendChild` 是否可用，於無頭測試環境（`npm run verify` 關卡 6）觸發 2 筆被 `EffectQueue` 捕獲的 `TypeError: Cannot read properties of undefined (reading 'appendChild')` 雜訊，且延遲清理 `el.remove()` 缺少函式存在檢查。
  - **修改目標**：於 `spawnFloatingText()` 入口補上 `document`／`document.body`／`appendChild` 可用性防呆，並於延遲移除處檢查 `el.remove` 是否為函式，維持既有浮動文字顯示、動畫與計時行為不變。
  - **改動檔案**：`js/ui/ui_hud_fx.js`、`docs/CHANGELOG.md`（共 2 檔）。

### 2026-12-30
- **`refactor(core,ui,online): 統一待決與觀戰狀態判定（evaluateTurnControlState）與被吞噬專屬清理`**
  - **問題原因**：(1) `getActivePendingPrompt()`、`findHumanBoundPendingPrompt()`、`getHumanSpectatorStatus()`、`getFastForwardBlockReason()`、`isMinuteCardPlayBlocked()` 等函式各自維護待決旗標清單與規則，導致不同模組對同一遊戲狀態可能得出矛盾結論（如 `getActivePendingPrompt()` 漏判 `waitingAngelOpenBidAck`、玩家被吞噬或 0 手牌遇當回合待決／天使飛翔未結算時 UI 誤顯示可快進、核心卻以阻擋拒絕）；(2) 玩家於處決吞噬（`penalty.js`）或飢餓吞噬（`game.js`）被設為 `isEjected = true` 時未清理其專屬待決旗標；(3) `js/ui/ui_online_lobby.js` 的 `buildClashTimingOpts()` 誤讀不存在的 `spec.isSpectator` 欄位，使線上觀戰比牌加速未生效。
  - **修改目標**：(1) 於 `js/core/config.js` 建立唯讀 12 態規格表 `PENDING_PROMPT_SPECS` 與單一真相來源 `evaluateTurnControlState(gameState, humanId)`，採固定 9 層優先序，分開回報 `activePrompt`（全場）、`humanPendingPrompt`（存活人類）、`staleHumanPrompt`（已吞噬殘留）、`coreBusy`、`spectator`（獨立區分 `isSpectator`／`canAccelerate`／`canFastForward`）與 `fastForwardBlock`，並讓既有 4 個公開函式全數委派之；(2) `minute_bid`（`currentRoundAIChoices`）採顯式人類參與條件（核對 0 手牌與線上 `hasPlayedMinute`），已吞噬玩家鎖定 `status: 'ejected'` 不落入存活玩家能力資格判定，並補齊天使 0 手牌當回合飛翔尚未結算資格；(3) 新增冪等且具作用域邊界之 `clearPendingPromptsForPlayer(gameState, playerId)`，接入處決吞噬與飢餓吞噬兩條路徑；(4) 統一快進顯示與啟動規則：`ctrl.spectator.canFastForward === true && ctrl.fastForwardBlock === null`（進行中仍顯示「取消快進」且保留 `waiting_core`）；(5) 修正 `ui_online_lobby.js` 改以 `spec.canAccelerate` 控制線上動畫加速，且線上模式固定 `canFastForward: false`；(6) 新增 Stage 6 情境 27 全套狀態轉移與三方一致性測試。
  - **改動檔案**：`js/core/config.js`、`js/core/penalty.js`、`js/core/game.js`、`js/ui/ui_components.js`、`js/ui/ui_settlement.js`、`js/ui/ui_hand_drag.js`、`js/ui/ui_online_lobby.js`、`scripts/checks/stage6_ui.js`、`docs/ARCHITECTURE.md`、`docs/CHANGELOG.md`（共 10 檔）。
  - **防踩雷決策**：
    1. 核心／UI／快進／線上比牌加速一律以 `evaluateTurnControlState()` 為唯一依據；新增待決狀態只需於 `PENDING_PROMPT_SPECS` 註冊，禁止在呼叫端重寫散落的布林旗標清單。
    2. `clearPendingPromptsForPlayer()` 嚴格限定 `scope: 'player'` 明確歸屬者（及 `hour_selection` 個人 `waitingHourChoice`／`waitingHourChoicePlayerId`），絕不清除全域／共享狀態（`isPlayingMinuteClash`、`currentDrawnHourCards`、`hourPickOrder`、`angelProtectedIds`、`cursedProtectedIds`）或無關數值。
    3. `canFastForward` 代表模式權限（線上固定 `false`），實際顯示新快進鈕與 `startFastForward()` 啟動必須同時滿足 `ctrl.spectator.canFastForward === true && ctrl.fastForwardBlock === null`；進行中之快進仍顯示「取消快進」且遇核心忙碌保留 `waiting_core`。
  - **驗證結果**：(1) `npm run verify` 12/12 關卡全數通過（33 支 JS 語法無誤、雙語 478 鍵 100% 對齊、0 禁用詞，含新增 Stage 6 情境 27 涵蓋 12 種待決狀態、擁有者分流、優先序、雙吞噬清理冪等與共享保護、0 手牌時針／天使飛翔未結算、快進雙條件門檻與線上觀戰加速）；(2) Playwright 雙協定（`HTTP` 與 `file://`）實測通過：`index.html` 進入 5P R1 互動正常、`modern.html` 轉向保留查詢與雜湊、6 組視口 × 雙語 0 錯誤與 0 溢出；(3) `npm run test:ws` 線上 WebSocket E2E 將於推送後自 GitHub Actions `Run WebSocket end-to-end tests` 步驟獨立核對實際測試輸出。

### 2026-12-29
- **`refactor(ui,settings,core,docs): 完整移除單機 45 秒逾時自動代打（HumanTurnTimeoutGuard）`**
  - **問題原因**：單機對陣 AI 不存在卡住他人的問題；既有 `HumanTurnTimeoutGuard`（預設關閉、固定 45 秒、無可見倒數）開啟後反易中斷玩家長考或誤略過受詛者／天使守護異能，且每次新增待決狀態都須跨多檔同步維護。未來真正需要逾時裁決的是多人連線模式，須由 Phase 3B 伺服器端權威計時處理，無法複用客戶端單機計時器。
  - **修改目標**：(1) 完整移除 `HumanTurnTimeoutGuard` 實作、所有呼叫掛鉤、`#auto-play-timeout-toggle` 設定開關、`UI_CONFIG.AUTO_PLAY_TIMEOUT` 與中英文語系鍵，不保留空殼相容層；(2) 於 `js/ui/ui_settings.js` 原位以安全 `try/catch` 靜默清除舊 `localStorage` 鍵 `eaten_auto_play_timeout`（例外不得影響初始化）；(3) 完整保留情境 19 天使明牌測試、`AutoNextRoundTimer`、`AnimationController`、`EffectQueue`、`GameScheduler` 與觀戰快進機制；(4) 同步更新 `docs/ARCHITECTURE.md`、`docs/IMPROVEMENT_PLAN.md` 並於本文件追加紀錄（不改寫過往歷史條目）。
  - **改動檔案**：`js/ui/ui_settlement.js`、`js/ui/ui_settings.js`、`index.html`、`js/core/game.js`、`js/ui/ui_components.js`、`js/ui/ui_modals.js`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage6_ui.js`、`docs/ARCHITECTURE.md`、`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`（共 12 檔；未修改任何核心規則、能力數值、AI 策略、`AutoNextRoundTimer`、`AnimationController`、`EffectQueue`、`GameScheduler`、`server/` 或素材）。
  - **防踩雷決策**：
    1. 單機模式不設客戶端逾時代打保險；多人權威逾時一律由伺服器端（Phase 3B）實作，避免客戶端雙軌計時衝突。
    2. 清除舊版 `eaten_auto_play_timeout` 鍵時必須包覆 `try/catch` 並先檢查 `localStorage.removeItem` 存在，確保隱私模式或儲存異常時不阻斷遊戲初始化。
  - **驗證結果**：(1) 殘留掃描（`rg`）除 `js/ui/ui_settings.js` 舊鍵安全清理與 `scripts/checks/stage6_ui.js` 情境 26 防回歸斷言外 0 命中；(2) `npm run verify` 12/12 關卡全數通過（33 支 JS 語法無誤、雙語 478 鍵 100% 對齊、0 禁用詞、情境 19 天使明牌完整保留、情境 26 驗證 `localStorage.removeItem` 例外不阻斷初始化且無 `HumanTurnTimeoutGuard`／`AUTO_PLAY_TIMEOUT`）；(3) Playwright 雙協定（`HTTP` 與 `file://`）驗證通過：`modern.html` 轉向保留查詢與雜湊、預植 `eaten_auto_play_timeout` 於載入時已清除、`#auto-play-timeout-toggle` 與 `HumanTurnTimeoutGuard` 皆不存在，6 組視口 × 雙語 0 錯誤、0 水平／頂欄溢出、0 非 favicon 404；(4) 雲端 `server/` 連線測試（`test:ws`）待推送後由 GitHub Actions CI 執行確認。
- **`feat(ui,modern,css): 鐘面改回正常顯示（移除預設超框放大）與 UI/UX 互動引導精進`**
  - **問題原因**：(1) `Board.getStageMetrics()` 將鐘面初始基準直徑硬乘桌機 `1.38`／行動 `1.28`（且 `modern_intro.js` 退場額外推鏡至 `1.12`），導致開局即使 `zoom = 1.0` 外圈羅馬數字仍超框裁切；(2) 出牌階段未選牌時 `#confirm-move-btn` 仍顯示低對比「確認出牌」，缺乏「先選一張牌」步驟引導；(3) `style_extras.css` 全域隱藏頂欄 `#deck-info .hud-label-text`，造成局次／回合／牌庫數字缺標籤；(4) `modern.css` 全域金色實心按鈕規則誤套至 `#start-game-btn` 與 `.intel-hub-tab`，讓對局中「開始新遊戲」權重過高、左側單顆分頁拉成金色寬條且文字「進度」語意不明；(5) 重要戰報閒置態佔用左側高度並重複「（點擊查看詳細日誌）」提示；(6) 鐘面縮放控制列缺少倍率讀數且未偏移態置中鍵對比偏高，手牌齒輪字級偏小且牌力色缺少工具提示，中央珍貴小時卡 `★` 偏小。
  - **修改目標**：(1) 移除 `modern_board.js` 初始 `1.38`／`1.28` 額外放大（行動端改 `Math.min(w * 0.96, h * 0.84)`）並將 `modern_intro.js` 退場維持 `scale = 1.0`；(2) 新增 `syncConfirmMoveButtonState()` 與 `ui.buttons.select_card_first`／`select_two_cards` 雙語鍵（同步更新 `data-i18n` 防語系覆寫），提高禁用態對比與行動端透明度（`0.65`）；(3) 頂欄 `.hud-label-text` 補上 `ui.hud.*` 雙語鍵並改為僅在 `max-width: 1180px` 或 `max-height: 520px` 隱藏，寬桌機恢復標籤；(4) 將 `.start-game-btn` 與 `.intel-hub-tab` 排除於全域金色實心按鈕規則，前者降為暗色描邊次要膠囊、後者改名「能力與進化」（`Abilities`）並避免單顆撐滿整列；(5) 重要戰報閒置態去重複提示並於桌機收合為單行標題列（維持 `aria-live="polite"` 並同步 `syncDesktopDrawerMaxHeights()`）；(6) 新增 `#clock-zoom-level` 即時倍率顯示（`1.0×`）與未偏移態置中鈕降對比；(7) 手牌 `.card-gear` 放大至 `0.74rem`、補上牌力區間 `title` 工具提示，並放大中央珍貴小時卡 `★` 標記；(8) 新增 Stage 6 情境 26 回歸測試。
  - **改動檔案**：`js/modern/modern_board.js`、`js/modern/modern_intro.js`、`js/ui/ui_hand_drag.js`、`js/ui/ui.js`、`js/ui/ui_hud_fx.js`、`index.html`、`locales/zh-TW.js`、`locales/en-US.js`、`styles/modern.css`、`styles/style_extras.css`、`styles/modern_hand_responsive.css`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`（共 13 檔；未修改核心遊戲規則、角色能力數值、AI 策略、`js/core/`、`server/` 或素材）。
  - **防踩雷決策**：
    1. 鐘面預設基準直徑維持 `1.0` 倍（不硬乘 `1.38`/`1.28`），外圈羅馬數字直徑必須在 `zoom = 1.0` 時完整落於畫布內。
    2. `syncConfirmMoveButtonState()` 切換按鈕文字時必須同步更新 `data-i18n` 屬性，避免 `i18n.applyTranslations()` 將「先選一張牌」覆寫回「確認出牌」。
    3. 桌機重要戰報閒置收合須採 `max-height: 0; opacity: 0; overflow: hidden` 視覺隱藏（不可移除節點），以確保 `aria-live="polite"` 螢幕閱讀器通知維持有效，且渲染後同步呼叫 `syncDesktopDrawerMaxHeights()`。
  - **驗證結果**：`npm run verify` 12/12 關卡全數通過（33 個 JS 語法、雙語 480 鍵 100% 對齊、增量 diff 0 禁用詞、56 場壓測 0 例外／0 死鎖、Stage 5 單一入口與 `modern.html` 轉向斷言、Stage 6 新增情境 26、Stages 7–12 全數通過）；3 支異動 CSS 檔大括號平衡（`modern.css` `225/225`、`style_extras.css` `700/700`、`modern_hand_responsive.css` `541/541`）；Playwright 無頭 Chrome 實測 HTTP 與 `file://` 雙協議全數通過（`modern.html?noDevPicker=1&room=TEST#frag` 保留參數與 Hash、`index.html` 5P R1 確認出牌「先選一張牌 ↔ 確認出牌」切換、縮放 `1.0× ↔ 1.2×` 與置中、戰報閒置單行收合與點擊開啟日誌、左側「能力與進化」緊湊按鈕、中英文 × 6 組必檢視口 `1920×1080`／`1280×600`／`1024×680`／`375×667`／`844×390`／`900×480` 皆 0 水平溢出、0 頂欄溢出、鐘面外圈完整落框、0 `pageerror`／0 `console error`／0 404）；多人伺服器 `test:ws` 交由推送後 GitHub Actions CI 執行驗證。

### 2026-12-28
- **`docs(agents)`: 釐清大量檔案調查範圍與數量門檻**
  - **問題原因**：原有 `AGENTS.md` 已要求避免無差別深度掃描並允許必要的定向追查，但未明確界定「大量檔案」；代理可能因此過度保守，或把除錯需要誤解為可任意擴大搜尋。
  - **修改目標**：明確區分有證據支持的定向調查與需事先取得確認的大規模掃描，讓代理能沿呼叫鏈、資料流、模組依賴及測試證據追查根因。
  - **改動檔案**：`AGENTS.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：以單次無差別列舉／讀取超過 20 個檔案，或跨越 3 個以上頂層目錄且無法逐一說明關聯，作為大規模調查的風險參考門檻；數量不是定向追查的硬上限。即使獲准擴大調查，也不等於取得額外檔案的修改授權。
  - **驗證結果**：已核對 `AGENTS.md` 與本紀錄的定義一致；本次只修改規範及變更紀錄，未修改程式碼、測試或素材。


### 2026-12-27
- **`feat(server,online): Phase 3A 導入單一權威 stateVersion、比牌前／終態分離、事件缺口分級補救與局末 lastRoundSummary 同步`**
  - **問題原因**：(1) `server/game_engine.js` 與 `server/index.js` 缺乏單調遞增 `stateVersion` 與 `matchId`，客戶端無法攔截亂序或舊封包覆蓋；(2) `playMinuteCard()` 同步完成結算與換局後一次下發終態快照，`ui_online_lobby.js` 先呼叫 `renderOnlineState()` 覆寫盤面才觸發比牌動畫，導致提前劇透終態；(3) `events[]` 缺乏唯一 `eventId` 與快照界線 `eventThroughId`，且 `processEvents()` 遺漏多類事件並缺乏缺口偵測與 `RESUMED` 水位延續策略；(4) `getStateForController()` 未導出凍結的 `lastRoundSummary`、`scoreHistory`、`lastCatchUpInfo`，`ROUND_ENDED` 亦未連動 `showRoundReadyModal()`（且 `adaptServerStateToLocal()` 未映射 `pendingAction`），`_runWithDiff()` 拋錯後缺乏 Fail-Closed 故障隔離。
  - **修改目標**：(1) 建立 `HeadlessGameEngine.stateVersion` 為唯一版本權威（搭配 `matchId` 與受控 `bumpRoomStateVersion()`），房間層不設第二計數器並頂層對齊輸出 `stateVersion`／`eventThroughId`；(2) 統一經由 `_emitEvent()` 簽發單調 `eventId`，並於 `_runWithDiff()` 實作 `_diffDepth` 重入保護與 Fail-Closed 故障隔離（`isFaulted` / `ENGINE_FAULTED`：拋錯時丟棄未提交事件與計時器、不推進版本並封鎖全部指令與 `GAME_STATE` 廣播，僅允許房主重開恢復；明確不宣稱無損還原 `this.gs`）；(3) 客戶端分離 `highestReceivedStateVersion`（入口閘門）與 `lastAppliedStateVersion`（畫面提交），比牌期間保留前置盤面並沿用五參數 `playMinuteClashAnimation()`，事件缺口後呼叫 `resetPlayerStatsTracking()` 並依三類 10 種事件分級矩陣處理，`RESUMED` 保留整場 `lastReplayedEventId` 與 `lastShownRoundReadyKey`；(4) 導出凍結公開 `lastRoundSummary`／`scoreHistory`／`lastCatchUpInfo`（嚴守戰爭迷霧），映射完整 `pendingAction`，並讓 `ROUND_ENDED` 結算彈窗確認回呼即時讀取 `state.latestState` 與 `nextRoundVote.votedByMe` 防重複投票。
  - **改動檔案**：`server/game_engine.js`、`server/index.js`、`js/ui/ui_online_lobby.js`、`scripts/checks/stage8_victory_accounting.js`、`scripts/checks/stage6_ui.js`、`server/test_client.js`、`docs/MULTIPLAYER_PROTOCOL.md`、`docs/ARCHITECTURE.md`、`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`（未修改 `js/core/` 遊戲規則、角色能力數值、AI 策略或語系檔）。
  - **防踩雷決策**：(1) 單一版本權威必須由 `HeadlessGameEngine` 獨占，房間層只能藉 `lastBroadcastStateVersion` 在非引擎廣播時呼叫一次 `bumpRoomStateVersion()`；(2) 比牌暫緩期間收到新封包必須先比對 `highestReceivedStateVersion` 而非 `lastAppliedStateVersion`，避免亂序舊包覆蓋較新暫存終態；(3) VM 沙盒內含閉包計時器與 PRNG 狀態，未改動 `js/core/` 前不可將丟棄事件緩衝區誤稱為完整交易回滾，一律採 Fail-Closed 鎖定；(4) 同批含 `ROUND_ENDED` 時不得將 `UPDATE_GP_MP` 重置差值當作受擊浮字或傷害日誌播出。
  - **驗證結果**：`node --check` 4 支修改腳本全數通過、`rg -n "eventBuffer\.push" server/game_engine.js` 確認僅保留 `_emitEvent()` 單一入口；`npm run verify` 12/12 全數通過（含 Stage 2 雙語 475 鍵 100% 對齊與增量 diff 0 禁用詞、Stage 6 情境 19 相容與情境 25、Stage 8 同步序號與 Fail-Closed 故障隔離）；Playwright 通過本機 HTTP `index.html`、`modern.html?foo=1#bar` 轉向、`file://` 直開 `index.html` 與 6 組視口矩陣（`1920×1080`、`1280×600`、`1024×680`、`375×667`、`844×390`、`900×480`）皆 0 console/page error、0 橫向溢位。（`server/test_client.js` 之 `test:ws` 由推送後 GitHub Actions CI 執行驗證。）

### 2026-12-26
- **`refactor(ui,css,docs): Phase 2.5 第二階段收尾清理、邊界防護與文件一致性對齊`**
  - **問題原因**：第二階段最終審查與文件盤點發現：(1) `renderClockFace()`／`renderDrawnHourCards()` 在 PixiJS 就緒短路時仍於每次 `updateUI()` 重複執行 `querySelectorAll`／`querySelector`，且 `updateUI()` 每次無條件呼叫 `syncLeftSidebarVisibility()` → `syncDesktopDrawerMaxHeights()` 觸發重排並查詢已移除的 `.hud-drawer-right`；(2) 仍殘留零呼叫函式（`getUIDistance()`、`getPlayerClockScreenCoords()`）、死綁定（`.version-switch-details`、`classicLogDetails.open`）與已退役／重複 CSS 規則（版本切換、雙份粒子消散、`.hud-drawer-right`、`#side-panel-details`、舊線上內嵌格、`.is-committing`、`.effect-shield-hit-*`、`#story-modal-title`、孤立 `.clock-locked-gem`、`.avatar-*`），且 `index.html` 存檔碼匯出區仍寫死行內 `style="..."`；(3) `AutoNextRoundTimer.applyModeChange()` 在 `isWaitingEffects === true` 時未重算模式時長，`EffectQueue.cancelVisualEffects()`／`clear()` 未支援被移除佇列項之 `onCancel` 通知；(4) `HumanTurnTimeoutGuard` 未排除 `isOnlineMatch === true` 且漏檢他人 `waitingHourChoicePlayerId` 與 `waitingAngelHumanBidFirst`，`ui_online_lobby.js` `disconnect()` 未清除 `__HUMAN_PLAYER_ID_OVERRIDE`；(5) `docs/ARCHITECTURE.md`、`docs/IMPROVEMENT_PLAN.md`、`docs/MULTIPLAYER_PROTOCOL.md` 落後於單一入口 32 支腳本、12 道驗證關卡、時針頂牌置換與多人同步邊界。
  - **修改目標**：(1) 新增 `_pixiHiddenClockCleaned`／`_pixiHiddenClockCenterCleaned`／`_lastSyncedPureMode` 旗標達成首輪清理後 O(1) 短路與按需左欄重算，並移除 `modern_board.js` 中 `.hud-drawer-right` 查詢與全部零呼叫死碼；(2) 清理 5 支 CSS 零引用殘留規則，並將 `index.html` 存檔碼匯出區改套既有 `.save-code-export-*` class（移除行內樣式並於 CSS 預設隱藏輸出框）；(3) 補齊 `EffectQueue` 的 `onCancel` 取消通知、`AutoNextRoundTimer.applyModeChange()` 之 `isWaitingEffects` 分支、`HumanTurnTimeoutGuard` 線上阻擋與本人歸屬核對、`ui_online_lobby.js` `disconnect()` 席位覆寫清除；(4) 同步對齊 `ARCHITECTURE.md`、`IMPROVEMENT_PLAN.md`、`MULTIPLAYER_PROTOCOL.md`（含階段編號對照表、Stage 12、Collector AI 歸檔與第三階段前同步邊界摘要），並擴充 `stage6_ui.js` 情境 23／24 回歸測試。
  - **改動檔案**：`js/ui/ui_components.js`、`js/modern/modern_board.js`、`js/modern/modern_intro.js`、`js/ui/ui.js`、`js/ui/ui_hud_fx.js`、`js/ui/ui_animations.js`、`js/ui/ui_settlement.js`、`js/ui/ui_online_lobby.js`、`index.html`、`styles/modern.css`、`styles/modern_hand_responsive.css`、`styles/modern_components.css`、`styles/style_extras.css`、`styles/style_modals_fx.css`、`scripts/checks/stage6_ui.js`、`docs/ARCHITECTURE.md`、`docs/IMPROVEMENT_PLAN.md`、`docs/MULTIPLAYER_PROTOCOL.md`、`docs/CHANGELOG.md`（共 19 檔；未修改遊戲規則、能力數值、AI 策略、`locales/*.js` 與 `server/*.js`）。
  - **防踩雷決策**：
    1. `renderClockFace()`／`renderDrawnHourCards()` 短路記憶旗標在進入無 `window.Board` 降級路徑時必須重設為 `false`，確保未來恢復 PixiJS 時會重新清除殘留 DOM。
    2. `EffectQueue.cancelVisualEffects()` 與 `clear()` 移除未執行項目時只呼叫 `onCancel(reason)`、絕不呼叫 `onComplete()`，避免誤推進業務流程。
    3. `HumanTurnTimeoutGuard` 屬單機輔助功能，一律阻擋 `isOnlineMatch === true` 並核對 `waiting*PlayerId` 歸屬；多人逾時裁決留待第三階段由伺服器權威處理。
    4. 清理 `.is-committing` 時僅移除獨立規則與 `:not(.is-committing)` 修飾詞，完整保留原有 hover／selected 互動規則；清理 `style_extras.css` 時保留 `.save-code-export-*`、`.rank-1`～`.rank-3` 與共用選擇器群組。
  - **驗證結果**：`npm run verify` 12/12 關卡全數通過（33 個 JS 語法、雙語 475 鍵 100% 對齊、0 禁用詞、56 場壓力測試 0 例外／0 死鎖、Stage 5 單一入口／`modern.html` 轉向參數／26 圖示／60 資源無斷鏈、Stage 6 擴充情境 23／24、Stages 7–12 全數通過）；5 支異動 CSS 檔大括號平衡（`modern.css` `221/221`、`modern_hand_responsive.css` `539/539`、`modern_components.css` `217/217`、`style_extras.css` `698/698`、`style_modals_fx.css` `150/150`）；增量 diff 禁用詞檢查 `0` 筆；Playwright 無頭 Chrome 實測 HTTP 與 `file://` 雙協議（`modern.html?noDevPicker=1&room=TEST#frag` 保留參數與 Hash、`index.html` 5P R1 PixiJS 畫布 `1244×515` 且隱藏鐘面節點維持 `0`、設定頁存檔碼匯出區零行內樣式且預設隱藏／點擊可匯出、6 組必檢視口 `1920×1080`／`1280×600`／`1024×680`／`375×667`／`844×390`／`900×480` 全數 0 水平溢出且頭尾可見），0 `page_errors`／0 `failed_reqs`／0 `console_errors`；本機未安裝 `server/node_modules`，多人伺服器 `test:ws` 交由 GitHub Actions CI 執行。

### 2026-12-25
- **`refactor(modern,ui,css): 經典 DOM 版退役後清理 — 短路隱藏鐘面 DOM、保留轉向參數與移除舊殘留碼`**
  - **問題原因**：子階段 0 退役 `classic.html` 後審查發現：(1) `index.html` 仍保留隱藏的 `#clock-face > *:not(#modern-board)`，每次 `updateUI()` 皆無效重建不可見的 `.clock-spot`、`.token` 與中央卡片 DOM，且 `tutorial_mode.js` 的 `showPenaltySpotlight()` 查詢 `.clock-spot` 缺少可見性檢查；(2) `modern.html` 跳轉 `index.html` 時未保留查詢參數（如 `?room=...`、`?noDevPicker=1`）與 `#hash`；(3) JS 與樣式表仍殘留已不存在的經典 DOM ID 綁定（`btn-show-played`、`btn-show-score`、`btn-show-history`、`player-history-panel`、`btn-open-log-modal`、`connection-lines`、`player-history-list` 渲染器）、`drawSinTargetLines()`、`--hand-bg-image` 與多段僅服務經典 DOM 的樣式。
  - **修改目標**：(1) 新增 `isModernPixiBoardActive()`，在 PixiJS `window.Board.app` 就緒時短路 `renderClockFace()` 與 `renderDrawnHourCards()`（保留 `checkAndTriggerClockBlurIn()` 與無 `Board` 降級相容），並於 `showPenaltySpotlight()` 補齊 `isElementVisible()` 檢查；(2) `modern.html` 轉向保留 `window.location.search` 與 `window.location.hash` 並更新 `stage5_html.js` 斷言；(3) 精準移除已確認無引用的經典 DOM 殘留 JS／CSS，完整保留 `uiMinuteHistory` 資料、`resetMinuteHistory()`、`recordMinuteHistoryIfNew()`、`resetRightPanels()`、`renderPlayedCardsPanel()`、`handleOpenLogModal` 事件委派、`getClockSpotEraDotsState`、`.hand-display` 與 `style_extras.css` 共用語意選擇器群組；(4) 新增 `stage6_ui.js` 情境 24 回歸測試。
  - **改動檔案**：`js/ui/ui_components.js`、`js/ui/tutorial_mode.js`、`modern.html`、`scripts/checks/stage5_html.js`、`js/ui/ui.js`、`js/ui/ui_animations.js`、`js/ui/ui_panels.js`、`js/ui/ui_hud_fx.js`、`js/ui/ui_hand_drag.js`、`styles/style.css`、`styles/modern_hand_responsive.css`、`styles/style_extras.css`、`styles/style_modals_fx.css`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`（未修改遊戲規則、能力數值、AI 策略或雙語字典）。
  - **防踩雷決策**：
    1. `renderClockFace()` 短路前必須維持呼叫 `checkAndTriggerClockBlurIn(gameState)` 並清除殘留 `.clock-spot`／`.active-round-arrow`／`.clock-locked-counter`，避免視覺浮現觸發遺失或 DOM 殘影。
    2. 清理 `#player-history-list` 僅移除 DOM 繪製與快取，不可刪除 `uiMinuteHistory` 與 `recordMinuteHistoryIfNew()`，確保棄牌紀錄彈窗（`#discard-player-history-list`）與存檔碼還原正常。
    3. `modern.html` 轉向必須保留 `location.search` 與 `location.hash`，並由 `stage5_html.js` 斷言防護避免舊連結參數遺失。
  - **驗證結果**：`npm run verify` 12/12 關卡全數通過（含 Stage 2 雙語 475 鍵對齊與 0 禁用詞、Stage 5 單一入口／`modern.html` 轉向參數斷言、Stage 6 新增情境 24）；4 支異動 CSS 檔大括號平衡；Playwright 無頭 Chrome 實測 HTTP 與 `file://` 雙協議（`modern.html?noDevPicker=1&room=TEST#frag` 保留參數與 Hash、`index.html` 5P R1 隱藏鐘面節點為 0 且 PixiJS 畫布正常、棄牌紀錄彈窗與日誌彈窗事件委派正常、6 組必檢視口 0 水平溢出），0 `pageerror`／0 404／0 `console_errors`；本機未安裝 `server/node_modules`，多人伺服器 `test:ws` 交由 GitHub Actions CI 執行。
- **`feat(flow,timer,ui,settings): 第二階段（單一 PixiJS 入口）— 觀戰四態判定、EffectQueue 契約補齊、三排程快進狀態機與設定三模式`**
  - **問題原因**：(1) 缺乏兩層式觀戰與阻擋分類，AI 計算／核心排程或過期 ID 易被誤判為人類待決操作，且 0 手牌角色仍可能持有可發動能力（如時針移底、受詛者遠距護盾守護、天使守護／時針覺醒）；(2) `EffectQueue.clear()` 會靜默清除等待者與 `onComplete`，且 `triggerFloat()` 的原生 `setTimeout` 不受 `pause()` 控制；(3) `AutoNextRoundTimer.start()` 與 `startRound()` 原在防呆前即呼叫完整 `stop()`，會誤取消進行中的快進與合法 `openingStart`；(4) 比牌演出尾段寫死 5s 且缺乏外部時序注入，單一入口設定頁亦缺少三模式切換與快進入口。
  - **修改目標**：(1) 於 `config.js` 集中 `SPECTATOR_AUTO_NEXT_MS (900ms)` 與 `MINUTE_CLASH_TIMING`（一般 2.0s/8500ms、觀戰 0.8s/7500ms），實作統一 6 層優先次序的 `getHumanSpectatorStatus()` 與 `getFastForwardBlockReason()`（異常殘留旗標歸類 `invalid_state` 避免死鎖）；(2) 強化 `EffectQueue` 新增 `category`（`'visual' | 'flow'`）、可暫停管理的 `scheduleVisualTimer()`、`cancelVisualEffects()`、`_settleWaiter()` 五路單次鎖契約與確定性 `clear()` 取消語義，並將 `playMinuteClashAnimation()` 改為接收外部 `timingOpts` 與單次完成鎖（保留 Reduced Motion）；(3) 將 `AutoNextRoundTimer` 拆為 `opening`／`roundEnd`／`fastForward` 三組獨立排程與 8 態快進狀態機，提供原子化 `cancelFastForward()`、`applyModeChange()`、`startRound()` 兩段式防呆與明確核心事件通知點（零輪詢）；(4) 於單一入口 `index.html`、`style_extras.css`、`ui_settings.js` 與雙語字典新增 `smooth`/`relaxed`/`manual` 三模式 Radio（含 `localStorage` 異常降級與換行防溢出）及 `#fast-forward-round-btn` 快進／取消按鈕（零行內樣式）。
  - **改動檔案**：`js/core/config.js`、`js/ui/ui_animations.js`、`js/ui/ui_hud_fx.js`、`js/ui/ui_settlement.js`、`js/core/game.js`、`js/ui/ui_components.js`、`js/ui/ui.js`、`index.html`、`styles/style_extras.css`、`js/ui/ui_settings.js`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`（共 14 檔；未修改遊戲規則、能力數值或 AI 策略，未觸碰 `penalty.js`、`abilities.js`、`ai_engine.js`、`modern_board.js`、`modern.html`）。
  - **防踩雷決策**：
    1. `startRound()` 必須先通過 `gameEnded`、`phase !== 'idle'` 與 `hasPending` 檢查後，才以顯式型別檢查呼叫 `AutoNextRoundTimer.onRoundStarting()`（不使用 `??` fallback），且 `onRoundStarting()` 絕不取消進行中的快進。
    2. 已吞噬玩家若異常殘留歸屬人類的布林待決旗標，統一歸類為 `invalid_state`（`stale_prompt_for_ejected_human`），不誤報 `human_input` 亦不盲目放行撞 `startRound()`。
    3. 快進啟動僅呼叫 `EffectQueue.cancelVisualEffects()`，嚴禁呼叫全域 `EffectQueue.clear()`；所有終止狀態（`cancelled`/`blocked`/`completed`/`ended`）皆由 `cancelFastForward()` 一次原子寫入後才更新 UI。
    4. `manual` 模式永不自動推進（含觀戰），但絕不取消合法的 `openingStart`；`relaxed → smooth` 收斂剩餘時間至新上限，`smooth → relaxed` 保留已經過時間。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（33 個 JS 語法、雙語 475 鍵 100% 對齊、0 禁用詞、關卡 5 單一入口檢查通過、關卡 6 新增情境 23a–23f 全數通過、關卡 7–12 全數通過）；無頭 Chrome CDP 實測 `file:// index.html`（含 `1920×1080`、`1280×600`、`1024×680`、`375×667`、`844×390`、`900×480` 6 視口矩陣無溢出、三模式重整持久化、`localStorage` 寫入拋錯降級、中英切換、Reduced Motion、`manual` 不取消 `openingStart`、被吞噬一鍵快進至第 2 局結算、比牌一般 2.0s/觀戰 0.8s 尾段與點擊跳過）與 `file:// modern.html` 轉向全數通過，0 `pageerror`／0 `console error`。
- **`refactor(entry,tests,docs): 子階段 0 退役經典 DOM 版並確立 index.html 單一 PixiJS 正式入口`**
  - **問題原因**：長期同時維護現代 PixiJS 版（`index.html`）與經典 DOM 版（`classic.html`）增加分支判斷、雙入口同步成本與重複驗收負擔；依專案新決策正式退役 `classic.html`，只保留 `index.html` 作為唯一正式入口（保留 `modern.html` 舊連結相容跳轉）。
  - **修改目標**：(1) 刪除 `classic.html` 並移除 `index.html` 設定頁切換入口、`credits.html` `?from=classic` 返回分支、`vite.config.ts` 複製項目、`README.md` 雙軌描述、`dev_mode_picker.js` 經典版備援分支（改為找不到 `#nav-interactive-tutorial-btn` 時安全警示返回不拋未處理錯誤）；(2) 更新 `scripts/verify.js`、`stage2_locales.js`、`stage5_html.js`、`stage6_ui.js` 為單一入口檢查，並於 `stage5_html.js` 新增退役防回歸斷言（不攔截 `modern.html` 合法跳轉）；(3) 同步更新 `AGENTS.md`、`docs/ARCHITECTURE.md`、`docs/PROJECT_HANDOVER_NOTES.md`、`docs/ANGEL_DESIGN.md`、`docs/IMPROVEMENT_PLAN.md`、`ai_studio/AI_STUDIO_SYSTEM_PROMPT.md`、`ai_studio/build_context_bundle.js` 與本文件防踩雷清單（第 15、19、22 條）。
  - **改動檔案**：刪除 `classic.html`；修改 `index.html`、`credits.html`、`vite.config.ts`、`js/ui/dev_mode_picker.js`、`README.md`、`scripts/verify.js`、`scripts/checks/stage2_locales.js`、`scripts/checks/stage5_html.js`、`scripts/checks/stage6_ui.js`、`AGENTS.md`、`docs/CHANGELOG.md`、`docs/ARCHITECTURE.md`、`docs/PROJECT_HANDOVER_NOTES.md`、`docs/ANGEL_DESIGN.md`、`docs/IMPROVEMENT_PLAN.md`、`ai_studio/AI_STUDIO_SYSTEM_PROMPT.md`、`ai_studio/build_context_bundle.js`（共 18 檔；確認未觸碰 `modern.html`、`styles/style*.css`、`js/ui/ui_animations.js`、`js/ui/ui_components.js`）。
  - **防踩雷決策**：
    1. 保留 `modern.html` 相容跳轉頁，並在 `stage5_html.js` 明文確認其維持跳轉至 `index.html`。
    2. 保留仍被 `index.html` 引用的共用樣式（`styles/style.css`、`styles/style_modals_fx.css`、`styles/style_extras.css`）與共用 UI 模組，避免誤刪。
    3. `stage5_html.js` 保留 `--hand-bg-image` 防 `/styles/assets/` 404 斷言，僅移除經典版 DOM 棋子專用斷言。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（33 個 JS 語法、雙語 467 鍵 100% 對齊、0 禁用詞、關卡 5 單一入口與 `modern.html` 跳轉檢查通過、關卡 6 全情境通過、關卡 11–12 通過）；無頭 Chrome CDP 實測 3 項 `file://` 情境全數通過（`index.html` PixiJS 畫布／自動進 R1／出牌／設定頁無經典版切換、`modern.html` 自動轉向 `index.html`、`credits.html?from=classic` 返回連結固定指向 `index.html`），0 `pageerror`／0 `console error`。
- **`docs(agents): 新增「附條件同意必先補齊規格再二次確認」與分階段逐段確認專案守則`**
  - **問題原因**：[`AGENTS.md`](file:///d:/MyGameProject/Eaten-into-Memory/AGENTS.md) 原第 4 條未明文界定「原則同意但附帶補充條件／待釐清規格」屬於尚未放行狀態，導致代理誤判直接進入改檔，跳過修訂規格的二次確認。
  - **修改目標**：於 `AGENTS.md` 第 4 條補列兩項子條款（附條件同意必先補齊規格再二次確認、分階段任務逐段確認），並同步寫入本文件防踩雷清單第 21 條。
  - **改動檔案**：`AGENTS.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：凡回覆含補充條件、修正意見或待釐清規格（即使文末提到可先推進某階段），一律先輸出逐條納入條件的修訂版實施規格（含改動檔案、函式與驗收標準），待使用者再次明確確認後方可修改任何檔案。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（增量禁用詞 0 筆）。
- **`fix(flow,ui): 第一階段規格收斂修補——單一開局協調器 GameOpeningCoordinator、開局與視覺兜底暫停恢復及 file:// 雙入口實機驗證`**
  - **問題原因**：複查第一階段提交 `8e49123` 與審訂文件後發現 3 項細節缺口：(1) 雖統一呼叫 `AutoNextRoundTimer.scheduleOpeningStart()`，但仍有 5 處直接傳參呼叫，未收斂為單一開局協調責任點；(2) `AutoNextRoundTimer.pause()` 清除 `openingTimerId` 時未保留 `isOpeningPending` 與剩餘毫秒，若玩家於開局 350ms 內開啟彈窗或懸停戰報欄，關閉後會遺失自動進入 R1；(3) `EffectQueue.beginVisualEffect()` 內部的兜底計時器未隨 `pause()` 凍結，暫停超過 600ms～1200ms 會提前釋放視覺鎖。此外尚缺 `file://` 雙入口真實瀏覽器執行期驗證。
  - **修改目標**：(1) 新增唯一開局協調責任點 `window.GameOpeningCoordinator`，其餘 5 處（`ui.js`、`modern_intro.js`、`dev_mode_picker.js`、`tutorial_mode.js`、`game.js`）改為僅送出 `notify(...)` 事件通知；(2) `AutoNextRoundTimer` 補齊 `isOpeningPending`、`openingDeadlineAt`、`openingRemainingMs` 與 `_armOpeningTimer()` 支援開局暫停／恢復不遺失；(3) `EffectQueue` 的 `beginVisualEffect()` 兜底計時器納入 `pause()`／`resume()` 凍結與恢復剩餘毫秒；(4) 補齊 `stage6_ui.js` 情境 22 斷言並以無頭 Chrome CDP 實測 `file://` 雙入口。
  - **改動檔案**：`js/ui/ui_settlement.js`、`js/ui/ui_animations.js`、`js/ui/ui.js`、`js/modern/modern_intro.js`、`js/ui/dev_mode_picker.js`、`js/ui/tutorial_mode.js`、`js/core/game.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 外部模組一律透過 `GameOpeningCoordinator.notify('initialized' | 'intro_closed' | 'round_ready_confirmed', gs)` 通知狀態完成，禁止直接呼叫 `AutoNextRoundTimer.scheduleOpeningStart()`（已由 `stage6_ui.js` 情境 22d 靜態斷言把關）。
    2. 暫停保護須同時覆蓋「開局排程」、「EffectQueue 視覺兜底」、「EffectQueue Watchdog」與「回合末倒數」四種計時器，避免玩家開啟彈窗或閱讀戰報期間任何一層計時器偷跑或提早解除。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（雙語 467 鍵 100% 對齊、0 禁用詞、情境 22c／22d 全過）；無頭 Chrome CDP 實測 4 項 `file://` 情境全數通過（`index.html` 一般模式自動進 R1、`index.html` 教學指南保留歡迎詞、`index.html` 開局開啟日誌暫停並於關閉後自動恢復進 R1、`classic.html` 一般模式自動進 R1 並成功出牌），0 `pageerror`／0 `console error`。
- **`feat(flow,ui): 第一階段單機流程改良——分針略過分離、單一開局自動進 R1 與事件驅動毫秒級回合自動推進`**
  - **問題原因**：(1) `#next-step-btn` 在分針選擇階段兼任「略過能力」並同步呼叫 `startRound()`，混雜能力選擇與開始新回合兩個階段，可能跳過處決結算；(2) 開局與換局按「準備完成」後仍停在 `phase: 'idle'` 要求額外補按「下一回合」；(3) 回合末 `AutoNextRoundTimer` 固定 `setInterval(..., 1000)` 倒數 7 秒，未等待視覺動畫真正播畢、亦無法精準控制 2.0s / 2.5s 毫秒級停留；(4) 純競標提前結束局次由 `postMinute` 直接進 `endGameRound()`，若未在準備新局完成後歸回 `phase = 'idle'`，新增的 `startRound()` 階段防重入檢查會誤擋新局。
  - **修改目標**：依審訂後三階段計劃完成第一階段（不更動遊戲規則、角色能力與 AI 策略）：(1) 徹底分離分針略過與 `#next-step-btn`，分針等待期間禁用 `#next-step-btn` 並提示決定移動（由浮動列／異能面板的「略過」按鈕單獨處理）；(2) `startRound()` 補齊 `gameEnded` 與 `phase !== 'idle'` 防重入檢查、`endGameRound()` 新局初始化完畢後歸回 `phase = 'idle'`，並透過單一開局排程入口 `AutoNextRoundTimer.scheduleOpeningStart()` 在一般遊戲、互動實戰教學與所有換局「準備完成」後自動進 R1（保留教學指南模式第 1 局歡迎詞不搶跑，且不改動純核心 `initializeGame()`）；(3) 擴充 `EffectQueue` 新增 `beginVisualEffect()` 與 `whenIdle(..., { maxWaitMs: 4000 })` 同時追蹤佇列工作與浮字／受擊／火花視覺動畫完成並附逾時保護；(4) 重構 `AutoNextRoundTimer` 為 `generationId`＋毫秒級 `deadlineAt`/`setTimeout` 排程（`smooth` 預設一般回合 2.0s、含吞噬或進化／天使覺醒之重大事件 2.5s，`relaxed` 3.5s/5.0s，`manual` 不自動），並整合彈窗／分頁、戰報欄懸停聚焦（`MajorEventBanner.isReading()`）與教學指南（`TutorialModeManager.isBlockingAutoAdvance()`）暫停恢復保護。
  - **改動檔案**：`js/core/config.js`、`js/core/game.js`、`js/core/penalty.js`、`js/core/abilities.js`、`js/ui/ui_animations.js`、`js/ui/ui_hud_fx.js`、`js/modern/modern_board.js`、`js/ui/ui.js`、`js/modern/modern_intro.js`、`js/ui/dev_mode_picker.js`、`js/ui/ui_components.js`、`js/ui/ui_settlement.js`、`js/ui/tutorial_mode.js`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. **單一開局排程責任點**：`doInitialize()` 僅在無開場動畫時呼叫 `scheduleOpeningStart()`；開場動畫進行中則交由 `ModernIntro.closeIntroOverlay()` 淡出後通知；`dev_mode_picker.js` 僅於無 `#nav-interactive-tutorial-btn` 的 `classic.html` 備援路徑呼叫。
    2. **佇列與視覺動畫分離追蹤**：`EffectQueue.whenIdle()` 同時檢查佇列與 `activeVisualEffects` 並附可暫停 4 秒 Watchdog；Watchdog 逾時會釋放殘留鎖並解除等待，絕不卡死流程。
    3. **毫秒級單一推進計時器**：`AutoNextRoundTimer` 以 `generationId` 廢棄舊計時器、以 `deadlineAt` 保存暫停剩餘毫秒，且直接呼叫 `startRound()` 避免模擬點擊副作用。
    4. **純競標換局歸零時機**：`endGameRound()` 必須在所有結算與新局初始化（含落後追趕與 `initialHandCount`）完成後才設 `gameState.phase = 'idle'`，不可提前解鎖。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（雙語 467 鍵 100% 對齊、0 禁用詞、關卡 4 56 場無頭對戰 0 例外／0 死鎖、關卡 5 雙入口與 26 圖示正常、關卡 6 更新第 5 項斷言並新增情境 22a～22d 回歸測試全過、關卡 11～12 全過）。

### 2026-12-22
- **`test(verify): 修復關卡 6 情境 16 推遲選卡斷言並補齊 PixiJS 銷毀安全與開發選單條件語法檢查`**
  - **問題原因**：提交 `4cfb33b` 為修復 PixiJS `pointerup` 事件棧內同步銷毀節點崩潰，將 `modern_board.js` 小時格與中央小時卡選卡改為 `setTimeout(..., 0)` 非同步執行，但未同步調整 `stage6_ui.js` 情境 16，導致同步斷言 `0 !== 1` 失敗並中斷關卡 6 後續情境 17–21；另新增的暫時開發啟動選單 `js/ui/dev_mode_picker.js` 尚未納入關卡 1 條件語法檢查。
  - **修改目標**：(1) 強化 `stage6_ui.js` 情境 16 的 `MockPixiContainer` 以模擬 PixiJS v7 `destroyed`/`transform=null` 與 `removeAllListeners()` 行為，注入可控佇列式 `setTimeout`／`clearTimeout` 驗證選卡確已推遲出事件棧且單擊僅觸發一次；(2) 補齊 `safeDestroyNode()`、`onTick()` 清理已銷毀節點與 `shakeToken()` 防回歸斷言；(3) 將 `js/ui/dev_mode_picker.js` 加入 `stage1_syntax.js` 的 `optionalSplitFiles`，兼顧現行語法檢查與未來刪檔免改腳本。
  - **改動檔案**：`scripts/checks/stage6_ui.js`、`scripts/checks/stage1_syntax.js`、`docs/CHANGELOG.md`。

### 2026-12-20
- **`feat(dev,tutorial): 新增暫時開發模式啟動選單並抑制實戰教學主動彈出教學指南視窗`**
  - **問題原因**：開發階段每次開啟遊戲需經過開場動畫與手動切換設定才能分別測試「教學指南」、「實戰教學」與「一般遊戲」；且 `[實戰教學]` 模式原先會每步主動彈出 `#tutorial-pointer-tooltip`（教學指南視窗）並將 `tutorialMode` 設為 `true`，導致實戰教學與教學指南視窗混疊。
  - **修改目標**：(1) 新增完全自包含的獨立檔案 `js/ui/dev_mode_picker.js` 並於 `index.html`／`classic.html` 掛載，開局即刻呈現三模式快速啟動選單（未來移除僅需刪除此檔與 2 處 `<script>` 標籤）；(2) `[實戰教學]` 改為設定 `tutorialMode = false`，自動推進時僅顯示頂部 `#tutorial-progress-banner`、手牌高亮與鐘面光圈 `#tutorial-spot-ring` 而不主動彈出 `#tutorial-pointer-tooltip`（手動點「提示」才單次顯示當前步驟，且第 2 局 R1 於頂部進度條補上「✦ 完成教學」按鈕）；(3) 順帶修補 `modern_intro.js` `launchInteractiveTutorial()` 原先誤選 `'5P'` 導致 `interactiveTutorial` 被重設為 `false` 的問題。
  - **改動檔案**：`js/ui/dev_mode_picker.js`、`js/ui/tutorial_mode.js`、`js/modern/modern_intro.js`、`js/ui/ui.js`、`styles/style_extras.css`、`index.html`、`classic.html`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：`dev_mode_picker.js` 採零外部 CSS／語系鍵值侵入設計，並支援 `window.DEV_MODE_PICKER_ENABLED = false` 或網址參數 `?noDevPicker=1` 跳過，確保未來移除或自動化腳本不留殘留。
- **`fix(modern): 修復 PixiJS 已銷毀節點存取 position 觸發 pixi.min.js:529 TypeError 崩潰`**
  - **問題原因**：PixiJS v7 執行 `DisplayObject.destroy()` 會將 `this.transform` 設為 `null`，後續任何 `.x`／`.y`／`.position` 讀寫都會在 `pixi.min.js:529` 拋出 `Cannot read properties of null (reading 'position')`。主要觸發途徑包含：(1) `shakeToken()` 的 GSAP timeline 仍在動畫中時，`syncTokens()` 因角色被吞噬／進化重建直接呼叫 `node.c.destroy()` 而未先中止 tween；(2) `drawSpots()` 與 `drawCenter()` 在 `pointerup` 回呼內同步觸發重繪並銷毀正在派發事件的節點；(3) `onTick()` 與 `pointerover`／`pointerout` 缺少 `.destroyed || !transform` 防護。
  - **修改目標**：於 `modern_board.js` 新增統一銷毀函式 `safeDestroyNode()`（先 `gsap.killTweensOf` 與清除監聽再 `destroy`）、於 `shakeToken()` 追蹤 `node.shakeTl` 與 `onUpdate` 自毀守衛、將選卡 `pointerup` 重繪以 `setTimeout(..., 0)` 移出 PixiJS 事件棧，並於 `modern_board.js` 與 `modern_intro.js` 的 `onTick()` 及指標回呼全面補齊 `.destroyed || !transform` 守衛。
  - **改動檔案**：`js/modern/modern_board.js`、`js/modern/modern_intro.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：凡銷毀 PixiJS 節點必須經由 `safeDestroyNode()` 先清 GSAP tween，且不可在 PixiJS 指標事件棧內同步銷毀當前派發目標。
- **`feat(ui,settings,css,locales): 手牌改回全階段常駐顯示，左側欄僅保留進化與日誌常駐其餘 4 項改為設定開關（預設關閉）`**
  - **問題原因**：依玩家操作回饋，出牌後自動收合手牌會中斷檢視剩餘牌組節奏，且現代版左側欄同時出現流程進度條、積分、角色與本回合出牌會造成畫面偏雜。
  - **修改目標**：(1) `ui_stage.js` 的 `deriveUiStage()` 全階段統一維持 `handMode: 'full'`，確保手牌 `#human-hand` 在出牌後與所有階段常駐顯示不消失；(2) 左側欄保留「進化與能力（`#evo-panel-details`）」與「遊戲日誌（`#log-panel-details`／`#major-event-bar`）」常駐，其餘 4 項（本回合流程進度條、積分、角色、本回合出牌）於設定頁提供各自獨立開關且預設皆關閉（持久化至 `localStorage`，並同步控制手機底部快捷列按鈕）；(3) 補齊中英雙語字典鍵值與 `stage6_ui.js` 情境 20／21 回歸測試。
  - **改動檔案**：`js/ui/ui_stage.js`、`index.html`、`js/ui/ui_settings.js`、`js/ui/ui_components.js`、`styles/modern.css`、`styles/modern_hand_responsive.css`、`styles/style_extras.css`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 不使用無條件 `!important` 隱藏：移除 `styles/modern_hand_responsive.css` 中 `.mobile-shortcut-btn` 既有的 `display: inline-flex !important`，改以明確狀態 class `body.hide-sidebar-*` 與精準選擇器控制顯示。
    2. 關閉任一抽屜開關時立即自動收合 `open` 狀態、清除 `mobile-drawer-open` 並重算 `syncDesktopDrawerMaxHeights()`，純競標且 4 開關皆關閉時自動加上 `#intel-hub-tabs.is-all-hidden`；`classic.html` 不受影響。
- **`fix(ui,locales): 修補時針覺醒天使頂牌預知、線上佔位卡守衛、已出牌後備與結算焦點卡雙語／快照口徑`**
  - **問題原因**：(1) `ui_stage.js` `renderPreBidAbilityStrip()` 誤讀未定義欄位 `humanPlayer.angelAwakenedRole`（全專案統一為 `angelAwakening`），導致時針覺醒天使漏顯頂牌預知 chip；(2) 頂牌預知直接顯示原始中文 `topCard.ageGroup` 且未檢查 `typeof topCard.number === 'number'`，線上 `{ hidden: true }` 佔位卡會渲染異常；(3) `resolveHumanPlayedMinuteValue()` 未涵蓋核心層實際寫入的 `gameState.lastPlayedCard`；(4) `ui_settlement.js` `renderRoundReadyFocusHtml()` 硬編碼繁中「鎖卡／狩獵／時之惡」字串、直接讀下一局已重置的 `sinPlayer.gearCards` 且負數局分會印出 `+-`。
  - **修改目標**：修正 `angelAwakening` 欄位名、補齊線上佔位頂牌數值守衛與時代翻譯、`resolveHumanPlayedMinuteValue()` 補上同局同回合 `lastPlayedCard` 後備，並新增 4 組雙語鍵值統一結算第 3 張焦點卡與快照口徑／負數格式。
  - **改動檔案**：`js/ui/ui_stage.js`、`js/ui/ui_settlement.js`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：結算彈窗所有欄位皆須優先讀取 `lastRoundSummary` 快照（避免讀到 `endGameRound()` 重置後的下一局起手資源）；凡顯示小時牌庫頂牌前必檢查 `typeof topCard.number === 'number'` 防範線上遮罩佔位物件。
- **`feat(ui,css,locales): Phase 3 局末結算三焦點總覽與線上大廳三區工作流`**
  - **問題原因**：局末結算彈窗直接呈現 5 欄明細表與長段回顧，缺少玩家自身「本局得分／累計排名升降／特殊勝利進度」一眼總覽；線上大廳將一般玩家不須修改的伺服器網址欄置頂，導致手機直屏將快速配對與公開房推到捲動區下方，且房間內快捷表情列夾在成員與開局鈕之間分散焦點。
  - **修改目標**：完成審訂版 UI 注意力計劃書 **Phase 3**：(1) 於 `showRoundReadyModal()` 表格上方新增 `.round-ready-focus-grid` 三焦點總覽卡（本局得分、累計排名與升降、特殊勝利進度／與領先者分差），保留既有排名表與 `renderPostGameReviewHtml` 回顧三數字定義不更動；(2) 雙入口（`index.html`／`classic.html`）線上大廳重組為三區清晰動線（快速開始主 CTA、公開等待房間列表、指定房號建房／加入），保留全部既有 `id` 與伺服器協定；(3) 將 `#online-server-url` 與 `#online-lobby-emote-bar` 分別收進預設摺疊的 `details.online-advanced-drawer`／`details.online-emote-drawer`，並移除 `index.html` 純競標模式標題行內 `style="margin-top:8px;"`。
  - **改動檔案**：`locales/zh-TW.js`、`locales/en-US.js`、`js/ui/ui_settlement.js`、`index.html`、`classic.html`、`styles/style_extras.css`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 既有統計與協定零改動：不更動回顧三數字口徑，不更改任何 `online-*` 元素 ID、`data-online-start-mode` 屬性或預設 Cloud Run `wss://` 網址。
    2. 雙入口與手機單手可達性：`375×667` 手機直屏下「一鍵快速配對」與「公開等待房間」置頂立即可見，技術網址與表情列預設摺疊降層。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（雙語 456 鍵 100% 對齊、0 禁用詞、關卡 6 情境 14／20、關卡 12 回顧統計）；並以本機無頭 Chrome CDP 實測 6 組視口（`1920×1080`、`1280×600`、`1024×680`、`375×667`、`844×390`、`900×480`）與 `file://` 雙入口。
- **`feat(ui,css,locales): Phase 2 拆離出牌前主動異能條並整併單側統一 L2 情報中樞`**
  - **問題原因**：現行 `#evo-panel-details` 混放「出牌前主動異能按鈕」與「被動進化／任務進度」，迫使右側抽屜開局常駐展開形成左右雙欄夾擊中央鐘面；行動端收合後亦易漏看主動異能；且行動端 `mobile_bar.played` 文案與左下「出牌記錄」混淆。
  - **修改目標**：完成審訂版 UI 注意力計劃書 **Phase 2**：(1) 新增實色 `#0e1426`、無 `backdrop-filter`／`transform` 動畫的 `#prebid-ability-strip`，於 `data-prebid-ability-strip="true"` 期間呈現時針頂牌預知與鏡像 `button[data-prebid-action="true"]`（委派觸發原 `.evo-btn`，共用同一份 MP／封印／連線邏輯）；(2) 將 `#evo-panel-details` 與 `#played-panel-details` 併入左側 `.hud-drawer-left.has-intel-hub` 並移除空的 `.hud-drawer-right`，徹底釋放鐘面右側空間；(3) 新增桌機分頁列 `#intel-hub-tabs` 與即時名次／總分徽章 `#hud-score-quick-pill`，開局預設全數收合且輪到本人絕不強制關閉已展開抽屜；(4) 統一修正 `mobile_bar.played` 為「本回合（`This Turn`）」釐清與左下 `#discard-pile-zone` 分工。
  - **改動檔案**：`locales/zh-TW.js`、`locales/en-US.js`、`index.html`、`js/ui/ui_panel_abilities.js`、`js/ui/ui_stage.js`、`js/ui/ui_components.js`、`js/ui/ui.js`、`js/modern/modern_board.js`、`js/ui/tutorial_mode.js`、`styles/modern.css`、`styles/style_extras.css`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 單一邏輯來源：`#prebid-ability-strip` 以事件委派觸發 `#evolution-progress-area button[data-prebid-action="true"]`，絕不複製 MP／封印／線上封包判定，杜絕雙套狀態不同步。
    2. 視口分流：桌機（`>768px` 且 `height > 520px`）隱藏未展開抽屜交由 `#intel-hub-tabs` 切換並由 `syncDesktopDrawerMaxHeights()` 回收完整高度；手機／極矮橫屏隱藏 `#intel-hub-tabs`，沿用既有 Bottom Sheet＋4 路關閉閉環；`classic.html` 維持 Phase 1 結構。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（雙語 442 鍵 100% 對齊、0 禁用詞、關卡 3 教學流程、關卡 5 雙入口與 26 圖示、關卡 6 情境 20 新增 Phase 2 斷言）；並以無頭 Chrome CDP 實測 `index.html` 6 組視口與 `classic.html` ＋ `file://` 雙協議。
- **`feat(ui,css,locales): Phase 1 低風險視覺降噪、戰報 3.5 秒自動歸靜與手牌壓縮列`**
  - **問題原因**：頂部 `#deck-info` 五項權重相同、未展開抽屜與流程欄常駐金框、戰報色塊長期停留及 `.status-pulse-dot` 常駐閃爍造成視覺噪音；進入揭曉比牌／挑小時／放牌後異能／處決結算期間，`#human-hand` 仍全高佔底壓縮鐘面視野。
  - **修改目標**：完成審訂版 UI 注意力計劃書 **Phase 1**：(1) 新增由 `data-hand-mode` 驅動的實色單行 `#hand-compact-bar`（顯示已出分鐘卡點數、餘牌張數與 `#btn-hand-peek-toggle` 窺視切換；`bid`／`angel_open_bid`／`sin_pre_discard` 維持全展開並自動重置窺視態）；(2) `#major-event-bar`（`MajorEventBanner`）於 3.5 秒後自動套用 `.is-settled` 降回中性單行條（懸停／聚焦暫停，永久保留開日誌入口）；(3) 弱化 `#deck-info` 模式徽章與牌庫餘數權重，未展開抽屜與 `.round-phase-tracker` 改中性灰藍框，停用 `.status-pulse-dot` 常駐閃爍。
  - **改動檔案**：`locales/zh-TW.js`、`locales/en-US.js`、`index.html`、`classic.html`、`js/ui/ui_stage.js`、`js/ui/ui.js`、`js/ui/ui_hud_fx.js`、`styles/style_extras.css`、`styles/modern.css`、`styles/modern_components.css`、`styles/modern_hand_responsive.css`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. WebGL 合成層安全：`#hand-compact-bar` 與 `#major-event-bar.is-settled` 皆採實色 `#0e1426`、無 `backdrop-filter`、無 `transform` 進場動畫，且 HTML 不寫死行內尺寸。
    2. 操作入口零隱藏：`compact`／`hidden` 僅收合 `#human-hand`，`#human-controls`（含 `#next-step-btn`、線上投票與浮動能力列）保持可見可點；未動及 `.step-title` 與行動端橫屏手牌控制列寬度規則。
    3. 移除行動端 `.hand-display`／`#human-hand.hand-display` 冗餘 `display: flex !important`，使 `data-hand-mode="compact"` 於 `375×667` 直屏以語意屬性選擇器無 `!important` 正確收合手牌。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（雙語 436 鍵 100% 對齊、0 禁用詞、情境 20 擴充驗證壓縮列／窺視重置／戰報 3.5 秒歸靜與懸停暫停／雙入口無行內 style）；另以本機無頭 Chrome CDP 實測 6 組視口（`1920×1080`、`1280×600`、`1024×680`、`375×667`、`844×390`、`900×480`）：`index.html` 全數通過且無重疊／實色 `#0e1426`／無 `backdrop-filter`／`375×667` 收合正常；`classic.html` 全數視口可壓縮與窺視且零 `pageerror`／零資源 404（捲動式排版）；`file://` 雙入口皆正常載入。
- **`feat(ui): Phase 0 新增唯讀階段推導層 ui_stage.js 與 #game-content 語意屬性掛鉤`**
  - **問題原因**：現行介面依據 `js/core/game.js` 中 10 餘項 `waiting*` 旗標與線上 `pendingOnlineActionType` 散落判斷顯隱，缺少單一唯讀階段推導來源，直接改動後續降噪與手牌壓縮 CSS 容易造成狀態衝突與回歸缺陷。
  - **修改目標**：依審訂版 UI 注意力計劃書完成 **Phase 0**（零視覺改動）：新增無副作用的純函式 `deriveUiStage(gameState, uiCtx)` 與 `syncUiStageAttributes(gameState, uiCtx)`，統一輸出 `idle`、`sin_pre_discard`、`angel_open_bid`、`bid`、`second_hand_final`、`reveal`、`pick_hour`、`post_ability`、`resolve`、`round_end_or_vote` 狀態並寫入 `#game-content` 的 6 項 `data-*` 語意屬性，為 Phase 1～3 提供穩定驅動基礎。
  - **改動檔案**：新增 `js/ui/ui_stage.js`；修改 `index.html`、`classic.html`、`js/ui/ui_components.js`、`scripts/checks/stage1_syntax.js`、`scripts/checks/stage5_html.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 嚴格唯讀零副作用：`deriveUiStage` 與 `syncUiStageAttributes` 絕不修改 `gameState`、規則或連線協定，並對無頭模擬與簡化 DOM Mock 做好存在性防護。
    2. 雙入口與驗證同步：`index.html` 與 `classic.html` 同步將 `js/ui/ui_stage.js` 載入於 `ui_modals.js` 與 `ui_components.js` 之間，並同步納入 Stage 1／5／6 自動化檢查與情境 20 單元測試。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（含關卡 1 32 份核心 JS 語法、關卡 2 雙語 431 鍵對齊／0 禁用詞、關卡 5 雙入口載入順序與資源檢查、關卡 6 情境 20 全階段／邊界單元測試）。

### 2026-12-19
- **`fix(story,audio,tests): 校正幼年故事繁中錯漏字、對齊並補齊英文 #1–#6 全文、#4/#5 同步套用情緒 BGM`**
  - **問題原因**：`8f8b753` 重排繁中 `幼年` `#4`～`#6` 後，英文 `en-US` 未同步調整導致 `child[4]`～`child[6]` 編號錯位，且 `child[1]`～`child[3]` 僅為單句引文；繁中 `#2`～`#5` 亦有多處錯漏字與「鐘錶匠／錶匠」稱謂不一；`StoryBgmMap` 僅對 `#4` 套用 `SFX/BGM_emotional.mp3`。
  - **修改目標**：修正 `locales/stories_data.js` 繁中 `#2`～`#5` 錯漏字並統一稱謂為「錶匠」；重排英文 `child[4]`（亞麻布／海綿蛋糕篇）與 `child[6]`（嬰孩出生篇），補齊 `child[1]`～`child[3]` 與 `child[5]`（夫人訪工坊／司康／車站回憶篇）完整英文翻譯；依使用者指示於 `js/core/audio.js` 的 `StoryBgmMap` 同步將 `#4` 與 `#5` 設為 `SFX/BGM_emotional.mp3`（含 `少年` 相容項）；於 `scripts/checks/stage6_ui.js` 情境 15 新增 `#5` 情緒 BGM 與中英文 `1..6` 故事對應回歸斷言。
  - **改動檔案**：`locales/stories_data.js`、`js/core/audio.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 每次調整故事篇章順序時，必須同步更新 `en-US` 對應編號並通過 `stage6_ui.js` 情境 15 的關鍵字對應斷言（`child[4]` 亞麻布／海綿蛋糕、`child[5]` 司康／車站、`child[6]` 嬰孩出生），避免中英文脫節。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（含關卡 1 語法、關卡 2 雙語 431 鍵對齊／0 禁用詞／0 Emoji、關卡 6 情境 15 新增故事對應與 `#4`／`#5` 情緒 BGM 斷言）。
- **`chore(release,docs,deps): 對齊受詛者與天使規則文件、統一品牌與 v1.0.0 版本、精簡根目錄依賴並補齊 lockfile 與正式服務冒煙測試`**
  - **問題原因**：(1) `docs/ARCHITECTURE.md` 仍記載受詛者守護為「同格或相鄰」，且 `locales/zh-TW.js`／`locales/en-US.js` 的遊戲內規則詳頁仍留有舊版受詛者距離限制與天使基礎佔位說明，與 `docs/GAMEPLAY.md` 及 `js/core/penalty.js`（`getProtectableZeroGearDemons`：已鎖定珍貴回憶格、跨格遠距守護）不一致；(2) `package.json`（`0.0.0`）、`server/package.json`（`0.1.0`）與雙入口日期制 `Build Ver` 尚未統一為 `1.0.0` 版本策略，且需明確統一正式品牌名稱為 `Eaten into Memory`；(3) 根目錄載有多項未使用的 React／Express／Tailwind 等套件且缺少 `package-lock.json`，導致開發安裝版本難以重現；(4) `docs/IMPROVEMENT_PLAN.md` Phase 7 尚缺正式 Cloud Run 服務的健康檢查與多人 WebSocket 冒煙實測紀錄。
  - **修改目標**：對齊受詛者遠距守護與天使完整機制的文件與雙語遊戲內規則卡；統一正式品牌為 `Eaten into Memory`（保留既有外部 GitHub Pages／Cloud Run 識別碼）並升級至 `v1.0.0`；移除根目錄未使用依賴與 `tsconfig.json` 無用 JSX 選項，產生精簡版根目錄 `package-lock.json`；對正式 Cloud Run 服務執行 `/health` 與雙真人 WebSocket 冒煙測試並據實更新 `docs/IMPROVEMENT_PLAN.md`。
  - **改動檔案**：`docs/ARCHITECTURE.md`、`locales/zh-TW.js`、`locales/en-US.js`、`package.json`、`package-lock.json`、`tsconfig.json`、`server/package.json`、`server/package-lock.json`、`index.html`、`classic.html`、`README.md`、`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 外部服務識別碼保留：GitHub 倉庫網址與 Cloud Run 服務名（`eaten-into-memory-server`）維持原名，避免 Live Demo 與連線網址斷鏈。
    2. 零建置工作區維持：僅以 `npm install --package-lock-only` 產生精簡版根目錄 `package-lock.json`（保留 `vite`、`typescript`、`@types/node`），不產生根目錄 `node_modules`，並同步 `server/package-lock.json` 頂層版本為 `1.0.0` 確保 `npm ci --prefix server` 一致。
  - **驗證結果**：`npm run verify` 12/12 關卡全數通過；`npm install --package-lock-only` 產生 68 項套件紀錄之 `package-lock.json`（0 vulnerabilities、無 React／Express／Tailwind 殘留、無 `node_modules` 目錄）；正式 Cloud Run 服務 `GET /health`（HTTP 200 `status: ok`）與雙真人 `3P` WebSocket 冒煙測試（`WELCOME`、`JOIN_ROOM`、`LIST_ROOMS`、`NOT_HOST` 拒絕、Fog of War、第 1 回合完整推進至 `NEXT_ROUND`）通過。本機無 `gcloud` CLI，Cloud Build Trigger 與最新 Revision 狀態仍待於 GCP Console 查核。

### 2026-12-18
- **`fix(ui,css,locales): 修復經典版手牌背景 404、補齊天使棋子與英譯故事並清理舊版殘留碼`**
  - **問題原因**：全面檢視程式檔時發現：(1) `js/ui/ui_hand_drag.js` 寫入 `--hand-bg-image: url('assets/soul_*.png')`，但由 `styles/style.css` 的 `.hand-display::before` 解析時以 `styles/` 為基準，導致 `classic.html` 開局請求 `/styles/assets/soul_demon.png` 觸發 404；(2) `js/ui/ui_components.js` 會為天使套用 `.token-angel`／`.token-player-angel`，但 `styles/style.css` 漏定義導致經典版 `5P_ANGEL` 天使無棋子圖示；(3) `locales/stories_data.js` 缺幼年 #5、#6 英文翻譯；(4) `credits.html` 漏列 `modern.css` 載入的 `Inter` 字型、`vite.config.ts` 複製清單漏列 `credits.html`；(5) `locales/` 殘留未使用的 `logs.balance_g5`（佔位符不一致），且 `js/ui/` 與 `styles/` 殘留 9 個已移除舊版 DOM ID 綁定與無用 CSS。
  - **修改目標**：修正 `--hand-bg-image` 相對路徑並支援天使內嵌 SVG；於 `styles/style.css` 補齊 `.token-angel`／`.token-player-angel`；補上幼年 #5、#6 完整英文翻譯；補齊 `credits.html` 的 `Inter` 字型與 `vite.config.ts` 複製清單；移除 `logs.balance_g5`、舊版 DOM ID 綁定與無用 CSS；同步更新雙入口 `Build Ver` 至 `2026.12.18` 並於 `stage5_html.js` 新增防回歸檢核。
  - **改動檔案**：`js/ui/ui_hand_drag.js`、`js/ui/ui.js`、`js/ui/ui_settings.js`、`js/ui/ui_animations.js`、`styles/style.css`、`styles/modern_components.css`、`locales/stories_data.js`、`locales/zh-TW.js`、`locales/en-US.js`、`credits.html`、`vite.config.ts`、`index.html`、`classic.html`、`scripts/checks/stage5_html.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 凡由 JS 透過 CSS 自訂屬性傳遞給外部樣式表（`styles/*.css`）解析的 `url(...)`，必須以樣式表目錄為基準使用 `../assets/...` 或內嵌 Data URI，不可寫為 `url('assets/...')`，並由 `stage5_html.js` 自動把關。
    2. 經典版新增角色（如 `5P_ANGEL` 天使）時須同步確認 `styles/style.css` 對應 `.token-*`／`.token-player-*` 與手牌背景映射，維持雙入口完整性。
  - **驗證結果**：`npm run verify` 12/12 關卡全數通過（含雙語 431 鍵 100% 對齊、增量禁用詞 0 筆、Stage 5 新增防回歸檢核）；Playwright 無頭 Chrome 於 HTTP 與 `file://` 雙協議實測 `classic.html`（5P 與 5P_ANGEL 零 404、`.token-angel`／`.token-player-angel` 與手牌背景 SVG、幼年 #5／#6 英文故事）、`index.html`（5P 開局、6 組視口、`Build Ver: 2026.12.18`）及 `credits.html`（中英文 `Inter` 字型），均 0 `pageerror`／0 404／0 `console_errors`；本機未安裝 `server/node_modules`，`npm --prefix server run test:ws` 交由 CI 執行。

### 2026-12-17
- **`fix(ui,locales,html): 修復 PR #56 孤立閉合標籤、巢狀損毀圖示標籤與分支基底脫節`**
  - **問題原因**：PR #56（`feat/asset-credits-page`）在移除「圖示說明」區塊並改為規則段落內嵌圖示時，於 `index.html`（L593）與 `classic.html`（L296）各遺留 1 個孤立 `</div>` 破壞分頁 DOM 層級，導致規則全文溢出至遊戲畫面且設定與彈窗錯位；另因全文關鍵字取代，於 `classic.html` `#sin-discard-overlay` `aria-label`（L858）、`locales/en-US.js`（L478 `clockwork.svg`）與 `locales/zh-TW.js`（L485 護盾）產生屬性截斷與三層巢狀 `<img>` 損毀標籤並誤將圖示插入非規則區、且寫入大量行內尺寸樣式；同時分支基底仍停留在 `d29a0df` 未合併 `main` 後續提交，致使 JS 與 HTML 狀態脫節並造成 PR 衝突。
  - **修改目標**：將 `feat/asset-credits-page` 合併最新 `main` 同步所有 JS／CSS／牌庫／故事與音訊變更並解除 PR 衝突，完整保留 `credits.html` 與 26 張 `assets/icons/game-icons/*.svg`，並同步依 `63fab7d` 從 `credits.html` 移除已刪除的 `ambient-wave-69`（`Erokia`）條目；於 `styles/style.css` 新增 `.rules-inline-icon` 與 `.settings-credits-block` 取代行內樣式；重建雙入口 HTML 與雙語字典使 `<div>` 100% 平衡、清除規則區外誤植與屬性／巢狀 `<img>` 損毀、移除未使用的 `rules.icons_title`／`rules.icons_desc` 死鍵並讓 4 檔均精準覆蓋 26 張圖示；整理 `credits.html` 支援 `?from=classic`、語系讀取與返回文字同步切換；強化 `scripts/checks/stage5_html.js` 加入 DOM 平衡、標籤健康度與 26 張圖示檢查。
  - **改動檔案**：`styles/style.css`、`index.html`、`classic.html`、`locales/zh-TW.js`、`locales/en-US.js`、`credits.html`、`scripts/checks/stage5_html.js`、`docs/CHANGELOG.md`（並合併 `origin/main` 至 `63fab7d` 與保留 `assets/icons/game-icons/*.svg`）。
  - **防踩雷決策**：
    1. 規則內嵌圖示統一使用共用 CSS class `.rules-inline-icon` 搭配 `alt="" aria-hidden="true"`，禁止於 HTML 或雙語字典寫死行內尺寸，亦嚴禁在規則區外、HTML 屬性內或註解內以全文關鍵字取代插入標籤。
    2. `stage5_html.js` 強制檢核雙入口 `<div>` 開閉平衡、`.tab-wrapper`／`#rules-content` 層級、零巢狀或屬性／註解內 `<img>`、以及 26 張 `game-icons` 與 `credits.html` 連結完整性。
    3. `credits.html` 透過 `?from=classic` 與 `try/catch` 包裝的 `localStorage` 讀取維持雙入口返回與 `file://` 直接開啟相容。
  - **驗證結果**：`npm run verify` 12/12 階段全數通過（含 Stage 2 雙語 432 鍵值對齊與零禁用詞檢查、Stage 5 HTML DOM 層級／26 張圖示與 `credits.html` 連結檢查、Stage 6 音訊回歸驗證）；Playwright 無頭 Chrome 實測 `index.html`、`classic.html` 與 `credits.html`（HTTP 與 `file://` 直接開啟、中英文切換、6 組視口 `1920×1080`／`1280×600`／`1024×680`／`375×667`／`844×390`／`900×480`、規則與設定流程及返回連結）皆正常載入 26 張圖示且零 `pageerror`；本機因未安裝 `server/node_modules`，多人伺服器 `npm --prefix server run test:ws` 交由 PR CI 執行。

- **`chore(audio,html)`: 移除 Ambient Wave 69（`SFX/BGM_story.mp3`）及相關鳴謝與預設故事音軌引用**
  - **問題原因**：依使用者要求從程式與素材庫移除 `Ambient Wave 69`（對應預設故事背景音樂 `SFX/BGM_story.mp3` 及 `index.html`、`classic.html` 的 `Erokia ambient-wave-69` 鳴謝文字）。
  - **修改目標**：刪除 `SFX/BGM_story.mp3`，將 `js/core/audio.js` 的預設故事 BGM 改回主背景音樂 `SFX/BGM.mp3`，改良 `switchBGM()` 於相同音軌時直接續播不重載，移除雙入口鳴謝條目，並於 `scripts/checks/stage6_ui.js` 補齊回歸驗證。
  - **改動檔案**：移除 `SFX/BGM_story.mp3`；修改 `js/core/audio.js`、`index.html`、`classic.html`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. `AudioManager.switchBGM()` 改以 `isCurrentSrc` 判斷是否同音軌並直接更新 `currentBgmType`、續播原曲，避免開啟或關閉一般故事彈窗時因類型字首不同（`'main'` vs `'story'`）導致主 BGM 中斷重頭重播。
    2. 珍貴小時卡與幼年／少年 4 號故事維持切換 `SFX/BGM_emotional.mp3`，關閉彈窗時自動平滑切回 `SFX/BGM.mp3`。

### 2026-12-16
- **`feat(core,docs)`: 小時牌庫調整為「幼年 6 ／ 少年 10 ／ 青年 10 ／ 中年 9 ／ 死亡 1」（擴充幼年故事至 6 篇）**
  - **問題原因**：為支援幼年時代擴充第 6 篇故事，須在維持 36 張小時卡（12 刻度 × 3 張）與 12 張珍貴卡（每刻度恰 1 張）的前提下重新配置各時代張數與珍貴卡預設組合。
  - **修改目標**：僅將 6 號格自 `['少年', '青年', '中年']` 調整為 `['幼年', '少年', '青年']`（幼年 6 張涵蓋刻度 1～6，1～6 號剩餘 12 槽呈少年 4／青年 4／中年 4 完全對稱，且與既有互動教學劇本 100% 相容）；同步修正 `CFG_5`（移除 `6 中年`）並新增 `CFG_6`（`幼年: [6]`），更新 `stage7_gameplay_invariants.js`、雙入口 HTML、雙語字典與規格文件。
  - **改動檔案**：`js/core/game_setup.js`、`js/core/config.js`、`js/ui/ui_components.js`、`scripts/checks/stage7_gameplay_invariants.js`、`index.html`、`classic.html`、`locales/zh-TW.js`、`locales/en-US.js`、`docs/GAMEPLAY.md`、`docs/GAME_MANUAL.md`、`docs/ARCHITECTURE.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 6 號格仍保留 `少年` 與 `青年`，不影響 `INTERACTIVE_TUTORIAL_SCRIPT` 的 R4（6 少年）與 R7（6 青年）劇本。
    2. 全數 6 組 `HOUR_PRECIOUS_CONFIGS` 均維持「幼 1／少 4／青 4／中 3、1～12 號每刻度恰好 1 張且對應卡面存在於 `HOUR_PER_NUMBER_SLOTS`」。

### 2026-12-15
- **`fix(angel,ui): 將天使明牌視窗移至手牌與小時牌之間、支援簡約縮小並解除出牌鎖定`**
  - **問題原因**：前版 `#angel-open-bid-panel` 停頓於頂部並要求玩家手動按下確認鍵，期間會鎖定手牌出牌與流程推進，位置亦未落在玩家視線最自然的手牌與鐘面小時牌之間。
  - **修改目標**：將 `#angel-open-bid-panel` 移至手牌與鐘面小時卡之間（`index.html`、`classic.html`、`styles/tokens.css`、`styles/style_extras.css`），移除手動確認鎖定與 `waitingAngelOpenBidAck` 阻塞狀態（`js/core/config.js`、`js/core/game.js`、`js/ui/ui_components.js`、`js/ui/ui_hand_drag.js`、`js/ui/ui_panel_abilities.js`、`js/ui/ui_settlement.js`、`js/ui/tutorial_mode.js`、`js/ui/ui_online_lobby.js`），讓開啟期間手牌可正常出牌與進退階段，並新增 `#angel-open-bid-toggle-btn` 與 `.is-compact` 單行簡約文字版切換（`locales/zh-TW.js`、`locales/en-US.js`、`js/ui/ui.js`）。
  - **改動檔案**：`locales/zh-TW.js`、`locales/en-US.js`、`js/core/config.js`、`js/core/game.js`、`index.html`、`classic.html`、`styles/tokens.css`、`styles/style_extras.css`、`js/ui/ui_components.js`、`js/ui/ui_hand_drag.js`、`js/ui/ui.js`、`js/ui/ui_panel_abilities.js`、`js/ui/ui_settlement.js`、`js/ui/tutorial_mode.js`、`js/ui/ui_online_lobby.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 非阻塞階段顯示：移除 `waitingAngelOpenBidAck` 後，改以當前階段與 `angelRevealedBid` 控制 `#angel-open-bid-panel` 顯隱——於 1B 期間自動呈現，進入比牌舞台時自動隱藏並保留座位／手牌列常駐徽章。
    2. 雙入口佈局差異：`index.html` 採固定浮層定位於中央鐘面與底部手牌區之間，六組必檢視口皆無重疊；`classic.html` 採標準文件流佈局，保留縮小膠囊切換與正常出牌操作。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡與關卡 6 情境 19 通過；本機無頭 Chrome CDP 六組視口（`1920×1080`、`1280×600`、`1024×680`、`375×667`、`844×390`、`900×480`）實測 `index.html` 皆無重疊且支援縮小與正常出牌（`classic.html` 支援縮小與出牌，惟流動排版於 `1920×1080`／`1280×600` 有流式重疊）；`server/node_modules` 本機未安裝，未執行 `npm --prefix server run test:ws`。

### 2026-12-14
- **`feat(angel,ui,online): 實作天使明牌展示視窗與 1B 至比較結束常駐標示`**
  - **問題原因**：`5P_ANGEL` 天使打出明牌時雖已寫入 `gameState.angelRevealedBid` 並透過 AI 與連線 `ANGEL_OPEN_BID` 事件傳遞，但前端僅於異能抽屜內顯示 `.angel-open-bid-banner`，缺少階段 1A→1B 停頓確認視窗與全畫面常駐標示；單機人類天使亦會於出牌後同步直通比牌舞台，玩家難以清楚感知明牌生效並對照小時卡思考。
  - **修改目標**：補齊非全屏、不遮蔽鐘面小時卡的 `#angel-open-bid-panel` 展示視窗（須手動按「知道了，開始暗拍」才進 1B 暗拍或比牌）與 1B 至比較結束期間的常駐標示（頂部置中徽章 `#angel-open-bid-badge`、手牌控制列 `#angel-open-bid-hand-badge` 與天使對手卡 `.angel-open-bid-seat-badge`），同步支援單機、線上（`ANGEL_OPEN_BID`、同幀 `REVEAL_BIDS` 延後排程、`RESUMED` 僅恢復常駐標籤）與 `index.html`／`classic.html` 雙入口及雙語字典；維持秒針覺醒暗標零洩漏，展示期間封鎖出牌／按鈕並暫停逾時與教學氣泡。
  - **改動檔案**：`locales/zh-TW.js`、`locales/en-US.js`、`js/core/config.js`、`js/core/save_code.js`、`js/core/game.js`、`index.html`、`classic.html`、`styles/tokens.css`、`styles/style_extras.css`、`js/ui/ui_components.js`、`js/ui/ui_panel_abilities.js`、`js/ui/ui_hand_drag.js`、`js/ui/ui.js`、`js/ui/ui_settlement.js`、`js/ui/tutorial_mode.js`、`js/ui/ui_online_lobby.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 無頭直通保護：`hasInteractiveAngelOpenBidPanel()` 必同時核對 `#angel-open-bid-panel`（`id` 精準匹配，防 `stage4_stress.js` 萬用 mock 誤觸）與 `renderAngelOpenBidUI` 函式存在，確保 Stage 4／7–11 無頭模擬與多人伺服器不卡死。
    2. WebGL 合成與無行內尺寸：`#angel-open-bid-panel` 與 `#angel-open-bid-badge` 採用實色 `#0e1426`、無 `backdrop-filter`／`transform` 進場動畫，HTML 不寫死行內尺寸，並避開 `.hud-drawer-right` 改置頂部居中。
    3. 單機 1B 防重開：`handleHumanChoice()`／`handleHumanSecondHandSwap()` 僅在該次行動本身為階段 1A 人類天使先出牌（`wasHumanAngelFirstBid`）且非暗標時停頓開窗，避免 AI 天使明牌後人類在 1B 出牌時誤觸重開視窗。
    4. 線上同幀排程與防洩漏：單真人天使與 AI 同幀產生 `ANGEL_OPEN_BID`＋`REVEAL_BIDS` 時先展示明牌、關閉後再觸發比牌；暗標時 DOM 清空文字且不送出任何明牌狀態。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（含關卡 2 雙語 428 鍵對齊與增量 0 禁用詞、關卡 4 56 場壓測、關卡 5 雙入口、關卡 6 情境 19）；另以本機無頭 Chrome CDP 實測 `index.html` 與 `classic.html` 6 組視口（`1920×1080`、`1280×600`、`1024×680`、`375×667`、`844×390`、`900×480`），確認面板不遮蔽鐘面中央小時卡、無 `backdrop-filter`、確認鈕位於視口內且可點擊；`server/node_modules` 本機未安裝，未直接執行 `npm --prefix server run test:ws`。
- **`fix(ui): 修復拖放「放開出牌」與鐘面點擊出牌遭 hasActivePendingPrompt 自我誤擋的回歸錯誤`**
  - **問題原因**：`config.js` 的 `getActivePendingPrompt()`／`hasActivePendingPrompt()` 會把正常出牌階段（`minute_bid`：`currentRoundAIChoices !== null`）與天使先出牌階段（`angel_bid_first`）也列為「待決狀態」而回傳 `true`；前次於 `ui_hand_drag.js` 新增提示守衛時，在 `commitCardPlay()` 與 `ensureClockTapConfirmListener()` 直接以 `hasActivePendingPrompt()` 作為攔截條件，導致拖曳至鐘面放開、雙擊、手機二段點擊及點擊鐘面出牌全面彈回手牌失效。
  - **修改目標**：於 `ui_hand_drag.js` 抽出 `isMinuteCardPlayBlocked(gs, humanId)`，明確排除 `'minute_bid'` 與 `'angel_bid_first'` 本身，僅於 4P 開局棄牌、比牌中、選小時卡或其他實際阻斷輸入階段攔截出牌；並於 `stage6_ui.js` 新增情境 18 回歸測試。
  - **改動檔案**：`js/ui/ui_hand_drag.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：`hasActivePendingPrompt()` 供「回合推進防跳過」與「存檔碼局中判斷」使用，設計上必然包含 `minute_bid` 與 `angel_bid_first`；出牌入口（拖放、雙擊、點鐘面）絕對不可直接以 `hasActivePendingPrompt()` 布林值作為攔截條件，必須改用 `isMinuteCardPlayBlocked()` 或顯式排除 `minute_bid`／`angel_bid_first`。
- **`fix(abilities,penalty): 補齊時針移底與天使守護入口的 enableAbilities 能力開關守衛`**
  - **問題原因**：核查所有特殊能力函式入口時，發現 [`abilities.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/abilities.js) 的 `hourHandMoveTopToBottom()` 雖可透過 AI 層攔截，但函式本身未檢查 `GAME_CONFIG.enableAbilities`；另 [`penalty.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/penalty.js) 的 `executeAngelProtect()` 僅仰賴前置篩選 `getAngelProtectableTargets()` 把關，直接呼叫時亦欠缺入口檢查。
  - **修改目標**：於 `hourHandMoveTopToBottom()` 與 `executeAngelProtect()` 入口補齊 `GAME_CONFIG.enableAbilities` 攔截守衛，並在 `stage9_ability_ai.js` 新增確定性回歸測試，確保能力開關關閉時兩者皆回傳 `false` 且不消耗 MP／GP 或改動牌庫與守護清單。
  - **改動檔案**：`js/core/abilities.js`、`js/core/penalty.js`、`scripts/checks/stage9_ability_ai.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：所有特殊能力執行函式必須在函式入口自身檢查 `GAME_CONFIG.enableAbilities`，不可只仰賴 UI 隱藏按鈕或 AI 層前置判斷；`hourHandMoveTopToBottom()` 保留 `tryDelegateOnlineAbility()` 優先於開關檢查之前，避免影響連線動作委派結構（伺服器端另具權威驗證）。
- **`fix(core): 補齊跨局鐘面位置規則註解並修正受詛者被吞噬後新一局歸位起始點 1`**
  - **問題原因**：5P／`5P_ANGEL` 模式中受詛者若於前一局被吞噬（`penalty.js` 將 `currentClockPosition` 清為 `null`），`game.js` `endGameRound()` 進入新一局時雖解除 `isEjected`，卻因保留位置條件而使受詛者維持 `null` 未回到起始刻度 `1`；同時跨局位置與被吞噬重置規則缺少集中說明註解。
  - **修改目標**：於 `game.js` `endGameRound()` 補齊跨局位置與被吞噬重新參戰規則註解，並於受詛者上一局被吞噬導致位置為 `null` 時在新一局自動重設回刻度 `1`，保留未出局時之惡／受詛者既有位置與重設時魔／天使／純競標位置。
  - **改動檔案**：`js/core/game.js`、`scripts/checks/stage8_victory_accounting.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：僅當受詛者 `player.currentClockPosition === null`（上一局被吞噬清除）時才歸位至 `1`；若上一局存活則維持既有鐘面刻度，與開局起始站位規則（位置 `1`）保持一致。
- **`feat(abilities,ui,html): 強化單次進化雙重守衛並實作 #deck-info 小時牌庫公開統計彈窗`**
  - **問題原因**：(1) `abilities.js` `attemptRoleUpgrade()` 雖已改用 `isYoungTimeDemon(player)` 防止進化後再進化，但缺少 `player.hasEvolvedThisGame` 顯式雙重守衛與跨局不可再進化測試；(2) `index.html` 與 `classic.html` 的 `#deck-info` 膠囊標示 `no-click` 且未綁定點擊查看詳情，玩家無法快速彙覽各時代／各刻度公開剩餘統計。
  - **修改目標**：為 `attemptRoleUpgrade()` 補齊 `hasEvolvedThisGame` 雙重攔截守衛與回歸測試；移除雙入口 `#deck-info` 的 `no-click` 並新增無洩漏的「小時牌庫公開統計」彈窗（`#hour-deck-overlay`），同步補齊中英雙語字典與響應式樣式。
  - **改動檔案**：`js/core/abilities.js`、`js/ui/ui_components.js`、`js/ui/ui.js`、`js/ui/ui_animations.js`、`index.html`、`classic.html`、`styles/modern.css`、`styles/style_extras.css`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage6_ui.js`、`scripts/checks/stage8_victory_accounting.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. `renderHourDeckModal()` 嚴格遵守資訊隔離原則：4P／5P 僅彙總 `getClockSpotEraDotsState()`／`hourDeckRemainingAges` 公開時代與鐘面鎖定狀態，3P 線上模式絕不窺視含頂牌佔位陣列，不揭露牌庫順序、頂牌或未翻出珍貴卡（`★`）。
    2. `#hour-deck-overlay` 採頭尾固定、中段 `.hour-deck-modal-body` 單一捲動排版，且雙入口 `index.html`／`classic.html` 結構一致。
- **`fix(board,ui,locales,classic): 全面修補現代鐘面渲染座標與重複觸發、設定面板大括號錯位、積分天使／4P 顯示、動畫計時器與雙入口一致性`**
  - **問題原因**：(1) `modern_board.js` `drawSpots()` 引用未定義的 `this.cx`／`this.cy`／`this.ringR` 使記憶晶石與 `◈ 記憶鎖定 X/12` 座標成 `NaN` 消失，`PAL` 缺少 `goldBorder`／`cardBorder`，`getSpotScreenRect()` 誤讀 `this.world`，`updatePenaltyBadge()` 於 3P 誤顯「無受罰」，小時卡／小時格同時綁定 `pointertap`／`click`／`pointerup` 造成三連發，且預設尺寸按鈕未夾限及重複綁定 `toggle`；(2) `ui_settings.js` 的語言、分頁、存檔碼、特效預覽、排序與難度監聽器誤巢狀於 `if (speedSlider && speedValDisplay)` 內，音量滑桿缺初始同步、手牌排序缺持久化、自訂字型未清理舊 `FontFace`，且與 `modern_board.js` 重複內嵌 `HIT_SPARK_BASE64`；(3) `ui_panel_score.js` 將被吞噬天使寫死顯示 `0齒` 且 4P 誤顯 `記憶 0/12`；(4) `locales` 與 `tutorial_mode.js` 天使教學文案仍殘留過期骨架說明；(5) `ui_hand_drag.js` 拖放守衛未統一檢查 `hasActivePendingPrompt` 且出牌失敗後未復原 `hasCommitted`；(6) `ui_animations.js` `EffectQueue` 未從 `pendingTimers` 移除已完成計時器亦未跟隨 `pauseAll`/`resumeAll`，`ui_hud_fx.js` 缺防疊清除震動計時器及天使戰報分類；(7) `ui_panels.js` `resetMinuteHistory()` 未清渲染快取，`ui_panel_discard.js` 矩陣 `${subTag}` 缺 XSS 轉義；(8) `classic.html` 缺少 `#sin-discard-overlay`、1↔60 狀態／互換鈕與存檔碼 UI。
  - **修改目標**：修復鐘面消失視覺與 3P 標示／重複點擊、解除設定面板誤巢狀並集中火花素材、對齊積分天使得分與 4P 精簡顯示、更新中英天使指南、補強拖放／動畫／戰報／棄牌面板邊界與安全性，並補齊 `classic.html` 雙入口一致元件與 `stage6_ui.js` `情境 16` 回歸測試。
  - **改動檔案**：`js/core/config.js`、`js/modern/modern_board.js`、`js/ui/ui_settings.js`、`js/ui/ui_panel_score.js`、`js/ui/tutorial_mode.js`、`locales/zh-TW.js`、`locales/en-US.js`、`js/ui/ui_hand_drag.js`、`js/ui/ui_animations.js`、`js/ui/ui_hud_fx.js`、`js/ui/ui_panels.js`、`js/ui/ui_panel_discard.js`、`classic.html`、`styles/style_extras.css`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 鐘面／中央小時卡僅以單一 `pointerdown`＋同 `pointerId` `pointerup` 搭配 `120ms` 節流觸發，禁止並掛 `pointertap`/`click` 避免線上模式重發請求。
    2. 側欄預設尺寸按鈕（S/M/L）與 `localStorage` 還原一律經過 `clampWidth`/`clampHeight` 與桌面斷點檢查（`applySize`），確保極矮視口下不溢出。
    3. `classic.html` 新增彈窗／存檔碼元件樣式統一收歸 `styles/style_extras.css` class，不於 HTML 寫死尺寸行內樣式。
- **`docs: 修正 GAMEPLAY 目錄錨點並同步 IMPROVEMENT_PLAN 逾時代打進度`**
  - **問題原因**：(1) `docs/GAMEPLAY.md` 目錄第 6 項仍寫「時魔進化體系（5P 模式專屬）」及舊錨點，與第 200 行正文標題 `## 六、時魔進化體系（4P / 5P 模式）` 不一致；(2) `docs/IMPROVEMENT_PLAN.md` 仍將「人類玩家逾時自動出牌防卡關保險」標示為「未完成」，未反映單機版 `HumanTurnTimeoutGuard`（45 秒、設定開關預設關閉，涵蓋 4P 開局棄牌／出牌／挑小時卡／各角色待決能力）已實裝之現況。
  - **修改目標**：將 `docs/GAMEPLAY.md` 目錄第 6 項同步為 `4P / 5P 模式` 與對應錨點，並於 `docs/IMPROVEMENT_PLAN.md` 區分單機逾時代打已實裝範圍與多人伺服器權威逾時裁決待辦項目。
  - **改動檔案**：`docs/GAMEPLAY.md`、`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：僅同步文件描述，不改動任何遊戲程式、規則、樣式或雙語字典；`file://`、`classic.html` 與雙語字典鍵值不受影響。
  - **驗證結果**：`npm run verify` 全 12 道自動化驗證關卡通過（含關卡 2 增量禁用詞與格式檢查）。

### 2026-12-13
- **`docs: 同步 README、GAMEPLAY 與 GAME_MANUAL 模式描述至現行七種模式`**
  - **問題原因**：README「雙對戰規模模式」與 `docs/GAMEPLAY.md` 目錄、第四節只寫 3P／5P，漏 4P 狩獵、5P 天使陣容與純競標 3P／4P／5P（現行共 7 種）；GAMEPLAY 戰術章「齒輪既是生命也是 MP」與現行 MP 規則不符（MP 上限等於本局開局齒輪數、局內不增減，天使為開局齒輪 ×2，消耗 MP 不扣齒輪／分數）；面向玩家的 GAMEPLAY 與 `docs/GAME_MANUAL.md` 仍有「毒牌」及單用「被吞噬」用語。GAME_MANUAL 另有三處與同一文件現行條文直接矛盾：第六節模式表寫天使「目前無專屬主動能力及常駐護盾；存活 GP 依 1:1 計分」、第五節流程圖寫第 3 名及以後「未進入鐘面！免疫本回合處決」、第五節階段 5 受詛者守護寫「同格或相鄰」，皆與第三節天使／受詛者條文及第五節內文不符；開頭、目錄、第六節標題的「四大模式」計數亦落後，背景段「鐘錶匠」未跟故事中文改稱「錶匠」。
  - **修改目標**：README 改為七種對局模式清單、「四大模式對照」改為「七種模式對照」；GAMEPLAY 開頭與目錄同步，第四節改為七種模式比較表（玩家組成、整場局數、每局手牌、小時牌庫、重點），純競標平手決勝用語同步為「被時惡吞噬次數」；戰術章 MP 一句改照現行規則；「毒牌避讓／高危險毒牌」改為「高刻度避讓／高刻度小時卡」，正文單用「被吞噬」同步為「被時惡吞噬」；GAMEPLAY 第九節歷史變更紀錄保留原文不改。GAME_MANUAL：模式表天使列改照第三節（明牌出牌、守護與飛翔、MP 上限開局 GP ×2、被扣除 GP 總數換分）、流程圖第 3 名改為「未取得小時卡，位置維持上一回合；已有位置者仍可能受罰」、階段 5 受詛者守護改照第三節（已鎖定珍貴回憶格、跨格遠距不限距離）；「四大模式」計數改為七種模式，「躲避毒牌」與單用「被吞噬」用語同步，背景段「鐘錶匠」改「錶匠」。
  - **改動檔案**：`README.md`、`docs/GAMEPLAY.md`、`docs/GAME_MANUAL.md`、`docs/CHANGELOG.md`。已核對無英文對應文件（無 `README.en.md`／GAMEPLAY／GAME_MANUAL 英文版），無須同步英文版。
  - **防踩雷決策**：模式組成、手牌張數、整場局數與小時牌庫張數依修正稿對程式與 GAMEPLAY 現行條文核對（4P／5P／天使陣容 36 張，3P 與純競標 24 張）；不改任何程式與規則，只同步文件描述。
  - **驗證結果**：本機未執行 repo 程式碼（未跑 `npm run verify`），以 diff 逐項核對與 GitHub Actions CI 為準。

### 2026-12-12
- **`fix(ui,server,ci)`: 修正進化目標選單焦點流失並補齊 5P_ANGEL WebSocket 整合測試**
  - **問題原因**：
    1. `renderEvolutionPanel()` 將 `targetRoleName` 納入 `youngRenderSig`；使用者更改下拉選項後簽章立即改變，焦點保護失效，整個進化面板被清空重建，導致鍵盤焦點流失。
    2. `server/game_engine.js` 已支援 `5P_ANGEL`，但既有 `server/test_client.js` 只測試 5P／4P／3P，沒有真人天使先出牌及天使先出牌階段斷線接管的 WebSocket 整合驗證。
  - **修改目標**：
    1. 讓單純更改目標身份不觸發結構重繪；在既有 DOM 節點上更新身份說明，保留原生 select 與鍵盤焦點。
    2. 新增三名真人（第三席天使）參與的 5P_ANGEL 完整對局，以及真人天使在階段 1A 斷線後由 AI 接管並推進至階段 1B 的測試。
    3. 將 WebSocket 整合測試納入 GitHub Actions，並維持正式伺服器預設訊息節流上限。
  - **改動檔案**：`js/ui/ui_panel_abilities.js`、`scripts/checks/stage6_ui.js`、`server/test_client.js`、`.github/workflows/verify.yml`、`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. `youngRenderSig` 仍追蹤遊戲模式、玩家身份、角色、其他玩家佔用身份、小時卡集合及天使明牌狀態；只排除玩家可即時更改的 `targetRoleName`，持卡或佔用身份變動仍會重繪。
    2. 角色說明只在 `change` 事件中更新，不替換 select DOM；若遊戲結構狀態同時改變，原有簽章差異仍允許正常重繪。
    3. 5P_ANGEL E2E 使用三個真人連線確保第三席是天使，並保留 AI 補位；守護／飛翔只在真實對局進入相應待決階段時透過 WebSocket 執行，測試輸出記錄實際觸發次數，不把未觸發情境宣稱為已驗證。
    4. CI 只透過 `MAX_MESSAGES_PER_WINDOW=1000` 放寬測試伺服器節流；正式預設仍為 40 則／10 秒。
    5. `file://`、`classic.html`、雙語字典及遊戲規則均未修改；Cloud Run 部署仍獨立待驗收。
  - **驗證結果**：PR CI run #325 全部通過：`npm run verify` 12/12 關；`npm ci --prefix server` 安裝成功；臨時伺服器 `/health` 回應正常；`npm --prefix server run test:ws` 的 QUICK_MATCH、RESUME、5P_ANGEL、5P、4P、3P 全部通過。5P_ANGEL 三真人完整對局 220 步，實際執行守護 3 次、飛翔 2 次；人類天使階段 1A 斷線 AI 接管通過。Cloud Run 部署未納入本次驗證。

- **`chore(core,ui,docs,server): 第三批架構收斂、重複邏輯清理與線上端到端測試驗證`**
  - **問題原因**：多處模組仍以顯示名稱片段（如 `.includes('幼')`／`.includes('幼體')`）判定角色型態、`game.js` 與 `save_code.js` 對阻擋中提示旗標／暫態欄位各自重複列舉、`ui_panel_abilities.js` 內重複定義 5 次 HTML 轉義且進化面板未保護 `<select id="target-role-select">` 焦點、`audio.js` 靜音／零音量時仍建立 Web Audio 節點、`docs/ARCHITECTURE.md` 載入表漏列 `review_stats.js` 與天使異能條目；此外 `server/test_client.js` 於多局 `NEXT_ROUND` 連續反覆測試撤回投票並與 `MAX_MESSAGES_PER_WINDOW=40` 節流撞限而逾時。
  - **修改目標**：集中提供語系無關角色型態與單一待決提示／暫態欄位輔助函式、去重 HTML 轉義與保護下拉焦點、靜音短路節省音訊節點建立、同步架構文件，並讓 WebSocket 端到端測試兼顧生產環境防濫用節流與穩定通關。
  - **改動檔案**：`js/core/config.js`、`js/core/game.js`、`js/core/save_code.js`、`js/core/abilities.js`、`js/core/penalty.js`、`js/ui/ui_components.js`、`js/ui/ui_panel_abilities.js`、`js/core/audio.js`、`docs/ARCHITECTURE.md`、`scripts/checks/stage6_ui.js`、`scripts/checks/stage8_victory_accounting.js`、`server/index.js`、`server/test_client.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. Node `vm` 沙盒環境中頂層 `ctx` 與 `ctx.window` 為不同物件，共用於 `config.js` 的跨模組函式須同時宣告為頂層 `function` 並指派至 `window.*`。
    2. `server/index.js` 維持預設 `40` 則/10 秒的線上防濫用節流，僅允許透過環境變數 `MAX_MESSAGES_PER_WINDOW` 供測試環境覆寫。
- **`chore(core,server,ui): 第二批品質與架構精進（存檔碼欄位、逾時代打、幼體戰術對齊、i18n 天使映射與伺服器效能強化）`**
  - **問題原因**：(1) `save_code.js` 未攔截受詛者／天使等待旗標，漏存本局 `reviewStats` 及 `hourHandSwapUsed`／`angelFlightUsedThisTurn`／`hasEvolvedThisGame`，還原時亦未重置天使／受詛者暫態；(2) `HumanTurnTimeoutGuard` 未涵蓋 4P 時之惡開局棄牌 `waitingSinPreRoundDiscard`；(3) `ui_components.js` `assessHourCardTactics()` 仍使用已廢止的同時代／總和 `>= 14` 舊配方，`ai_engine.js` `isTimeDemonEvolutionTargetCard()` 漏掉 `'幼年'` 時代；(4) `locales` 與 `i18n.js` 缺少天使與純競標角色對照、`ui_online_lobby.js` 誤用 `getLang()` 且殘留未使用的 `renderActiveMatch()`、`ui.js` `getFivePRoleMechanicsHtml('ANGEL')` 文案過期、`game.js` 重複重置 `specialAbilityUsed`；(5) `server/game_engine.js` 每次開房重編譯核心腳本，且 `server/index.js` 房號使用 `Math.random()` 並缺閒置房間回收機制。
  - **修改目標**：補齊存檔碼欄位與等待攔截、納入 4P 開局棄牌逾時代打、對齊幼體戰術預警與 AI 幼年時代判定、補齊雙語天使映射與清除過期文案／死碼／重複邏輯、強化伺服器 `vm.Script` 預編譯、加密隨機房號與閒置大廳／已結束房間 TTL 回收，並補齊 Stage 6、10、12 回歸測試。
  - **改動檔案**：`js/core/save_code.js`、`js/ui/ui_settlement.js`、`js/ui/ui_components.js`、`js/core/ai_engine.js`、`locales/zh-TW.js`、`locales/en-US.js`、`js/core/i18n.js`、`js/ui/ui_online_lobby.js`、`js/ui/ui.js`、`js/core/game.js`、`server/game_engine.js`、`server/index.js`、`scripts/checks/stage6_ui.js`、`scripts/checks/stage10_ai_decision_quality.js`、`scripts/checks/stage12_review_stats.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. `save_code.js` 匯入舊存檔若缺少 `reviewStats`，自動以空收集器結構補齊而不報錯；新增暫態旗標於讀檔時一律顯式歸零。
    2. `server/index.js` 僅對大廳中或已結束（`!room.engine || room.engine.gs.gameEnded`）且超過 `ROOM_IDLE_TTL_MS` 的房間執行自動回收，不中斷進行中對局。
    3. `assessHourCardTactics()` 與 `isTimeDemonEvolutionTargetCard()` 皆須與 `abilities.js` `checkEvolutionCondition()` 的 4 大進化條件與全部 4 個時代（`幼年`、`少年`、`青年`、`中年`）保持單一事實來源對齊。
- **`fix(multiplayer,ui,settlement)`: 修補線上時之惡階段錯位、受詛者斷線死鎖、視野快照缺漏、結算分歧、雙重 Esc 與特殊勝利 XSS**
  - **問題原因**：(1) 線上伺服器等待出牌時 `gs.phase` 為 `'minute'`，但 `abilities.js` 的時之惡「惡之牽引」與「封鎖」硬性檢查 `phase === 'preMinute'` 導致線上無法發動，且伺服器 `HOUR_HAND_BOTTOM`／`SIN_SEAL`／`SIN_TARGETING` 缺少 `pendingMinuteSeatIds` 階段檢核；(2) `server/game_engine.js` 的 `convertControllerToAI()` 僅處理一次 `waitingCursedProtectChoice`，面對 2 名以上可守護 `0 GP` 時魔時會導致房間死鎖；(3) `getStateForController()` 與 `adaptServerStateToLocal()` 漏傳 `d6Die`、`shieldUsed`、`hasEverBeenEjected` 及終局權威結果欄位；(4) `ui_settlement.js` 局末表把被吞噬天使得分顯示為 `+0`、終局標題自行重算導致 3P 全滅／同時歸零／受詛者獎勵分顯示分歧，且 `renderSpecialVictoryProgress` 未轉義部分動態文案；(5) `ui_modals.js` 與 `ui.js` 重複註冊 `Escape` 監聽器導致一次連關兩層彈窗，且按 `Esc` 關閉 `#story-overlay` 未切回主 BGM。
  - **修改目標**：打通線上時之惡與時針出牌前異能階段判定、修復受詛者多目標斷線接管迴圈、補齊線上視野快照與轉接器欄位、統一結算面板天使出局得分與終局權威判定並補齊 XSS 轉義、收斂單一 `Escape` 處理與故事 BGM 切回，並補齊 Stage 6 與 Stage 8 回歸測試。
  - **改動檔案**：`js/core/abilities.js`、`server/game_engine.js`、`js/ui/ui_online_lobby.js`、`js/ui/ui_panel_abilities.js`、`js/ui/ui_settlement.js`、`js/ui/ui_modals.js`、`js/ui/ui.js`、`scripts/checks/stage6_ui.js`、`scripts/checks/stage8_victory_accounting.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 線上伺服器出牌前異能在 `abilities.js` 透過 `isPreMinuteAbilityPhase()` 兼容 `Array.isArray(gameState.__serverHumanSeatIds) && gameState.phase === 'minute'`，並於伺服器 `useAbility()` 同步檢核 `pendingMinuteSeatIds.has(seatId)`，單機仍維持嚴格 `preMinute` 限制。
    2. `convertControllerToAI()` 接管 `waitingCursedProtectChoice` 一律以帶上限的 `while` 迴圈消費全部剩餘目標，確保斷線後不會殘留等待狀態。
    3. `renderGameOverPanel()` 優先讀取核心寫入的 `victoryType`／`victoryTeam`／`winReason`／`isScoreTie`，僅在舊資料缺欄位時使用回退判定。
    4. 所有彈窗鍵盤 `Escape` 關閉僅由 `ui_modals.js` 單一監聽器處理，且 `#story-overlay` 的主 BGM 切回統一收歸 `closeModal()` 執行。
- **`fix(4p)`: 4P 狩獵模式改用與 5P 相同的 36 張時代／珍貴小時牌庫**
  - **問題原因**：4P 原使用 24 張無時代、無珍貴卡的簡化牌庫，但四個幼體進化配方皆需要珍貴卡，導致 4P 幼體實際上無法進化；AI 進化挑牌、時代微光點與多人伺服器剩餘時代資料也只開放 5P／5P_ANGEL。
  - **修改目標**：4P 新開局直接使用既有 36 張牌庫（五時代、12 張珍貴卡、每刻度恰 1 張珍貴卡），四個進化配方與 5P 完全相同，不另寫 4P 專用配方；3P 與純競標維持 24 張無珍貴卡。
  - **改動檔案**：`js/core/game_setup.js`、`js/core/ai_engine.js`、`server/game_engine.js`、`index.html`、`classic.html`、`locales/zh-TW.js`、`locales/en-US.js`、`docs/GAMEPLAY.md`、`docs/GAME_MANUAL.md`、`docs/ARCHITECTURE.md`、`docs/MULTIPLAYER_PROTOCOL.md`、`scripts/checks/stage4_stress.js`、`scripts/checks/stage7_gameplay_invariants.js`、`scripts/checks/stage9_ability_ai.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 舊 4P 存檔匯入時原樣還原已序列化的牌庫，不在進行中對局偷換牌庫；只有新開局使用 36 張。
    2. 死亡時代 12 號卡、時代微光點與故事呈現隨同一副牌庫自然適用於 4P；不另加未經確認的 4P 牌庫裁剪規則。
    3. `classic.html` 線上 4P 按鈕更正為「狩獵模式」；classic 單機缺少 4P 入口屬既有不一致，本次未擴大處理。

### 2026-12-11
- **`feat(review,tests)`: 終局回顧補上被罰數字串、補齊時針邊界斷言與 Stage 11 頂牌置換／覺醒天使口徑區分**
  - **問題原因**：核對現行 `main` 後確認伺服器 `HOUR_HAND_SWAP_TOP` 與文件開局 GP 上限已關閉，但仍有兩處待補：(1) 時針驗收尚缺 `undefined`／非陣列／無效牌值與資源不足邊界斷言，且 Stage 11 `hourHandPreMinuteAI` 統計包裝器漏計時針覺醒天使且未區分頂牌置換（`hourHandSwapTop`）與頂牌移底（`hourHandMove`）；(2) 終局回顧的整場總計與各局對照表目前只顯示受罰次數，未像每局回顧一樣附上被罰刻度數字串。
  - **修改目標**：於 Stage 9 補齊時針邊界與資源不足斷言、於 `scripts/balance_report.js` 與 Stage 11 區分 `hourHandSwapTop`／`hourHandMove`／時針覺醒天使統計；於 `js/core/review_stats.js`、`js/ui/ui_settlement.js`、雙語字典與 Stage 12 補齊終局回顧整場與各局被罰數字串；同步微調 `docs/GAMEPLAY.md` 與 `docs/ARCHITECTURE.md` MP 上限說明。
  - **改動檔案**：`scripts/balance_report.js`、`scripts/checks/stage9_ability_ai.js`、`scripts/checks/stage11_ai_behavior_analysis.js`、`js/core/review_stats.js`、`js/ui/ui_settlement.js`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage12_review_stats.js`、`docs/GAMEPLAY.md`、`docs/ARCHITECTURE.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 終局回顧被罰數字串比照每局回顧格式（` ( 7, 10, 12)`，0 次不加括號），且舊資料無明細陣列時平滑回退空陣列不報錯。
    2. Stage 11 統計包裝器以 `!item.swapUsed && item.player.hourHandSwapUsed` 優先判別頂牌置換並跳過 `hourHandMove`，精準對應 PR #51 同回合互斥規格。
- **`feat(ai,tests)`: 完成 Phase 6 項目 12–15（全模式勝利統計口徑核查、秒針二選一搶首選修正與秒針／分針／時針 Stage 9–10 固定情境補齊）**
  - **問題原因**：核查 Phase 6 項目 12–15 後發現：(1) `scripts/balance_report.js` 預設模式缺少 `5P_ANGEL`，且 `summarizeMode()` 對 `5P_ANGEL` 未輪替人類席位、以 `roleCard` 分組導致幼體時魔進化後出場數拆散失真，亦缺出場數欄位與多人／陣營勝率口徑說明；Stage 8 未覆蓋 `5P_ANGEL` 與 `4P`；(2) `js/core/game.js` 秒針 AI 翻牌二選一在場上僅 1 張安全小時卡時仍以第 2 名門檻省大牌，導致唯一安全卡被第 1 名挑走；(3) Stage 9／10 缺少秒針（封鎖、MP 不足、單牌與二選一）、分針（惡之牽引逃生、未挑小時卡、左右皆空）與時針（3 MP 頂牌置換正向／互斥／已鎖定卡／封鎖／空手牌）固定情境。
  - **修改目標**：統一全 7 模式勝利統計口徑與 Stage 8 驗收、修正秒針 AI 翻牌二選一僅 1 張安全卡時的第 1 名門檻判定、補齊 Stage 9／10 秒針／分針／時針固定情境並同步 `docs/IMPROVEMENT_PLAN.md`。
  - **改動檔案**：`scripts/balance_report.js`、`js/core/game.js`、`scripts/checks/stage8_victory_accounting.js`、`scripts/checks/stage9_ability_ai.js`、`scripts/checks/stage10_ai_decision_quality.js`、`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 所有 AI 調整均依角色設計理據（秒針翻牌二選一避免吞危險卡），不以模擬勝率強行拉齊角色數值。
    2. `balance_report.js` 之 `5P`／`5P_ANGEL`／`4P` 一律以席位 `${p.id} (${p.type})` 統計並明示樣本數與多人勝者口徑，避免進化變換 `roleCard` 造成出場數分母失真。
- **`fix(multiplayer,ai,ui)`: 修正時針「頂牌置換」線上階段衝突、補齊連線大廳 `5P_ANGEL` 開局按鈕與 AI 時針互斥早退**
  - **問題原因**：交叉檢核近期合併程式後發現四處衝突與缺口：(1) 單機出牌前 `phase` 為 `'preMinute'`，但權威伺服器為 `'minute'`，導致 `ui_panel_abilities.js` 的「頂牌置換」按鈕在線上對戰永久鎖死，且伺服器端 `HOUR_HAND_SWAP_TOP` 未檢核 `pendingMinuteSeatIds`；(2) `index.html` 與 `classic.html` 的 `#online-room-panel` 缺少 `5P_ANGEL` 開局按鈕，且 `#start-mode-note-5p-angel` 仍殘留舊版「天使暫無專屬異能」文字；(3) PR #51 新增時針同回合互斥後，`ai_engine.js` 的 `hourHandPreMinuteAI` 在發動頂牌置換後未提前返回，會繼續嘗試移底並觸發警告。
  - **修改目標**：統一時針「頂牌置換」於單機與線上的出牌前階段判定與伺服器端檢核、於雙入口連線大廳補上 `5P_ANGEL` 開局按鈕並同步天使模式說明、讓 `hourHandPreMinuteAI` 遵循同回合互斥提前返回。
  - **改動檔案**：`js/ui/ui_panel_abilities.js`、`server/game_engine.js`、`index.html`、`classic.html`、`js/core/ai_engine.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 線上模式中出牌前階段以 `isOnlineMatch && phase === 'minute' && pendingOnlineActionType === 'PLAY_MINUTE_CARD'` 判定，且伺服器端必須同步檢核 `pendingMinuteSeatIds.has(seatId)`，防止前後端狀態錯位。
    2. 任何開局模式與連線大廳按鈕增修一律同步維護 `index.html` 與 `classic.html` 雙入口。
- **`feat(multiplayer)`: 同步天使完整規則、受詛者珍貴格守護改版與時針 3 MP「頂牌置換」至多人權威伺服器與連線大廳**
  - **問題原因**：單機與 AI 已完成 `5P_ANGEL` 天使完整規則（階段 1A/1B 明牌／暗標、同格守護、階段 5.5 飛翔、3 路線跨局覺醒）、受詛者已鎖定珍貴回憶格跨格守護改版與時針 3 MP 頂牌置換，但線上權威伺服器（`server/game_engine.js`）與連線客戶端（`js/ui/ui_online_lobby.js`、`js/core/game.js`、`js/core/penalty.js`）尚未支援 `5P_ANGEL` 模式、天使兩段式出牌與專屬異能指令，導致線上對戰無法同步操作與狀態。
  - **修改目標**：於 `server/game_engine.js` 補齊 `5P_ANGEL` 模式、階段 1A/1B 天使明牌／秒針覺醒暗標流程（含早出牌攔截、暗標零洩漏與斷線 AI 接管）、`ANGEL_PROTECT`／`ANGEL_FLIGHT`／`HOUR_HAND_SWAP_TOP` 異能指令與視野過濾快照欄位；同步更新 `js/ui/ui_online_lobby.js`、`js/core/game.js`、`js/core/penalty.js` 與 `docs/MULTIPLAYER_PROTOCOL.md`。
  - **改動檔案**：`server/game_engine.js`、`js/ui/ui_online_lobby.js`、`js/core/game.js`、`js/core/penalty.js`、`docs/MULTIPLAYER_PROTOCOL.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 階段 1A 僅允許存活人類天使出牌，其餘真人提前送出 `PLAY_MINUTE_CARD` 一律回傳 `INVALID_ACTION` 攔截；天使確認出牌後立即切入階段 1B 並依明標／暗標決定是否寫入 `angelRevealedBid` 與廣播 `ANGEL_OPEN_BID`（暗標時 `angelRevealedBid` 恆為 `null`，確保暗標零洩漏）。
    2. 斷線 AI 接管（`convertControllerToAI`）同步涵蓋 `waitingAngelHumanBidFirst`、`waitingAngelProtectChoice` 與 `waitingAngelFlightChoice`，防止人類天使斷線造成全房卡死。
    3. 視野過濾快照（`getStateForController`）僅對未遭能力封鎖之時針或時針覺醒天使本人下發 `hourDeckTop`，其餘玩家一律為 `null`。
- **`feat(i18n,docs)`: 天使與時針／受詛者新 UI 接入雙語 i18n，同步 `GAME_MANUAL.md` 與 `IMPROVEMENT_PLAN.md`**
  - **問題原因**：近期新增的天使明牌提示條、天使能力面板（計分摘要、守護、飛翔、3 路線覺醒）、時針 3 MP「頂牌置換」按鈕、受詛者新版守護提示與主按鈕等待文字仍為中文硬編碼；`docs/GAME_MANUAL.md` 與 `docs/IMPROVEMENT_PLAN.md` 亦尚未同步最新角色規則與專案進度。
  - **修改目標**：於 `locales/zh-TW.js` 與 `locales/en-US.js` 成對補齊 29 組雙語鍵值（總計 411 鍵 100% 對齊），將 `ui_panel_abilities.js` 與 `ui_components.js` 全數接入 `window.i18n.t()`，並同步更新 `docs/GAME_MANUAL.md`、`docs/IMPROVEMENT_PLAN.md` 與 `docs/CHANGELOG.md`。
  - **改動檔案**：`locales/zh-TW.js`、`locales/en-US.js`、`js/ui/ui_panel_abilities.js`、`js/ui/ui_components.js`、`docs/GAME_MANUAL.md`、`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：所有動態組裝的 i18n 文案與數值皆維持 `textContent` 或 `window.escapeHtml()` 轉義，且字典零 Emoji、中英文鍵值 100% 對齊。
- **`feat(ai,tests)`: 補齊天使專屬出牌／挑牌 AI、其他角色讀取明牌資訊與 Stage 9–11 天使驗證（Phase A+B+C）**
  - **問題原因**：天使實作初版（`5f71d51`）中，天使的分鐘卡出牌與小時卡挑選仍沿用通用高牌／進化收集邏輯、其他角色 AI 尚未讀取 `gameState.angelRevealedBid` 明牌資訊、守護／飛翔門檻偏粗，且 Stage 9／10／11 尚未覆蓋 `5P_ANGEL` 天使固定情境與多種子行為診斷。
  - **修改目標**：依「守護機會為核心效用、一般受罰只作 MP 成本、明牌互動且暗標零洩漏」原則，於 [`js/core/ai_engine.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/ai_engine.js) 實作天使專屬出牌／挑牌、精進守護／飛翔邊際判斷、讓其他角色讀取 `angelRevealedBid`；並補齊 Stage 9／10 固定情境與 Stage 11 `5P_ANGEL` 200 場多種子行為診斷。
  - **改動檔案**：`js/core/ai_engine.js`、`scripts/balance_report.js`、`scripts/checks/stage9_ability_ai.js`、`scripts/checks/stage10_ai_decision_quality.js`、`scripts/checks/stage11_ai_behavior_analysis.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 天使專屬挑牌（`chooseHourCardForAngelAI`）以同格守護價值優先於時代補齊與滿 MP 珍貴卡；MP 缺口明顯時才提高珍貴回能權重，且絕不為了一般受罰去搶高刻度。
    2. 守護 AI 於天使 0 GP 殉道前須核對是否為最後 1 名存活時魔（防全滅）、受詛者是否可於已鎖定珍貴格免費接手，或已近局末（`roundMarker >= 10`）；飛翔無隊友格時須確保飛後剩餘 `>= 2 MP` 才調整站位。
    3. 其他角色僅在 `gameState.angelRevealedBid` 非 `null` 時讀取明牌數值；秒針覺醒選擇暗標時 `angelRevealedBid` 為 `null`，確保暗標零洩漏。
    4. Stage 11 `5P_ANGEL` 多種子報表僅作行為診斷，不以勝率強行綁架角色設計。
- **`feat(game-end-review)`: 終局面板新增「終局回顧」整場回顧區**
  - **問題原因**：M3-1 每局回顧只顯示單局三個數字；每局摘要在 `freezeForRound` 後就被下一局覆寫，整場資料是丟掉的，終局面板看不到整場加總。
  - **修改目標**：終局面板排行榜抽屜內、最後一局回顧區下方新增「終局回顧」區：整場三個數字（高刻度受罰與避險為各局加總；MP 關鍵比例為整場 `mpKeySpent / mpSpent` 重算，不把各局百分比平均）加上「各局對照表」（每局一行）；純競標模式也顯示回顧，MP 比例那項直接隱藏；舊存檔無整場歷史時顯示「無資料」。
  - **改動檔案**：`js/core/review_stats.js`（`freezeForRound` 累積 `reviewHistory`、新增 `computeGameSummary`／`freezeGameSummary`）、`js/core/game.js`（`endGame` 凍結整場摘要）、`js/core/save_code.js`（存檔帶 `reviewHistory`，讀檔續玩可繼續累積）、`js/ui/ui_settlement.js`（新增 `renderGameEndReviewHtml`、終局面板插入）、`locales/zh-TW.js`、`locales/en-US.js`（新增 `ui.game_over.review` 鍵值）、`scripts/checks/stage12_review_stats.js`（多局累積、MP 整場重算、舊存檔無資料、純競標隱藏 MP）、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. MP 比例一律整場重算，不把各局百分比平均（局與局 MP 花費不同，直接平均算錯）。
    2. 整場歷史不完整時（例如舊存檔讀檔續玩、第一局摘要缺失）不顯示不完整加總，顯示「無資料」。
    3. 同一局重複凍結不重複計入，保留第一次的摘要（收集器已歸零，重算只會得到空摘要）。
    4. 每局回顧的收集邏輯（S1/S2 判定、避險定義）與結算邏輯不動；只加摘要累積與凍結。
    5. 玩家介面用「被時惡吞噬」，不用「毒牌」；中英文鍵值同步。
  - **驗證結果**：本機未執行 `node --check`、Stage 12 與 `npm run verify`（執行環境限制，見 PR 內文）；Stage 12 擴充內容為多局累積、MP 整場重算、舊存檔無資料、純競標隱藏 MP，請以 GitHub Actions CI 與使用者本機驗證為準。未做完整對局測試。
- **`feat(angel,abilities,penalty)`: 實作天使完整規則、受詛者珍貴格遠距守護改版與時針 3 MP「頂牌置換」新能力**
  - **問題原因**：`docs/ANGEL_DESIGN.md` 已完成全數規則定案，但遊戲程式本體的天使仍為無異能基礎版、受詛者守護仍採舊版同格／相鄰條件、時針尚未具備 3 MP 頂牌置換能力。
  - **修改目標**：依定案規格將天使核心機制（MP=開局 GP×2 滿池開局、階段 1A/1B 明牌出牌、一般受罰改扣 1 MP 不扣 GP、珍貴小時卡 +1 MP、守護 1 MP + 扣 1 GP、階段 5.5 飛翔、局終被扣 GP 1:1 反轉計分、3 路線未選指針跨局覺醒）、全模式受詛者「已鎖定珍貴回憶格」遠距守護改版，以及全模式時針 3 MP「頂牌置換」（含受詛者回合末延遲鎖定）完整實作至核心邏輯、AI、UI、手冊與自動化測試。
  - **改動檔案**：`js/core/config.js`、`js/core/game_setup.js`、`js/core/review_stats.js`、`js/core/save_code.js`、`js/core/abilities.js`、`js/core/penalty.js`、`js/core/game.js`、`js/core/ai_engine.js`、`js/ui/ui_panel_abilities.js`、`js/ui/ui_components.js`、`js/ui/ui_settlement.js`、`scripts/checks/stage4_stress.js`、`scripts/checks/stage7_gameplay_invariants.js`、`docs/GAMEPLAY.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 天使守護（階段 5.2，優先）與受詛者守護（階段 5.3，次之）共用 `angelProtectedIds`／`cursedProtectedIds` 去重，避免同目標被重複守護；受詛者改版後不再檢查自身站位距離，只檢查目標所在格是否存在 `isPrecious && isLocked`。
    2. 時針「頂牌置換」換上珍貴卡時不立即呼叫 `checkAndLockPreciousCards`，改寫入 `pendingDeferredPreciousLocks`，若受詛者該回合移離該格則標記 `sczMovedThisTurn = true`，回合結束前於 `inRoundEndActions` 執行 `resolveDeferredPreciousLocks`。
    3. `stage4_stress.js` 與 `ui_settlement.js`（AutoNextRoundTimer / AFK 逾時回退）同步納管 `waitingAngelProtectChoice` 與 `waitingAngelFlightChoice`，防止人類扮演天使時狀態機卡住或誤觸自動跳回合。
    4. 本次維持純 `<script>` 零建置架構，雙擊 `file://`、`classic.html` 與雙語鍵值 100% 相容。
- **`docs(angel)`: 產出天使角色與受詛者守護改版正式設計規格書（`docs/ANGEL_DESIGN.md`）**
  - **問題原因**：原天使概念草案（`angel-role-concepts-2026-12-10.md` 與 `angel-role-design-final-2026-12-11.md`）歷經多輪設計迭代，包含一般受罰改扣 MP、MP 上限調整為開局 GP×2、珍貴小時卡回能、飛翔時機與範圍、守護代價調整、未選指針 3 路線覺醒，以及受詛者守護改為「已鎖定珍貴回憶格」等更新，須整合為一份零歧義的正式規格文件作為後續實作依據。
  - **修改目標**：建立 `docs/ANGEL_DESIGN.md`，完整定案天使核心規則、3 種未選指針跨局覺醒能力、受詛者跨格守護改版、單回合完整執行時序與後續實作影響清單（本次僅建置規格文件，不更動遊戲程式碼）。
  - **改動檔案**：新增 `docs/ANGEL_DESIGN.md`；修改 `docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 天使 MP 上限固定為開局 GP × 2 且滿池開局；一般受罰改扣 1 MP（最低至 0、永不因一般受罰扣 GP），「守護」（1 MP + 扣 1 GP）為天使唯一扣除 GP 與局終 1:1 換分的途徑。
    2. 基礎「飛翔」發生於階段 5 處決之後、回合結束前，限定順時針移動 1 格（1 MP，非處決刻度且有小時卡）；分針覺醒【飛翔強化】解鎖逆時針移動與跨 1 格之不連接小時格（順／逆時針 ±1 格消耗 1 MP，跨 1 格 ±2 格多消耗 1 MP、共 2 MP）。
    3. 天使守護（同格時魔或受詛者，不限 0 GP）與受詛者守護（已鎖定珍貴回憶格之 0 GP 時魔，標準 5P 與 5P_ANGEL 同步套用）分工獨立；同目標同時符合時，結算順序為天使優先、受詛者次之。
    4. 時之惡「能力封鎖」同步封鎖天使的飛翔、守護與所有覺醒能力（預知失效、頂牌移底失效、強制明標且無法 1/60 轉換）。
    5. 時針（時魔）於全模式新增「頂牌置換」（新小時卡打出前、消耗 3 MP、每回合 1 次：將腳下未鎖定小時卡與牌庫頂牌交換並移至新小時卡刻度，換上珍貴卡當下不立即鎖定，但若受詛者剛好在該格且該回合未移動，回合結束時仍會鎖定），並保留原「頂牌移至底部」；同時將時針「頂牌移至底部」複製給時針覺醒天使、將秒針「1/60 分鐘卡轉換」複製給秒針覺醒天使。
- **`test(stage12)`: 修正跨 VM 陣列比較，恢復完整 CI 驗證**
  - **問題原因**：PR #46 合併後，GitHub Actions 的 Stage 12 在比較 VM 執行環境產生的陣列時，嚴格深層比較因跨 realm 原型不同而失敗；陣列元素內容本身正確。
  - **修改目標**：只將測試結果陣列轉換為目前測試 realm 的普通陣列，再沿用既有嚴格深層比較；不更動回顧統計、遊戲規則或角色能力。
  - **改動檔案**：`scripts/checks/stage12_review_stats.js`（將 `map()` 結果以陣列展開運算建立本 realm 陣列）。
  - **防踩雷決策**：修正限定於測試斷言，不降低比較嚴格度、不改成字串比較，也不改動 10／11／12 刻度且階段 5 實際受罰的高刻度受罰定義。
  - **驗證結果**：PR #47（`851bc6c`）CI 通過；合併至 `main` 的 commit `f660b55`，GitHub Actions run #296 的 Stage 1–12 全數通過，Stage 12 高刻度受罰、S1／S2／1-60 避險、MP 上限、MP 比例、快照凍結及渲染測試通過。此項不代表 Cloud Run 部署或 WebSocket 實測已完成。
- **`fix(m3-1)`: 將回顧統計更正為「高刻度受罰」，同步 MP 上限介面與第三名規則文件**
  - **問題原因**：每局回顧以 10／11／12 刻度且階段 5 實際扣 GP／護盾作為收集條件，卻使用「被時惡吞噬」命名，混淆受罰與出局；兩處 MP 儀表仍以當前 GP 作上限；手冊／架構仍殘留第三名絕對免疫的舊規則，Stage 12 缺少 S2 與 1／60 互換獨立情境。
  - **修改目標**：回顧統計改名為「高刻度受罰」並保留舊狀態資料相容轉換；所有 MP 儀表及文件一致採本局開局 GP 作固定上限；第三名及以後不取得小時卡、保留上一回合位置且仍可能受罰；補足 Stage 12 情境並將驗證流程文件更新為 12 關。
  - **改動檔案**：`js/core/review_stats.js`、`js/core/game_setup.js`、`js/ui/ui_settlement.js`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage12_review_stats.js`、`js/ui/ui_components.js`、`js/ui/ui_hand_drag.js`、`js/ui/tutorial_mode.js`、`index.html`、`classic.html`、`docs/GAME_MANUAL.md`、`docs/ARCHITECTURE.md`、`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 高刻度受罰只記錄階段 5 實際扣 GP 或護盾，不推論玩家因此被吞噬；10／11／12 以結算當下保留位置判斷，非高刻度、未受罰及僅有位置但未扣資源均不計。
    2. 舊收集器 `poisonHits` 內容原本即符合高刻度實際受罰條件，遷移至新欄位；舊摘要欄位僅作顯示相容退路。
    3. MP 儀表統一讀取 `ReviewStats.getMpCap`；舊存檔缺少 `roundStartGearCards` 時才退回當前 GP，不改動 MP 消耗、回能或 GP／護盾處罰機制。
    4. 第三名及以後只是不取得本回合小時卡，既有鐘面位置不清除；尚未有位置者維持 `null`，不將「未取得小時卡」等同免疫。
    5. Stage 12 只驗證既定規則與統計定義，不以勝率或模擬結果作角色能力調整依據。
  - **驗證結果**：待執行 Stage 12、全 12 關、JavaScript 語法與雙語鍵值檢查。
- **`docs(m3-1)`: 對齊「成功避險」註解與文件定義，正式納入秒針 S1 付費改牌退出鐘面**
  - **問題原因**：`js/core/review_stats.js` 頂部註解原寫為「只算進鐘面後」，與秒針 S1「付費看牌後改打小牌退出鐘面」之現行實作字面有出入。
  - **修改目標**：保留秒針 S1 避險判定邏輯，將註解與設計定義正式對齊為「進鐘面後以能力避險（分針跳格／秒針 S2），或付費發動秒針能力看牌後改打小牌退出鐘面（S1）」，仍排除免費打小牌不上鐘面與幼體被動防禦。
  - **改動檔案**：`js/core/review_stats.js`、`docs/CHANGELOG.md`。
- **`fix(rules)`: MP 上限兩處對齊開局齒輪數**
  - **問題原因**：已確認規則是 MP 上限在開局時以齒輪數決定，局內不再增減；但仍有三處用「當前齒輪數」當 MP 上限：(1) `js/core/penalty.js` 2.5 節時之惡單獨受罰回能以 `sinPlayer.gearCards` 為上限，齒輪被扣後回能跟著變少；(2) M3-1 `recordAbility` 記錄的 `mpMax` 取能力發動當時的 `player.gearCards`，另有 7 處呼叫點直接傳入當前齒輪數算出的 `mpMax`；(3) `js/core/game.js` `endGameRound` 時之惡飢餓懲罰後把 `sinPlayer.mana` 箝制到當前齒輪數。
  - **修改目標**：前兩處上限都改成開局齒輪數；第 3 處移除箝制，扣齒輪後 MP 維持不變。新增玩家欄位 `player.roundStartGearCards`：`GameState` 建構時預設 0，`initializeGame`（首局）與 `endGameRound` 發下一局手牌時（次局起）隨 `player.mana` 賦值一併寫入；`save_code.js` 匯出時一併保存，舊存檔讀入缺失時兩處以當前齒輪數為退路，不報錯。
  - **改動檔案**：`js/core/game_setup.js`（建構預設值、`initializeGame` 寫入）、`js/core/game.js`（`endGameRound` 發牌寫入、秒針兩處 `recordAbility` 呼叫點改用 `ReviewStats.getMpCap`，以及 `endGameRound` 時之惡飢餓懲罰後 MP 箝制移除）、`js/core/penalty.js`（2.5 節回能上限改讀開局齒輪數，4P 不適用與齒輪 < 0 不回能條件不動）、`js/core/review_stats.js`（新增並匯出 `getMpCap`、`recordAbility` 退路改用開局齒輪數、註解同步更正）、`js/core/abilities.js`（5 處 `recordAbility` 呼叫點改用 `ReviewStats.getMpCap`）、`js/core/save_code.js`（匯出玩家欄位新增 `roundStartGearCards`）、`docs/CHANGELOG.md`。
  - **防踩雷決策**：只改上限取數，不動回能條件、日誌格式與 M3-1 其餘欄位；`recordAbility` 仍優先採用呼叫點傳入的 `mpMax`（stage12 測試傳入固定值不受影響）。飢餓箝制移除時只刪 `mana` 箝制到當前齒輪數那一行，`mana < 0` 下限、飢餓扣 2 齒輪與出局判定皆保留。秒針雙牌伏擊避險回饋已由 PR #44 整個移除，不再返還 MP。另 `docs/GAMEPLAY.md` 第 51、111 行與 `docs/ARCHITECTURE.md` 第 196 行仍寫「MP 上限等同當前齒輪數」，文件未同步更新，留待後續處理。
  - **驗證狀態**：改過的 JS 檔通過 `node --check`；全文 grep 確認 `mpMax` 不再取當前齒輪數。未本地測試：未跑完整對局；`npm run verify` 執行狀態見 PR 內文。
- **`docs(copy)`: 更正遊戲內第 3 名「絕對免傷」文案，對齊 PR #38 的規則更正**
  - **問題原因**：遊戲內文案多處寫第 3 名及以後「絕對免傷／完全免疫／不參與受罰／GP 毫髮無損」，與已由 PR #38 寫入 `docs/GAMEPLAY.md` 的正確規則不符：暗拍第 3 名只是拿不到小時卡，小時值不更新、維持上一回合的落子，階段 5 仍是受罰候選。
  - **修改目標**：把遊戲內文案改成正確規則：不拿小時卡、位置維持上一回合、仍可能受罰；打小牌只能避開落到新的高危刻度，上一回合的位置還在，並非絕對安全。中英文同步、意思一致。
  - **改動檔案**：`locales/zh-TW.js`（戰術提示、戰術提醒、純競標簡介、未進入鐘面說明、規則對照、鐘面刻度說明、翻牌流程共 7 處）、`locales/en-US.js`（對應 7 處）、`index.html` 與 `classic.html`（規則對照各 1 處）、`js/ui/tutorial_mode.js`（教學 R2 步驟、純競標簡介、戰術提醒、步驟 1 戰術思維共 4 處）、`docs/CHANGELOG.md`。
  - **防踩雷決策**：只改文案字串，不改程式邏輯；已正確的敘述不動（秒針「雙牌伏擊」未進鐘面返還 1 MP、FAQ「GP 扣到 0 會立刻被吞噬嗎？」、時之惡庇護與飢餓規則）；`docs/GAMEPLAY.md` 已由 PR #38 改好，本次不動。
  - **驗證狀態**：改過的 `locales/zh-TW.js`、`locales/en-US.js`、`js/ui/tutorial_mode.js` 通過 `node --check`；遊戲內文案全文 grep「絕對免傷」「完全免疫」「100% 免疫」「不參與受罰」「毫髮無損」「immune to penalties」「absolute immunity」零殘留（`docs/CHANGELOG.md` 的歷史紀錄引述舊句不在此限）。未本地測試：未跑完整對局、`npm run verify`。
- **`fix(rules)`: 移除扣齒輪時把 MP 箝制到當前齒輪數的寫法**
  - **問題原因**：`js/core/penalty.js` 在扣齒輪時會把 `player.mana` 箝制到當前齒輪數（`if (player.mana > player.gearCards) player.mana = Math.max(0, player.gearCards)`，註解「MP 不能超過當前齒局數」），與已確認規則不符：MP 上限在開局時以齒輪數決定，之後上限不會再增減直至開新局；扣齒輪不動 MP 上限，消耗 MP 也不扣齒輪。
  - **修改目標**：移除四處箝制寫法，扣齒輪後 MP 維持不變。
  - **改動檔案**：`js/core/penalty.js`（`handleDiceDeduction` 破盾與無盾兩處、階段 5 時魔扣齒輪處、天使扣齒輪處）、`docs/CHANGELOG.md`。
  - **防踩雷決策**：只移除箝制邏輯，齒輪扣除、護盾、吞噬判定（齒輪 < 0 才被吞噬）、幼體防禦、出局後 MP 歸零皆不動；`js/core/game_setup.js` 的 `player.mana` 開局賦值不動；M3-1 PR #37 的檔案不動。
  - **驗證狀態**：改過的 `penalty.js` 通過 `node --check`；全文 grep 箝制寫法零殘留。未本地測試：未跑完整對局；`npm run verify` 未在 VM 執行（待使用者本機跑）。
- **`fix(rules)`: 移除秒針雙牌伏擊避險回饋（未進鐘面不再返還 1 MP）**
  - **問題原因**：秒針發動雙牌伏擊後若最終未進入前兩名（未上鐘面），系統返還 1 MP；使用者決定整個返還機制拿掉，發動後不論是否進鐘面都不再返還。
  - **修改目標**：移除避險回饋整段邏輯與相關文案；雙牌伏擊本身（暗蓋 2 張分鐘卡、翻牌後二選一、另一張退回手牌、消耗 3 MP／3P 2 MP）不變。
  - **改動檔案**：`js/core/game.js`（移除返還邏輯與人類發動點的 `usedSecondHandDoubleThisTurn` 旗標設定）、`js/core/ai_engine.js`（移除 AI 發動點 3 處同名旗標設定）；`locales/zh-TW.js`、`locales/en-US.js`（雙牌伏擊說明，中英文同步）、`js/ui/tutorial_mode.js`（秒針得分指南）、`docs/GAMEPLAY.md`、`docs/GAME_MANUAL.md`（雙牌伏擊說明與階段 3 揭牌說明）；`docs/CHANGELOG.md`。
  - **防踩雷決策**：旗標 `usedSecondHandDoubleThisTurn` 只為返還機制而存在，確認 M3-1 的秒針避險判定（`secondHandPending`／`recordCardSwitch`）不依賴它才整支移除；`stage9_ability_ai.js` 互換測試斷言該旗標為 `undefined`，移除後仍成立，不動測試；`docs/GAMEPLAY.md` 第九節歷史紀錄「秒針雙牌避險返還 MP（`f987959`）」與 `docs/CHANGELOG.md` 既有條目引述為歷史紀錄，不動。
  - **驗證狀態**：改過的 `game.js`、`ai_engine.js`、`tutorial_mode.js`、`locales/zh-TW.js`、`locales/en-US.js` 通過 `node --check`；現行程式與文案 grep `usedSecondHandDoubleThisTurn`、`pickerIdSet`、「避險回饋」零殘留（本條紀錄與 `docs/GAMEPLAY.md` 第九節歷史紀錄引述除外）；「返還 1 MP」只剩歷史紀錄引述。未本地測試：未跑完整對局、`npm run verify` 未在 VM 執行（待使用者本機跑）。
- **`docs(m3-1)`: 移除「成功避險」定義中的「抵免傷害」一項**
  - **問題原因**：「抵免傷害」唯一對應的能力是幼體絕境防禦，但那是被動自動觸發、已明確排除；排除後沒有其他自我抵免主動能力，分類一直留空。
  - **修改目標**：避險定義只剩兩種：進鐘面後離開受罰位置（分針跳格）與改變出牌（秒針 S1/S2）；S1/S2 判定與幼體絕境防禦不動。
  - **改動檔案**：`js/core/review_stats.js`、`docs/CHANGELOG.md`。
- **`fix(hour-hand)`: 時針「頂牌置換」與「頂牌移至底部」改為每回合互斥，只能使用其中一個**
  - **問題原因**：兩個主動能力原本獨立計數（頂牌置換用 `hourHandSwapUsed` 旗標、頂牌移至底部用 `hourHandMoveCount` 計數器），同一回合可以連續發動，AI 也會先評估頂牌置換再評估頂牌移底，單回合可連續消耗 4–6 MP，與「每回合只能選其中一個」的規則決定不符。
  - **修改目標**：沿用既有計數做互斥、不新增欄位：`canUseHourHandSwapTopCard` 在本回合已用頂牌移至底部（`hourHandMoveCount > 0`）時回傳不可用；`hourHandMoveTopToBottom` 在本回合已用頂牌置換（`hourHandSwapUsed`）時擋下並提示。頂牌移至底部本身同回合用兩次仍允許；時針覺醒天使只有頂牌移至底部，不受影響。連線對戰伺服器載入同一份 `js/core/abilities.js`，權威判定同步生效。
  - **改動檔案**：`js/core/abilities.js`（兩處互斥檢查）、`js/ui/ui_panel_abilities.js`（頂牌移底按鈕可用判定與兩按鈕不可用原因標籤）、`scripts/checks/stage4_stress.js`（新增互斥回歸斷言：置換後移底被擋、移底後置換被擋、移底兩次仍允許）、`docs/GAMEPLAY.md`、`docs/ANGEL_DESIGN.md`、`docs/CHANGELOG.md`。
  - **驗證結果**：本次未在本機執行 `node --check`、Stage 4 或 `npm run verify`（執行環境限制，未授權處理 repo 複本）；改動以逐段核對 diff 為準，待 GitHub Actions CI 與本機 `npm run verify` 確認。
- **`fix(m3-1)`: 高刻度受罰改為不限位置，被罰即計入，每局回顧顯示被罰數字串**
  - **問題原因**：M3-1 每局回顧第一個數字「高刻度受罰」原本只計階段 5 結算當下站在 10／11／12 且實際被扣 GP 或護盾的回合；使用者 2026-12-11 決定改定義：不再限於 10／11／12，只要因高小時在階段 5 被罰便計入統計（位置 7 被罰也算），名稱維持「高刻度受罰」。
  - **修改目標**：`recordPenaltyOutcome` 拿掉位置至少 10 的條件，階段 5 實際被扣且有站位數字即記入；每局回顧標籤改為次數後附被罰數字串（按回合順序），例如「3 次 ( 7, 10, 11)」，0 次不加括號；下方「第 X 回合 Y 號」明細維持不動。終局回顧的整場總計與各局對照表維持只顯示次數，不加數字串。
  - **改動檔案**：`js/core/review_stats.js`（判定條件與頂部定義註解）、`js/ui/ui_settlement.js`（每局回顧標籤組被罰數字串）、`locales/zh-TW.js`、`locales/en-US.js`（僅 `ui.round_ready.review.high_clock_penalty` 加 `{positions}` 佔位，中英文同步；`ui.game_over.review` 不動）、`scripts/checks/stage12_review_stats.js`（第 3 節改寫為新定義：7／9 號受罰計入、10／11／12 照計、未受罰不計；S1／S2／1-60 回合號順延避開去重鍵重複；凍結斷言 5 次與位置列表 `[7,9,10,11,12]`；渲染斷言含數字串與 0 次不加括號）、`docs/CHANGELOG.md`。
  - **防踩雷決策**：幼體絕境防禦擋下的扣減不進 `penalizedIds`，定義上仍不算，不改；`pos !== null` 條件保留，只作資料完整性檢查（被罰者必有站位數字）；成功避險（S1／S2）與 MP 關鍵比例定義不動；`docs/GAMEPLAY.md`、`docs/GAME_MANUAL.md` 只講戰略上的高危刻度、未寫回顧統計定義，無須同步。
  - **驗證結果**：本次未在本機執行 `node --check`、Stage 12 或 `npm run verify`（執行環境限制，未授權處理 repo 複本）；改動以逐段核對 diff 為準，待 GitHub Actions CI 與本機 `npm run verify` 確認。

### 2026-12-10
- **`docs(copy)`: 更正遊戲內文案「被吞噬」判定門檻為齒輪 < 0 才出局**
  - **問題原因**：`index.html`、`classic.html` 遊戲內規則備援文案與 `locales/zh-TW.js` 註解仍寫「齒輪歸零且再次受傷」即被吞噬，`locales/en-US.js` 亦寫 "If GP drops to 0 and take damage again"；但程式 `js/core/penalty.js` 的 `checkEjectionAndWinCondition` 是齒輪 < 0（即 -1）才被吞噬，齒輪為 0 本身是安全的。文件 `docs/GAMEPLAY.md` 與 `docs/MULTIPLAYER_PROTOCOL.md` 已由 PR #39 修正，本次只修遊戲內文案。
  - **修改目標**：文案改成程式的寫法：齒輪扣至小於 0（即 -1）才被吞噬出局；齒輪為 0 時仍在場上、尚未出局，須再受一次傷害（扣至 -1）才會被吞噬。中英文同步、意思一致。
  - **改動檔案**：`index.html`、`classic.html`（規則備援文案，齒輪說明與 *註 各一處）；`locales/zh-TW.js`（*註 一處）；`locales/en-US.js`（GP 說明一處）；`docs/CHANGELOG.md`。
  - **防踩雷決策**：只改文案字串，不改程式邏輯；已正確的敘述不動（`locales/zh-TW.js` GP 說明「歸零且無護盾再次受傷（扣至負數）」、FAQ「GP 扣到 0 會立刻被吞噬嗎？」及其英文對應句、`locales/en-US.js` "Dropping below 0 (negative) devours"）。第 3 名及以後的「絕對免傷」文案（`locales/zh-TW.js`／`locales/en-US.js` 規則說明內）屬於另一議題，本次不動。
  - **驗證狀態**：改後全文 grep「歸零且再次受傷」「drops to 0 and take damage again」零殘留；改過的 `locales/zh-TW.js`、`locales/en-US.js` 通過 `node --check`。未本地測試：未跑完整對局、`npm run verify`。
- **`test(verify)`: 擴充分階段驗證至 12 關，新增每局回顧獨立測試關卡**
  - **問題原因**：`scripts/checks/stage1_syntax.js` 尚未納入近期新增的 `review_stats.js`、`save_code.js` 與 `ui_online_lobby.js`，且「每局回顧」功能尚無獨立可單獨執行的 `--stage=N` 自動化測試關卡。
  - **修改目標**：維持各關卡職責單一，補齊關卡 1 語法檢查清單並新增關卡 12（`scripts/checks/stage12_review_stats.js`），專門驗證 `ReviewStats` 收集、避險判定、MP 比例統計、快照凍結與 `renderPostGameReviewHtml` 渲染。
  - **改動檔案**：新增 `scripts/checks/stage12_review_stats.js`；修改 `scripts/checks/stage1_syntax.js`、`scripts/verify.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：新增測試一律獨立拆為新關卡並支援 `node scripts/verify.js --stage=12` 單獨執行，避免讓既有不相關關卡膨脹或耦合。
- **`docs(GAMEPLAY)`: 更正第 3 名及以後並非免疫受罰**
  - **問題原因**：文件多處寫第 3 名以後「不上鐘面、免疫受罰／完全不參與階段 5 處決／齒輪 100% 毫髮無損」，與實際流程及程式不符：暗拍第 3 名只是拿不到小時卡，小時值不更新、維持上一回合的落子，階段 5 仍可能受罰。
  - **修改目標**：把文件改成正確規則：不拿小時卡、位置不更新維持上一回合、仍是階段 5 受罰候選；同步修正流程圖、階段 3、對照表、階段 5 候選範圍說明與第八節實戰心法。
  - **改動檔案**：`docs/GAMEPLAY.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：階段 5 受罰候選以程式為準——所有未出局且有數值位置（`currentClockPosition` 為數字）的玩家，不以「本回合有沒有進鐘面」劃分。
- **`feat(m3-1)`: 每局回顧——局結算彈窗下方顯示三個數字**
  - **問題原因**：局結算彈窗只顯示排名與得分，玩家看不到自己這局在高刻度被扣了幾次、有沒有成功避險、MP 花得值不值得，無法從每局經驗調整打法。
  - **修改目標**：每局結束時在 `showRoundReadyModal` 排行榜下方顯示「本局回顧」區：被時惡吞噬幾次、成功避險幾次、MP 用在關鍵回合的比例。只做每局回顧，整場回顧不在本次範圍；最終局（B）：同一區回顧也在終局面板排行榜下方顯示，顯示的是最後一局的每局回顧，不是整場加總。
  - **改動檔案**：新增 `js/core/review_stats.js`；`js/core/game_setup.js`、`js/core/abilities.js`、`js/core/game.js`、`js/core/penalty.js`、`js/ui/ui_settlement.js`、`locales/zh-TW.js`、`locales/en-US.js`、`index.html`、`classic.html`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 齒輪同時是生命值與局末分數，MP 上限等於當前齒輪數；消耗 MP 不扣齒輪、不扣分數；MP 取數一律讀 `player.mana`，上限讀 `player.gearCards`。
    2. 玩家介面一律寫「被時惡吞噬」；「毒牌」只留在內部討論、程式註解與指標名稱，不出現在玩家文案與 locales 字串。
    3. 結構化 `reviewStats.abilityLog` 是在各能力發動點旁邊額外記錄，不解析 `appLogger.log` 文字、不取代文字日誌。
    4. 避險只計進鐘面後、階段 4 前是受罰目標、階段 4 用能力後階段 5 沒被扣的回合；打小牌不上鐘面不算，幼體絕境防禦（被動自動觸發）不算。
    5. 最終局回顧（B，已補做）：最終局不走 `showRoundReadyModal`，改在 `renderGameOverPanel` 排行榜下方共用 `renderPostGameReviewHtml` 顯示同一區回顧；讀的是 `endGameRound` 凍結的 `lastReviewSummary`（最後一局的每局回顧），不是整場加總。終局主按鈕在面板頂部，不會被回顧區遮住。
    6. `currentClockPosition` 在局內跨回合保留，階段 5 可能罰到本回合沒進鐘面、但仍留在舊高刻度的玩家；回顧以階段 5 實際被扣為準。
  - **驗證狀態**：改過的 JS 檔案皆通過 `node --check`；收集器與渲染函式以 Node harness 驗證（分針避險、被時惡吞噬計數、秒針 S1/S2 換牌判定、中英 locales 鍵值 100% 同步）；另以真實 `abilities.js`／`penalty.js`／`game_setup.js` 模擬一局分針避險＋被扣回合，摘要數字正確。未本地測試：未跑完整對局、未驗證固定種子、3P/5P、手機視口、`npm run verify`。B 補做後：改過的 `ui_settlement.js` 通過 `node --check`；Node harness 以真實 `review_stats.js` 凍結最終局摘要（被時惡吞噬 1、避險 1、MP 3 點關鍵比例 67%）並呼叫真實 `renderGameOverPanel`，確認回顧區正確插入排行榜下方、重複渲染不重複、無摘要時不顯示、無「毒牌」字樣。
- **`docs(rules)`: 更正「被吞噬」判定門檻為齒輪 `< 0` 才出局，與程式一致**
  - **問題原因**：`docs/GAMEPLAY.md` 寫「齒輪歸零且再次受傷」與「齒輪扣至 0 再次受創」即被吞噬，但程式 `js/core/penalty.js` 的 `checkEjectionAndWinCondition` 是齒輪 `< 0`（即 `-1`）才被吞噬，齒輪為 0 本身是安全的；`docs/MULTIPLAYER_PROTOCOL.md` 的 `EATEN` 事件觸發時機亦寫成「GP 歸零」，門檻同樣不符。
  - **修改目標**：文件改成程式的寫法：齒輪扣至小於 0（即 `-1`）才被吞噬出局，齒輪為 0 時仍在場上、尚未出局，須再受一次傷害才會被吞噬。
  - **改動檔案**：`docs/GAMEPLAY.md`（齒輪元件說明、階段 5 處決結算兩處）、`docs/MULTIPLAYER_PROTOCOL.md`（`EATEN` 事件觸發時機）、`docs/CHANGELOG.md`。
  - **防踩雷決策**：只改敘述門檻的部分，不改程式碼；與程式一致的敘述不動（例如時之惡飢餓懲罰「GP 低於 `0` 被吞噬」、`docs/GAME_MANUAL.md`「GP 已降至 `0` 且無護盾時再次受傷（扣至負數 `-1`）」）。`docs/GAMEPLAY.md` 另有未合併 PR #38（第 3 名受罰規則）在改同一文件，兩者段落不同，合併時依順序處理。
- **`fix(m3-1)`: 移除局後回顧的玩家動作評論句，回顧只留三個數字**
  - **修改內容**：不再顯示「這局打得穩，繼續保持。」等對玩家動作的評論句。刪除 `js/core/review_stats.js` 的 `computeTipKey` 與摘要 `tipKey` 欄位、`js/ui/ui_settlement.js` `renderPostGameReviewHtml` 的評論區塊（每局版與終局版共用，不留空行與佔位）、`locales/zh-TW.js` 與 `locales/en-US.js` 的 `ui.round_ready.review` 四鍵（`tip_devoured`／`tip_evaded`／`tip_mp`／`tip_default`，中英同步刪）。三個數字的收集與計算（`poisonHits`、避險、`mpKeyPct`）完全不動。
  - **驗證狀態**：改過的 JS 檔案皆通過 `node --check`；Node harness 以真實 `review_stats.js` 與 `ui_settlement.js` 驗證每局版與終局版渲染皆只有三個數字、無評論句、無 `tipKey`／`tip_*` 殘留引用，中英 locales 鍵值仍 100% 同步。未本地測試：未跑完整對局、未驗證固定種子、3P/5P、手機視口、`npm run verify`。
- **`docs(plan)`: 盤點後續改良計劃並新增 AI 與多人部署工作階段**
  - **問題原因**：`docs/IMPROVEMENT_PLAN.md` 的進度摘要與項目狀態不一致；部分原定工作已完成（例如 `penalty.js`、驗證腳本拆分、CSS 本體拆分及 Context Bundle 指令），但仍列為未完成；近期 AI 策略、多人連線及 Cloud Build／Cloud Run 部署工作亦未納入原計劃。
  - **修改目標**：按目前可查核的程式、測試及變更紀錄重新標示原有項目狀態；保留仍待處理的安全、無障礙、模組拆分及效能工作；新增 Phase 6「AI 策略與角色行為研究」及 Phase 7「多人連線整合測試與正式部署」。
  - **改動檔案**：`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 只將已有程式或文件證據支持的項目標示為已完成；未實際執行的 WebSocket 連線測試及 Cloud Run 部署驗收仍列為待辦。
    2. 舊有 3P 勝率數字只保留為歷史資料，不直接當成現行基準或平衡調整目標。
    3. AI 策略以角色設計、規則及固定情境測試作為判斷依據，多種子統計只用於診斷。
    4. Cloud Build 部署計劃保留既定的 `server/cloudbuild.yaml`、`server/Dockerfile`、`gcr.io` 映像路徑及 `asia-east1` Cloud Run 目標；GitHub Actions 成功不等同雲端部署成功。
    5. 本次只整理計劃文件，不修改遊戲程式、角色能力、伺服器設定或雲端權限。
  - **驗證狀態**：已按目前可查核的檔案及近期變更紀錄完成狀態盤點；文件更新後仍須檢查禁用詞增量位置、Markdown 結構及兩份文件內容一致性。
- **`feat(ai)`: 依時針鐘面風險與策略方向調整分鐘手牌評分及小時卡移牌判斷**
  - **問題原因**：原時針 AI 只使用單一高數值分鐘牌強度分數，未先依自身鐘面位置決定下一回合應搶奪小時卡或置身事外，因而無法正確評估不同策略下的手牌競爭力。
  - **修改目標**：先依鐘面位置分級（10–12 高度風險、7–9 中度風險、1–6 低風險）決定策略；高度風險採搶奪，低風險採置身事外，中度風險比較 50–60 與 1–49 分鐘卡數量，數量相同則沿用原有小時卡風險判斷。搶奪策略以 50–60 評分，置身事外以 1–49 評分，手牌越不符合策略，越積極移走高風險小時卡。
  - **改動檔案**：`js/core/ai_engine.js`, `scripts/checks/stage9_ability_ai.js`, `docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 珍貴卡優先保留、12 號小時卡原有最高危險判斷、3P 專屬門檻、MP 消耗與每回合最多兩次移牌限制均維持原狀。
    2. 7–9 號位置的手牌數量相同或手牌資料不可用時，不強行指定策略分數，直接沿用原有小時卡風險機率。
    3. 時針策略分數使用獨立函式；通用 `getMinuteHandStrengthScore` 保留原定義，避免改變分針等其他 AI 角色的資源係數。
    4. 固定情境檢查只確認策略分級及程式判斷是否符合既定設計，不以勝率或模擬結果作為修改依據。
- **`refactor(ui,docs,tests)`: 完成 Phase 3 核心 UI 模組職責整理（拆出 `ui_panel_score.js`、`ui_panel_discard.js`、`ui_settings.js`）**
  - **問題原因**：`js/ui/ui_panels.js`（897 行）混雜出牌歷史、即時總分／得分歷程／特殊勝利與棄牌堆／時間線／60 格矩陣三組職責；`js/ui/ui.js`（2025 行）內設定面板與自訂字型上傳佔逾 860 行，且殘留供 `ui_hud_fx.js` 使用的 `lastSpawnOffsets`。
  - **修改目標**：依「不為拆分而拆分、零建置 `<script>` 架構、保留全部既有全域 API 與初始化順序」原則，拆出 `js/ui/ui_panel_score.js`、`js/ui/ui_panel_discard.js`、`js/ui/ui_settings.js` 並將 `lastSpawnOffsets` 歸位至 `js/ui/ui_hud_fx.js`，同步更新雙入口 HTML、Stage 5／6 驗證、`AGENTS.md`、`docs/ARCHITECTURE.md` 與 `docs/IMPROVEMENT_PLAN.md`。
  - **改動檔案**：`js/ui/ui_panels.js`、`js/ui/ui_panel_score.js`、`js/ui/ui_panel_discard.js`、`js/ui/ui_settings.js`、`js/ui/ui_hud_fx.js`、`js/ui/ui.js`、`index.html`、`classic.html`、`scripts/checks/stage5_html.js`、`scripts/checks/stage6_ui.js`、`AGENTS.md`、`docs/ARCHITECTURE.md`、`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`。
- **`feat(a11y,docs,tests)`: 完成 Phase 1 無障礙基礎檢查（彈窗 ARIA／Focus Trap／Reduced Motion）與 `docs/ARCHITECTURE.md` 全文核對**
  - **問題原因**：雙入口所有 `.modal-overlay` 缺少 `aria-labelledby`/`aria-label`、`js/ui/ui_modals.js` 缺少無子按鈕備援聚焦與巢狀彈窗焦點還原、`prefers-reduced-motion` 未即時追蹤系統變更且缺少自動化無障礙測試；同時 `docs/ARCHITECTURE.md` 漏列 5 支腳本、`GameScheduler`、AI 策略分層、`server/` 模組與 11 關驗證腳本。
  - **修改目標**：補齊雙入口彈窗無障礙標題語意、強化 `ui_modals.js` 焦點管理與 `prefers-reduced-motion` 雙向控制、於 Stage 6 新增情境 13 無障礙回歸測試，並全面同步 `docs/ARCHITECTURE.md` 與 `docs/IMPROVEMENT_PLAN.md`。
  - **改動檔案**：`index.html`、`classic.html`、`js/ui/ui_modals.js`、`js/ui/ui.js`、`styles/style_extras.css`、`scripts/checks/stage6_ui.js`、`docs/ARCHITECTURE.md`、`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`。
- **`docs(plan)`: 依最新進度更新 `docs/IMPROVEMENT_PLAN.md`（標記 XSS 轉義完成、Phase 5 定案採方案 A 與增補雙底線規則）**
  - **問題原因**：`docs/IMPROVEMENT_PLAN.md` 尚未反映 `4cb7dec`、`5ac15b4`、`e5f0e6f` 的完成進度與新確立的專案底線。
  - **修改目標**：將 Phase 1 動態 HTML 轉義審查標記為已完成、將 Phase 5 定案為維持方案 A（守住 `file://` 免建置雙擊即玩底線），並於第三節同步納入「設計理據優先」與「零建置雙擊即玩三項必檢」規則。
  - **改動檔案**：`docs/IMPROVEMENT_PLAN.md`、`docs/CHANGELOG.md`。
- **`chore(rules)`: 增訂「設計理據優先」與「零建置雙擊即玩底線」兩項專案守則**
  - **問題原因**：為避免未來開發與平衡討論過度以勝率數字作為改規則的唯一目標，並防止新功能無意間破壞 `file://` 直接雙擊遊玩、經典版相容性或雙語鍵值一致性，需將核心開發底線明文化。
  - **修改目標**：於 `AGENTS.md` 第三節新增第 7、8 條守則，並同步收錄至 `docs/CHANGELOG.md` 第一節防踩雷清單（第 18、19 項）。
  - **改動檔案**：`AGENTS.md`、`docs/CHANGELOG.md`。
- **`fix(security,ui,tests)`: 補齊 8 支 UI／看板檔案動態 HTML 插入點轉義審查與 XSS 回歸測試**
  - **問題原因**：連線對戰允許玩家自訂暱稱，經審查 8 支目標檔案發現角色狀態卡（`ui_components.js`）、比牌動畫舞台（`ui_animations.js`）、局末結算表與落後追趕橫幅（`ui_settlement.js`）、受詛者監控列表（`ui_panel_abilities.js`）、棄牌頂牌 `title` 屬性（`ui_panels.js`）與角色／預覽氣泡（`ui_hand_drag.js`）仍有未轉義動態字串直接拼入 `innerHTML`，且缺少自動化 XSS 回歸測試。
  - **修改目標**：純文字角色標題與狀態改優先使用 `textContent`，必須組裝 HTML 之處全面補齊 `window.escapeHtml()`（含屬性值轉義）；確認 `js/ui/ui.js` 與 `js/modern/modern_board.js` 無未轉義使用者文字插入點；於 Stage 6 新增涵蓋 6 個渲染函式的 XSS 回歸測試情境。
  - **改動檔案**：`js/ui/ui_components.js`、`js/ui/ui_animations.js`、`js/ui/ui_settlement.js`、`js/ui/ui_panel_abilities.js`、`js/ui/ui_panels.js`、`js/ui/ui_hand_drag.js`、`scripts/checks/stage6_ui.js`、`docs/CHANGELOG.md`。
- **`fix(ui)`: 修正 `#confirm-move-btn` 檢查秒針二選一狀態時改用 `getCurrentHumanPlayerId()`（承接 PR #30）**
  - **問題原因**：`js/ui/ui.js` 的 `#confirm-move-btn` 點擊處理器仍直接以全域 `HUMAN_PLAYER_ID` 比對 `waitingSecondHandFinalChoicePlayerId`，在連線對戰覆寫席位 ID（`window.__HUMAN_PLAYER_ID_OVERRIDE`）或未定義作用域下可能比對錯誤或拋錯；原 PR #30 指向已移除的根目錄 `ui.js` 而無法直接合併。
  - **修改目標**：改呼叫同作用域既有的 `getCurrentHumanPlayerId()`（與 `bindNextStepButton()` 一致），並關閉過時的 PR #30。
  - **改動檔案**：`js/ui/ui.js`、`docs/CHANGELOG.md`。

### 2026-12-09
- **`docs(rules)`: 同步 `GAMEPLAY.md` 規則導向角色說明並對齊 4P／5P 終局存活進化 `+3 分` 條件**
  - **問題原因**：`docs/GAMEPLAY.md` 尚未同步 `35c6c8f` ～ `a950aaa` 的角色圖鑑改版與 5P 天使陣容說明；另查核 `endGame()` 確認已進化時魔 `+3 分` 適用於 4P／5P 終局且須當下仍存活（`!p.isEjected`），手冊與中英文遊戲內說明原僅記載「第 5 局結束時」。
  - **修改目標**：將 `docs/GAMEPLAY.md` 第四～六節同步為規則導向格式並補上天使基礎條目，同時精準對齊 4P／5P 終局存活進化 `+3 分` 表述於手冊與雙語字典。
  - **改動檔案**：`docs/GAMEPLAY.md`、`docs/GAME_MANUAL.md`、`locales/zh-TW.js`、`locales/en-US.js`、`docs/CHANGELOG.md`。
- **`docs(rules)`: 以規則導向文字更新角色圖鑑與遊戲內詳細說明**
  - **問題原因**：角色說明含有小說化定位描述及未同步的能力細節；時針預知能力未完整列出資訊範圍；分針舊文案仍可能使玩家誤以為目標格有人時需要額外 MP；5P 天使陣容尚未完整呈現在角色說明中。
  - **修改目標**：統一以客觀、規則導向格式介紹角色定位、能力效果、發動時機、MP 消耗、使用限制、陣營勝利、個人任務及加分條件。
  - **改動檔案**：`docs/GAME_MANUAL.md`、`locales/zh-TW.js`、`locales/en-US.js`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 角色介紹不使用小說化稱號或宣傳式形容；角色定位只描述其實際遊戲功能。
    2. 時針被動預知與主動移牌分開說明；預知資訊包含數字、時代及珍貴卡狀態。
    3. 分針全模式固定消耗 2 MP，只能移動至緊鄰且已有小時卡的刻度；12 與 1 相鄰，目標格有人不增加 MP。
    4. 5P 標準陣容與天使陣容分開列示；完全狩獵任務依陣容分別計算 3 名或 2 名時魔。
    5. 天使只記載目前已實裝的基礎規則，不推測尚未加入的技能或任務。
    6. 純競標模式仍不使用角色能力；本次只更新說明文件，不變更遊戲程式與實際規則。
  - **驗證狀態**：已逐項對照 `js/core/abilities.js`、`js/core/penalty.js`、`js/core/game.js`、`js/core/config.js` 及目前模式設定；尚未執行完整自動化驗證。

### 2026-12-08
- **`chore(rules,ci,verify)`: 增訂禁用詞「增量位置檢查守則」並改版 Stage 2 檢查邏輯**
  - **問題原因**：`AGENTS.md` 尚未明確規定禁用詞僅查「新增／修改位置」，且 `scripts/checks/stage2_locales.js` 以固定 20 檔名單執行全域掃描；同時 CI 預設 `fetch-depth: 1` 無法取用完整 diff。
  - **修改目標**：確立「只在有新增或修改文字時才檢查該位置」規範，改寫 Stage 2 為只掃描 `git diff` 新增／變更行與新建文字檔（排除隔離目錄與二進位檔，無異動則略過），並補齊單元測試與 CI `fetch-depth: 0`。
  - **改動檔案**：`AGENTS.md`、`scripts/checks/stage2_locales.js`、`.github/workflows/verify.yml`、`docs/CHANGELOG.md`。
- **`feat(abilities,mode,ui,server,tests)`: 統一分針全模式 2 MP 相鄰換格，並於 5P 模式新增 `[1 時之惡, 1 受詛者, 2 時魔, 1 天使]` 陣容選項**
  - **問題原因**：
    1. 原分針異能在 3P 模式消耗 `3 MP`、目標格已有其他角色站立時額外 `+1 MP`，且可跨越空白格跳躍至遠處下一張有牌的刻度，規則複雜且跨區跳格強度過高。
    2. 後續預計加入新角色「天使」，需先在「開始新遊戲」與開場快速啟動選單的 5P 模式中建立可遊玩的 `[1 時之惡, 1 受詛者, 2 時魔, 1 天使]` 陣容雛形與選角入口，驗證 5P 少一名時魔對局時的牌庫、懲罰與 UI 相容性。
  - **修改目標**：
    1. 分針異能改為全模式（`5P`／`4P`／`3P`）統一消耗固定 **`2 MP`**，徹底移除目標格有人額外 `+1 MP` 的規則與介面警示，並將移動範圍限縮為僅可順／逆時針移動至**緊鄰且已有小時卡停留**的格子（`12↔1` 相連，不可跨空格）。
    2. 在 `5P` 模式選項下擴充子選項「標準陣容（`5P`）」與「天使陣容（`5P_ANGEL`：`1 時之惡, 1 受詛者, 2 時魔, 1 天使`）」，補齊核心邏輯、線上同步設定、雙語規則與自動化壓力／AI／不變量測試。
  - **改動檔案**：`js/core/config.js`、`js/core/abilities.js`、`js/core/game_setup.js`、`js/core/penalty.js`、`js/core/game.js`、`js/core/ai_engine.js`、`server/game_engine.js`、`js/ui/ui.js`、`js/ui/ui_components.js`、`js/ui/ui_panel_abilities.js`、`js/ui/ui_hand_drag.js`、`js/ui/ui_hud_fx.js`、`js/ui/tutorial_mode.js`、`js/modern/modern_board.js`、`js/modern/modern_intro.js`、`locales/zh-TW.js`、`locales/en-US.js`、`index.html`、`classic.html`、`styles/modern_components.css`、`styles/modern_hand_responsive.css`、`docs/GAMEPLAY.md`、`docs/GAME_MANUAL.md`、`docs/ARCHITECTURE.md`、`docs/CHANGELOG.md`、`scripts/verify.js`、`scripts/checks/stage4_stress.js`、`scripts/checks/stage7_gameplay_invariants.js`、`scripts/checks/stage9_ability_ai.js`。

### 2026-12-07
- **`docs(rules)`: 同步遊戲玩法手冊與遊戲內詳細規則（時之惡護盾破盾、秒針 1/60、五分頁規則、4 字進度欄與雙篇教學指南）**
  - **問題原因**：`docs/GAMEPLAY.md`、遊戲內詳細規則（`locales/zh-TW.js`／`locales/en-US.js`）及 `index.html` 仍殘留舊版護盾與角色文案（受詛者上限 3、時之惡與受詛者未區分 `< 0` 與 `≤ 0` 破盾、缺少秒針 `1 / 60` 互換與最新 UI／教學改動）。
  - **修改目標**：完整同步最新規則與介面說明至手冊與中英文遊戲內規則分頁，確保文件與實作 100% 一致。
  - **改動檔案**：`docs/GAMEPLAY.md`、`locales/zh-TW.js`、`locales/en-US.js`、`index.html`、`docs/CHANGELOG.md`。
- **`fix(game,ui,tutorial)`: 補齊時之惡換局護盾重置、統一進度欄 4 字縮寬，並將時魔幼體指南拆分為雙篇對應高亮**
  - **問題原因**：
    1. 前次時之惡護盾改版（`ebaf13c`）將開局護盾改為 `clamp(GP, 2, 6)`、破盾補充改為 `clamp(GP, 1, 6)` 且護盾 `< 0` 才破盾，但 `js/core/game.js` 的 `endGameRound()`（第 2–5 局開局重置）仍遺留舊公式 `clamp(GP + 1, 1, 5)`；`js/ui/ui.js` 的角色說明與 `locales/en-US.js` 多處文案亦未同步更新，且 `ui.js` 規則分頁點擊委派缺少 `event.target.closest` 安全防護。
    2. 進度欄 4 階段文字原為「出牌競標 / 比牌揭曉 / 挑選小時卡 / 懲罰結算」，第 3 項為 5 字導致進度欄無法進一步縮窄。
    3. 教學指南【時魔幼體 · 得分與勝負指南】單篇承載得分、吞噬、進化與保命防禦 4 項重點，篇幅偏長且高亮框無法分別對應 GP 齒輪與進化進度區塊。
  - **修改目標**：
    1. 統一 `endGameRound()` 時之惡護盾重置為 `clamp(GP, 2, 6)`，同步更新 `ui.js` 與 `locales/en-US.js` 文案，補上 `event.target.closest` 保護及 Stage 4 回歸斷言。
    2. 將進度欄第 3 階段改為「挑選小時」（英文 `Pick Hour`），4 項統一為 4 字並收窄桌機 `.hud-drawer-left > .round-phase-tracker` 寬度與內距。
    3. 將【時魔幼體 · 得分與勝負指南】拆分為 `(1/2)`（基礎得分＋吞噬大勝，高亮 `#human-player-area .resource-chip--gear`）與 `(2/2)`（進化目標＋MP 保命防禦，自動展開並高亮 `#evolution-progress-area`），讓玩家透過「下一條 ▶ / ◀ 上一條」切換對應高亮框，並補齊 Stage 3 測試。
  - **改動檔案**：`js/core/game.js`、`js/ui/ui.js`、`js/ui/tutorial_mode.js`、`index.html`、`classic.html`、`styles/modern_components.css`、`locales/zh-TW.js`、`locales/en-US.js`、`scripts/checks/stage3_tutorial.js`、`scripts/checks/stage4_stress.js`、`docs/CHANGELOG.md`。
- **`feat(game,ui)`: 時之惡護盾調整與規則彈窗分頁改版（`8aa01aa`～`ebaf13c`）**
  - **時之惡護盾規則**：每局開局護盾改為 `clamp(GP, 2, 6)`；受罰先扣 2 點護盾，**護盾扣至負數（`< 0`）** 才破裂並扣 1 GP（歸零時暫不扣 GP），破盾後重新補充為 `clamp(GP, 1, 6)`。
  - **規則與選單改版**：詳細規則彈窗新增「流程／角色／異能／階段／數值」五分頁切換，並同步更新雙語文案與 Stage 4 護盾回歸測試。
- **`ci(deploy)`: Cloud Build 自動部署多人伺服器至 Cloud Run（`3490e91`）**
  - **問題原因**：原有 `server/cloudbuild.yaml` 只建置映像，未執行 Cloud Run 部署；先前觸發器使用根目錄 Dockerfile 模式，因專案實際 Dockerfile 位於 `server/Dockerfile` 而找不到檔案。
  - **修改目標**：沿用現有 `gcr.io/$PROJECT_ID/eaten-into-memory-server:latest` 映像命名及專案根目錄建置上下文，讓 Cloud Build 依序建置、明確推送映像，再部署至 Cloud Run 服務 `eaten-into-memory-server`，區域 `asia-east1`。
  - **改動檔案**：`server/cloudbuild.yaml`、`docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. Docker 建置仍使用 `-f server/Dockerfile`，建置上下文維持 `.`，確保 Dockerfile 的 `COPY server/...` 與 `COPY js/core` 路徑正確。
    2. 在部署前明確執行 `docker push`，不依賴 Cloud Build 的 `images` 欄位於所有步驟完成後才進行的自動推送。
    3. 保留現有 `gcr.io` 映像路徑，不在本次變更中遷移映像儲存位置。
    4. Cloud Build Trigger 必須改用 `server/cloudbuild.yaml`；Cloud Build 執行服務帳戶須具備映像推送、Cloud Run 部署及部署身分模擬所需權限。
- **`feat(ai)`: 分針 AI 區分緊急逃生與主動改善位置（`0296ed5`～`bf6399d`）**
  - **設計規則**：目前位置成為實際受罰對象時，優先選擇可解除受罰風險的合法移動，不要求保留 4 MP，也不受五級行動強度降低影響；目前安全時，只有持有至少 4 MP 才考慮主動改善位置。
  - **行動強度整合**：主動改善只在通過 MP 門檻、移動成本及安全性檢查後，按五級行動強度調節意願（1–5 級對應 10%、25%、40%、60%、80%）；不改變逃生優先級或能力硬性限制。
  - **安全條件**：沿用實際受罰對象判斷；主動改善只選擇不增加受罰風險、數值較低且不需額外擁擠成本的位置。
  - **改動檔案**：`js/core/ai_engine.js`, `scripts/checks/stage9_ability_ai.js`, `docs/CHANGELOG.md`。
  - **固定情境測試**：涵蓋低於 4 MP 的緊急逃生、低於 4 MP 時禁止主動改善，以及低／高分鐘牌資源下的行動強度機率調節；本機 `npm run verify` 全部 11 道關卡通過。
- **`feat(ai)`: 將五級行動強度整合至 3P／PURE 小時卡挑選（第三階段第三部分，`88a2d1d`～`62e7e2c`）**
  - **修改目標**：讓 3P／PURE 小時卡挑選依行動強度調節對既定安全策略的投入程度，同時保留原有風險優先順序。
  - **實作範圍**：`chooseHourCardForAI3P()` 一般難度路徑計算 `getAIActionStrength()`；強度 3–5 維持最低風險層級中的原首選，強度 1–2 才按 55%／70% 首選機率考慮同風險次佳卡。
  - **安全限制**：行動強度不得跨越最低風險層級；分針技能原有風險折減保留；簡單難度及對手尚未落位時維持原行為。
  - **測試**：Stage 10 增加 3P／PURE 低強度同風險候選調節，以及資源一般時維持原首選的固定局面測試。
  - **驗證狀態**：GitHub Actions Run #205（`5546af8`）完整 `npm run verify` 通過。
- **`fix(ai)`: 修復進化短路誤觸、低行動強度順位越界、`critical` 候選卡分類、時之惡牽引挑牌方向與存檔 `initialHandCount` 序列化（`f6f33b1`）**
  - **問題原因**：
    1. `makeAIChoice()` 與 `chooseHourCardForAI()` 呼叫 `checkEvolutionCondition()` 時未排除已進化時魔（`時針／分針／秒針`）與非時魔角色（`時之惡`、`受詛者`），導致中後期持續短路跳過守勢、避罰與行動強度邏輯。
    2. `makeAIChoice3P()` 與 `makeAIChoice()` 的 `pickIndex()` 在手牌較少且低行動強度時直接夾在 `handSize`，會跨過中位數反轉策略方向。
    3. `getAIPlayerSituation()` 於 `critical` 狀態提早回傳空 `safeCandidateCards`；`chooseHourCardForAI()` 在 `sinTargetingMode === 'sin'` 時未針對時之惡本人反轉挑牌方向；`save_code.js` 未序列化 `initialHandCount`。
  - **修改目標**：限定進化判定僅作用於 5P 未進化幼體時魔；低強度順位收斂上限限制於手牌中位數（`Math.ceil(handSize / 2)`）；`getAIPlayerSituation()` 先完成候選卡分類再定級；時之惡於惡之牽引模式改挑最能命中時魔／受詛者之小時卡；補齊 `save_code.js` 欄位、清理冗餘變數並補齊 Stage 10 回歸測試，同時整理 `CHANGELOG.md` 日期順序。
  - **改動檔案**：`js/core/ai_engine.js`, `js/core/save_code.js`, `scripts/checks/stage10_ai_decision_quality.js`, `docs/CHANGELOG.md`。
- **`b165d0a`／`277435f` `feat(ai)`: 將行動強度整合至 4P／5P 一般難度小時卡挑選**
  - **修改目標**：於 `chooseHourCardForAI()` 依行動強度調節非硬性目標（如時代補齊次要排序）的投入程度；均衡或更高沿用原本首選，低強度（1–2）時保留改選次佳候選之彈性，並於 `stage10_ai_decision_quality.js` 補齊測試。
- **`7d4f955` `feat(ai)`: 將五級行動強度整合至 4P／5P 一般難度出牌順位**
  - **修改目標**：行動強度調節 AI 對既定策略方向的分鐘牌順位投入程度；強度越高，越傾向該策略指定方向的順位極端，強度越低則向中間順位移動。
  - **實作範圍**：`makeAIChoice()` 一般難度的共用 `pickIndex()`；時魔、時之惡、受詛者及其他角色原有策略分支均沿用原本方向與優先順序。
  - **相容性**：簡單難度維持原有順位；3P／PURE 繼續使用既有專屬策略；進化、危急逃生、珍貴卡目標及早期王牌保留規則不另行改寫。
  - **測試**：`scripts/checks/stage10_ai_decision_quality.js` 新增 4P／5P 高低資源固定局面，驗證時魔、時之惡與受詛者在不同投入強度下仍沿用各自策略方向；同步更新安全守勢的強度 4 預期。
  - **驗證狀態**：GitHub Actions Run #198（`9d50ef5`）完整 `npm run verify` 通過。

### 2026-12-06
- **`feat(ai)`: 將五級行動強度接入 3P／PURE 分鐘牌出牌決策（第三階段第一部分）**
  - **修改範圍**：只整合 `makeAIChoice3P()` 的一般難度選牌順位；簡單難度維持原行為，4P／5P、挑選小時卡及特殊能力尚未整合。
  - **行動原則**：行動強度代表願意投入多少分鐘牌資源以達成當前策略目標，不固定代表出大牌或小牌。由原策略分支決定目標方向（爭取前順位或後順位），強度只調整沿該方向的順位投入。
  - **順位調節**：以強度 3 為原有順位基準；強度每高／低一級，候選順位向該策略方向的極端順位／中間順位移動一級，並限制在有效手牌順位範圍內。強度 5 代表更堅決執行該分支目標，強度 1 則降低投入。
  - **安全規則**：原有毒牌陷阱、緊急逃生、安全刻度、優勢巡航及未落位分支順序不變；只調整各分支原先指定的順位區間，不改寫策略目標。
  - **驗證**：Stage 10 增加資源充足與不足的固定局面測試，並更新安全巡航在積極強度下的預期出牌；GitHub Actions Run #194 的完整 `npm run verify` 通過。
- **`feat(ai)`: 新增資源係數與五級行動強度計算（第二階段）**
  - **資源係數**：`R = Q × S`；`Q` 為目前手牌張數／本局初始手牌張數，`S` 為目前手牌平均強度／100。R < 0.35 時強度 −1；0.35 ≤ R ≤ 0.65 不調整；R > 0.65 時強度 +1；結果限制於 1–5。
  - **處境優先級**：危急時強度固定為 5（極度積極），不受資源係數調低。其他處境依角色基礎強度及資源係數調整。
  - **角色基礎強度（危急／危險／安全／優勢）**：一般玩家 5／3／2／3；時之惡 5／3／3／5；受詛者 5／3／4／5；進化前時魔 5／3／3／4；進化後時魔 5／3／2／2。
  - **角色目標**：時之惡以讓其他合資格角色承受懲罰為攻擊目標；受詛者以安全取得珍貴卡為目標；進化前時魔以推進既定進化條件為目標；進化後時魔只以保護現有齒輪分數為主，不額外追求加分。
  - **初始手牌基準**：初始化及每局重新發牌時記錄 `initialHandCount`；4P 時之惡的局前棄牌後同步更新；落後追趕額外分鐘卡納入新局起始張數。
  - **防踩雷決策**：本階段只建立資源與行動強度評估，不改動既有 AI 出牌選擇、挑牌排序或特殊能力發動邏輯。固定局面測試只驗證公式、門檻、角色分類及優先級。
- **`feat(ai)`: 新增共用四級處境判斷（第一階段）**
  - **修改目標**：新增 `getAIPlayerSituation()`，依照實際受罰對象規則判斷危急、危險、安全及優勢；候選小時卡以位置覆寫方式推演，不修改遊戲狀態。
  - **判斷原則**：危急以目前實際受罰名單為準；危險表示目前未受罰，但至少一張現有候選小時卡會令自己成為受罰對象；安全表示目前未受罰且沒有上述危險候選；優勢須另提供角色目標判斷函式，且目標候選本身必須安全。
  - **模式支援**：沿用 `getAIPenaltyTargets()`，涵蓋 3P、4P／5P 預設、惡之牽引及 PURE，不另建一套受罰規則。
  - **防踩雷決策**：本階段只新增共用判斷入口，不改動既有出牌、挑牌、角色策略或特殊能力行為；沒有候選牌時不自行推測角色目標。
  - **驗證**：在 Stage 10 加入固定局面測試，涵蓋各模式的危急／危險／安全／優勢分類與並列受罰情況。
- **`feat(ai)`: 時針能力加入四級分鐘牌手牌強度評分**
  - **問題原因**：時針 AI 原本只依據頂端小時卡數值、珍貴卡及自身鐘面位置決定是否移牌，沒有考慮自己剩餘分鐘牌的競爭力；當手牌中高數值分鐘牌較少時，AI 仍可能保留高風險小時卡，未能反映其較弱的搶牌能力。
  - **修改目標**：
    1. 將時針 AI 分鐘牌手牌分為四級：`1–19`（1 級）、`20–39`（2 級）、`40–49`（3 級）、`50–60`（4 級）。
    2. 以手牌平均級分換算為 0–100 強度分數，避免因剩餘手牌張數隨回合減少而令分數自然下降。
    3. 以 50 分作原有機率基準；每低／高 10 分，移牌機率增加／減少 5 個百分點，並限制於 10%–95%。手牌資料缺失時沿用原有機率。
    4. 將分數套用於 3P 的 9+ 與位置相關高牌判斷，以及 4P／5P 的 10+ 與等於自身位置判斷；3P 的 11／12 直接移牌、4P／5P 的 12 直接移牌、珍貴卡保留、MP 成本與每回合最多兩次等原有規則不變。
  - **改動檔案**：`js/core/ai_engine.js`, `scripts/checks/stage9_ability_ai.js`。
  - **驗證狀態**：新增固定測試驗證四個區間分數及弱／強手牌對移牌機率的影響；完整自動驗證待 GitHub Actions 執行。
- **`feat(ai)`: 統一受罰風險判斷，並調整進化、秒針及時之惡 AI 決策**
  - **問題原因**：AI 出牌與挑選小時卡時，原本部分判斷只比較時魔或所有存活玩家，與 `penalty.js` 的實際候選角色不同；分針移動、秒針互換及雙牌二選一亦各自使用不同風險算法。時魔 AI 將「可立即進化」無條件置於逃生判斷之前，可能在存在安全小時卡時仍優先取得會令自己受罰的進化牌。時之惡 AI 評估牽引能力時只考慮時魔距離，未反映實際結算亦會把受詛者列入候選。
  - **修改目標**：
    1. 新增 `getAIPenaltyTargets()`，依照 `penalty.js` 的模式、角色資格、未落位條件及並列受罰規則計算實際受罰對象；AI 出牌、挑牌、分針移動及秒針互換共用此判斷。
    2. 時魔 AI 優先選擇「可安全完成進化」的牌；若目前正是受罰對象且存在取得後安全的候選牌，先保障逃生；只有沒有安全逃生選項時才回到原有進化優先級。幼體時魔若符合既有護盾條件，仍視為能承受該次懲罰。
    3. 時之惡 AI 比較預設模式與牽引模式的實際受罰名單；只有牽引能達成避開自身懲罰，或能將原本不會命中時魔的結果改為命中時魔時，才考慮消耗 MP。
    4. 秒針雙牌翻牌後二選一，改以實際受罰名單判斷目前及取得候選小時卡後的風險；只有存在安全候選時才積極爭取選牌權，且珍貴卡意願不再覆蓋安全判斷。
  - **改動檔案**：`js/core/ai_engine.js`, `js/core/game.js`, `scripts/checks/stage9_ability_ai.js`, `scripts/checks/stage10_ai_decision_quality.js`。
  - **驗證狀態**：GitHub Actions run #177 完整 11 關通過；新增固定情境覆蓋受罰候選一致性、危急時安全牌優先於不安全進化牌、安全進化仍保留優先級，以及時之惡牽引目標判斷。測試只驗證既定規則的實作，沒有以勝率或模擬結果決定策略。
- **`fix(server)`: HTTP 路由改以 URL pathname 判斷**
  - **問題原因**：`server/index.js` 原以完整 `req.url` 比對 `/`、`/health` 與 `/rooms`；請求附帶查詢參數時（例如 `/rooms?t=...`）會錯誤回傳 404。
  - **修改目標**：先以 WHATWG `URL` 解析請求路徑，再以 `pathname` 判斷路由；保留原有回應內容與路由行為，允許查詢參數。
  - **改動檔案**：`server/index.js`。
- **`refactor(ai)`: 移除秒針 AI 未使用的 `drawnHours` 區域變數**
  - **問題原因**：`tryApplySecondHandSwapAI()` 重構後不再讀取 `gameState.currentDrawnHourCards`，仍保留原變數宣告。
  - **修改目標**：移除無效讀取，不改變秒針互換判斷、能力消耗或出牌結果。
  - **改動檔案**：`js/core/ai_engine.js`。
- **`style(online)`: 限制公開房間清單高度並啟用內部捲動**
  - **問題原因**：公開等待房間數量增加時，清單會持續向下延伸，擠壓連線大廳其他內容。
  - **修改目標**：為 `.online-public-rooms` 設定 `240px` 最大高度、垂直捲動及 `overscroll-behavior: contain`，讓房間清單自行捲動而不連帶捲動外層。
  - **改動檔案**：`styles/style_extras.css`（共用樣式，現代版與經典版同步套用）。
  - **驗證狀態**：程式碼修改已提交；本機 `npm run verify` 全部 11 道關卡通過（`b2348c2`）。WebSocket 端對端測試尚未於本機執行；`server/package.json` 已宣告 `ws` 依賴及 `test:ws` 指令，但目前可用環境未具備已安裝的 `server/node_modules/ws`，因此不得視為測試通過。
- **`feat(ai)`: 重構秒針 1/60 互換本局範圍判定、位置情境決策與雙選能力互斥優先順序（`df8e068`～`29ed9b4`）**
  - **問題原因**：原先秒針 1/60 互換僅以 `isMinuteCardPlayedInRound` 命名與判斷，未明確限定為「當前大局（`gameRound`）內」已打出之原始數值；同時秒針 AI 在評估 1/60 互換時未依實際受罰規則判定目前位置危急度、細點數門檻未包含 15，且先評估「蓋放 2 張二選一」再評估 1/60 互換，可能與「1/60 互換優先且同回合與雙選互斥」之策略衝突。
  - **修改目標**：
    1. 將 `isMinuteCardPlayedInRound` 統一正名為 `isMinuteCardPlayedInGame` 並限定比對 `gameRound === gameState.gameRound` 之 `originalValue ?? value`，同步對齊核心（`js/core/abilities.js`）、UI 燈號（`js/ui/ui_hand_drag.js`）與線上伺服器驗證（`server/game_engine.js`）。
    2. 重構 `tryApplySecondHandSwapAI()`：依現行受罰規則（`default`／`3P` 最高刻度或 `sin` 距離時之惡最近）判斷位置危急度；危急且本局已出 60 時將 1 當 60 搶小時卡，安全且缺乏細點數牌（定義為 `1–15` 含邊界，連同已抽出的 `chosenCard` 計算）且本局已出 1 時將 60 當 1 避險。
    3. 於 `makeAIChoice3P()` 與 `makeAIChoice()` 將 1/60 互換判定提前至「蓋放 2 張二選一」之前，一旦發動互換即立刻回傳，確保兩種秒針能力同回合完全互斥；並於 `scripts/checks/stage9_ability_ai.js` 補齊本局範圍、位置情境、15 點邊界與互斥優先權自動化測試。
  - **改動檔案**：`js/core/abilities.js`, `js/core/ai_engine.js`, `js/ui/ui_hand_drag.js`, `server/game_engine.js`, `scripts/checks/stage9_ability_ai.js`。

### 2026-12-05
- **`fix(online)`: 修復線上房間遊玩時分鐘牌比較視窗（`#minute-clash-overlay`）沒有出現的問題（`b5de65c`）**
  - **問題原因**：線上模式開牌結算於伺服器端（`server/game_engine.js`）執行並透過 `REVEAL_BIDS` 事件廣播，但前端 `js/ui/ui_online_lobby.js` 收到 `REVEAL_BIDS` 時僅寫入日誌、未呼叫 `window.playMinuteClashAnimation()`，且 `adaptServerStateToLocal()` 將 `isPlayingMinuteClash` 固定為 `false`。
  - **修改目標**：於 `js/ui/ui_online_lobby.js` 在收到 `REVEAL_BIDS` 事件時依座位順與排序後點數組裝 `preSortChoices`／`sortedChoices` 觸發三階段分鐘牌比較動畫，補齊回合去重、同步期間狀態保護、流程欄「2 比牌揭曉」顯示、退場刷新與回大廳／終局／斷線自動清場；並於 `js/ui/ui_animations.js` 放行線上表情按鈕避免誤關視窗。
  - **改動檔案**：`js/ui/ui_online_lobby.js`, `js/ui/ui_animations.js`, `docs/CHANGELOG.md`。
- **`feat(multiplayer)`: 新增 Cloud Run 自動喚醒、冷啟動重試、公開房間清單與一鍵快速配對（`ff899fc`）**
  - **問題原因**：部署於 Google Cloud Run 的連線伺服器閒置休眠後首次連線會因冷啟動逾時失敗，且玩家必須手動交換房號才能組隊，進入門檻較高。
  - **修改目標**：
    1. 伺服器端（`server/index.js`）新增 CORS 支援、`GET /rooms` 公開等待房查詢、WebSocket `LIST_ROOMS` 與 `QUICK_MATCH`（自動加入現有公開房或建立新房號）指令，並同步更新 `docs/MULTIPLAYER_PROTOCOL.md` 與 `server/test_client.js`。
    2. 前端雙入口（`index.html`、`classic.html`）與 `js/ui/ui_online_lobby.js`、`js/ui/ui.js` 新增「一鍵快速配對」「整理公開房」按鈕與公開房間清單，切入連線分頁時自動呼叫 `wakeUpAndRefreshRooms()` 喚醒雲端伺服器，並於冷啟動連線失敗時自動延遲重試最多 2 次。
  - **改動檔案**：`index.html`, `classic.html`, `js/ui/ui.js`, `js/ui/ui_online_lobby.js`, `styles/style_extras.css`, `server/index.js`, `server/test_client.js`, `docs/MULTIPLAYER_PROTOCOL.md`。
- **`docs(rules)`: 將 7 條 UI 與響應式開發防錯守則正式寫入 `AGENTS.md` 與 `docs/CHANGELOG.md`**
  - **問題原因**：近期多次 UI 修改陸續暴露高權重 `!important` 誤藏文案、極矮橫屏缺少替代關閉路徑、局部堆疊上下文遮擋浮層、HTML 行內固定尺寸與側欄靜默裁切等回歸問題，需沉澱為強制執行的專案守則。
  - **修改目標**：於 `AGENTS.md` 新增第四章「UI 與響應式開發防錯守則」並同步增補 `docs/CHANGELOG.md` 核心防踩雷清單第 10～16 條，供後續代理與外部 AI 共同遵循。
  - **改動檔案**：`AGENTS.md`, `docs/CHANGELOG.md`。
- **`test(ai)`: 修正秒針雙選候選牌與實際出牌統計分離**
  - **問題原因**：秒針雙選的 AI 決策回傳兩張待選候選牌，原行為報告將兩張候選值納入「平均選牌」，可能被誤讀為最終實際打出的牌值。
  - **修改目標**：分開累計單張已決定出牌值與秒針雙選候選牌值；報告分別顯示實際出牌平均與候選牌平均。
  - **改動檔案**：`scripts/balance_report.js`, `scripts/checks/stage11_ai_behavior_analysis.js`, `docs/CHANGELOG.md`。
  - **防踩雷決策**：秒針雙選只記錄候選值及雙選次數，不把尚未完成最終選擇的候選牌視為已打出的牌；以固定統計測試鎖定此差異。
  - **驗證狀態**：GitHub Actions run #147 完整 11 關通過，Stage 11 再次完成 3P／4P／5P 各 200 場（600 場）模擬；新增斷言確認秒針雙選候選牌只計入候選牌統計，不混入已決定出牌平均值。首次執行發現候選值計數器初始欄位遺漏，已補齊並於本次通過。
- **`test(ai)`: 新增第十一關 AI 多種子行為分析**
  - **問題原因**：Stage 7、9、10 已驗證開局不變量、特殊能力限制及固定局面決策，但既有多場模擬只統計勝率、分數、被吞噬次數與勝利類型，無法觀察不同隨機種子下 AI 實際出牌、挑牌、能力發動及 MP 消耗的行為分佈；單看勝率不足以判定策略是否出錯。
  - **修改目標**：擴充平衡報告，逐場記錄 3P／4P／5P 的分鐘卡決策、小時卡挑選、危險逃生／毒牌／安全守勢等情境標籤，以及時針、分針、秒針、時之惡、受詛者能力使用次數與 MP 消耗；新增統計合併與輸出完整性測試。
  - **改動檔案**：`scripts/balance_report.js`, `scripts/checks/stage11_ai_behavior_analysis.js`（新增）, `scripts/verify.js`, `docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 只在模擬工具中包裝 AI 決策函式並讀取前後狀態，不修改 `js/core/ai_engine.js`、`js/core/abilities.js`、遊戲規則、角色能力或 MP 成本。
    2. 將分鐘決策、小時挑牌與能力發動分開統計；秒針雙選／換牌獨立標記，避免把候選牌誤當最後實際打出的牌。
    3. 危險逃生、毒牌陷阱、安全守勢等標籤只表示符合該情境的觀察樣本，不直接判定 AI 正確或錯誤；仍須依既定策略及局面證據解讀。
    4. 純競標模式不納入 Stage11 行為分析，既有純競標回歸驗證維持不變。
    5. 不以不同玩家人數或角色勝率差異推斷不公平；如發現異常，先分辨程式錯誤、AI 判斷錯誤與合理策略結果。
  - **驗證狀態**：GitHub Actions run #143 完整 11 關通過；Stage 4 的 52 場壓力測試為 0 例外／0 死鎖。Stage 11 以固定種子 `20261205`、normal 難度、異能開啟，實際完成 3P／4P／5P 各 200 場（合計 600 場）。3P 記錄 13,806 次分鐘決策、9,682 次小時挑牌、2,570 次異能發動及 4,271 MP 消耗；4P 為 26,492／13,466／1,209／2,418 MP；5P 為 43,845／17,807／4,307／9,522 MP。情境標籤於候選牌移除前擷取，且已加入整合測試。勝利類型與角色結果仍須依各模式平手及陣營勝利語義解讀；行為分佈本身不直接判定 AI 錯誤或公平性。
- **`test(ai)`: 新增第十關 AI 戰術決策品質驗證**
  - **問題原因**：Stage 7 已確認 AI 能從合法手牌出牌及候選小時卡挑牌，Stage 9 已覆蓋特殊能力限制與部分 AI 情境；但仍缺少固定局面測試，尚未逐項驗證 3P／4P／5P 一般模式在毒牌避讓、危險位置逃生、安全位置資源保留及小時卡風險選擇上的決策結果。
  - **修改目標**：新增 Stage 10，以固定玩家位置、候選小時卡、分鐘卡手牌及隨機分支，驗證 3P 毒牌避讓／逃生／安全巡航、4P／5P 逃生與資源保留，以及三種模式的小時卡風險選擇；同步將驗證入口擴充至十關並修正關卡數量提示。
  - **改動檔案**：`scripts/checks/stage10_ai_decision_quality.js`（新增）, `scripts/verify.js`, `docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 本階段只新增固定情境測試，不修改 AI 引擎、異能系統、遊戲規則、角色能力或 MP 消耗設定。
    2. 以固定機率回呼選取可預期的候選順位，並為每個情境建立獨立玩家與候選牌，避免隨機波動及狀態污染。
    3. 測試依現有策略明確定義的危險逃生、毒牌避讓及安全守勢目標判定，不以不同席位勝率或主觀策略偏好判定公平性。
    4. 若測試暴露核心 AI 判斷缺陷，先保留測試證據，再另行提出核心程式修正計劃。
  - **驗證狀態**：GitHub Actions run #137（commit `a0932f9`）完整十關通過；Stage 10 的 10 個固定情境全部通過，涵蓋 3P 毒牌避讓／逃生／安全巡航、4P／5P 逃生與資源保留，以及 3P／4P／5P 小時卡風險選擇。Stage 4 同步完成 52 場壓力測試，0 例外／0 死鎖。首輪測試僅發現固定隨機分支選擇設定與測試順位預期不一致，已修正測試設定；未修改 AI 引擎或遊戲規則。
- **`test(ai)`: 新增第九關特殊能力與 AI 情境決策驗證**
  - **問題原因**：既有 Stage 7 只確認 AI 能從合法手牌出牌及候選小時卡挑牌，Stage 4 壓力測試則主要確認對局可完成；尚未逐項驗證角色能力的 MP 消耗、封印限制、能力次數，以及 AI 在不同模式與危險局勢下是否正確作出能力決策。
  - **修改目標**：新增 Stage 9，覆蓋 5P／4P／3P 的時針、分針、秒針、時之惡與受詛者能力；驗證 3P 與 5P 分針消耗差異、目標格佔位額外 MP、時針兩次移牌遞增消耗、秒針雙牌消耗、時之惡牽引／封鎖、受詛者補盾，以及純競標與能力封印隔離。
  - **改動檔案**：`scripts/checks/stage9_ability_ai.js`（新增）, `scripts/verify.js`, `docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 本階段只新增測試，不修改 `ai_engine.js`、`abilities.js` 或遊戲規則；測試發現實際缺陷時另行提出修正計劃。
    2. 以固定機率回呼控制 AI 隨機分支，避免測試結果受隨機數影響。
    3. 各情境使用獨立玩家及牌庫物件，避免測試互相污染狀態。
    4. 純競標維持無角色能力的既定規則，只測試能力入口不會改動牌庫。
  - **驗證狀態**：GitHub Actions run #133（commit `519361e`）完整九關通過；Stage 9 覆蓋分針 3P／5P MP 消耗與佔位成本、時針兩次移牌、秒針三種模式雙牌能力、3P 分針 AI 逃生、時之惡牽引／封鎖、受詛者補盾、能力封印及純競標隔離。完整驗證包含 52 場對局壓力測試，0 例外／0 死鎖。
- **`fix(gameplay)`: 統一核心勝利判定、提早終局結算、線上結果與平衡報告統計**
  - **問題原因**：核心勝利條件只設定 `gameEnded`，沒有可靠記錄正式勝者及勝利原因；特殊勝利可能未完成當局 GP／任務／分數歷程便直接結束；平衡報告以最高總分回退推算勝者，將陣營勝利誤當個人積分勝利，且把積分平手與陣營多名勝者混為同一種勝率。
  - **修改目標**：在核心狀態保存勝者 ID、勝利類型、原因及陣營；特殊終局先完成當局結算再執行一次終局處理；純競標保留「單局只剩一名存活者」的回合結算語義；線上 `GAME_OVER` 沿用核心結果；平衡報告分列個人積分勝率、陣營勝率、勝利類型與積分平手率。
  - **改動檔案**：`js/core/game_setup.js`, `js/core/penalty.js`, `js/core/game.js`, `server/game_engine.js`, `scripts/balance_report.js`, `scripts/checks/stage8_victory_accounting.js`（新增）, `scripts/verify.js`, `docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 純競標只剩一名存活者仍是「本局提早結束」，不得直接設定整場 `gameEnded` 或正式勝者。
    2. 陣營勝利名單依陣營身份產生，不可用總分最高者覆寫；積分勝利則沿用最終積分及純競標既有平手次序（被吞噬次數、單局最高 GP）。
    3. 特殊勝利發生在回合中途時，先完成當局 GP、任務及 `scoreHistory` 結算，再執行一次 `endGame()`；以 `endGameFinalized` 防止重複發放終局加分。
    4. 平衡報告保留舊資料的積分回退判定，但新對局必須使用核心正式勝者及勝利原因。
    5. 3P 全員被吞噬沒有存活陣營勝者，故記錄為特殊終局原因，再依累積積分決定個人勝者。
  - **驗證狀態**：GitHub Actions 第 131 次執行（`003a00d`）`npm run verify` 全部 8 道關卡通過；52 場完整對局壓力測試 0 例外／0 死鎖，Stage 8 的積分平手、時魔／時之惡陣營勝利、純競標單局提早結算、3P 全員被吞噬、線上 `GAME_OVER` 及舊資料回退判定全部通過。測試過程發現並修正模組相對路徑與跨 VM 陣列比較問題。`npm run balance` 尚未實際執行，因此本次沒有產生新的勝率數據。
- **`test(gameplay)`: 擴充多模式規則不變量測試及平衡報告覆蓋**
  - **問題原因**：無頭壓力測試實際包含 52 場（5P 20、3P 20、4P 6、純競標 6），但測試註解與主驗證標籤仍標示 40 場；平衡報告預設只執行 5P／4P／3P，未涵蓋 PURE_3P／PURE_4P／PURE_5P，且純競標玩家共用「純競標」角色名稱，會被錯誤合併統計。
  - **修改目標**：統一壓力測試場次標示並加入 52 場情境數量斷言；新增第 7 道測試，驗證六種模式的開局玩家數、分鐘卡 1–60 完整性、起始手牌與 GP、MP、護盾、鐘面位置、小時卡數量及 AI 出牌／挑牌操作；將三種純競標模式加入平衡報告預設範圍，並按玩家席位分開統計。
  - **改動檔案**：`scripts/checks/stage4_stress.js`, `scripts/checks/stage7_gameplay_invariants.js`（新增）, `scripts/verify.js`, `scripts/balance_report.js`, `docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 不改動核心遊戲規則與 AI 決策權重；先建立可重現的跨模式基準，再依實際統計結果判斷是否需要調整 AI。
    2. 純競標模式以玩家 ID／名稱作為統計鍵，避免所有「純競標」席位被合併成單一角色數據。
    3. 新測試使用獨立玩家／候選牌副本執行 AI 決策，避免測試本身改動實際遊戲狀態。
  - **驗證狀態**：GitHub Actions `npm run verify` 第 126 次執行全部 7 道關卡通過；其中 52 場完整對局共推進 5,394 步，六種模式的開局、分鐘卡完整性、小時卡配置及 AI 出牌／挑牌不變量測試通過。首輪測試發現 GP 期望值未套用 `Math.floor()`，已修正測試並於第二輪通過。`npm run balance` 尚未實際執行，本機完整測試亦未執行。

### 2026-12-04
- **`feat(multiplayer)`: 新增斷線席位恢復、AI 暫時接管、簡單多數決推進投票及 WebSocket 資源限制**
  - **問題原因**：原多人伺服器在斷線時立即永久移除真人控制器，玩家重連後無法回到原席位；推進下一回合指令沒有投票授權，任何房內連線都可能直接推進；加入房間流程可能先離開舊房間才驗證新房間，造成加入失敗時失去原房間；伺服器亦缺少封包大小、訊息頻率、房間容量及心跳限制。
  - **修改目標**：提供 60 秒斷線恢復期限與 AI 暫時接管；透過雜湊保存及成功後輪替 Resume Token 恢復原席位；房主斷線即時移交；NEXT_ROUND 採在線真人玩家簡單多數決並支援撤回；補上房號／名稱驗證、WebSocket 16 KB 封包限制、每 10 秒 40 訊息、500 連線、100 房間、每房 5 席及 Ping/Pong 心跳。
  - **改動檔案**：`server/index.js`, `server/game_engine.js`, `js/ui/ui_online_lobby.js`, `server/test_client.js`, `docs/MULTIPLAYER_PROTOCOL.md`, `docs/CHANGELOG.md`。
  - **防踩雷決策**：
    1. 恢復席位不回滾 AI 已完成的遊戲動作，只重新綁定原席位控制器，避免重複出牌或重複結算。
    2. 斷線保留席位在 60 秒內暫不列入投票門檻；逾時後由 AI 持續控制，舊 Token 失效。
    3. Token 僅保存 SHA-256 雜湊，恢復成功即輪替，避免舊憑證重播。
    4. 所有投票資格、門檻與推進結果均由伺服器判定；客戶端僅顯示票數及送出投票／撤回意圖。
    5. 房間切換先驗證目標房間及容量，再離開原房間，避免無效加入造成原房間席位流失。
  - **驗證狀態**：GitHub Actions 的 `npm run verify` 已於本次 Commit 通過；另已擴充 `server/test_client.js`，涵蓋單人票不足、撤回投票、雙人通過、斷線 AI 接管、原席位恢復與 Token 輪替，但此 WebSocket 實戰測試尚未連接伺服器執行。
- **`fix(ui)`: 恢復流程欄 1 至 4 號膠囊文字顯示**
  - **問題原因**：`styles/style_extras.css` 精簡 HUD 規則將 `#round-phase-tracker .step-title` 設為 `display: none !important`，導致 1 至 4 號流程膠囊僅顯示編號與圖示，且連帶覆蓋行動端顯示當前步驟名稱之規則。
  - **修改目標**：自隱藏清單移除 `#round-phase-tracker .step-title`，恢復 4 格步驟名稱顯示，並微調桌機流程欄寬度與膠囊內距避免 5 字步驟名被裁切。
  - **改動檔案**：`styles/style_extras.css`, `styles/modern_components.css`, `docs/CHANGELOG.md`。
- **`fix(ui)`: 補齊左右資料欄動態可用高度計算與其餘彈窗（故事／換局結算／速查卡／開場選單／終局排名／能力二選一）自適應排版**
  - **問題原因**：左側資料欄（`#scores-panel-details`、`#players-panel-details`）在 `521px～700px` 高度視窗下未扣除上方流程欄與戰報欄高度，展開時底緣或次一按鈕會被靜默裁切；卡片故事（`#story-overlay`）與換局結算（`#round-ready-overlay`）殘留行內固定尺寸易引發雙重捲軸；規則速查卡未固定標題列；開場選單在矮橫屏展開設定抽屜時篇幅過長；終局排名表欄寬寫死像素且秒針／棄牌彈窗缺少極緊湊縮排。
  - **修改目標**：
    1. 於 `js/modern/modern_board.js` 新增 `syncDesktopDrawerMaxHeights()`，即時扣除同側流程欄、戰報欄與其他收合按鈕高度後寫入 `--drawer-avail-max-h`／`--drawer-body-max-h`，並同步連動拖曳限幅與 `resize`／`toggle`／流程欄摺疊事件。
    2. 移除 `index.html` 與 `classic.html` 中 `#story-overlay` 與 `#round-ready-overlay` 之行內固定樣式，全面改為標題固定、內文／表格單一獨立捲動結構並補齊 `compact`／`ultra` 密度縮放。
    3. 將 `.quick-cheat-modal` 升級為固定標題＋網格獨立捲動；補齊 `.modern-intro-overlay` 矮橫屏（`max-height: 540px`）緊湊規則、`.ranking-header`/`.rank-row` 彈性欄寬與 `#seconds-choice-overlay`/`#sin-discard-overlay` 極緊湊排版。
  - **改動檔案**：`js/modern/modern_board.js`, `index.html`, `classic.html`, `styles/modern.css`, `styles/modern_components.css`, `styles/style_modals_fx.css`, `styles/style_extras.css`, `styles/modern_hand_responsive.css`, `docs/CHANGELOG.md`。
- **`feat(ui)`: 實作全站彈窗自動調整大小、教學視窗響應式縮放與桌機日誌／出牌記錄拖拉改大小**
  - **問題原因**：教學指南（`#tutorial-pointer-tooltip`）、詳細日誌（`.game-log-modal`）、模式／角色選擇選單（`.game-setup-modal`）以及出牌記錄、回合就緒、收藏清單與終局結算等彈窗原先多採固定寬高或舊版 `vh` 單位，在筆電中高度、行動端直橫屏與不同視窗縮放比例下容易出現內容壓迫或頂底溢出；同時桌機玩家無法針對詳細日誌與出牌記錄自由拖拉調整檢視尺寸。
  - **修改目標**：
    1. 於 `js/ui/ui_modals.js` 建立統一視口計算與三段密度分級（`comfortable`／`compact`／`ultra`，寫入 `data-modal-density` 與 `--modal-avail-w`/`--modal-avail-h`），並監聽 `window.resize` 與 `visualViewport.resize` 即時同步；為 `#game-log-modal-overlay` 與 `#discard-pile-overlay` 加上桌機專屬右下角拖拉縮放把手（`.modal-resize-handle`），支援居中 2 倍對稱跟手縮放、`localStorage` 尺寸記憶、雙擊還原與視窗縮小時自動安全限幅。
    2. 於 `js/ui/tutorial_mode.js` 與 `styles/style_extras.css` 實作 `applyResponsiveTooltipSize()`，在維持實色 `#0e1426`、無 `backdrop-filter`／`transform` 動畫的前提下，於開窗與視窗變動時動態計算寬度與 `maxHeight`，並讓 `.tutorial-tooltip-body` 獨立捲動。
    3. 全面將 `.game-log-modal`、`.game-setup-modal`（含連線大廳展開加寬）、`.discard-pile-modal`、`.round-ready-modal`、`.collection-list-scroll` 與 `.game-over-modal` 升級為 `clamp()`／`dvh` 流體安全尺寸與 `compact`／`ultra` 密度排版。
  - **改動檔案**：`js/ui/ui_modals.js`, `js/ui/tutorial_mode.js`, `styles/style_modals_fx.css`, `styles/style_extras.css`, `styles/modern_components.css`, `styles/modern_hand_responsive.css`, `docs/CHANGELOG.md`。
- **`fix(ui)`: 修復極矮視窗／手機橫屏模式抽屜（含能力視窗）遮擋畫面與按鈕且無法摺疊問題**
  - **問題原因**：在極矮／寬橫屏模式（`max-height: 520px` 且 `width > 768px`）下，桌機 `<summary>` 被隱藏，卻遺漏啟用 `.drawer-mobile-header`（含 `✕` 關閉鈕）與 `.hud-drawer-backdrop`（點擊空白處關閉遮罩）；側邊面板又以 `100dvh` 壓蓋底部捷徑列，且視窗由桌機縮矮或旋轉進入橫屏時未自動收合預設展開的 `#evo-panel-details`。
  - **修改目標**：補齊橫屏 `.hud-drawer-backdrop` 與常駐 `sticky` `.drawer-mobile-header`（含高對比 `✕` 鈕），將側邊面板安全頂緣設為 `top: 36px` 不遮擋頂欄；於 `modern_board.js` 綁定 `resize` 裝置模式切換自動收合全部抽屜，並支援 `Esc` 鍵與向右滑動手勢關閉。
  - **改動檔案**：`styles/modern_hand_responsive.css`, `js/modern/modern_board.js`, `docs/CHANGELOG.md`。
- **`2c8b469` `fix(ui)`: 修正小視窗分鐘卡比較視窗被手牌區遮擋並新增手機／極矮視窗響應式簡約模式**
  - **問題原因**：`#minute-clash-overlay` 原嵌於 `z-index: 10` 且 `overflow: hidden` 的 `.clock-panel` 內，導致 `z-index: 60` 的手牌區（`#human-player-area`）必然壓在其上方並截斷卡片；加上硬編碼固定下移 `140px` 且缺乏小螢幕響應式樣式，手機直屏 5 張卡總