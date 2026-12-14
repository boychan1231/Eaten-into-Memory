// ui_hand_drag.js - 人類手牌區、拖放 (Drag & Drop) 控制器與秒針雙牌控制

function isModernFanHandEnabled() {
    if (typeof document === 'undefined') return false;
    const isModernEdition = Boolean(
        document.getElementById('modern-intro-overlay') ||
        (typeof document.querySelector === 'function' && document.querySelector('link[href*="modern.css"]'))
    );
    if (!isModernEdition) return false;
    if (typeof window !== 'undefined' && window.UI_CONFIG && window.UI_CONFIG.FAN_HAND_LAYOUT === false) {
        return false;
    }
    if (typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth <= 768) {
        return false;
    }
    return true;
}

function clearHandFanSpread(handEl) {
    if (!handEl || typeof handEl.querySelectorAll !== 'function') return;
    handEl.querySelectorAll('.minute-card').forEach((cardEl) => {
        if (cardEl.style && typeof cardEl.style.setProperty === 'function') {
            cardEl.style.setProperty('--fan-spread-x', '0px');
        }
    });
}

function applyHandFanSpread(handEl, hoverIdx) {
    if (!handEl || !handEl.classList || !handEl.classList.contains('hand-fan-layout')) return;
    const cardEls = handEl.querySelectorAll('.minute-card');
    cardEls.forEach((cardEl, idx) => {
        const diff = idx - hoverIdx;
        let spread = '0px';
        if (diff === -1) spread = '-16px';
        else if (diff === -2) spread = '-10px';
        else if (diff === 1) spread = '18px';
        else if (diff === 2) spread = '10px';
        if (cardEl.style && typeof cardEl.style.setProperty === 'function') {
            cardEl.style.setProperty('--fan-spread-x', spread);
        }
    });
}

function applyHandFanLayout(handEl) {
    if (!handEl || typeof handEl.querySelectorAll !== 'function') return false;
    const cardEls = Array.from(handEl.querySelectorAll('.minute-card'));
    const enabled = isModernFanHandEnabled();

    if (!enabled) {
        if (handEl.classList) handEl.classList.remove('hand-fan-layout');
        if (handEl.style && typeof handEl.style.removeProperty === 'function') {
            handEl.style.removeProperty('--fan-overlap');
        }
        cardEls.forEach((cardEl) => {
            if (cardEl.style && typeof cardEl.style.removeProperty === 'function') {
                cardEl.style.removeProperty('--fan-index');
                cardEl.style.removeProperty('--fan-angle');
                cardEl.style.removeProperty('--fan-y');
                cardEl.style.removeProperty('--fan-spread-x');
            }
            if (cardEl.dataset) {
                delete cardEl.dataset.fanIndex;
                delete cardEl.dataset.fanAngle;
                delete cardEl.dataset.fanY;
            }
        });
        return false;
    }

    if (handEl.classList) handEl.classList.add('hand-fan-layout');
    const n = cardEls.length;
    let overlap = '0px';
    if (n >= 12) overlap = '-12px';
    else if (n >= 10) overlap = '-10px';
    else if (n >= 7) overlap = '-7px';
    else if (n >= 5) overlap = '-4px';

    if (handEl.style && typeof handEl.style.setProperty === 'function') {
        handEl.style.setProperty('--fan-overlap', overlap);
    }

    const maxAngle = Math.min(18, Math.max(0, (n - 1) * 1.85));
    const maxDrop = Math.min(24, Math.max(0, (n - 1) * 2.1));

    cardEls.forEach((cardEl, i) => {
        const t = (n <= 1) ? 0 : ((i - (n - 1) / 2) / ((n - 1) / 2));
        const fanAngle = Number((t * maxAngle).toFixed(2));
        const fanY = Number((t * t * maxDrop).toFixed(1));

        if (cardEl.style && typeof cardEl.style.setProperty === 'function') {
            cardEl.style.setProperty('--fan-index', String(i));
            cardEl.style.setProperty('--fan-angle', `${fanAngle}deg`);
            cardEl.style.setProperty('--fan-y', `${fanY}px`);
            cardEl.style.setProperty('--fan-spread-x', '0px');
        }
        if (cardEl.dataset) {
            cardEl.dataset.fanIndex = String(i);
            cardEl.dataset.fanAngle = String(fanAngle);
            cardEl.dataset.fanY = String(fanY);
        }

        if (!cardEl._fanHoverBound && typeof cardEl.addEventListener === 'function') {
            cardEl._fanHoverBound = true;
            cardEl.addEventListener('pointerenter', () => {
                if ((typeof window !== 'undefined' && window.isDraggingCard) || !handEl.classList || !handEl.classList.contains('hand-fan-layout')) return;
                const hoverIdx = Number(cardEl.dataset ? cardEl.dataset.fanIndex : i);
                if (!Number.isNaN(hoverIdx)) {
                    applyHandFanSpread(handEl, hoverIdx);
                }
            });
            cardEl.addEventListener('pointerleave', () => {
                if (typeof window !== 'undefined' && window.isDraggingCard) return;
                clearHandFanSpread(handEl);
            });
        }
    });

    if (!handEl._fanContainerLeaveBound && typeof handEl.addEventListener === 'function') {
        handEl._fanContainerLeaveBound = true;
        handEl.addEventListener('pointerleave', () => {
            if (typeof window !== 'undefined' && window.isDraggingCard) return;
            clearHandFanSpread(handEl);
        });
    }

    return true;
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && !window._fanHandResizeBound) {
    window._fanHandResizeBound = true;
    window.addEventListener('resize', () => {
        if (typeof document !== 'undefined') {
            applyHandFanLayout(document.getElementById('human-hand'));
        }
    });
}

