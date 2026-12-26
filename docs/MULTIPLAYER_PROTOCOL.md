# 《蝕入記憶》(Eaten into Memory) — 多人線上對戰通訊協議規格書 (WebSocket JSON Protocol)

> **版本**：`v1.1`  
> **傳輸層**：WebSocket (`ws://` 本機測試 / `wss://` Google Cloud Run 正式環境)，UTF-8 JSON 字串  
> **架構原則**：**權威伺服器（Authoritative Server）**。所有發牌、暗拍比牌、小時卡放置、角色異能、GP/MP 增減與吞噬判定均於伺服器端 [`server/game_engine.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/server/game_engine.js)（沙盒載入 [`js/core/`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/game.js)）執行；客戶端僅傳送動作意圖，並依伺服器回傳之 `state`（視野過濾快照）與 `events`（有序動畫事件）更新畫面。

---

## 1. 遊戲模式對照表

客戶端於 `START_GAME` 可指定以下模式，缺位席次將由伺服器自動以 [`js/core/ai_engine.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/core/ai_engine.js) 補齊 AI：

| `mode` 值 | 人數 | 說明 | 預設是否啟用異能 |
| :--- | :---: | :--- | :---: |
| `"5P"` | 5 人 | 5 人陣營模式（幼體時魔 ×3、時之惡、受詛者；36 張含珍貴卡小時牌庫） | 可選（預設 `true`） |
| `"5P_ANGEL"` | 5 人 | 5 人天使模式（幼體時魔 ×2、天使、時之惡、受詛者；36 張含珍貴卡小時牌庫） | 可選（預設 `true`） |
| `"4P"` | 4 人 | 4 人狩獵模式（幼體時魔 ×3、時之惡；36 張含珍貴卡小時牌庫） | 可選（預設 `true`） |
| `"3P"` | 3 人 | 3 人指針競速模式（時針、分針、秒針） | 可選（預設 `true`） |
| `"PURE_3P"` | 3 人 | 純粹模式（無異能、無 MP、無護盾，3 人） | `false` |
| `"PURE_4P"` | 4 人 | 純粹模式（無異能、無 MP、無護盾，4 人） | `false` |
| `"PURE_5P"` | 5 人 | 純粹模式（無異能、無 MP、無護盾，5 人） | `false` |

> `"4P"` 為狩獵模式，與 `"PURE_4P"` 純競標模式不同；伺服器狀態快照在 4P／5P／5P_ANGEL 會提供 `hourDeckRemainingAges` 供時代微光點顯示。

---

## 2. 客戶端上行指令 (Client → Server)

所有指令皆為 JSON 物件，必含 `type` 欄位。

### 2.1 心跳保活 `PING`
```json
{ "type": "PING" }
```

### 2.2 加入或建立房間 `JOIN_ROOM`
```json
{
  "type": "JOIN_ROOM",
  "roomId": "TEST01",
  "name": "玩家A"
}
```
* `roomId`：房號字串（大寫英數，若房間不存在則自動建立並設為房主）。
* `name`：顯示名稱（最多 20 字元）。

### 2.2.1 一鍵快速配對 `QUICK_MATCH` 與公開房查詢 `LIST_ROOMS` / `GET /rooms`
```json
{ "type": "QUICK_MATCH", "name": "玩家A" }
{ "type": "LIST_ROOMS" }
```
* `QUICK_MATCH`：伺服器自動將玩家配對至目前大廳等待中且未滿員的公開房；若無空房則自動產生 4 碼新房號開房。
* `LIST_ROOMS`：回傳 `{ "type": "ROOM_LIST", "rooms": [{ "roomId", "hostName", "playerCount", "maxPlayers" }] }`。
* HTTP `GET /rooms`（含 CORS）：供客戶端一打開大廳時背景喚醒休眠中的 Cloud Run 並預先讀取公開房間清單。

### 2.3 恢復原房間席位 `RESUME_ROOM`

斷線後 60 秒內，客戶端可使用伺服器簽發的 Resume Token 恢復原席位：

```json
{
  "type": "RESUME_ROOM",
  "roomId": "TEST01",
  "token": "伺服器簽發的高強度隨機憑證"
}
```

