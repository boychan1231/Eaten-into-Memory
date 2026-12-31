# 《蝕入記憶》(Eaten into Memory) — 後續改良未完成項目與分階段執行計劃

> 建立日期：2026-11-21
> 最近盤點：2026-12-31
> 最新進度：**已完成天使完整規則實作（`5f71d51`）、受詛者珍貴格遠距守護改版、時針 3 MP「頂牌置換」、天使專用 AI 與明牌互動及 Stage 9–11 驗證（`0b6dd4f`）、終局整場回顧（PR #50，`52972c1`）、素材名單與授權頁 `credits.html`（`ee8ba7a`）、全庫審查修補（`666743f`）、UI 注意力 Phase 0–3、PixiJS 節點銷毀安全（`4cfb33b`/`bbf1aef`）、單機流程第一階段（`8e49123`/`1c9f232`）、子階段 0 退役經典 DOM 版（`724a538`）、第二階段觀戰四態／快進狀態機／設定三模式（`085b570`）、退役後清理（`2a16ad7`）、Phase 2.5 第二階段收尾清理（`75e3878`）、Phase 3A 多人狀態同步序號／比牌前後分離／事件有序分級補救與局末 `lastRoundSummary` 同步（`8b3c550`）、鐘面改回 1.0× 正常顯示與 UI/UX 互動引導精進（`ae704e4`）、完整移除單機 45 秒逾時自動代打 `HumanTurnTimeoutGuard`（`81f0265`）、統一待決與觀戰狀態判定 `evaluateTurnControlState` 與被吞噬專屬清理（`d0e5920`），以及 `spawnFloatingText()` DOM 掛載與節點移除防呆（`fe0492b`）。** Phase 7 的 Cloud Run 新 Revision 部署健康檢查及正式服務多人冒煙測試仍須以最新部署紀錄與實測結果驗收，不可將 CI 通過等同部署或連線測試完成。

### 階段編號對照表（避免多套計劃編號混線）

| 計劃體系 | 編號範圍 | 涵蓋主題與現況 |
| :--- | :--- | :--- |
| **本文件（總改良計劃）** | `Phase 1–7` | 安全無障礙、驗證平衡、模組拆分、防卡關首屏、ESM 方案 A 定案、AI 研究、多人部署。 |
| **UI 注意力計劃** | `UI Phase 0–3` | 階段推導層、視覺降噪與戰報欄、單側情報中樞與出牌前異能條、局末三焦點與大廳三區（均已完成）。 |
| **流程與多人同步計劃** | `子階段 0` / `Phase 1` / `Phase 2` / `Phase 2.5` / `Phase 3A` / `Phase 3B–C` | 子階段 0 退役經典版（`724a538`）→ Phase 1 單機流程（`8e49123`/`1c9f232`）→ Phase 2 觀戰與快進（`085b570`）→ Phase 2.5 收尾與邊界對齊（`75e3878`）→ Phase 3A 版本序號、比牌分離、缺口補救與局末結算同步（已完成，`8b3c550`；後續已完成 `evaluateTurnControlState` 單一真相收斂，`d0e5920`）→ Phase 3B–C 權威逾時、觀戰投票與自動重連（待啟動）。 |

---

## 一、原始 6 大類項目狀態盤點