// --- D. 人類操作區 ---
function renderHumanPlayerArea(gameState, humanPlayer, flags) {
    if (!humanPlayer) return;

    // 0. 更新棄牌區 (手牌旁)
    renderDiscardPile(gameState, humanPlayer);

    // 1. 更新數據
    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    const humanRoleEl = document.getElementById('human-role-display');
    if (humanRoleEl) {
        // ✅ 新增：人類玩家護盾顯示
        const isYoung = (typeof window !== 'undefined' && typeof window.isYoungTimeDemon === 'function')
            ? window.isYoungTimeDemon(humanPlayer)
            : Boolean(humanPlayer.roleCard && humanPlayer.roleCard.includes('幼'));
        const shieldCost = (window.GAME_DATA?.ABILITY_COSTS?.YOUNG_SHIELD) || 3;
        const hasShield = isYoung && humanPlayer.mana >= shieldCost && !humanPlayer.shieldUsed && !humanPlayer.isEjected;

        const roleName = (humanPlayer.type === 'pure')
            ? `純競標 (${gameState.players.length}P)`
            : (window.i18n ? window.i18n.getRoleName(humanPlayer.roleCard) : humanPlayer.roleCard);
        const youAreLabel = window.i18n ? window.i18n.t('ui.labels.you_are') : '您是：';
        const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
            ? window.escapeHtml(v)
            : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
        if (hasShield) {
            const shieldHtml = `<span class="shield-indicator" title="護盾就緒！受到傷害時自動消耗 MP 抵擋"><span class="material-symbols-outlined" style="font-size:1.1em; vertical-align:-0.15em;">shield</span></span>`;
            humanRoleEl.innerHTML = `${esc(youAreLabel)}${esc(roleName)} ${shieldHtml}`;
        } else {
            humanRoleEl.textContent = `${youAreLabel}${roleName}`;
        }
    }

    setText('h-hand-count', String(humanPlayer.hand.length));
    setText('h-score', String(humanPlayer.score));

    // 渲染立體機械 GP 鏈與發條 MP 管
    const shouldDelayInitialGpReveal = Boolean(
        gameState &&
        gameState.gameRound === 1 &&
        gameState.roundMarker === 1 &&
        gameState.needsHandDealAnimation &&
        !gameState.hasPlayedInitialGearFlyAnimation &&
        typeof gsap !== 'undefined' &&
        !(typeof document !== 'undefined' && document.body?.classList?.contains('reduced-motion'))
    );

    const gearChip = document.querySelector('.human-top-bar .resource-chip--gear');
    if (gearChip) {
        gearChip.classList.add('has-mech-gauge');
        gearChip.innerHTML = createGearChainHtml(humanPlayer.gearCards, false, 'h-gear');
        if (shouldDelayInitialGpReveal) {
            const gearNumEl = document.getElementById('h-gear');
            if (gearNumEl) {
                gearNumEl.dataset.finalGear = String(Math.max(0, humanPlayer.gearCards || 0));
                gearNumEl.style.opacity = '0';
            }
            gearChip.querySelectorAll('.gear-cog').forEach(cog => {
                cog.style.opacity = '0';
            });
        }
    } else {
        setText('h-gear', '⚙️'.repeat(Math.max(0, humanPlayer.gearCards)));
    }

    const manaChip = document.querySelector('.human-top-bar .resource-chip--mana');
    if (manaChip) {
        manaChip.classList.add('has-mech-gauge');
        manaChip.innerHTML = createManaGaugeHtml(humanPlayer.mana, (window.ReviewStats && window.ReviewStats.getMpCap) ? window.ReviewStats.getMpCap(humanPlayer) : (typeof humanPlayer.roundStartGearCards === 'number' ? humanPlayer.roundStartGearCards : humanPlayer.gearCards), false, 'h-mana');
        if (shouldDelayInitialGpReveal) {
            manaChip.style.opacity = '0';
            const manaNumEl = document.getElementById('h-mana');
            if (manaNumEl) manaNumEl.style.opacity = '0';
        }
    } else {
        setText('h-mana', String(humanPlayer.mana));
    }
    const ejectedLabel = window.i18n ? window.i18n.t('ui.labels.ejected') : '被吞噬';
    const notOnBoardLabel = window.i18n ? window.i18n.t('ui.labels.not_on_board') : '未上場';
    setText('h-pos', humanPlayer.isEjected ? ejectedLabel : String(humanPlayer.currentClockPosition || notOnBoardLabel));
    setText('h-hour', String(humanPlayer.hourCards.length));

    const diceEl = document.getElementById('h-dice');
    if (diceEl) diceEl.textContent = (humanPlayer.d6Die === null) ? '--' : String(humanPlayer.d6Die);
	
	// 動態顯示/隱藏護盾區塊
    const shieldChip = document.querySelector('.human-top-bar .resource-chip--shield');
    if (shieldChip) {
        if (humanPlayer.type === '時魔') {
            shieldChip.style.display = 'none'; // 時魔不需要護盾數值，隱藏
        } else {
            shieldChip.style.display = '';     // 其他身份恢復顯示
        }
    }
    //
	
    // 2. 更新收集列表 (小時卡) - 帶有分類樣式與點擊功能
    const hourCollectionEl = document.getElementById('human-hour-collection');
    if (hourCollectionEl) {
        hourCollectionEl.innerHTML = '';
        const hourCards = humanPlayer.hourCards || [];
        if (hourCards.length === 0) {
            const ph = document.createElement('div');
            ph.className = 'hour-collection-placeholder';
            ph.textContent = '尚未收集';
            hourCollectionEl.appendChild(ph);
        } else {
            const groups = { '幼年': [], '少年': [], '青年': [], '中年': [], '死亡': [] };

            // 將卡片實體放入群組，而非字串
            [...hourCards].sort((a, b) => a.number - b.number).forEach(card => {
                let g = card.ageGroup || '未知';
                if (!groups[g]) groups[g] = [];
                groups[g].push(card);
            });

            ['幼年', '少年', '青年', '中年', '死亡'].forEach(label => {
                if (groups[label] && groups[label].length > 0) {
                    const row = document.createElement('div');
                    row.className = 'collection-text-row';

                    const labelSpan = document.createElement('span');
                    labelSpan.className = 'col-label';
                    const displayLabel = (window.i18n ? window.i18n.getAgeGroupName(label) : label) || label;
                    labelSpan.textContent = `${displayLabel}：`;
                    row.appendChild(labelSpan);

                    const valuesContainer = document.createElement('div');
                    valuesContainer.style.display = 'inline-flex';
                    valuesContainer.style.gap = '8px';
                    valuesContainer.style.flexWrap = 'wrap';
                    valuesContainer.style.marginTop = '4px';

                    // 繪製單張可點擊的卡片
                    groups[label].forEach(card => {
                        const cardBtn = document.createElement('div');
                        cardBtn.className = `hour-collection-card ${card.isPrecious ? 'precious' : ''}`;
                        cardBtn.textContent = `${card.number}${card.isPrecious ? '★' : ''}`;
                        cardBtn.title = '點擊查看故事';

                        // ✅ 綁定點擊事件
                        cardBtn.onclick = () => {
                            if (window.gameAudio) window.gameAudio.playClick(); // 播放點擊音效
                            showCardStory(card);
                        };

                        valuesContainer.appendChild(cardBtn);
                    });

                    row.appendChild(valuesContainer);
                    hourCollectionEl.appendChild(row);
                }
            });
        }
    }

    // 3. 更新手牌 (分鐘卡)
    const humanHandEl = document.getElementById('human-hand');
    const confirmBtn = document.getElementById('confirm-move-btn');
    const actionHint = document.getElementById('action-hint');

    if (!flags.isWaitingMinuteInput || uiState.isSecondHandSelectingTwo || uiState.selectedCardValue === null) {
        if (typeof hideTouchCardPreview === 'function') hideTouchCardPreview();
    }

    if (humanHandEl) {
        humanHandEl.innerHTML = '';
        if (humanHandEl.classList) {
            humanHandEl.classList.toggle('is-locked-by-angel-bid', Boolean(flags.isWaitingAngelOpenBidAck));
        }
		
		// 根據角色身份動態設定手牌區背景圖 
        let bgUrl = "url('assets/soul_demon.png')"; // 預設背景（以幼體時魔作為安全預設，避免 404）
        
        if (humanPlayer.type === '時之惡') {
            bgUrl = "url('assets/soul_sin.png')";        // 時之惡專屬背景
        } else if (humanPlayer.type === '受詛者') {
            bgUrl = "url('assets/soul_scz.png')";        // 受詛者專屬背景
        } else if (humanPlayer.roleCard === '時針') {
            bgUrl = "url('assets/soul_hour.png')";       // 進化：時針專屬背景
        } else if (humanPlayer.roleCard === '分針') {
            bgUrl = "url('assets/soul_min.png')";        // 進化：分針專屬背景
        } else if (humanPlayer.roleCard === '秒針') {
            bgUrl = "url('assets/soul_sec.png')";        // 進化：秒針專屬背景
        } else if (humanPlayer.type === '時魔') {
            bgUrl = "url('assets/soul_demon.png')";      // 未進化：幼體時魔專屬背景
        }
        
        // 將圖片路徑寫入 CSS 變數中
        humanHandEl.style.setProperty('--hand-bg-image', bgUrl);
        //
		
        const sortOrder = window.UI_CONFIG?.HAND_SORT_ORDER || 'asc'; //根據設定決定排序方向
        const sortedHand = [...humanPlayer.hand].sort((a, b) => sortOrder === 'asc' ? a.value - b.value : b.value - a.value);

        sortedHand.forEach(card => {
            const cardEl = document.createElement('div');
            const v = Number(card.value);
            let tierClass = 'card-tier-mid';
            if (v <= 20) {
                tierClass = 'card-tier-low';
            } else if (v >= 46) {
                tierClass = 'card-tier-high';
            }
            cardEl.className = `minute-card ${tierClass}`;
            cardEl.setAttribute('data-value', card.value);
            cardEl.setAttribute('data-gear', card.gear);
            let swapBadgeHtml = '';
            if (flags.isWaitingMinuteInput && !flags.isWaitingAngelOpenBidAck && !uiState.isSecondHandSelectingTwo && typeof canUseSecondHandSwap === 'function') {
                if (card.value === 60 && canUseSecondHandSwap(gameState, humanPlayer, 60, 1)) {
                    cardEl.classList.add('can-swap-card');
                    swapBadgeHtml = '<div class="card-swap-badge">1 MP → 1</div>';
                } else if (card.value === 1 && canUseSecondHandSwap(gameState, humanPlayer, 1, 60)) {
                    cardEl.classList.add('can-swap-card');
                    swapBadgeHtml = '<div class="card-swap-badge">1 MP → 60</div>';
                }
            }
            cardEl.innerHTML = `${swapBadgeHtml}<div class="card-num">${card.value}</div><div class="card-gear">${card.gear}</div>`;

            if (flags.isWaitingMinuteInput && !flags.isWaitingAngelOpenBidAck) {
                if (uiState.isSecondHandSelectingTwo) {
                    // 【秒針特殊能力模式】：保留「點選 2 張卡牌 + 點擊確認出牌」操作
                    cardEl.addEventListener('click', function () {
                        const v = card.value;
                        if (uiState.selectedCardValues.includes(v)) {
                            uiState.selectedCardValues = uiState.selectedCardValues.filter(x => x !== v);
                            this.classList.remove('selected');
                        } else {
                            if (uiState.selectedCardValues.length >= 2) return;
                            uiState.selectedCardValues.push(v);
                            this.classList.add('selected');
                        }
                        uiState.selectedCardValue = null;
                        if (confirmBtn) confirmBtn.disabled = (uiState.selectedCardValues.length !== 2);
                        if (window.TutorialModeManager && typeof window.TutorialModeManager.updateTutorialPointers === 'function') {
                            window.TutorialModeManager.updateTutorialPointers(gameState);
                        }
                    });
                } else {
                    const isCardAllowed = !(
                        window.TutorialModeManager &&
                        typeof window.TutorialModeManager.isCardAllowed === 'function' &&
                        !window.TutorialModeManager.isCardAllowed(card.value, gameState)
                    );
                    if (isCardAllowed) {
                        // 【一般出牌模式】：採用拖放（Drag & Drop）至鐘面出牌（同時支援雙擊快速出牌）
                        bindMinuteCardDragToPlay(cardEl, card.value, gameState);
                        if (gameState?.isInteractiveTutorial && window.TutorialModeManager?.isGuidedCard?.(card.value, gameState)) {
                            cardEl.classList.add('tutorial-card-target');
                        }
                    } else {
                        cardEl.classList.add('tutorial-card-locked');
                        cardEl.style.cursor = 'not-allowed';
                    }
                }
            } else {
                cardEl.style.cursor = 'default';
                cardEl.style.opacity = '0.7';
            }

            if (!uiState.isSecondHandSelectingTwo && uiState.selectedCardValue === card.value) cardEl.classList.add('selected');
            if (uiState.isSecondHandSelectingTwo && uiState.selectedCardValues.includes(card.value)) cardEl.classList.add('selected');
            humanHandEl.appendChild(cardEl);
        });

        // 計算並套用扇形手牌列變數（僅現代 PixiJS 版桌機且設定開啟時生效）
        const isFanActive = applyHandFanLayout(humanHandEl);

        // 分鐘手牌初次配置「發牌進入手牌區」動態效果（納管於 AnimationController，完成後清除行內 transform 避免干擾 CSS Hover）
        if (gameState && gameState.needsHandDealAnimation && typeof gsap !== 'undefined') {
            const introOverlay = document.getElementById('modern-intro-overlay');
            const isIntroCovering = introOverlay && introOverlay.style.display !== 'none' && !introOverlay.classList.contains('is-leaving');
            const cardEls = humanHandEl.querySelectorAll('.minute-card');

            if (isIntroCovering) {
                // 開場進場動畫仍覆蓋中，先預先隱藏手牌並保留標記，等進場動畫淡出後才正式發牌
                if (cardEls.length > 0) gsap.set(cardEls, { opacity: 0 });
            } else {
                gameState.needsHandDealAnimation = false;
                if (cardEls.length > 0) {
                    const midIdx = Math.floor(cardEls.length / 2);
                    const targetOpacity = flags.isWaitingMinuteInput ? 1 : 0.7;
                    const dealTl = AnimationController.create({
                        watchdogMs: 2200,
                        onCleanup: () => {
                            gsap.set(cardEls, { opacity: targetOpacity, clearProps: 'transform,transformOrigin' });
                        }
                    });
                    dealTl.fromTo(cardEls,
                        {
                            y: 85,
                            x: (i) => (midIdx - i) * 14,
                            opacity: 0,
                            scale: 0.55,
                            rotation: (i) => (i - midIdx) * 2.8,
                            transformOrigin: "50% 100%"
                        },
                        {
                            y: (i, el) => (isFanActive && el && el.dataset ? (parseFloat(el.dataset.fanY || '0') || 0) : 0),
                            x: 0,
                            opacity: targetOpacity,
                            scale: 1,
                            rotation: (i, el) => (isFanActive && el && el.dataset ? (parseFloat(el.dataset.fanAngle || '0') || 0) : 0),
                            duration: 0.42,
                            ease: "back.out(1.4)",
                            clearProps: "transform,transformOrigin",
                            stagger: {
                                each: 0.042,
                                from: "start"
                            },
                            onStart: () => {
                                if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
                                    window.gameAudio.playClick();
                                }
                            },
                            onComplete: () => {
                                if (shouldDelayInitialGpReveal && !gameState.hasPlayedInitialGearFlyAnimation) {
                                    gameState.hasPlayedInitialGearFlyAnimation = true;
                                    playInitialGearFlyToGpAnimation(
                                        humanHandEl,
                                        Math.max(0, humanPlayer.gearCards || 0),
                                        Math.max(0, humanPlayer.mana || 0)
                                    );
                                }
                            }
                        },
                        0
                    );
                }
            }
        }

        // 確認出牌按鈕狀態：支援「選取手牌 + 點擊確認出牌」與「拖放至鐘面出牌」雙軌操作，手機操作更靈活
        if (confirmBtn) {
            if (flags.isWaitingMinuteInput) {
                confirmBtn.style.display = 'inline-block';
                if (flags.isWaitingAngelOpenBidAck) {
                    confirmBtn.disabled = true;
                } else if (uiState.isSecondHandSelectingTwo) {
                    confirmBtn.disabled = (uiState.selectedCardValues.length !== 2);
                } else {
                    confirmBtn.disabled = (uiState.selectedCardValue === null);
                }
            } else {
                confirmBtn.style.display = 'none';
                confirmBtn.disabled = true;
            }
        }
        syncOneSixtyStatusAndSwapBtn(gameState, humanPlayer, flags);

        if (actionHint) {
            let hintText = '';
            if (flags.isWaitingSecondFinalChoice) {
                hintText = '請完成秒針二選一選擇。';
            } else if (flags.isWaitingMinuteInput && uiState.isSecondHandSelectingTwo) {
                hintText = uiState.selectedCardValues.length < 2
                    ? '◆ 秒針能力：請點選 2 張分鐘卡。'
                    : '◆ 已選 2 張卡牌，請點擊「確認出牌」。';
            }
            actionHint.textContent = hintText;
            actionHint.style.display = hintText ? '' : 'none';
        }
    }

    // 4. 秒針能力按鈕與彈窗控制
    updateSecondHandControls(gameState, humanPlayer, flags);
}