- Resume Token 僅在原房間及斷線寬限期內有效。
- 伺服器只保存 Token 的 SHA-256 雜湊，不保存明文。
- 恢復成功後回傳 `RESUMED`，並輪替新 Token；舊 Token 即刻失效。
- 恢復期間 AI 暫時接管原席位；已由 AI 完成的遊戲動作不回滾，真人只接手當下尚未完成的後續操作。
- 逾時或 Token 無效時回傳 `RESUME_FAILED`，客戶端可改以 `JOIN_ROOM` 加入新席位。

### 2.4 開始對局 `START_GAME`
僅限房主於大廳狀態發起（非房主送出將回傳 `ERROR` 代碼 `NOT_HOST`），缺人自動補 AI：
```json
{
  "type": "START_GAME",
  "mode": "5P",
  "enableAbilities": true,
  "aiDifficulty": "normal",
  "seed": 20261127
}
```
* `mode`：`"5P"` | `"5P_ANGEL"` | `"3P"` | `"4P"` | `"PURE_3P"` | `"PURE_4P"` | `"PURE_5P"`（預設 `"5P"`）。
* `enableAbilities`：`boolean`（`PURE_*` 強制 `false`）。
* `aiDifficulty`：`"normal"` | `"easy"`（預設 `"normal"`）。
* `seed`：選填整數隨機種子（供測試重現）。

### 2.4.1 離開房間 `LEAVE_ROOM` 與快捷表情 `SEND_EMOTE`
```json
{ "type": "LEAVE_ROOM" }
{ "type": "SEND_EMOTE", "emoteId": "smile" }
```
* `LEAVE_ROOM`：立即離開目前房間（對局中改由 AI 接管），伺服器回傳 `{ "type": "LEFT_ROOM" }`；房主離房時自動移交下一位在線成員。
* `SEND_EMOTE`：僅允許 8 種表情識別碼（`smile`、`smirk`、`shock`、`think`、`thumbsup`、`plead`、`evil`、`hurry`），單一連線冷卻 `1200ms`，伺服器向全房廣播 `EMOTE_BROADCAST`（含 `playerId`、`seatId`、`senderName`、`emoteId`、`sentAt`）。

### 2.5 打出分鐘卡暗拍 `PLAY_MINUTE_CARD`
普通出牌（單張）：
```json
{
  "type": "PLAY_MINUTE_CARD",
  "value": 45
}
```
天使階段 1A 出牌（`5P_ANGEL` 且天使存活時，天使須先於其餘玩家出牌；秒針覺醒且未遭封鎖時可附帶 `angelSecretBid: true` 消耗 1 MP 改以暗標出牌，不公開點數）：
```json
{
  "type": "PLAY_MINUTE_CARD",
  "value": 45,
  "angelSecretBid": true
}
```
秒針專屬雙牌暗拍（消耗 MP 蓋放 2 張，開牌後再二選一）：
```json
{
  "type": "PLAY_MINUTE_CARD",
  "values": [24, 53],
  "useSecondHand": true
}
```

### 2.6 挑選小時卡 `PICK_HOUR_CARD`
當 `state.pendingAction.type === "PICK_HOUR_CARD"` 且目標為本人時送出：
```json
{
  "type": "PICK_HOUR_CARD",
  "cardIndex": 0
}
```
* `cardIndex`：對應 `state.currentDrawnHourCards` 陣列索引（`0` 或 `1`）。

