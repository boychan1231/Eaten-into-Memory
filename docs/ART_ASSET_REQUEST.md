# 《蝕入記憶》(Eaten into Memory) 主要遊戲介面美術生成需求文件

> 本文件專為**AI 圖像生成工具／美術生成代理**撰寫，提供可直接使用的美術風格規範、色票、尺寸規格、檔名路徑與中英文 Prompt 參考。所有產出素材皆用於網頁版主遊戲介面（PixiJS v7 鐘面 + HTML/CSS HUD）。

---

## 一、整體美術風格與世界觀規範（Art Direction）

- **主題關鍵字**：暗黑歌德鐘錶（Dark Gothic Horology）、神秘星盤（Arcane Astrolabe）、古董黃銅與黑曜石（Antique Brass & Obsidian）、蝕刻記憶（Eroded Memory）。
- **質感方向**：2D 精緻數位插畫／半寫實桌遊美術，結合微弱星塵粒子、細緻金屬雕花與低飽和暗色背景，確保前景文字、數字與角色棋子清晰可讀。
- **統一核心色票（與現有介面一致）**：
  - 背景深黑藍：`#08090D` ～ `#121526`
  - 典雅暗金／黃銅（主強調、珍貴卡）：`#FFD27F` / `#C99A49`
  - 星芒靛紫（介面邊框、魔力／MP）：`#7C8CFF`
  - 危險緋紅（12 點高危、處決、受擊）：`#FF4757`
  - 時之惡金黃：`#FECA57`｜受詛者青綠：`#00D2D3`｜分針洋紅：`#F368E0`｜時針粉紫：`#FF9FF3`
- **嚴格禁用元素（Negative Constraints）**：
  - **禁止生成任何文字、羅馬數字、阿拉伯數字或浮水印**（所有數字與文字皆由程式字型 `Cinzel` / `Noto Sans TC` 動態渲染）。
  - **禁止明亮高飽和卡通色或現代科幻霓虹感**（保持神秘古董機械美學）。
  - 凡標註「透明背景」者，必須輸出 **PNG-32 透明底（Alpha Channel）**，邊緣乾淨無白邊／黑雜邊。

---

## 二、現有已存在素材（避免重複生成，風格需與其融合）

目前專案已具備以下圖片，新素材需在色調與質感上與其協調：
- 角色靈魂棋子：`assets/soul_demon.png`、`assets/soul_sin.png`、`assets/soul_scz.png`、`assets/soul_hour.png`、`assets/soul_min.png`、`assets/soul_sec.png`（及 `assets/player/` 玩家高亮版）
- 進化火花特效：`assets/fx/hit-spark-white-32.png`（256×32 白色 8 格精靈圖）

---

## 三、待生成美術素材清單（依優先度分級）

### A. 主戰場背景（優先度：高）

| 編號 | 建議檔名 | 尺寸與比例 | 格式 | 用途說明 |
| :--- | :--- | :--- | :--- | :--- |
| **BG-01** | `assets/ui/bg_table_desktop.webp` | `1920 × 1080` (16:9) | WebP / PNG | 桌機版主遊戲背景，中央偏暗以襯托鐘面 |
| **BG-02** | `assets/ui/bg_table_mobile.webp` | `1080 × 1920` (9:16) | WebP / PNG | 手機直向主遊戲背景，上下略暗便於手牌與頂部 HUD 閱讀 |

- **構圖要求**：
  - 畫面正中央保留暗色低對比圓形區域（直徑約畫面高度 65%），避免干擾中央鐘面與棋子辨識。
  - 四周角落點綴若隱若現的巨型古銅齒輪剪影、星象儀細線、漂浮微塵光點。
- **英文 Prompt 參考（BG-01）**：
  > `Dark gothic horology board game table background, deep obsidian midnight blue (#08090D to #121526), subtle antique brass clockwork gears and faint arcane astrolabe lines fading into the outer corners, calm dark low-contrast center space for a game board, floating golden dust motes, painterly 2D fantasy game UI background, no text, no numbers, no characters --ar 16:9`

---

### B. 中央鐘面底盤與外環（優先度：高）

