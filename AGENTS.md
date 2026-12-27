# 《蝕入記憶》(Eaten into Memory) — 代理作業守則 (AGENTS.md)

本文件為專案層級的代理（Agent）執行規範。所有參與本專案開發、除錯、重構或維護的代理必須嚴格遵守以下準則。

---

## 一、目錄存取與檔案掃描規範（強制遵守）

> [!IMPORTANT]
> ### 除錯調查範圍與逐步擴展原則
>1. **禁止無差別深度掃描：** 不得在任務啟動或執行過程中，未經分析便對全專案執行無差別遞迴搜尋、讀取大量無關檔案或掃描素材資料夾。
>2. **允許必要的定向調查：** AI 可根據錯誤訊息、呼叫鏈、資料流、模組依賴及測試結果，逐步擴大檔案搜尋範圍。搜尋範圍應與正在調查的問題具有明確關聯。
>3. **採用分階段除錯：**
>   - 第一階段：檢查直接涉及問題的檔案及函式。
>   - 第二階段：追蹤相關呼叫者、被呼叫者、狀態管理及資料依賴。
>   - 第三階段：如仍無法確定根因，擴大至相關模組及測試，並說明擴大調查的理由。
>4. **允許跨模組追蹤：** 不得因檔案未列入原始任務清單，便拒絕讀取與根因有直接關係的其他模組。
>5. **擴大範圍的界線：** 如需要掃描大量檔案、素材資料夾或執行全專案深度分析，AI 必須先說明必要性、預計範圍及預期目的，取得使用者確認後才執行。
>6. **「大量檔案／大規模掃描」的判定原則：**
>   - **不以檔案數量單獨判定：** 因錯誤訊息、呼叫鏈、資料流、模組依賴或測試結果而逐步追查多個相關檔案，即使超過 20 個檔案或跨越 3 個以上頂層目錄，只要每個檔案均有明確調查關聯，仍屬必要的定向調查，不視為無差別深度掃描。
>   - **需要事先確認的情況：** 未經根因分析便一次性列舉或讀取大量候選檔案、對多個無關模組進行廣泛全文搜尋、全專案遞迴掃描，以及為探索未知內容而掃描受保護目錄，均屬大規模調查；執行前須說明必要性、預計範圍及目的並取得使用者確認。
>   - **數量參考門檻：** 單次調查若預計無差別列舉或讀取超過 20 個檔案，或橫跨 3 個以上頂層目錄且無法逐一說明關聯，應視為大規模調查並先取得確認。此門檻是風險提示，不限制有證據支持的定向追蹤。
>   - **逐步擴展優先：** 先檢查直接相關檔案，再依證據擴展至呼叫者、被呼叫者、狀態依賴及相關測試；不得為了符合數量門檻而中斷必要的根因追查。
>7. **調查不等於修改授權：** 即使獲准擴大除錯調查範圍，也不代表獲准修改額外檔案。所有程式修改仍須遵守修改前計劃確認規則。

### 1. 代理檢索隔離目錄（非必要切勿讀取）
以下目錄包含大量二進位素材、音訊、圖片、編譯快取或已打包大檔，代理**不得**主動進行全文檢索或列舉：
- `SFX/`（所有 `.mp3`, `.wav` 等音訊檔）
- `assets/`（角色 Token、立繪貼圖與圖資）
- `node_modules/`, `dist/`, `build/`, `Temp/`, `Library/`
- 大型第三方庫與 Base64 檔案目錄：`vendor/`（包含 `pixi.min.js`, `gsap.min.js`, `role_assets_data.js`）
- 大型整合文件：`ai_studio/AI_STUDIO_CONTEXT_BUNDLE.md`（高達 1MB，僅供外部 AI Studio 匯入使用）