| 類別 | 項目 | 狀態 | 備註 |
| :--- | :--- | :---: | :--- |
| **1. 程式碼結構** | `ui.js` 拆出局結算與排行榜／自動倒數 | 已完成 | 已抽離至 `js/ui/ui_settlement.js`。 |
| | `ui.js` 再拆出 HUD 更新與設定面板 | **已完成** | HUD 浮動效果與 `MajorEventBanner` 位於 `js/ui/ui_hud_fx.js`；設定面板、左欄開關、存檔碼與自訂字型上傳位於 `js/ui/ui_settings.js`。 |
| | `ui_panels.js` 拆出歷史、積分、異能、角色選擇說明 | **已完成** | 已拆分為 `ui_panels.js`（共用出牌歷史資料緩衝與本回合出牌摘要）、`ui_panel_score.js`（積分與特殊勝利）、`ui_panel_discard.js`（棄牌與 60 格矩陣）與 `ui_panel_abilities.js`（異能）。 |
| | `game.js` 抽離處決與吞噬結算為 `penalty.js` | 已完成 | 已有 `js/core/penalty.js`，後續只需按實際新增職責維護。 |
| | `style.css`／`modern.css` 本體拆分與 CSS 變數整理 | 已完成 | 已完成 CSS 本體拆分，並於 `2a16ad7` 及 Phase 2.5 清理已退役與零引用殘留規則。 |
| | 逐步改為 ES Module | **已定案採方案 A** | 依 `AGENTS.md` 第 8 條（`e5f0e6f`）確立「零建置、雙擊即玩（`file://`）」底線，維持傳統 `<script>` 載入並由 Stage 5／6 自動化把關，凍結 ESM 轉換。 |
| **2. 穩定性** | 集中管理 `setTimeout` 排程器 | 已完成 | 已實作 `GameScheduler`。 |
| | 全專案 `innerHTML` 轉義審查 | **已完成** | `5ac15b4` 已完成 8 支 UI／鐘面檔案動態 HTML 插入點審查、補齊 `textContent`／`window.escapeHtml()`，並於 Stage 6 情境 12 新增 6 個渲染函式 XSS 回歸測試通過。 |
| | 人類玩家逾時自動出牌防卡關保險 | **部分完成（單機已移除）** | 單機版 45 秒客戶端逾時代打（`HumanTurnTimeoutGuard`）已依設計決策完整移除（單機對陣 AI 無須限時且無可見倒數反易干擾長考）；多人連線伺服器權威逾時裁決留待 Phase 3B 專責處理。 |
| **3. 規則與平衡** | 壓測角色勝率與平均被吞噬次數統計 | 已完成 | 已有 `scripts/balance_report.js` 及 `npm run balance`。 |
| | 依勝率數據檢視 3P 模式平衡 | **待分析** | 舊文件中的分針 60%／時針 34%／秒針 22% 僅作歷史數據；依 `AGENTS.md` 第 7 條，勝率僅作診斷工具，不以勝率綁架設計。 |
| | 整理規則變更紀錄並同步 `docs/GAMEPLAY.md` | 已完成 | 近期已同步角色說明、5P 天使陣容及多項能力規則；後續規則變更仍須同步文件。 |
| **4. 測試與驗證** | GitHub Actions CI（`npm run verify`） | 已完成 | 已建立 `.github/workflows/verify.yml`（含 `verify` 12 關與臨時 WS 伺服器 `test:ws`）。 |
| | 固定隨機種子（`VERIFY_SEED`） | 已完成 | 已整合至遊戲初始化及驗證流程。 |
| | `scripts/verify.js` 拆分為 `scripts/checks/*.js` | 已完成 | 現有 12 道關卡，並支援 `--stage=N` 單獨執行。 |
| **5. 使用體驗** | 行動裝置版面實測 | 已完成 | 已完成無頭 Chromium 多視口檢查；未來 UI 修改仍須重跑視口矩陣。 |
| | 無障礙：彈窗語意、焦點管理、Esc 及減少動態 | **已完成** | 單一正式入口 `index.html`（`classic.html` 已於 `724a538` 退役）所有彈窗具備 `role="dialog"`、`aria-modal="true"` 及 `aria-labelledby`/`aria-label`，強化焦點還原與 `prefers-reduced-motion` 即時同步，由 Stage 6 情境 13 把關。 |
| | 延遲載入開場動畫以縮短首屏時間 | **未完成** | `modern_intro.js` 已掛載 `defer`，但 PixiJS／GSAP 仍同步載入且尚未量化首屏可互動時間，留待後續評估。 |
| **6. 文件與開發工具** | 更新 `docs/ARCHITECTURE.md` 載入順序與模組職責 | **已完成** | Phase 2.5 已同步校對 `index.html` 單一正式入口（含 `styles/tokens.css`、32 支 `<script>`）、最新模組職責、時針頂牌置換、單側情報中樞、`localStorage` 鍵與 12 關驗證腳本索引（含 Stage 12）。 |
| | 將 AI Studio Context Bundle 產出納入 npm 指令 | 已完成 | `package.json` 已有 `npm run bundle:context`。 |
| | 暫時開發啟動選單（`js/ui/dev_mode_picker.js`）發佈前清理 | **待清理（開發期暫留）** | `16fe288` 新增供快速測試跳過開場直入 5P；正式對外發佈前須移除或改為預設關閉。 |

---

## 二、未完成項目分階段執行計劃

### Phase 1｜安全檢查、無障礙與文件同步（已完成）

> **目標**：補齊動態內容安全檢查、鍵盤操作及文件一致性。