| 編號 | 建議檔名 | 尺寸與比例 | 格式 | 用途說明 |
| :--- | :--- | :--- | :--- | :--- |
| **CLK-01** | `assets/ui/clock_face_base.png` | `1024 × 1024` (1:1) | 透明 PNG | 主鐘面底盤（黑曜石星盤質感＋微弱同心圓紋理） |
| **CLK-02** | `assets/ui/clock_outer_ring.png` | `1024 × 1024` (1:1) | 透明 PNG | 外環鏤空黃銅雕花齒輪框（正圓對稱，12 等分裝飾節點，不含數字） |
| **CLK-03** | `assets/ui/clock_center_hub.png` | `256 × 256` (1:1) | 透明 PNG | 鐘面正中央軸心徽章（金色齒輪＋寶石中心） |

- **構圖要求**：
  - 必須為**嚴格正圓形、完全居中對稱**（Top-down 正俯視視角，無透視歪斜），方便程式精準旋轉與對齊 12 個刻度。
  - 12 點鐘方向可加上一個較華麗的微紅／金色尖刺裝飾，暗喻最高危險刻度。
- **英文 Prompt 參考（CLK-01 + CLK-02）**：
  > `Top-down orthographic view of an ornate antique gothic clock face plate, strictly circular and symmetrical, dark obsidian stone surface with subtle engraved celestial rings and filigree antique brass outer bezel (#FFD27F), 12 decorative symmetrical notch ornaments around the rim, NO numbers, NO roman numerals, NO clock hands, isolated on transparent background, clean edges, 2D game UI asset --ar 1:1`

---

### C. 卡牌美術元件（優先度：高）

#### 1. 分鐘卡（手牌，顯示比例約 2:3）
遊戲中分鐘卡依數值區分低／中／高三階，建議生成 3 款卡面底框＋1 款卡背：

| 編號 | 建議檔名 | 尺寸 | 格式 | 視覺差異 |
| :--- | :--- | :--- | :--- | :--- |
| **CRD-M1** | `assets/cards/minute_frame_low.png` | `360 × 540` | PNG | 低數值（1–20）：冷銀藍金屬細框＋暗石底紋 |
| **CRD-M2** | `assets/cards/minute_frame_mid.png` | `360 × 540` | PNG | 中數值（21–40）：典雅靛紫星紋框＋微金點綴 |
| **CRD-M3** | `assets/cards/minute_frame_high.png` | `360 × 540` | PNG | 高數值（41–60）：華麗古金＋暗紅寶石邊框 |
| **CRD-MB** | `assets/cards/minute_back.png` | `360 × 540` | PNG | 暗拍蓋牌卡背：對稱沙漏與齒輪星紋 |

- **留白要求**：卡面中央 65% 區域保持深色微紋理（留給程式疊加大型 `Cinzel` 數字與下方 GP 數值），不可有雜亂高光。

#### 2. 小時卡 5 大時代底圖與珍貴卡框（比例約 2:3）

| 編號 | 建議檔名 | 尺寸 | 格式 | 時代意象 |
| :--- | :--- | :--- | :--- | :--- |
| **CRD-H1** | `assets/cards/hour_age_child.png` | `360 × 540` | PNG | **幼年**：晨光微露的發條玩具、破曉星塵、暖米金調 |
| **CRD-H2** | `assets/cards/hour_age_youth.png` | `360 × 540` | PNG | **少年**：旋轉星象儀、青翠微風與初綻羽毛、青藍調 |
| **CRD-H3** | `assets/cards/hour_age_adult.png` | `360 × 540` | PNG | **青年**：宏偉鐘樓齒輪、璀璨星河與燃燒燭火、靛紫金調 |
| **CRD-H4** | `assets/cards/hour_age_middle.png` | `360 × 540` | PNG | **中年**：黃昏古銅懷錶、落葉與微裂玻璃、琥珀暗橘調 |
| **CRD-H5** | `assets/cards/hour_age_death.png` | `360 × 540` | PNG | **死亡**：靜止的斷裂指針、黑曜石沙漏與緋紅微光、暗黑紅調 |
| **CRD-HP** | `assets/cards/hour_precious_frame.png` | `360 × 540` | 透明 PNG | **珍貴卡(★)外框**：鏤空神聖金框＋頂部星芒徽記 |
| **CRD-HL** | `assets/cards/hour_lock_overlay.png` | `360 × 540` | 透明 PNG | **受詛者永久鎖定覆蓋層**：發光青綠色符文鎖鏈纏繞卡緣 |

- **英文 Prompt 參考（CRD-H5 死亡時代）**：
  > `Dark fantasy tarot card illustration background, "Death of Time" theme, broken antique pocket watch hands frozen in obsidian dust, cracked hourglass with faint crimson embers (#FF4757), dark moody vignette center for UI number overlay, ornate gothic illustration style, no text, no numbers --ar 2:3`