function playInitialGearFlyToGpAnimation(humanHandEl, finalGearCount, finalManaCount = finalGearCount) {
    const gearChip = document.querySelector('.human-top-bar .resource-chip--gear');
    const gearNumEl = document.getElementById('h-gear');
    const cogs = gearChip ? gearChip.querySelectorAll('.gear-cog') : [];
    const manaChip = document.querySelector('.human-top-bar .resource-chip--mana');
    const manaNumEl = document.getElementById('h-mana');

    const revealFinalGpAndMp = () => {
        if (gearNumEl) {
            gearNumEl.textContent = String(finalGearCount);
            gearNumEl.style.opacity = '1';
        }
        cogs.forEach(c => { c.style.opacity = '1'; });
        if (manaChip) manaChip.style.opacity = '1';
        if (manaNumEl) {
            manaNumEl.textContent = String(finalManaCount);
            manaNumEl.style.opacity = '1';
        }
    };

    if (!humanHandEl || !gearChip || typeof gsap === 'undefined') {
        revealFinalGpAndMp();
        return;
    }

    const targetRect = (gearNumEl || gearChip).getBoundingClientRect();
    const targetX = targetRect.left + targetRect.width / 2;
    const targetY = targetRect.top + targetRect.height / 2;

    const cardGearEls = Array.from(humanHandEl.querySelectorAll('.minute-card .card-gear')).filter(el => {
        const val = parseFloat(el.textContent || '0');
        return Number.isFinite(val) && val > 0;
    });

    if (cardGearEls.length === 0 || targetRect.width === 0) {
        revealFinalGpAndMp();
        return;
    }

    const flyers = [];
    const tl = AnimationController.create({
        watchdogMs: 3200,
        onCleanup: () => {
            flyers.forEach(f => { if (f.parentNode) f.parentNode.removeChild(f); });
            if (gearChip) gsap.set(gearChip, { clearProps: 'transform' });
            if (manaChip) gsap.set(manaChip, { clearProps: 'transform' });
            revealFinalGpAndMp();
        }
    });

    const cogSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 1 h3 l0.6 2.6 a7.5 7.5 0 0 1 1.8 0.7 l2.2 -1.4 l2.1 2.1 l-1.4 2.2 a7.5 7.5 0 0 1 0.7 1.8 l2.6 0.6 v3 l-2.6 0.6 a7.5 7.5 0 0 1 -0.7 1.8 l1.4 2.2 l-2.1 2.1 l-2.2 -1.4 a7.5 7.5 0 0 1 -1.8 0.7 l-0.6 2.6 h-3 l-0.6 -2.6 a7.5 7.5 0 0 1 -1.8 -0.7 l-2.2 1.4 l-2.1 -2.1 l1.4 -2.2 a7.5 7.5 0 0 1 -0.7 -1.8 l-2.6 -0.6 v-3 l2.6 -0.6 a7.5 7.5 0 0 1 0.7 -1.8 l-1.4 -2.2 l2.1 -2.1 l2.2 1.4 a7.5 7.5 0 0 1 1.8 -0.7 z M12 8.8 a3.2 3.2 0 1 0 0 6.4 a3.2 3.2 0 1 0 0 -6.4 z"/></svg>';

    cardGearEls.forEach((srcEl, idx) => {
        const rect = srcEl.getBoundingClientRect();
        if (!rect || rect.width === 0) return;

        const flyer = document.createElement('div');
        flyer.className = 'flying-gear-cog';
        flyer.innerHTML = cogSvg;
        flyer.style.left = `${rect.left + rect.width / 2 - 9}px`;
        flyer.style.top = `${rect.top + rect.height / 2 - 9}px`;
        document.body.appendChild(flyer);
        flyers.push(flyer);

        const dx = targetX - (rect.left + rect.width / 2);
        const dy = targetY - (rect.top + rect.height / 2);
        const delay = idx * 0.045;

        tl.to(flyer, {
            x: dx,
            y: dy,
            rotation: 360,
            scale: 0.75,
            duration: 0.48,
            ease: 'power2.inOut',
            onComplete: () => {
                if (flyer.parentNode) flyer.parentNode.removeChild(flyer);
            }
        }, delay);
    });

    const revealAt = Math.max(0.32, (cardGearEls.length - 1) * 0.045 + 0.42);
    if (cogs.length > 0) {
        tl.to(cogs, { opacity: 1, duration: 0.25, stagger: 0.05 }, revealAt - 0.12);
    }
    if (gearNumEl) {
        const counter = { val: 0 };
        tl.set(gearNumEl, { opacity: 1 }, revealAt - 0.1);
        tl.to(counter, {
            val: finalGearCount,
            duration: 0.28,
            ease: 'power1.out',
            onUpdate: () => {
                gearNumEl.textContent = String(Math.round(counter.val));
            },
            onComplete: () => {
                gearNumEl.textContent = String(finalGearCount);
            }
        }, revealAt - 0.08);
    }
    tl.fromTo(gearChip, { scale: 1 }, { scale: 1.18, duration: 0.14, yoyo: true, repeat: 1, ease: 'power1.out' }, revealAt);

    // GP 值出現並穩定後，MP 槽和 MP 值再接續充能顯現
    const mpRevealAt = revealAt + 0.34;
    if (manaChip) {
        tl.fromTo(manaChip,
            { opacity: 0, scale: 0.88 },
            { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(1.6)' },
            mpRevealAt
        );
    }
    if (manaNumEl) {
        const mpCounter = { val: 0 };
        tl.set(manaNumEl, { opacity: 1 }, mpRevealAt + 0.04);
        tl.to(mpCounter, {
            val: finalManaCount,
            duration: 0.26,
            ease: 'power1.out',
            onUpdate: () => {
                manaNumEl.textContent = String(Math.round(mpCounter.val));
            },
            onComplete: () => {
                manaNumEl.textContent = String(finalManaCount);
            }
        }, mpRevealAt + 0.06);
    }
}

function hideTouchCardPreview() {
    if (typeof document === 'undefined') return;
    const pill = document.getElementById('touch-card-preview-pill');
    if (pill && pill.classList) {
        pill.classList.remove('is-visible');
    }
    if (typeof document.querySelectorAll === 'function') {
        document.querySelectorAll('.minute-card.is-touch-preview').forEach((el) => {
            if (el.classList) el.classList.remove('is-touch-preview');
        });
    }
    if (typeof window === 'undefined' || !window.isDraggingCard) {
        const clockEl = document.getElementById('clock-face');
        if (clockEl && clockEl.classList) clockEl.classList.remove('drop-target-active');
        if (typeof window !== 'undefined' && window.ModernBoard && typeof window.ModernBoard.setDropHighlight === 'function') {
            window.ModernBoard.setDropHighlight(false);
        }
    }
}

function isPointInsideClockTarget(clientX, clientY) {
    if (typeof window !== 'undefined') {
        if (window.ModernBoard && typeof window.ModernBoard.isInsideClock === 'function') {
            return window.ModernBoard.isInsideClock(clientX, clientY);
        }
        if (window.Board && typeof window.Board.isInsideClock === 'function') {
            return window.Board.isInsideClock(clientX, clientY);
        }
    }
    if (typeof document === 'undefined') return false;
    const clockEl = document.getElementById('clock-face');
    if (!clockEl || typeof clockEl.getBoundingClientRect !== 'function') return false;
    const r = clockEl.getBoundingClientRect();
    return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
}

function positionDropPlayHalo() {
    if (typeof document === 'undefined') return;
    const halo = document.getElementById('drop-play-halo');
    if (!halo) return;
    if (typeof window !== 'undefined' && window.ModernBoard && typeof window.ModernBoard.getClockCenter === 'function') {
        const c = window.ModernBoard.getClockCenter();
        if (c && Number.isFinite(c.x) && Number.isFinite(c.y)) {
            halo.style.left = `${c.x}px`;
            halo.style.top = `${c.y}px`;
            const size = Math.max(120, Math.min(184, Math.round((c.radius || 220) * 0.62)));
            halo.style.width = `${size}px`;
            halo.style.height = `${size}px`;
            return;
        }
    }
    const anchor = document.getElementById('modern-board') || document.getElementById('clock-face');
    if (anchor && typeof anchor.getBoundingClientRect === 'function') {
        const r = anchor.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
            halo.style.left = `${r.left + r.width / 2}px`;
            halo.style.top = `${r.top + r.height / 2}px`;
        }
    }
}