1. **補齊動態 HTML 插入點轉義審查（已完成，`5ac15b4`）**
   - 已逐檔完成 8 支目標檔案審查：`js/ui/ui.js`、`ui_components.js`、`ui_animations.js`、`ui_hand_drag.js`、`ui_settlement.js`、`ui_panels.js`、`ui_panel_abilities.js`、`js/modern/modern_board.js`。
   - 6 支檔案之玩家名稱、角色名稱、追趕橫幅、受詛者監控列表、棄牌頂牌 `title` 屬性與預覽氣泡已改用 `textContent` 或 `window.escapeHtml()`；`ui.js` 與 `modern_board.js` 確認無動態使用者文字插入點。
   - 驗收通過：於 `scripts/checks/stage6_ui.js` 新增情境 12 XSS 轉義回歸測試（涵蓋 6 個渲染函式），`npm run verify` 全 12 道關卡通過。（同日亦完成 PR #30 補修並關閉，`4cb7dec`）

2. **完成無障礙基礎檢查（已完成）**
   - （歷史紀錄）當時雙入口 `index.html`（11 彈窗）與 `classic.html`（10 彈窗）全數具備 `role="dialog"`、`aria-modal="true"` 及 `aria-labelledby`/`aria-label`；經典版已於後續單一 PixiJS 入口決策退役。
   - `js/ui/ui_modals.js` 已補齊無可聚焦子元素之 `tabindex="-1"` 備援聚焦與巢狀彈窗關閉焦點還原；`js/ui/ui.js` 與 `styles/style_extras.css` 支援 `prefers-reduced-motion` 即時變更追蹤及手動覆寫。
   - 驗收通過：Stage 6 情境 13 涵蓋彈窗 ARIA、Focus Trap、`Esc`／`data-no-esc`、焦點還原及 Reduced Motion 測試，中英文鍵值 100% 對齊。

3. **架構與規則文件核對（已完成）**
   - Phase 2.5 已更新 `docs/ARCHITECTURE.md` 全文（`index.html` 單一正式入口、`styles/tokens.css`、32 支 `<script>` 載入順序與最新模組職責、`GameScheduler`、AI 策略分層、`server/` 多人伺服器、時針頂牌置換、單側情報中樞、`localStorage` 鍵與 12 關驗證索引）。
   - 後續規則變更繼續採程式與文件同步方式維護。

### Phase 2｜驗證工具與遊戲平衡研究

> **目標**：維持測試工具可維護，先釐清統計定義，再決定是否需要規則調整。

4. **維護及擴充分階段驗證**
   - 現有 `scripts/verify.js` 已拆分為 12 個檢查階段，後續按新增功能將測試放入相應的 `scripts/checks/` 模組。
   - 新增測試須支援獨立執行，並避免讓單一關卡承擔不相關的測試責任。
   - 驗收：完整 `npm run verify` 及受影響的指定關卡均通過。

5. **3P 模式統計定義與平衡檢視**
   - 先確認勝率報告的樣本數、勝利者定義、平手／特殊勝利處理、被吞噬統計及不同角色出場次數。
   - 重新產生可重現的 3P 基準資料，並與 4P／5P 結果分開分析。
   - 只有在發現統計定義錯誤或有明確規則設計問題時，才提出修正方案；不可只為追求三角色勝率相同而改動能力。
   - 任何規則調整須先提出設計理據及影響範圍，經確認後才實作。

### Phase 3｜核心與 UI 模組職責整理（已完成）

> **目標**：降低大型檔案的多重職責，避免為拆分而拆分。

6. **整理 `js/ui/ui_panels.js`（已完成）**
   - 保留 `ui_panel_abilities.js` 既有邊界，並抽離 `js/ui/ui_panel_score.js`（即時總分／得分歷程／特殊勝利 mini bar）與 `js/ui/ui_panel_discard.js`（棄牌堆／時間線／60 格矩陣）；`ui_panels.js` 精簡為專責共用 `uiMinuteHistory` 出牌歷史資料緩衝與本回合出牌摘要（`2a16ad7` 已移除廢棄的 `#player-history-list` 繪製）。

7. **整理 `js/ui/ui.js`（已完成）**
   - 確認 HUD 浮動效果已由 `js/ui/ui_hud_fx.js` 承載並將 `lastSpawnOffsets` 歸位；將設定面板全套開關與 `initCustomFontUploader()` 抽離至 `js/ui/ui_settings.js`，保留 `ui.js` 作為事件綁定、日誌佇列與生命週期入口。