### 2.7 發動主動異能 / 階段確認 `USE_ABILITY`
```json
{
  "type": "USE_ABILITY",
  "ability": "MINUTE_HAND_MOVE",
  "choice": "cw"
}
```
支援的 `ability` 類型：
| `ability` | 觸發時機 | 參數 |
| :--- | :--- | :--- |
| `"SIN_PRE_ROUND_DISCARD"` | 4P 時之惡局初棄牌（`pendingAction.type === "SIN_PRE_ROUND_DISCARD"`） | `choice: "min" \| "max"` |
| `"SECOND_HAND_FINAL"` | 秒針翻牌後二選一 | `value: number`（二選一的分鐘卡點數） |
| `"MINUTE_HAND_MOVE"` | 分針取得小時卡後 | `choice: "cw" \| "ccw" \| "skip"` |
| `"CURSED_PROTECT"` | 受詛者珍貴格遠距護盾守護（`pendingAction.type === "CURSED_PROTECT"`） | `targetId: string \| "skip"`（欲守護之目標 `seatId`，或 `"skip"` 放棄） |
| `"CURSED_SHIELD_UP"` | 受詛者出牌前（消耗 3 MP 補盾 `+2`） | 無額外參數 |
| `"SET_TARGET_ROLE"` | 未進化幼體時魔指定目標進化身份 | `role: "時針" \| "分針" \| "秒針"` |
| `"HOUR_HAND_BOTTOM"` | 時針或時針覺醒天使出牌前（將牌庫頂張放底） | 無額外參數 |
| `"HOUR_HAND_SWAP_TOP"` | 時針出牌前（消耗 3 MP 將腳下未鎖定小時卡與牌庫頂牌交換並移至新刻度，每回合限 1 次） | 無額外參數 |
| `"SIN_SEAL"` | 時之惡出牌前（封印本回合全場異能） | 無額外參數 |
| `"SIN_TARGETING"` | 時之惡出牌前（切換處決規則為惡之牽引） | 無額外參數 |
| `"ANGEL_PROTECT"` | 天使階段 5.2 同格守護（`pendingAction.type === "ANGEL_PROTECT"`） | `targetId: string \| "skip"`（欲守護之同格角色 `seatId`，或 `"skip"` 放棄） |
| `"ANGEL_FLIGHT"` | 天使階段 5.5 飛翔（`pendingAction.type === "ANGEL_FLIGHT"`） | `targetPos: number \| "skip"`（目標鐘面刻度 `1..12`，或 `"skip"` 放棄） |

### 2.8 推進下一回合 / 下一局投票 `NEXT_ROUND`

當 `state.pendingAction.type === "NEXT_ROUND"` 時，目前在線且仍控制真人席位的玩家可以投票：

```json
{ "type": "NEXT_ROUND" }
```

撤回自己的票：

```json
{ "type": "NEXT_ROUND", "withdraw": true }
```

- 採簡單多數決，門檻為 `floor(合資格在線真人數 / 2) + 1`。
- AI 不具投票資格；斷線席位在恢復寬限期內由 AI 接管，該席位不列入投票人數。
- 每位合資格玩家每個推進階段最多一票，可撤回後重新投票。
- 票數與個人投票狀態由伺服器透過 `GAME_STATE.state.nextRoundVote` 同步：`{ eligible, votes, required, votedByMe }`。
- 只有伺服器判定票數達標後才會推進；推進成功即清空該階段票數。

---

## 3. 伺服器下行封包 (Server → Client)

### 3.1 基礎連線封包
* `WELCOME`：`{ "type": "WELCOME", "playerId": "P_xxx" }`
* `RESUMED`：恢復成功，包含 `roomId`、新 `playerId`、原 `seatId`、`name`、`isHost` 及輪替後的 `resumeToken`。
* `RESUME_FAILED`：恢復失敗，包含錯誤代碼及訊息；客戶端可改用 `JOIN_ROOM`。
* `JOINED`：新增 `resumeToken` 欄位，客戶端應安全保存以供斷線恢復。
* `GAME_STATE.state.nextRoundVote`：包含 `eligible`、`votes`、`required`、`votedByMe`。
* `JOINED`：`{ "type": "JOINED", "roomId": "TEST01", "playerId": "P_xxx", "name": "玩家A", "isHost": true }`
* `PONG`：`{ "type": "PONG", "serverTime": 1700000000000 }`
* `ERROR`：`{ "type": "ERROR", "code": "INVALID_ACTION", "message": "錯誤說明" }`

### 3.2 房間與對局狀態同步 `GAME_STATE`（視野過濾快照）
每次動作或狀態變更時，伺服器會針對**每位連線玩家單獨產生**過濾後的 `state` 快照，並附帶本次變更產生的有序 `events` 陣列：