function ensureClockLayoutSyncListeners() {
    if (typeof window === 'undefined' || window._clockDropHaloSyncBound || typeof window.addEventListener !== 'function') return;
    window._clockDropHaloSyncBound = true;
    const resync = () => {
        const halo = typeof document !== 'undefined' ? document.getElementById('drop-play-halo') : null;
        if (halo && halo.classList && halo.classList.contains('is-active')) {
            positionDropPlayHalo();
        }
    };
    window.addEventListener('resize', resync);
    window.addEventListener('orientationchange', resync);
    window.addEventListener('modernboard:layoutchange', resync);
}

function isMinuteCardPlayBlocked(gs, humanId) {
    if (!gs || gs.gameEnded || gs.currentRoundAIChoices === null || gs.currentRoundAIChoices === undefined) {
        return true;
    }
    const isSecondFinalForHuman = Boolean(
        gs.waitingSecondHandFinalChoice &&
        (!humanId || !gs.waitingSecondHandFinalChoicePlayerId || gs.waitingSecondHandFinalChoicePlayerId === humanId)
    );
    const isAbilityChoiceForHuman = Boolean(
        gs.waitingAbilityChoice &&
        (!humanId || !gs.waitingAbilityChoicePlayerId || gs.waitingAbilityChoicePlayerId === humanId)
    );
    if (
        gs.waitingSinPreRoundDiscard ||
        gs.waitingAngelOpenBidAck ||
        isSecondFinalForHuman ||
        gs.isPlayingMinuteClash ||
        gs.waitingHourChoice ||
        gs.waitingMinuteHandChoice ||
        isAbilityChoiceForHuman ||
        gs.waitingAngelProtectChoice ||
        gs.waitingCursedProtectChoice ||
        gs.waitingAngelFlightChoice
    ) {
        return true;
    }
    if (typeof window !== 'undefined' && typeof window.getActivePendingPrompt === 'function') {
        const activePrompt = window.getActivePendingPrompt(gs, humanId);
        if (activePrompt && activePrompt.type !== 'minute_bid' && activePrompt.type !== 'angel_bid_first') {
            return true;
        }
    }
    return false;
}