### 2. 精準讀取原則（Targeted Inspection Only）
代理僅在使用者明確指名特定路徑時，才可讀取上述目錄中的單一檔案：
- **涉及音訊調整**：只讀取 [`js/core/audio.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/audio.js) 中的路徑對照常數，不讀取 `SFX/` 目錄二進位檔案。
- **涉及視覺渲染**：只讀取 [`js/modern/modern_board.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/modern/modern_board.js) 或 [`styles/modern.css`](file:///home/antigravity/boychan1231/Eaten-into-Memory/styles/modern.css)，不讀取 `assets/` 底下圖資。
- **涉及核心遊戲邏輯**：直接定位核心代碼檔案（見下方對照表），禁止盲目搜尋全專案。

---

## 二、專案核心原始碼目錄與職責對照

| 模組類別 | 核心檔案路徑 | 代理檢索職責範圍 |
| :--- | :--- | :--- |
| **狀態機與規則** | [`js/core/game.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game.js), [`js/core/penalty.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/penalty.js), [`js/core/game_setup.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game_setup.js), [`js/core/config.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/config.js), [`js/core/logger.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/logger.js) | 局次回合推進、比牌暗拍、處決與護盾／GP 扣除、吞噬判定、飢餓機制、局末結算快照與全域常數。 |
| **AI 決策引擎** | [`js/core/ai_engine.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/ai_engine.js) | 3P/5P AI 出牌前異能、分鐘卡出牌、小時卡挑選與放牌後異能決策。 |
| **異能與進化** | [`js/core/abilities.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/abilities.js) | 角色專屬主動/被動異能、幼體時魔 4 大進化配方、指針身份唯一性維護。 |
| **UI 與互動** | [`js/ui/ui.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui.js), [`js/ui/ui_settings.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_settings.js), [`js/ui/ui_components.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_components.js), [`js/ui/ui_animations.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_animations.js), [`js/ui/ui_panels.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_panels.js), [`js/ui/ui_panel_score.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_panel_score.js), [`js/ui/ui_panel_discard.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_panel_discard.js), [`js/ui/ui_panel_abilities.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_panel_abilities.js), [`js/ui/ui_hand_drag.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_hand_drag.js), [`js/ui/ui_settlement.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_settlement.js), [`js/ui/ui_hud_fx.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_hud_fx.js), [`js/ui/ui_modals.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_modals.js) | HUD 排程與浮動受擊特效、鐘面繪製、比牌排程、歷史／積分／棄牌與異能面板、設定面板與自訂字型、手牌拖放、局末／終局結算與自動倒數、彈窗焦點管理。 |
| **鐘面與開場** | [`js/modern/modern_board.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/modern/modern_board.js), [`js/modern/modern_intro.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/modern/modern_intro.js) | PixiJS 鐘面刻度、角色棋子 Token、高危光圈、視窗縮放適配與動態開場。 |
| **教學系統** | [`js/ui/tutorial_mode.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/tutorial_mode.js) | 新手教學聚光燈高亮、引導泡泡與步驟推進。 |
| **雙語多國語系** | [`js/core/i18n.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/i18n.js), [`locales/zh-TW.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/locales/zh-TW.js), [`locales/en-US.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/locales/en-US.js) | 中英文 UI 文案、故事回憶、規則手冊文字字典。 |
| **樣式與入口** | [`index.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/index.html), [`styles/style.css`](file:///home/antigravity/boychan1231/Eaten-into-Memory/styles/style.css), [`styles/modern.css`](file:///home/antigravity/boychan1231/Eaten-into-Memory/styles/modern.css) | 唯一正式入口（現代 PixiJS 版）DOM 結構、內嵌規則說明、共用基礎樣式與星芒視覺樣式表；[`modern.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/modern.html) 僅作舊連結相容跳轉。 |
| **文件與驗證** | [`docs/ARCHITECTURE.md`](file:///home/antigravity/boychan1231/Eaten-into-Memory/docs/ARCHITECTURE.md), [`docs/GAMEPLAY.md`](file:///home/antigravity/boychan1231/Eaten-into-Memory/docs/GAMEPLAY.md), [`docs/CHANGELOG.md`](file:///home/antigravity/boychan1231/Eaten-into-Memory/docs/CHANGELOG.md), [`scripts/verify.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/verify.js), [`scripts/balance_report.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/balance_report.js) | 架構技術規格、玩法手冊、變更日誌與防踩雷決策清單、`npm run verify` 自動化驗證與 `npm run balance` 勝率模擬腳本。 |

---

## 三、術語與行為鐵則 (Critical Constraints)

1. **嚴格禁用詞彙**：
   - 在所有回覆、程式碼註解、說明文件中，**嚴禁出現「優」+「化」**！
   - 一律使用**「強化」**、**「改良」**、**「精進」**或**「提昇」**替代。
   - **增量位置檢查守則**：禁用詞檢查**只在有新增或修改文字時，才針對該新增／修改的位置執行檢查**（含 `git diff` 新增／變更行、新建立文字檔、本次回覆與提交訊息）；未異動的既有檔案與未修改行段不進行全域掃描或連帶改寫，若本次無任何新增或修改文字則略過檢查。
2. **術語定義**：
   - 淘汰/出場統一稱為**「吞噬」**（主動）與**「被吞噬」**（被動狀態，`isEjected: true`）。
   - 法力/瑪那/乙太統一稱為**「MP」**。
   - 生命齒輪統一稱為**「GP」**。
3. **鏈接格式**：
   - 引用檔案與程式符號時，務必提供可點擊的 markdown 連結（`[檔名](file:///路徑)`）。
4. **修改前計劃確認鐵則 (Plan Before Edit)**：
   - 凡涉及任何程式碼、樣式、語系或文檔修改，代理**必須先向使用者說明問題原因並完整列出修改計劃**，待使用者明確確認後才可開始執行修改。
   - **附條件同意必先補齊規格再二次確認**：若使用者回覆為「原則同意」但附帶補充條件、修正意見或待釐清規格，**一律視為尚未放行修改**（即使文末提及可先推進某階段亦同）；代理必須先輸出逐條納入全部條件的修訂版實施規格（含改動檔案、函式與驗收標準），待使用者再次明確確認後方可開始修改任何檔案。
   - **分階段任務逐段確認**：分階段任務進入下一階段前，同樣須先提出該階段補齊條件後的完整細部規格並取得明確確認，不得直接沿用初版大綱動工。
5. **雙軌變更紀錄鐵則（利於 Antigravity 與外部 AI 讀取）**：
   - 每次修改提交前，代理必須同步於 [`docs/CHANGELOG.md`](file:///home/antigravity/boychan1231/Eaten-into-Memory/docs/CHANGELOG.md) 追加本次更新的**問題原因、修改目標、改動檔案與防踩雷決策**（若涉及設計規範變動）。
   - 執行 `git commit` 時必須附上**多行結構化 Commit 內文**（含「問題原因」、「修改目標」、「改動摘要」與「驗證結果」），確保在 GitHub 與 GitHub Desktop 皆能完整查閱前因後果。
6. **自動提交與推送鐵則 (Auto Commit & Push)**：
   - 經使用者確認並完成修改、驗證無誤後，代理**必須主動執行 `git commit` 與 `git push origin main`**，並在回覆中附上最新 Commit 雜湊值，確保工作進度與 GitHub 遠端儲存庫保持即時同步。
7. **設計理據優先（不以勝率綁架設計）**：
   - 勝率與模擬報表僅作為**診斷與問題觀察工具**，絕非數值強行拉齊的目標。
   - 任何規則、異能或角色調整都必須提出明確的**設計理據**（玩法體驗、互動博弈、機制定位與決策深度），不得為了讓各角色勝率數字趨同而硬改規則。
8. **零建置、雙擊即玩底線（三項必檢）**：
   - 嚴禁引入破壞「免建置、直接雙擊開啟即可遊玩」架構的硬依賴；任何新功能與改動在規劃與驗收前都必須確認三件事：
     1. 以 `file://` 直接雙擊開啟 [`index.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/index.html) 是否仍能完整遊玩？
     2. 舊連結相容跳轉頁（[`modern.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/modern.html)）是否仍能正確轉向 [`index.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/index.html)？
     3. 中英文語系字典（[`locales/zh-TW.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/locales/zh-TW.js)／[`locales/en-US.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/locales/en-US.js)）鍵值是否 100% 對齊？

---

## 四、UI 與響應式開發防錯守則 (UI Regression Guardrails)

為避免因局部精簡、斷點調整或新增元件而引發回歸問題，凡涉及 HTML／CSS／UI 互動修改皆必須遵守以下 7 條守則：

1. **禁止使用「高權重 ID ＋ `!important`」全域隱藏元件**：
   - 任何精簡或隱藏規則必須限定於明確狀態 class 或特定斷點，**嚴禁以 `#id .child { display: none !important; }` 粗暴覆蓋**，避免誤殺剛強化的文案或壓死行動端響應式顯示規則。
   - 修改前須先搜尋該選擇器在全部樣式表（`styles/*.css`）中的既有互動與斷點行為。
2. **隱藏操作入口時，必須「成對補齊」替代關閉路徑與斷點重置**：
   - 凡於任一斷點隱藏既有開關／`<summary>`，必須在同一斷點與 `resize` 邏輯中同時確認 4 項閉環：(1) 替代關閉鈕常駐可見（`position: sticky`）、(2) 點擊空白遮罩關閉、(3) `Esc`／手勢關閉、(4) 跨斷點縮放時自動重置展開狀態。
3. **全畫面覆蓋層必須置於頂層容器，不得嵌於局部堆疊上下文**：
   - 彈窗、比牌舞台、教學引導與遮罩一律掛載於頂層節點（`#game-content` 或 `<body>` 直接子層）並採 `position: fixed`；定位須動態量測頂欄與底部手牌區實測邊界，**嚴禁硬編碼單一固定偏移量**。
4. **禁止在 HTML 寫死尺寸／字級行內樣式，彈窗統一採「頭尾固定、中段單一捲動」**：
   - 嚴禁於 HTML 標籤寫死 `max-height`、`width`、`font-size`、`min-width` 等行內 `style="..."`，一律收歸 CSS class 並使用 `dvh`、`clamp()` 與 `--modal-avail-w`／`--modal-avail-h`。
   - 內容可能超出視口的彈窗統一採 `display: flex; flex-direction: column; overflow: hidden`（頭尾 `flex: 0 0 auto`、僅中段主體 `flex: 1 1 auto; min-height: 0; overflow-y: auto`），杜絕雙重捲軸與標題／按鈕滾出畫面。
5. **同側堆疊資料欄高度上限必須動態扣減同側元件，拖曳記憶須隨視口自限**：
   - 凡於 `.hud-drawer-left`／`.hud-drawer-right` 新增、搬移或調整常駐元件，必須由實測扣減計算可用最大高度（[`syncDesktopDrawerMaxHeights`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/modern/modern_board.js)），不可寫死 `calc(100vh - 固定值)`。
   - 凡寫入 `localStorage` 的手動拖曳尺寸，於 `resize` 必須即時重夾限，縮入行動端／極矮模式必須自動清除自訂尺寸。
6. **修改任何 UI 前，必須先核對近期變更紀錄與 `index.html` 單一正式入口一致性**：
   - 動工前必讀 [`docs/CHANGELOG.md`](file:///home/antigravity/boychan1231/Eaten-into-Memory/docs/CHANGELOG.md) 防踩雷清單與近期紀錄，確認新改動不與先前需求互相抵銷。
   - [`index.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/index.html) 為唯一正式遊戲入口（`classic.html` 已退役）；不得誤刪仍被 `index.html` 引用的共用樣式（`styles/style*.css`）或共用 UI 模組，亦須保留 [`modern.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/modern.html) 舊連結轉向。
7. **每次 UI 改動必須通過「5 組視口矩陣」與「3 類邊界」檢核**：
   - **5 組必檢視口**：寬桌機（`1920×1080`）、矮筆電（`1280×600`）、中寬視窗（`1024×680`）、手機直屏（`375×667`）、手機／極矮橫屏（`844×390`、`900×480`）。
   - **3 類必檢邊界**：(1) 標題、關閉鈕與主操作鈕全程可見可點不被遮擋；(2) `resize`／旋轉螢幕後展開中的抽屜、彈窗與拖曳尺寸皆自動收斂不卡死；(3) WebGL 畫布上方元素嚴守合成規範（如 `#tutorial-pointer-tooltip` 絕不加半透明、`backdrop-filter` 或 `transform` 動畫）。