```json
{
  "type": "GAME_STATE",
  "state": {
    "roomId": "TEST01",
    "status": "playing",
    "gameMode": "5P",
    "enableAbilities": true,
    "gameRound": 1,
    "totalGameRounds": 5,
    "roundMarker": 3,
    "phase": "minute",
    "abilityMarker": false,
    "sinTargetingMode": "default",
    "hourDeckCount": 30,
    "currentDrawnHourCards": [
      { "number": 4, "ageGroup": "幼年", "isPrecious": true },
      { "number": 9, "ageGroup": "中年", "isPrecious": false }
    ],
    "clockFace": [
      { "position": 1, "cards": [] },
      { "position": 4, "cards": [{ "number": 4, "ageGroup": "少年", "isPrecious": false, "isLocked": false }] }
    ],
    "mySeatId": "SM_1",
    "pendingAction": {
      "type": "PLAY_MINUTE_CARD",
      "waitingSeatIds": ["SM_1", "SM_2"]
    },
    "players": [
      {
        "seatId": "SM_1",
        "controllerId": "P_xxx",
        "name": "玩家A",
        "isAI": false,
        "type": "時魔",
        "roleCard": "時針",
        "gearCards": 6,
        "mana": 3,
        "score": 0,
        "currentClockPosition": 4,
        "isEjected": false,
        "hasPlayedMinute": false,
        "handCount": 5,
        "hand": [
          { "value": 12, "gear": 0.5 },
          { "value": 27, "gear": 1 },
          { "value": 38, "gear": 0.5 },
          { "value": 45, "gear": 0.5 },
          { "value": 59, "gear": 0 }
        ],
        "secondHandPendingCards": null
      },
      {
        "seatId": "SM_2",
        "controllerId": "P_yyy",
        "name": "玩家B",
        "isAI": false,
        "type": "時魔",
        "roleCard": "分針",
        "gearCards": 6,
        "mana": 3,
        "score": 0,
        "currentClockPosition": 7,
        "isEjected": false,
        "hasPlayedMinute": true,
        "handCount": 4,
        "hand": null,
        "secondHandPendingCards": null
      }
    ],
    "gameEnded": false,
    "winnerSummary": null
  },
  "events": []
}
```

#### 視野過濾安全規則（Fog of War）
1. **本人（`seatId === mySeatId`）**：收到完整的 `hand` 與 `secondHandPendingCards`。
2. **其他玩家（`seatId !== mySeatId`）**：`hand` 與 `secondHandPendingCards` 一律為 `null`，僅提供 `handCount` 與 `hasPlayedMinute`。
3. **暗拍期間**：已蓋牌玩家的點數不會出現在任何人的 `state` 中，直到全員完成蓋牌才透過 `REVEAL_BIDS` 事件公開。
4. **天使明牌／暗標與預知牌庫頂牌**：
   - `state.angelRevealedBid`：天使於階段 1A 以明牌出牌時同步給全房（`{ playerId, name, value }`）；若秒針覺醒天使選擇暗標（`angelSecretBid: true`），此欄位恆為 `null`，確保暗標零洩漏。
   - `state.waitingAngelHumanBidFirst`：為 `true` 時代表正處於階段 1A，僅等待人類天使出牌。
   - `state.hourDeckTop`：僅對未遭能力封鎖之時針或時針覺醒天使本人回傳牌庫頂牌物件，其餘玩家一律為 `null`。
   - 玩家物件另同步 `roundStartGearCards`、`deductedGearCount`、`angelAwakening`、`hourHandSwapUsed`；`pendingAction.type` 新增 `"ANGEL_PROTECT"`（附 `angelProtectTargets`）與 `"ANGEL_FLIGHT"`（附 `angelFlightTargets`）。

---

## 4. 有序演出事件佇列 (`events`)

客戶端（前端客戶端 `EffectQueue`／事件處理器）收到 `GAME_STATE` 封包後，應依序 `await` 播放 `events` 陣列中的每個演出事件，最後對齊最新 `state` 快照：