function ensureClockTapConfirmListener() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (window._clockTapConfirmBound || typeof document.addEventListener !== 'function') return;
    window._clockTapConfirmBound = true;

    let tapStart = null;
    document.addEventListener('pointerdown', (e) => {
        const target = e && e.target;
        if (!target || typeof target.closest !== 'function') return;
        if (!target.closest('#modern-board') && !target.closest('#clock-face')) {
            tapStart = null;
            return;
        }
        if (typeof uiState === 'undefined' || uiState.selectedCardValue === null || uiState.isSecondHandSelectingTwo) {
            tapStart = null;
            return;
        }
        tapStart = {
            pointerId: e.pointerId,
            x: e.clientX,
            y: e.clientY
        };
    });

    document.addEventListener('pointerup', (e) => {
        if (!tapStart) return;
        const start = tapStart;
        tapStart = null;
        if (start.pointerId !== undefined && e && e.pointerId !== undefined && e.pointerId !== start.pointerId) return;
        if (window.isDraggingCard) return;
        if (window.ModernBoard && typeof window.ModernBoard.isPanActive === 'function' && window.ModernBoard.isPanActive()) return;
        if (typeof uiState === 'undefined' || uiState.selectedCardValue === null || uiState.isSecondHandSelectingTwo) return;

        const dist = Math.hypot((e.clientX || 0) - start.x, (e.clientY || 0) - start.y);
        if (dist >= 10) return;

        const gs = window.globalGameState;
        const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
        if (isMinuteCardPlayBlocked(gs, humanId)) return;
        if (!isPointInsideClockTarget(e.clientX, e.clientY)) return;

        const playFn = (typeof window.handleHumanChoice === 'function')
            ? window.handleHumanChoice
            : (typeof handleHumanChoice === 'function' ? handleHumanChoice : null);
        if (!playFn) return;

        const val = uiState.selectedCardValue;
        hideTouchCardPreview();
        if (window.gameAudio && typeof window.gameAudio.playConfirm === 'function') {
            window.gameAudio.playConfirm();
        }
        const ok = playFn(gs, val);
        if (ok) {
            uiState.selectedCardValue = null;
            updateUI(gs);
        }
    });
}

function ensureTouchPreviewOutsideListener() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (window._touchPreviewOutsideBound || typeof document.addEventListener !== 'function') return;
    window._touchPreviewOutsideBound = true;

    document.addEventListener('pointerdown', (e) => {
        const pill = document.getElementById('touch-card-preview-pill');
        if (!pill || !pill.classList || !pill.classList.contains('is-visible')) return;
        const target = e && e.target;
        if (target && typeof target.closest === 'function') {
            if (target.closest('#human-hand') ||
                target.closest('#confirm-move-btn') ||
                target.closest('#second-hand-swap-inline-btn') ||
                target.closest('#modern-board') ||
                target.closest('#clock-face')) {
                return;
            }
        }
        hideTouchCardPreview();
        if (typeof uiState !== 'undefined' && !uiState.isSecondHandSelectingTwo) {
            uiState.selectedCardValue = null;
            if (typeof document.querySelectorAll === 'function') {
                document.querySelectorAll('#human-hand .minute-card.selected').forEach((c) => {
                    if (c.classList) c.classList.remove('selected', 'is-touch-preview');
                });
            }
            const confirmBtn = document.getElementById('confirm-move-btn');
            if (confirmBtn) confirmBtn.disabled = true;
        }
    });
}

function showTouchCardPreview(cardValue, gearValue) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    const host = document.getElementById('human-player-area');
    if (!host || typeof host.appendChild !== 'function') return;

    ensureTouchPreviewOutsideListener();
    ensureClockTapConfirmListener();

    let pill = document.getElementById('touch-card-preview-pill');
    if (!pill) {
        pill = document.createElement('div');
        pill.id = 'touch-card-preview-pill';
        pill.className = 'touch-card-preview-pill';
        pill.setAttribute('role', 'status');
        pill.setAttribute('aria-live', 'polite');
        host.appendChild(pill);
    }

    const v = Number(cardValue);
    const gear = Math.max(0, Number(gearValue) || 0);
    let tierKey = 'mid';
    let tierFallback = '中段核心';
    let tierI18nKey = 'ui.touch_preview.tier_mid';
    if (v <= 20) {
        tierKey = 'low';
        tierFallback = '低點避險';
        tierI18nKey = 'ui.touch_preview.tier_low';
    } else if (v >= 46) {
        tierKey = 'high';
        tierFallback = '高點王牌';
        tierI18nKey = 'ui.touch_preview.tier_high';
    }

    const tierLabel = (window.i18n ? window.i18n.t(tierI18nKey) : null) || tierFallback;
    const hintText = (window.i18n ? window.i18n.t('ui.touch_preview.tap_again_hint') : null) || '再點卡牌、點鐘面或上滑出牌';
    const esc = (v) => (typeof window !== 'undefined' && typeof window.escapeHtml === 'function')
        ? window.escapeHtml(v)
        : String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    if (pill.dataset) pill.dataset.tier = tierKey;
    pill.innerHTML = `<span class="touch-preview-num">#${esc(v)}</span><span class="touch-preview-tier">${esc(tierLabel)}</span><span class="touch-preview-gp">${esc(gear)} GP</span><span class="touch-preview-hint">${esc(hintText)}</span>`;
    if (pill.classList) pill.classList.add('is-visible');
}

// --- 一般分鐘卡拖放（Drag & Drop）出牌控制器 ---
// 遵循三大核心事件架構：
// 1. pointerdown（按下）：提升卡牌 zIndex 至最高層並記錄進入「拖曳中」狀態，註冊全域 Stage (window) 移動與放開事件。
// 2. pointermove（移動）：綁定於整個視窗 Stage (window)，游標快速移動離開卡牌時也不會中斷，並以 !important 即時更新卡牌座標。
// 3. pointerup / pointerupoutside (pointercancel / blur / mouseleave)：綁定於整個視窗 Stage，確保拖出視窗外放開也不會卡死，並恢復圖層與狀態。

