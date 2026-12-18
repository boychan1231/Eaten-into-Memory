# 《Eaten into Memory》時間之鐘的遺忘編年史

<p align="center">
  <b>一場穿梭於齒輪與時光維度之間的策略暗拍博弈桌上遊戲</b><br>
  <sub>正式品牌名稱：<b>Eaten into Memory</b>（《蝕入記憶》）｜目前版本：<b>v1.0.0</b>（語意化版本；建置日期見遊戲設定頁 Build Ver）</sub>
</p>

---

## 🎮 線上即玩（Live Demo）

* 🔮 **現代 PixiJS 版（預設推薦）**：[https://boychan1231.github.io/Eaten-into-Memory/](https://boychan1231.github.io/Eaten-into-Memory/)
* 🔄 **經典 DOM 版（相容備援）**：[https://boychan1231.github.io/Eaten-into-Memory/classic.html](https://boychan1231.github.io/Eaten-into-Memory/classic.html)

---

## 📖 完整玩法手冊

詳細的遊戲背景、角色圖鑑、規則說明、回合步驟解析、七種模式對照與實戰博弈策略，請直接查閱專屬文件：
* 📘 **[完整遊戲背景、角色與玩法說明書 (GAME_MANUAL.md)](./docs/GAME_MANUAL.md)**
* 📄 **[玩法與規則快速手冊 (GAMEPLAY.md)](./docs/GAMEPLAY.md)**

---

## 🌟 遊戲核心特色

1. **七種對局模式**：
   * **⚔️ 3P 競速對抗**：時針、分針、秒針以完全體型態直接交鋒，13 張手牌、3 局對決。
   * **🎭 4P 狩獵**：3 名時魔幼體對 1 名時之惡，收集小時卡進化並合力狩獵，13 張手牌、4 局對決。
   * **🎭 5P 完整扮演**：3 名時魔幼體、1 名時之惡、1 名受詛者，12 張手牌、5 局對決，含進化、狩獵與珍貴卡鎖定三大特殊勝利。
   * **🪽 5P 天使陣容**：2 名時魔幼體、1 名天使、1 名時之惡、1 名受詛者；天使明牌出牌、以守護與飛翔改變處決結果。
   * **🃏 純競標 3P／4P／5P**：無角色能力與珍貴卡，純粹以分鐘卡暗拍競標小時卡與站位。
2. **雙軌視覺渲染引擎**：
   * **現代 PixiJS 渲染引擎**：星空動態鐘面、齒輪旋轉、動態光影粒子與全方位平移縮放。
   * **經典 DOM 結構**：輕量化備援渲染，保證在各種極端環境與舊型裝置上流暢運行。
3. **全面響應式行動裝置支援**：
   * 手機端原生多點觸控捏合縮放（Pinch-to-Zoom，最高達 2.6 倍）。
   * 手機底部抽屜式資訊面板（Bottom Sheet）與點選出牌操作支援。
4. **新手教學與動態引導指標**：
   * 內建智慧引導系統，動態偵測當前對局階段並標示建議操作與戰術思維。

---

## 🛠️ 技術架構

* **核心語言**：Vanilla JavaScript (ES6+), HTML5, CSS3
* **渲染技術**：Pixi.js (現代版畫布) + GSAP 動畫引擎
* **多語系支援**：繁體中文 (`zh-TW`)、英文 (`en-US`)
* **架構風格**：輕量無框架架構，零建置步驟，開箱即玩

---

*Copyright © 2026 Eaten into Memory. All rights reserved.*
