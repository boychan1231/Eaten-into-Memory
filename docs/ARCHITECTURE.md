# 《蝕入記憶》(Eaten into Memory) — 系統架構與核心遊戲機制技術規格書 (AI Ingest Spec)

> **文件用途**：本規格書以高資訊密度、結構化 Schema 與精準函式索引撰寫，專供後續 AI 代理與開發者快速攝取、理解全專案架構、狀態機流轉、資料模型、UI 契約與驗證流程，無需進行全專案盲目掃描。

---

## 1. 系統總覽與單一 PixiJS 入口架構 (System Overview)

《蝕入記憶》(Eaten into Memory) 為**零建置、雙擊 `file://` 即玩**的純前端（Vanilla JS + HTML5 + CSS3）暗拍策略桌遊網頁應用；單機對戰無需任何後端伺服器或打包工具即可直接於瀏覽器開啟。另提供可選的 Node.js WebSocket 多人伺服器（[`server/`](file:///home/antigravity/boychan1231/Eaten-into-Memory/server/index.js)）支援線上房間對戰。專案已退役經典 DOM 版並採用**單一現代 PixiJS 入口架構**：

- **唯一正式入口（現代動態星芒版）**：[`index.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/index.html) + [`styles/tokens.css`](file:///home/antigravity/boychan1231/Eaten-into-Memory/styles/tokens.css) + [`styles/style.css`](file:///home/antigravity/boychan1231/Eaten-into-Memory/styles/style.css)（共用基礎樣式，含 `style_modals_fx.css`、`style_extras.css`）+ [`styles/modern.css`](file:///home/antigravity/boychan1231/Eaten-into-Memory/styles/modern.css)（含 `modern_hand_responsive.css`、`modern_components.css`）+ [`js/modern/modern_board.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/modern/modern_board.js)（PixiJS 畫布 + GSAP 動畫）+ [`js/modern/modern_intro.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/modern/modern_intro.js)（`defer`）。
- **舊連結相容跳轉頁**：[`modern.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/modern.html) 僅負責自動轉向至 `index.html`（並保留 `location.search` 與 `location.hash`），非獨立遊戲介面。
- **素材與授權頁**：[`credits.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/credits.html)（由設定頁連結進入）。

### 1.1 Script 載入順序與模組依賴 (Load Order & Dependencies)

所有核心腳本採傳統 `<script>` 以全域物件（`window.*`）共享狀態（已定案維持方案 A，確保 `file://` 直接雙擊可玩），載入順序不可任意調換（依 [`index.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/index.html) 實檔順序共 32 支腳本）：

| 載入序 | 檔案路徑 | 核心職責與關鍵全域導出 |
| :---: | :--- | :--- |
| 1 | `vendor/pixi.min.js`, `vendor/gsap.min.js` | 第三方渲染與補間動畫引擎（**代理禁止讀取原始碼**）。 |
| 2 | [`locales/zh-TW.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/locales/zh-TW.js), [`locales/en-US.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/locales/en-US.js) | 繁體中文 / 英文 UI 與規則字典（`window.I18N_LOCALES`，維持 100% 鍵值對齊）。 |
| 3 | [`js/core/i18n.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/i18n.js) | 多語系核心（`window.i18n`, `window.t()`），支援即時語言切換與 DOM 刷新。 |
| 4 | [`locales/stories_data.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/locales/stories_data.js) | 小時卡時代回憶故事文本資料。 |
| 5 | `vendor/role_assets_data.js` | 角色立繪與圖資 Base64 映射（**代理禁止讀取**）。 |
| 6 | [`js/core/config.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/config.js) | 語言無關識別碼 `GAME_IDS`、唯一待決規格表 `PENDING_PROMPT_SPECS`（12 態）、單一真相來源判定入口 `evaluateTurnControlState()`（9 層固定優先序，分開回報 `activePrompt`／`humanPendingPrompt`／`staleHumanPrompt`／`coreBusy`／`spectator`／`fastForwardBlock`）、被吞噬專屬清理函式 `clearPendingPromptsForPlayer()`、角色與待命相容委派函式（`isYoungTimeDemon`, `getActivePendingPrompt`, `hasActivePendingPrompt`, `getHumanSpectatorStatus`, `getFastForwardBlockReason`, `createIdleTransientFlags`）、`isPureMode()`、`isFivePMode()`、`GAME_CONFIG`、`UI_CONFIG`（含 `AUTO_NEXT_ROUND_MODE`/`PRESETS`、`SPECTATOR_AUTO_NEXT_MS`、`MINUTE_CLASH_TIMING`）、`GAME_DATA`（含 `HOUR_HAND_SWAP_TOP`）。 |
| 7 | [`js/core/logger.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/logger.js) | 戰鬥日誌控制器 `appLogger`（上限 `UI_CONFIG.LOG_RETENTION_LIMIT = 200`）。 |
| 8 | [`js/core/review_stats.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/review_stats.js) | 每局回顧與終局回顧結構化統計收集器 `window.ReviewStats`（高刻度受罰、避險判定、關鍵回合 MP 比例）。 |
| 9 | [`js/core/audio.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/audio.js) | 音效與 BGM 控制器 `gameAudio`、`gameVoice`（含防競態 Token、靜音短路與平滑淡入淡出）。 |
| 10 | [`js/core/abilities.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/abilities.js) | 角色專屬異能函式（含時針 3 MP「頂牌置換」與移底同回合互斥）、分針相鄰換格判定、幼體時魔 4 大進化判定與指針唯一性維護。 |
| 11 | [`js/core/game_setup.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game_setup.js) | 可重現種子亂數（`setRandomSeed`）、卡牌生成器、3P/4P/5P/5P_ANGEL/PURE 初始化 `initializeGame()`、人類玩家 ID 管理與 `getClockSpotEraDotsState()`。 |
| 12 | [`js/core/ai_engine.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/ai_engine.js) | 多模式 AI 決策引擎：五級行動強度（`getAIActionStrength`）、時針獨立策略分數（`getHourHandStrategyScore`）、分針緊急逃生／主動改善、秒針雙牌與 1/60 互換、時之惡、受詛者與天使決策。 |
| 13 | [`js/core/penalty.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/penalty.js) | 處決目標計算、受詛者珍貴格遠距守護詢問、天使同格守護／飛翔、幼體絕境防禦、時之惡／受詛者護盾與 GP 扣除、吞噬判定與陣營特殊勝利。 |
| 14 | [`js/core/game.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game.js) | 集中式排程器 `GameScheduler`、核心回合狀態機、暗拍比牌（`completeMinuteClashPhase`）、挑小時卡、局末快照（`lastRoundSummary`）與終局結算。 |
| 15 | [`js/core/save_code.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/save_code.js) | 單機對局存檔碼序列化／還原（`exportSaveCode`、`importSaveCode`），還原時自動清空 `GameScheduler`（排除線上對局）。 |
| 16 | [`js/ui/ui_modals.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_modals.js) | 彈窗生命週期與無障礙管理（`openModal`、`closeModal`、`closeTopModal`、Focus Trap、Esc 關閉、巢狀焦點還原、單機離頁倒數暫停、桌機視窗縮放）。 |
| 17 | [`js/ui/ui_stage.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_stage.js) | 唯讀 UI 工作流階段推導層（`deriveUiStage`、`syncUiStageAttributes`）、手牌壓縮列（`renderHandCompactBar`）、出牌前主動異能條（`renderPreBidAbilityStrip`）與名次總分徽章（`renderScoreQuickPill`）。 |
| 18 | [`js/ui/ui_components.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_components.js) | `window.escapeHtml()`、`uiState`、`ROLE_COLORS`、`updateUI()` 主排程、`#fast-forward-round-btn` 控制、`renderHourDeckModal()`、`renderAngelOpenBidUI()`、`syncDeathSealNotice()`、PixiJS 就緒短路（`isModernPixiBoardActive()`，首輪清完後 O(1) 返回；無 `Board` 時保留降級相容）、齒輪/MP 條與角色狀態卡。 |
| 19 | [`js/ui/ui_animations.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_animations.js) | `AnimationController`（含 Watchdog 超時保險絲）、`EffectQueue`（`category: 'visual'|'flow'`、`beginVisualEffect()`、`whenIdle()`、`scheduleVisualTimer()`、`cancelVisualEffects()`、`onCancel` 取消語義與確定性 `clear()`）、比牌舞台演出 `playMinuteClashAnimation()`（支援外部 `timingOpts`）與相容空函式（`playHourCardDisintegrateAnimation`、`playCardDealAnimation`）。 |
| 20 | [`js/ui/ui_panels.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_panels.js) | 共用 `uiMinuteHistory` 出牌歷史資料緩衝（供棄牌紀錄彈窗與存檔碼還原共用）與左側情報中樞之本回合翻牌摘要面板（`#played-cards-list`）。 |
| 21 | [`js/ui/ui_panel_score.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_panel_score.js) | 即時總分、得分歷程與特殊勝利 mini bar 摘要。 |
| 22 | [`js/ui/ui_panel_discard.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_panel_discard.js) | 棄牌堆頂牌、出牌時間線與 60 格矩陣彈窗（讀取 `uiMinuteHistory` 渲染 `#discard-player-history-list`）。 |
| 23 | [`js/ui/ui_panel_abilities.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_panel_abilities.js) | 幼體時魔進化進度、三針異能操作面板（含時針頂牌置換）、時之惡／受詛者／天使專屬資訊與技能面板。 |
| 24 | [`js/ui/ui_hand_drag.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_hand_drag.js) | 人類手牌區、扇形排版與拖放（Drag & Drop）出牌控制器、觸控預覽氣泡、秒針雙牌／1-60 互換與分針浮動操作條。 |
| 25 | [`js/ui/ui_settlement.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_settlement.js) | 局末準備／三焦點總覽與積分快照彈窗（`showRoundReadyModal`）、終局排行榜（`renderGameOverPanel`）、特殊勝利進度、每局／終局回顧、回憶故事彈窗、三排程域＋8 態快進狀態機 `AutoNextRoundTimer` 與單一開局協調器 `GameOpeningCoordinator`。 |
| 26 | [`js/ui/ui_hud_fx.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_hud_fx.js) | HUD 浮動受擊跳字（含防重疊 `lastSpawnOffsets`）、畫面震動與重要戰報欄控制器 `MajorEventBanner`（3.5 秒歸靜與閱讀暫停通知）。 |
| 27 | [`js/ui/tutorial_mode.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/tutorial_mode.js) | 動作導向新手教學系統（聚光燈高亮、雙篇幼體指南、`activeTutorialContext` 防秒殺保護、跳動箭頭 `#tutorial-bounce-arrow`）。 |
| 28 | [`js/ui/ui_settings.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_settings.js) | 設定面板全部開關（自動推進三模式 `smooth`/`relaxed`/`manual`、教學／特效／無障礙 Reduced Motion／色盲／扇形手牌／左側欄 4 顯示開關 `syncLeftSidebarVisibility`／音量與靜音同步）、舊鍵安全清理、存檔碼匯出匯入與自訂字型上傳。 |
| 29 | [`js/ui/ui.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui.js) | 主畫面生命週期入口、日誌佇列與核心遊戲事件綁定（開局模式與 5P 陣容分支、選角、確認出牌、下一回合、快進按鈕、日誌彈窗事件委派、手牌排序與語系切換）。 |
| 30 | [`js/ui/ui_online_lobby.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_online_lobby.js) | 線上多人對戰大廳前端客戶端（WebSocket 連線、雙版本水位閘門 `highestReceivedStateVersion`/`lastAppliedStateVersion`、比牌前／終態分離、`eventThroughId` 缺口分級補救、`RESUMED` 水位保留、凍結 `lastRoundSummary` 結算彈窗連動、席位覆寫 `__HUMAN_PLAYER_ID_OVERRIDE` 與離線清除）。 |
| 31 | [`js/modern/modern_board.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/modern/modern_board.js), [`js/modern/modern_intro.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/modern/modern_intro.js)（`defer`） | PixiJS 鐘面、高危光圈、棋子 Token（含天使幾何圖示與色盲剪影）、單側抽屜高度同步 `syncDesktopDrawerMaxHeights()`、平移縮放、`safeDestroyNode()` 安全銷毀與動態開場。 |
| 32 | [`js/ui/dev_mode_picker.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/dev_mode_picker.js)（`defer`） | 暫時性開發模式快速啟動選單（自包含、`?noDevPicker=1` 可跳過）。 |

### 1.2 集中式計時器排程 (`GameScheduler`)、多人伺服器 (`server/`) 與通訊規格

- **`window.GameScheduler`**（定義於 [`js/core/game.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game.js#L9-L36)）：
  - 集中管理核心流程的 `setTimeout` 排程，提供 `schedule(fn, delay)` 與 `clearAll()`。
  - 在重新開局（`initializeGame`）或匯入存檔碼（`importSaveCode`）時會自動呼叫 `clearAll()`，杜絕舊對局殘留回呼污染新對局狀態機。
- **可選多人連線伺服器 (`server/`) 與協議文件**：
  - 完整封包格式與 Phase 3A 同步契約詳見 [`docs/MULTIPLAYER_PROTOCOL.md`](file:///home/antigravity/boychan1231/Eaten-into-Memory/docs/MULTIPLAYER_PROTOCOL.md)（v1.2）。
  - [`server/index.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/server/index.js)：HTTP 健康檢查（`/health`、`/rooms`）與 WebSocket 入口、房間大廳、快速配對、房主權限（`NOT_HOST`）、`lastBroadcastStateVersion` 單次版本對齊、`ENGINE_FAULTED` 故障禁播保護、斷線 60 秒保留與 Resume Token 輪替、快捷表情廣播。
  - [`server/game_engine.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/server/game_engine.js)：以 Node.js `vm` 沙盒複用前端 7 支 `js/core/*` 規則邏輯（未載入 `review_stats.js`），並維護 `matchId`、`stateVersion` 唯一權威序號、`eventId`/`eventThroughId`、`_runWithDiff()` Fail-Closed 故障隔離，以及凍結 `lastRoundSummary`/`scoreHistory`/`lastCatchUpInfo` 公開導出（Fog of War 隔離）。
  - [`server/test_client.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/server/test_client.js)：WebSocket 整合測試腳本（含 `stateVersion`、`eventThroughId`、`eventId` 與 `lastRoundSummary` 斷言）。
  - [`server/Dockerfile`](file:///home/antigravity/boychan1231/Eaten-into-Memory/server/Dockerfile) 與 [`server/cloudbuild.yaml`](file:///home/antigravity/boychan1231/Eaten-into-Memory/server/cloudbuild.yaml)：Cloud Build 自動建置並部署至 Cloud Run（服務 `eaten-into-memory-server`，區域 `asia-east1`）。

---

## 2. 核心資料模型 (Core Data Schemas)

### 2.1 標準識別碼與設定 (`js/core/config.js`)

- **`window.GAME_IDS`**：語言無關的標準化常數，避免邏輯層依賴中英文字串比對。
  - `ROLES`: `{ HOUR: 'hour', MINUTE: 'min', SECOND: 'sec' }`
  - `TYPES`: `{ DEMON: 'demon', SIN: 'sin', CURSED: 'scz', YOUNG_DEMON: 'young_demon', ANGEL: 'angel' }`
  - `AGE_GROUPS`: `{ CHILD: 'child', YOUTH: 'youth', ADULT: 'adult', MIDDLE: 'middle', DEATH: 'death' }`
  - 轉換工具：`getNormalizedRole(role)`、`getNormalizedType(type)`、`window.isFivePMode(mode)`。
- **`window.GAME_CONFIG`**：
  ```js
  {
    enableAbilities: boolean,      // 是否啟用角色專屬異能
    testMode: boolean,             // 測試模式（顯示所有 AI 手牌等）
    tutorialMode: boolean,         // 新手教學模式
    defaultHumanId: 'SM_1',        // 預設人類玩家 ID
    gameMode: '5P' | '5P_ANGEL' | '4P' | '3P' | 'PURE_3P' | 'PURE_4P' | 'PURE_5P',
    threePStartingRole: '時針' | '分針' | '秒針',
    aiDifficulty: 'normal' | 'easy'
  }
  ```

### 2.2 全域遊戲狀態 (`globalGameState` / `gameState`)

由 [`js/core/game_setup.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game_setup.js) 初始化並由 [`js/core/game.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game.js) 驅動：

```ts
interface GameState {
  gameMode: '5P' | '5P_ANGEL' | '4P' | '3P' | 'PURE_3P' | 'PURE_4P' | 'PURE_5P';
  gameRound: number;               // 當前局數 (1 ~ players.length)
  roundMarker: number;             // 當前局內回合數 (1 ~ 12)
  gameEnded: boolean;

  players: Player[];               // 3~5 人
  minuteDeck: MinuteCard[];        // 1~60 分鐘卡牌庫
  hourDeck: HourCard[];            // 4P/5P/5P_ANGEL: 36張小時卡；3P/PURE: 24張小時卡
  clockFace: Array<{               // 長度 12，對應鐘面刻度 1~12
    position: number;              // 1 ~ 12
    cards: HourCard[];             // 該刻度疊放的小時卡
  }>;

  // 回合動態暫存與狀態旗標
  currentDrawnHourCards: HourCard[];           // 本回合翻出的小時卡（通常 2 張，牌庫剩 1 張時為 1 張）
  currentMinuteChoices: Array<any> | null;     // 本回合各玩家出牌紀錄
  hourPickOrder: string[];                     // 依分鐘卡點數排序的前 2 名玩家 ID
  sinTargetingMode: 'default' | 'sin';         // 'default' 接近 12 受罰；'sin' 距離時之惡最近受罰
  abilityMarker: boolean;                      // true 代表本回合異能已被封印（時之惡封印或 12 死亡卡）
  waitingHourChoice: boolean;                  // 等待人類挑選小時卡
  waitingSecondHandFinalChoice: boolean;       // 等待秒針二選一
  waitingMinuteHandChoice: boolean;            // 等待分針相鄰換格選擇
  waitingCursedProtectChoice: boolean;         // 等待受詛者選擇是否消耗護盾守護 0 GP 時魔
  waitingSinPreRoundDiscard: boolean;          // 4P 時之惡開局棄牌選擇

  // 歷史與結算快照
  minuteDiscard: Array<any>;                   // 本局出牌記錄／棄牌堆
  scoreHistory: Array<any>;                    // 跨局得分歷程
  lastRoundSummary: RoundSummarySnapshot | null; // 局末重置前凍結的得分快照，避免被新局重洗覆蓋
}
```

### 2.3 玩家資料模型 (`Player`)

```ts
interface Player {
  id: string;                      // 5P: 'SM_1','SM_2','SM_3','sin','SCZ'；5P_ANGEL: 'SM_1','SM_2','ANGEL','sin','SCZ'
  name: string;                    // 顯示名稱（所有動態 HTML 插入點須以 textContent 或 window.escapeHtml() 轉義）
  type: '時魔' | '時之惡' | '受詛者' | '天使' | 'pure';
  roleCard: string;                // '時魔幼體 1' | '時針' | '分針' | '秒針' | '時之惡' | '受詛者' | '天使' | 'pure'

  // 核心資源
  gearCards: number;               // GP（生命齒輪）：HP 與局末得分來源
  score: number;                   // 跨局累計總分
  mana: number;                    // MP（當前法力值，上限 = roundStartGearCards；舊資料退回 gearCards）
  roundStartGearCards: number;     // 本局開局 GP 快照，固定作為本局 MP 上限
  d6Die: number | null;            // 時之惡與受詛者的護盾值（每次受罰／守護扣 2 點）
  shieldUsed?: boolean;            // 幼體時魔整場一次絕境防禦標記

  // 狀態與位置
  currentClockPosition: number | null; // 1~12 表示目前／保留的鐘面位置；null 表示尚無位置
  isEjected: boolean;              // true 表示本局「被吞噬」（出局），下局重置復活
  hasEverBeenEjected: boolean;     // 跨局追蹤是否曾被吞噬（時之惡完全狩獵任務用）
  specialAbilityUsed: boolean;     // 本回合是否已使用主動異能

  // 手牌與收集
  hand: MinuteCard[];              // 當前剩餘分鐘卡手牌
  initialHandCount: number;        // 本局起始手牌張數（供 AI 資源分級與存檔還原）
  hourCards: HourCard[];           // 本局收集的小時卡
}
```

### 2.4 卡牌模型 (`MinuteCard` & `HourCard`)

- **分鐘卡 (`MinuteCard`)**：點數 `1 ~ 60` 共 60 張不重複。每張附帶 GP（齒輪）價值（由 [`getGearCount()`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game_setup.js#L63-L70) 計算）：
  - `1 ~ 11` 與 `50 ~ 60`：`0 GP`
  - `12 ~ 25` 與 `36 ~ 49`：`0.5 GP`
  - `26 ~ 35`：`1 GP`
- **小時卡 (`HourCard`)**：4P / 5P / `5P_ANGEL` 模式共 **36 張**（12 刻度 × 3 張），依 [`HOUR_PER_NUMBER_SLOTS`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game_setup.js#L102-L115) 分配 5 種時代：
  - `幼年` (6 張：刻度 1~6)、`少年` (10 張)、`青年` (10 張)、`中年` (9 張)、`死亡` (1 張：固定於刻度 12，翻出當回合自動封印全場非時之惡異能)。
  - 每局隨機挑選一組 `GAME_DATA.HOUR_PRECIOUS_CONFIGS`，標記 **12 張** `isPrecious: true`（每個刻度恰 1 張；幼年 1 / 少年 4 / 青年 4 / 中年 3 / 死亡 0）。
  - 3P / PURE 模式簡化為 **24 張**（刻度 1~12 各 2 張，無珍貴卡）。

---

## 3. 回合狀態機與函式呼叫鏈 (Turn Lifecycle State Machine)

```mermaid
stateDiagram-v2
    [*] --> preMinute: startRound() 翻出小時卡
    preMinute --> minute: 時之惡規則/封印、時針移底、受詛者補盾
    minute --> hour: 全員出分鐘卡 → resolveMinuteCardSelection() 翻牌比大小
    hour --> postHour: 前2名依序挑選小時卡並落子 (processNextHourPicker)
    postHour --> penalty: 分針相鄰換格 → finishHourSelection()
    penalty --> roundEnd: deductGearCards() 守護/處決/扣盾扣GP → checkEjectionAndWinCondition()
    roundEnd --> preMinute: moveRoundMarker() (回合 < 12 且牌庫足夠)
    roundEnd --> gameRoundEnd: endGameRound() (第12回合結束或牌庫歸零)
    gameRoundEnd --> preMinute: 下一局重發手牌與齒輪 (尚有下一局)
    gameRoundEnd --> [*]: endGame() (總局數結束或觸發特殊勝利)
```

### 關鍵狀態流轉函式索引 ([`js/core/game.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game.js) / [`js/core/penalty.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/penalty.js))

1. **開局與回合啟動**：`startRound(gameState)` — 重置回合旗標、抽出 2 張小時卡（翻出 `12 死亡` 時自動開啟 `abilityMarker = true`；牌庫耗盡時提早 `endGameRound()`）、處理出牌前 AI 異能。
2. **暗拍出牌**：`handleHumanChoice()` / 秒針 `handleHumanSecondHandCommit()` / `handleHumanSecondHandSwap()` -> 全員到齊後呼叫 `resolveMinuteCardSelection()`。
3. **比牌與選小時卡**：依分鐘卡點數降冪排序，前 2 名進入 `hourPickOrder`；第 3 名及以後不取得小時卡，位置維持上一回合，若已有數值位置仍可能成為受罰候選 -> `processNextHourPicker()` -> `placeHourCardForPlayer()` / `handleHumanHourCardChoice()`。
4. **放牌後異能**：`minuteHandPostHourAI()` / 人類分針 `handleHumanAbilityChoice()` -> `finishHourSelection()`。
5. **處決與吞噬結算（[`js/core/penalty.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/penalty.js)）**：`deductGearCards()`（判定受罰對象、受詛者護盾守護詢問、幼體絕境防禦、時之惡／受詛者護盾扣 2 點與破盾補盾、GP 扣除、5P 時之惡單獨受罰存活回 1 MP）-> `checkEjectionAndWinCondition()`。
6. **回合末與局末推進**：幼體進化檢查（`attemptRoleUpgrade()`）-> 達第 12 回合或牌庫耗盡時呼叫 `endGameRound()`（凍結 `lastRoundSummary` 快照、結算 GP 積分與受詛者／時之惡任務獎勵，隨後重發下一局手牌與護盾並呼叫 `showRoundReadyModal()`）-> 最後一局呼叫 `endGame()`（4P/5P 終局仍存活且已進化時魔 `+3` 分）。

---

## 4. 核心遊戲規則與數值系統 (Core Mechanics)

1. **GP（生命齒輪）三位一體**：
   - **HP**：遭受處決扣除 1 GP；時之惡與受詛者先以 `d6Die` 護盾承受（每次扣 2 點護盾；時之惡扣至 `< 0` 才破盾扣 1 GP，受詛者降至 `≤ 0` 扣 1 GP）。
   - **Max MP**：一般角色 `player.mana` 上限取 `player.roundStartGearCards`（本局開局 GP 快照；天使固定為 `roundStartGearCards * 2`）；局內 GP 扣減不改變上限，下一局重新發牌時才更新。舊存檔缺少該欄位時，以當前 `gearCards` 作相容退路。
   - **對局積分**：每局結束時，未「被吞噬」者的剩餘 GP 1:1 計入 `score`；「被吞噬」者當局計 0 分。
2. **未取得小時卡的站位處理 (Position Retention Without Drafting)**：
   - 僅當回合分鐘卡前 2 名會取得小時卡並更新位置；第 3 名及以後維持上一回合位置，若 `currentClockPosition` 仍為數字，且角色未出局，仍可能成為階段 5 受罰候選。
3. **處決規則 (`sinTargetingMode`)**：
   - **`default`（預設）**：鐘面上刻度數值最大（最接近 12）的玩家受罰。
   - **`sin`（時之惡發動惡之牽引）**：鐘面上與時之惡所在刻度圓周距離最近者受罰。
4. **受詛者 (`SCZ`) 與時之惡 (`sin`) 機制**：
   - 受詛者踏上珍貴卡刻度即永久鎖定該卡（`card.isLocked = true`）；第 2/3/4 局鎖滿 12 張獲 `+6/+4/+2` 分，第 5 局未滿每缺 1 張扣 2 分。
   - 時之惡 5P 完全狩獵：第 2/3/4 局讓該陣容全數時魔各被吞噬至少一次（標準 3 名、`5P_ANGEL` 2 名）獲 `+6/+4/+2` 分；局末無時魔被吞噬則飢餓扣 2 GP。
5. **幼體時魔 4 大進化配方 ([`checkEvolutionCondition()`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/abilities.js))**：
   - 滿足任一條件即可進化為場上尚未被佔用的指針身份（`時針` / `分針` / `秒針`），同回合多人達標依「當回合分鐘卡點數較大 → 當前 GP 較低」優先；4P 與 5P 使用相同配方：
     1. **久遠一生**：3 種不同時代，至少 1 張珍貴卡。
     2. **命途節錄**：4 個不同數字，至少 1 張珍貴卡。
     3. **漫長生涯**：任意 5 張小時卡，至少 2 張珍貴卡。
     4. **銘記珍重**：3 張任意珍貴卡。

---

## 5. 角色專屬異能系統 ([`js/core/abilities.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/abilities.js))

所有異能皆受 `GAME_CONFIG.enableAbilities === true`、未「被吞噬」（`!player.isEjected`）、未被封印（`!gameState.abilityMarker`）與 MP／次數條件約束（詳見 [`docs/GAME_MANUAL.md`](file:///home/antigravity/boychan1231/Eaten-into-Memory/docs/GAME_MANUAL.md)）：

| 角色 / 身份 | 異能名稱 | 消耗 MP (`ABILITY_COSTS`) | 觸發階段 | 核心函式與效果 |
| :--- | :--- | :---: | :--- | :--- |
| **時針 (`hour`)** | 預知牌庫 / 頂牌移底 / 頂牌置換 | 被動 `0` / 移底 `1`（第 2 次 `2`）/ 置換 `3` | `preMinute` | 每回合預覽小時卡牌庫頂牌（封鎖時失效）；主動將牌庫頂牌移至牌庫底（最多 2 次），或耗 `3 MP` 發動「頂牌置換」（`HOUR_HAND_SWAP_TOP`，每回合限 1 次，將腳下未鎖定小時卡與牌庫頂牌交換並移至新刻度，換上珍貴卡採受詛者回合末延遲鎖定）；兩主動能力同回合互斥。 |
| **分針 (`min`)** | 相鄰換格 | `2` (`MINUTE_HAND_MOVE`，全模式統一 `2 MP`，無佔位加價) | `postHour` | [`activateMinuteHandAbility()`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/abilities.js)：鐘面小時卡數 ≥ 玩家數時，順／逆時針移至緊鄰且有小時卡的刻度（`12↔1` 相連，不可跨空格）。 |
| **秒針 (`sec`)** | 雙牌伏擊 / 1-60 互換 | 伏擊 `3`（3P 為 `2`）/ 互換 `1` | `minute` | 暗拍蓋出 2 張分鐘卡翻牌後二選一（未進鐘面退 `1 MP`）；本局已出 1 或 60 時可耗 `1 MP` 互換打出。 |
| **時之惡 (`sin`)** | 惡之牽引 / 異能封印 | 牽引 `2` (`SIN_PULL`) / 封印 `3` (`SIN_SEAL`) | `preMinute` | 共用每回合一次限制：牽引改處決距離時之惡最近者；封印設 `abilityMarker = true` 封鎖本回合其他角色異能。 |
| **受詛者 (`scz`)** | 補盾 / 護盾守護 | 補盾 `3` (`CURSED_SHIELD_UP`) / 守護扣 `2` 護盾 | `preMinute` / `penalty` | 出牌前耗 3 MP 自身護盾 `+2`；處決前可消耗 2 點護盾跨格遠距守護位於已鎖定珍貴回憶格、`0 GP` 且無可觸發幼體防禦的受罰時魔並獲 `+1` 分（標準 5P 與 `5P_ANGEL` 同步適用）。 |
| **幼體 (`young_demon`)** | 絕境防禦（被動） | 消耗全部 MP（須 `≥ 3`） | `penalty` | 整場對局限 1 次：即將受罰且未被封鎖時自動消耗全部 MP 抵免該次傷害。 |
| **天使 (`angel`)** | 同格守護 / 最後位飛翔 / 覺醒指針（僅 `5P_ANGEL`） | 守護 `1 MP + 扣 1 GP` / 飛翔 `1~2 MP` / 暗標 `1 MP` | `preMinute`～`roundEnd` | 階段 1A 先出明牌；反轉計分（局終依被扣 GP 1:1 換分，出局照算）；一般受罰改扣 1 MP 不扣 GP；同格守護隊友、最後一名飛翔移動，兩位時魔皆進化後跨局覺醒繼承未選指針。 |

---

## 6. UI、渲染、無障礙與教學契約 (UI, A11y & Visual Contracts)

- **字型與符號規範**：
  - 鐘面刻度與分鐘卡牌數字使用 `Cinzel-VariableFont`（無失效本地字型連結，確保 `file://` 潔淨載入）。
  - 全介面、日誌、規則說明使用標準 Unicode 特殊符號（`✦`, `◈`, `◆`, `▲`, `▶`, `⧖`, `⛨`, `☠`, `§`, `※`, `↻`, `✕`, `★`）與 Material Symbols，**不使用 Emoji**。
- **動態 HTML 安全規範**：
  - 玩家名稱、角色名稱、動態 i18n 參數等一律優先使用 `textContent`，必須組裝 HTML 或屬性時一律透過 [`window.escapeHtml()`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_components.js#L11-L21) 轉義（由 Stage 6 情境 12 自動化把關）。
- **無障礙規範 (A11y)**：
  - 所有 `.modal-overlay` 皆具備 `role="dialog"`、`aria-modal="true"` 及 `aria-labelledby`／`aria-label`。
  - [`js/ui/ui_modals.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_modals.js) 負責焦點移入（無子按鈕時備援聚焦彈窗本體）、`Tab`／`Shift+Tab` Focus Trap、`Esc` 關閉（尊重 `data-no-esc="true"`）、先移出焦點再設 `aria-hidden="true"` 及關閉後焦點還原（含巢狀彈窗）。
  - 設定面板提供「減少動態效果（`#reduced-motion-toggle`）」與「色盲友善模式（`#colorblind-mode-toggle`）」，前者預設尊重並即時追蹤系統 `prefers-reduced-motion: reduce`。
- **現代版 HUD、動畫與教學**：
  - 左側單側統一情報中樞 `.hud-drawer-left.has-intel-hub`（已於 UI Phase 2 移除空的 `.hud-drawer-right`）由 [`syncDesktopDrawerMaxHeights()`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/modern/modern_board.js) 實測動態扣減上限；全畫面覆蓋層置於頂層 `position: fixed`。
  - `AnimationController` 內建 Watchdog 超時保險絲；[`js/ui/tutorial_mode.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/tutorial_mode.js) 之 `#tutorial-pointer-tooltip` 嚴守不透明實色、無 `backdrop-filter` 與無 `transform` 動畫規範以相容 WebGL 畫布。

---

## 7. 多國語系與持久化鍵值 (i18n & `localStorage`)

- **雙語同步**：[`locales/zh-TW.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/locales/zh-TW.js) 與 [`locales/en-US.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/locales/en-US.js) 維持 100% 鍵值對齊；UI 透過 `data-i18n` 屬性與 `window.t(key, params)` 渲染。
- **常用 `localStorage` 持久化鍵值**：
  - 語系偏好（`zh-TW` / `en-US`）與回合自動推進模式（`eaten_auto_next_round_mode`: `'smooth'` / `'relaxed'` / `'manual'`）
  - 左側欄 4 項顯示開關（`eaten_sidebar_show_phase_tracker`、`eaten_sidebar_show_scores`、`eaten_sidebar_show_players`、`eaten_sidebar_show_played`）與流程條收合狀態（`phase_tracker_collapsed`）
  - 體驗與輔助開關：`eaten_sequential_effects`、`eaten_screen_shake`、`eaten_reduced_motion`、`eaten_colorblind_mode`、`eaten_fan_hand_layout`、`eaten_ai_difficulty`
  - 手牌排序偏好（`eaten_hand_sort_order`: `'asc'` / `'desc'`）、音效 / BGM 音量與靜音狀態
  - 線上連線偏好與憑證：`eaten_online_server_url`、`eaten_online_player_name`、`eaten_online_room_id`、`eaten_online_resume_token`
  - 桌機彈窗／抽屜縮放尺寸記憶（`eaten_modal_size_*`、`eaten_hud_drawer_size_*`，於 `resize` 或進入行動端時自動夾限／重置）

---

## 8. AI 代理開發守則與 12 關自動化驗證流程 (Agent Protocol & Verification)

1. **專案守則 ([`AGENTS.md`](file:///home/antigravity/boychan1231/Eaten-into-Memory/AGENTS.md))**：
   - 嚴禁掃描隔離目錄（`SFX/`、`assets/`、`vendor/`、`node_modules/`、`ai_studio/AI_STUDIO_CONTEXT_BUNDLE.md`）。
   - 術語統一：**吞噬 / 被吞噬**、**MP**、**GP**；禁用詞遵守**增量位置檢查守則**（只在新增／修改文字位置檢查）。
   - **設計理據優先**（勝率僅作診斷，不以勝率綁架設計）與**零建置雙擊即玩底線**（必檢 `file://` 直開 `index.html`、`modern.html` 舊連結轉向、雙語鍵值）。
   - 任何修改須先提計劃經確認後執行，驗證完成後同步更新 [`docs/CHANGELOG.md`](file:///home/antigravity/boychan1231/Eaten-into-Memory/docs/CHANGELOG.md) 並 `git commit` + `git push origin main`。
2. **標準驗證與工具指令**：
   - **一鍵 12 關完整驗證**：`npm run verify`（入口 [`scripts/verify.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/verify.js)，支援 `node scripts/verify.js --stage=N` 單關執行與 `VERIFY_SEED=<數字>` 固定種子）：
     - `Stage 1` ([`stage1_syntax.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage1_syntax.js))：核心 JS 語法檢查。
     - `Stage 2` ([`stage2_locales.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage2_locales.js))：雙語鍵值 100% 對齊、HTML 標籤成對、0 Emoji、單一歡迎箭頭、增量 diff 禁用詞檢查。
     - `Stage 3` ([`stage3_tutorial.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage3_tutorial.js))：新手教學流程、雙篇幼體指南與邊界保護。
     - `Stage 4` ([`stage4_stress.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage4_stress.js))：多模式無頭對戰壓力測試（56 場，涵蓋 `5P`、`5P_ANGEL`、`4P`、`3P`、`PURE`）。
     - `Stage 5` ([`stage5_html.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage5_html.js))：`index.html` 單一入口 `<script>` 載入順序、[`credits.html`](file:///home/antigravity/boychan1231/Eaten-into-Memory/credits.html) 連結、26 張規則圖示完整度、資源斷鏈與退役防回歸檢查（含確認 `modern.html` 保留 `location.search`／`location.hash` 合法轉向）。
     - `Stage 6` ([`stage6_ui.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage6_ui.js))：UI 拆分模組載入、符號完整性、按鈕狀態、XSS 轉義回歸、無障礙彈窗／Reduced Motion、觀戰與快進狀態機（情境 23）、PixiJS 短路去重（情境 24）與 Phase 3A 線上雙版本水位／比牌暫緩／事件缺口分級補救／防重複投票（情境 25）。
     - `Stage 7` ([`stage7_gameplay_invariants.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage7_gameplay_invariants.js))：7 種模式開局資料、卡牌完整性與 AI 決策不變量。
     - `Stage 8` ([`stage8_victory_accounting.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage8_victory_accounting.js))：勝利條件、終局結算、線上結果一致性與 Phase 3A `matchId`/`stateVersion`/`eventThroughId`/Fail-Closed 故障隔離驗證。
     - `Stage 9` ([`stage9_ability_ai.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage9_ability_ai.js))：特殊能力限制、MP 消耗與各角色 AI 情境決策（含時針策略分數／頂牌置換與分針逃生／改善）。
     - `Stage 10` ([`stage10_ai_decision_quality.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage10_ai_decision_quality.js))：29 個固定局面 AI 戰術品質回歸測試。
     - `Stage 11` ([`stage11_ai_behavior_analysis.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage11_ai_behavior_analysis.js))：3P／4P／5P 各 200 場多種子 AI 行為診斷統計完整性。
     - `Stage 12` ([`stage12_review_stats.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/checks/stage12_review_stats.js))：每局回顧與終局整場回顧收集器（`ReviewStats`）及結算渲染驗證。
   - **其他輔助腳本**：`npm run balance`（[`scripts/balance_report.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/scripts/balance_report.js) 診斷統計）、`npm run audit:mobile`（行動裝置多視口檢查）、`npm run bundle:context`（產生外部 AI Studio 整合檔）。