function bindMinuteCardDragToPlay(cardEl, cardValue, gameState) {
    if (!cardEl || typeof cardEl.addEventListener !== 'function') return;

    ensureClockLayoutSyncListeners();
    ensureClockTapConfirmListener();

    let isPendingDrag = false;
    let isDragging = false;
    let hasDraggedOut = false; // 是否曾拖離手牌區（只有拖離後再拖回手牌區，才顯示「收回」）
    let activePointerId = null;
    let activePointerType = 'mouse';
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let minDy = 0;
    let isDropReady = false;
    let hasCommitted = false;

    // 加大「拖拉回手牌不打出」的判定範圍 (Hitbox / Check box)
    const checkIsInCancelZone = (clientX, clientY, dy) => {
        // 1. 取得手牌區或玩家塢的判定範圍
        const handEl = document.getElementById('human-hand') || document.getElementById('human-player-area');
        if (handEl && typeof handEl.getBoundingClientRect === 'function') {
            const rect = handEl.getBoundingClientRect();
            // 大幅加大判定區：向上延伸 80px，左右各擴充 60px，向下延伸至螢幕底端
            if (clientY >= (rect.top - 80) &&
                clientX >= (rect.left - 60) &&
                clientX <= (rect.right + 60)) {
                return true;
            }
        }
        // 2. 備用垂直位移判定：向上拖曳未超過 95px，或向下拉回 (dy >= -95) 均視為回收區
        if (dy >= -95) {
            return true;
        }
        return false;
    };

    const checkIsInsideClock = (clientX, clientY) => isPointInsideClockTarget(clientX, clientY);

    const syncDropPlayHalo = (active) => {
        if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return;
        let halo = document.getElementById('drop-play-halo');
        if (!active) {
            if (halo && halo.classList) halo.classList.remove('is-active');
            return;
        }
        if (!halo) {
            halo = document.createElement('div');
            halo.id = 'drop-play-halo';
            halo.className = 'drop-play-halo';
            halo.innerHTML = '<span class="drop-play-halo-ring"></span><span class="drop-play-halo-text">✦ 鬆手出牌</span>';
            document.body.appendChild(halo);
        }
        positionDropPlayHalo();
        if (halo.classList) halo.classList.add('is-active');
    };

    const setClockDropHighlight = (ringActive, haloActive = ringActive) => {
        const clockEl = document.getElementById('clock-face');
        if (clockEl && clockEl.classList) {
            clockEl.classList.toggle('drop-target-active', !!ringActive);
        }
        if (window.ModernBoard && typeof window.ModernBoard.setDropHighlight === 'function') {
            window.ModernBoard.setDropHighlight(!!ringActive);
        }
        syncDropPlayHalo(!!haloActive);
    };

    const detachStageListeners = () => {
        window.removeEventListener('pointermove', onStagePointerMove);
        window.removeEventListener('pointerup', onStagePointerUp);
        window.removeEventListener('pointercancel', onStagePointerUpOutside);
        window.removeEventListener('blur', onStagePointerUpOutside);
        document.removeEventListener('mouseleave', onStageMouseLeave);
    };

    const removeRetrieveBadge = () => {
        const b = cardEl.querySelector('.card-retrieve-badge');
        if (b) b.remove();
    };

    const ensureRetrieveBadge = () => {
        let b = cardEl.querySelector('.card-retrieve-badge');
        if (!b) {
            b = document.createElement('div');
            b.className = 'card-retrieve-badge';
            const retrieveText = (window.i18n ? window.i18n.t('ui.discard_pile.retrieve_badge') : null) || '↩ 收回';
            b.textContent = retrieveText;
            cardEl.appendChild(b);
        }
    };

    const commitCardPlay = () => {
        if (hasCommitted) return;
        const gs = window.globalGameState || gameState;
        const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
        if (isMinuteCardPlayBlocked(gs, humanId)) {
            resetCardToHand();
            return;
        }
        const playFn = (typeof window.handleHumanChoice === 'function')
            ? window.handleHumanChoice
            : (typeof handleHumanChoice === 'function' ? handleHumanChoice : null);
        if (!playFn) return;

        hasCommitted = true;
        hideTouchCardPreview();
        setClockDropHighlight(false);
        removeRetrieveBadge();

        if (window.gameAudio && typeof window.gameAudio.playConfirm === 'function') {
            window.gameAudio.playConfirm();
        }

        cardEl.classList.remove('is-dragging', 'is-drop-ready', 'is-retrieving');
        const ok = playFn(gs, cardValue);
        if (ok) {
            uiState.selectedCardValue = null;
            updateUI(gs);
        } else {
            hasCommitted = false;
            resetCardToHand();
        }
    };

    const resetCardToHand = () => {
        isDropReady = false;
        hasDraggedOut = false;
        minDy = 0;
        setClockDropHighlight(false);
        removeRetrieveBadge();
        cardEl.classList.remove('is-dragging', 'is-drop-ready', 'is-retrieving');
        cardEl.classList.add('is-returning');
        cardEl.style.removeProperty('transform');
        cardEl.style.removeProperty('z-index');
        cardEl.dataset.dragDx = '0';
        cardEl.dataset.dragDy = '0';
        setTimeout(() => {
            cardEl.classList.remove('is-returning');
        }, 260);
    };

    // 2. pointermove（移動）：智慧判定橫向滑動手牌 vs 向上拖曳出牌
    const onStagePointerMove = (e) => {
        if (hasCommitted) return;
        if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;

        const dx = e.clientX - startX;
        const dy = e.clientY - startY;

        // 若仍處於判定起點階段，辨析手勢方向
        if (isPendingDrag && !isDragging) {
            const absDx = Math.abs(dx);
            const absDy = Math.abs(dy);

            // A. 水平位移主導：判定為檢視橫向手牌塢，釋放拖曳監聽由原生/容器滾動接手
            if (absDx > absDy + 3 && dy > -12) {
                isPendingDrag = false;
                detachStageListeners();
                return;
            }

            // B. 向上拖動主導（垂直向上拉出超過 10px 或滑鼠拖曳）：正式進入出牌拖放
            const isMouseDrag = (e.pointerType === 'mouse' && Math.hypot(dx, dy) > 5);
            const isTouchUpward = (dy <= -10);

            if (isTouchUpward || isMouseDrag) {
                isPendingDrag = false;
                isDragging = true;
                window.isDraggingCard = true;
                hideTouchCardPreview();
                clearHandFanSpread(cardEl.parentElement);
                cardEl.classList.remove('is-returning', 'is-retrieving');
                cardEl.classList.add('is-dragging');
                removeRetrieveBadge();
                cardEl.style.setProperty('z-index', 'var(--z-dragging-card, 4000)', 'important');
                setClockDropHighlight(true, false);
                try { cardEl.setPointerCapture(activePointerId); } catch (_) {}
                if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
                    window.gameAudio.playClick();
                }
            } else {
                return;
            }
        }

        if (!isDragging) return;

        const vy = e.clientY - lastY;
        const vx = Math.max(-14, Math.min(14, (e.clientX - lastX) * 0.65));
        lastX = e.clientX;
        lastY = e.clientY;

        // 觸控拖曳向上偏移 (Drag Offset)，避免手指遮擋卡牌數字與鐘面放置目標
        const touchDragOffsetY = (activePointerType === 'touch') ? -58 : 0;
        const effectiveClientY = e.clientY + touchDragOffsetY;
        const effectiveDy = dy + touchDragOffsetY;

        if (effectiveDy < minDy) {
            minDy = effectiveDy;
        }

        cardEl.dataset.dragDx = String(dx);
        cardEl.dataset.dragDy = String(effectiveDy);

        const inCancelZone = checkIsInCancelZone(e.clientX, effectiveClientY, effectiveDy);
        const inClock = checkIsInsideClock(e.clientX, effectiveClientY);

        if (minDy < -70 || inClock) {
            hasDraggedOut = true;
        }

        const ready = !inCancelZone && (inClock || effectiveDy < -110);

        if (ready !== isDropReady) {
            isDropReady = ready;
            cardEl.classList.toggle('is-drop-ready', isDropReady);
            setClockDropHighlight(true, isDropReady);
        }

        const isRetrieving = hasDraggedOut && !isDropReady && inCancelZone;

        cardEl.classList.toggle('is-retrieving', isRetrieving);
        if (isRetrieving) {
            ensureRetrieveBadge();
        } else {
            removeRetrieveBadge();
        }

        const scale = isDropReady ? 1.22 : 1.10;
        const baseFanY = (cardEl.parentElement && cardEl.parentElement.classList && cardEl.parentElement.classList.contains('hand-fan-layout') && cardEl.dataset)
            ? (parseFloat(cardEl.dataset.fanY || '0') || 0)
            : 0;
        cardEl.style.setProperty('transform', `translate3d(${dx}px, ${dy + baseFanY + touchDragOffsetY}px, 0) rotate(${vx}deg) scale(${scale})`, 'important');
    };

    // 3A. pointerup（正常放開）：若拖曳出牌則出牌；若僅是點擊（無位移）則切換選取狀態！
    const onStagePointerUp = (e) => {
        if (activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;

        const wasDragging = isDragging;
        const wasPending = isPendingDrag;

        isDragging = false;
        isPendingDrag = false;
        window.isDraggingCard = false;
        hasDraggedOut = false;
        activePointerId = null;
        detachStageListeners();

        if (wasDragging) {
            if (isDropReady) {
                commitCardPlay();
            } else {
                resetCardToHand();
            }
        } else if (wasPending) {
            const isTouchInput = ((e && e.pointerType) || activePointerType) === 'touch';
            const isAlreadySelected = (uiState.selectedCardValue === cardValue);

            // 觸控二段式出牌：已抬升預覽中，再次輕點同一張卡牌直接打出
            if (isTouchInput && isAlreadySelected) {
                hideTouchCardPreview();
                commitCardPlay();
                return;
            }

            // 單擊選取切換（觸控首點＝抬升預覽；桌機單擊＝切換選取）
            uiState.selectedCardValue = isAlreadySelected ? null : cardValue;

            const handParent = cardEl.parentElement || document.getElementById('human-hand');
            if (handParent) {
                const allCards = handParent.querySelectorAll('.minute-card');
                allCards.forEach(c => {
                    const v = parseInt(c.getAttribute('data-value'), 10);
                    const isSelectedCard = (v === uiState.selectedCardValue);
                    c.classList.toggle('selected', isSelectedCard);
                    c.classList.toggle('is-touch-preview', isSelectedCard && isTouchInput);
                });
            }

            if (uiState.selectedCardValue === cardValue) {
                const clockEl = document.getElementById('clock-face');
                if (clockEl && clockEl.classList) clockEl.classList.add('drop-target-active');
                if (window.ModernBoard && typeof window.ModernBoard.setDropHighlight === 'function') {
                    window.ModernBoard.setDropHighlight(true);
                }
                if (isTouchInput) {
                    const gearVal = parseInt(cardEl.getAttribute('data-gear') || '0', 10);
                    showTouchCardPreview(cardValue, gearVal);
                } else {
                    const pill = document.getElementById('touch-card-preview-pill');
                    if (pill && pill.classList) pill.classList.remove('is-visible');
                }
            } else {
                hideTouchCardPreview();
            }

            const confirmBtn = document.getElementById('confirm-move-btn');
            if (confirmBtn && !uiState.isSecondHandSelectingTwo) {
                confirmBtn.style.display = 'inline-block';
                confirmBtn.disabled = (uiState.selectedCardValue === null);
            }
            const curHuman = gameState?.players?.find(p => p.id === (typeof getEffectiveHumanPlayerId === 'function' ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID));
            syncOneSixtyStatusAndSwapBtn(gameState, curHuman, { isWaitingMinuteInput: gameState?.currentRoundAIChoices !== null });

            if (window.gameAudio && typeof window.gameAudio.playClick === 'function') {
                window.gameAudio.playClick();
            }

            if (window.TutorialModeManager && typeof window.TutorialModeManager.updateTutorialPointers === 'function') {
                window.TutorialModeManager.updateTutorialPointers(gameState);
            }
        }
    };

    // 3B. pointerupoutside（拖出視窗外放開或中斷）
    const onStagePointerUpOutside = () => {
        if (isDragging) {
            isDragging = false;
            window.isDraggingCard = false;
            hasDraggedOut = false;
            activePointerId = null;
            detachStageListeners();
            resetCardToHand();
        } else {
            isPendingDrag = false;
            detachStageListeners();
        }
    };

    const onStageMouseLeave = (e) => {
        if (isDragging && (!e || e.buttons === 0)) {
            onStagePointerUpOutside();
        }
    };

    // 1. pointerdown（按下）：不強制 preventDefault，保留手牌塢原生橫向滾動
    cardEl.addEventListener('pointerdown', (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        if (uiState.isSecondHandSelectingTwo || hasCommitted) return;

        isPendingDrag = true;
        isDragging = false;
        hasDraggedOut = false;
        activePointerId = (e.pointerId !== undefined) ? e.pointerId : null;
        activePointerType = (e && e.pointerType) ? e.pointerType : 'mouse';
        startX = e.clientX;
        startY = e.clientY;
        lastX = e.clientX;
        lastY = e.clientY;
        minDy = 0;
        isDropReady = false;
        cardEl.dataset.dragDx = '0';
        cardEl.dataset.dragDy = '0';

        window.addEventListener('pointermove', onStagePointerMove);
        window.addEventListener('pointerup', onStagePointerUp);
        window.addEventListener('pointercancel', onStagePointerUpOutside);
        window.addEventListener('blur', onStagePointerUpOutside);
        document.addEventListener('mouseleave', onStageMouseLeave);
    });

    // 無障礙快速後備：雙擊卡牌直接飛入鐘面出牌
    cardEl.addEventListener('dblclick', () => {
        if (!uiState.isSecondHandSelectingTwo && !hasCommitted) {
            detachStageListeners();
            commitCardPlay();
        }
    });
}

