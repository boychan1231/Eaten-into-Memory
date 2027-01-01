// js/ui/ui_panel_abilities.js
// 幼體進化進度、高階指針異能、時之惡異能與受詛者任務面板（由 ui_panels.js 拆出）


function escAbilityHtml(v) {
    if (typeof window !== 'undefined' && typeof window.escapeHtml === 'function') {
        return window.escapeHtml(v);
    }
    return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// --- F. 進化 / 能力 / 任務面板 ---
function renderEvolutionPanel(gameState, humanPlayer) {
    const progressArea = document.getElementById('evolution-progress-area');
    if (!progressArea) return;

    if (!humanPlayer || humanPlayer.isEjected) {
        if (progressArea.dataset && progressArea.dataset.youngRenderSig) {
            delete progressArea.dataset.youngRenderSig;
        }
        progressArea.innerHTML = '';
        return;
    }

    const isYoungHuman = (typeof window !== 'undefined' && typeof window.isYoungTimeDemon === 'function')
        ? window.isYoungTimeDemon(humanPlayer)
        : (humanPlayer.type === '時魔' && String(humanPlayer.roleCard || '').includes('幼'));
    const isEvolvedHuman = (typeof window !== 'undefined' && typeof window.isEvolvedTimeDemon === 'function')
        ? window.isEvolvedTimeDemon(humanPlayer)
        : ['時針', '分針', '秒針'].includes(humanPlayer.roleCard);

    if (isYoungHuman) {
        const takenRoles = (gameState.players || [])
            .filter(p => p.id !== humanPlayer.id && !p.isEjected)
            .map(p => p.roleCard)
            .sort()
            .join(',');
        const cardsSig = (humanPlayer.hourCards || [])
            .map(c => `${c.number}:${c.ageGroup || ''}:${c.isPrecious ? 1 : 0}`)
            .join('|');
        const angelBidSig = (gameState.gameMode === '5P_ANGEL' && gameState.angelRevealedBid && gameState.currentRoundAIChoices !== null)
            ? String(gameState.angelRevealedBid.value)
            : '';
        const youngSig = `${gameState.gameMode || ''}|${humanPlayer.id}|${humanPlayer.roleCard || ''}|${takenRoles}|${cardsSig}|${angelBidSig}`;
        const activeEl = (typeof document !== 'undefined') ? document.activeElement : null;
        const isSelectFocused = Boolean(
            activeEl &&
            activeEl.id === 'target-role-select' &&
            (typeof progressArea.contains !== 'function' || progressArea.contains(activeEl))
        );
        if (isSelectFocused && progressArea.dataset && progressArea.dataset.youngRenderSig === youngSig) {
            return;
        }
        if (progressArea.dataset) {
            progressArea.dataset.youngRenderSig = youngSig;
        }
    } else if (progressArea.dataset && progressArea.dataset.youngRenderSig) {
        delete progressArea.dataset.youngRenderSig;
    }

    progressArea.innerHTML = '';

    // 0. 純競標模式：無角色能力與進化
    if (humanPlayer.type === 'pure') {
        progressArea.innerHTML = `<div class="evo-empty-note" style="font-size:0.85rem; color:#bbb; padding:6px 4px;">純競標模式（${gameState.players.length}P）：無角色能力與進化，保留 GP 即為最終分數。</div>`;
        return;
    }

    // 1. 幼體時魔：顯示進化進度
    if (isYoungHuman) {
        renderYoungTimeDemonProgress(gameState, humanPlayer, progressArea);
    }
    // 2. 已進化時魔：顯示能力按鈕
    else if (isEvolvedHuman) {
        renderEvolvedAbilityPanel(gameState, humanPlayer, progressArea);
    }
    // 3. 時之惡：顯示抓人能力
    else if (humanPlayer.type === '時之惡') {
        renderSinAbilityPanel(gameState, humanPlayer, progressArea);
    }
    // 4. 受詛者：顯示任務監控
    else if (humanPlayer.type === '受詛者') {
        renderSczMissionPanel(gameState, humanPlayer, progressArea);
    }
    // 5. 天使：顯示天使專屬能力、覺醒狀態、守護與飛翔面板
    else if (humanPlayer.type === '天使') {
        renderAngelAbilityPanel(gameState, humanPlayer, progressArea);
    }
}

// F-1. 幼體時魔
function renderYoungTimeDemonProgress(gameState, humanPlayer, container) {
    if (typeof window.checkEvolutionCondition === 'function') {
        const cards = humanPlayer.hourCards || [];
        const preciousCount = cards.filter(c => c.isPrecious).length;
        const uniqueAges = new Set(cards.map(c => c.ageGroup).filter(g => g)).size;
        const uniqueNumbers = new Set(cards.map(c => c.number)).size;
        const totalCount = cards.length;

        const cond1 = (uniqueAges >= 3 && preciousCount >= 1);
        const cond2 = (uniqueNumbers >= 4 && preciousCount >= 1);
        const cond3 = (totalCount >= 5 && preciousCount >= 2);
        const cond4 = (preciousCount >= 3);

        const isReady = cond1 || cond2 || cond3 || cond4;

        //過濾已被佔用的身份 ---
        // 1. 找出已被「其他存活玩家」佔用的身份
        const takenRoles = gameState.players
            .filter(p => p.id !== humanPlayer.id && !p.isEjected)
            .map(p => p.roleCard);

        // 2. 定義所有可能的身份
        const allRoles = ['時針', '分針', '秒針'];

        // 3. 決定當前目標 (若原目標已被搶走，嘗試切換到第一個可用的)
        let currentTarget = humanPlayer.targetRoleName || '時針';
        const availableRoles = allRoles.filter(r => !takenRoles.includes(r));

        // 如果當前選的已經被搶走了，且還有其他選擇，暫時顯示為第一個可用的 (視覺上)
        if (takenRoles.includes(currentTarget) && availableRoles.length > 0) {
            currentTarget = availableRoles[0];
            // 這裡可以選擇是否直接更新玩家狀態，建議讓 change 事件去觸發實際更新，
            // 但為了讓下方的 roleDescriptions 顯示正確，這裡先用 effective target。
        }

        // 4. 動態生成下拉選單 HTML
        let optionsHtml = '';
        allRoles.forEach(role => {
            // 如果該身份已被其他人佔用，就跳過 (不生成 option)
            if (takenRoles.includes(role)) return;

            const selected = (currentTarget === role) ? 'selected' : '';
            optionsHtml += `<option value="${role}" ${selected}>${role}</option>`;
        });

        // 若全部被搶光 (極端狀況)
        if (optionsHtml === '') {
            optionsHtml = `<option disabled selected>無可用身份</option>`;
        }

        // --- 修改結束 ---

        const targetLabel = window.i18n ? window.i18n.t('abilities.target_role') : '目標身份：';
        const condMetText = window.i18n ? window.i18n.t('abilities.condition_met') : '✦ 條件達成！回合結束時進化';
        const roleDescriptions = {
            '時針': `<div style="color:#ff9ff3; margin-top:4px;">${window.i18n ? window.i18n.t('abilities.hour_desc') : '⧖ 預知牌頂 + ◆ 1 MP：牌頂移底'}</div>`,
            '分針': `<div style="color:#f368e0; margin-top:4px;">${window.i18n ? window.i18n.t('abilities.min_desc') : '◆ 2 MP：移至下一個有小時卡的格子'}</div>`,
            '秒針': `<div style="color:#00d2d3; margin-top:4px;">${window.i18n ? window.i18n.t('abilities.sec_desc') : '◆ 3 MP：出牌二選一'}</div>`
        };

        const cond1Text = window.i18n ? window.i18n.t('abilities.cond_ages', { ages: uniqueAges, precious: preciousCount }) : `1. 時代 ${uniqueAges}/3, 珍貴 ${preciousCount}/1`;
        const cond2Text = window.i18n ? window.i18n.t('abilities.cond_numbers', { numbers: uniqueNumbers, precious: preciousCount }) : `2. 數字 ${uniqueNumbers}/4, 珍貴 ${preciousCount}/1`;
        const cond3Text = window.i18n ? window.i18n.t('abilities.cond_total', { total: totalCount, precious: preciousCount }) : `3. 總數 ${totalCount}/5, 珍貴 ${preciousCount}/2`;
        const cond4Text = window.i18n ? window.i18n.t('abilities.cond_precious', { precious: preciousCount }) : `4. 珍貴 ${preciousCount}/3 (任意)`;

        const lblAges = window.i18n ? window.i18n.t('abilities.cond_label_ages') : '時代';
        const lblNumbers = window.i18n ? window.i18n.t('abilities.cond_label_numbers') : '數字';
        const lblTotal = window.i18n ? window.i18n.t('abilities.cond_label_total') : '總數';
        const lblPrecious = window.i18n ? window.i18n.t('abilities.cond_label_precious') : '珍貴';

        // 將 optionsHtml 放入 select 中
        let html = `
            <div class="target-role-header">
                <label class="target-role-label">${targetLabel}</label>
                <select id="target-role-select" class="target-role-select">
                    ${optionsHtml}
                </select>
                <div id="target-role-description" style="font-size:0.8rem; line-height:1.4; color:#ddd;">${roleDescriptions[currentTarget] || ''}</div>
            </div>
            <div style="margin-top:10px;">
                ${renderConditionRow(cond1, cond1Text, [
                    { label: lblAges, current: uniqueAges, target: 3, variant: 'normal' },
                    { label: lblPrecious, current: preciousCount, target: 1, variant: 'precious' }
                ], 1)}
                ${renderConditionRow(cond2, cond2Text, [
                    { label: lblNumbers, current: uniqueNumbers, target: 4, variant: 'normal' },
                    { label: lblPrecious, current: preciousCount, target: 1, variant: 'precious' }
                ], 2)}
                ${renderConditionRow(cond3, cond3Text, [
                    { label: lblTotal, current: totalCount, target: 5, variant: 'normal' },
                    { label: lblPrecious, current: preciousCount, target: 2, variant: 'precious' }
                ], 3)}
                ${renderConditionRow(cond4, cond4Text, [
                    { label: lblPrecious, current: preciousCount, target: 3, variant: 'precious' }
                ], 4)}
            </div>
        `;
        if (isReady) {
            html += `<div style="margin-top:8px; color:#ffd27f; text-align:center; font-weight:bold; border:1px dashed #ffd27f; padding:4px;">${condMetText}</div>`;
        }
        container.innerHTML = html;

        const selectEl = document.getElementById('target-role-select');
        if (selectEl && typeof selectEl.addEventListener === 'function') {
            selectEl.addEventListener('change', (e) => {
                humanPlayer.targetRoleName = e.target.value;
                const descriptionEl = document.getElementById('target-role-description');
                if (descriptionEl) descriptionEl.innerHTML = roleDescriptions[e.target.value] || '';
                if (globalGameState && globalGameState.isOnlineMatch && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
                    window.OnlineLobbyClient.sendAction({ type: 'USE_ABILITY', ability: 'SET_TARGET_ROLE', role: e.target.value });
                }
                updateUI(globalGameState);
            });

            // 如果發現當前記憶的 targetRoleName 其實已經被隱藏了(不合法)，
            // 且 select 已經自動跳到第一個合法選項，我們需要同步更新回 humanPlayer
            // 這樣下一幀繪製時描述文字才會正確
            if (selectEl.value && selectEl.value !== humanPlayer.targetRoleName) {
                humanPlayer.targetRoleName = selectEl.value;
                // 不用急著 updateUI，等下次循環或玩家操作即可，
                // 或是這裡可以手動呼叫一次 updateUI(globalGameState) 來即時刷新描述文字
            }
        }
    }
}

function renderConditionRow(isMet, text, lampGroups, index) {
    const safeTitle = String(text || '').replace(/"/g, '&quot;');
    const badgeLabel = index != null ? String(index) : '';
    let bodyHtml = text;
    if (Array.isArray(lampGroups) && lampGroups.length > 0) {
        const capsulesHtml = lampGroups.map(group => {
            const target = Math.max(1, Number(group.target) || 1);
            const current = Math.max(0, Number(group.current) || 0);
            const pct = Math.min(100, Math.round((current / target) * 100));
            const isLit = current >= target;
            const isPartial = !isLit && current > 0;
            const isPrecious = group.variant === 'precious';
            const cls = [
                'cond-capsule',
                isPrecious ? 'is-precious' : '',
                isLit ? 'is-lit' : '',
                isPartial ? 'is-partial' : ''
            ].filter(Boolean).join(' ');
            return `
                <span class="${cls}" style="--cond-fill:${pct}%;">
                    <span class="cond-capsule-text">
                        <span class="cond-capsule-label">${group.label}</span>
                        <span class="cond-capsule-count">${current}/${target}</span>
                    </span>
                </span>
            `;
        }).join('');
        bodyHtml = `<div class="cond-capsules">${capsulesHtml}</div>`;
    }
    return `<div class="condition-row ${isMet ? 'met' : ''}" title="${safeTitle}" aria-label="${safeTitle}"><div class="condition-icon" aria-hidden="true">${badgeLabel}</div><div class="condition-text">${bodyHtml}</div></div>`;
}

function makeAbilityReasonTag(text) {
    return `<span class="ability-reason-tag">${text}</span>`;
}

// F-2. 已進化時魔
function renderEvolvedAbilityPanel(gameState, humanPlayer, parent) {
    const role = humanPlayer.roleCard;
    const container = document.createElement('div');
    container.className = 'evo-ability-panel';
    const roleTitleEl = document.createElement('div');
    roleTitleEl.className = 'evo-role-title';
    roleTitleEl.style.color = ROLE_COLORS[role] || '#ffd27f';
    roleTitleEl.textContent = role || '';
    container.appendChild(roleTitleEl);

    // 1. 檢查封印狀態
    const isAbilityLocked = !!gameState.abilityMarker;

    // --- 時針 (Time Hand) ---
    if (role === '時針') {
        const baseCost = window.GAME_DATA?.ABILITY_COSTS?.TIME_HAND_MOVE || 1;

        // 顯示牌庫頂資訊
        const topCard = (Array.isArray(gameState.hourDeck) && gameState.hourDeck.length > 0)
            ? gameState.hourDeck[gameState.hourDeck.length - 1] : null;

        let contentHtml = '';
        if (isAbilityLocked) {
            contentHtml = `<div style="color:#ff6b6b; font-weight:bold;"><span class="material-symbols-outlined icon-inline">block</span> ${escAbilityHtml(window.i18n ? window.i18n.t('abilities.hour_predict_disabled') : '預知能力失效')}</div>`;
        } else if (!topCard) {
            contentHtml = `<div style="color:#aaa;">${escAbilityHtml(window.i18n ? window.i18n.t('abilities.hour_deck_empty') : '(牌庫已空)')}</div>`;
        } else {
            const star = topCard.isPrecious ? '<span style="color:#ffd27f; font-size:1.2rem;">★</span>' : '';
            const localizedAge = escAbilityHtml(window.i18n ? window.i18n.getAgeGroupName(topCard.ageGroup || '') : (topCard.ageGroup || ''));
            const safeNum = escAbilityHtml(topCard.number);
            const topCardText = window.i18n
                ? window.i18n.t('abilities.hour_top_card', { number: safeNum, age: localizedAge, star })
                : `⧖ 牌庫頂：<strong>${safeNum}</strong> <span style="font-size:0.8rem; color:#ccc;">${localizedAge}</span> ${star}`;
            contentHtml = `<div style="font-size:0.9rem; margin-bottom:6px; border-bottom:1px dashed #666; padding-bottom:4px; color:#fff;">${topCardText}</div>`;
        }

        const passiveContainer = document.createElement('div');
        passiveContainer.style.cssText = 'background:rgba(0,0,0,0.3); padding:8px; border-radius:4px; margin-bottom:8px; border:1px solid #555; text-align:center;';
        passiveContainer.innerHTML = contentHtml;
        container.appendChild(passiveContainer);

        // 按鈕邏輯
        const moveCount = humanPlayer.hourHandMoveCount || 0;
        const currentCost = (moveCount === 0) ? baseCost : 2;

        // 判斷是否可用 (增加 !isAbilityLocked 檢查)
        const canUse = !gameState.gameEnded &&
            !isAbilityLocked &&
            !humanPlayer.hourHandSwapUsed &&
            humanPlayer.mana >= currentCost &&
            gameState.hourDeck.length > 0 &&
            (!humanPlayer.specialAbilityUsed && moveCount < 2);

        const btn = document.createElement('button');
        btn.className = 'evo-btn';
        btn.setAttribute('data-prebid-action', 'true');

        if (isAbilityLocked) {
            // 封鎖狀態樣式
            btn.innerHTML = `<span class="material-symbols-outlined icon-inline">block</span> ` + (window.i18n ? window.i18n.t('abilities.locked_btn') : `能力被封鎖`);
            btn.style.backgroundColor = '#555';
            btn.style.color = '#999';
            btn.disabled = true;
        } else {
            // 正常狀態
            btn.style.backgroundColor = '#ff9ff3';
            if (moveCount === 0) {
                btn.innerHTML = window.i18n
                    ? window.i18n.t('abilities.hour_move_btn', { cost: currentCost })
                    : `${currentCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">將頂牌移至底部</span>`;
            } else {
                btn.innerHTML = window.i18n
                    ? window.i18n.t('abilities.hour_move_again_btn', { cost: currentCost })
                    : `${currentCost} MP<br><span style="font-size:0.8rem; font-weight:bold;"><span class="material-symbols-outlined icon-inline">restart_alt</span> 再移動一次 (剩1次)</span>`;
            }
            if (!canUse) {
                let reason = '不可用';
                if (gameState.gameEnded) reason = '已結束';
                else if (humanPlayer.hourHandSwapUsed) reason = '已用頂牌置換';
                else if (humanPlayer.specialAbilityUsed || moveCount >= 2) reason = '本回合已用';
                else if ((humanPlayer.mana || 0) < currentCost) reason = `MP ${humanPlayer.mana || 0}/${currentCost}`;
                else if (!Array.isArray(gameState.hourDeck) || gameState.hourDeck.length === 0) reason = '牌庫已空';
                btn.innerHTML += makeAbilityReasonTag(reason);
            }
            btn.disabled = !canUse;
            btn.onclick = () => {
                if (typeof hourHandMoveTopToBottom === 'function') {
                    hourHandMoveTopToBottom(globalGameState, humanPlayer.id);
                    updateUI(globalGameState);
                }
            };
        }
        container.appendChild(btn);

        // 時針新能力：3 MP 頂牌置換（新小時卡打出前，每回合限 1 次，全模式適用）
        const swapTopCost = window.GAME_DATA?.ABILITY_COSTS?.HOUR_HAND_SWAP_TOP || 3;
        const isPreMinutePhase = gameState.phase === 'preMinute' ||
            (Boolean(gameState.isOnlineMatch) && gameState.phase === 'minute' && gameState.pendingOnlineActionType === 'PLAY_MINUTE_CARD');
        const canSwapTop = !isAbilityLocked &&
            !gameState.gameEnded &&
            isPreMinutePhase &&
            typeof canUseHourHandSwapTopCard === 'function' &&
            canUseHourHandSwapTopCard(gameState, humanPlayer);
        const swapTopBtn = document.createElement('button');
        swapTopBtn.className = 'evo-btn';
        swapTopBtn.setAttribute('data-prebid-action', 'true');
        swapTopBtn.style.marginTop = '6px';
        if (isAbilityLocked) {
            swapTopBtn.innerHTML = `<span class="material-symbols-outlined icon-inline">block</span> ` + (window.i18n ? window.i18n.t('abilities.locked_btn') : '能力被封鎖');
            swapTopBtn.style.backgroundColor = '#555';
            swapTopBtn.style.color = '#999';
            swapTopBtn.disabled = true;
        } else {
            swapTopBtn.style.backgroundColor = '#c56cf0';
            swapTopBtn.innerHTML = window.i18n
                ? window.i18n.t('abilities.hour_swap_top_btn', { cost: swapTopCost })
                : `${swapTopCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">頂牌置換（腳下未鎖定卡 ⇄ 頂牌並移位）</span>`;
            if (!canSwapTop) {
                let reason = '不可用';
                if (gameState.gameEnded) reason = '已結束';
                else if (!isPreMinutePhase) reason = '新小時卡打出前可用';
                else if (humanPlayer.hourHandSwapUsed) reason = '本回合已用';
                else if ((humanPlayer.hourHandMoveCount || 0) > 0) reason = '已用頂牌移底';
                else if ((humanPlayer.mana || 0) < swapTopCost) reason = `MP ${humanPlayer.mana || 0}/${swapTopCost}`;
                else if (typeof humanPlayer.currentClockPosition !== 'number') reason = '尚未上鐘面';
                else if (!Array.isArray(gameState.hourDeck) || gameState.hourDeck.length === 0) reason = '牌庫已空';
                else reason = '腳下無未鎖定卡';
                swapTopBtn.innerHTML += makeAbilityReasonTag(reason);
            }
            swapTopBtn.disabled = !canSwapTop;
            swapTopBtn.onclick = () => {
                if (typeof hourHandSwapTopCard === 'function') {
                    hourHandSwapTopCard(globalGameState, humanPlayer.id);
                    updateUI(globalGameState);
                }
            };
        }
        container.appendChild(swapTopBtn);

        // --- 分針 (Minute Hand) ---
    } else if (role === '分針') {
        const COST = window.GAME_DATA?.ABILITY_COSTS?.MINUTE_HAND_MOVE || 2;

        if (gameState.waitingMinuteHandChoice) {
            if (isAbilityLocked) {
                container.innerHTML += `<div style="color:#ff6b6b">異常：封鎖狀態下不應顯示選擇面板。</div>`;
            } else {
                const desc = document.createElement('div');
                desc.className = 'evo-desc';
                desc.innerHTML = `<span style="color:#f368e0">${window.i18n ? window.i18n.t('abilities.min_prompt') : '◆ 請選擇移動方向 (僅可移至相鄰且有卡片的格子)：'}`;
                container.appendChild(desc);

                const btnGroup = document.createElement('div');
                btnGroup.style.display = 'flex';
                btnGroup.style.gap = '5px';
                const makeBtn = (txt, val, color) => {
                    const b = document.createElement('button');
                    b.className = 'evo-btn';
                    b.style.background = color;
                    b.textContent = txt;
                    b.onclick = () => handleHumanAbilityChoice(globalGameState, val);
                    return b;
                }
                const findTargetFn = (typeof window !== 'undefined' && typeof window.findMinuteHandTargetPosition === 'function')
                    ? window.findMinuteHandTargetPosition
                    : (typeof findMinuteHandTargetPosition === 'function' ? findMinuteHandTargetPosition : (gs, pos, dir) => {
                        if (!gs || !Array.isArray(gs.clockFace) || typeof pos !== 'number') return null;
                        const adj = (dir === 'ccw') ? (pos <= 1 ? 12 : pos - 1) : (pos >= 12 ? 1 : pos + 1);
                        const s = gs.clockFace.find(x => x.position === adj);
                        return (s && Array.isArray(s.cards) && s.cards.length > 0) ? adj : null;
                    });
                const ccwTarget = findTargetFn(gameState, humanPlayer.currentClockPosition, 'ccw');
                const cwTarget = findTargetFn(gameState, humanPlayer.currentClockPosition, 'cw');
                const ccwCostInfo = (typeof getMinuteHandJumpCost === 'function')
                    ? getMinuteHandJumpCost(gameState, humanPlayer, ccwTarget)
                    : { totalCost: COST, isOccupied: false };
                const cwCostInfo = (typeof getMinuteHandJumpCost === 'function')
                    ? getMinuteHandJumpCost(gameState, humanPlayer, cwTarget)
                    : { totalCost: COST, isOccupied: false };
                const ccwBase = window.i18n ? window.i18n.t('abilities.min_btn_ccw') : '↺ 逆時針';
                const cwBase = window.i18n ? window.i18n.t('abilities.min_btn_cw') : '↻ 順時針';
                const ccwPosTxt = ccwTarget !== null ? `→ ${ccwTarget} 點` : '--';
                const cwPosTxt = cwTarget !== null ? `→ ${cwTarget} 點` : '--';
                const ccwTxt = `${ccwBase} (${ccwPosTxt})`;
                const cwTxt = `${cwBase} (${cwPosTxt})`;
                const skipTxt = window.i18n ? window.i18n.t('abilities.min_btn_skip') : '略過';

                const ccwBtn = makeBtn(ccwTxt, 'ccw', '#00d2d3');
                const cwBtn = makeBtn(cwTxt, 'cw', '#ff9ff3');
                if (ccwTarget === null || (humanPlayer.mana || 0) < ccwCostInfo.totalCost) {
                    ccwBtn.disabled = true;
                    ccwBtn.style.opacity = '0.5';
                    const ccwReason = ccwTarget === null ? '無相鄰牌' : `MP ${humanPlayer.mana || 0}/${ccwCostInfo.totalCost}`;
                    ccwBtn.innerHTML = `${ccwTxt}${makeAbilityReasonTag(ccwReason)}`;
                }
                if (cwTarget === null || (humanPlayer.mana || 0) < cwCostInfo.totalCost) {
                    cwBtn.disabled = true;
                    cwBtn.style.opacity = '0.5';
                    const cwReason = cwTarget === null ? '無相鄰牌' : `MP ${humanPlayer.mana || 0}/${cwCostInfo.totalCost}`;
                    cwBtn.innerHTML = `${cwTxt}${makeAbilityReasonTag(cwReason)}`;
                }
                btnGroup.appendChild(ccwBtn);
                btnGroup.appendChild(cwBtn);
                btnGroup.appendChild(makeBtn(skipTxt, false, '#777'));
                container.appendChild(btnGroup);
            }
        } else {
            // 靜態描述 (被動觸發)
            const info = document.createElement('div');
            info.className = 'evo-desc';

            if (isAbilityLocked) {
                info.innerHTML = window.i18n
                    ? window.i18n.t('abilities.min_passive_disabled', { cost: COST })
                    : `<span style="color:#888; text-decoration:line-through;">取得小時卡時，可消耗 ${COST} MP 移動。</span><br><span style="color:#ff6b6b; font-weight:bold;">(✕ 本回合失效)</span>`;
            } else {
                info.innerHTML = window.i18n
                    ? window.i18n.t('abilities.min_passive_text', { cost: COST })
                    : `取得小時卡時，可消耗 ${COST} MP 移動至順/逆時針相鄰且已有小時卡的格子。`;
            }
            container.appendChild(info);
        }

        // --- 秒針 (Second Hand) ---
    } else if (role === '秒針') {
        const COST = (gameState.gameMode === '3P')
            ? (window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT_3P || 2)
            : (window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT || 3);
        const isWaitingMinute = gameState.currentRoundAIChoices !== null;
        const isWaitingFinal = !!gameState.waitingSecondHandFinalChoice;

        // 判斷是否可用 (增加 !isAbilityLocked 檢查)
        const canUse = window.GAME_CONFIG.enableAbilities &&
            !isAbilityLocked &&
            isWaitingMinute &&
            !isWaitingFinal &&
            !humanPlayer.specialAbilityUsed &&
            humanPlayer.mana >= COST &&
            humanPlayer.hand.length >= 2;

        if (isWaitingFinal) {
            const desc = document.createElement('div');
            desc.className = 'evo-desc';
            desc.textContent = window.i18n ? window.i18n.t('abilities.sec_pick_one_prompt') : '請選擇一張牌...';
            container.appendChild(desc);
        } else {
            const btn = document.createElement('button');
            btn.className = 'evo-btn';
            btn.setAttribute('data-prebid-action', 'true');

            if (isAbilityLocked) {
                // 封鎖狀態樣式
                btn.innerHTML = `<span class="material-symbols-outlined icon-inline">block</span> ` + (window.i18n ? window.i18n.t('abilities.locked_btn') : `能力被封鎖`);
                btn.style.backgroundColor = '#555';
                btn.style.color = '#999';
                btn.disabled = true;
            } else {
                // 正常 / 取消選擇狀態
                if (uiState.isSecondHandSelectingTwo) {
                    btn.classList.add('is-active');
                    btn.style.backgroundColor = '#ff6b6b';
                    btn.style.color = '#fff';
                    btn.textContent = window.i18n ? window.i18n.t('abilities.sec_btn_cancel') : '取消選擇';
                    btn.onclick = () => { uiState.isSecondHandSelectingTwo = false; uiState.selectedCardValues = []; updateUI(globalGameState); };
                } else {
                    btn.style.backgroundColor = '#00d2d3';
                    btn.innerHTML = window.i18n
                        ? window.i18n.t('abilities.sec_btn_play', { cost: COST })
                        : `${COST} MP<br><span style="font-size:0.8rem; font-weight:normal;">蓋 2 張，翻牌後二選一</span>`;
                    if (!canUse) {
                        let reason = '不可用';
                        if (!window.GAME_CONFIG?.enableAbilities) reason = '未啟用';
                        else if (humanPlayer.specialAbilityUsed) reason = '本回合已用';
                        else if (!isWaitingMinute || isWaitingFinal) reason = '出牌前可用';
                        else if ((humanPlayer.mana || 0) < COST) reason = `MP ${humanPlayer.mana || 0}/${COST}`;
                        else if (!Array.isArray(humanPlayer.hand) || humanPlayer.hand.length < 2) reason = '手牌不足';
                        btn.innerHTML += makeAbilityReasonTag(reason);
                    }
                    btn.disabled = !canUse;
                    btn.onclick = () => { uiState.isSecondHandSelectingTwo = true; uiState.selectedCardValue = null; uiState.selectedCardValues = []; updateUI(globalGameState); };
                }
            }
            container.appendChild(btn);

            if (uiState.isSecondHandSelectingTwo) {
                const hint = document.createElement('div');
                hint.className = 'evo-desc';
                hint.style.color = '#00d2d3';
                hint.textContent = window.i18n ? window.i18n.t('abilities.sec_pick_two_hint') : '▲ 請點擊上方 2 張手牌';
                container.appendChild(hint);
            }

            // 秒針 1 MP 互換能力（1 已打出時 60→1；60 已打出時 1→60）
            if (!isAbilityLocked) {
                const swapCost = window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SWAP || 1;
                const canSwap60To1 = isWaitingMinute && typeof canUseSecondHandSwap === 'function' && canUseSecondHandSwap(gameState, humanPlayer, 60, 1);
                const canSwap1To60 = isWaitingMinute && typeof canUseSecondHandSwap === 'function' && canUseSecondHandSwap(gameState, humanPlayer, 1, 60);

                const swapWrap = document.createElement('div');
                swapWrap.style.cssText = 'display:flex; flex-direction:column; gap:6px; margin-top:8px;';

                const makeSwapBtn = (fromVal, toVal, enabled) => {
                    const sBtn = document.createElement('button');
                    sBtn.className = 'evo-btn';
                    sBtn.setAttribute('data-prebid-action', 'true');
                    sBtn.style.backgroundColor = '#00a8a8';
                    sBtn.style.fontSize = '0.82rem';
                    sBtn.innerHTML = window.i18n
                        ? window.i18n.t('abilities.sec_btn_swap', { cost: swapCost, from: fromVal, to: toVal })
                        : `${swapCost} MP：將 [${fromVal}] 當成 [${toVal}] 打出`;
                    if (!enabled) {
                        let reason = `[${toVal}] 未出`;
                        if (!isWaitingMinute) reason = '出牌前可用';
                        else if (humanPlayer.specialAbilityUsed) reason = '本回合已用';
                        else if ((humanPlayer.mana || 0) < swapCost) reason = `MP ${humanPlayer.mana || 0}/${swapCost}`;
                        else if (!Array.isArray(humanPlayer.hand) || !humanPlayer.hand.some(c => c && c.value === fromVal)) reason = `缺 [${fromVal}]`;
                        sBtn.innerHTML += makeAbilityReasonTag(reason);
                    }
                    sBtn.disabled = !enabled;
                    sBtn.onclick = () => {
                        if (typeof handleHumanSecondHandSwap === 'function') {
                            uiState.isSecondHandSelectingTwo = false;
                            uiState.selectedCardValue = null;
                            uiState.selectedCardValues = [];
                            handleHumanSecondHandSwap(globalGameState, fromVal, toVal);
                            updateUI(globalGameState);
                        }
                    };
                    return sBtn;
                };

                swapWrap.appendChild(makeSwapBtn(60, 1, canSwap60To1));
                swapWrap.appendChild(makeSwapBtn(1, 60, canSwap1To60));

                const swapDesc = document.createElement('div');
                swapDesc.className = 'evo-desc';
                swapDesc.style.fontSize = '0.75rem';
                swapDesc.textContent = window.i18n
                    ? window.i18n.t('abilities.sec_swap_hint')
                    : '本局 1 已打出時可將 60 當 1；60 已打出時可將 1 當 60。';
                swapWrap.appendChild(swapDesc);
                container.appendChild(swapWrap);
            }
        }
    }
    parent.appendChild(container);
}


// F-3. 時之惡 (已更新：新增封印按鈕)
// ui.js - renderSinAbilityPanel 修正版 (左右並排)

function renderSinAbilityPanel(gameState, humanPlayer, parent) {
    const container = document.createElement('div');
    container.className = 'evo-ability-panel';
    const localizedSinName = window.i18n ? window.i18n.getRoleName('時之惡') : '時之惡';
    const sinTitleEl = document.createElement('div');
    sinTitleEl.className = 'evo-role-title';
    sinTitleEl.style.color = '#feca57';
    sinTitleEl.textContent = localizedSinName || '時之惡';
    container.appendChild(sinTitleEl);

    if (gameState.waitingSinPreRoundDiscard && gameState.waitingSinPreRoundDiscardPlayerId === humanPlayer.id && gameState.sinPreRoundDiscardOptions) {
        const { minValue, maxValue } = gameState.sinPreRoundDiscardOptions;
        const promptDiv = document.createElement('div');
        promptDiv.style.cssText = 'font-size:0.85rem; color:#feca57; font-weight:bold; margin-bottom:8px;';
        promptDiv.textContent = '4P 開局強制棄牌：請選擇棄掉最低或最高分鐘卡';
        container.appendChild(promptDiv);

        const discardRow = document.createElement('div');
        discardRow.style.cssText = 'display:flex; gap:8px; width:100%; margin-bottom:10px;';

        const makeDiscardBtn = (label, choice) => {
            const dBtn = document.createElement('button');
            dBtn.className = 'evo-btn';
            dBtn.style.cssText = 'flex:1; background:#e17055; color:#fff; padding:8px 6px;';
            dBtn.textContent = label;
            dBtn.onclick = () => {
                if (typeof handleHumanSinPreRoundDiscard === 'function') {
                    handleHumanSinPreRoundDiscard(globalGameState, choice);
                }
            };
            return dBtn;
        };

        discardRow.appendChild(makeDiscardBtn(`棄掉最低 [${minValue}]`, 'min'));
        discardRow.appendChild(makeDiscardBtn(`棄掉最高 [${maxValue}]`, 'max'));
        container.appendChild(discardRow);
    }

    // 1. 顯示當前規則狀態
    const modeNear = window.i18n ? window.i18n.t('abilities.sin_mode_near') : '扣滅目標：距離最近 (已變更)';
    const modeMax = window.i18n ? window.i18n.t('abilities.sin_mode_max') : '扣滅目標：數值最大 (預設)';
    const currentMode = gameState.sinTargetingMode === 'sin' ? modeNear : modeMax;
    const statusDiv = document.createElement('div');
    statusDiv.style.cssText = 'font-size:0.85rem; color:#aaa; margin-bottom:8px;';
    const statusSpan = document.createElement('span');
    statusSpan.style.color = gameState.sinTargetingMode === 'sin' ? '#ff6b6b' : '#fff';
    statusSpan.textContent = currentMode || '';
    statusDiv.appendChild(statusSpan);
    container.appendChild(statusDiv);

    // ✅ 建立按鈕群組容器 (Flex Row)
    const btnGroup = document.createElement('div');
    btnGroup.style.display = 'flex';
    btnGroup.style.gap = '8px';    // 按鈕之間的間距
    btnGroup.style.width = '100%'; // 填滿寬度

    // 共用變數
    const abilitiesEnabled = Boolean(window.GAME_CONFIG?.enableAbilities);
    const isPreMinutePhase = gameState.phase === 'preMinute' ||
        (Boolean(gameState.isOnlineMatch) && gameState.phase === 'minute' && gameState.pendingOnlineActionType === 'PLAY_MINUTE_CARD');
    const canAct = abilitiesEnabled && !gameState.gameEnded && isPreMinutePhase && !humanPlayer.specialAbilityUsed;

    // --- 按鈕 A：牽引吞噬 (左) ---
    const pullCost = window.GAME_DATA?.ABILITY_COSTS?.SIN_PULL || 2;
    const btnPull = document.createElement('button');
    btnPull.className = 'evo-btn';
    btnPull.setAttribute('data-prebid-action', 'true');
    btnPull.style.flex = '1';
    btnPull.style.backgroundColor = '#feca57';
    btnPull.style.color = '#000';

    const actedTxt = window.i18n ? window.i18n.t('abilities.sin_acted') : '已行動';
    const lackManaTxt = (cost) => window.i18n ? window.i18n.t('abilities.sin_lack_mana', { cost }) : `缺 MP (${cost})`;

    if (!abilitiesEnabled) {
        btnPull.innerHTML = `${window.i18n ? window.i18n.t('abilities.sin_btn_pull', { cost: pullCost }) : `${pullCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">牽引吞噬</span>`}${makeAbilityReasonTag('異能關閉')}`;
        btnPull.disabled = true;
        btnPull.style.backgroundColor = '#555';
        btnPull.style.color = '#ccc';
    } else if (gameState.gameEnded) {
        btnPull.innerHTML = `${window.i18n ? window.i18n.t('abilities.sin_btn_pull', { cost: pullCost }) : `${pullCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">牽引吞噬</span>`}${makeAbilityReasonTag('已結束')}`;
        btnPull.disabled = true;
        btnPull.style.backgroundColor = '#555';
        btnPull.style.color = '#ccc';
    } else if (!isPreMinutePhase) {
        btnPull.innerHTML = `${window.i18n ? window.i18n.t('abilities.sin_btn_pull', { cost: pullCost }) : `${pullCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">牽引吞噬</span>`}${makeAbilityReasonTag('出牌前可用')}`;
        btnPull.disabled = true;
        btnPull.style.backgroundColor = '#444';
        btnPull.style.color = '#aaa';
    } else if (humanPlayer.specialAbilityUsed) {
        btnPull.innerHTML = `${actedTxt}${makeAbilityReasonTag('本回合已用')}`;
        btnPull.disabled = true;
    } else if (humanPlayer.mana < pullCost) {
        btnPull.innerHTML = `${lackManaTxt(pullCost)}${makeAbilityReasonTag(`MP ${humanPlayer.mana}/${pullCost}`)}`;
        btnPull.disabled = true;
    } else {
        btnPull.innerHTML = window.i18n
            ? window.i18n.t('abilities.sin_btn_pull', { cost: pullCost })
            : `${pullCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">牽引吞噬</span>`;
        btnPull.title = window.i18n ? window.i18n.t('abilities.sin_pull_tip') : '搶到小時卡上鐘面並處決距離最近者；未搶到改回預設並退還 MP';
        btnPull.disabled = !canAct;
        btnPull.onclick = () => {
            if (typeof activateSinAbility === 'function') {
                const success = activateSinAbility(globalGameState, humanPlayer.id);
                if (success) updateUI(globalGameState);
            }
        };
    }
    btnGroup.appendChild(btnPull);

    // --- 按鈕 B：封鎖 (中) ---
    const sealCost = window.GAME_DATA?.ABILITY_COSTS?.SIN_SEAL || 3;
    const btnSeal = document.createElement('button');
    btnSeal.className = 'evo-btn';
    btnSeal.setAttribute('data-prebid-action', 'true');
    btnSeal.style.flex = '1';
    btnSeal.style.backgroundColor = '#ff6b6b';
    btnSeal.style.color = '#fff';

    if (!abilitiesEnabled) {
        btnSeal.innerHTML = `${window.i18n ? window.i18n.t('abilities.sin_btn_seal', { cost: sealCost }) : `${sealCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">封鎖時魔</span>`}${makeAbilityReasonTag('異能關閉')}`;
        btnSeal.disabled = true;
        btnSeal.style.backgroundColor = '#555';
        btnSeal.style.color = '#ccc';
    } else if (gameState.gameEnded) {
        btnSeal.innerHTML = `${window.i18n ? window.i18n.t('abilities.sin_btn_seal', { cost: sealCost }) : `${sealCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">封鎖時魔</span>`}${makeAbilityReasonTag('已結束')}`;
        btnSeal.disabled = true;
        btnSeal.style.backgroundColor = '#555';
        btnSeal.style.color = '#ccc';
    } else if (gameState.abilityMarker) {
        btnSeal.innerHTML = `${window.i18n ? window.i18n.t('abilities.locked_btn') : '已封鎖'}${makeAbilityReasonTag('已封印')}`;
        btnSeal.disabled = true;
        btnSeal.style.backgroundColor = '#555';
    } else if ((gameState.sinSealCooldown || 0) > 0) {
        const cdTurns = Math.max(1, Number(gameState.sinSealCooldown) || 1);
        const cdTag = window.i18n ? window.i18n.t('abilities.sin_seal_cd', { turns: cdTurns }) : `冷卻中 (${cdTurns} 回合)`;
        btnSeal.innerHTML = `${window.i18n ? window.i18n.t('abilities.sin_btn_seal', { cost: sealCost }) : `${sealCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">封鎖時魔</span>`}${makeAbilityReasonTag(cdTag)}`;
        btnSeal.disabled = true;
        btnSeal.style.backgroundColor = '#555';
        btnSeal.style.color = '#ccc';
    } else if (!isPreMinutePhase) {
        btnSeal.innerHTML = `${window.i18n ? window.i18n.t('abilities.sin_btn_seal', { cost: sealCost }) : `${sealCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">封鎖時魔</span>`}${makeAbilityReasonTag('出牌前可用')}`;
        btnSeal.disabled = true;
        btnSeal.style.backgroundColor = '#444';
        btnSeal.style.color = '#aaa';
    } else if (humanPlayer.specialAbilityUsed) {
        btnSeal.innerHTML = `${actedTxt}${makeAbilityReasonTag('本回合已用')}`;
        btnSeal.disabled = true;
        btnSeal.style.backgroundColor = '#555';
    } else if (humanPlayer.mana < sealCost) {
        btnSeal.innerHTML = `${lackManaTxt(sealCost)}${makeAbilityReasonTag(`MP ${humanPlayer.mana}/${sealCost}`)}`;
        btnSeal.disabled = true;
        btnSeal.style.backgroundColor = '#555';
    } else {
        btnSeal.innerHTML = window.i18n
            ? window.i18n.t('abilities.sin_btn_seal', { cost: sealCost })
            : `${sealCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">封鎖時魔</span>`;
        btnSeal.title = window.i18n ? window.i18n.t('abilities.sin_seal_tip') : '本回合封印全體時魔能力';
        btnSeal.disabled = !canAct;
        btnSeal.onclick = () => {
            if (typeof activateSinSealAbility === 'function') {
                const success = activateSinSealAbility(globalGameState, humanPlayer.id);
                if (success) updateUI(globalGameState);
            }
        };
    }
    btnGroup.appendChild(btnSeal);

    // 將兩顆消耗型按鈕加入主容器，並在下方獨立一列顯示「不參與競標棄牌回能（+1 MP）」
    container.appendChild(btnGroup);

    // --- 按鈕 C：不參與競標棄牌回能（+1 MP，三選一互斥） ---
    const btnSkipRecover = document.createElement('button');
    btnSkipRecover.id = 'sin-skip-bid-recover-btn';
    btnSkipRecover.className = 'evo-btn';
    btnSkipRecover.setAttribute('data-prebid-action', 'true');
    btnSkipRecover.style.width = '100%';
    btnSkipRecover.style.marginTop = '8px';
    btnSkipRecover.style.backgroundColor = '#2e86de';
    btnSkipRecover.style.color = '#fff';

    const hasHand = Array.isArray(humanPlayer.hand) && humanPlayer.hand.length > 0;
    const selectedVal = (typeof uiState !== 'undefined' && typeof uiState.selectedCardValue === 'number')
        ? uiState.selectedCardValue
        : null;
    const skipBtnBase = window.i18n
        ? window.i18n.t('abilities.sin_btn_skip_recover')
        : '不競標暗棄 1 張 (+1 MP)';

    if (!abilitiesEnabled) {
        btnSkipRecover.innerHTML = `${skipBtnBase}${makeAbilityReasonTag('異能關閉')}`;
        btnSkipRecover.disabled = true;
        btnSkipRecover.style.backgroundColor = '#555';
        btnSkipRecover.style.color = '#ccc';
    } else if (gameState.gameEnded) {
        btnSkipRecover.innerHTML = `${skipBtnBase}${makeAbilityReasonTag('已結束')}`;
        btnSkipRecover.disabled = true;
        btnSkipRecover.style.backgroundColor = '#555';
        btnSkipRecover.style.color = '#ccc';
    } else if (!isPreMinutePhase) {
        btnSkipRecover.innerHTML = `${skipBtnBase}${makeAbilityReasonTag('出牌前可用')}`;
        btnSkipRecover.disabled = true;
        btnSkipRecover.style.backgroundColor = '#444';
        btnSkipRecover.style.color = '#aaa';
    } else if (humanPlayer.specialAbilityUsed) {
        btnSkipRecover.innerHTML = `${actedTxt}${makeAbilityReasonTag('本回合已用')}`;
        btnSkipRecover.disabled = true;
        btnSkipRecover.style.backgroundColor = '#555';
    } else if (!hasHand) {
        btnSkipRecover.innerHTML = `${skipBtnBase}${makeAbilityReasonTag('無手牌')}`;
        btnSkipRecover.disabled = true;
        btnSkipRecover.style.backgroundColor = '#555';
    } else if (selectedVal === null) {
        btnSkipRecover.innerHTML = `${skipBtnBase}${makeAbilityReasonTag('先選 1 張手牌')}`;
        btnSkipRecover.disabled = true;
        btnSkipRecover.style.backgroundColor = '#3c6382';
        btnSkipRecover.style.color = '#d2dae2';
        btnSkipRecover.title = window.i18n ? window.i18n.t('abilities.sin_skip_recover_tip') : '先點選 1 張手牌，再按此鍵面朝下棄牌並恢復 +1 MP（僅時之惡退出本回合競標）';
    } else {
        btnSkipRecover.innerHTML = `${skipBtnBase} [${selectedVal}]`;
        btnSkipRecover.title = window.i18n ? window.i18n.t('abilities.sin_skip_recover_tip') : '面朝下棄掉所選手牌並恢復 +1 MP（僅時之惡退出本回合競標，其餘角色照常競標）';
        btnSkipRecover.disabled = !canAct;
        btnSkipRecover.onclick = () => {
            if (typeof activateSinSkipBidRecover === 'function') {
                const ok = activateSinSkipBidRecover(globalGameState, humanPlayer.id, selectedVal);
                if (ok) {
                    if (typeof uiState !== 'undefined') uiState.selectedCardValue = null;
                    updateUI(globalGameState);
                }
            }
        };
    }
    container.appendChild(btnSkipRecover);

    parent.appendChild(container);
}


// F-4. 受詛者專用面板：顯示「已固定」與「敵人持有」的珍貴卡
function renderSczMissionPanel(gameState, humanPlayer, parent) {
    const container = document.createElement('div');
    container.className = 'evo-ability-panel';
    container.innerHTML = `<div class="evo-role-title" style="color:#54a0ff"><span class="material-symbols-outlined icon-inline">bar_chart</span> 珍貴卡分佈監控</div>`;

    // 受詛者出牌前補盾主動按鈕（消耗 3 MP 讓自身護盾 +1，每回合限一次）
    const shieldCost = window.GAME_DATA?.ABILITY_COSTS?.CURSED_SHIELD_UP || 3;
    const isPreBidPhase = gameState.currentRoundAIChoices !== null;
    const isAbilityLocked = !!gameState.abilityMarker;
    const canShieldUp = Boolean(
        window.GAME_CONFIG?.enableAbilities &&
        !gameState.gameEnded &&
        !isAbilityLocked &&
        isPreBidPhase &&
        !humanPlayer.specialAbilityUsed &&
        (humanPlayer.mana || 0) >= shieldCost
    );
    const shieldBtn = document.createElement('button');
    shieldBtn.className = 'evo-btn';
    shieldBtn.setAttribute('data-prebid-action', 'true');
    shieldBtn.style.cssText = 'width:100%; margin-bottom:8px; background:#54a0ff; color:#000;';
    if (isAbilityLocked) {
        shieldBtn.innerHTML = `${window.i18n ? window.i18n.t('abilities.locked_btn') : '✕ 能力被封鎖'}${makeAbilityReasonTag('已封印')}`;
        shieldBtn.disabled = true;
        shieldBtn.style.background = '#555';
        shieldBtn.style.color = '#ccc';
    } else if (humanPlayer.specialAbilityUsed) {
        shieldBtn.innerHTML = `⛨ 本回合已補盾${makeAbilityReasonTag('本回合已用')}`;
        shieldBtn.disabled = true;
        shieldBtn.style.background = '#555';
        shieldBtn.style.color = '#ccc';
    } else if (!isPreBidPhase) {
        shieldBtn.innerHTML = `⛨ ${shieldCost} MP：護盾 +2${makeAbilityReasonTag('出牌前可用')}`;
        shieldBtn.disabled = true;
        shieldBtn.style.background = '#444';
        shieldBtn.style.color = '#aaa';
    } else if ((humanPlayer.mana || 0) < shieldCost) {
        shieldBtn.innerHTML = `⛨ ${shieldCost} MP：護盾 +2${makeAbilityReasonTag(`MP ${humanPlayer.mana || 0}/${shieldCost}`)}`;
        shieldBtn.disabled = true;
        shieldBtn.style.background = '#555';
        shieldBtn.style.color = '#ccc';
    } else {
        shieldBtn.innerHTML = `⛨ ${shieldCost} MP<br><span style="font-size:0.8rem; font-weight:normal;">自身護盾 +2（每回合限 1 次）</span>`;
        shieldBtn.onclick = () => {
            if (globalGameState && globalGameState.isOnlineMatch && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
                window.OnlineLobbyClient.sendAction({ type: 'USE_ABILITY', ability: 'CURSED_SHIELD_UP' });
                return;
            }
            if (typeof activateCursedShieldAbility === 'function') {
                const ok = activateCursedShieldAbility(globalGameState, humanPlayer.id);
                if (ok && typeof updateUI === 'function') updateUI(globalGameState);
            }
        };
    }
    if (!canShieldUp) shieldBtn.disabled = true;
    container.appendChild(shieldBtn);

    if (gameState.waitingCursedProtectChoice && Array.isArray(gameState.cursedProtectTargets) && gameState.cursedProtectTargets.length > 0) {
        const protectBox = document.createElement('div');
        protectBox.style.cssText = 'background:rgba(0, 210, 211, 0.12); border:1px solid #00d2d3; border-radius:6px; padding:8px; margin-bottom:8px;';
        const sczPrompt = window.i18n ? window.i18n.t('abilities.cursed_protect_prompt') : '⛨ 可消耗護盾遠距守護已鎖定珍貴格中 0 GP 時魔（-2 護盾）：';
        protectBox.innerHTML = `<div style="color:#00d2d3; font-weight:bold; font-size:0.9rem; margin-bottom:6px;">${escAbilityHtml(sczPrompt)}</div>`;
        const btnWrap = document.createElement('div');
        btnWrap.style.cssText = 'display:flex; flex-direction:column; gap:5px;';
        gameState.cursedProtectTargets.forEach(t => {
            const b = document.createElement('button');
            b.className = 'evo-btn';
            b.style.background = '#00d2d3';
            b.style.color = '#000';
            b.textContent = `⛨ 保護 ${t.name} (${t.pos} 點)`;
            b.onclick = () => {
                if (typeof handleHumanCursedProtectChoice === 'function') {
                    handleHumanCursedProtectChoice(globalGameState, t.id);
                }
            };
            btnWrap.appendChild(b);
        });
        const skipB = document.createElement('button');
        skipB.className = 'evo-btn';
        skipB.style.background = '#777';
        skipB.textContent = window.i18n ? window.i18n.t('abilities.min_btn_skip') : '略過';
        skipB.onclick = () => {
            if (typeof handleHumanCursedProtectChoice === 'function') {
                handleHumanCursedProtectChoice(globalGameState, 'skip');
            }
        };
        btnWrap.appendChild(skipB);
        protectBox.appendChild(btnWrap);
        container.appendChild(protectBox);
    }

    // --- 區塊 1: 受詛者已固定 (Locked) ---
    const lockedCards = [];
    // 定義已進化的角色名稱，用於排除
    const evolvedRoles = ['時針', '分針', '秒針'];

    gameState.clockFace.forEach(spot => {
        spot.cards.forEach(c => {
            if (c.isPrecious && c.isLocked) {
                lockedCards.push(c.number);
            }
        });
    });
    lockedCards.sort((a, b) => a - b);

    const lockedSection = document.createElement('div');
    lockedSection.style.cssText = 'background:rgba(84, 160, 255, 0.1); border:1px solid #54a0ff; border-radius:6px; padding:8px; margin-bottom:8px;';

    let lockedHtml = `<div style="color:#54a0ff; font-weight:bold; font-size:0.9rem; margin-bottom:5px;"><span class="material-symbols-outlined icon-inline">lock</span> 已固定 (${lockedCards.length}/12)</div>`;
    if (lockedCards.length === 0) {
        lockedHtml += `<div style="color:#888; font-size:0.85rem;">尚未固定任何卡片</div>`;
    } else {
        lockedHtml += `<div style="display:flex; flex-wrap:wrap; gap:4px;">`;
        lockedCards.forEach(num => {
            lockedHtml += `<span style="background:#54a0ff; color:#000; padding:2px 6px; border-radius:4px; font-weight:bold; font-size:0.9rem;">${num}★</span>`;
        });
        lockedHtml += `</div>`;
    }
    lockedSection.innerHTML = lockedHtml;
    container.appendChild(lockedSection);


    // --- 區塊 2: 幼體時魔已收集 (Held by Young Demons) ---
    const enemyHoldings = [];

    gameState.players.forEach(p => {
        // 條件：是時魔 + 未被吞噬
        if (p.type === '時魔' && !p.isEjected) {

            // 判定是否為幼體：
            // 1. roleCard 包含 '幼' (最準確)
            // 2. 或者 roleCard 不在已進化名單中 (防呆後備)
            const roleName = String(p.roleCard || '');
            const isYoung = roleName.includes('幼') || !evolvedRoles.includes(roleName);

            if (isYoung && Array.isArray(p.hourCards) && p.hourCards.length > 0) {
                // 篩選出該玩家持有的「珍貴」卡片
                const heldPrecious = p.hourCards
                    .filter(c => c && c.isPrecious)
                    .map(c => c.number);

                if (heldPrecious.length > 0) {
                    heldPrecious.sort((a, b) => a - b);
                    enemyHoldings.push({ name: p.name, cards: heldPrecious });
                }
            }
        }
    });

    const enemySection = document.createElement('div');
    enemySection.style.cssText = 'background:rgba(255, 107, 107, 0.1); border:1px solid #ff6b6b; border-radius:6px; padding:8px;';

    let enemyHtml = `<div style="color:#ff6b6b; font-weight:bold; font-size:0.9rem; margin-bottom:5px;"><span class="material-symbols-outlined icon-inline">backpack</span> 幼體時魔持有</div>`;

    if (enemyHoldings.length === 0) {
        enemyHtml += `<div style="color:#888; font-size:0.85rem;">目前無威脅 (或是持有卡皆非珍貴)</div>`;
    } else {
        enemyHoldings.forEach(item => {
            enemyHtml += `<div style="margin-top:4px; font-size:0.85rem; color:#ccc;">`;
            enemyHtml += `<span style="color:#fff;">${escAbilityHtml(item.name)}</span>: `;
            item.cards.forEach(num => {
                enemyHtml += `<span style="color:#ff6b6b; border:1px solid #ff6b6b; padding:0 3px; border-radius:3px; margin-left:3px;">${escAbilityHtml(num)}★</span>`;
            });
            enemyHtml += `</div>`;
        });
    }
    enemySection.innerHTML = enemyHtml;
    container.appendChild(enemySection);

    // --- 勝利提示 ---
    if (lockedCards.length >= 12) {
        const winMsg = document.createElement('div');
        winMsg.style.cssText = 'margin-top:8px; text-align:center; color:#ffd27f; font-weight:bold; animation: tipPulse 1s infinite;';
        winMsg.innerHTML = '<span class="material-symbols-outlined icon-inline">celebration</span> 條件達成！請繼續努力保護手中齒輪！';
        container.appendChild(winMsg);
    }

    parent.appendChild(container);
}

// F-5. 天使專屬能力、覺醒、守護與飛翔面板
function renderAngelAbilityPanel(gameState, humanPlayer, parent) {
    const container = document.createElement('div');
    container.className = 'evo-card-box';
    const isAbilityLocked = Boolean(gameState.abilityMarker);
    const isWaitingMinute = gameState.currentRoundAIChoices !== null;
    const awakening = humanPlayer.angelAwakening || null;
    const deductedCount = Math.max(0, humanPlayer.deductedGearCount || 0);
    const mpCap = (typeof window !== 'undefined' && window.ReviewStats && typeof window.ReviewStats.getMpCap === 'function')
        ? window.ReviewStats.getMpCap(humanPlayer)
        : Math.max(0, Math.floor(((typeof humanPlayer.roundStartGearCards === 'number' ? humanPlayer.roundStartGearCards : humanPlayer.gearCards) || 0) * 2));

    const tr = (key, params, fallback) => (window.i18n && typeof window.i18n.t === 'function')
        ? window.i18n.t(key, params)
        : fallback;

    // 標題與計分／資源摘要
    const header = document.createElement('div');
    header.className = 'evo-role-title';
    header.style.color = '#d6f5ff';
    header.textContent = awakening
        ? tr('abilities.angel_title_awakened', { role: awakening }, `天使（覺醒：${awakening}）`)
        : tr('abilities.angel_title', null, '天使');
    container.appendChild(header);

    const summary = document.createElement('div');
    summary.className = 'evo-desc';
    summary.style.cssText = 'font-size:0.82rem; color:#d8e6ff; margin-bottom:8px; line-height:1.45;';
    const deductedLabel = tr('abilities.angel_summary_deducted', null, '本局被扣 GP：');
    const scoreHint = tr('abilities.angel_summary_score_hint', null, '（局終 1:1 換分）');
    const mpHint = tr('abilities.angel_summary_mp_hint', null, '（一般受罰 -1 MP，珍貴小時卡 +1 MP）');
    const wakeLabel = tr('abilities.angel_summary_awakening_label', null, '覺醒狀態：');
    const wakeVal = awakening
        ? tr('abilities.angel_summary_awakened_val', { role: awakening }, `已繼承「${awakening}」`)
        : tr('abilities.angel_summary_unawakened', null, '待兩位時魔進化後覺醒');
    summary.innerHTML =
        `${escAbilityHtml(deductedLabel)}<b style="color:#ffd27f;">${escAbilityHtml(deductedCount)}</b>${escAbilityHtml(scoreHint)}<br>` +
        `MP：<b>${escAbilityHtml(humanPlayer.mana || 0)}/${escAbilityHtml(mpCap)}</b>${escAbilityHtml(mpHint)}<br>` +
        `${escAbilityHtml(wakeLabel)}<b style="color:${awakening ? '#7ee7ff' : '#9aa8c7'};">${escAbilityHtml(wakeVal)}</b>`;
    container.appendChild(summary);

    // 1. 階段 5：天使守護目標選單（同格時魔或受詛者，1 MP + 扣 1 GP，每回合限 1 位）
    if (gameState.waitingAngelProtectChoice && Array.isArray(gameState.angelProtectTargets) && gameState.angelProtectTargets.length > 0) {
        const protectBox = document.createElement('div');
        protectBox.style.cssText = 'background:rgba(126, 231, 255, 0.14); border:1px solid #7ee7ff; border-radius:6px; padding:8px; margin-bottom:8px;';
        const title = document.createElement('div');
        title.style.cssText = 'color:#7ee7ff; font-weight:bold; font-size:0.88rem; margin-bottom:6px;';
        title.textContent = tr('abilities.angel_protect_prompt', null, '⛨ 天使守護（1 MP + 扣 1 GP，最多救 1 位）：');
        protectBox.appendChild(title);

        const btnWrap = document.createElement('div');
        btnWrap.style.cssText = 'display:flex; flex-direction:column; gap:5px;';
        gameState.angelProtectTargets.forEach(t => {
            const b = document.createElement('button');
            b.className = 'evo-btn';
            b.style.background = '#7ee7ff';
            b.style.color = '#000';
            b.textContent = tr('abilities.angel_protect_btn', { name: t.name, pos: t.pos, gp: t.gearCards }, `⛨ 守護 ${t.name} (${t.pos} 格 / ${t.gearCards} GP)`);
            b.onclick = () => {
                if (typeof handleHumanAngelProtectChoice === 'function') {
                    handleHumanAngelProtectChoice(globalGameState, t.id);
                }
            };
            btnWrap.appendChild(b);
        });
        const skipB = document.createElement('button');
        skipB.className = 'evo-btn';
        skipB.style.background = '#777';
        skipB.textContent = tr('abilities.min_btn_skip', null, '略過');
        skipB.onclick = () => {
            if (typeof handleHumanAngelProtectChoice === 'function') {
                handleHumanAngelProtectChoice(globalGameState, 'skip');
            }
        };
        btnWrap.appendChild(skipB);
        protectBox.appendChild(btnWrap);
        container.appendChild(protectBox);
    }

    // 2. 階段 5.5：天使飛翔目標選單（最後一名觸發）
    if (gameState.waitingAngelFlightChoice && Array.isArray(gameState.angelFlightTargets) && gameState.angelFlightTargets.length > 0) {
        const flightBox = document.createElement('div');
        flightBox.style.cssText = 'background:rgba(162, 155, 254, 0.16); border:1px solid #a29bfe; border-radius:6px; padding:8px; margin-bottom:8px;';
        const title = document.createElement('div');
        title.style.cssText = 'color:#c7c2ff; font-weight:bold; font-size:0.88rem; margin-bottom:6px;';
        title.textContent = tr('abilities.angel_flight_prompt', null, '✦ 天使「飛翔」（選擇下一回合落子刻度）：');
        flightBox.appendChild(title);

        const btnWrap = document.createElement('div');
        btnWrap.style.cssText = 'display:flex; flex-direction:column; gap:5px;';
        gameState.angelFlightTargets.forEach(t => {
            const b = document.createElement('button');
            b.className = 'evo-btn';
            b.style.background = t.cost > 1 ? '#a29bfe' : '#74b9ff';
            b.style.color = '#000';
            const dirText = t.delta > 0
                ? tr('abilities.angel_dir_cw', null, '順時針')
                : tr('abilities.angel_dir_ccw', null, '逆時針');
            const stepText = Math.abs(t.delta) === 2
                ? tr('abilities.angel_step_2', null, '跨1格')
                : tr('abilities.angel_step_1', null, '1格');
            b.textContent = tr(
                'abilities.angel_flight_btn',
                { pos: t.position, dir: dirText, step: stepText, cost: t.cost },
                `✦ 飛往 ${t.position} 格（${dirText}${stepText}・${t.cost} MP）`
            );
            b.onclick = () => {
                if (typeof handleHumanAngelFlightChoice === 'function') {
                    handleHumanAngelFlightChoice(globalGameState, t.position);
                }
            };
            btnWrap.appendChild(b);
        });
        const skipF = document.createElement('button');
        skipF.className = 'evo-btn';
        skipF.style.background = '#777';
        skipF.textContent = tr('abilities.min_btn_skip', null, '略過');
        skipF.onclick = () => {
            if (typeof handleHumanAngelFlightChoice === 'function') {
                handleHumanAngelFlightChoice(globalGameState, 'skip');
            }
        };
        btnWrap.appendChild(skipF);
        flightBox.appendChild(btnWrap);
        container.appendChild(flightBox);
    }

    // 3. 時針覺醒：預知牌庫頂牌 ＋ 頂牌移至底部（1/2 MP，限 2 次）
    if (awakening === '時針') {
        const peekBox = document.createElement('div');
        peekBox.style.cssText = 'background:rgba(255, 159, 243, 0.12); border:1px solid #ff9ff3; border-radius:6px; padding:6px 8px; margin-bottom:8px; font-size:0.84rem;';
        if (isAbilityLocked) {
            peekBox.style.color = '#ff7675';
            peekBox.textContent = tr('abilities.angel_peek_locked', null, '⧖【預知牌庫】能力遭封鎖，預知資訊失效。');
        } else if (Array.isArray(gameState.hourDeck) && gameState.hourDeck.length > 0) {
            const topCard = gameState.hourDeck[gameState.hourDeck.length - 1];
            peekBox.style.color = '#ffd2fa';
            peekBox.textContent = tr(
                'abilities.angel_peek_top',
                { num: topCard.number, star: topCard.isPrecious ? '★' : '', age: topCard.ageGroup || '' },
                `⧖【預知牌庫】下一張頂牌：[ ${topCard.number}${topCard.isPrecious ? '★' : ''} ]（${topCard.ageGroup || ''}）`
            );
        } else {
            peekBox.style.color = '#999';
            peekBox.textContent = tr('abilities.angel_peek_empty', null, '⧖【預知牌庫】小時卡牌庫已空。');
        }
        container.appendChild(peekBox);

        const moveCount = humanPlayer.hourHandMoveCount || 0;
        const baseCost = window.GAME_DATA?.ABILITY_COSTS?.TIME_HAND_MOVE || 1;
        const currentCost = moveCount === 0 ? baseCost : 2;
        const canMove = !isAbilityLocked && !gameState.gameEnded && moveCount < 2 &&
            (humanPlayer.mana || 0) >= currentCost &&
            Array.isArray(gameState.hourDeck) && gameState.hourDeck.length > 0;
        const moveBtn = document.createElement('button');
        moveBtn.className = 'evo-btn';
        moveBtn.style.backgroundColor = isAbilityLocked ? '#555' : '#ff9ff3';
        moveBtn.style.color = isAbilityLocked ? '#999' : '#000';
        const leftCount = Math.max(0, 2 - moveCount);
        moveBtn.textContent = isAbilityLocked
            ? tr('abilities.locked_btn', null, '✕ 能力被封鎖')
            : tr('abilities.angel_hour_move_btn', { cost: currentCost, left: leftCount }, `${currentCost} MP：將頂牌移至底部（剩 ${leftCount} 次）`);
        moveBtn.setAttribute('data-prebid-action', 'true');
        moveBtn.disabled = !canMove;
        moveBtn.onclick = () => {
            if (typeof hourHandMoveTopToBottom === 'function') {
                hourHandMoveTopToBottom(globalGameState, humanPlayer.id);
                updateUI(globalGameState);
            }
        };
        container.appendChild(moveBtn);
    }

    // 4. 秒針覺醒：明／暗標切換（1 MP）＋ 1/60 互換打出（1 MP）
    if (awakening === '秒針') {
        const secretCost = window.GAME_DATA?.ABILITY_COSTS?.ANGEL_SECRET_BID || 1;
        const canSecret = !isAbilityLocked && isWaitingMinute && Boolean(gameState.waitingAngelHumanBidFirst) && (humanPlayer.mana || 0) >= secretCost;
        const secretBtn = document.createElement('button');
        secretBtn.className = 'evo-btn';
        secretBtn.setAttribute('data-prebid-action', 'true');
        secretBtn.style.marginBottom = '6px';
        const isSecretOn = Boolean(gameState.angelWantSecretBid && canSecret);
        if (isSecretOn) secretBtn.classList.add('is-active');
        secretBtn.style.backgroundColor = isSecretOn ? '#ffd27f' : '#00d2d3';
        secretBtn.style.color = '#000';
        secretBtn.textContent = isAbilityLocked
            ? tr('abilities.angel_secret_locked', null, '能力被封鎖（強制明標）')
            : (isSecretOn
                ? tr('abilities.angel_secret_on', { cost: secretCost }, `✓ 本回合改採暗標（出牌時扣 ${secretCost} MP）`)
                : tr('abilities.angel_secret_off', { cost: secretCost }, `切換為暗標出牌（消耗 ${secretCost} MP）`));
        secretBtn.disabled = !canSecret;
        secretBtn.onclick = () => {
            globalGameState.angelWantSecretBid = !globalGameState.angelWantSecretBid;
            updateUI(globalGameState);
        };
        container.appendChild(secretBtn);

        if (!isAbilityLocked) {
            const swapCost = window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SWAP || 1;
            const canSwap60To1 = isWaitingMinute && typeof canUseSecondHandSwap === 'function' && canUseSecondHandSwap(gameState, humanPlayer, 60, 1);
            const canSwap1To60 = isWaitingMinute && typeof canUseSecondHandSwap === 'function' && canUseSecondHandSwap(gameState, humanPlayer, 1, 60);
            [
                { from: 60, to: 1, enabled: canSwap60To1 },
                { from: 1, to: 60, enabled: canSwap1To60 }
            ].forEach(({ from, to, enabled }) => {
                const sBtn = document.createElement('button');
                sBtn.className = 'evo-btn';
                sBtn.setAttribute('data-prebid-action', 'true');
                sBtn.style.cssText = 'background-color:#00a8a8; font-size:0.82rem; margin-top:4px;';
                sBtn.textContent = tr('abilities.sec_btn_swap', { cost: swapCost, from, to }, `${swapCost} MP：將 [${from}] 當成 [${to}] 打出`);
                sBtn.disabled = !enabled;
                sBtn.onclick = () => {
                    if (typeof handleHumanSecondHandSwap === 'function') {
                        handleHumanSecondHandSwap(globalGameState, from, to);
                        updateUI(globalGameState);
                    }
                };
                container.appendChild(sBtn);
            });
        }
    }

    parent.appendChild(container);
}

if (typeof window !== 'undefined') {
    window.renderDiscardPile = renderDiscardPile;
    window.renderDiscardPileModal = renderDiscardPileModal;
    window.getTopDiscardCard = getTopDiscardCard;
    window.getAllPlayedCardsInCurrentGameRound = getAllPlayedCardsInCurrentGameRound;
    window.renderScorePanel = renderScorePanel;
    window.renderSpecialVictoryScoreMeter = renderSpecialVictoryScoreMeter;
    window.bindScoreTabs = bindScoreTabs;
    window.renderAngelAbilityPanel = renderAngelAbilityPanel;
}