8. **每次模組拆分的同步驗收（已完成）**
   - （歷史紀錄）已同步更新 `index.html`、`classic.html`（已退役）、`scripts/checks/stage5_html.js`、`scripts/checks/stage6_ui.js`、`AGENTS.md`、`docs/ARCHITECTURE.md` 與 `docs/CHANGELOG.md`。
   - 全部既有全域 API、事件委派與初始化順序原封保留，未混入無關 UI 改版，`npm run verify` 全 12 關通過。

### Phase 4｜防卡關、首屏效能及使用體驗

> **目標**：處理仍未完成的玩家逾時流程及開場載入工作。

9. **人類玩家逾時自動出牌保險（單機已移除，多人留待 Phase 3B）**
   - 單機決策：原單機版 `HumanTurnTimeoutGuard`（固定 45 秒、設定頁開關預設關閉）因對陣 AI 無須限時且無可見倒數反易干擾長考，已依設計決策完整移除（含所有掛鉤、開關、語系鍵與舊鍵安全清理）。
   - 多人待辦：多人連線模式的逾時裁決須由伺服器權威處理（Phase 3B，含 `turnDeadlineAt` 下行與 AI 代決），不可依賴客戶端計時器。
   - 驗收：單機移除防回歸斷言已納入 Stage 6 情境 26（確認無 `HumanTurnTimeoutGuard`／`#auto-play-timeout-toggle` 且 `localStorage.removeItem` 例外不影響初始化）；後續於 Phase 3B 補齊多人權威逾時專項回歸測試。

10. **開場動畫與非首屏資源延遲初始化**
    - 現況：`modern_intro.js` 已掛載 `defer`，但 PixiJS／GSAP 仍同步載入且尚未量化首屏可互動時間。
    - 先量測首屏可互動時間及初始化依賴，再評估 PixiJS／GSAP 的延後載入或按需啟動。
    - 不可在遊戲主畫面尚未完成必要初始化時移除其依賴；`index.html` 的 `file://` 開啟行為與 `modern.html` 舊連結轉向須納入相容性檢查。
    - 驗收：開場動畫正常、主畫面可操作時間有可量測改善，且無載入順序錯誤。

11. **行動裝置回歸檢查**
    - 行動裝置多視口實測已完成，未來每次 UI 修改仍須檢查 1920×1080、1280×600、1024×680、375×667、844×390 及 900×480。
    - 核對標題、關閉鈕、主操作鈕、抽屜、手牌、捲動及旋轉／resize 行為。
    - 遵守 CHANGELOG 的 WebGL 合成層、覆蓋層及抽屜高度等防踩雷規範。

### Phase 5｜已定案：維持傳統 `<script>` 架構（方案 A，長期凍結 ESM 轉換）