| `event.type` | 觸發時機 | 欄位範例 |
| :--- | :--- | :--- |
| `ROUND_STARTED` | 新回合開始並翻出小時卡 | `{ "type": "ROUND_STARTED", "gameRound": 1, "roundMarker": 3, "drawnHourCards": [...] }` |
| `ANGEL_OPEN_BID` | 天使於階段 1A 完成明牌出牌（暗標時不送出） | `{ "type": "ANGEL_OPEN_BID", "seatId": "ANGEL", "name": "天使", "value": 42 }` |
| `PLAYER_BID_LOCKED` | 某玩家完成暗拍蓋牌（隱藏點數） | `{ "type": "PLAYER_BID_LOCKED", "seatId": "SM_2", "name": "玩家B" }` |
| `REVEAL_BIDS` | 全員蓋牌完畢，公開比牌結果 | `{ "type": "REVEAL_BIDS", "round": 3, "bids": [{ "seatId": "SM_1", "name": "玩家A", "value": 59 }, ...] }` |
| `MOVE_TOKEN` | 玩家選取小時卡或異能移動至鐘面刻度 | `{ "type": "MOVE_TOKEN", "seatId": "SM_1", "from": 4, "to": 9, "hourCard": { "number": 9, "isPrecious": false } }` |
| `ABILITY_USED` | 玩家或 AI 發動角色異能 | `{ "type": "ABILITY_USED", "seatId": "SM_2", "ability": "MINUTE_HAND_MOVE", "detail": "cw" }` |
| `UPDATE_GP_MP` | 玩家 GP 或 MP 數值發生變化 | `{ "type": "UPDATE_GP_MP", "seatId": "SM_1", "gearDelta": -1, "manaDelta": 0, "gearCards": 5, "mana": 3 }` |
| `EATEN` | 玩家 GP 扣至負數（`-1`）或條件觸發遭到吞噬 | `{ "type": "EATEN", "seatId": "SM_Y", "name": "時魔幼體" }` |
| `ROUND_ENDED` | 本局結束，進入跨局分數結算 | `{ "type": "ROUND_ENDED", "gameRound": 1, "scores": [{ "seatId": "SM_1", "score": 6 }, ...] }` |
| `GAME_OVER` | 全場對局終結 | `{ "type": "GAME_OVER", "winners": ["SM_1"], "scores": [...] }` |


---

## 5. 連線安全與資源限制（v1.1）

伺服器端強制執行以下限制，客戶端不得假設可以繞過：

| 項目 | 限制 |
| :--- | :--- |
| WebSocket 封包 | 單封最多 16 KB |
| 訊息頻率 | 每條連線每 10 秒最多 40 個訊息 |
| 同時連線 | 最多 500 條 |
| 房間數量 | 最多 100 間 |
| 每房席位 | 最多 5 席（包含暫時斷線保留席位） |
| 房號格式 | 4 至 8 位英數字，伺服器統一轉為大寫 |
| 玩家名稱 | 必須非空白，最多 20 字元 |
| 斷線恢復 | 60 秒；逾時後席位由 AI 持續接管，不再接受舊 Token |

伺服器另以 WebSocket Ping/Pong 檢查連線存活。Resume Token 由密碼學安全隨機來源產生，伺服器只儲存 SHA-256 雜湊；成功恢復後必須輪替憑證。

---

## 6. 第三階段開發前同步邊界摘要（Phase 2.5 基線）

1. **已確立之隔離邊界**：
   - 單機專用計時器與功能（`AutoNextRoundTimer` 三排程與快進、`HumanTurnTimeoutGuard`、`save_code.js`、`ui_modals.js` 離頁倒數暫停）一律顯式排除 `gameState.isOnlineMatch === true`。
   - 客戶端 [`ui_online_lobby.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/js/ui/ui_online_lobby.js) 在 `disconnect()` 離開線上對局時會清除 `window.__HUMAN_PLAYER_ID_OVERRIDE`，避免舊席位 ID 殘留影響單機模式。
   - 伺服器 [`server/game_engine.js`](file:///home/antigravity/boychan1231/Eaten-into-Memory/server/game_engine.js) 僅載入 7 支 `js/core/*`（尚未載入 `review_stats.js`），並以 `_runWithDiff()` + `_flushTimers()` 單次同步結算後輸出過濾快照。
2. **留待第三階段設計與實作的 3 項核心同步目標**：
   - **快照與事件播放時序**：導入 `stateVersion` 序號，分離「比牌動畫前狀態」與終態快照覆蓋時機，補齊 `MOVE_TOKEN`／`UPDATE_GP_MP`／`ROUND_STARTED` 有序重放與局末 `lastRoundSummary` 快照同步（`showRoundReadyModal`）。
   - **權威逾時與觀戰投票政策**：於伺服器端實作回合操作逾時（含 `turnDeadlineAt` 下行與 AI 代決），並重新界定已遭吞噬在線真人於 `NEXT_ROUND` 多數決投票中的資格（`eligible`）。
   - **對局中自動重連與冪等指令**：補齊對局中斷線後的指數退避自動 `RESUME_ROOM`、上行指令 `actionId` 去重，以及重連後動畫與狀態對齊。
