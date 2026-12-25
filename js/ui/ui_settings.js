// ui_settings.js - 設定面板開關（教學／特效／無障礙／色盲／逾時／手牌／動畫速度／音效）與自訂字型上傳模組

function initSettingsPanel() {
    // 監聽設定頁中的「回合自動推進模式」三選一 Radio（smooth / relaxed / manual）
    {
        const VALID_MODES = ['smooth', 'relaxed', 'manual'];
        const STORAGE_KEY = 'eaten_auto_next_round_mode';
        let currentMode = 'smooth';
        try {
            const savedMode = localStorage.getItem(STORAGE_KEY);
            if (savedMode && VALID_MODES.includes(savedMode)) {
                currentMode = savedMode;
            }
        } catch (_) {}

        window.UI_CONFIG = window.UI_CONFIG || {};
        window.UI_CONFIG.AUTO_NEXT_ROUND_MODE = currentMode;

        const autoNextRadios = document.querySelectorAll('input[name="auto-next-mode"]');
        if (autoNextRadios.length > 0) {
            autoNextRadios.forEach(radio => {
                radio.checked = (radio.value === currentMode);
                if (!radio._autoNextBound) {
                    radio._autoNextBound = true;
                    radio.addEventListener('change', (e) => {
                        if (!e.target || !e.target.checked) return;
                        const nextMode = VALID_MODES.includes(e.target.value) ? e.target.value : 'smooth';
                        window.UI_CONFIG = window.UI_CONFIG || {};
                        window.UI_CONFIG.AUTO_NEXT_ROUND_MODE = nextMode;
                        try {
                            localStorage.setItem(STORAGE_KEY, nextMode);
                        } catch (_) {}
                        if (window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.applyModeChange === 'function') {
                            window.AutoNextRoundTimer.applyModeChange(nextMode, window.globalGameState);
                        }
                        if (typeof appLogger !== 'undefined' && appLogger && typeof appLogger.log === 'function') {
                            appLogger.log(`[System] 回合自動推進模式已切換為：${nextMode}`);
                        }
                    });
                }
            });
        }
    }

    // 監聽設定頁中的教學模式開關
    const tutorialToggleEl = document.getElementById('tutorial-toggle');
    if (tutorialToggleEl) {
        tutorialToggleEl.checked = window.GAME_CONFIG?.tutorialMode !== false;
        tutorialToggleEl.addEventListener('change', (e) => {
            const isEnabled = e.target.checked;
            window.GAME_CONFIG = window.GAME_CONFIG || {};
            window.GAME_CONFIG.tutorialMode = isEnabled;
            if (typeof GAME_CONFIG !== 'undefined') GAME_CONFIG.tutorialMode = isEnabled;
            appLogger.log(`[System] 教學模式已${isEnabled ? '開啟' : '關閉'}`);
            if (window.TutorialModeManager) {
                if (isEnabled && globalGameState) {
                    window.TutorialModeManager.updateTutorialPointers(globalGameState);
                } else {
                    window.TutorialModeManager.clearTutorialPointers();
                }
            }
        });
    }

    // 監聽設定頁中的特效依序播放開關
    const seqToggleEl = document.getElementById('sequential-effects-toggle');
    if (seqToggleEl) {
        try {
            const savedSeq = localStorage.getItem('eaten_sequential_effects');
            if (savedSeq !== null && window.UI_CONFIG) {
                window.UI_CONFIG.SEQUENTIAL_EFFECTS = (savedSeq === 'true');
            }
        } catch (_) {}

        seqToggleEl.checked = window.UI_CONFIG?.SEQUENTIAL_EFFECTS !== false;
        seqToggleEl.addEventListener('change', (e) => {
            const isEnabled = e.target.checked;
            window.UI_CONFIG = window.UI_CONFIG || {};
            window.UI_CONFIG.SEQUENTIAL_EFFECTS = isEnabled;
            try {
                localStorage.setItem('eaten_sequential_effects', String(isEnabled));
            } catch (_) {}
            appLogger.log(`[System] 特效依序播放已${isEnabled ? '開啟' : '關閉'}`);
        });
    }

    // 監聽設定頁中的畫面震動特效開關 (扣除 GP 時畫面震動)
    const shakeToggleEl = document.getElementById('screen-shake-toggle');
    if (shakeToggleEl) {
        try {
            const savedShake = localStorage.getItem('eaten_screen_shake');
            if (savedShake !== null && window.UI_CONFIG) {
                window.UI_CONFIG.SCREEN_SHAKE = (savedShake === 'true');
            }
        } catch (_) {}

        shakeToggleEl.checked = window.UI_CONFIG?.SCREEN_SHAKE !== false;
        shakeToggleEl.addEventListener('change', (e) => {
            const isEnabled = e.target.checked;
            window.UI_CONFIG = window.UI_CONFIG || {};
            window.UI_CONFIG.SCREEN_SHAKE = isEnabled;
            try {
                localStorage.setItem('eaten_screen_shake', String(isEnabled));
            } catch (_) {}
            appLogger.log(`[System] 扣除 GP 畫面震動特效已${isEnabled ? '開啟' : '關閉'}`);
        });
    }

    // 監聽設定頁中的「減少動態效果（無障礙）」開關
    const reducedMotionToggleEl = document.getElementById('reduced-motion-toggle');
    {
        const applyReducedMotionState = (isEnabled, isExplicitPreference) => {
            window.UI_CONFIG = window.UI_CONFIG || {};
            window.UI_CONFIG.REDUCED_MOTION = !!isEnabled;
            if (document.body && document.body.classList) {
                document.body.classList.toggle('reduced-motion', !!isEnabled);
                document.body.classList.toggle('reduced-motion-disabled', Boolean(isExplicitPreference && !isEnabled));
            }
            if (reducedMotionToggleEl) {
                reducedMotionToggleEl.checked = !!isEnabled;
            }
        };

        let reducedEnabled = false;
        let hasSavedReducedPref = false;
        let reducedMql = null;
        try {
            const savedReduced = localStorage.getItem('eaten_reduced_motion');
            if (savedReduced !== null) {
                hasSavedReducedPref = true;
                reducedEnabled = (savedReduced === 'true');
            } else if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
                reducedMql = window.matchMedia('(prefers-reduced-motion: reduce)');
                reducedEnabled = !!(reducedMql && reducedMql.matches);
            }
        } catch (_) {}

        applyReducedMotionState(reducedEnabled, hasSavedReducedPref);

        if (reducedMql && typeof reducedMql.addEventListener === 'function') {
            reducedMql.addEventListener('change', (evt) => {
                let savedNow = null;
                try { savedNow = localStorage.getItem('eaten_reduced_motion'); } catch (_) {}
                if (savedNow === null) {
                    applyReducedMotionState(!!evt.matches, false);
                }
            });
        }

        if (reducedMotionToggleEl) {
            reducedMotionToggleEl.addEventListener('change', (e) => {
                const isEnabled = !!e.target.checked;
                applyReducedMotionState(isEnabled, true);
                try {
                    localStorage.setItem('eaten_reduced_motion', String(isEnabled));
                } catch (_) {}
                appLogger.log(`[System] 減少動態效果（無障礙）已${isEnabled ? '開啟' : '關閉'}`);
            });
        }
    }

    // 監聽設定頁中的「色盲模式（幾何剪影與高對比角標）」開關（預設關閉，僅開啟時生效）
    const colorblindModeToggleEl = document.getElementById('colorblind-mode-toggle');
    {
        let colorblindEnabled = false;
        try {
            const savedColorblind = localStorage.getItem('eaten_colorblind_mode');
            if (savedColorblind !== null) {
                colorblindEnabled = (savedColorblind === 'true');
            }
        } catch (_) {}
        if (window.GAME_CONFIG) {
            window.GAME_CONFIG.colorblindMode = colorblindEnabled;
        }
        if (document.body) {
            document.body.classList.toggle('colorblind-mode', colorblindEnabled);
        }
        if (window.ModernBoard && typeof window.ModernBoard.setColorblindMode === 'function') {
            window.ModernBoard.setColorblindMode(colorblindEnabled);
        }
        if (colorblindModeToggleEl) {
            colorblindModeToggleEl.checked = colorblindEnabled;
            colorblindModeToggleEl.addEventListener('change', (e) => {
                const isEnabled = e.target.checked;
                if (window.GAME_CONFIG) {
                    window.GAME_CONFIG.colorblindMode = isEnabled;
                }
                if (document.body) {
                    document.body.classList.toggle('colorblind-mode', isEnabled);
                }
                if (window.ModernBoard && typeof window.ModernBoard.setColorblindMode === 'function') {
                    window.ModernBoard.setColorblindMode(isEnabled);
                }
                try {
                    localStorage.setItem('eaten_colorblind_mode', String(isEnabled));
                } catch (_) {}
                appLogger.log(`[System] 色盲模式已${isEnabled ? '開啟' : '關閉'}`);
            });
        }
    }

    // 監聽設定頁中的「逾時自動代打（45 秒防卡關）」開關（預設關閉）
    const autoPlayTimeoutEl = document.getElementById('auto-play-timeout-toggle');
    {
        let autoTimeoutEnabled = false;
        try {
            const savedAutoTimeout = localStorage.getItem('eaten_auto_play_timeout');
            if (savedAutoTimeout !== null) {
                autoTimeoutEnabled = (savedAutoTimeout === 'true');
            }
        } catch (_) {}
        window.UI_CONFIG = window.UI_CONFIG || {};
        window.UI_CONFIG.AUTO_PLAY_TIMEOUT = autoTimeoutEnabled;
        if (autoPlayTimeoutEl) {
            autoPlayTimeoutEl.checked = autoTimeoutEnabled;
            autoPlayTimeoutEl.addEventListener('change', (e) => {
                const isEnabled = e.target.checked;
                window.UI_CONFIG = window.UI_CONFIG || {};
                window.UI_CONFIG.AUTO_PLAY_TIMEOUT = isEnabled;
                try {
                    localStorage.setItem('eaten_auto_play_timeout', String(isEnabled));
                } catch (_) {}
                if (!isEnabled && window.HumanTurnTimeoutGuard) {
                    window.HumanTurnTimeoutGuard.clear();
                } else if (isEnabled && window.HumanTurnTimeoutGuard && window.globalGameState) {
                    window.HumanTurnTimeoutGuard.sync(window.globalGameState);
                }
                appLogger.log(`[System] 逾時自動代打（45 秒防卡關）已${isEnabled ? '開啟' : '關閉'}`);
            });
        }
    }

    // 監聽設定頁中的扇形手牌列開關（僅現代 PixiJS 版桌機適用）
    const fanHandToggleEl = document.getElementById('fan-hand-toggle');
    if (fanHandToggleEl) {
        try {
            const savedFanHand = localStorage.getItem('eaten_fan_hand_layout');
            if (savedFanHand !== null && window.UI_CONFIG) {
                window.UI_CONFIG.FAN_HAND_LAYOUT = (savedFanHand === 'true');
            }
        } catch (_) {}

        fanHandToggleEl.checked = window.UI_CONFIG?.FAN_HAND_LAYOUT !== false;
        fanHandToggleEl.addEventListener('change', (e) => {
            const isEnabled = e.target.checked;
            window.UI_CONFIG = window.UI_CONFIG || {};
            window.UI_CONFIG.FAN_HAND_LAYOUT = isEnabled;
            try {
                localStorage.setItem('eaten_fan_hand_layout', String(isEnabled));
            } catch (_) {}
            appLogger.log(`[System] 扇形手牌列已${isEnabled ? '開啟' : '關閉'}`);
            if (typeof window.applyHandFanLayout === 'function') {
                window.applyHandFanLayout(document.getElementById('human-hand'));
            }
        });
    }

    // 監聽設定頁中的左側欄顯示項目開關（現代版；進化與能力、遊戲日誌常駐，其餘 4 項預設關閉）
    const LEFT_SIDEBAR_TOGGLES = [
        { key: 'phaseTracker', toggleId: 'sidebar-phase-tracker-toggle', storageKey: 'eaten_sidebar_show_phase_tracker', bodyClass: 'hide-sidebar-phase-tracker', drawerId: null, label: '本回合流程進度條' },
        { key: 'scores', toggleId: 'sidebar-scores-toggle', storageKey: 'eaten_sidebar_show_scores', bodyClass: 'hide-sidebar-scores', drawerId: 'scores-panel-details', label: '積分面板' },
        { key: 'players', toggleId: 'sidebar-players-toggle', storageKey: 'eaten_sidebar_show_players', bodyClass: 'hide-sidebar-players', drawerId: 'players-panel-details', label: '角色面板' },
        { key: 'played', toggleId: 'sidebar-played-toggle', storageKey: 'eaten_sidebar_show_played', bodyClass: 'hide-sidebar-played', drawerId: 'played-panel-details', label: '本回合出牌面板' }
    ];

    const applyLeftSidebarVisibility = () => {
        window.UI_CONFIG = window.UI_CONFIG || {};
        const vis = (window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY && typeof window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY === 'object')
            ? window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY
            : (window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY = {});

        let closedAnyDrawer = false;
        LEFT_SIDEBAR_TOGGLES.forEach(item => {
            const visible = Boolean(vis[item.key]);
            if (document.body && document.body.classList) {
                document.body.classList.toggle(item.bodyClass, !visible);
            }
            const toggleEl = document.getElementById(item.toggleId);
            if (toggleEl) toggleEl.checked = visible;

            if (!visible && item.drawerId) {
                const drawerEl = document.getElementById(item.drawerId);
                if (drawerEl && drawerEl.open) {
                    drawerEl.open = false;
                    closedAnyDrawer = true;
                }
                if (typeof document.querySelectorAll === 'function') {
                    document.querySelectorAll(`[data-drawer-target="${item.drawerId}"]`).forEach(btn => {
                        if (btn && btn.classList) btn.classList.remove('is-active');
                        if (btn && typeof btn.setAttribute === 'function') btn.setAttribute('aria-expanded', 'false');
                    });
                }
            }
        });

        if (closedAnyDrawer && document.body && document.body.classList && typeof document.querySelector === 'function') {
            if (!document.querySelector('details.hud-drawer[open]')) {
                document.body.classList.remove('mobile-drawer-open');
            }
        }

        const hubEl = document.getElementById('intel-hub-tabs');
        if (hubEl && hubEl.classList) {
            const evoEl = document.getElementById('evo-panel-details');
            const isPureMode = Boolean(
                (window.globalGameState && String(window.globalGameState.gameMode || '').startsWith('PURE')) ||
                (evoEl && evoEl.style && evoEl.style.display === 'none')
            );
            const anyDrawerToggleVisible = LEFT_SIDEBAR_TOGGLES.some(item => item.drawerId && Boolean(vis[item.key]));
            hubEl.classList.toggle('is-all-hidden', !(anyDrawerToggleVisible || !isPureMode));
        }

        if (typeof window.syncDesktopDrawerMaxHeights === 'function') {
            window.syncDesktopDrawerMaxHeights();
        }
    };

    window.UI_CONFIG = window.UI_CONFIG || {};
    window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY = window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY || {};
    LEFT_SIDEBAR_TOGGLES.forEach(item => {
        let initialVisible = false;
        try {
            const saved = localStorage.getItem(item.storageKey);
            if (saved !== null) {
                initialVisible = (saved === 'true');
            } else if (typeof window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY[item.key] === 'boolean') {
                initialVisible = window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY[item.key];
            }
        } catch (_) {}
        window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY[item.key] = initialVisible;

        const toggleEl = document.getElementById(item.toggleId);
        if (toggleEl && !toggleEl._sidebarToggleBound) {
            toggleEl._sidebarToggleBound = true;
            toggleEl.checked = initialVisible;
            toggleEl.addEventListener('change', (e) => {
                const isEnabled = Boolean(e && e.target ? e.target.checked : toggleEl.checked);
                window.UI_CONFIG = window.UI_CONFIG || {};
                window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY = window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY || {};
                window.UI_CONFIG.LEFT_SIDEBAR_VISIBILITY[item.key] = isEnabled;
                try {
                    localStorage.setItem(item.storageKey, String(isEnabled));
                } catch (_) {}
                applyLeftSidebarVisibility();
                if (typeof appLogger !== 'undefined' && appLogger && typeof appLogger.log === 'function') {
                    appLogger.log(`[System] 左側欄「${item.label}」已${isEnabled ? '顯示' : '隱藏'}`);
                }
            });
        }
    });
    window.syncLeftSidebarVisibility = applyLeftSidebarVisibility;
    applyLeftSidebarVisibility();

    const modeCloseBtnEl = document.getElementById('game-mode-close-btn');
    const modeOverlayEl = document.getElementById('game-mode-overlay');
    if (modeCloseBtnEl && modeOverlayEl) {
        modeCloseBtnEl.addEventListener('click', () => closeModal(modeOverlayEl));
    }

    // ✅ 綁定「選擇角色」視窗的關閉按鈕事件
    const roleCloseBtn = document.getElementById('role-choice-close-btn');
    const roleOverlayEl = document.getElementById('role-choice-overlay');

    if (roleCloseBtn && roleOverlayEl) {
        roleCloseBtn.addEventListener('click', () => {
            closeModal(roleOverlayEl);
        });
    }

    // ✅ 新增：日誌速度滑桿控制
    const speedSlider = document.getElementById('log-speed-slider');
    const speedValDisplay = document.getElementById('log-speed-value');

    if (speedSlider && speedValDisplay) {
        const initLogSpeed = (typeof currentLogSpeed !== 'undefined') ? currentLogSpeed : 360;
        // 初始化滑桿位置
        speedSlider.value = initLogSpeed;

        // 更新顯示文字輔助函式
        const updateSpeedText = (val) => {
            val = Number(val);
            let text = `${val} ms`;
            if (val === 0) text = "✦ 瞬間 (0ms)";
            else if (val <= 100) text = "▶▶ 極快";
            else if (val <= 300) text = "▶ 一般";
            else text = "⧖ 慢速閱讀";
            speedValDisplay.textContent = `${text} (${val}ms)`;

            // 如果滑桿被拖動，取消目前的略過狀態，改用新速度
            if (typeof isSkippingLogs !== 'undefined') isSkippingLogs = false;
            if (typeof currentLogSpeed !== 'undefined') currentLogSpeed = val;
        };

        // 初始化文字
        updateSpeedText(initLogSpeed);

        // 監聽滑動
        speedSlider.addEventListener('input', (e) => {
            updateSpeedText(e.target.value);
        });
    }

    // 語言切換監聽 (i18n)
        const langRadios = document.querySelectorAll('input[name="ui-lang"]');
        if (langRadios.length > 0 && window.i18n) {
            const currentLang = window.i18n.currentLang || 'zh-TW';
            langRadios.forEach(radio => {
                if (radio.value === currentLang) radio.checked = true;
                radio.addEventListener('change', (e) => {
                    if (e.target.checked && window.i18n) {
                        window.i18n.setLanguage(e.target.value);
                    }
                });
            });
        }

        // 設定頁子分頁與「已加入特效展示」即時預覽
        const settingsSubtabBtns = document.querySelectorAll('.settings-subtab-btn');
        const settingsPanelGeneral = document.getElementById('settings-panel-general');
        const settingsPanelFx = document.getElementById('settings-panel-fx-showcase');
        const evolveCanvas = document.getElementById('fx-preview-evolve-canvas');
        let evolvePreviewTimer = null;
        let evolveSparkImg = null;
        let evolveDemonImg = null;
        let evolveHourImg = null;

        function ensureEvolvePreviewImages() {
            const b64 = window.ROLE_SOUL_BASE64 || {};
            if (!evolveDemonImg) {
                evolveDemonImg = new Image();
                evolveDemonImg.src = b64.demon || 'assets/soul_demon.png';
            }
            if (!evolveHourImg) {
                evolveHourImg = new Image();
                evolveHourImg.src = b64.hour || 'assets/soul_hour.png';
            }
            if (!evolveSparkImg) {
                const sparkSrc = (typeof window !== 'undefined' && window.HIT_SPARK_BASE64)
                    || (typeof DEFAULT_HIT_SPARK_BASE64 !== 'undefined' ? DEFAULT_HIT_SPARK_BASE64 : '');
                if (sparkSrc) {
                    evolveSparkImg = new Image();
                    evolveSparkImg.src = sparkSrc;
                }
            }
        }

        function drawTokenOnPreview(ctx, img, size) {
            if (!img || !img.complete || !img.naturalWidth) return;
            const half = size / 2;
            ctx.drawImage(img, 60 - half, 60 - half, size, size);
        }

        function playEvolveShowcasePreview() {
            if (!evolveCanvas) return;
            ensureEvolvePreviewImages();
            const ctx = evolveCanvas.getContext('2d');
            if (!ctx) return;
            if (evolvePreviewTimer) {
                cancelAnimationFrame(evolvePreviewTimer);
                evolvePreviewTimer = null;
            }

            const startTime = performance.now();
            const preDelayMs = 260;
            const frameDurationMs = 55;
            const totalFrames = 7;

            const renderFrame = (now) => {
                const elapsed = now - startTime;
                ctx.clearRect(0, 0, 120, 120);

                if (elapsed < preDelayMs) {
                    drawTokenOnPreview(ctx, evolveDemonImg, 44);
                } else {
                    drawTokenOnPreview(ctx, evolveHourImg, 62);
                    const frameIdx = Math.floor((elapsed - preDelayMs) / frameDurationMs);
                    if (frameIdx < totalFrames && evolveSparkImg && evolveSparkImg.complete && evolveSparkImg.naturalWidth >= 224) {
                        ctx.save();
                        ctx.globalCompositeOperation = 'lighter';
                        ctx.imageSmoothingEnabled = false;
                        ctx.drawImage(evolveSparkImg, frameIdx * 32, 0, 32, 32, 60 - 31, 60 - 31, 62, 62);
                        ctx.restore();
                    }
                }

                if (elapsed < preDelayMs + totalFrames * frameDurationMs + 350) {
                    evolvePreviewTimer = requestAnimationFrame(renderFrame);
                } else {
                    ctx.clearRect(0, 0, 120, 120);
                    drawTokenOnPreview(ctx, evolveHourImg, 62);
                    evolvePreviewTimer = null;
                }
            };
            evolvePreviewTimer = requestAnimationFrame(renderFrame);
        }

        if (settingsSubtabBtns.length > 0 && settingsPanelGeneral && settingsPanelFx) {
            settingsSubtabBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    const target = btn.getAttribute('data-settings-tab');
                    settingsSubtabBtns.forEach(b => {
                        const isMatch = b === btn;
                        b.classList.toggle('active', isMatch);
                        b.setAttribute('aria-selected', isMatch ? 'true' : 'false');
                    });
                    const showFx = target === 'fx-showcase';
                    settingsPanelGeneral.classList.toggle('active', !showFx);
                    settingsPanelFx.classList.toggle('active', showFx);
                    if (showFx) {
                        playEvolveShowcasePreview();
                    }
                });
            });
        }

        // 簡明 / 詳細遊戲規則切換與分頁控制
        const rulesBasicView = document.getElementById('rules-basic-view');
        const rulesDetailedView = document.getElementById('rules-detailed-view');
        const openDetailedRulesBtn = document.getElementById('open-detailed-rules-btn');
        const backBasicRulesBtn = document.getElementById('back-basic-rules-btn');
        const rulesTabBtns = document.querySelectorAll('[data-rules-tab]');
        const rulesContentEl = document.getElementById('rules-content');

        if (rulesTabBtns.length > 0) {
            rulesTabBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    const target = btn.getAttribute('data-rules-tab');
                    rulesTabBtns.forEach(b => {
                        const isMatch = b === btn;
                        b.classList.toggle('active', isMatch);
                        b.setAttribute('aria-selected', isMatch ? 'true' : 'false');
                    });
                    document.querySelectorAll('.rules-subpanel').forEach(panel => {
                        panel.classList.toggle('active', panel.id === `rules-panel-${target}`);
                    });
                });
            });
        }

        // 未完成遊戲存檔碼（匯出 / 匯入）
        const exportSaveBtn = document.getElementById('export-save-code-btn');
        const exportSaveStatus = document.getElementById('export-save-code-status');
        const exportSaveOut = document.getElementById('export-save-code-output');
        if (exportSaveBtn) {
            exportSaveBtn.addEventListener('click', async () => {
                if (!window.SaveCodeManager) return;
                const res = window.SaveCodeManager.exportSaveCode(globalGameState);
                if (!res.ok) {
                    if (exportSaveStatus) {
                        exportSaveStatus.style.color = '#ff6b6b';
                        exportSaveStatus.textContent = res.error;
                    }
                    if (exportSaveOut) exportSaveOut.style.display = 'none';
                    return;
                }
                if (exportSaveOut) {
                    exportSaveOut.value = res.code;
                    exportSaveOut.style.display = 'block';
                    exportSaveOut.focus();
                    exportSaveOut.select();
                }
                let copied = false;
                try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                        await navigator.clipboard.writeText(res.code);
                        copied = true;
                    }
                } catch (_) {}
                if (exportSaveStatus) {
                    exportSaveStatus.style.color = '#7bed9f';
                    exportSaveStatus.textContent = copied ? '已匯出並複製到剪貼簿！' : '已匯出存檔碼（請手動全選複製）';
                }
            });
        }

        const importSaveInput = document.getElementById('import-save-code-input');
        const importSaveBtn = document.getElementById('import-save-code-btn');
        const importSaveStatus = document.getElementById('import-save-code-status');
        if (importSaveInput && importSaveStatus) {
            importSaveInput.addEventListener('input', () => {
                const raw = importSaveInput.value.trim();
                if (!raw) {
                    importSaveStatus.textContent = '';
                    return;
                }
                if (!window.SaveCodeManager) return;
                const parsed = window.SaveCodeManager.parseSaveCode(raw);
                if (!parsed.ok) {
                    importSaveStatus.style.color = '#ff6b6b';
                    importSaveStatus.textContent = parsed.error;
                } else {
                    const s = parsed.summary;
                    importSaveStatus.style.color = '#7ef9ff';
                    importSaveStatus.textContent = `✓ 有效存檔：${s.gameMode} · 第 ${s.gameRound} 局 第 ${s.roundMarker} 回合 · ${s.humanName} (${s.humanScore} 分)`;
                }
            });
        }
        if (importSaveBtn && importSaveInput) {
            importSaveBtn.addEventListener('click', () => {
                if (!window.SaveCodeManager) return;
                const res = window.SaveCodeManager.importSaveCode(importSaveInput.value);
                if (!res.ok) {
                    if (importSaveStatus) {
                        importSaveStatus.style.color = '#ff6b6b';
                        importSaveStatus.textContent = res.error;
                    }
                    return;
                }
                globalGameState = res.gameState;
                uiTrackedGameRound = res.gameState.gameRound || 1;
                uiTokenMemory = {};
                trackedEnteredClockPlayerIds.clear();
                uiState.selectedCardValue = null;
                uiState.selectedCardValues = [];
                uiState.isSecondHandSelectingTwo = false;

                const modeModalEl = document.getElementById('game-mode-overlay');
                if (modeModalEl && typeof closeModal === 'function') closeModal(modeModalEl);
                const roleModal = document.getElementById('role-choice-overlay');
                if (roleModal) closeModal(roleModal);
                const introOverlay = document.getElementById('modern-intro-overlay');
                if (introOverlay) {
                    introOverlay.classList.add('is-leaving');
                    introOverlay.style.display = 'none';
                }
                const gameTabBtn = document.querySelector('.tab-btn[data-target="game-content"]');
                if (gameTabBtn) gameTabBtn.click();

                resetMinuteHistory(globalGameState);
                resetRightPanels(globalGameState);
                updateUI(globalGameState);
                appLogger.log(`✦【讀檔成功】已還原 ${res.summary.gameMode} 第 ${res.summary.gameRound} 局 第 ${res.summary.roundMarker} 回合！`);
            });
        }

        const replayEvolveBtn = document.getElementById('fx-replay-evolve-btn');
        if (replayEvolveBtn) {
            replayEvolveBtn.addEventListener('click', () => playEvolveShowcasePreview());
        }

        const replayShakeBtn = document.getElementById('fx-replay-shake-btn');
        const shakeTokenEl = document.getElementById('fx-preview-shake-token');
        const shakeStageEl = document.getElementById('fx-preview-shake-stage');
        if (replayShakeBtn && shakeTokenEl && shakeStageEl) {
            replayShakeBtn.addEventListener('click', () => {
                if (typeof gsap !== 'undefined') {
                    gsap.killTweensOf(shakeTokenEl);
                    gsap.killTweensOf(shakeStageEl);
                    gsap.timeline()
                        .to(shakeTokenEl, { x: 9, duration: 0.045, yoyo: true, repeat: 5 })
                        .to(shakeTokenEl, { x: 0, duration: 0.05 });
                    gsap.timeline()
                        .to(shakeStageEl, { x: -4, duration: 0.05, yoyo: true, repeat: 3 })
                        .to(shakeStageEl, { x: 0, duration: 0.05 });
                }
            });
        }

        const replayFloatBtn = document.getElementById('fx-replay-float-btn');
        const floatStageEl = document.getElementById('fx-preview-float-stage');
        if (replayFloatBtn && floatStageEl) {
            replayFloatBtn.addEventListener('click', () => {
                const samples = [
                    { text: '⛨ 護盾抵免!', color: '#4cd137', dx: -22, dy: -10 },
                    { text: '-1 GP', color: '#ff4757', dx: 18, dy: -22 },
                    { text: '+2 MP', color: '#a29bfe', dx: 0, dy: -34 }
                ];
                samples.forEach((s, idx) => {
                    setTimeout(() => {
                        const el = document.createElement('div');
                        el.className = 'fx-preview-float-item';
                        el.textContent = s.text;
                        el.style.color = s.color;
                        el.style.left = `calc(50% + ${s.dx}px)`;
                        el.style.top = `calc(50% + ${s.dy}px)`;
                        el.style.transform = 'translateX(-50%)';
                        floatStageEl.appendChild(el);
                        setTimeout(() => el.remove(), 1350);
                    }, idx * 140);
                });
            });
        }

        // 新增：手牌排序設定監聽與持久化
        const handSortRadios = document.querySelectorAll('input[name="hand-sort"]');
        if (handSortRadios.length > 0) {
            let savedSort = null;
            try {
                savedSort = localStorage.getItem('eaten_hand_sort_order');
            } catch (_) {}
            const initialSort = (savedSort === 'asc' || savedSort === 'desc')
                ? savedSort
                : (window.UI_CONFIG?.HAND_SORT_ORDER || 'asc');
            if (window.UI_CONFIG) window.UI_CONFIG.HAND_SORT_ORDER = initialSort;

            handSortRadios.forEach(radio => {
                if (radio.value === initialSort) radio.checked = true;

                radio.addEventListener('change', (e) => {
                    if (e.target.checked) {
                        const nextSort = e.target.value;
                        if (window.UI_CONFIG) window.UI_CONFIG.HAND_SORT_ORDER = nextSort;
                        try {
                            localStorage.setItem('eaten_hand_sort_order', nextSort);
                        } catch (_) {}
                        appLogger.log(`[UI] 手牌排序已切換為: ${nextSort}`);

                        if (typeof globalGameState !== 'undefined' && globalGameState) {
                            updateUI(globalGameState);
                        }
                    }
                });
            });
        }

        // AI 對戰難度設定監聽
        const aiDiffRadios = document.querySelectorAll('input[name="ai-difficulty"]');
        if (aiDiffRadios.length > 0) {
            let savedDiff = null;
            try {
                savedDiff = localStorage.getItem('eaten_ai_difficulty');
            } catch (_) {}
            const currentDiff = savedDiff || window.GAME_CONFIG?.aiDifficulty || 'normal';
            if (window.GAME_CONFIG) window.GAME_CONFIG.aiDifficulty = currentDiff;
            if (typeof GAME_CONFIG !== 'undefined') GAME_CONFIG.aiDifficulty = currentDiff;

            aiDiffRadios.forEach(radio => {
                if (radio.value === currentDiff) radio.checked = true;

                radio.addEventListener('change', (e) => {
                    if (e.target.checked) {
                        const newDiff = e.target.value;
                        if (window.GAME_CONFIG) window.GAME_CONFIG.aiDifficulty = newDiff;
                        if (typeof GAME_CONFIG !== 'undefined') GAME_CONFIG.aiDifficulty = newDiff;
                        try {
                            localStorage.setItem('eaten_ai_difficulty', newDiff);
                        } catch (_) {}
                        appLogger.log(`[AI] 對戰難度已切換為: ${newDiff === 'easy' ? '簡單 (原始基礎行為)' : '一般 (新改良演算法)'}`);
                    }
                });
            });
        }

    // ✅ 日誌保留量滑桿控制
    const retentionSlider = document.getElementById('log-retention-slider');
    const retentionValDisplay = document.getElementById('log-retention-value');

    if (retentionSlider && retentionValDisplay) {
        const initRetention = (typeof currentLogRetentionLimit !== 'undefined') ? currentLogRetentionLimit : 200;
        retentionSlider.value = initRetention;

        const updateRetentionText = (val) => {
            const parsed = Math.max(1, Number(val));
            if (typeof currentLogRetentionLimit !== 'undefined') currentLogRetentionLimit = parsed;
            retentionValDisplay.textContent = `${parsed} 則`;
            if (typeof enforceLogRetention === 'function') {
                enforceLogRetention(document.getElementById('log-list'));
            }
        };

        updateRetentionText(initRetention);

        retentionSlider.addEventListener('input', (e) => {
            updateRetentionText(e.target.value);
        });
    }

    // --- 獨立的音量拉桿邏輯 (Add) ---
    // 1. BGM 音量
    const bgmVolSlider = document.getElementById('bgm-volume-slider');
    const bgmVolDisplay = document.getElementById('bgm-volume-value');
    if (bgmVolSlider && bgmVolDisplay && window.gameAudio) {
        const initBgmPct = Math.round((Number(window.gameAudio.bgmVolume ?? 0.5) || 0) * 100);
        bgmVolSlider.value = String(initBgmPct);
        bgmVolDisplay.textContent = `${initBgmPct}%`;
        bgmVolSlider.addEventListener('input', (e) => {
            const val = e.target.value;
            bgmVolDisplay.textContent = `${val}%`;
            window.gameAudio.setBGMVolume(val / 100);
        });
    }

    // 2. SFX 音量
    const sfxVolSlider = document.getElementById('sfx-volume-slider');
    const sfxVolDisplay = document.getElementById('sfx-volume-value');
    if (sfxVolSlider && sfxVolDisplay && window.gameAudio) {
        const initSfxPct = Math.round((Number(window.gameAudio.sfxVolume ?? 0.5) || 0) * 100);
        sfxVolSlider.value = String(initSfxPct);
        sfxVolDisplay.textContent = `${initSfxPct}%`;
        sfxVolSlider.addEventListener('input', (e) => {
            const val = e.target.value;
            sfxVolDisplay.textContent = `${val}%`;
            window.gameAudio.setSFXVolume(val / 100);
        });
    }

    // --- 音效與音樂控制 (Header 靜音開關與設定頁 Checkbox 同步) ---
    const bgmToggle = document.getElementById('bgm-toggle');
    const sfxToggle = document.getElementById('sfx-toggle');
    const headerMuteBtn = document.getElementById('header-mute-btn');

    function isAllMuted() {
        if (!window.gameAudio) return false;
        return window.gameAudio.isBGMMuted && window.gameAudio.isSFXMuted;
    }

    function syncAudioUI() {
        if (!window.gameAudio) return;
        const bgmMuted = window.gameAudio.isBGMMuted;
        const sfxMuted = window.gameAudio.isSFXMuted;
        const allMuted = bgmMuted && sfxMuted;

        // 同步設定頁 Checkbox
        if (bgmToggle) bgmToggle.checked = !bgmMuted;
        if (sfxToggle) sfxToggle.checked = !sfxMuted;

        // 同步 Header 靜音按鈕
        if (headerMuteBtn) {
            headerMuteBtn.classList.toggle('is-muted', allMuted);
            headerMuteBtn.setAttribute('aria-pressed', allMuted.toString());
            headerMuteBtn.title = allMuted
                ? '聲音：已關閉（點擊開啟）'
                : '聲音：開啟中（點擊靜音）';
            const icon = headerMuteBtn.querySelector('.audio-icon');
            if (icon) icon.textContent = allMuted ? 'volume_off' : 'volume_up';
            const state = headerMuteBtn.querySelector('.audio-state');
            if (state) state.textContent = allMuted ? '關' : '開';
        }
    }

    if (window.gameAudio) {
        // 初始化狀態
        syncAudioUI();

        // 1. 設定頁背景音樂 (BGM) 開關
        if (bgmToggle) {
            bgmToggle.addEventListener('change', (e) => {
                const isEnabled = e.target.checked;
                window.gameAudio.setBGMMuted(!isEnabled);
                syncAudioUI();
                appLogger.log(`[System] 背景音樂已${isEnabled ? '開啟' : '關閉'}`);
            });
        }

        // 2. 設定頁音效 (SFX) 開關
        if (sfxToggle) {
            sfxToggle.addEventListener('change', (e) => {
                const isEnabled = e.target.checked;
                window.gameAudio.setSFXMuted(!isEnabled);
                syncAudioUI();
                appLogger.log(`[System] 音效已${isEnabled ? '開啟' : '關閉'}`);
            });
        }

        // 3. Header 靜音快捷按鈕
        if (headerMuteBtn) {
            headerMuteBtn.addEventListener('click', () => {
                const shouldMute = !isAllMuted();
                window.gameAudio.setBGMMuted(shouldMute);
                window.gameAudio.setSFXMuted(shouldMute);
                syncAudioUI();
                appLogger.log(`[System] 聲音已${shouldMute ? '關閉（靜音）' : '開啟'}`);
            });
        }
    }
}