// --- 秒針 UI 控制 (輔助函式) ---
function updateSecondHandControls(gameState, humanPlayer, flags) {
    const sWrap = document.getElementById('seconds-ability-controls');
    const sBtn = document.getElementById('seconds-ability-btn');
    const sCancel = document.getElementById('seconds-ability-cancel-btn');
    const sHint = document.getElementById('seconds-ability-hint');
    const overlay = document.getElementById('seconds-choice-overlay');

    const secCost = (gameState && gameState.gameMode === '3P')
        ? (window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT_3P || 2)
        : (window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT || 3);
    const canUseSecondHand = window.GAME_CONFIG.enableAbilities && humanPlayer && humanPlayer.roleCard === '秒針' &&
        flags.isWaitingMinuteInput && !flags.isWaitingAngelOpenBidAck && !flags.isWaitingSecondFinalChoice && !gameState.gameEnded && !gameState.abilityMarker &&
        !humanPlayer.specialAbilityUsed && humanPlayer.mana >= secCost && humanPlayer.hand.length >= 2;

    if (sWrap) sWrap.style.display = (canUseSecondHand || uiState.isSecondHandSelectingTwo) ? 'block' : 'none';
    if (sBtn) {
        sBtn.style.display = (canUseSecondHand || uiState.isSecondHandSelectingTwo) ? 'inline-block' : 'none';
        sBtn.disabled = !canUseSecondHand || uiState.isSecondHandSelectingTwo;
    }
    if (sCancel) {
        sCancel.style.display = uiState.isSecondHandSelectingTwo ? 'inline-block' : 'none';
        sCancel.disabled = false;
    }
    if (sHint) sHint.style.display = uiState.isSecondHandSelectingTwo ? 'block' : 'none';

    // 二選一彈窗
    if (overlay) {
        if (flags.isWaitingSecondFinalChoice && gameState.secondHandPendingCards && gameState.secondHandPendingCards.length === 2) {
            const [a, b] = gameState.secondHandPendingCards;
            const btnA = document.getElementById('seconds-choice-a');
            const btnB = document.getElementById('seconds-choice-b');
            if (btnA) { btnA.textContent = String(a.value); btnA.dataset.value = String(a.value); }
            if (btnB) { btnB.textContent = String(b.value); btnB.dataset.value = String(b.value); }

            const revealedEl = document.getElementById('seconds-revealed-others');
            if (revealedEl) {
                const rawList = Array.isArray(gameState.secondHandRevealedChoices)
                    ? gameState.secondHandRevealedChoices
                    : (Array.isArray(gameState.currentMinuteChoices) ? gameState.currentMinuteChoices : []);
                const myId = humanPlayer ? humanPlayer.id : '';
                const others = rawList
                    .filter(c => c && c.playerId !== myId && c.card && typeof c.card.value === 'number')
                    .slice()
                    .sort((x, y) => y.card.value - x.card.value);

                revealedEl.innerHTML = '';
                const titleDiv = document.createElement('div');
                titleDiv.className = 'seconds-revealed-title';
                titleDiv.textContent = '其他角色已翻開的分鐘卡（由大到小）：';
                revealedEl.appendChild(titleDiv);

                const listDiv = document.createElement('div');
                listDiv.className = 'seconds-revealed-list';
                if (others.length === 0) {
                    listDiv.textContent = '（尚無其他角色出牌資訊）';
                } else {
                    others.forEach(c => {
                        const chip = document.createElement('span');
                        chip.className = 'seconds-revealed-chip';
                        const nameSpan = document.createElement('span');
                        nameSpan.textContent = String(c.playerName || c.playerId || '');
                        const valSpan = document.createElement('span');
                        valSpan.className = 'seconds-revealed-val';
                        valSpan.textContent = `[ ${c.card.value} ]`;
                        chip.appendChild(nameSpan);
                        chip.appendChild(valSpan);
                        listDiv.appendChild(chip);
                    });
                }
                revealedEl.appendChild(listDiv);

                const drawnHours = Array.isArray(gameState.currentDrawnHourCards) ? gameState.currentDrawnHourCards : [];
                if (drawnHours.length > 0) {
                    const hrDiv = document.createElement('div');
                    hrDiv.className = 'seconds-revealed-hours';
                    hrDiv.textContent = `本回合小時卡：${drawnHours.map(h => `${h.number}${h.isPrecious ? '★' : ''}`).join(' / ')}`;
                    revealedEl.appendChild(hrDiv);
                }
            }

            if (overlay.classList.contains('hidden')) {
                if (typeof openModal === 'function') openModal(overlay, btnA || undefined);
                else if (typeof window !== 'undefined' && typeof window.openModal === 'function') window.openModal(overlay, btnA || undefined);
                else if (overlay) { overlay.classList.remove('hidden'); overlay.style.display = 'block'; }
            }
        } else if (!overlay.classList.contains('hidden')) {
            if (typeof closeModal === 'function') closeModal(overlay);
            else if (typeof window !== 'undefined' && typeof window.closeModal === 'function') window.closeModal(overlay);
            else if (overlay) { overlay.classList.add('hidden'); overlay.style.display = 'none'; }
        }
    }

    // 4P 時之惡開局強制棄牌中央彈窗
    const sinOverlay = document.getElementById('sin-discard-overlay');
    if (sinOverlay) {
        const shouldOpenSinDiscard = Boolean(
            gameState &&
            gameState.waitingSinPreRoundDiscard &&
            humanPlayer &&
            gameState.waitingSinPreRoundDiscardPlayerId === humanPlayer.id &&
            gameState.sinPreRoundDiscardOptions &&
            !gameState.gameEnded
        );
        if (shouldOpenSinDiscard) {
            const { minValue, maxValue } = gameState.sinPreRoundDiscardOptions;
            const minBtn = document.getElementById('sin-discard-min-btn');
            const maxBtn = document.getElementById('sin-discard-max-btn');
            if (minBtn) minBtn.textContent = `棄掉最低 [${minValue}]`;
            if (maxBtn) maxBtn.textContent = `棄掉最高 [${maxValue}]`;
            if (sinOverlay.classList.contains('hidden')) {
                if (typeof openModal === 'function') openModal(sinOverlay, minBtn || undefined);
                else if (typeof window !== 'undefined' && typeof window.openModal === 'function') window.openModal(sinOverlay, minBtn || undefined);
                else { sinOverlay.classList.remove('hidden'); sinOverlay.style.display = 'block'; }
            }
        } else if (!sinOverlay.classList.contains('hidden')) {
            if (typeof closeModal === 'function') closeModal(sinOverlay);
            else if (typeof window !== 'undefined' && typeof window.closeModal === 'function') window.closeModal(sinOverlay);
            else { sinOverlay.classList.add('hidden'); sinOverlay.style.display = 'none'; }
        }
    }

    // 分針挑卡後主畫面浮動跳格操作列（方便手機版無需打開右側抽屜）
    const minBar = document.getElementById('minute-hand-float-bar');
    if (minBar) {
        const showMinBar = Boolean(
            gameState &&
            !gameState.gameEnded &&
            flags?.isWaitingAbilityChoice &&
            humanPlayer &&
            humanPlayer.roleCard === '分針'
        );
        if (showMinBar) {
            const minCost = window.GAME_DATA?.ABILITY_COSTS?.MINUTE_HAND_MOVE || 2;
            const canUseBase = Boolean(window.GAME_CONFIG?.enableAbilities) && !gameState.abilityMarker;
            const ccwInfo = (typeof getMinuteHandJumpCost === 'function')
                ? getMinuteHandJumpCost(gameState, humanPlayer, 'ccw')
                : { targetPos: null, totalCost: minCost, isOccupied: false };
            const cwInfo = (typeof getMinuteHandJumpCost === 'function')
                ? getMinuteHandJumpCost(gameState, humanPlayer, 'cw')
                : { targetPos: null, totalCost: minCost, isOccupied: false };
            const canJumpCcw = canUseBase && ccwInfo.targetPos !== null && (humanPlayer.mana || 0) >= ccwInfo.totalCost;
            const canJumpCw = canUseBase && cwInfo.targetPos !== null && (humanPlayer.mana || 0) >= cwInfo.totalCost;
            const lbl = document.getElementById('minute-hand-float-label');
            const ccwBtn = document.getElementById('minute-float-ccw-btn');
            const cwBtn = document.getElementById('minute-float-cw-btn');
            if (lbl) lbl.textContent = gameState.abilityMarker ? '分針能力（本回合已封鎖）：' : `分針相鄰移動 (${minCost} MP)：`;
            if (ccwBtn) {
                ccwBtn.disabled = !canJumpCcw;
                ccwBtn.classList.remove('is-occupied-warning');
                const ccwBase = window.i18n ? window.i18n.t('abilities.min_btn_ccw') : '↺ 逆時針';
                ccwBtn.textContent = ccwInfo.targetPos !== null
                    ? `${ccwBase} (→ ${ccwInfo.targetPos} 點)`
                    : ccwBase;
            }
            if (cwBtn) {
                cwBtn.disabled = !canJumpCw;
                cwBtn.classList.remove('is-occupied-warning');
                const cwBase = window.i18n ? window.i18n.t('abilities.min_btn_cw') : '↻ 順時針';
                cwBtn.textContent = cwInfo.targetPos !== null
                    ? `${cwBase} (→ ${cwInfo.targetPos} 點)`
                    : cwBase;
            }
            minBar.style.display = 'flex';
        } else {
            minBar.style.display = 'none';
        }
    }

    // 受詛者保護 GP=0 時魔主畫面浮動操作列
    const sczBar = document.getElementById('cursed-protect-float-bar');
    if (sczBar) {
        const showSczBar = Boolean(
            gameState &&
            !gameState.gameEnded &&
            gameState.waitingCursedProtectChoice &&
            Array.isArray(gameState.cursedProtectTargets) &&
            gameState.cursedProtectTargets.length > 0 &&
            humanPlayer &&
            humanPlayer.type === '受詛者'
        );
        if (showSczBar) {
            const btnsEl = document.getElementById('cursed-protect-float-btns');
            if (btnsEl) {
                btnsEl.innerHTML = '';
                gameState.cursedProtectTargets.forEach(t => {
                    const btn = document.createElement('button');
                    btn.className = 'minute-float-btn';
                    btn.type = 'button';
                    btn.textContent = `⛨ 保護 ${t.name} (${t.pos}點｜-2 盾)`;
                    btn.onclick = () => {
                        if (typeof handleHumanCursedProtectChoice === 'function') {
                            handleHumanCursedProtectChoice(window.globalGameState, t.id);
                        }
                    };
                    btnsEl.appendChild(btn);
                });
                const skipBtn = document.createElement('button');
                skipBtn.className = 'minute-float-btn is-skip';
                skipBtn.type = 'button';
                skipBtn.textContent = window.i18n ? window.i18n.t('abilities.min_btn_skip') : '略過';
                skipBtn.onclick = () => {
                    if (typeof handleHumanCursedProtectChoice === 'function') {
                        handleHumanCursedProtectChoice(window.globalGameState, 'skip');
                    }
                };
                btnsEl.appendChild(skipBtn);
            }
            sczBar.style.display = 'flex';
        } else {
            sczBar.style.display = 'none';
        }
    }
}

