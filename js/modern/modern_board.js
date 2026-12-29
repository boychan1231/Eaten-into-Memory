// modern_board.js
// 現代化星芒機械鐘面渲染層（PixiJS v7）
// 結合階段三的精密咬合齒輪群、微擺暗金鐘擺、十二星芒陣、羅馬時辰環與平滑棋子動畫
(function () {
    const D = 640;                       // 設計座標系 640x640，等比縮放
    const CX = 320, CY = 320, R = 222;   // 鐘面中心與時辰環半徑
    const TOKEN_R = R - 58;              // 棋子所在的內圈半徑
    const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    const GEAR_MIN_SCALE = 0.10;         // 第 1 局起始齒輪轉速倍率 (10%)
    const GEAR_MAX_SCALE = 0.60;         // 最後一局齒輪轉速倍率上限 (60%)
    const GEAR_BOOST_PEAK = 2.2;         // 回合推進時的短暫加速脈衝峰值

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
        cardGold: 0xffd27f,
        goldBorder: 0xd4a017,
        cardBorder: 0x94a3b8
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
        : p.type === '天使' ? '天'
        : (String(p.roleCard).includes('幼') ? '幼' : String(p.roleCard).charAt(0));

    // 棋子標籤顯示名稱：玩家顯示「我」，其他角色顯示完整身分（時魔、時之惡、受詛者、天使、時針、分針、秒針）
    const roleDisplayNameOf = (p, isHuman) => {
        if (isHuman) return '我';
        if (p.type === 'pure') return p.name || '對手';
        if (p.type === '時之惡') return '時之惡';
        if (p.type === '受詛者') return '受詛者';
        if (p.type === '天使') return '天使';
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
        gearSpeedScale: GEAR_MIN_SCALE,
        lastRoundKey: '',
        t: 0,
        textures: {},
        fxFrames: {},
        texturesLoaded: false,
        colorblindMode: false,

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
            isPotentialPan: false,
            isDragging: false,
            startX: 0,
            startY: 0,
            startPanX: 0,
            startPanY: 0,
            hasMoved: false,
            movedCooldown: 0,
            hasMovedResetTimer: null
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
            const zoomEl = document.getElementById('clock-zoom-level');
            if (zoomEl) {
                const z = Number(this.pan.targetZoom || this.pan.zoom || 1.0);
                zoomEl.textContent = `${z.toFixed(1)}×`;
            }
            const btn = document.getElementById('clock-recenter-btn');
            if (!btn) return;
            const isOffset = Math.hypot(this.pan.targetX, this.pan.targetY) > 18 || Math.abs((this.pan.targetZoom || 1.0) - 1.0) > 0.05;
            btn.classList.toggle('is-active', isOffset);
        },

        isPanActive() {
            return this.pan.isDragging || (this.pan.hasMoved && Date.now() < this.pan.movedCooldown);
        },

        getStageMetrics() {
            if (!this.app || !this.app.screen) {
                const w = typeof window !== 'undefined' ? window.innerWidth : 1024;
                const h = typeof window !== 'undefined' ? window.innerHeight : 768;
                return { width: w, height: h, isMobile: w <= 768 || w < h, scale: 1, stageX: 0, stageY: 0 };
            }
            const w = this.app.screen.width;
            const h = this.app.screen.height;
            const isMobile = (w <= 768 || w < h);
            const baseDiameter = isMobile
                ? Math.min(w * 0.96, h * 0.84)
                : Math.min(920, h * 0.94, w * 0.92);
            const targetDiameter = baseDiameter;
            const zoom = this.pan.zoom || 1.0;
            const scale = (targetDiameter / D) * zoom;
            const stageX = (w - D * scale) / 2 + (this.pan.x || 0);
            const stageY = (h - D * scale) / 2 + (this.pan.y || 0) - (isMobile ? 16 : 0);
            return { width: w, height: h, isMobile, scale, stageX, stageY };
        },

        clampPanToViewport() {
            const w = this.app?.screen?.width || (typeof window !== 'undefined' ? window.innerWidth : 800);
            const h = this.app?.screen?.height || (typeof window !== 'undefined' ? window.innerHeight : 800);
            const maxPanX = Math.max(300, w * 0.85);
            const maxPanY = Math.max(300, h * 0.85);
            this.pan.targetX = Math.max(-maxPanX, Math.min(maxPanX, this.pan.targetX || 0));
            this.pan.targetY = Math.max(-maxPanY, Math.min(maxPanY, this.pan.targetY || 0));
            this.pan.x = Math.max(-maxPanX, Math.min(maxPanX, this.pan.x || 0));
            this.pan.y = Math.max(-maxPanY, Math.min(maxPanY, this.pan.y || 0));
        },

        syncStageTransform() {
            if (!this.stage || this.stage.destroyed || !this.stage.transform) return;
            const m = this.getStageMetrics();
            this.stage.scale.set(m.scale);
            this.stage.position.set(m.stageX, m.stageY);
        },

        getClockCenter() {
            if (!this.app || !this.app.view) {
                return { x: window.innerWidth / 2, y: window.innerHeight / 2, radius: 360 };
            }
            const rect = this.app.view.getBoundingClientRect();
            const m = this.getStageMetrics();
            const cx = rect.left + m.width / 2 + (this.pan.x || 0);
            const cy = rect.top + m.height / 2 + (this.pan.y || 0) - (m.isMobile ? 16 : 0);
            return { x: cx, y: cy, radius: (D * m.scale) / 2 };
        },

        getSpotScreenPosition(clockPos) {
            if (!this.stage || this.stage.destroyed || !this.stage.transform || !this.app || !this.app.view || !window.PIXI) return null;
            try {
                const p = this.polar(clockPos);
                const globalPos = this.stage.toGlobal(new PIXI.Point(p.x, p.y));
                const rect = this.app.view.getBoundingClientRect();
                return {
                    x: rect.left + globalPos.x,
                    y: rect.top + globalPos.y
                };
            } catch (_) {
                return null;
            }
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

                if (this.pan.hasMovedResetTimer) {
                    clearTimeout(this.pan.hasMovedResetTimer);
                    this.pan.hasMovedResetTimer = null;
                }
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
                    if (this.pan.hasMovedResetTimer) {
                        clearTimeout(this.pan.hasMovedResetTimer);
                    }
                    this.pan.hasMovedResetTimer = setTimeout(() => {
                        this.pan.hasMovedResetTimer = null;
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
                    e.stopPropagation();
                    this.zoomBy(1.22);
                });
            }
            const zoomOutBtn = document.getElementById('clock-zoom-out-btn');
            if (zoomOutBtn && !zoomOutBtn._bound) {
                zoomOutBtn._bound = true;
                zoomOutBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    this.zoomBy(0.82);
                });
            }
            const recenterBtn = document.getElementById('clock-recenter-btn');
            if (recenterBtn && !recenterBtn._bound) {
                recenterBtn._bound = true;
                recenterBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    this.recenter();
                });
            }
            this.updateRecenterBtn();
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
                'p_sin': 'assets/player/p_soul_sin.png',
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
                // 共用 config.js 定義的內嵌 Base64 DataURI，避免 file:/// 跨域 CORS 阻擋
                const sparkSrc = (typeof window !== 'undefined' && window.HIT_SPARK_BASE64)
                    || (typeof DEFAULT_HIT_SPARK_BASE64 !== 'undefined' ? DEFAULT_HIT_SPARK_BASE64 : null);
                if (!sparkSrc) return;
                const baseTex = PIXI.BaseTexture.from(sparkSrc);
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
                    baseTex.once('error', () => {});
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
            const decorativeLayers = new Set(['bg', 'dust', 'gears', 'pendulum', 'rings', 'hands', 'lines']);
            ['bg', 'dust', 'gears', 'pendulum', 'rings', 'hands', 'lines', 'spots', 'center', 'tokens'].forEach(k => {
                const layer = new PIXI.Container();
                if (decorativeLayers.has(k)) {
                    layer.interactiveChildren = false;
                    if ('eventMode' in layer) layer.eventMode = 'none';
                }
                this.L[k] = layer;
                this.stage.addChild(layer);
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

            this.host = host;
            if (window.ResizeObserver) {
                this._ro = new ResizeObserver(() => {
                    this.syncRendererSize(true);
                });
                this._ro.observe(host);
            }
            if (!this._viewportEventsBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                this._viewportEventsBound = true;
                const handleViewportChange = () => {
                    this.syncRendererSize(true);
                    if (typeof window.requestAnimationFrame === 'function') {
                        window.requestAnimationFrame(() => this.syncRendererSize(true));
                    }
                };
                window.addEventListener('resize', handleViewportChange);
                window.addEventListener('orientationchange', handleViewportChange);
                if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
                    window.visualViewport.addEventListener('resize', handleViewportChange);
                }
            }
            this.app.ticker.add(dt => this.onTick(dt));
        },

        // ---------- 1. 背景微光與微塵（與純黑網頁背景無縫融合） ----------
        syncRendererSize(forceEmit = false) {
            if (!this.app || !this.host) return;
            const hw = Math.round(this.host.clientWidth);
            const hh = Math.round(this.host.clientHeight);
            const resized = (hw > 0 && hh > 0 && (hw !== this.app.screen.width || hh !== this.app.screen.height));
            if (resized) {
                this.app.renderer.resize(hw, hh);
            }
            if (resized || forceEmit) {
                this.clampPanToViewport();
                this.syncStageTransform();
                if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
                    try {
                        window.dispatchEvent(new CustomEvent('modernboard:layoutchange', { detail: this.getClockCenter() }));
                    } catch (_) {}
                }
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

        // 依當前局數計算目標齒輪轉速倍率：第 1 局 10% 起步，每局等幅加速，最終局達 60%
        getTargetGearSpeedScale(gs) {
            if (!gs) return GEAR_MIN_SCALE;
            let totalRounds = 5;
            if (Array.isArray(gs.players) && gs.players.length > 1) {
                totalRounds = gs.players.length;
            } else if (typeof window.isPureMode === 'function' && window.isPureMode(gs.gameMode)) {
                totalRounds = typeof window.getPurePlayerCount === 'function'
                    ? window.getPurePlayerCount(gs.gameMode)
                    : 4;
            } else if (gs.gameMode === '3P') {
                totalRounds = 3;
            } else if (gs.gameMode === '4P') {
                totalRounds = 4;
            }
            const currentRound = Math.max(1, Number(gs.gameRound) || 1);
            const denom = Math.max(1, totalRounds - 1);
            const progress = Math.max(0, Math.min(1, (currentRound - 1) / denom));
            return GEAR_MIN_SCALE + (GEAR_MAX_SCALE - GEAR_MIN_SCALE) * progress;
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
        safeDestroyNode(obj) {
            if (!obj || obj.destroyed) return;
            if (typeof gsap !== 'undefined' && typeof gsap.killTweensOf === 'function') {
                try {
                    gsap.killTweensOf(obj);
                    if (obj.transform) {
                        if (obj.position) gsap.killTweensOf(obj.position);
                        if (obj.scale) gsap.killTweensOf(obj.scale);
                    }
                } catch (_) {}
            }
            try {
                if ('eventMode' in obj) obj.eventMode = 'none';
                obj.interactiveChildren = false;
                if (typeof obj.removeAllListeners === 'function') obj.removeAllListeners();
                obj.destroy({ children: true });
            } catch (_) {}
        },
        clear(layer) {
            if (!layer || !Array.isArray(layer.children)) return;
            layer.children.slice().forEach(c => this.safeDestroyNode(c));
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
                this.gearBoost = GEAR_BOOST_PEAK;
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
            if (sinMode) {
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
                    const dx = p.x - CX;
                    const dy = p.y - CY;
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

                const isSpotAllowed = !(
                    isTarget &&
                    window.TutorialModeManager &&
                    typeof window.TutorialModeManager.isHourCardAllowed === 'function' &&
                    !window.TutorialModeManager.isHourCardAllowed(spot.position, gs)
                );

                if (isTarget && isSpotAllowed) {
                    node.eventMode = 'static';
                    node.cursor = 'pointer';
                    let downX = 0, downY = 0, downPointerId = null;
                    node.on('pointerdown', (e) => {
                        downX = e.global.x;
                        downY = e.global.y;
                        downPointerId = e.pointerId !== undefined ? e.pointerId : null;
                    });
                    const triggerSpotChoice = () => {
                        if (this.isPanActive()) return;
                        const now = Date.now();
                        if (now - (this._lastHourPickTs || 0) < 120) return;
                        this._lastHourPickTs = now;
                        const targetPos = spot.position;
                        // 推遲至當前 PixiJS pointerup 事件傳播結束後再觸發重繪與節點銷毀，避免 EventBoundary 存取已銷毀節點 transform
                        setTimeout(() => {
                            const gsNow = this.gs || window.globalGameState || (typeof gameState !== 'undefined' ? gameState : null);
                            if (!gsNow || !gsNow.waitingHourChoice) return;
                            const cards = gsNow.currentDrawnHourCards || [];
                            const idx = cards.findIndex(c => c.number === targetPos);
                            if (idx >= 0) {
                                const fn = (typeof window.handleHumanHourCardChoice === 'function')
                                    ? window.handleHumanHourCardChoice
                                    : (typeof handleHumanHourCardChoice === 'function' ? handleHumanHourCardChoice : null);
                                if (!fn) return;
                                fn(gsNow, idx);
                            }
                        }, 0);
                    };
                    node.on('pointerup', (e) => {
                        const matchesPtr = (downPointerId === null || e.pointerId === undefined || e.pointerId === downPointerId);
                        downPointerId = null;
                        if (!matchesPtr) return;
                        const dist = Math.hypot(e.global.x - downX, e.global.y - downY);
                        if (dist < 10) triggerSpotChoice();
                    });
                    node.on('pointerupoutside', () => { downPointerId = null; });
                    node.on('pointerover', () => { if (!node.destroyed && node.transform && !this.pan.isDragging) node.scale.set(1.1); });
                    node.on('pointerout', () => { if (!node.destroyed && node.transform) node.scale.set(1); });
                    this.pulses.push(g);
                } else if (isTarget && !isSpotAllowed) {
                    node.alpha = 0.35;
                }
                this.L.spots.addChild(node);
            });

            // 5P 模式於外環頂部顯示受詛者記憶晶石鎖定總進度 (X/12)
            if (gs.gameMode === '5P' || gs.gameMode === '5P_ANGEL') {
                let lockedCount = 0;
                (gs.clockFace || []).forEach(s => {
                    (s.cards || []).forEach(c => {
                        if (c && c.isPrecious && c.isLocked) lockedCount++;
                    });
                });
                const meter = this.text(`◈ 記憶鎖定 ${lockedCount}/12`, 11, lockedCount >= 12 ? 0xffd166 : 0x7dd3fc, '700');
                meter.position.set(CX, Math.max(18, CY - R - 54));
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
                const age = this.text(card.ageGroup || '', 9.5, 0x4a5170, '600'); age.y = 14; c.addChild(age);
                if (card.isPrecious) { const st = this.text('★', 13.5, 0x6b4700, '900'); st.y = 26.5; c.addChild(st); }

                if (waitingHour) {
                    const isCenterCardAllowed = !(
                        window.TutorialModeManager &&
                        typeof window.TutorialModeManager.isHourCardAllowed === 'function' &&
                        !window.TutorialModeManager.isHourCardAllowed(card.number, gs)
                    );
                    if (!isCenterCardAllowed) {
                        c.alpha = 0.32;
                    } else {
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
                        let downX = 0, downY = 0, downPointerId = null;
                        c.on('pointerdown', (e) => {
                            downX = e.global.x;
                            downY = e.global.y;
                            downPointerId = e.pointerId !== undefined ? e.pointerId : null;
                        });
                        const triggerCardChoice = () => {
                            if (this.isPanActive()) return;
                            const now = Date.now();
                            if (now - (this._lastHourPickTs || 0) < 120) return;
                            this._lastHourPickTs = now;
                            const cardNumber = card.number;
                            const fallbackIdx = i;
                            // 推遲至當前 PixiJS pointerup 事件傳播結束後再觸發重繪與節點銷毀
                            setTimeout(() => {
                                const gsNow = this.gs || window.globalGameState || (typeof gameState !== 'undefined' ? gameState : null);
                                if (!gsNow || !gsNow.waitingHourChoice) return;
                                const fn = (typeof window.handleHumanHourCardChoice === 'function')
                                    ? window.handleHumanHourCardChoice
                                    : (typeof handleHumanHourCardChoice === 'function' ? handleHumanHourCardChoice : null);
                                if (!fn) return;
                                const cards = gsNow.currentDrawnHourCards || [];
                                const resolvedIdx = cards.findIndex(item => item && item.number === cardNumber);
                                fn(gsNow, resolvedIdx >= 0 ? resolvedIdx : fallbackIdx);
                            }, 0);
                        };
                        c.on('pointerup', (e) => {
                            const matchesPtr = (downPointerId === null || e.pointerId === undefined || e.pointerId === downPointerId);
                            downPointerId = null;
                            if (!matchesPtr) return;
                            const dist = Math.hypot(e.global.x - downX, e.global.y - downY);
                            if (dist < 10) triggerCardChoice();
                        });
                        c.on('pointerupoutside', () => { downPointerId = null; });
                        c.on('pointerover', () => { if (!c.destroyed && c.transform && !this.pan.isDragging) c.scale.set(1.07); });
                        c.on('pointerout', () => { if (!c.destroyed && c.transform) c.scale.set(1); });
                    }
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

        // ---------- 色盲模式開關（僅開啟時顯示幾何剪影底盤與漢字角標） ----------
        setColorblindMode(enabled) {
            const next = !!enabled;
            if (this.colorblindMode === next) return;
            this.colorblindMode = next;
            if (window.globalGameState) {
                const humanId = (window.getEffectiveHumanPlayerId && window.getEffectiveHumanPlayerId()) || 'SM_1';
                this.syncTokens(window.globalGameState, humanId, true);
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
            else if (p.type === '天使') texKey = isHuman ? 'p_angel' : 'angel';
            else if (p.roleCard === '時針') texKey = isHuman ? 'p_hour' : 'hour';
            else if (p.roleCard === '分針') texKey = isHuman ? 'p_min' : 'min';
            else if (p.roleCard === '秒針') texKey = isHuman ? 'p_sec' : 'sec';

            const isColorblind = Boolean(this.colorblindMode || (typeof window !== 'undefined' && window.GAME_CONFIG && window.GAME_CONFIG.colorblindMode));

            // 辨識角色幾何輪廓與色盲友善高對比標記（僅在色盲模式開啟時套用）
            let roleShape = 'demon';
            let roleChar = '幼';
            let strokeColor = 0xb084cc; // 幽紫
            let fillColor = 0x24123a;

            if (isColorblind) {
                if (p.type === '時之惡' || texKey.includes('sin')) {
                    roleShape = 'sin';
                    roleChar = '惡';
                    strokeColor = 0xff4757; // 緋紅
                    fillColor = 0x3a0812;
                } else if (p.type === '受詛者' || texKey.includes('scz')) {
                    roleShape = 'scz';
                    roleChar = '詛';
                    strokeColor = 0x00d2d3; // 冷青
                    fillColor = 0x06282e;
                } else if (p.type === '天使' || texKey.includes('angel')) {
                    roleShape = 'angel';
                    roleChar = '天';
                    strokeColor = 0xd6f5ff; // 聖光羽白
                    fillColor = 0x10283d;
                } else if (p.roleCard === '時針' || texKey.includes('hour')) {
                    roleShape = 'hour';
                    roleChar = '時';
                    strokeColor = 0xfeca57; // 曜金
                    fillColor = 0x382200;
                } else if (p.roleCard === '分針' || texKey.includes('min')) {
                    roleShape = 'min';
                    roleChar = '分';
                    strokeColor = 0x2ed573; // 翠綠
                    fillColor = 0x042e20;
                } else if (p.roleCard === '秒針' || texKey.includes('sec')) {
                    roleShape = 'sec';
                    roleChar = '秒';
                    strokeColor = 0xfffa65; // 星黃
                    fillColor = 0x3a2c00;
                }

                // 1. 底層幾何剪影底盤 (幾何剪影外觀在色盲模式下強化輪廓辨識)
                const plateG = new PIXI.Graphics();
                plateG.lineStyle(2.5, strokeColor, 0.95);
                plateG.beginFill(fillColor, 0.88);

                if (roleShape === 'demon') {
                    // 幼體：雙角圓輪
                    plateG.drawCircle(0, 0, 22);
                    plateG.moveTo(-16, -12); plateG.lineTo(-12, -23); plateG.lineTo(-7, -16);
                    plateG.moveTo(7, -16); plateG.lineTo(12, -23); plateG.lineTo(16, -12);
                } else if (roleShape === 'sin') {
                    // 時之惡：倒尖銳三角
                    plateG.moveTo(0, 26); plateG.lineTo(-24, -18); plateG.lineTo(24, -18); plateG.closePath();
                } else if (roleShape === 'scz') {
                    // 受詛者：六角高壘壁盾
                    plateG.moveTo(-20, -18); plateG.lineTo(20, -18); plateG.lineTo(22, 6); plateG.lineTo(0, 26); plateG.lineTo(-22, 6); plateG.closePath();
                } else if (roleShape === 'angel') {
                    // 天使：羽翼圓環聖徽
                    plateG.drawCircle(0, 0, 21);
                    plateG.moveTo(-25, -4); plateG.lineTo(-15, -14); plateG.lineTo(-18, 4); plateG.closePath();
                    plateG.moveTo(25, -4); plateG.lineTo(15, -14); plateG.lineTo(18, 4); plateG.closePath();
                } else if (roleShape === 'hour') {
                    // 時針：厚重方輪八角
                    const s = 16, b = 23;
                    plateG.moveTo(-s, -b); plateG.lineTo(s, -b); plateG.lineTo(b, -s); plateG.lineTo(b, s); plateG.lineTo(s, b); plateG.lineTo(-s, b); plateG.lineTo(-b, s); plateG.lineTo(-b, -s); plateG.closePath();
                } else if (roleShape === 'min') {
                    // 分針：菱形尖角箭頭
                    plateG.moveTo(0, -27); plateG.lineTo(22, 0); plateG.lineTo(0, 27); plateG.lineTo(-22, 0); plateG.closePath();
                } else if (roleShape === 'sec') {
                    // 秒針：四芒銳角星
                    plateG.moveTo(0, -27); plateG.lineTo(8, -8); plateG.lineTo(27, 0); plateG.lineTo(8, 8); plateG.lineTo(0, 27); plateG.lineTo(-8, 8); plateG.lineTo(-27, 0); plateG.lineTo(-8, -8); plateG.closePath();
                }
                plateG.endFill();

                if (isHuman) {
                    // 玩家專屬金色光環與外輪廓
                    plateG.lineStyle(1.8, 0xffd27f, 0.9);
                    plateG.drawCircle(0, 0, 30);
                }
                c.addChild(plateG);
            }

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
            } else if (p.type === '天使') {
                // 新角色基礎骨架：以程式繪製聖光棋子徽記，無須依賴外部圖檔
                const angelG = new PIXI.Graphics();
                if (isHuman && !isColorblind) {
                    angelG.lineStyle(2, 0xffd27f, 0.9);
                    angelG.drawCircle(0, 0, 23);
                }
                angelG.lineStyle(2, 0xd6f5ff, 0.95);
                angelG.beginFill(0x132b45, 0.92);
                angelG.drawCircle(0, 0, 18);
                angelG.endFill();
                angelG.lineStyle(1.4, 0xffffff, 0.95);
                angelG.beginFill(0xd6f5ff, 0.95);
                angelG.moveTo(0, -11); angelG.lineTo(3, -3); angelG.lineTo(11, 0); angelG.lineTo(3, 3);
                angelG.lineTo(0, 11); angelG.lineTo(-3, 3); angelG.lineTo(-11, 0); angelG.lineTo(-3, -3); angelG.closePath();
                angelG.endFill();
                c.addChild(angelG);
                if (!isColorblind) {
                    const angelLabel = this.text('天', 10, 0x0b1628, '900');
                    c.addChild(angelLabel);
                }
            } else {
                // 後備方案：無貼圖時以符號標記
                const fallbackTxt = this.text(labelOf(p), 15, col, '800');
                c.addChild(fallbackTxt);
            }

            // 2. 右下角高對比角色漢字微標記與人類玩家高光膠囊（僅在色盲模式開啟時套用）
            if (isColorblind) {
                const badgeG = new PIXI.Graphics();
                badgeG.lineStyle(1.5, strokeColor, 1.0);
                badgeG.beginFill(0x111111, 0.95);
                badgeG.drawCircle(14, 13, 8);
                badgeG.endFill();
                c.addChild(badgeG);

                const badgeTxt = this.text(roleChar, 9.5, 0xffffff, '900');
                badgeTxt.position.set(14, 13);
                c.addChild(badgeTxt);

                // 3. 人類玩家專屬上方「YOU」高光膠囊
                if (isHuman) {
                    const youPill = new PIXI.Graphics();
                    youPill.lineStyle(1, 0xffffff, 0.6);
                    youPill.beginFill(0xffd27f, 0.98);
                    youPill.drawRoundedRect(-14, -32, 28, 12, 6);
                    youPill.endFill();
                    c.addChild(youPill);

                    const youTxt = this.text('YOU', 8, 0x111111, '900');
                    youTxt.position.set(0, -26);
                    c.addChild(youTxt);
                }
            }

            // 支援滑鼠移入微幅彈跳懸停特效
            c.eventMode = 'static';
            c.cursor = 'pointer';
            c.on('pointerover', () => {
                if (!c.destroyed && c.transform && !this.pan.isDragging) c.scale.set(1.15 * (c.targetScale || 1));
            });
            c.on('pointerout', () => {
                if (!c.destroyed && c.transform) c.scale.set(c.targetScale || 1);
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
                    const isColorblind = Boolean(this.colorblindMode || (typeof window !== 'undefined' && window.GAME_CONFIG && window.GAME_CONFIG.colorblindMode));
                    const key = `${tokenKey(p)}|${p.roleCard}|${isHuman}|${this.texturesLoaded ? 'tex' : 'notex'}|${isColorblind ? 'cb' : 'nocb'}`;
                    let node = this.tokens.get(p.id);
                    const prevRoleCard = node ? node.roleCard : null;
                    const prevType = node ? node.playerType : null;
                    const isEvolving = !forceRebuild && node && prevType === '時魔' && p.type === '時魔'
                        && String(prevRoleCard || '').includes('幼')
                        && (p.roleCard === '時針' || p.roleCard === '分針' || p.roleCard === '秒針');
                    const shouldPlayEvolveFx = isEvolving || !!p.justEvolvedFx;
                    if (p.justEvolvedFx) delete p.justEvolvedFx;

                    if (forceRebuild || !node || !node.c || node.c.destroyed || !node.c.transform || node.key !== key) {
                        if (node) {
                            if (node.shakeTl && typeof node.shakeTl.kill === 'function') {
                                try { node.shakeTl.kill(); } catch (_) {}
                                node.shakeTl = null;
                            }
                            if (typeof node.shakeDone === 'function') {
                                node.shakeDone();
                                node.shakeDone = null;
                            }
                            this.safeDestroyNode(node.c);
                        }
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
                    if (node.shakeTl && typeof node.shakeTl.kill === 'function') {
                        try { node.shakeTl.kill(); } catch (_) {}
                        node.shakeTl = null;
                    }
                    if (typeof node.shakeDone === 'function') {
                        node.shakeDone();
                        node.shakeDone = null;
                    }
                    this.safeDestroyNode(node.c);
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
            if (!node || !node.c || node.c.destroyed || !node.c.transform) return;

            const doneSparkFx = (typeof window !== 'undefined' && window.EffectQueue && typeof window.EffectQueue.beginVisualEffect === 'function')
                ? window.EffectQueue.beginVisualEffect(1200)
                : null;
            const spark = new PIXI.AnimatedSprite(frames);
            spark.anchor.set(0.5);
            spark.position.set(0, 0);
            spark.scale.set(opts.scale || 2.35);
            if (typeof opts.tint === 'number') spark.tint = opts.tint;
            spark.blendMode = PIXI.BLEND_MODES.ADD;
            spark.animationSpeed = opts.speed || 0.32;
            spark.loop = false;
            if ('eventMode' in spark) spark.eventMode = 'none';
            spark.onComplete = () => {
                if (doneSparkFx) doneSparkFx();
                if (!spark.destroyed) spark.destroy();
            };
            node.c.addChild(spark);
            spark.play();
        },

        // ---------- 取得角色棋子在螢幕視窗上的像素座標 ----------
        getTokenScreenPosition(playerId) {
            const node = this.tokens.get(playerId);
            if (!node || !node.c || node.c.destroyed || !node.c.transform || !this.app || !this.app.view) return null;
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
            if (!node || !node.c || node.c.destroyed || !node.c.transform) return;
            if (typeof gsap !== 'undefined') {
                const origX = (typeof node.tx === 'number') ? node.tx : node.c.x;
                const origY = (typeof node.ty === 'number') ? node.ty : node.c.y;
                if (node.shakeTl && typeof node.shakeTl.kill === 'function') {
                    try { node.shakeTl.kill(); } catch (_) {}
                    node.shakeTl = null;
                }
                if (typeof node.shakeDone === 'function') {
                    node.shakeDone();
                    node.shakeDone = null;
                }
                gsap.killTweensOf(node.c);
                const targetContainer = node.c;
                const finishShakeFx = (typeof window !== 'undefined' && window.EffectQueue && typeof window.EffectQueue.beginVisualEffect === 'function')
                    ? window.EffectQueue.beginVisualEffect(700)
                    : null;
                const releaseShakeFx = () => {
                    if (finishShakeFx) finishShakeFx();
                    if (node.shakeDone === releaseShakeFx) node.shakeDone = null;
                };
                node.shakeDone = releaseShakeFx;
                const tl = gsap.timeline({
                    onUpdate: () => {
                        if (!targetContainer || targetContainer.destroyed || !targetContainer.transform) {
                            tl.kill();
                            if (node.shakeTl === tl) node.shakeTl = null;
                            releaseShakeFx();
                        }
                    },
                    onComplete: () => {
                        if (node.shakeTl === tl) node.shakeTl = null;
                        releaseShakeFx();
                    },
                    onInterrupt: () => {
                        if (node.shakeTl === tl) node.shakeTl = null;
                        releaseShakeFx();
                    }
                });
                node.shakeTl = tl;
                tl.to(targetContainer, { x: origX + (Math.random() > 0.5 ? 9 : -9), duration: 0.05, yoyo: true, repeat: 4 })
                  .to(targetContainer, { x: origX, y: origY, duration: 0.05 });
            }
        },

        // ---------- 時之惡牽引線 ----------
        computeSinPairs(gs) {
            this.sinPairs = [];
            if (gs.sinTargetingMode !== 'sin' || gs.gameMode === '3P') return;
            const sin = (gs.players || []).find(p => p.type === '時之惡' && !p.isEjected);
            if (!sin || typeof sin.currentClockPosition !== 'number') return;
            const targets = gs.players.filter(p =>
                (p.type === '時魔' || p.type === '受詛者' || p.type === '天使') && !p.isEjected && typeof p.currentClockPosition === 'number');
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
            if (!g || g.destroyed) return;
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

            this.syncStageTransform();

            // 1. 齒輪動態咬合旋轉（第 1 局 10% 起步，每局等幅加速至最終局 60%，回合推進帶短暫脈衝）
            const targetGearScale = this.getTargetGearSpeedScale(this.gs);
            const scaleLerp = Math.min(1, deltaSec * 2.4);
            this.gearSpeedScale += (targetGearScale - this.gearSpeedScale) * scaleLerp;
            this.gearBoost += (1 - this.gearBoost) * 0.06;
            const effectiveGearScale = this.gearSpeedScale * this.gearBoost;
            this.gears.forEach(gr => {
                if (!gr || !gr.node || gr.node.destroyed || !gr.node.transform) return;
                gr.node.rotation += gr.speed * gr.dir * deltaSec * effectiveGearScale;
            });

            // 2. 背景鐘擺簡諧擺動
            if (this.pendulumArm && !this.pendulumArm.destroyed && this.pendulumArm.transform) {
                this.pendulumArm.rotation = Math.sin(this.t * 2.1) * 0.24;
            }

            // 3. 中央時鐘指針精準顯示真實世界時間（時、分針平滑推進，秒針逐秒跳格帶微回彈止動）
            if (this.hands) {
                const now = new Date();
                const ms = now.getMilliseconds();
                const secInt = now.getSeconds();
                const smoothSec = secInt + ms / 1000;
                const m = now.getMinutes() + smoothSec / 60;
                const h = (now.getHours() % 12) + m / 60;

                // 秒針跳秒：前 110ms 俐落跳格並帶細微機械回彈，其餘 890ms 靜止對準刻度
                const TICK_MS = 110;
                const STEP_RAD = (Math.PI * 2) / 60;
                let tickFrac = 1;
                if (ms < TICK_MS) {
                    const p = ms / TICK_MS;
                    const c1 = 1.6;
                    const c3 = c1 + 1;
                    tickFrac = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
                }
                const targetSec = (secInt - 1 + tickFrac) * STEP_RAD;
                const targetMin = (m / 60) * Math.PI * 2;
                const targetHour = (h / 12) * Math.PI * 2;

                if (this.hands.sec && !this.hands.sec.destroyed && this.hands.sec.transform) {
                    this.hands.sec.rotation = targetSec;
                }
                if (this.hands.min && !this.hands.min.destroyed && this.hands.min.transform) {
                    const diffMin = Math.atan2(Math.sin(targetMin - this.hands.min.rotation), Math.cos(targetMin - this.hands.min.rotation));
                    this.hands.min.rotation += diffMin * 0.15;
                }
                if (this.hands.hour && !this.hands.hour.destroyed && this.hands.hour.transform) {
                    const diffHour = Math.atan2(Math.sin(targetHour - this.hands.hour.rotation), Math.cos(targetHour - this.hands.hour.rotation));
                    this.hands.hour.rotation += diffHour * 0.1;
                }
            }

            // 4. 星塵緩慢漂浮
            this.dusts.forEach(d => {
                if (!d || !d.node || d.node.destroyed || !d.node.transform) return;
                d.angle += d.speed * dt;
                d.node.x = CX + Math.cos(d.angle) * d.dist;
                d.node.y = CY + Math.sin(d.angle) * d.dist;
                d.node.alpha = 0.2 + 0.3 * Math.sin(this.t * 2 + d.phase);
            });

            // 5. 棋子平滑移動補間、同格多角色自適應縮放與靈魂微光浮動特效
            const deadTokenIds = [];
            this.tokens.forEach((n, id) => {
                if (!n || !n.c || n.c.destroyed || !n.c.transform) {
                    deadTokenIds.push(id);
                    return;
                }
                n.c.x += (n.tx - n.c.x) * 0.16;
                n.c.y += (n.ty - n.c.y) * 0.16;

                // 同格多角色自適應縮放補間
                n.currentScale = n.currentScale || 1;
                n.currentScale += ((n.targetScale || 1) - n.currentScale) * 0.18;
                n.c.scale.set(n.currentScale);

                // 靈魂微浮動與呼吸脈動特效（乘以 baseScale，鎖定標準 25.2px 基準尺寸）
                if (n.sprite && !n.sprite.destroyed && n.sprite.transform) {
                    const breath = 1 + 0.045 * Math.sin(this.t * 2.8 + n.phase);
                    n.sprite.scale.set((n.baseScale || 1) * breath);
                    // 微幅上下浮動 1.2px
                    n.sprite.y = Math.sin(this.t * 2.2 + n.phase) * 1.2;
                }
                if (n.auraG && !n.auraG.destroyed) {
                    // 光環微透光度呼吸 (0.85 ~ 1.0)
                    n.auraG.alpha = 0.88 + 0.12 * Math.sin(this.t * 3.2 + n.phase);
                }
                if (n.youTag && !n.youTag.destroyed && n.youTag.transform) {
                    // 棋子標籤隨呼吸輕微上下浮動
                    n.youTag.y = -23 + Math.sin(this.t * 3.5 + n.phase) * 0.8;
                }
            });
            if (deadTokenIds.length > 0) {
                deadTokenIds.forEach(id => this.tokens.delete(id));
            }

            // 6. 可選時辰格脈動與時之惡牽引線
            const pulse = 0.75 + 0.25 * Math.sin(this.t * 4);
            this.pulses.forEach(g => {
                if (g && !g.destroyed) g.alpha = pulse;
            });

            this.drawSinLines();
        },

        getSpotScreenRect(pos) {
            if (!this.app || !this.app.view || !this.L || !this.L.spots) return null;
            const p = this.polar(pos);
            const wt = this.L.spots.worldTransform;
            if (!wt) return null;
            const stagePt = wt.apply(new PIXI.Point(p.x, p.y));
            const canvasRect = this.app.view.getBoundingClientRect();
            const screenW = this.app.renderer?.screen?.width || canvasRect.width || 1;
            const screenH = this.app.renderer?.screen?.height || canvasRect.height || 1;
            const scaleX = canvasRect.width / screenW;
            const scaleY = canvasRect.height / screenH;
            const cx = canvasRect.left + stagePt.x * scaleX;
            const cy = canvasRect.top + stagePt.y * scaleY;
            const boxSize = 72 * Math.max(0.7, Math.min(1.4, scaleX * (this.stage?.scale?.x || 1)));
            return {
                left: cx - boxSize / 2,
                top: cy - boxSize / 2,
                right: cx + boxSize / 2,
                bottom: cy + boxSize / 2,
                width: boxSize,
                height: boxSize,
                centerX: cx,
                centerY: cy
            };
        }
    };

    window.ModernBoard = Board;
    window.getClockSpotScreenRect = (pos) => Board.getSpotScreenRect(pos);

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


    // 裝置與螢幕方向偵測系統 (Device & Orientation Detection)
    // 支援 Desktop、Tablet（平板）、Mobile Portrait（手機直屏）與 Mobile Landscape（手機橫屏）
    function getDeviceMode() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

        // 手機橫屏模式：高度 <= 520px 且寬大於高，或觸控螢幕寬度 <= 960px 且高度 <= 540px
        if ((h <= 520 && w > h) || (isTouch && w <= 960 && w > h && h <= 540)) {
            return 'mobile-landscape';
        }
        // 手機直屏模式：寬度 <= 768px 且高度 >= 寬度
        if (w <= 768 && h >= w) {
            return 'mobile-portrait';
        }
        // 平板模式：具備觸控且 (寬度在 769~1280px 或高度在 521~1280px)
        if (isTouch && (w <= 1280 || h <= 1280)) {
            return 'tablet';
        }
        // 一般中小螢幕平板 (寬度 <= 1024px)
        if (w <= 1024 && isTouch) {
            return 'tablet';
        }
        return 'desktop';
    }

    function updateDeviceMode() {
        const mode = getDeviceMode();
        if (document.documentElement) document.documentElement.dataset.deviceMode = mode;
        if (document.body) {
            document.body.dataset.deviceMode = mode;
            document.body.classList.toggle('is-device-landscape', mode === 'mobile-landscape');
            document.body.classList.toggle('is-device-portrait', mode === 'mobile-portrait');
            document.body.classList.toggle('is-device-tablet', mode === 'tablet');
            document.body.classList.toggle('is-device-desktop', mode === 'desktop');
            document.body.classList.toggle('is-compact-device', mode === 'mobile-landscape' || mode === 'mobile-portrait' || mode === 'tablet');
        }
        return mode;
    }
    window.getDeviceMode = getDeviceMode;
    window.updateDeviceMode = updateDeviceMode;

    // 左右兩側懸浮抽屜管理與行動端 Bottom Sheet 開關管理
    function initHudDrawerAccordions() {
        let lastDeviceMode = updateDeviceMode();
        const isMobileInit = (lastDeviceMode !== 'desktop');
        if (isMobileInit) {
            // 行動端／極矮視窗載入時預先收合所有抽屜，確保鐘面與按鈕不被遮擋
            document.querySelectorAll('details.hud-drawer').forEach(d => {
                d.open = false;
            });
            document.body.classList.remove('mobile-drawer-open');
        }

        const closeAllHudDrawers = () => {
            document.querySelectorAll('details.hud-drawer').forEach(d => {
                if (d.open) d.open = false;
            });
            updateMobileDrawerState();
        };

        const updateMobileDrawerState = () => {
            const curMode = getDeviceMode();
            if (curMode !== 'desktop') {
                const anyOpen = Array.from(document.querySelectorAll('details.hud-drawer')).some(d => d.open);
                document.body.classList.toggle('mobile-drawer-open', anyOpen);
            } else {
                document.body.classList.remove('mobile-drawer-open');
            }
            document.querySelectorAll('#mobile-bottom-shortcut-bar .mobile-shortcut-btn, #intel-hub-tabs .intel-hub-tab').forEach(btn => {
                const targetId = btn.dataset ? btn.dataset.drawerTarget : btn.getAttribute('data-drawer-target');
                const target = targetId ? document.getElementById(targetId) : null;
                const isOpen = !!(target && target.open);
                if (btn.classList) btn.classList.toggle('is-active', isOpen);
                if (typeof btn.setAttribute === 'function') btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            });
            if (curMode === 'desktop') {
                syncDesktopDrawerMaxHeights();
            }
        };

        // 視窗縮放或手機旋轉切換裝置模式時：進入極矮／行動模式立即自動收合所有抽屜，避免預設展開的能力面板遮擋畫面
        if (!window._hudDrawerResizeBound) {
            window._hudDrawerResizeBound = true;
            window.addEventListener('resize', () => {
                const nextMode = updateDeviceMode();
                if (nextMode !== lastDeviceMode) {
                    if (nextMode !== 'desktop') {
                        document.querySelectorAll('details.hud-drawer').forEach(d => {
                            if (d.open) d.open = false;
                        });
                    }
                    lastDeviceMode = nextMode;
                }
                updateMobileDrawerState();
            });
        }

        // 極矮／行動模式按 Esc 鍵快速收合已展開抽屜（若已有彈出式視窗則優先交給彈窗關閉）
        if (!window._hudDrawerEscBound) {
            window._hudDrawerEscBound = true;
            document.addEventListener('keydown', (e) => {
                if (e.key !== 'Escape') return;
                if (getDeviceMode() === 'desktop') return;
                const openModalEl = document.querySelector('.modal-overlay:not(.hidden)');
                if (openModalEl && openModalEl.style.display !== 'none') return;
                const anyOpen = Array.from(document.querySelectorAll('details.hud-drawer')).some(d => d.open);
                if (anyOpen) {
                    closeAllHudDrawers();
                }
            });
        }

        // 綁定行動端底部拇指友善抽屜捷徑列 ＋ 桌機統一情報切換列 (#intel-hub-tabs)
        document.querySelectorAll('#mobile-bottom-shortcut-bar .mobile-shortcut-btn, #intel-hub-tabs .intel-hub-tab').forEach(btn => {
            if (btn._mobileBarBound) return;
            btn._mobileBarBound = true;
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const targetId = btn.dataset ? btn.dataset.drawerTarget : btn.getAttribute('data-drawer-target');

                if (targetId === 'log-panel-details') {
                    // 日誌直接開啟獨立大視窗彈窗
                    const logModalOverlay = document.getElementById('game-log-modal-overlay');
                    const logModalCloseBtn = document.getElementById('game-log-modal-close-btn');
                    if (logModalOverlay && typeof window.openModal === 'function') {
                        window.openModal(logModalOverlay, logModalCloseBtn || undefined);
                        if (typeof window.scrollLogToBottom === 'function') {
                            setTimeout(window.scrollLogToBottom, 40);
                        }
                    }
                    if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
                        window.gameAudio.playClick();
                    }
                    return;
                }

                const target = targetId ? document.getElementById(targetId) : null;
                if (!target) return;

                const willOpen = !target.open;
                document.querySelectorAll('details.hud-drawer').forEach(other => {
                    if (other !== target && other.open) other.open = false;
                });
                target.open = willOpen;
                if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
                    window.gameAudio.playClick();
                }
                updateMobileDrawerState();
            });
        });

        // 綁定行動端面板頂部手勢關閉（直屏向下滑、橫屏向右滑）
        document.querySelectorAll('.drawer-mobile-header').forEach(header => {
            if (header._swipeCloseBound) return;
            header._swipeCloseBound = true;
            let swipeStartX = null;
            let swipeStartY = null;
            header.addEventListener('touchstart', (e) => {
                if (e && e.touches && e.touches[0]) {
                    swipeStartX = e.touches[0].clientX;
                    swipeStartY = e.touches[0].clientY;
                }
            }, { passive: true });
            header.addEventListener('touchend', (e) => {
                if (swipeStartY === null || !e || !e.changedTouches || !e.changedTouches[0]) return;
                const dx = e.changedTouches[0].clientX - swipeStartX;
                const dy = e.changedTouches[0].clientY - swipeStartY;
                swipeStartX = null;
                swipeStartY = null;
                if (dy > 55 || dx > 55) {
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
            backdrop.addEventListener('click', closeAllHudDrawers);
        }

        // 綁定所有 details.hud-drawer 的原生 toggle 事件，確保任何途徑（點擊 summary、代碼設定）皆雙向同步快捷列 is-active 與 aria-expanded
        document.querySelectorAll('details.hud-drawer').forEach(drawer => {
            if (drawer._mobileSyncBound) return;
            drawer._mobileSyncBound = true;
            drawer.addEventListener('toggle', () => {
                updateMobileDrawerState();
            });
        });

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

        ['.hud-drawer-left'].forEach(selector => {
            const stack = document.querySelector(selector);
            if (!stack) return;
            const drawers = Array.from(stack.querySelectorAll(':scope > details.hud-drawer'));
            drawers.forEach(drawer => {
                if (drawer._accordionBound) return;
                drawer._accordionBound = true;

                drawer.addEventListener('toggle', () => {
                    if (drawer.open) {
                        const isMobile = (getDeviceMode() !== 'desktop');
                        if (isMobile) {
                            document.querySelectorAll('details.hud-drawer').forEach(other => {
                                if (other !== drawer && other.open) other.open = false;
                            });
                        } else {
                            drawers.forEach(other => {
                                if (other !== drawer && other.open) other.open = false;
                            });
                        }
                    }
                    updateMobileDrawerState();
                });

                const summary = drawer.querySelector(':scope > summary');
                if (!summary) return;
                summary.addEventListener('click', () => {
                    // 若點擊前為收合狀態，代表即將展開 -> 預先收合同側（手機端則收合全場）其他已展開的抽屜，杜絕重疊
                    if (!drawer.open) {
                        const isMobile = (getDeviceMode() !== 'desktop');
                        if (isMobile) {
                            document.querySelectorAll('details.hud-drawer').forEach(other => {
                                if (other !== drawer && other.open) other.open = false;
                            });
                        } else {
                            drawers.forEach(other => {
                                if (other !== drawer && other.open) other.open = false;
                            });
                        }
                    }
                    setTimeout(updateMobileDrawerState, 30);
                });
            });
        });
    }

    // 計算桌機單側抽屜扣除同側其他常駐條柱（流程欄／戰報欄／其他收合鈕）後的實際可用最大高度
    function getDesktopDrawerAvailHeight(stack, targetDrawer) {
        const vv = (typeof window !== 'undefined' && window.visualViewport) ? window.visualViewport : null;
        const vh = (vv && vv.height > 0) ? Math.round(vv.height) : ((typeof window !== 'undefined' && window.innerHeight) || 720);
        const fallbackH = Math.max(130, vh - 210);
        if (!stack) return fallbackH;

        const stackRect = typeof stack.getBoundingClientRect === 'function' ? stack.getBoundingClientRect() : null;
        const stackH = (stackRect && stackRect.height > 0) ? stackRect.height : fallbackH;

        let occupiedH = 0;
        let visibleCount = 0;
        const children = stack.children ? Array.from(stack.children) : [];
        children.forEach(child => {
            if (!child) return;
            const style = (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function')
                ? window.getComputedStyle(child)
                : null;
            if (style && style.display === 'none') return;
            visibleCount++;
            if (child === targetDrawer) return;
            if (child.tagName === 'DETAILS' && child.classList && child.classList.contains('hud-drawer')) {
                // 同側互斥展開，其餘抽屜在目標展開時必為收合態，取 summary 高度或預設 36px
                const summary = typeof child.querySelector === 'function' ? child.querySelector(':scope > summary, .side-panel-summary') : null;
                const sRect = summary && typeof summary.getBoundingClientRect === 'function' ? summary.getBoundingClientRect() : null;
                occupiedH += (sRect && sRect.height > 0) ? sRect.height : 36;
                return;
            }
            const cr = typeof child.getBoundingClientRect === 'function' ? child.getBoundingClientRect() : null;
            if (cr && cr.height > 0) {
                occupiedH += cr.height;
            }
        });

        const gapTotal = Math.max(0, visibleCount - 1) * 8;
        return Math.max(130, Math.floor(stackH - occupiedH - gapTotal - 8));
    }

    function syncDesktopDrawerMaxHeights() {
        const vv = (typeof window !== 'undefined' && window.visualViewport) ? window.visualViewport : null;
        const vw = (vv && vv.width > 0) ? Math.round(vv.width) : ((typeof window !== 'undefined' && window.innerWidth) || 1280);
        const vh = (vv && vv.height > 0) ? Math.round(vv.height) : ((typeof window !== 'undefined' && window.innerHeight) || 720);
        const isDesktop = vw > 768 && vh > 520;

        ['.hud-drawer-left'].forEach(stackSelector => {
            const stack = document.querySelector(stackSelector);
            if (!stack) return;
            const drawers = Array.from(stack.querySelectorAll(':scope > details.hud-drawer'));
            drawers.forEach(drawer => {
                if (!isDesktop) {
                    drawer.style.removeProperty('--drawer-avail-max-h');
                    drawer.style.removeProperty('--drawer-body-max-h');
                    return;
                }
                const availH = getDesktopDrawerAvailHeight(stack, drawer);
                const bodyMaxH = Math.max(84, availH - 54);
                drawer.style.setProperty('--drawer-avail-max-h', `${availH}px`);
                drawer.style.setProperty('--drawer-body-max-h', `${bodyMaxH}px`);
            });
        });
    }

    // 左側懸浮抽屜自訂調整大小 (拖曳拉伸、雙擊重置、快捷尺寸切換、localStorage 記憶)
    function initHudDrawerResize() {
        syncDesktopDrawerMaxHeights();

        if (!window._hudDrawerHeightSyncBound) {
            window._hudDrawerHeightSyncBound = true;
            let heightSyncRaf = null;
            const scheduleHeightSync = () => {
                if (heightSyncRaf) return;
                const run = () => {
                    heightSyncRaf = null;
                    syncDesktopDrawerMaxHeights();
                };
                if (typeof requestAnimationFrame === 'function') {
                    heightSyncRaf = requestAnimationFrame(run);
                } else {
                    heightSyncRaf = setTimeout(run, 16);
                }
            };
            window.addEventListener('resize', scheduleHeightSync);
            if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
                window.visualViewport.addEventListener('resize', scheduleHeightSync);
            }
            const phaseToggleBtn = document.getElementById('phase-tracker-toggle-btn');
            if (phaseToggleBtn) {
                phaseToggleBtn.addEventListener('click', () => setTimeout(scheduleHeightSync, 30));
            }
            if (typeof ResizeObserver === 'function') {
                const ro = new ResizeObserver(scheduleHeightSync);
                const tracker = document.getElementById('round-phase-tracker');
                const eventBar = document.getElementById('major-event-bar');
                if (tracker) ro.observe(tracker);
                if (eventBar) ro.observe(eventBar);
            }
        }

        ['.hud-drawer-left'].forEach(stackSelector => {
            const isLeft = stackSelector.includes('left');
            const stack = document.querySelector(stackSelector);
            if (!stack) return;
            const drawers = Array.from(stack.querySelectorAll(':scope > details.hud-drawer'));

            drawers.forEach(drawer => {
                // 清理殘留的行內絕對定位座標
                drawer.style.removeProperty('left');
                drawer.style.removeProperty('top');
                drawer.classList.remove('is-moving', 'is-focused-window');

                if (drawer._resizeBound) return;
                drawer._resizeBound = true;

                const clampWidth = (w) => {
                    if (!w) return null;
                    const maxAllowedW = Math.max(190, Math.min(Math.floor(window.innerWidth * 0.45) - 20, 750));
                    return Math.max(190, Math.min(w, maxAllowedW));
                };
                const clampHeight = (h) => {
                    if (!h) return null;
                    const maxAllowedH = Math.max(120, getDesktopDrawerAvailHeight(stack, drawer));
                    return Math.max(120, Math.min(h, maxAllowedH));
                };

                const storageKey = `eaten_hud_drawer_size_${drawer.id}`;
                const applySize = (w, h) => {
                    const isDesktop = window.innerWidth > 768 && window.innerHeight > 520;
                    if (!isDesktop) {
                        drawer.style.removeProperty('--drawer-custom-width');
                        drawer.style.removeProperty('--drawer-custom-height');
                        drawer.classList.remove('has-custom-size');
                        return null;
                    }
                    const cw = clampWidth(w);
                    const ch = clampHeight(h);
                    if (cw) drawer.style.setProperty('--drawer-custom-width', `${Math.round(cw)}px`);
                    else drawer.style.removeProperty('--drawer-custom-width');
                    if (ch) drawer.style.setProperty('--drawer-custom-height', `${Math.round(ch)}px`);
                    else drawer.style.removeProperty('--drawer-custom-height');
                    drawer.classList.toggle('has-custom-size', Boolean(cw || ch));
                    return {
                        width: cw ? Math.round(cw) : null,
                        height: ch ? Math.round(ch) : null
                    };
                };
                drawer._applyPresetSize = applySize;

                // 恢復歷史記錄之尺寸
                try {
                    const saved = JSON.parse(localStorage.getItem(storageKey));
                    if (saved && (saved.width || saved.height)) {
                        applySize(saved.width, saved.height);
                    }
                } catch (_) { }

                // 當 PC 視窗大小改變或展開抽屜時，動態重新夾限自訂寬高，防止左右側欄或上下重疊
                const handleResize = () => {
                    syncDesktopDrawerMaxHeights();
                    try {
                        const saved = JSON.parse(localStorage.getItem(storageKey));
                        if (saved && (saved.width || saved.height)) {
                            applySize(saved.width, saved.height);
                        } else if (!(window.innerWidth > 768 && window.innerHeight > 520)) {
                            applySize(null, null);
                        }
                    } catch (_) { }
                };
                window.addEventListener('resize', handleResize);
                drawer.addEventListener('toggle', handleResize);

                // 注入角落拉伸把手與邊界把手
                const corner = document.createElement('div');
                corner.className = `hud-drawer-resizer resizer-corner ${isLeft ? 'corner-se' : 'corner-sw'}`;
                corner.title = '拖曳調整大小 (雙擊重置)';
                if (isLeft) {
                    corner.innerHTML = `<svg viewBox="0 0 16 16"><path d="M14 14H10V12H12V10H14V14ZM14 8H12V6H14V8ZM8 14H6V12H8V14Z"/></svg>`;
                } else {
                    corner.innerHTML = `<svg viewBox="0 0 16 16"><path d="M2 14H6V12H4V10H2V14ZM2 8H4V6H2V8ZM8 14H10V12H8V14Z"/></svg>`;
                }
                drawer.appendChild(corner);

                const edgeSide = document.createElement('div');
                edgeSide.className = `hud-drawer-resizer resizer-edge ${isLeft ? 'resizer-right' : 'resizer-left'}`;
                edgeSide.title = '拖曳調整寬度';
                drawer.appendChild(edgeSide);

                const edgeBottom = document.createElement('div');
                edgeBottom.className = 'hud-drawer-resizer resizer-edge resizer-bottom';
                edgeBottom.title = '拖曳調整高度';
                drawer.appendChild(edgeBottom);

                // 拖曳處理函式 (跨瀏覽器 PointerEvents 相容)
                const bindDrag = (handle, resizeType) => {
                    handle.addEventListener('pointerdown', (e) => {
                        if (!drawer.open) return;
                        e.preventDefault();
                        e.stopPropagation();

                        const startX = e.clientX;
                        const startY = e.clientY;
                        const rect = drawer.getBoundingClientRect();
                        const startWidth = rect.width;
                        const startHeight = rect.height;

                        drawer.classList.add('is-resizing');
                        document.body.classList.add('hud-drawer-resizing');
                        try { handle.setPointerCapture(e.pointerId); } catch (_) { }

                        let currentW = startWidth;
                        let currentH = startHeight;

                        const onPointerMove = (moveEvt) => {
                            const dx = moveEvt.clientX - startX;
                            const dy = moveEvt.clientY - startY;

                            if (resizeType.includes('w') || resizeType.includes('e')) {
                                const newW = isLeft ? (startWidth + dx) : (startWidth - dx);
                                currentW = clampWidth(newW);
                                drawer.style.setProperty('--drawer-custom-width', `${Math.round(currentW)}px`);
                                drawer.classList.add('has-custom-size');
                            }
                            if (resizeType.includes('s')) {
                                const newH = startHeight + dy;
                                currentH = clampHeight(newH);
                                drawer.style.setProperty('--drawer-custom-height', `${Math.round(currentH)}px`);
                                drawer.classList.add('has-custom-size');
                            }
                        };

                        const onPointerUp = (upEvt) => {
                            drawer.classList.remove('is-resizing');
                            document.body.classList.remove('hud-drawer-resizing');
                            try { handle.releasePointerCapture(upEvt.pointerId); } catch (_) { }
                            window.removeEventListener('pointermove', onPointerMove);
                            window.removeEventListener('pointerup', onPointerUp);
                            window.removeEventListener('pointercancel', onPointerUp);

                            try {
                                localStorage.setItem(storageKey, JSON.stringify({
                                    width: Math.round(currentW),
                                    height: Math.round(currentH)
                                }));
                            } catch (_) { }
                        };

                        window.addEventListener('pointermove', onPointerMove);
                        window.addEventListener('pointerup', onPointerUp);
                        window.addEventListener('pointercancel', onPointerUp);
                    });
                };

                bindDrag(corner, isLeft ? 'se' : 'sw');
                bindDrag(edgeSide, isLeft ? 'e' : 'w');
                bindDrag(edgeBottom, 's');

                // 雙擊角落重置
                corner.addEventListener('dblclick', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    applySize(null, null);
                    try { localStorage.removeItem(storageKey); } catch (_) { }
                });

                // 綁定 summary 內的尺寸重置按鈕 (↺)
                const resetBtn = drawer.querySelector('.btn-size-reset');
                if (resetBtn) {
                    resetBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        applySize(null, null);
                        try { localStorage.removeItem(storageKey); } catch (_) { }
                    });
                }
            });
        });

        // 綁定視窗尺寸快捷切換按鈕 (S / M / L)
        document.querySelectorAll('.drawer-size-btn-group').forEach(group => {
            if (group._bound) return;
            group._bound = true;
            const drawer = group.closest('details.hud-drawer');
            if (!drawer) return;
            const storageKey = `eaten_hud_drawer_size_${drawer.id}`;

            group.querySelectorAll('.btn-size-preset').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const preset = btn.dataset.size;
                    let targetW = 230;
                    let targetH = 260;
                    if (preset === 'sm') {
                        targetW = 200;
                        targetH = 200;
                    } else if (preset === 'md') {
                        targetW = 240;
                        targetH = 320;
                    } else if (preset === 'lg') {
                        targetW = 300;
                        targetH = 450;
                    }
                    const applied = typeof drawer._applyPresetSize === 'function'
                        ? drawer._applyPresetSize(targetW, targetH)
                        : null;
                    if (!applied) return;
                    try {
                        localStorage.setItem(storageKey, JSON.stringify({
                            width: applied.width || targetW,
                            height: applied.height || targetH
                        }));
                    } catch (_) { }
                });
            });
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        updateDeviceMode();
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
    window.syncDesktopDrawerMaxHeights = syncDesktopDrawerMaxHeights;
    hookUpdateUI();
})();
