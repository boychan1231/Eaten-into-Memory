// modern_board.js
// 現代化星芒機械鐘面渲染層（PixiJS v7）
// 結合階段三的精密咬合齒輪群、微擺暗金鐘擺、十二星芒陣、羅馬時辰環與平滑棋子動畫
(function () {
    const D = 640;                       // 設計座標系 640x640，等比縮放
    const CX = 320, CY = 320, R = 222;   // 鐘面中心與時辰環半徑
    const TOKEN_R = R - 58;              // 棋子所在的內圈半徑
    const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

    const PAL = {
        glow: 0x7c8cff,
        gold: 0xffd27f,
        goldBright: 0xffeaa7,
        semGold: 0xc9a24b,
        semGoldBright: 0xf2cf7e,
        semCrimson: 0xe11d48,
        semCyan: 0x22d3ee,
        semViolet: 0xa78bfa,
        semVioletSilver: 0xddd6fe,
        text: 0xf1f2f6,
        dim: 0x8a90b8,
        danger: 0xff4757,
        orange: 0xff9f43,
        shell: 0x050609,
        darkHub: 0x030306,
        cardLight: 0xeef1f8,
        cardGold: 0xffd27f
    };

    const FONT_CINZEL = '"Cinzel-VariableFont", "Cinzel Variable", "Cinzel", "Cinzel Decorative", serif';
    const FONT_CLOCK = '"Cinzel-VariableFont", "Cinzel Variable", "Cinzel", "Noto Sans TC", serif';
    const FONT_UI = '"Noto Sans TC", Inter, "Microsoft JhengHei", sans-serif';
    const FONT_ROMAN = FONT_CINZEL;

    const hexOf = (key, fallback = 0xffffff) => {
        const s = (window.UI_CONFIG && window.UI_CONFIG.ROLE_COLORS || {})[key];
        return s ? parseInt(s.slice(1), 16) : fallback;
    };
    // 角色顏色鍵：幼體時魔歸到「時魔」，進化後用「時針/分針/秒針」
    const tokenKey = p => (p.type === '時魔' && !String(p.roleCard).includes('幼')) ? p.roleCard : p.type;
    const labelOf = p => p.type === '時之惡' ? '惡'
        : p.type === '受詛者' ? '詛'
        : (String(p.roleCard).includes('幼') ? '幼' : String(p.roleCard).charAt(0));

    // 棋子標籤顯示名稱：玩家顯示「我」，其他角色顯示完整身分（時魔、時之惡、受詛者、時針、分針、秒針）
    const roleDisplayNameOf = (p, isHuman) => {
        if (isHuman) return '我';
        if (p.type === 'pure') return p.name || '對手';
        if (p.type === '時之惡') return '時之惡';
        if (p.type === '受詛者') return '受詛者';
        if (p.roleCard === '時針') return '時針';
        if (p.roleCard === '分針') return '分針';
        if (p.roleCard === '秒針') return '秒針';
        if (p.type === '時魔' || String(p.roleCard).includes('幼') || String(p.roleCard).includes('時魔')) return '時魔';
        return p.roleCard || p.type || '時魔';
    };

    const Board = {
        app: null,
        stage: null,
        L: {},
        lineG: null,
        tokens: new Map(),
        pulses: [],
        sinPairs: [],
        gears: [],
        dusts: [],
        pendulumArm: null,
        hands: null,
        targetHandAngle: 0,
        targetHourAngle: 0,
        gearBoost: 1,
        lastRoundKey: '',
        t: 0,
        textures: {},
        fxFrames: {},
        texturesLoaded: false,

        // ---------- 鐘面視角自由拖拉平移 (Pan / Drag) 與動態滾輪縮放 ----------
        pan: {
            x: 0,
            y: 0,
            targetX: 0,
            targetY: 0,
            zoom: 1.0,
            targetZoom: 1.0,
            minZoom: 0.75,
            maxZoom: 2.6,
            isDragging: false,
            startX: 0,
            startY: 0,
            startPanX: 0,
            startPanY: 0,
            hasMoved: false,
            movedCooldown: 0
        },

        zoomBy(factor) {
            const next = Math.min(this.pan.maxZoom, Math.max(this.pan.minZoom, (this.pan.targetZoom || 1.0) * factor));
            this.pan.targetZoom = next;
            this.updateRecenterBtn();
        },

        recenter() {
            this.pan.targetX = 0;
            this.pan.targetY = 0;
            this.pan.targetZoom = 1.0;
            this.updateRecenterBtn();
        },

        updateRecenterBtn() {
            const btn = document.getElementById('clock-recenter-btn');
            if (!btn) return;
            const isOffset = Math.hypot(this.pan.targetX, this.pan.targetY) > 18 || Math.abs((this.pan.targetZoom || 1.0) - 1.0) > 0.05;
            btn.classList.toggle('is-active', isOffset);
        },

        isPanActive() {
            return this.pan.isDragging || (this.pan.hasMoved && Date.now() < this.pan.movedCooldown);
        },

        getClockCenter() {
            if (!this.app || !this.app.view) {
                return { x: window.innerWidth / 2, y: window.innerHeight / 2, radius: 360 };
            }
            const rect = this.app.view.getBoundingClientRect();
            const isMobile = (this.app.screen.width <= 768 || this.app.screen.width < this.app.screen.height);
            const baseDiameter = isMobile
                ? Math.min(this.app.screen.width * 0.96, this.app.screen.height * 0.62)
                : Math.min(920, this.app.screen.height * 0.94, this.app.screen.width * 0.92);
            const targetDiameter = baseDiameter * (isMobile ? 1.28 : 1.38);
            const s = (targetDiameter / D) * (this.pan.zoom || 1.0);
            const cx = rect.left + (this.app.screen.width) / 2 + this.pan.x;
            const cy = rect.top + (this.app.screen.height) / 2 + this.pan.y - (isMobile ? 16 : 0);
            return { x: cx, y: cy, radius: (D * s) / 2 };
        },

        isInsideClock(clientX, clientY) {
            const c = this.getClockCenter();
            return Math.hypot(clientX - c.x, clientY - c.y) <= c.radius;
        },

        bindPanEvents(host) {
            const activePointers = new Map();
            let initialPinchDist = 0;
            let pinchStartZoom = 1.0;

            host.addEventListener('pointerdown', (e) => {
                // 僅接受主要點擊（滑鼠左鍵或觸控）
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                // 若正在拖出手牌（避免衝突），不平移鐘面
                if (window.isDraggingCard) return;

                activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

                if (activePointers.size === 1) {
                    this.pan.isPotentialPan = true;
                    this.pan.isDragging = false;
                    this.pan.startX = e.clientX;
                    this.pan.startY = e.clientY;
                    this.pan.startPanX = this.pan.targetX;
                    this.pan.startPanY = this.pan.targetY;
                    this.pan.hasMoved = false;
                } else if (activePointers.size === 2) {
                    // 雙指觸控進入縮放模式 (Pinch-to-zoom)
                    const [p1, p2] = Array.from(activePointers.values());
                    initialPinchDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
                    pinchStartZoom = this.pan.targetZoom || 1.0;
                    this.pan.isPotentialPan = false;
                    this.pan.isDragging = false;
                }
            });

            host.addEventListener('pointermove', (e) => {
                if (!activePointers.has(e.pointerId)) return;
                activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

                // 雙指捏合縮放 (Pinch-to-zoom)
                if (activePointers.size === 2 && initialPinchDist > 5) {
                    const [p1, p2] = Array.from(activePointers.values());
                    const currDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
                    const scale = currDist / initialPinchDist;
                    const nextZoom = Math.min(this.pan.maxZoom, Math.max(this.pan.minZoom, pinchStartZoom * scale));
                    this.pan.targetZoom = nextZoom;
                    this.pan.hasMoved = true;
                    this.updateRecenterBtn();
                    return;
                }

                if (activePointers.size === 1 && this.pan.isPotentialPan) {
                    const dx = e.clientX - this.pan.startX;
                    const dy = e.clientY - this.pan.startY;
                    const dist = Math.hypot(dx, dy);

                    // 位移超過 8px 才認定為拖曳鐘面
                    if (dist > 8) {
                        if (!this.pan.isDragging) {
                            this.pan.isDragging = true;
                            this.pan.hasMoved = true;
                            host.classList.add('is-panning');
                            try { host.setPointerCapture(e.pointerId); } catch (_) {}
                        }

                        // 平移邊界限制：允許鐘面最多移動至視野 85%
                        const maxPanX = Math.max(300, (this.app?.screen?.width || 800) * 0.85);
                        const maxPanY = Math.max(300, (this.app?.screen?.height || 800) * 0.85);

                        this.pan.targetX = Math.max(-maxPanX, Math.min(maxPanX, this.pan.startPanX + dx));
                        this.pan.targetY = Math.max(-maxPanY, Math.min(maxPanY, this.pan.startPanY + dy));
                    }
                }
            });

            const onPanEnd = (e) => {
                activePointers.delete(e.pointerId);
                if (activePointers.size < 2) {
                    initialPinchDist = 0;
                }
                if (activePointers.size === 0) {
                    if (this.pan.isDragging) {
                        this.pan.isDragging = false;
                        host.classList.remove('is-panning');
                        try { host.releasePointerCapture(e.pointerId); } catch (_) {}
                        this.pan.movedCooldown = Date.now() + 80;
                        this.updateRecenterBtn();
                    }
                    this.pan.isPotentialPan = false;
                    setTimeout(() => {
                        this.pan.hasMoved = false;
                    }, 50);
                }
            };

            host.addEventListener('pointerup', onPanEnd);
            host.addEventListener('pointercancel', onPanEnd);

            // 滑鼠滾輪平滑縮放鐘面
            host.addEventListener('wheel', (e) => {
                e.preventDefault();
                const factor = e.deltaY < 0 ? 1.10 : 0.90;
                this.zoomBy(factor);
            }, { passive: false });

            // 雙擊空白處平滑置中鐘面與重設縮放
            host.addEventListener('dblclick', (e) => {
                e.preventDefault();
                this.recenter();
            });

            // 綁定縮放與置中按鈕
            const zoomInBtn = document.getElementById('clock-zoom-in-btn');
            if (zoomInBtn && !zoomInBtn._bound) {
                zoomInBtn._bound = true;
                zoomInBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    this.zoomBy(1.22);
                });
            }
            const zoomOutBtn = document.getElementById('clock-zoom-out-btn');
            if (zoomOutBtn && !zoomOutBtn._bound) {
                zoomOutBtn._bound = true;
                zoomOutBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    this.zoomBy(0.82);
                });
            }
            const recenterBtn = document.getElementById('clock-recenter-btn');
            if (recenterBtn && !recenterBtn._bound) {
                recenterBtn._bound = true;
                recenterBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    this.recenter();
                });
            }
        },

        // ---------- 載入各角色靈魂圖案貼圖 ----------
        async loadTextures() {
            const map = {
                // NPC 角色靈魂圖案
                'demon': 'assets/soul_demon.png',
                'sin': 'assets/soul_sin.png',
                'scz': 'assets/soul_scz.png',
                'hour': 'assets/soul_hour.png',
                'min': 'assets/soul_min.png',
                'sec': 'assets/soul_sec.png',
                // 玩家專屬靈魂圖案
                'p_demon': 'assets/player/p_soul_demon.png',
                'p_sin': 'assets/player/P_soul_sin.png',
                'p_scz': 'assets/player/p_soul_scz.png',
                'p_hour': 'assets/player/p_soul_hour.png',
                'p_min': 'assets/player/p_soul_min.png',
                'p_sec': 'assets/player/p_soul_sec.png'
            };

            const base64Map = window.ROLE_SOUL_BASE64 || {};

            const entries = Object.entries(map);

            // 零延遲三重保證：優先使用內嵌 Base64 DataURI 直接同步建立 Texture，徹底免除本機跨域或延遲問題
            await Promise.all(entries.map(([k, path]) => {
                return new Promise(resolve => {
                    const src = base64Map[k] || path;
                    if (window.PIXI && PIXI.Texture && typeof PIXI.Texture.from === 'function') {
                        try {
                            const tex = PIXI.Texture.from(src);
                            if (tex) {
                                this.textures[k] = tex;
                                resolve();
                                return;
                            }
                        } catch (_) {}
                    }
                    if (typeof Image !== 'undefined') {
                        const img = new Image();
                        img.crossOrigin = 'anonymous';
                        img.onload = () => {
                            try {
                                if (window.PIXI && PIXI.Texture && typeof PIXI.Texture.from === 'function') {
                                    this.textures[k] = PIXI.Texture.from(img);
                                }
                            } catch (_) {}
                            resolve();
                        };
                        img.onerror = () => {
                            // 若圖片載入失敗（例如尚未放置資產），安全跳過以純色/文字退回顯示
                            resolve();
                        };
                        try {
                            img.src = src;
                        } catch (_) {
                            resolve();
                        }
                    } else {
                        resolve();
                    }
                });
            }));

            this.loadHitSparkFrames();
            this.texturesLoaded = true;
            // 貼圖就緒後強制重新建立所有棋子精靈節點，無縫替換為角色圖形
            if (window.globalGameState) {
                const humanId = (window.getEffectiveHumanPlayerId && window.getEffectiveHumanPlayerId()) || 'SM_1';
                this.syncTokens(window.globalGameState, humanId, true);
            }
        },

        loadHitSparkFrames() {
            if (!window.PIXI || !PIXI.BaseTexture || !PIXI.Texture || !PIXI.Rectangle) return;
            if (this.fxFrames.hitSpark && this.fxFrames.hitSpark.length === 7) return;
            try {
                const baseTex = PIXI.BaseTexture.from('assets/fx/hit-spark-white-32.png');
                const sliceFrames = () => {
                    if (this.fxFrames.hitSpark && this.fxFrames.hitSpark.length === 7) return;
                    const frameSize = 32;
                    const frameCount = 7;
                    if ((baseTex.width || 0) < frameSize * frameCount || (baseTex.height || 0) < frameSize) return;
                    const frames = [];
                    for (let i = 0; i < frameCount; i++) {
                        frames.push(new PIXI.Texture(baseTex, new PIXI.Rectangle(i * frameSize, 0, frameSize, frameSize)));
                    }
                    this.fxFrames.hitSpark = frames;
                };
                if (baseTex.valid) {
                    sliceFrames();
                } else {
                    baseTex.once('loaded', sliceFrames);
                }
            } catch (_) {}
        },

        // ---------- 初始化 ----------
        init(host) {
            if (this.app || !window.PIXI) return;
            this.app = new PIXI.Application({
                resizeTo: host,
                backgroundAlpha: 0,
                antialias: true,
                resolution: Math.min(window.devicePixelRatio || 1, 2),
                autoDensity: true
            });
            host.appendChild(this.app.view);

            this.stage = new PIXI.Container();
            this.app.stage.addChild(this.stage);

            // 分層架構：背景柔光 -> 星塵 -> 咬合齒輪群 -> 背景鐘擺 -> 星芒鐘面與指針 -> 牽引線 -> 12時辰格 -> 中央核心 -> 玩家棋子
            ['bg', 'dust', 'gears', 'pendulum', 'rings', 'hands', 'lines', 'spots', 'center', 'tokens'].forEach(k => {
                this.L[k] = new PIXI.Container();
                this.stage.addChild(this.L[k]);
            });
            this.L.tokens.sortableChildren = true;

            this.lineG = new PIXI.Graphics();
            this.L.lines.addChild(this.lineG);

            this.loadTextures();
            this.buildAmbientAndDust();
            this.buildClockworkGears();
            this.buildBackgroundPendulum();
            this.buildAstralClockRings();
            this.buildClockHands();

            // 鐘面自由拖拉平移視角綁定
            this.bindPanEvents(host);

            const recenterBtn = document.getElementById('clock-recenter-btn');
            if (recenterBtn && !recenterBtn._bound) {
                recenterBtn._bound = true;
                recenterBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.recenter();
                });
            }
            const zoomInBtn = document.getElementById('clock-zoom-in-btn');
            if (zoomInBtn && !zoomInBtn._bound) {
                zoomInBtn._bound = true;
                zoomInBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.zoomBy(1.22);
                });
            }
            const zoomOutBtn = document.getElementById('clock-zoom-out-btn');
            if (zoomOutBtn && !zoomOutBtn._bound) {
                zoomOutBtn._bound = true;
                zoomOutBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.zoomBy(0.82);
                });
            }

            this.host = host;
            if (window.ResizeObserver) {
                this._ro = new ResizeObserver(() => {
                    this.syncRendererSize();
                });
                this._ro.observe(host);
            }
            this.app.ticker.add(dt => this.onTick(dt));
        },

        // ---------- 1. 背景微光與微塵（與純黑網頁背景無縫融合） ----------
        syncRendererSize() {
            if (!this.app || !this.host) return;
            const hw = Math.round(this.host.clientWidth);
            const hh = Math.round(this.host.clientHeight);
            if (hw > 0 && hh > 0 && (hw !== this.app.screen.width || hh !== this.app.screen.height)) {
                this.app.renderer.resize(hw, hh);
            }
        },

        buildAmbientAndDust() {
            const g = new PIXI.Graphics();
            for (let i = 8; i >= 1; i--) {
                const rad = i * 28;
                g.beginFill(PAL.gold, 0.0035 * (9 - i)).drawCircle(CX, CY, rad * 0.7).endFill();
            }
            this.L.bg.addChild(g);

            this.dusts = [];
            for (let i = 0; i < 28; i++) {
                const p = new PIXI.Graphics();
                const col = i % 3 === 0 ? PAL.gold : PAL.glow;
                p.beginFill(col, 0.3 + Math.random() * 0.4).drawCircle(0, 0, 1 + Math.random() * 1.6).endFill();
                const angle = Math.random() * Math.PI * 2;
                const dist = 50 + Math.random() * 250;
                p.position.set(CX + Math.cos(angle) * dist, CY + Math.sin(angle) * dist);
                this.L.dust.addChild(p);
                this.dusts.push({
                    node: p,
                    angle,
                    dist,
                    speed: (0.0015 + Math.random() * 0.0025) * (i % 2 === 0 ? 1 : -1),
                    phase: Math.random() * Math.PI * 2
                });
            }
        },

        // ---------- 2. 階段三同款：精密咬合機械齒輪群（直接就緒並動態運轉） ----------
        drawGearGraphic(g, outerR, teeth, innerR, spokes, color, fillAlpha = 0.1) {
            const rootR = outerR - Math.max(4.5, outerR * 0.1);
            const step = (Math.PI * 2) / teeth;

            g.lineStyle(1.5, color, 0.65);
            g.beginFill(PAL.darkHub, fillAlpha + 0.45);
            for (let i = 0; i < teeth; i++) {
                const a0 = i * step;
                const a1 = a0 + step * 0.18;
                const a2 = a0 + step * 0.32;
                const a3 = a0 + step * 0.68;
                const a4 = a0 + step * 0.82;

                const x0 = Math.cos(a0) * rootR, y0 = Math.sin(a0) * rootR;
                const x1 = Math.cos(a1) * rootR, y1 = Math.sin(a1) * rootR;
                const x2 = Math.cos(a2) * outerR, y2 = Math.sin(a2) * outerR;
                const x3 = Math.cos(a3) * outerR, y3 = Math.sin(a3) * outerR;
                const x4 = Math.cos(a4) * rootR, y4 = Math.sin(a4) * rootR;

                if (i === 0) g.moveTo(x0, y0);
                else g.lineTo(x0, y0);
                g.lineTo(x1, y1);
                g.lineTo(x2, y2);
                g.lineTo(x3, y3);
                g.lineTo(x4, y4);
            }
            g.closePath();
            g.endFill();

            // 內環與輪輻
            g.lineStyle(1.2, color, 0.45).drawCircle(0, 0, rootR * 0.84);
            g.lineStyle(1, color, 0.35).beginFill(PAL.darkHub, 0.5).drawCircle(0, 0, innerR).endFill();

            if (spokes > 0) {
                g.lineStyle(1.8, color, 0.4);
                for (let s = 0; s < spokes; s++) {
                    const sa = (s * Math.PI * 2) / spokes;
                    g.moveTo(Math.cos(sa) * (innerR * 0.32), Math.sin(sa) * (innerR * 0.32));
                    g.lineTo(Math.cos(sa) * (rootR * 0.84), Math.sin(sa) * (rootR * 0.84));
                }
            }

            // 軸心
            g.lineStyle(1.5, color, 0.7).beginFill(PAL.darkHub, 0.9).drawCircle(0, 0, Math.max(7, innerR * 0.32)).endFill();
            g.lineStyle(0).beginFill(color, 0.6).drawCircle(0, 0, 3).endFill();
        },

        buildClockworkGears() {
            this.gears = [];
            const specs = [
                { x: 0,    y: 0,    r: 168, teeth: 36, inner: 114, spokes: 6, col: PAL.glow, speed: 0.14, dir: 1,  alpha: 0.28 },
                { x: 0,    y: 0,    r: 110, teeth: 24, inner: 70,  spokes: 4, col: PAL.gold, speed: 0.22, dir: -1, alpha: 0.26 },
                { x: -116, y: -82,  r: 72,  teeth: 18, inner: 42,  spokes: 5, col: PAL.gold, speed: 0.30, dir: 1,  alpha: 0.24 },
                { x: 122,  y: -74,  r: 64,  teeth: 16, inner: 36,  spokes: 4, col: PAL.glow, speed: 0.34, dir: -1, alpha: 0.24 },
                { x: 110,  y: 96,   r: 76,  teeth: 20, inner: 46,  spokes: 6, col: PAL.gold, speed: 0.27, dir: 1,  alpha: 0.24 },
                { x: -114, y: 92,   r: 60,  teeth: 15, inner: 34,  spokes: 3, col: PAL.glow, speed: 0.36, dir: -1, alpha: 0.24 },
                { x: 0,    y: -148, r: 48,  teeth: 12, inner: 26,  spokes: 4, col: PAL.gold, speed: 0.45, dir: 1,  alpha: 0.22 },
                { x: 0,    y: 146,  r: 52,  teeth: 14, inner: 28,  spokes: 4, col: PAL.glow, speed: 0.38, dir: -1, alpha: 0.22 }
            ];

            specs.forEach(sp => {
                const g = new PIXI.Graphics();
                this.drawGearGraphic(g, sp.r, sp.teeth, sp.inner, sp.spokes, sp.col);
                g.position.set(CX + sp.x, CY + sp.y);
                g.alpha = sp.alpha;
                this.L.gears.addChild(g);
                this.gears.push({ node: g, speed: sp.speed, dir: sp.dir });
            });
        },

        // ---------- 3. 背景微擺暗金鐘擺 ----------
        buildBackgroundPendulum() {
            const pivotY = CY - 210;
            const rodLen = 355;

            const arm = new PIXI.Container();
            arm.position.set(CX, pivotY);
            arm.alpha = 0.26;

            const rod = new PIXI.Graphics();
            rod.lineStyle(1.4, PAL.gold, 0.65);
            rod.moveTo(-3, 8).lineTo(-3, rodLen - 34);
            rod.moveTo(3, 8).lineTo(3, rodLen - 34);
            rod.lineStyle(2, PAL.goldBright, 0.85);
            rod.moveTo(0, 6).lineTo(0, rodLen - 30);
            arm.addChild(rod);

            const bob = new PIXI.Graphics();
            bob.position.set(0, rodLen);
            bob.lineStyle(1.8, PAL.gold, 0.85).beginFill(PAL.darkHub, 0.9);
            bob.drawPolygon([-7, 30, 0, 54, 7, 30]);
            bob.endFill();
            bob.lineStyle(2, PAL.gold, 0.9).beginFill(PAL.darkHub, 0.9).drawCircle(0, 0, 32).endFill();
            bob.lineStyle(1, PAL.glow, 0.6).drawCircle(0, 0, 25);

            for (let i = 0; i < 8; i++) {
                const a = (i * 45) * Math.PI / 180;
                const rOut = i % 2 === 0 ? 30 : 21;
                bob.beginFill(i % 2 === 0 ? PAL.gold : PAL.glow, 0.25);
                bob.drawPolygon([
                    Math.cos(a - 0.2) * 10, Math.sin(a - 0.2) * 10,
                    Math.cos(a) * rOut, Math.sin(a) * rOut,
                    Math.cos(a + 0.2) * 10, Math.sin(a + 0.2) * 10
                ]);
                bob.endFill();
            }
            bob.lineStyle(1.5, PAL.goldBright, 0.9).beginFill(PAL.gold, 0.85).drawCircle(0, 0, 7).endFill();
            arm.addChild(bob);

            this.L.pendulum.addChild(arm);
            this.pendulumArm = arm;
        },

        // ---------- 4. 雙層星軌環、60 格刻度、十二星芒陣與羅馬時辰外環 ----------
        buildAstralClockRings() {
            const g = new PIXI.Graphics();

            // 外圍雙星軌環
            g.lineStyle(2, PAL.gold, 0.42).drawCircle(CX, CY, R + 34);
            g.lineStyle(1, PAL.glow, 0.28).drawCircle(CX, CY, R + 44);
            // 棋子軌道內環
            g.lineStyle(1.5, PAL.glow, 0.32).drawCircle(CX, CY, TOKEN_R);
            g.lineStyle(1, PAL.gold, 0.2).drawCircle(CX, CY, TOKEN_R - 22);

            // 60 格精密刻度
            for (let i = 0; i < 60; i++) {
                const major = i % 5 === 0;
                const a = (i * 6 - 90) * Math.PI / 180;
                const r1 = R + 34, r2 = r1 - (major ? 12 : 5);
                g.lineStyle(major ? 2 : 1, major ? PAL.gold : 0xffffff, major ? 0.65 : 0.18);
                g.moveTo(CX + r1 * Math.cos(a), CY + r1 * Math.sin(a));
                g.lineTo(CX + r2 * Math.cos(a), CY + r2 * Math.sin(a));
            }

            // 內層十二星芒幾何連線
            g.lineStyle(1, PAL.gold, 0.16);
            for (let k = 0; k < 12; k++) {
                const a1 = (k * 30 - 90) * Math.PI / 180;
                const a2 = ((k + 5) * 30 - 90) * Math.PI / 180;
                const sr = R - 32;
                g.moveTo(CX + Math.cos(a1) * sr, CY + Math.sin(a1) * sr);
                g.lineTo(CX + Math.cos(a2) * sr, CY + Math.sin(a2) * sr);
            }

            this.L.rings.addChild(g);

            // 外圍 12 羅馬數字銘文
            for (let i = 0; i < 12; i++) {
                const pos = i === 0 ? 12 : i;
                const p = this.polar(pos, R + 56);
                const rt = new PIXI.Text(ROMAN[i], {
                    fontFamily: FONT_ROMAN,
                    fontSize: 11,
                    fill: PAL.gold,
                    fontWeight: '700'
                });
                rt.alpha = 0.55;
                rt.anchor.set(0.5);
                rt.position.set(p.x, p.y);
                this.L.rings.addChild(rt);
            }
        },

        // ---------- 5. 中央動態時鐘指針（顯示實際時間：時針、分針與秒針） ----------
        buildClockHands() {
            const container = new PIXI.Container();
            container.position.set(CX, CY);

            // 時針（顯示實際小時與分鐘平滑過渡）
            const hourHand = new PIXI.Graphics();
            hourHand.lineStyle(2.5, PAL.gold, 0.85).beginFill(PAL.gold, 0.28);
            hourHand.moveTo(0, 16).lineTo(-5, -26).lineTo(0, -118).lineTo(5, -26).closePath().endFill();

            // 分針（顯示實際分鐘與秒鐘平滑過渡）
            const minHand = new PIXI.Graphics();
            minHand.lineStyle(2, PAL.glow, 0.9).beginFill(PAL.glow, 0.32);
            minHand.moveTo(0, 20).lineTo(-3.5, -34).lineTo(0, -165).lineTo(3.5, -34).closePath().endFill();

            // 秒針（細長暗金色動態秒針，精準指向真實秒數）
            const secHand = new PIXI.Graphics();
            secHand.lineStyle(1.2, PAL.goldBright, 0.92);
            secHand.moveTo(0, 28).lineTo(0, -195);
            secHand.lineStyle(0).beginFill(PAL.goldBright, 0.95).drawCircle(0, 0, 3.5).endFill();

            container.addChild(hourHand, minHand, secHand);
            this.L.hands.addChild(container);
            this.hands = { hour: hourHand, min: minHand, sec: secHand };
        },

        // ---------- 工具函式 ----------
        polar(pos, r = R) {
            const a = (pos * 30 - 90) * Math.PI / 180;
            return { x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) };
        },
        text(str, size, fill, weight = '600', family = FONT_CLOCK) {
            const t = new PIXI.Text(String(str), { fontFamily: family, fontSize: size, fill, fontWeight: weight });
            t.anchor.set(0.5);
            return t;
        },
        glowCircle(g, x, y, r, color, alpha, layers = 4) {
            g.lineStyle(0);
            for (let i = layers; i >= 1; i--) {
                g.beginFill(color, alpha * (1 - i / (layers + 1))).drawCircle(x, y, r + i * 4).endFill();
            }
        },
        glowRect(g, w, h, color, alpha) {
            g.lineStyle(0);
            for (let i = 4; i >= 1; i--) {
                g.beginFill(color, alpha * (1 - i / 5))
                 .drawRoundedRect(-w / 2 - i * 3, -h / 2 - i * 3, w + i * 6, h + i * 6, 12 + i * 3)
                 .endFill();
            }
        },
        clear(layer) {
            layer.children.slice().forEach(c => c.destroy({ children: true }));
        },

        // ---------- 主渲染入口（每次 updateUI 調用） ----------
        render(gs) {
            if (!this.app || !gs) return;
            this.gs = gs;
            window.globalGameState = gs;
            const humanId = (window.getEffectiveHumanPlayerId && window.getEffectiveHumanPlayerId()) || 'SM_1';
            const drawn = gs.currentDrawnHourCards || [];
            const waitingHour = !!gs.waitingHourChoice && gs.waitingHourChoicePlayerId === humanId;

            // 回合或局數推進時觸發齒輪短暫加速運轉
            const roundKey = `${gs.gameRound}-${gs.roundMarker}-${drawn.length}`;
            if (roundKey !== this.lastRoundKey) {
                this.lastRoundKey = roundKey;
                this.gearBoost = 4.2;
            }

            this.drawSpots(gs, waitingHour ? drawn : []);
            this.drawCenter(gs, drawn, waitingHour);
            this.updatePenaltyBadge(gs);
            this.syncTokens(gs, humanId);
            this.computeSinPairs(gs);
        },

        // ---------- 頂部狀態膠囊內的受罰規則標示 ----------
        updatePenaltyBadge(gs) {
            const el = document.getElementById('round-penalty-display');
            if (!el || !gs) return;
            el.classList.remove('hidden');
            const is3P = gs.gameMode === '3P';
            const isPure = typeof gs.gameMode === 'string' && gs.gameMode.startsWith('PURE');
            const sinMode = gs.sinTargetingMode === 'sin' && !is3P && !isPure;
            if (is3P) {
                el.dataset.penaltyMode = 'none';
                el.innerHTML = `<span class="hud-penalty-icon material-symbols-outlined">shield</span><span class="hud-penalty-text">3P 模式：無受罰</span>`;
            } else if (sinMode) {
                el.dataset.penaltyMode = 'sin';
                el.innerHTML = `<span class="hud-penalty-icon material-symbols-outlined">local_fire_department</span><span class="hud-penalty-text">受罰：距離時之惡最近</span>`;
            } else {
                el.dataset.penaltyMode = 'time';
                el.innerHTML = `<span class="hud-penalty-icon material-symbols-outlined">warning</span><span class="hud-penalty-text">受罰：最高小時值</span>`;
            }
        },

        // ---------- 12 個時辰格位 ----------
        drawSpots(gs, targets) {
            this.clear(this.L.spots);
            this.pulses = [];
            const roundMarker = gs.roundMarker || 12;

            (gs.clockFace || []).forEach(spot => {
                const isTarget = targets.some(c => c.number === spot.position);
                const isCurrentRoundSpot = spot.position === roundMarker;
                const p = this.polar(spot.position);
                const node = new PIXI.Container();
                node.position.set(p.x, p.y);

                const targetCard = isTarget ? targets.find(c => c.number === spot.position) : null;
                const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1';
                const humanPlayer = (gs.players || []).find(p => p.id === humanId);
                const isHumanPicking = !!gs.waitingHourChoice && gs.waitingHourChoicePlayerId === humanId;
                const tactics = (isTarget && targetCard && isHumanPicking && typeof window.assessHourCardTactics === 'function')
                    ? window.assessHourCardTactics(gs, targetCard, humanPlayer)
                    : null;

                const isDanger = tactics && tactics.riskLevel === 'danger';
                const isRecipe = tactics && tactics.isRecipe;
                const isSafe = tactics && tactics.riskLevel === 'safe';

                const targetAccent = isDanger ? PAL.semCrimson : (isRecipe ? PAL.semViolet : (isSafe ? PAL.semCyan : PAL.semGoldBright));
                const accent = isTarget ? targetAccent : (isCurrentRoundSpot ? PAL.glow : PAL.semGold);
                const g = new PIXI.Graphics();
                this.glowCircle(g, 0, 0, 27, accent, isTarget ? (isDanger ? 0.6 : 0.45) : (isCurrentRoundSpot ? 0.2 : 0.08));

                // 雙環星芒格位框
                g.lineStyle(isTarget ? 2.6 : 1.6, isTarget ? targetAccent : PAL.semGold, isTarget ? 1.0 : 0.42)
                 .beginFill(PAL.shell, 0.9)
                 .drawCircle(0, 0, 27)
                 .endFill();
                g.lineStyle(1, isTarget ? (isDanger ? PAL.semCrimson : PAL.semGoldBright) : PAL.glow, isTarget ? 0.8 : 0.3)
                 .drawCircle(0, 0, 22);
                node.addChild(g);

                if (tactics && isHumanPicking) {
                    const iconText = isDanger ? '▲' : (isRecipe ? '★' : '⛨');
                    const iconColor = isDanger ? PAL.semCrimson : (isRecipe ? PAL.semVioletSilver : PAL.semCyan);
                    const tacticsBadge = this.text(iconText, 12, iconColor, '900');
                    tacticsBadge.position.set(0, -26);
                    node.addChild(tacticsBadge);
                }

                const top = spot.cards[spot.cards.length - 1];
                const num = this.text(spot.position, 19, isTarget ? targetAccent : PAL.text, '800');
                num.y = top ? -5 : 0;
                node.addChild(num);

                if (top) {
                    const tag = this.text(top.isPrecious ? '★' : (top.ageGroup || ''), 10,
                        top.isPrecious ? PAL.gold : PAL.dim, '600');
                    tag.y = 13;
                    node.addChild(tag);
                    if (top.isLocked) {
                        const lock = this.text('◈', 9, 0xffffff, '400');
                        lock.position.set(-18, -16);
                        node.addChild(lock);
                    }
                    if (spot.cards.length > 1) {
                        const badge = this.text(`×${spot.cards.length}`, 10, PAL.gold, '700');
                        badge.position.set(18, -18);
                        node.addChild(badge);
                    }
                }

                // 受詛者已鎖定的珍貴卡：鑲嵌在鐘面刻度外環的「記憶晶石」徽記（與中央小時卡徹底分離）
                const hasLockedPrecious = (spot.cards || []).some(c => c && c.isPrecious && c.isLocked);
                if (hasLockedPrecious) {
                    const dx = p.x - this.cx;
                    const dy = p.y - this.cy;
                    const len = Math.hypot(dx, dy) || 1;
                    const gx = (dx / len) * 37;
                    const gy = (dy / len) * 37;
                    const gemG = new PIXI.Graphics();
                    gemG.lineStyle(1.4, 0x7dd3fc, 0.95)
                        .beginFill(0x0ea5e9, 0.9)
                        .drawPolygon([gx, gy - 6.5, gx + 5.5, gy, gx, gy + 6.5, gx - 5.5, gy])
                        .endFill();
                    gemG.lineStyle(1, 0xffd166, 0.75)
                        .drawCircle(gx, gy, 8.5);
                    node.addChild(gemG);
                }

                // 鐘面底座時代組合微光點 (Diegetic UI：尚在牌庫中亮起，已抽走或鎖定則熄滅)
                if (typeof window.getClockSpotEraDotsState === 'function') {
                    const eraDots = window.getClockSpotEraDotsState(gs, spot.position);
                    if (eraDots.length > 0) {
                        const eraColors = {
                            '幼年': 0x4ade80,
                            '少年': 0x38bdf8,
                            '青年': 0xfbbf24,
                            '中年': 0xc084fc,
                            '死亡': 0xf43f5e
                        };
                        const dotsG = new PIXI.Graphics();
                        const spacing = 7;
                        const startX = -((eraDots.length - 1) * spacing) / 2;
                        eraDots.forEach((dot, idx) => {
                            const dxDot = startX + idx * spacing;
                            const dyDot = 23.5;
                            const col = eraColors[dot.ageGroup] || 0x94a3b8;
                            if (dot.isLit) {
                                dotsG.beginFill(col, 0.32).drawCircle(dxDot, dyDot, 4.3).endFill();
                                dotsG.beginFill(col, 0.98).drawCircle(dxDot, dyDot, 2.3).endFill();
                            } else {
                                dotsG.lineStyle(0.8, col, 0.22)
                                    .beginFill(0x090d16, 0.55)
                                    .drawCircle(dxDot, dyDot, 1.9)
                                    .endFill();
                            }
                        });
                        node.addChild(dotsG);
                    }
                }

                if (isTarget) {
                    node.eventMode = 'static';
                    node.cursor = 'pointer';
                    let downX = 0, downY = 0;
                    node.on('pointerdown', (e) => {
                        downX = e.global.x;
                        downY = e.global.y;
                    });
                    const triggerSpotChoice = () => {
                        if (this.isPanActive()) return;
                        const gsNow = this.gs || window.globalGameState || (typeof gameState !== 'undefined' ? gameState : null);
                        const cards = (gsNow && gsNow.currentDrawnHourCards) || [];
                        const idx = cards.findIndex(c => c.number === spot.position);
                        if (idx >= 0) {
                            const fn = (typeof window.handleHumanHourCardChoice === 'function')
                                ? window.handleHumanHourCardChoice
                                : (typeof handleHumanHourCardChoice === 'function' ? handleHumanHourCardChoice : null);
                            if (!fn || !gsNow) return;

                            fn(gsNow, idx);
                        }
                    };
                    node.on('pointertap', triggerSpotChoice);
                    node.on('click', triggerSpotChoice);
                    node.on('pointerup', (e) => {
                        const dist = Math.hypot(e.global.x - downX, e.global.y - downY);
                        if (dist < 10) triggerSpotChoice();
                    });
                    node.on('pointerover', () => { if (!this.pan.isDragging) node.scale.set(1.1); });
                    node.on('pointerout', () => node.scale.set(1));
                    this.pulses.push(g);
                }
                this.L.spots.addChild(node);
            });

            // 5P 模式於外環頂部顯示受詛者記憶晶石鎖定總進度 (X/12)
            if (gs.gameMode === '5P') {
                let lockedCount = 0;
                (gs.clockFace || []).forEach(s => {
                    (s.cards || []).forEach(c => {
                        if (c && c.isPrecious && c.isLocked) lockedCount++;
                    });
                });
                const meter = this.text(`◈ 記憶鎖定 ${lockedCount}/12`, 11, lockedCount >= 12 ? 0xffd166 : 0x7dd3fc, '700');
                meter.position.set(this.cx, Math.max(18, this.cy - this.ringR - 54));
                this.L.spots.addChild(meter);
            }
        },

        // ---------- 中央軸心：當前翻開的小時卡（局次與受罰標示已移至頂部膠囊） ----------
        drawCenter(gs, drawn, waitingHour) {
            this.clear(this.L.center);
            const L = this.L.center;

            const hub = new PIXI.Graphics();
            const isDropActive = !!this.dropHighlightActive;
            if (isDropActive) {
                this.glowCircle(hub, CX, CY, 88, PAL.gold, 0.42, 5);
            }
            hub.lineStyle(isDropActive ? 3 : 2, isDropActive ? PAL.goldBright : PAL.gold, isDropActive ? 0.92 : 0.38)
               .beginFill(0x050916, isDropActive ? 0.88 : 0.78)
               .drawCircle(CX, CY, 84)
               .endFill();
            hub.lineStyle(1.2, isDropActive ? PAL.gold : PAL.glow, isDropActive ? 0.65 : 0.25).drawCircle(CX, CY, 76);
            L.addChild(hub);

            const W = 48, H = 68, GAP = 10, n = drawn.length;
            drawn.forEach((card, i) => {
                const c = new PIXI.Container();
                c.position.set(CX + (i - (n - 1) / 2) * (W + GAP), CY);

                const g = new PIXI.Graphics();
                if (waitingHour) this.glowRect(g, W, H, PAL.gold, 0.38);
                g.lineStyle(card.isPrecious ? 2.5 : 1.5, card.isPrecious ? PAL.goldBorder : PAL.cardBorder, 0.9)
                 .beginFill(card.isPrecious ? PAL.cardGold : PAL.cardLight)
                 .drawRoundedRect(-W / 2, -H / 2, W, H, 9).endFill();
                c.addChild(g);

                const num = this.text(card.number, 21, 0x1a1f36, '800'); num.y = -9; c.addChild(num);
                const age = this.text(card.ageGroup || '', 9.5, 0x4a5170, '600'); age.y = 15; c.addChild(age);
                if (card.isPrecious) { const st = this.text('★', 11, 0x7a5a00, '700'); st.y = 28; c.addChild(st); }

                if (waitingHour) {
                    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1';
                    const humanPlayer = (gs.players || []).find(p => p.id === humanId);
                    const tactics = (typeof window.assessHourCardTactics === 'function' && humanPlayer)
                        ? window.assessHourCardTactics(gs, card, humanPlayer)
                        : null;
                    if (tactics) {
                        const isDanger = tactics.riskLevel === 'danger';
                        const isRecipe = tactics.isRecipe;
                        const tagCol = isDanger ? 0xff4757 : (isRecipe ? 0xffd27f : 0x00d2d3);
                        const tagText = isDanger ? '▲ 高危' : (isRecipe ? '★ 契合' : '⛨ 安全');
                        const tagPill = this.text(tagText, 9.5, tagCol, '800');
                        tagPill.position.set(0, 42);
                        c.addChild(tagPill);
                    }

                    c.eventMode = 'static';
                    c.cursor = 'pointer';
                    let downX = 0, downY = 0;
                    c.on('pointerdown', (e) => {
                        downX = e.global.x;
                        downY = e.global.y;
                    });
                    const triggerCardChoice = () => {
                        if (this.isPanActive()) return;
                        const gsNow = this.gs || window.globalGameState || (typeof gameState !== 'undefined' ? gameState : null);
                        const fn = (typeof window.handleHumanHourCardChoice === 'function')
                            ? window.handleHumanHourCardChoice
                            : (typeof handleHumanHourCardChoice === 'function' ? handleHumanHourCardChoice : null);
                        if (!fn || !gsNow) return;

                        fn(gsNow, i);
                    };
                    c.on('pointertap', triggerCardChoice);
                    c.on('click', triggerCardChoice);
                    c.on('pointerup', (e) => {
                        const dist = Math.hypot(e.global.x - downX, e.global.y - downY);
                        if (dist < 10) triggerCardChoice();
                    });
                    c.on('pointerover', () => { if (!this.pan.isDragging) c.scale.set(1.07); });
                    c.on('pointerout', () => c.scale.set(1));
                }
                L.addChild(c);
            });

            if (waitingHour) {
                const hint = this.text('請點選小時卡', 11.5, PAL.gold, '700');
                hint.position.set(CX, CY + 58);
                L.addChild(hint);
            } else if (this.dropHighlightActive) {
                const dropHint = this.text('✦ 放開以出牌', 12, PAL.goldBright, '800');
                dropHint.position.set(CX, CY + 54);
                L.addChild(dropHint);
            }
        },

        // ---------- 拖曳分鐘卡靠近鐘面時的接收高亮回饋 ----------
        setDropHighlight(active) {
            const next = !!active;
            if (this.dropHighlightActive === next) return;
            this.dropHighlightActive = next;
            if (window.globalGameState) {
                const humanId = (window.getEffectiveHumanPlayerId && window.getEffectiveHumanPlayerId()) || 'SM_1';
                const drawn = window.globalGameState.currentDrawnHourCards || [];
                const waitingHour = !!window.globalGameState.waitingHourChoice && window.globalGameState.waitingHourChoicePlayerId === humanId;
                this.drawCenter(window.globalGameState, drawn, waitingHour);
            }
        },

        // ---------- 棋子（專屬角色靈魂圖案，已內嵌 PLAYER 標記，純粹大圖無外框遮蔽） ----------
        makeToken(p, isHuman, key) {
            const col = hexOf(tokenKey(p), 0xffffff);
            const c = new PIXI.Container();

            // 取得角色專屬貼圖 key
            let texKey = isHuman ? 'p_demon' : 'demon';
            if (p.type === 'pure') {
                const pureTexMap = { 'SM_1': 'p_demon', 'PURE_2': 'hour', 'PURE_3': 'min', 'PURE_4': 'sec', 'PURE_5': 'scz' };
                texKey = isHuman ? 'p_demon' : (pureTexMap[p.id] || 'demon');
            } else if (p.type === '時之惡') texKey = isHuman ? 'p_sin' : 'sin';
            else if (p.type === '受詛者') texKey = isHuman ? 'p_scz' : 'scz';
            else if (p.roleCard === '時針') texKey = isHuman ? 'p_hour' : 'hour';
            else if (p.roleCard === '分針') texKey = isHuman ? 'p_min' : 'min';
            else if (p.roleCard === '秒針') texKey = isHuman ? 'p_sec' : 'sec';

            const tex = this.textures[texKey];
            let sprite = null;
            let baseScale = 1;
            if (tex) {
                sprite = new PIXI.Sprite(tex);
                sprite.anchor.set(0.5);
                // 角色專屬縮放比例：幼體時魔 80%，時針、分針、秒針 120%
                let roleScaleMultiplier = 1.0;
                if (p.type === '時魔') {
                    const isEvolved = (p.roleCard === '時針' || p.roleCard === '分針' || p.roleCard === '秒針');
                    if (isEvolved) {
                        roleScaleMultiplier = 1.2; // 時針、分針、秒針放大至 120%
                    } else {
                        roleScaleMultiplier = 0.8; // 幼體時魔縮小至 80%
                    }
                }
                const targetPixelSize = 44 * roleScaleMultiplier;
                const origW = (tex.orig && tex.orig.width) || tex.width || 90;
                baseScale = targetPixelSize / Math.max(1, origW);
                sprite.scale.set(baseScale);
                c.addChild(sprite);
            } else {
                // 後備方案：無貼圖時以符號標記
                const fallbackTxt = this.text(labelOf(p), 15, col, '800');
                c.addChild(fallbackTxt);
            }

            // 支援滑鼠移入微幅彈跳懸停特效
            c.eventMode = 'static';
            c.cursor = 'pointer';
            c.on('pointerover', () => {
                if (!this.pan.isDragging) c.scale.set(1.15 * (c.targetScale || 1));
            });
            c.on('pointerout', () => {
                c.scale.set(c.targetScale || 1);
            });

            c.zIndex = isHuman ? 10 : 1;

            return {
                c,
                auraG: null,
                sprite,
                youTag: null,
                isHuman,
                key,
                roleCard: p.roleCard,
                playerType: p.type,
                baseScale,
                targetScale: 1,
                currentScale: 1,
                tx: 0,
                ty: 0,
                phase: Math.random() * Math.PI * 2
            };
        },

        // ---------- 同格多角色佈局與自適應縮放計算 ----------
        calculateTokenOffset(idx, n, angle) {
            // angle: (pos * 30 - 90) * PI / 180 (從圓心指向時辰格的弧度)
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const dirOutX = cos, dirOutY = sin;
            const dirTanX = -sin, dirTanY = cos;

            if (n <= 1) {
                return { dx: 0, dy: 0, scale: 1.0 };
            }
            if (n === 2) {
                // 2 名角色：縮小至 82%，沿切線微距對稱並排 (相距 34px)
                const off = (idx === 0 ? -1 : 1) * 17;
                return {
                    dx: dirTanX * off,
                    dy: dirTanY * off,
                    scale: 0.82
                };
            }
            if (n === 3) {
                // 3 名角色：縮小至 72%，呈等邊三角形分佈
                if (idx === 0) {
                    return {
                        dx: dirOutX * 16,
                        dy: dirOutY * 16,
                        scale: 0.72
                    };
                } else if (idx === 1) {
                    return {
                        dx: -dirOutX * 10 - dirTanX * 17,
                        dy: -dirOutY * 10 - dirTanY * 17,
                        scale: 0.72
                    };
                } else {
                    return {
                        dx: -dirOutX * 10 + dirTanX * 17,
                        dy: -dirOutY * 10 + dirTanY * 17,
                        scale: 0.72
                    };
                }
            }
            if (n === 4) {
                // 4 名角色：縮小至 62%，呈四角星/菱形陣列
                const tanSign = (idx % 2 === 0) ? -1 : 1;
                const outSign = (idx < 2) ? 1 : -1;
                return {
                    dx: dirTanX * tanSign * 17 + dirOutX * outSign * 14,
                    dy: dirTanY * tanSign * 17 + dirOutY * outSign * 14,
                    scale: 0.62
                };
            }
            // n >= 5: 縮小至 55%，均勻星環分佈
            const rot = (idx / n) * Math.PI * 2;
            const r = 20;
            return {
                dx: Math.cos(rot) * r,
                dy: Math.sin(rot) * r,
                scale: 0.55
            };
        },

        syncTokens(gs, humanId, forceRebuild = false) {
            const alive = new Set();
            const groups = {};
            (gs.players || []).forEach(p => {
                if (p.isEjected || typeof p.currentClockPosition !== 'number') return;
                (groups[p.currentClockPosition] = groups[p.currentClockPosition] || []).push(p);
            });

            Object.keys(groups).forEach(pos => {
                const list = groups[pos], n = list.length;
                list.forEach((p, idx) => {
                    alive.add(p.id);
                    const a = (Number(pos) * 30 - 90) * Math.PI / 180;
                    const base = this.polar(Number(pos), TOKEN_R);
                    const layout = this.calculateTokenOffset(idx, n, a);
                    const tx = base.x + layout.dx;
                    const ty = base.y + layout.dy;

                    const isHuman = p.id === humanId;
                    const key = `${tokenKey(p)}|${p.roleCard}|${isHuman}|${this.texturesLoaded ? 'tex' : 'notex'}`;
                    let node = this.tokens.get(p.id);
                    const prevRoleCard = node ? node.roleCard : null;
                    const prevType = node ? node.playerType : null;
                    const isEvolving = !forceRebuild && node && prevType === '時魔' && p.type === '時魔'
                        && String(prevRoleCard || '').includes('幼')
                        && (p.roleCard === '時針' || p.roleCard === '分針' || p.roleCard === '秒針');
                    const shouldPlayEvolveFx = isEvolving || !!p.justEvolvedFx;
                    if (p.justEvolvedFx) delete p.justEvolvedFx;

                    if (forceRebuild || !node || node.key !== key) {
                        if (node) node.c.destroy({ children: true });
                        node = this.makeToken(p, isHuman, key);
                        node.c.position.set(tx, ty);
                        node.currentScale = layout.scale;
                        node.c.scale.set(layout.scale);
                        this.L.tokens.addChild(node.c);
                        this.tokens.set(p.id, node);
                    }
                    if (shouldPlayEvolveFx) {
                        this.playTokenSpark(p.id, { scale: 1.645, speed: 0.32 });
                    }
                    node.tx = tx;
                    node.ty = ty;
                    node.targetScale = layout.scale;
                });
            });

            this.tokens.forEach((node, id) => {
                if (!alive.has(id)) {
                    node.c.destroy({ children: true });
                    this.tokens.delete(id);
                }
            });
        },

        // ---------- 播放角色棋子序列幀火花特效 ----------
        playTokenSpark(playerId, opts = {}) {
            if (!window.PIXI || !PIXI.AnimatedSprite) return;
            this.loadHitSparkFrames();
            const frames = this.fxFrames && this.fxFrames.hitSpark;
            if (!frames || !frames.length) return;
            const node = this.tokens.get(playerId);
            if (!node || !node.c || node.c.destroyed) return;

            const spark = new PIXI.AnimatedSprite(frames);
            spark.anchor.set(0.5);
            spark.position.set(0, 0);
            spark.scale.set(opts.scale || 2.35);
            if (typeof opts.tint === 'number') spark.tint = opts.tint;
            spark.blendMode = PIXI.BLEND_MODES.ADD;
            spark.animationSpeed = opts.speed || 0.32;
            spark.loop = false;
            spark.onComplete = () => {
                if (!spark.destroyed) spark.destroy();
            };
            node.c.addChild(spark);
            spark.play();
        },

        // ---------- 取得角色棋子在螢幕視窗上的像素座標 ----------
        getTokenScreenPosition(playerId) {
            const node = this.tokens.get(playerId);
            if (!node || !node.c || !this.app || !this.app.view) return null;
            try {
                const globalPos = node.c.toGlobal(new PIXI.Point(0, 0));
                const rect = this.app.view.getBoundingClientRect();
                return {
                    x: rect.left + globalPos.x,
                    y: rect.top + globalPos.y
                };
            } catch (_) {
                return null;
            }
        },

        // ---------- 角色棋子受擊震動與受罰回饋 ----------
        shakeToken(playerId, isDamage = true) {
            const node = this.tokens.get(playerId);
            if (!node || !node.c) return;
            if (typeof gsap !== 'undefined') {
                const origX = node.tx || node.c.x;
                const origY = node.ty || node.c.y;
                gsap.killTweensOf(node.c);
                gsap.timeline()
                    .to(node.c, { x: origX + (Math.random() > 0.5 ? 9 : -9), duration: 0.05, yoyo: true, repeat: 4 })
                    .to(node.c, { x: origX, y: origY, duration: 0.05 });
            }
        },

        // ---------- 時之惡牽引線 ----------
        computeSinPairs(gs) {
            this.sinPairs = [];
            if (gs.sinTargetingMode !== 'sin' || gs.gameMode === '3P') return;
            const sin = (gs.players || []).find(p => p.type === '時之惡' && !p.isEjected);
            if (!sin || typeof sin.currentClockPosition !== 'number') return;
            const targets = gs.players.filter(p =>
                (p.type === '時魔' || p.type === '受詛者') && !p.isEjected && typeof p.currentClockPosition === 'number');
            if (!targets.length) return;

            const dist = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 12 - d); };
            const minD = Math.min(...targets.map(t => dist(t.currentClockPosition, sin.currentClockPosition)));
            const A = this.polar(sin.currentClockPosition, TOKEN_R);
            targets
                .filter(t => dist(t.currentClockPosition, sin.currentClockPosition) === minD)
                .forEach(t => this.sinPairs.push([A, this.polar(t.currentClockPosition, TOKEN_R)]));
        },

        drawSinLines() {
            const g = this.lineG;
            g.clear();
            const N = 10, off = (this.t * 0.4) % 1;
            this.sinPairs.forEach(([a, b]) => {
                g.lineStyle(2, PAL.danger, 0.5);
                g.moveTo(a.x, a.y).lineTo(b.x, b.y);
                for (let k = 0; k < N; k++) {
                    const u = ((k / N) + off) % 1;
                    g.lineStyle(0);
                    g.beginFill(PAL.danger, 0.9).drawCircle(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, 2.5).endFill();
                }
            });
        },

        // ---------- 每幀：自適應縮放、齒輪旋轉、鐘擺微擺、指針與棋子補間 ----------
        onTick(dt) {
            this.syncRendererSize();
            const deltaSec = dt / 60;
            this.t += deltaSec;

            // 鐘面平移平滑插值 (Lerp)
            this.pan.x += (this.pan.targetX - this.pan.x) * 0.22;
            this.pan.y += (this.pan.targetY - this.pan.y) * 0.22;
            if (Math.abs(this.pan.targetX - this.pan.x) < 0.15) this.pan.x = this.pan.targetX;
            if (Math.abs(this.pan.targetY - this.pan.y) < 0.15) this.pan.y = this.pan.targetY;

            // 滾輪縮放平滑插值 (Lerp)
            this.pan.zoom = this.pan.zoom || 1.0;
            this.pan.targetZoom = this.pan.targetZoom || 1.0;
            this.pan.zoom += (this.pan.targetZoom - this.pan.zoom) * 0.22;
            if (Math.abs(this.pan.targetZoom - this.pan.zoom) < 0.005) this.pan.zoom = this.pan.targetZoom;

            const app = this.app;
            const isMobile = (app.screen.width <= 768 || app.screen.width < app.screen.height);
            const baseDiameter = isMobile
                ? Math.min(app.screen.width * 0.96, app.screen.height * 0.62)
                : Math.min(920, app.screen.height * 0.94, app.screen.width * 0.92);
            const targetDiameter = baseDiameter * (isMobile ? 1.28 : 1.38);
            const s = (targetDiameter / D) * this.pan.zoom;
            this.stage.scale.set(s);
            this.stage.position.set(
                (app.screen.width - D * s) / 2 + this.pan.x,
                (app.screen.height - D * s) / 2 + this.pan.y - (isMobile ? 16 : 0)
            );

            // 1. 齒輪動態咬合旋轉（回合推進時帶有加速脈衝）
            this.gearBoost += (1 - this.gearBoost) * 0.06;
            this.gears.forEach(gr => {
                gr.node.rotation += gr.speed * gr.dir * deltaSec * this.gearBoost;
            });

            // 2. 背景鐘擺簡諧擺動
            if (this.pendulumArm) {
                this.pendulumArm.rotation = Math.sin(this.t * 2.1) * 0.24;
            }

            // 3. 中央時鐘指針精準顯示真實世界時間（時、分、秒連續平滑轉動）
            if (this.hands) {
                const now = new Date();
                const ms = now.getMilliseconds();
                const s = now.getSeconds() + ms / 1000;
                const m = now.getMinutes() + s / 60;
                const h = (now.getHours() % 12) + m / 60;

                const targetSec = (s / 60) * Math.PI * 2;
                const targetMin = (m / 60) * Math.PI * 2;
                const targetHour = (h / 12) * Math.PI * 2;

                if (this.hands.sec) {
                    this.hands.sec.rotation = targetSec;
                }
                const diffMin = Math.atan2(Math.sin(targetMin - this.hands.min.rotation), Math.cos(targetMin - this.hands.min.rotation));
                const diffHour = Math.atan2(Math.sin(targetHour - this.hands.hour.rotation), Math.cos(targetHour - this.hands.hour.rotation));
                this.hands.min.rotation += diffMin * 0.15;
                this.hands.hour.rotation += diffHour * 0.1;
            }

            // 4. 星塵緩慢漂浮
            this.dusts.forEach(d => {
                d.angle += d.speed * dt;
                d.node.x = CX + Math.cos(d.angle) * d.dist;
                d.node.y = CY + Math.sin(d.angle) * d.dist;
                d.node.alpha = 0.2 + 0.3 * Math.sin(this.t * 2 + d.phase);
            });

            // 5. 棋子平滑移動補間、同格多角色自適應縮放與靈魂微光浮動特效
            this.tokens.forEach(n => {
                n.c.x += (n.tx - n.c.x) * 0.16;
                n.c.y += (n.ty - n.c.y) * 0.16;

                // 同格多角色自適應縮放補間
                n.currentScale = n.currentScale || 1;
                n.currentScale += ((n.targetScale || 1) - n.currentScale) * 0.18;
                n.c.scale.set(n.currentScale);

                // 靈魂微浮動與呼吸脈動特效（乘以 baseScale，鎖定標準 25.2px 基準尺寸）
                if (n.sprite) {
                    const breath = 1 + 0.045 * Math.sin(this.t * 2.8 + n.phase);
                    n.sprite.scale.set((n.baseScale || 1) * breath);
                    // 微幅上下浮動 1.2px
                    n.sprite.y = Math.sin(this.t * 2.2 + n.phase) * 1.2;
                }
                if (n.auraG) {
                    // 光環微透光度呼吸 (0.85 ~ 1.0)
                    n.auraG.alpha = 0.88 + 0.12 * Math.sin(this.t * 3.2 + n.phase);
                }
                if (n.youTag) {
                    // 棋子標籤隨呼吸輕微上下浮動
                    n.youTag.y = -23 + Math.sin(this.t * 3.5 + n.phase) * 0.8;
                }
            });

            // 6. 可選時辰格脈動與時之惡牽引線
            const pulse = 0.75 + 0.25 * Math.sin(this.t * 4);
            this.pulses.forEach(g => { g.alpha = pulse; });

            this.drawSinLines();
        }
    };

    window.ModernBoard = Board;

    // 包裝 updateUI：原有邏輯照常執行，最後再由 Pixi 重繪
    function hookUpdateUI() {
        if (typeof window.updateUI === 'function' && !window.updateUI._hookedByModern) {
            const prevUpdateUI = window.updateUI;
            const wrappedUpdateUI = function (gs) {
                if (gs && gs.waitingMinuteHandChoice) {
                    const evoDetails = document.getElementById('evo-panel-details');
                    if (evoDetails && !evoDetails.open) evoDetails.open = true;
                }
                if (typeof prevUpdateUI === 'function') prevUpdateUI(gs);
                Board.render(gs);
            };
            wrappedUpdateUI._hookedByModern = true;
            window.updateUI = wrappedUpdateUI;
            try { updateUI = wrappedUpdateUI; } catch (_) {}
        }
    }

    // 左右兩側懸浮抽屜手風琴互斥與行動端 Bottom Sheet 開關管理
    function initHudDrawerAccordions() {
        const isMobileInit = (window.innerWidth <= 768);
        if (isMobileInit) {
            // 手機版載入時預先收合所有抽屜，確保鐘面不被遮擋
            document.querySelectorAll('details.hud-drawer').forEach(d => {
                d.open = false;
            });
            document.body.classList.remove('mobile-drawer-open');
        }

        const updateMobileDrawerState = () => {
            if (window.innerWidth <= 768) {
                const anyOpen = Array.from(document.querySelectorAll('details.hud-drawer')).some(d => d.open);
                document.body.classList.toggle('mobile-drawer-open', anyOpen);
            } else {
                document.body.classList.remove('mobile-drawer-open');
            }
            document.querySelectorAll('#mobile-bottom-shortcut-bar .mobile-shortcut-btn').forEach(btn => {
                const targetId = btn.dataset ? btn.dataset.drawerTarget : btn.getAttribute('data-drawer-target');
                const target = targetId ? document.getElementById(targetId) : null;
                const isOpen = !!(target && target.open);
                if (btn.classList) btn.classList.toggle('is-active', isOpen);
                if (typeof btn.setAttribute === 'function') btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            });
        };

        // 綁定行動端底部拇指友善抽屜捷徑列
        document.querySelectorAll('#mobile-bottom-shortcut-bar .mobile-shortcut-btn').forEach(btn => {
            if (btn._mobileBarBound) return;
            btn._mobileBarBound = true;
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const targetId = btn.dataset ? btn.dataset.drawerTarget : btn.getAttribute('data-drawer-target');
                const target = targetId ? document.getElementById(targetId) : null;
                if (!target) return;

                const willOpen = !target.open;
                document.querySelectorAll('details.hud-drawer').forEach(other => {
                    if (other !== target && other.open) other.open = false;
                });
                target.open = willOpen;
                if (willOpen && target.id === 'log-panel-details' && typeof window.scrollLogToBottom === 'function') {
                    setTimeout(window.scrollLogToBottom, 60);
                }
                if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
                    window.gameAudio.playClick();
                }
                updateMobileDrawerState();
            });
        });

        // 綁定行動端 Bottom Sheet 頂部把手下滑手勢關閉
        document.querySelectorAll('.drawer-mobile-header').forEach(header => {
            if (header._swipeCloseBound) return;
            header._swipeCloseBound = true;
            let swipeStartY = null;
            header.addEventListener('touchstart', (e) => {
                if (e && e.touches && e.touches[0]) {
                    swipeStartY = e.touches[0].clientY;
                }
            }, { passive: true });
            header.addEventListener('touchend', (e) => {
                if (swipeStartY === null || !e || !e.changedTouches || !e.changedTouches[0]) return;
                const dy = e.changedTouches[0].clientY - swipeStartY;
                swipeStartY = null;
                if (dy > 55) {
                    const drawer = header.closest('details.hud-drawer');
                    if (drawer) drawer.open = false;
                    updateMobileDrawerState();
                }
            }, { passive: true });
        });

        // 綁定全螢幕背景遮罩（點擊關閉所有開啟的抽屜）
        const backdrop = document.getElementById('hud-drawer-backdrop');
        if (backdrop && !backdrop._bound) {
            backdrop._bound = true;
            backdrop.addEventListener('click', () => {
                document.querySelectorAll('details.hud-drawer').forEach(d => {
                    d.open = false;
                });
                updateMobileDrawerState();
            });
        }

        // 綁定行動端抽屜頂部專屬關閉鈕 (✕)
        document.querySelectorAll('.drawer-mobile-close-btn').forEach(btn => {
            if (btn._bound) return;
            btn._bound = true;
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const drawer = btn.closest('details.hud-drawer');
                if (drawer) drawer.open = false;
                updateMobileDrawerState();
            });
        });

        ['.hud-drawer-left', '.hud-drawer-right'].forEach(selector => {
            const stack = document.querySelector(selector);
            if (!stack) return;
            const drawers = Array.from(stack.querySelectorAll(':scope > details.hud-drawer'));
            drawers.forEach(drawer => {
                drawer.addEventListener('toggle', () => {
                    updateMobileDrawerState();
                });

                if (drawer._accordionBound) return;
                drawer._accordionBound = true;
                const summary = drawer.querySelector(':scope > summary');
                if (!summary) return;
                summary.addEventListener('click', () => {
                    // 若點擊前為收合狀態，代表即將展開 -> 預先收合同側（手機端則收合全場）其他已展開的抽屜
                    if (!drawer.open) {
                        const isMobile = (window.innerWidth <= 768);
                        if (isMobile) {
                            document.querySelectorAll('details.hud-drawer').forEach(other => {
                                if (other !== drawer && other.open) other.open = false;
                            });
                        } else {
                            drawers.forEach(other => {
                                if (other !== drawer && other.open) other.open = false;
                            });
                        }
                        if (drawer.id === 'log-panel-details' && typeof window.scrollLogToBottom === 'function') {
                            setTimeout(window.scrollLogToBottom, 60);
                        }
                    }
                    setTimeout(updateMobileDrawerState, 30);
                });
            });
        });
    }

    // 左右兩側懸浮抽屜／獨立浮動視窗管理系統 (Floating Windows Manager)
    const HUD_LAYOUT_STORAGE_KEY = 'eaten_hud_windows_layout';
    let highestWindowZ = 85;

    function getHudWindowDefaults() {
        const isWide = (window.innerWidth >= 1200);
        const leftWidth = isWide ? 260 : 230;
        const rightWidth = isWide ? 260 : 230;
        const rightX = Math.max(leftWidth + 40, window.innerWidth - rightWidth - 16);
        return {
            'log-panel-details': { x: 16, y: 70, height: 320, open: false },
            'scores-panel-details': { x: 16, y: 410, height: 280, open: false },
            'players-panel-details': { x: 16, y: 710, height: 240, open: false },
            'evo-panel-details': { x: rightX, y: 70, height: 360, open: true },
            'played-panel-details': { x: rightX, y: 450, height: 280, open: false }
        };
    }

    function loadHudWindowsLayout() {
        try {
            const raw = localStorage.getItem(HUD_LAYOUT_STORAGE_KEY);
            if (raw) return JSON.parse(raw);
        } catch (_) {}
        return {};
    }

    function saveHudWindowsLayout(layout) {
        try {
            localStorage.setItem(HUD_LAYOUT_STORAGE_KEY, JSON.stringify(layout));
        } catch (_) {}
    }

    function bringHudWindowToFront(drawer) {
        if (!drawer) return;
        highestWindowZ += 1;
        drawer.style.setProperty('--window-z-index', highestWindowZ);
        document.querySelectorAll('details.hud-drawer').forEach(d => {
            d.classList.toggle('is-focused-window', d === drawer);
        });
    }

    function clampWindowPosition(x, y, w, h) {
        const minX = 6;
        const maxX = Math.max(minX, window.innerWidth - (w || 190) - 6);
        const minY = 56;
        const maxY = Math.max(minY, window.innerHeight - (h || 48) - 10);
        return {
            x: Math.max(minX, Math.min(x, maxX)),
            y: Math.max(minY, Math.min(y, maxY))
        };
    }

    function clampWindowHeight(h) {
        if (!h) return null;
        const minH = 110;
        const maxH = Math.max(minH, window.innerHeight - 150);
        return Math.max(minH, Math.min(h, maxH));
    }

    function resetHudWindowsLayout() {
        try { localStorage.removeItem(HUD_LAYOUT_STORAGE_KEY); } catch (_) {}
        const defaults = getHudWindowDefaults();
        const isDesktop = (window.innerWidth > 768);
        document.querySelectorAll('details.hud-drawer').forEach(drawer => {
            const def = defaults[drawer.id];
            if (!def) return;
            if (isDesktop) {
                drawer.open = !!def.open;
                drawer.style.left = `${Math.round(def.x)}px`;
                drawer.style.top = `${Math.round(def.y)}px`;
                if (def.height) {
                    drawer.style.setProperty('--drawer-custom-height', `${Math.round(def.height)}px`);
                } else {
                    drawer.style.removeProperty('--drawer-custom-height');
                }
            } else {
                drawer.style.removeProperty('left');
                drawer.style.removeProperty('top');
                drawer.style.removeProperty('--drawer-custom-height');
                drawer.open = false;
            }
        });
        if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
            window.gameAudio.playClick();
        }
    }
    window.resetHudWindowsLayout = resetHudWindowsLayout;

    // 左右兩側懸浮抽屜／視窗管理與行動端 Bottom Sheet 開關管理
    function initHudDrawerAccordions() {
        const isMobileInit = (window.innerWidth <= 768);
        if (isMobileInit) {
            // 手機版載入時預先收合所有抽屜，確保鐘面不被遮擋
            document.querySelectorAll('details.hud-drawer').forEach(d => {
                d.open = false;
            });
            document.body.classList.remove('mobile-drawer-open');
        }

        const updateMobileDrawerState = () => {
            if (window.innerWidth <= 768) {
                const anyOpen = Array.from(document.querySelectorAll('details.hud-drawer')).some(d => d.open);
                document.body.classList.toggle('mobile-drawer-open', anyOpen);
            } else {
                document.body.classList.remove('mobile-drawer-open');
            }
            document.querySelectorAll('#mobile-bottom-shortcut-bar .mobile-shortcut-btn').forEach(btn => {
                const targetId = btn.dataset ? btn.dataset.drawerTarget : btn.getAttribute('data-drawer-target');
                const target = targetId ? document.getElementById(targetId) : null;
                const isOpen = !!(target && target.open);
                if (btn.classList) btn.classList.toggle('is-active', isOpen);
                if (typeof btn.setAttribute === 'function') btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            });
        };

        // 綁定行動端底部拇指友善抽屜捷徑列
        document.querySelectorAll('#mobile-bottom-shortcut-bar .mobile-shortcut-btn').forEach(btn => {
            if (btn._mobileBarBound) return;
            btn._mobileBarBound = true;
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const targetId = btn.dataset ? btn.dataset.drawerTarget : btn.getAttribute('data-drawer-target');
                const target = targetId ? document.getElementById(targetId) : null;
                if (!target) return;

                const willOpen = !target.open;
                document.querySelectorAll('details.hud-drawer').forEach(other => {
                    if (other !== target && other.open) other.open = false;
                });
                target.open = willOpen;
                if (willOpen && target.id === 'log-panel-details' && typeof window.scrollLogToBottom === 'function') {
                    setTimeout(window.scrollLogToBottom, 60);
                }
                if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
                    window.gameAudio.playClick();
                }
                updateMobileDrawerState();
            });
        });

        // 綁定行動端 Bottom Sheet 頂部把手下滑手勢關閉
        document.querySelectorAll('.drawer-mobile-header').forEach(header => {
            if (header._swipeCloseBound) return;
            header._swipeCloseBound = true;
            let swipeStartY = null;
            header.addEventListener('touchstart', (e) => {
                if (e && e.touches && e.touches[0]) {
                    swipeStartY = e.touches[0].clientY;
                }
            }, { passive: true });
            header.addEventListener('touchend', (e) => {
                if (swipeStartY === null || !e || !e.changedTouches || !e.changedTouches[0]) return;
                const dy = e.changedTouches[0].clientY - swipeStartY;
                swipeStartY = null;
                if (dy > 55) {
                    const drawer = header.closest('details.hud-drawer');
                    if (drawer) drawer.open = false;
                    updateMobileDrawerState();
                }
            }, { passive: true });
        });

        // 綁定全螢幕背景遮罩（點擊關閉所有開啟的抽屜）
        const backdrop = document.getElementById('hud-drawer-backdrop');
        if (backdrop && !backdrop._bound) {
            backdrop._bound = true;
            backdrop.addEventListener('click', () => {
                document.querySelectorAll('details.hud-drawer').forEach(d => {
                    d.open = false;
                });
                updateMobileDrawerState();
            });
        }

        // 綁定行動端抽屜頂部專屬關閉鈕 (✕)
        document.querySelectorAll('.drawer-mobile-close-btn').forEach(btn => {
            if (btn._bound) return;
            btn._bound = true;
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const drawer = btn.closest('details.hud-drawer');
                if (drawer) drawer.open = false;
                updateMobileDrawerState();
            });
        });

        ['.hud-drawer-left', '.hud-drawer-right'].forEach(selector => {
            const stack = document.querySelector(selector);
            if (!stack) return;
            const drawers = Array.from(stack.querySelectorAll(':scope > details.hud-drawer'));
            drawers.forEach(drawer => {
                drawer.addEventListener('toggle', () => {
                    updateMobileDrawerState();
                    if (window.innerWidth > 768) {
                        const layout = loadHudWindowsLayout();
                        if (!layout[drawer.id]) layout[drawer.id] = {};
                        layout[drawer.id].open = drawer.open;
                        saveHudWindowsLayout(layout);
                    }
                });

                if (drawer._accordionBound) return;
                drawer._accordionBound = true;
                const summary = drawer.querySelector(':scope > summary');
                if (!summary) return;
                summary.addEventListener('click', () => {
                    const isMobile = (window.innerWidth <= 768);
                    if (!drawer.open) {
                        if (isMobile) {
                            document.querySelectorAll('details.hud-drawer').forEach(other => {
                                if (other !== drawer && other.open) other.open = false;
                            });
                        }
                        if (drawer.id === 'log-panel-details' && typeof window.scrollLogToBottom === 'function') {
                            setTimeout(window.scrollLogToBottom, 60);
                        }
                    }
                    setTimeout(updateMobileDrawerState, 30);
                });
            });
        });
    }

    // 獨立浮動視窗化系統 (桌機拖曳位置、調整高度、點擊置頂與持久化儲存)
    function initHudDrawerResize() {
        const defaults = getHudWindowDefaults();
        const savedLayout = loadHudWindowsLayout();
        const isDesktop = (window.innerWidth > 768);

        const drawers = Array.from(document.querySelectorAll('details.hud-drawer'));

        // 1. 初始化各視窗座標、高度與摺疊狀態
        drawers.forEach(drawer => {
            const def = defaults[drawer.id] || { x: 20, y: 80, height: 260, open: false };
            const saved = savedLayout[drawer.id] || {};
            const initialX = (typeof saved.x === 'number') ? saved.x : def.x;
            const initialY = (typeof saved.y === 'number') ? saved.y : def.y;
            const initialH = clampWindowHeight((typeof saved.height === 'number') ? saved.height : def.height);
            const initialOpen = (typeof saved.open === 'boolean') ? saved.open : def.open;

            if (isDesktop) {
                const clamped = clampWindowPosition(initialX, initialY, 240, initialH);
                drawer.style.left = `${Math.round(clamped.x)}px`;
                drawer.style.top = `${Math.round(clamped.y)}px`;
                if (initialH) drawer.style.setProperty('--drawer-custom-height', `${Math.round(initialH)}px`);
                drawer.open = !!initialOpen;
            }

            // 點擊視窗內任意元素立即置頂 z-index
            drawer.addEventListener('pointerdown', () => {
                if (window.innerWidth > 768) {
                    bringHudWindowToFront(drawer);
                }
            }, { passive: true });

            if (drawer._windowSetupDone) return;
            drawer._windowSetupDone = true;

            const summary = drawer.querySelector(':scope > summary');

            // 2. 新增標題列拖曳把手 (Drag Handle)
            if (summary && !summary.querySelector('.side-panel-drag-handle')) {
                const dragHandle = document.createElement('span');
                dragHandle.className = 'side-panel-drag-handle';
                dragHandle.title = '拖曳移動視窗';
                dragHandle.setAttribute('aria-label', '拖曳移動視窗');
                dragHandle.innerHTML = '<span class="material-symbols-outlined">drag_indicator</span>';
                summary.insertBefore(dragHandle, summary.firstChild);

                // 綁定標題列拖曳移動視窗 (阻斷冒泡避免干擾 PixiJS 鐘面平移)
                const bindWindowMove = (targetEl) => {
                    targetEl.addEventListener('pointerdown', (e) => {
                        if (window.innerWidth <= 768) return;
                        if (e.button !== 0 && e.pointerType === 'mouse') return;
                        // 若點擊了尺寸按鈕或把手之外的特定互動元素，不觸發拖曳
                        if (e.target && e.target.closest && e.target.closest('.drawer-size-btn-group, .btn-size-reset')) return;

                        e.preventDefault();
                        e.stopPropagation(); // 關鍵阻斷：防止冒泡至 PixiJS 鐘面或觸發 summary 折疊
                        bringHudWindowToFront(drawer);

                        const startPointerX = e.clientX;
                        const startPointerY = e.clientY;
                        const rect = drawer.getBoundingClientRect();
                        const startLeft = rect.left;
                        const startTop = rect.top;
                        const drawerW = rect.width;
                        const drawerH = rect.height;

                        let currentLeft = startLeft;
                        let currentTop = startTop;
                        let hasMoved = false;

                        drawer.classList.add('is-moving');
                        document.body.classList.add('hud-window-moving');
                        try { targetEl.setPointerCapture(e.pointerId); } catch (_) {}

                        const onPointerMove = (moveEvt) => {
                            const dx = moveEvt.clientX - startPointerX;
                            const dy = moveEvt.clientY - startPointerY;
                            if (!hasMoved && Math.hypot(dx, dy) > 4) {
                                hasMoved = true;
                            }
                            const nextX = startLeft + dx;
                            const nextY = startTop + dy;
                            const clamped = clampWindowPosition(nextX, nextY, drawerW, drawerH);
                            currentLeft = clamped.x;
                            currentTop = clamped.y;
                            drawer.style.left = `${Math.round(currentLeft)}px`;
                            drawer.style.top = `${Math.round(currentTop)}px`;
                        };

                        const onPointerUp = (upEvt) => {
                            drawer.classList.remove('is-moving');
                            document.body.classList.remove('hud-window-moving');
                            try { targetEl.releasePointerCapture(upEvt.pointerId); } catch (_) {}
                            window.removeEventListener('pointermove', onPointerMove);
                            window.removeEventListener('pointerup', onPointerUp);
                            window.removeEventListener('pointercancel', onPointerUp);

                            if (hasMoved) {
                                const layout = loadHudWindowsLayout();
                                if (!layout[drawer.id]) layout[drawer.id] = {};
                                layout[drawer.id].x = Math.round(currentLeft);
                                layout[drawer.id].y = Math.round(currentTop);
                                saveHudWindowsLayout(layout);
                            }
                        };

                        window.addEventListener('pointermove', onPointerMove);
                        window.addEventListener('pointerup', onPointerUp);
                        window.addEventListener('pointercancel', onPointerUp);
                    });
                };

                bindWindowMove(dragHandle);
            }

            // 3. 注入底部高度調整把手 (Resize Handle - 專注調整高度與最小/最大夾緊)
            let edgeBottom = drawer.querySelector('.hud-drawer-resizer.resizer-bottom');
            if (!edgeBottom) {
                edgeBottom = document.createElement('div');
                edgeBottom.className = 'hud-drawer-resizer resizer-edge resizer-bottom';
                edgeBottom.title = '拖曳調整高度';
                edgeBottom.setAttribute('aria-label', '拖曳調整高度');
                drawer.appendChild(edgeBottom);
            }

            edgeBottom.addEventListener('pointerdown', (e) => {
                if (window.innerWidth <= 768) return;
                if (!drawer.open) return;
                e.preventDefault();
                e.stopPropagation(); // 阻斷冒泡至鐘面平移
                bringHudWindowToFront(drawer);

                const startY = e.clientY;
                const rect = drawer.getBoundingClientRect();
                const startHeight = rect.height;

                drawer.classList.add('is-resizing');
                document.body.classList.add('hud-drawer-resizing');
                try { edgeBottom.setPointerCapture(e.pointerId); } catch (_) {}

                let currentH = startHeight;

                const onPointerMove = (moveEvt) => {
                    const dy = moveEvt.clientY - startY;
                    currentH = clampWindowHeight(startHeight + dy);
                    drawer.style.setProperty('--drawer-custom-height', `${Math.round(currentH)}px`);
                };

                const onPointerUp = (upEvt) => {
                    drawer.classList.remove('is-resizing');
                    document.body.classList.remove('hud-drawer-resizing');
                    try { edgeBottom.releasePointerCapture(upEvt.pointerId); } catch (_) {}
                    window.removeEventListener('pointermove', onPointerMove);
                    window.removeEventListener('pointerup', onPointerUp);
                    window.removeEventListener('pointercancel', onPointerUp);

                    const layout = loadHudWindowsLayout();
                    if (!layout[drawer.id]) layout[drawer.id] = {};
                    layout[drawer.id].height = Math.round(currentH);
                    saveHudWindowsLayout(layout);
                };

                window.addEventListener('pointermove', onPointerMove);
                window.addEventListener('pointerup', onPointerUp);
                window.addEventListener('pointercancel', onPointerUp);
            });

            // 雙擊高度把手重設高度
            edgeBottom.addEventListener('dblclick', (e) => {
                e.preventDefault();
                e.stopPropagation();
                drawer.style.removeProperty('--drawer-custom-height');
                const layout = loadHudWindowsLayout();
                if (layout[drawer.id]) {
                    delete layout[drawer.id].height;
                    saveHudWindowsLayout(layout);
                }
            });

            // 綁定 summary 內的尺寸重設按鈕 (↺)
            const resetBtn = drawer.querySelector('.btn-size-reset');
            if (resetBtn && !resetBtn._bound) {
                resetBtn._bound = true;
                resetBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    drawer.style.removeProperty('--drawer-custom-height');
                    const layout = loadHudWindowsLayout();
                    if (layout[drawer.id]) {
                        delete layout[drawer.id].height;
                        saveHudWindowsLayout(layout);
                    }
                });
            }
        });

        // 視窗尺寸改變時自動夾緊回可視區
        window.addEventListener('resize', () => {
            const isNowDesktop = (window.innerWidth > 768);
            if (!isNowDesktop) {
                drawers.forEach(drawer => {
                    drawer.style.removeProperty('left');
                    drawer.style.removeProperty('top');
                });
                return;
            }
            const layout = loadHudWindowsLayout();
            drawers.forEach(drawer => {
                const rect = drawer.getBoundingClientRect();
                const curLeft = parseFloat(drawer.style.left) || rect.left;
                const curTop = parseFloat(drawer.style.top) || rect.top;
                const clamped = clampWindowPosition(curLeft, curTop, rect.width, rect.height);
                drawer.style.left = `${Math.round(clamped.x)}px`;
                drawer.style.top = `${Math.round(clamped.y)}px`;

                const curH = parseFloat(drawer.style.getPropertyValue('--drawer-custom-height'));
                if (curH) {
                    const clampedH = clampWindowHeight(curH);
                    drawer.style.setProperty('--drawer-custom-height', `${Math.round(clampedH)}px`);
                }

                if (!layout[drawer.id]) layout[drawer.id] = {};
                layout[drawer.id].x = Math.round(clamped.x);
                layout[drawer.id].y = Math.round(clamped.y);
            });
            saveHudWindowsLayout(layout);
        });

        // 綁定設定面板或全域提供的「重設視窗版面」按鈕
        const resetLayoutBtn = document.getElementById('reset-window-layout-btn');
        if (resetLayoutBtn && !resetLayoutBtn._bound) {
            resetLayoutBtn._bound = true;
            resetLayoutBtn.addEventListener('click', (e) => {
                e.preventDefault();
                resetHudWindowsLayout();
            });
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        const host = document.getElementById('modern-board');
        if (!host) return;
        Board.init(host);
        hookUpdateUI();
        initHudDrawerAccordions();
        initHudDrawerResize();

        if (window.globalGameState) {
            Board.render(window.globalGameState);
        }
    });

    window.Board = Board;
    hookUpdateUI();
})();