function syncOneSixtyStatusAndSwapBtn(gameState, humanPlayer, flags) {
    const pillEl = document.getElementById('one-sixty-status-pill');
    if (pillEl) {
        const isPure = typeof gameState?.gameMode === 'string' && gameState.gameMode.startsWith('PURE');
        const abilitiesOn = typeof window !== 'undefined' && window.GAME_CONFIG?.enableAbilities;
        if (!isPure && abilitiesOn && typeof isMinuteCardPlayedInGame === 'function') {
            const p1 = isMinuteCardPlayedInGame(gameState, 1);
            const p60 = isMinuteCardPlayedInGame(gameState, 60);
            const tags = [];
            if (p1) tags.push('<span class="one-sixty-tag">1 已出</span>');
            if (p60) tags.push('<span class="one-sixty-tag">60 已出</span>');
            if (tags.length > 0) {
                pillEl.innerHTML = tags.join('');
                pillEl.style.display = 'inline-flex';
            } else {
                pillEl.style.display = 'none';
            }
        } else {
            pillEl.style.display = 'none';
        }
    }

    const swapBtn = document.getElementById('second-hand-swap-inline-btn');
    if (swapBtn) {
        const sel = uiState.selectedCardValue;
        let targetTo = null;
        if (
            flags?.isWaitingMinuteInput &&
            !flags?.isWaitingAngelOpenBidAck &&
            !uiState.isSecondHandSelectingTwo &&
            humanPlayer &&
            typeof canUseSecondHandSwap === 'function'
        ) {
            if (sel === 60 && canUseSecondHandSwap(gameState, humanPlayer, 60, 1)) targetTo = 1;
            else if (sel === 1 && canUseSecondHandSwap(gameState, humanPlayer, 1, 60)) targetTo = 60;
        }
        if (targetTo !== null) {
            const cost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SWAP) || 1;
            swapBtn.textContent = `${cost} MP 當成 [${targetTo}] 打出`;
            swapBtn.dataset.fromValue = String(sel);
            swapBtn.dataset.toValue = String(targetTo);
            swapBtn.style.display = 'inline-block';
        } else {
            swapBtn.style.display = 'none';
            delete swapBtn.dataset.fromValue;
            delete swapBtn.dataset.toValue;
        }
    }
}

if (typeof window !== 'undefined') {
    window.renderHumanPlayerArea = renderHumanPlayerArea;
    window.applyHandFanLayout = applyHandFanLayout;
    window.isModernFanHandEnabled = isModernFanHandEnabled;
}