> **狀態：已定案維持方案 A（`e5f0e6f`）。** 依 [`AGENTS.md`](file:///home/antigravity/boychan1231/Eaten-into-Memory/AGENTS.md) 第 3 節第 8 條「零建置、雙擊即玩底線」，專案確認長期保留 `file://` 直接雙擊開啟能力（`index.html` 為唯一正式入口，原 `classic.html` 經典版已由單一 PixiJS 入口決策退役），因此採方案 A 並凍結 ESM 大規模遷移。

- **方案 A（維持現狀，已採用）**：保留傳統 `<script>` 載入，由 Stage 5／Stage 6 自動化驗證檢查 `index.html` 載入順序與全域符號（含 `modern.html` 相容跳轉），持續支援 `file://` 離線直開與免建置體驗。
- **方案 B（漸進式 ESM，備查不執行）**：若未來政策改為放棄 `file://` 直開才需評估；現階段不執行。
- **方案 C（全面 ESM＋Vite，備查不執行）**：會破壞免建置雙擊即玩底線；現階段不執行。

### Phase 6｜AI 策略與角色行為研究

> **目標**：依照已定案的角色能力與 AI 設計原則，核對決策邏輯；不以模擬勝率作為單獨修改理據。

12. **六種遊戲模式的勝利統計核查（已完成）**
    - 已核對 3P、4P、5P 標準陣容、5P 天使陣容及純競標（PURE_3P／4P／5P）全 7 模式口徑，統一 `scripts/balance_report.js` 的 `5P_ANGEL` 席位輪替與 `${p.id} (${p.type})` 分組，報表新增「出場數」欄位與多人／陣營勝利勝率總和超過 100% 之口徑備註。
    - 已於 `scripts/checks/stage8_victory_accounting.js` 補齊 `5P_ANGEL`（時魔全滅、天使被扣 GP 1:1 終局積分）與 `4P` 陣營勝者驗收。

13. **秒針 AI 策略研究（已完成）**
    - 已核對雙牌消耗（3P 2 MP／4P・5P 3 MP）、1／60 互換（1 MP、以本局 `originalValue` 判定）及同回合互斥邏輯。
    - 修正 `js/core/game.js` 翻牌二選一在「場上僅 1 張安全小時卡」時改以第 1 名門檻（`highestOther`）判定，避免為省大牌而被第 1 名挑走唯一安全卡；並於 Stage 9／10 補齊封鎖、MP 不足、僅 1 張手牌與翻牌二選一三種情境測試。

14. **分針 AI 策略研究（已完成）**
    - 已核對全模式固定 2 MP、嚴格相鄰不跨空格、危急 2 MP 逃生與安全位置 `>= 4 MP` 五級強度調節，確認未重新引入已移除規則。
    - 已於 Stage 9 補齊惡之牽引模式往遠離時之惡方向逃生、`pickedHourThisTurn === false` 禁用與左右皆空不浪費 MP 之固定情境。

15. **時針 AI 策略持續驗收（已完成）**
    - 已核對 10–12 搶奪／1–6 置身事外／7–9 比較手牌數分級、與通用 `getMinuteHandStrengthScore` 分離，以及 3 MP 頂牌置換與頂牌移底同回合互斥早退。
    - 已於 Stage 9 補齊 3 MP 頂牌置換正向＋互斥不移底、腳下已鎖定珍貴卡反向、封鎖與空手牌邊界情境。

16. **小時卡收集取捨研究（原誤稱「Collector AI」— 已歸檔更正）**
    - 經全庫核實，`js/` 與 `scripts/` 並無獨立的 `Collector` 角色或專屬 AI（僅終局榮譽標籤 `ui.match_highlights.collector`）。
    - 收集不同小時卡與存活、出牌資源、局末得分之間的取捨，實際已涵蓋於受詛者（`SCZ` 記憶之鎖）與幼體時魔進化邏輯中；後續若要強化相關決策，直接於該兩角色之 AI 模組評估並以固定情境測試驗收。

17. **AI 決策驗收與診斷**
    - 延用 Stage 9（能力與情境）、Stage 10（戰術決策品質）及 Stage 11（多種子行為分析）。
    - 固定情境測試負責判斷策略是否符合設計；多種子統計只用於發現異常及提出調查方向。
    - 新增角色或能力決策時，補上正向、反向、資源不足及邊界情境。

### Phase 7｜多人連線整合測試與正式部署

> **目標**：將已實作的多人伺服器功能完成實際 WebSocket 驗證，並確認 Cloud Build 至 Cloud Run 的部署鏈路。

> **最新驗證紀錄（2026-12-12）**：PR #54 的 GitHub Actions run #325（commit `f5443e0`）已通過：`npm run verify` 12/12 關、臨時 WebSocket 伺服器 `/health`，以及 `server/test_client.js` 的 QUICK_MATCH、RESUME、5P_ANGEL（三真人完整對局 220 步；守護 3 次、飛翔 2 次；天使階段 1A 斷線 AI 接管）、5P、4P、3P 完整對局。Phase 7 的 WebSocket 自動化整合測試已有 CI 證據；Cloud Build／Cloud Run 新部署及正式服務多人冒煙測試仍須另行驗收，不得以 CI 代替。

> **最新驗證紀錄（2026-12-19）**：已自本機對正式 Cloud Run 服務 `https://eaten-into-memory-server-952146793317.asia-east1.run.app` 執行 `/health` 與雙真人 WebSocket 冒煙測試（房號 `SMKSK4`）：`/health` 回應 HTTP 200（`status: ok`、`service: eaten-into-memory-server`、`activeRooms: 0`、`openRooms: 0`）；`WELCOME`、`JOIN_ROOM`、`LIST_ROOMS`（`ROOM_LIST`）、非房主 `START_GAME` 拒絕（`NOT_HOST`）、`3P` 開局視野隔離（Fog of War）及完整第 1 回合（`ROUND_STARTED`、`PLAYER_BID_LOCKED`、`REVEAL_BIDS`、`MOVE_TOKEN`、`UPDATE_GP_MP` 至 `NEXT_ROUND`）全數通過且無非預期錯誤。本機未安裝 `gcloud` CLI，Cloud Build Trigger 設定與 Cloud Run 最新 Revision 資訊仍須於 GCP Console 或 Cloud Shell 查核。

> **最新驗證紀錄（2026-12-25）**：`main` 提交 `2a16ad7`（經典 DOM 版退役後清理）之 GitHub Actions `Verify Eaten into Memory`（run `51860777888`）已通過 `npm run verify` 12/12 關及臨時 WebSocket 伺服器 `test:ws`；`pages-build-deployment`（run `51860776443`）亦為 `success`。仍維持「CI 通過 ≠ Cloud Run 新 Revision 部署驗收」原則。

18. **WebSocket 多人對局整合測試**
    - 使用 `server/test_client.js` 連接實際伺服器，執行完整多人對局及各模式測試。
    - 覆蓋房間建立／加入、快速配對、房間列表、房主權限、非法操作拒絕、暗拍資訊隔離及完整遊戲事件。
    - 覆蓋斷線後 AI 暫時接管、60 秒期限內恢復原席位、Resume Token 輪替及舊 Token 失效。
    - 覆蓋下一回合投票、撤回、投票門檻、房主離線移交及伺服器資源限制。
    - 驗收：記錄實際伺服器版本、測試模式、執行結果及未涵蓋情境；不能只以 CI 靜態／單元測試代替連線實測。

19. **Cloud Build 自動部署驗收**
    - 確認 Cloud Build Trigger 使用 Cloud Build 設定檔模式，設定檔路徑為 `server/cloudbuild.yaml`，觸發分支為 `main`。
    - 確認建置步驟使用專案根目錄作為 Docker context，並指定 `server/Dockerfile`。
    - 確認流程依序完成 Docker build、明確 push 映像，再部署 Cloud Run。
    - 確認目標服務為 `eaten-into-memory-server`，區域為 `asia-east1`。
    - 驗收：Cloud Build 執行成功、映像推送成功、Cloud Run 新 Revision Ready，且 `/health` 回應正常。
    - 若遇權限錯誤，依實際 Cloud Build log 確認所缺權限，不預先授予不必要的廣泛權限。

20. **部署後多人服務檢查**
    - 確認 Cloud Run 服務環境變數、WebSocket Upgrade、健康檢查及必要連線設定。
    - 以實際部署網址執行房間建立、兩名以上玩家連線、快速配對及完整對局冒煙測試。
    - 確認新 Revision 部署後，舊有房間及斷線恢復行為的影響範圍；不得把 GitHub Actions 通過等同 Cloud Run 部署成功。
    - 驗收：保存部署 Revision、服務健康檢查及多人冒煙測試結果。

---

## 三、執行與狀態維護規則

1. 本文件狀態以可查核的程式碼、測試結果、部署紀錄及 CHANGELOG 為準；只有新增程式或測試檔案，不代表整項工作已驗收。
2. 涉及程式碼、樣式、語系或文件修改，必須先說明原因及完整計劃，取得使用者明確確認後才可執行。
3. 每次實作完成後更新 `docs/CHANGELOG.md`，記錄問題原因、修改目標、改動檔案、防踩雷決策及驗證結果。
4. **設計理據優先（不以勝率綁架設計）**：規則、角色與 AI 調整依玩法體驗、互動博弈、角色原始設計及固定情境測試作判斷；勝率及多種子統計僅作診斷資料，絕非數值強行拉齊的目標。
5. **零建置、雙擊即玩底線**：任何新功能與改動前必檢三項——(1) `file://` 直接雙擊開啟 `index.html` 仍可完整遊玩；(2) `modern.html` 舊連結仍可正確轉向 `index.html`；(3) 中英文語系鍵值（`locales/zh-TW.js`／`locales/en-US.js`）維持 100% 對齊。
6. UI 修改遵守 CHANGELOG 的單一正式入口一致性、5 組視口矩陣及 WebGL 合成層規範。
7. 每個階段可按實際依賴拆成多次小型變更；不得為追求完成項目數而將未驗證工作標示為完成。
8. 完成驗證後依 AGENTS.md 提交至 `main`，Commit 內文須包含問題原因、修改目標、改動摘要及驗證結果。