if (typeof window !== 'undefined') {
    window.initSettingsPanel = initSettingsPanel;
}

// ----------------------------------------
// 自訂字型上傳與即時反映模組
// ----------------------------------------

function initCustomFontUploader() {
    const uploadBtn = document.getElementById('font-upload-btn');
    const uploadInput = document.getElementById('font-upload-input');
    const resetBtn = document.getElementById('font-reset-btn');
    const statusEl = document.getElementById('font-upload-status');

    if (!uploadInput) return;

    const FONT_NAME = 'CustomGameFont';
    const STYLE_ID = 'custom-font-style-sheet';
    const STORAGE_KEY = 'eaten_custom_font';

    const injectCustomFontStyle = () => {
        let styleEl = document.getElementById(STYLE_ID);
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = STYLE_ID;
            document.head.appendChild(styleEl);
        }
        styleEl.textContent = `
            body, button, input, select, textarea, .tab-btn, .modal-content, .drawer, .card-name, .game-header, .hud-title, .status-bar, .score-container, .role-badge, .log-item, .player-name, .story-text, .tutorial-pointer-bubble, #font-preview-box {
                font-family: '${FONT_NAME}', 'Noto Sans TC', Inter, -apple-system, sans-serif !important;
            }
        `;
        document.documentElement.style.setProperty('--font-main', `'${FONT_NAME}', sans-serif`);
    };

    const removeCustomFontFaces = () => {
        if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.delete !== 'function') return;
        const toDelete = [];
        document.fonts.forEach((face) => {
            const fam = String(face && face.family ? face.family : '').replace(/['"]/g, '').trim();
            if (fam === FONT_NAME) toDelete.push(face);
        });
        toDelete.forEach((face) => {
            try { document.fonts.delete(face); } catch (_) {}
        });
    };

    const removeCustomFontStyle = () => {
        const styleEl = document.getElementById(STYLE_ID);
        if (styleEl) styleEl.remove();
        document.documentElement.style.removeProperty('--font-main');
    };

    const applyFontBuffer = async (buffer, fontFileName, saveToStorage = false) => {
        try {
            const fontFace = new FontFace(FONT_NAME, buffer);
            const loadedFace = await fontFace.load();
            removeCustomFontFaces();
            document.fonts.add(loadedFace);
            injectCustomFontStyle();

            if (statusEl) {
                statusEl.textContent = window.i18n
                    ? window.i18n.t('ui.settings.custom_font_status_applied', { name: fontFileName })
                    : `已即時套用字型：${fontFileName}`;
                statusEl.style.color = '#4cd137';
            }
            if (resetBtn) resetBtn.style.display = 'inline-block';

            if (saveToStorage) {
                try {
                    // 若小於 3MB 則快取至 localStorage
                    if (buffer.byteLength < 3 * 1024 * 1024) {
                        let binary = '';
                        const bytes = new Uint8Array(buffer);
                        const len = bytes.byteLength;
                        for (let i = 0; i < len; i++) {
                            binary += String.fromCharCode(bytes[i]);
                        }
                        const base64 = btoa(binary);
                        localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: fontFileName, data: base64 }));
                    }
                } catch (_) {
                    // 若超過配額則略過快取，僅在當前頁面即時套用
                }
            }
        } catch (err) {
            console.error('[Font] 套用自訂字型失敗：', err);
            if (statusEl) {
                statusEl.textContent = window.i18n
                    ? window.i18n.t('ui.settings.custom_font_status_error')
                    : '✕ 字型載入失敗，請確認檔案格式';
                statusEl.style.color = '#ff6b6b';
            }
        }
    };

    // 嘗試從 localStorage 恢復自訂字型
    try {
        const cached = localStorage.getItem(STORAGE_KEY);
        if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed && parsed.data && parsed.name) {
                const binaryStr = atob(parsed.data);
                const len = binaryStr.length;
                const bytes = new Uint8Array(len);
                for (let i = 0; i < len; i++) {
                    bytes[i] = binaryStr.charCodeAt(i);
                }
                applyFontBuffer(bytes.buffer, parsed.name, false);
            }
        }
    } catch (_) {}

    if (uploadBtn) {
        uploadBtn.addEventListener('click', () => {
            uploadInput.click();
        });
    }

    uploadInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const buffer = event.target.result;
            applyFontBuffer(buffer, file.name, true);
        };
        reader.readAsArrayBuffer(file);
    });

    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            removeCustomFontStyle();
            removeCustomFontFaces();
            try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
            uploadInput.value = '';
            resetBtn.style.display = 'none';
            if (statusEl) {
                statusEl.textContent = window.i18n
                    ? window.i18n.t('ui.settings.custom_font_status_default')
                    : '使用預設字型';
                statusEl.style.color = '#888';
            }
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCustomFontUploader);
} else {
    initCustomFontUploader();
}

if (typeof window !== 'undefined') {
    window.initCustomFontUploader = initCustomFontUploader;
}