---

### D. HUD 資源與狀態圖示（優先度：中）

全部需為 **透明背景 PNG**，`128 × 128`（1:1），風格統一為「古董金屬立體徽章」：

| 編號 | 建議檔名 | 用途 | 視覺描述 |
| :--- | :--- | :--- | :--- |
| **ICO-01** | `assets/ui/icon_gp_gear.png` | **GP（生命齒輪）** | 精緻古銅金色機械齒輪，中心鑲嵌微光暖白寶石 |
| **ICO-02** | `assets/ui/icon_mp_orb.png` | **MP（能量寶珠）** | 鑲嵌在銀紫金屬爪中的發光靛藍魔力結晶（`#7C8CFF`） |
| **ICO-03** | `assets/ui/icon_shield.png` | **護盾（時之惡／受詛者）** | 歌德式金屬盾徽，邊緣雕花、中央嵌青金石 |
| **ICO-04** | `assets/ui/icon_seal.png` | **封鎖異能標記** | 暗金鎖鏈纏繞的破損沙漏徽記，帶暗紅光暈 |
| **ICO-05** | `assets/ui/icon_eaten.png` | **被吞噬標記** | 裂開的黑色齒輪被暗影漩渦吞沒的圖標 |
| **ICO-06** | `assets/ui/icon_precious_star.png` | **珍貴星芒(★)** | 八芒金色星辰徽章，取代純文字星號 |

---

### E. UI 介面裝飾與彈窗元件（優先度：中）

| 編號 | 建議檔名 | 尺寸 | 格式 | 用途說明 |
| :--- | :--- | :--- | :--- | :--- |
| **UI-01** | `assets/ui/panel_corner_ornament.png` | `128 × 128` | 透明 PNG | 抽屜面板與結算彈窗的四角黃銅卷草雕花（提供左上角即可，程式鏡像翻轉其餘三角） |
| **UI-02** | `assets/ui/modal_header_divider.png` | `640 × 48` | 透明 PNG | 彈窗標題下方的細長金色星芒分隔線 |
| **UI-03** | `assets/ui/btn_primary_frame.png` | `320 × 84` | 透明 PNG | 「確認出牌／開始遊戲」主按鈕金屬質感邊框 |

---

### F. 戰鬥與事件特效精靈圖（優先度：低／進階加分）

採用與現有 `assets/fx/hit-spark-white-32.png` 相同的 **水平橫排等寬 Sprite Sheet（透明底 PNG）**，便於 PixiJS 直接切片播放：

| 編號 | 建議檔名 | 總尺寸（格數） | 用途 | 視覺描述 |
| :--- | :--- | :--- | :--- | :--- |
| **FX-01** | `assets/fx/penalty_slash.png` | `1024 × 128` (8 格，每格 128×128) | 處決／扣除 GP 受擊特效 | 緋紅與暗金交織的鐘針斬擊裂光，由點爆發後消散 |
| **FX-02** | `assets/fx/eaten_vortex.png` | `1024 × 128` (8 格，每格 128×128) | 角色被吞噬出局特效 | 黑紫暗影漩渦向內收縮並炸散出金色齒輪碎屑 |
| **FX-03** | `assets/fx/lock_flash.png` | `1024 × 128` (8 格，每格 128×128) | 受詛者鎖定珍貴卡特效 | 青綠色星環與符文鎖鏈快速收合閃光 |

---

## 四、驗收與交付檢查清單（交給生成 AI 或人工檢核）

1. **零文字檢查**：確認圖片內無任何殘留英文字母、亂碼、羅馬或阿拉伯數字。
2. **純透明通道**：標記「透明 PNG」的素材不得含棋盤格假透明或純黑底，邊緣無鋸齒與白邊。
3. **居中與對稱**：鐘面（`CLK-01`～`CLK-03`）與圖示（`ICO-01`～`ICO-06`）主體必須嚴格置中，四周保留約 8%～10% 安全邊距避免旋轉時裁切。
4. **可讀性測試**：背景圖（`BG-01/02`）與卡牌底圖（`CRD-*`）的中央區域亮度不可過高，需確保白色／金色文字疊加後對比度清晰。
5. **檔案體積控管**：背景圖建議壓縮至 `≤ 350 KB`（WebP 品質 82–88），卡牌與 UI 元件 `≤ 120 KB`，維持網頁與手機端流暢載入。
