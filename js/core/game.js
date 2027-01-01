




var GAME_CONFIG = (typeof window !== 'undefined' && window.GAME_CONFIG) ? window.GAME_CONFIG : (typeof GAME_CONFIG !== 'undefined' ? GAME_CONFIG : { enableAbilities: false });

// 集中管理核心流程的延遲計時器，重開新局時可一次清除，避免殘留計時器干擾新局
var GameScheduler = (() => {
    const activeTimers = new Set();
    return {
        schedule(fn, delayMs = 0) {
            const id = setTimeout(() => {
                activeTimers.delete(id);
                fn();
            }, delayMs);
            activeTimers.add(id);
            return id;
        },
        cancel(id) {
            if (activeTimers.has(id)) {
                clearTimeout(id);
                activeTimers.delete(id);
            }
        },
        clearAll() {
            activeTimers.forEach(id => clearTimeout(id));
            activeTimers.clear();
        },
        pendingCount() {
            return activeTimers.size;
        }
    };
})();
if (typeof window !== 'undefined') {
    window.GameScheduler = GameScheduler;
}

function hasInteractiveAngelOpenBidPanel() {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return false;
    const panelEl = document.getElementById('angel-open-bid-panel');
    const hasRenderer = (typeof renderAngelOpenBidUI === 'function') ||
        (typeof window !== 'undefined' && typeof window.renderAngelOpenBidUI === 'function');
    return Boolean(panelEl && panelEl.id === 'angel-open-bid-panel' && hasRenderer);
}

function isAngelOpenBidVisibleInCurrentPhase(gameState) {
    if (!gameState || gameState.gameMode !== '5P_ANGEL' || gameState.gameEnded) return false;
    if (gameState.angelSecretBidThisTurn) return false;
    const bid = gameState.angelRevealedBid;
    if (!bid || typeof bid.value !== 'number') return false;
    if (gameState.waitingAngelOpenBidAck) return true;
    if (gameState.isPlayingMinuteClash) return true;
    if (gameState.currentRoundAIChoices !== null && gameState.currentRoundAIChoices !== undefined && !gameState.waitingAngelHumanBidFirst) {
        return true;
    }
    if (gameState.isOnlineMatch && gameState.pendingOnlineActionType === 'PLAY_MINUTE_CARD' && !gameState.waitingAngelHumanBidFirst) {
        return true;
    }
    return false;
}

function acknowledgeAngelOpenBid(gameState) {
    if (!gameState || !gameState.waitingAngelOpenBidAck) return false;

    if (typeof document !== 'undefined') {
        const panelEl = document.getElementById('angel-open-bid-panel');
        const activeEl = document.activeElement;
        if (panelEl && activeEl && typeof panelEl.contains === 'function' && panelEl.contains(activeEl) && typeof activeEl.blur === 'function') {
            activeEl.blur();
        }
    }

    gameState.waitingAngelOpenBidAck = false;

    if (gameState.isOnlineMatch) {
        if (typeof window !== 'undefined' && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.acknowledgeAngelOpenBid === 'function') {
            window.OnlineLobbyClient.acknowledgeAngelOpenBid();
        }
        if (typeof updateUI === 'function') updateUI(gameState);
        return true;
    }

    if (Array.isArray(gameState.pendingAngelOpenBidResolveChoices)) {
        const pendingChoices = gameState.pendingAngelOpenBidResolveChoices;
        gameState.pendingAngelOpenBidResolveChoices = null;
        if (typeof updateUI === 'function') updateUI(gameState);
        resolveMinuteCardSelection(gameState, pendingChoices);
        return true;
    }

    if (typeof updateUI === 'function') updateUI(gameState);
    return true;
}

// --- 6. 遊戲流程控制 ---

function startRound(gameState) {
	if (gameState && gameState.isOnlineMatch && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
		window.OnlineLobbyClient.sendAction({ type: 'NEXT_ROUND' });
		return;
	}
	if (!gameState || gameState.gameEnded) {
		appLogger.log("[Game] 遊戲已結束或狀態無效，不能開始下一回合。");
		return;
	}
	if (gameState.phase && gameState.phase !== 'idle') {
		appLogger.log(`[Game] 當前階段為 ${gameState.phase}，非待機狀態，不能重複開始新回合。`);
		return;
	}
	const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
	// 統一透過單一真相來源判定是否仍在等待操作（含 AI／人類／全域待決），禁止直接進入下一回合
    const turnCtrl = (typeof evaluateTurnControlState === 'function')
        ? evaluateTurnControlState(gameState, humanId)
        : ((typeof window !== 'undefined' && typeof window.evaluateTurnControlState === 'function')
            ? window.evaluateTurnControlState(gameState, humanId)
            : null);
    const hasPending = turnCtrl
        ? Boolean(turnCtrl.activePrompt)
        : ((typeof hasActivePendingPrompt === 'function') ? hasActivePendingPrompt(gameState, humanId) : false);

    //防呆：若仍在等待操作（出牌/比牌動畫/小時卡挑選/能力/秒針最終選擇），禁止直接進入下一回合
    if (hasPending) {
        appLogger.log("[Game] 仍在等待操作（出牌/比牌動畫/小時卡挑選/能力/秒針最終選擇），不能開始下一回合。");
        return;
    }

    // 確認通過全部防呆後，才通知 Timer 開始新回合（僅停用 opening 與 roundEnd，保留進行中的快進）
    if (typeof window !== 'undefined' && window.AutoNextRoundTimer) {
        if (typeof window.AutoNextRoundTimer.onRoundStarting === 'function') {
            window.AutoNextRoundTimer.onRoundStarting(gameState);
        } else if (typeof window.AutoNextRoundTimer.stop === 'function') {
            window.AutoNextRoundTimer.stop();
        }
    }

    // 重置本回合天使、時針頂牌置換暫存旗標與重大事件標記
    gameState.angelRevealedBid = null;
    gameState.angelSecretBidThisTurn = false;
    gameState.angelLastPlaceThisTurn = false;
    gameState.waitingAngelHumanBidFirst = false;
    gameState.waitingAngelOpenBidAck = false;
    gameState.pendingAngelOpenBidResolveChoices = null;
    gameState.angelWantSecretBid = false;
    gameState.pendingDeferredPreciousLocks = [];
    gameState.turnHadEjection = false;
    gameState.turnHadEvolution = false;
    (gameState.players || []).forEach(p => {
        if (!p) return;
        p.hourHandSwapUsed = false;
        p.angelFlightUsedThisTurn = false;
    });
	
	const isPure = typeof gameState?.gameMode === 'string' && gameState.gameMode.startsWith('PURE');

	// ✅ 新增：第 4 局開局平衡機制 (僅在第4局且第1回合時觸發)
    // 若牌庫 > 26 張，優先移除「非珍貴的 1」
    if ((gameState.gameMode === '5P' || gameState.gameMode === '5P_ANGEL') && gameState.gameRound === 4 && gameState.roundMarker === 1) {
        if (gameState.hourDeck.length > 26) {
            
            // 1. 找出所有「非珍貴」且數字為「1」的卡
            const candidates = gameState.hourDeck.filter(c => !c.isPrecious && c.number === 1);
            
            // 2. 固定移除 2 張
            const countToRemove = Math.min(2, candidates.length);
            const cardsToRemove = candidates.slice(0, countToRemove);
            
            // 3. 執行移除
            cardsToRemove.forEach(card => {
                const idx = gameState.hourDeck.indexOf(card);
                if (idx !== -1) {
                    gameState.hourDeck.splice(idx, 1);
                }
            });
            
            // 4. 重新洗牌
            if (cardsToRemove.length > 0) {
                shuffle(gameState.hourDeck);
                appLogger.log(`§【第4局平衡】牌庫>26，強制移除 ${cardsToRemove.length} 張「非珍貴 1 號卡」。`);
            }
        }
    }
	
		// 第 5 局開局平衡機制 (僅在第5局且第1回合時觸發)
    // 如果牌庫大於 24 張，優先移除數字小的非珍貴卡，直到剩下 24 張
    if ((gameState.gameMode === '5P' || gameState.gameMode === '5P_ANGEL') && gameState.gameRound === 5 && gameState.roundMarker === 1) {
        if (gameState.hourDeck.length > 24) {
            const targetCount = 24;
            const removeCount = gameState.hourDeck.length - targetCount;
            
            // 1. 找出所有非珍貴卡 (候選名單)
            const nonPreciousCandidates = gameState.hourDeck.filter(c => !c.isPrecious);
            
            // 2. 依照數字由小到大排序 (1, 1, 2, 2, 3...)
            nonPreciousCandidates.sort((a, b) => a.number - b.number);
            
            // 3. 鎖定要移除的卡片 (取前 N 張)
            const cardsToRemove = nonPreciousCandidates.slice(0, removeCount);
            
            // 4. 執行移除
            cardsToRemove.forEach(card => {
                const idx = gameState.hourDeck.indexOf(card);
                if (idx !== -1) {
                    gameState.hourDeck.splice(idx, 1);
                }
            });
            
            // 5. 重新洗牌 (確保剩餘卡片的隨機性)
            shuffle(gameState.hourDeck);
            
            const maxRemovedNum = cardsToRemove.length > 0 ? cardsToRemove[cardsToRemove.length - 1].number : '?';
            appLogger.log(`§【第5局平衡】牌庫過厚 (${gameState.hourDeck.length + cardsToRemove.length}張)，系統已移除 ${cardsToRemove.length} 張非珍貴卡 (數字 1~${maxRemovedNum})，修正為 24 張。`);
        }
    }
	
    gameState.currentMinuteChoices = null;

    appLogger.log(`--- 開始第 ${gameState.gameRound} 局 第 ${gameState.roundMarker} 回合 ---`);

	// === 每回合重置：特殊能力使用狀態 & 本回合拿到的小時卡記錄 ===
	gameState.abilityMarker = false;
	gameState.deathCardSealedThisRound = false;
	gameState.sinTargetingMode = 'default';
	gameState.sinPullCostThisTurn = 0;
	gameState.sinSkippedBidThisTurn = false;
	gameState.sinPullVisualPosition = null;
	gameState.players.forEach(p => {
		p.specialAbilityUsed = false;        
		p.pickedHourThisTurn = false;         
		p.pickedHourCardThisTurnNumber = null;
        p.pickedMinHourThisTurn = false;
        p.hourHandMoveCount = 0;
        p.lastTurnBidValue = null;
	});

    const drawnCards = [];
    if (gameState.hourDeck.length === 0) {
        appLogger.log("※ 小時卡牌庫已空，提早進入局末結算。");
        endGameRound(gameState);
        return;
    }
    while (drawnCards.length < 2 && gameState.hourDeck.length > 0) {
        drawnCards.push(gameState.hourDeck.pop());
    }
    gameState.currentDrawnHourCards = drawnCards;

    // 若本回合出現「12 死亡」小時卡，本回合時之惡以外的所有角色不能使用任何能力
    const hasDeathCard = drawnCards.some(c => c && c.number === 12 && c.ageGroup === '死亡');
    if (!isPure && hasDeathCard) {
        gameState.abilityMarker = true;
        gameState.deathCardSealedThisRound = true;
        appLogger.log('☠【死亡時刻】小時卡「12 死亡」現身！本回合時之惡以外的所有角色皆無法使用能力！');
    }

    // 進入「出分鐘卡前」階段（翻出 2 張小時卡後，時之惡三擇一／時針／受詛者出牌前異能可用）
    gameState.phase = 'preMinute';

    if (!isPure) {
        // ✅ 2. 先嘗試判定「封印全場」(消耗較高，優先判定；若已被 12 死亡封鎖則不重複消耗 MP)
        if (!gameState.abilityMarker && typeof activateSinSealAI === 'function') {
            activateSinSealAI(gameState);
        }

        // ✅ 3. 若沒封印(沒耗魔)，再嘗試判定「牽引吞噬」
        const sinPlayer = gameState.players.find(p => p.type === '時之惡');
        if (sinPlayer && !sinPlayer.specialAbilityUsed) { // 確保沒有一回合放兩招
            if (typeof activateSinTargetingAbility === 'function') {
                activateSinTargetingAbility(gameState);
            }
        }

        // ✅ 4. 若前兩招皆未發動，評估「不參與競標棄牌回能（+1 MP）」
        if (sinPlayer && !sinPlayer.specialAbilityUsed) {
            if (typeof activateSinSkipBidRecoverAI === 'function') {
                activateSinSkipBidRecoverAI(gameState);
            }
        }
    }
	
	const nums = drawnCards.map(c => c?.number).filter(n => typeof n === 'number');
	gameState.roundMinHourNumber = nums.length ? Math.min(...nums) : null;

	// AI 時針：回合前自動偷看/決策（人類時針由 UI 按鈕觸發）
	if (!isPure && typeof hourHandPreMinuteAI === 'function') {
		hourHandPreMinuteAI(gameState);
    }

	// AI 受詛者：出牌前評估是否消耗 3 MP 補盾
	if (!isPure && typeof cursedPreMinuteAI === 'function') {
		cursedPreMinuteAI(gameState);
    }

	// ✅ 修改：每個「新遊戲局」(也就是第 1 回合) 開始時才播放鐘聲
    if (gameState.roundMarker === 1) {
        if (window.gameAudio) window.gameAudio.playChime();
    }

    // 4P 模式：每局開始前，時之惡必須棄掉 1 張數值最低或最高的分鐘卡
    if (gameState.gameMode === '4P' && gameState.roundMarker === 1) {
        if (maybeTriggerSinPreRoundDiscard(gameState)) {
            return;
        }
    }

    appLogger.log(`抽出的小時卡：[${drawnCards.map(c => c?.number ?? 'X').join(', ')}]`);
    appLogger.log("等待玩家打出分鐘卡...");
    processMinuteCardSelection(gameState); 
}

function maybeTriggerSinPreRoundDiscard(gameState) {
    if (!gameState || gameState.gameMode !== '4P') return false;
    if (gameState.sinPreRoundDiscardDoneRound === gameState.gameRound) return false;
    const sinPlayer = Array.isArray(gameState.players) ? gameState.players.find(p => p.type === '時之惡') : null;
    if (!sinPlayer || sinPlayer.isEjected || !Array.isArray(sinPlayer.hand) || sinPlayer.hand.length <= 1) return false;

    const sorted = [...sinPlayer.hand].sort((a, b) => a.value - b.value);
    const minCard = sorted[0];
    const maxCard = sorted[sorted.length - 1];

    const isServerHuman = Array.isArray(gameState.__serverHumanSeatIds)
        ? gameState.__serverHumanSeatIds.includes(sinPlayer.id)
        : null;
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    const isHumanSin = (isServerHuman !== null) ? isServerHuman : (sinPlayer.id === humanId);

    if (!isHumanSin) {
        const pickMax = (maxCard.value >= 50 && typeof checkChance === 'function')
            ? checkChance(0.7)
            : (typeof checkChance === 'function' ? checkChance(0.5) : false);
        const chosen = pickMax ? maxCard : minCard;
        const idx = sinPlayer.hand.findIndex(c => c && c.value === chosen.value);
        if (idx !== -1) {
            sinPlayer.hand.splice(idx, 1);
            sinPlayer.initialHandCount = sinPlayer.hand.length;
            gameState.sinPreRoundDiscardDoneRound = gameState.gameRound;
            appLogger.log(`◆【時之惡】第 ${gameState.gameRound} 局開局棄牌：${sinPlayer.name} 棄掉 [${chosen.value}]。`);
        }
        return false;
    }

    gameState.waitingSinPreRoundDiscard = true;
    gameState.waitingSinPreRoundDiscardPlayerId = sinPlayer.id;
    gameState.sinPreRoundDiscardOptions = { minValue: minCard.value, maxValue: maxCard.value };
    gameState.phase = 'preMinute';
    appLogger.log(`◆【時之惡】第 ${gameState.gameRound} 局開始前，請選擇棄掉最低 [${minCard.value}] 或最高 [${maxCard.value}] 分鐘卡！`);
    if (typeof updateUI === 'function') updateUI(gameState);
    return true;
}

function handleHumanSinPreRoundDiscard(gameState, choice) {
    if (gameState && gameState.isOnlineMatch && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
        const ok = window.OnlineLobbyClient.sendAction({ type: 'USE_ABILITY', ability: 'SIN_PRE_ROUND_DISCARD', choice });
        if (ok) gameState.waitingSinPreRoundDiscard = false;
        return ok;
    }
    if (!gameState || !gameState.waitingSinPreRoundDiscard) return false;
    const sinPlayer = gameState.players.find(p => p.id === gameState.waitingSinPreRoundDiscardPlayerId);
    if (!sinPlayer || !Array.isArray(sinPlayer.hand) || sinPlayer.hand.length <= 1) return false;

    const sorted = [...sinPlayer.hand].sort((a, b) => a.value - b.value);
    const minCard = sorted[0];
    const maxCard = sorted[sorted.length - 1];
    const targetCard = (choice === 'min' || Number(choice) === minCard.value) ? minCard : maxCard;

    const idx = sinPlayer.hand.findIndex(c => c && c.value === targetCard.value);
    if (idx === -1) return false;

    sinPlayer.hand.splice(idx, 1);
    sinPlayer.initialHandCount = sinPlayer.hand.length;
    gameState.sinPreRoundDiscardDoneRound = gameState.gameRound;
    gameState.waitingSinPreRoundDiscard = false;
    gameState.waitingSinPreRoundDiscardPlayerId = null;
    gameState.sinPreRoundDiscardOptions = null;

    appLogger.log(`◆【時之惡】第 ${gameState.gameRound} 局開局棄牌：您棄掉了 [${targetCard.value}]。`);
    const nums = (gameState.currentDrawnHourCards || []).map(c => c?.number).filter(n => typeof n === 'number');
    appLogger.log(`抽出的小時卡：[${nums.length ? nums.join(', ') : 'X'}]`);
    appLogger.log("等待玩家打出分鐘卡...");
    processMinuteCardSelection(gameState);
    if (typeof updateUI === 'function') updateUI(gameState);
    return true;
}



function processMinuteCardSelection(gameState) {
    const choices = [];
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    const humanPlayer = gameState.players.find(p => p.id === humanId);
    const isAngelMode = gameState.gameMode === '5P_ANGEL';
    const angelPlayer = isAngelMode ? gameState.players.find(p => p.type === '天使' && !p.isEjected) : null;

    // 階段 1A：若為 5P_ANGEL 且人類扮演天使（仍有手牌），由人類天使先出牌（其餘 AI 看過明牌後於 handleHumanChoice 階段 1B 出牌）
    if (angelPlayer && angelPlayer.id === humanId && Array.isArray(angelPlayer.hand) && angelPlayer.hand.length > 0) {
        gameState.waitingAngelHumanBidFirst = true;
        gameState.currentRoundAIChoices = [];
        appLogger.log(`\n▶ ${humanPlayer.name}（階段 1A：天使先出牌）！請選擇您的分鐘卡。`);
        const nextStepBtn = document.getElementById('next-step-btn');
        if (nextStepBtn) nextStepBtn.disabled = true;
        return;
    }

    // 階段 1A：若為 5P_ANGEL 且天使為 AI，天使率先公開出牌（秒針覺醒且未封鎖時可選 1 MP 暗標）
    if (angelPlayer && angelPlayer.id !== humanId && Array.isArray(angelPlayer.hand) && angelPlayer.hand.length > 0) {
        const angelCard = makeAIChoice(angelPlayer, gameState);
        if (angelCard) {
            const secretCost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.ANGEL_SECRET_BID) || 1;
            const canSecret = angelPlayer.angelAwakening === '秒針' && !gameState.abilityMarker && (angelPlayer.mana || 0) >= secretCost;
            const wantsSecret = canSecret && (typeof chooseAngelSecretBidAI === 'function' ? chooseAngelSecretBidAI(gameState, angelPlayer, angelCard) : false);
            if (wantsSecret) {
                angelPlayer.mana -= secretCost;
                gameState.angelSecretBidThisTurn = true;
                gameState.angelRevealedBid = null;
                appLogger.log(`✦【天使暗標】${angelPlayer.name} 消耗 ${secretCost} MP 選擇暗標覆蓋出牌。`);
            } else {
                gameState.angelRevealedBid = {
                    playerId: angelPlayer.id,
                    playerName: angelPlayer.name,
                    value: angelCard.value,
                    card: angelCard
                };
                appLogger.log(`✦【天使明牌】${angelPlayer.name} 率先公開打出分鐘卡：[ ${angelCard.value} ]！`);
            }
            choices.push({ playerId: angelPlayer.id, playerName: angelPlayer.name, card: angelCard, roleType: angelPlayer.type });
        }
    }

    // 階段 1B：讓其餘 AI 決定出牌（已可參考 gameState.angelRevealedBid；若時之惡已棄牌回能則不參與競標）
    gameState.players
        .filter(p => p.id !== humanId && !p.isEjected && (!angelPlayer || p.id !== angelPlayer.id))
        .forEach(player => {
            if (player.type === '時之惡' && gameState.sinSkippedBidThisTurn) {
                return;
            }
            const card = makeAIChoice(player, gameState);
            if (card) {
                choices.push({ playerId: player.id, playerName: player.name, card, roleType: player.type });
            }
        });

    // 新增：如果 AI 有出牌，統一在這裡顯示一行精簡的訊息
    if (choices.length > 0) {
        appLogger.log("其他玩家 (AI) 已蓋牌。");
    }

    // 2. 判斷人類玩家狀態
    if (humanPlayer && !humanPlayer.isEjected && humanPlayer.hand.length > 0) {
        appLogger.log(`\n▶ ${humanPlayer.name} 回合！請選擇您的卡牌。`);
        gameState.currentRoundAIChoices = choices;
        const nextStepBtn = document.getElementById('next-step-btn');
        if (nextStepBtn) nextStepBtn.disabled = true;
        return; 
    } else if (humanPlayer && humanPlayer.hand.length === 0) {
        appLogger.log(`\n※ ${humanPlayer.name} 已無手牌，本回合自動略過。`);
    }
    
    resolveMinuteCardSelection(gameState, choices);
}

function handleHumanSecondHandCommit(gameState, chosenCardValues) {
    if (gameState && gameState.isOnlineMatch && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
        const values = Array.isArray(chosenCardValues) ? chosenCardValues.map(Number) : [];
        const ok = window.OnlineLobbyClient.sendAction({ type: 'PLAY_MINUTE_CARD', useSecondHand: true, values });
        if (ok) gameState.currentRoundAIChoices = null;
        return ok;
    }
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    const humanPlayer = gameState.players.find(p => p.id === humanId);
    if (!humanPlayer || humanPlayer.isEjected) return false;

    if (!GAME_CONFIG.enableAbilities || humanPlayer.roleCard !== '秒針') {
        console.warn("目前不能使用秒針能力。");
        return false;
    }
    if (gameState.abilityMarker) {
        console.warn("本回合能力被封鎖，不能使用秒針能力。");
        return false;
    }
    if (humanPlayer.specialAbilityUsed) {
        console.warn("本回合已使用過特殊能力。");
        return false;
    }
	//讀取秒針能力消耗
	const COST = (gameState.gameMode === '3P')
        ? (window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT_3P || 2)
        : (window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SELECT || 3);
    if (humanPlayer.mana < COST) {
        console.warn("MP 不足，不能使用秒針能力。");
        return false;
    }
    if (!Array.isArray(chosenCardValues) || chosenCardValues.length !== 2) {
        console.warn("秒針能力必須選 2 張分鐘卡。");
        return false;
    }

    const [v1, v2] = chosenCardValues;

    const idx1 = humanPlayer.hand.findIndex(c => c.value === v1);
    if (idx1 === -1) return false;
    const card1 = humanPlayer.hand.splice(idx1, 1)[0];

    const idx2 = humanPlayer.hand.findIndex(c => c.value === v2);
    if (idx2 === -1) {
        humanPlayer.hand.push(card1);
        return false;
    }
    const card2 = humanPlayer.hand.splice(idx2, 1)[0];

    // ✅ 只在成功蓋牌後扣 MP
    // M3-1：先記發動前 MP（秒針日誌只記「蓋放 2 張」，最終選哪一張另見
    // handleHumanSecondHandFinalChoice 的 recordCardSwitch）。
    const _reviewMpBefore = humanPlayer.mana;
    humanPlayer.mana -= COST;
	
	if (window.gameAudio) window.gameAudio.playAbility();
	
    humanPlayer.specialAbilityUsed = true;

    gameState.phase = 'postMinute';

    // 保存兩張備選卡
    gameState.secondHandPendingCards = [card1, card2];
    gameState.waitingSecondHandFinalChoice = true;
    gameState.waitingSecondHandFinalChoicePlayerId = humanId;

    // 翻開其他玩家（AI）的牌
    const aiChoices = gameState.currentRoundAIChoices || [];
    gameState.secondHandRevealedChoices = [...aiChoices];

    // ✅ 修正：UI 的「本回合出牌」加入秒針的待選狀態，這樣介面上會顯示 "??"
    gameState.currentMinuteChoices = [...aiChoices, {
        playerId: humanPlayer.id,
        playerName: humanPlayer.name,
        card: { type: 'seconds_pending' },
        roleType: humanPlayer.type
    }];

    // 清掉等待出牌（人類已完成「蓋牌」）
    gameState.currentRoundAIChoices = null;

    appLogger.log(`⧖【秒針】您耗用 ${COST} MP，蓋放 2 張分鐘卡（翻牌後二選一）。`);
    appLogger.log("--- ✦ 翻牌時刻！ ✦ ---");
    aiChoices.forEach(c => {
        if (c.card && c.card.type === 'seconds_pending') {
            appLogger.log(`◈ ${c.playerName} (秒針) 蓋放了 2 張卡牌。`);
        } else {
            appLogger.log(`◈ ${c.playerName} 翻開了：[ ${c.card.value} ]`);
        }
    });
    appLogger.log("⧖【秒針】請從 2 張蓋牌中選 1 張打出。");

    // M3-1：結構化記錄（發動時尚未挑本回合小時卡，位置為上一回合留下者）。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: humanPlayer.id, abilityId: 'second_hand_double', mpCost: COST,
            mpBefore: _reviewMpBefore, mpAfter: humanPlayer.mana,
            mpMax: window.ReviewStats.getMpCap(humanPlayer),
            posBefore: (typeof humanPlayer.currentClockPosition === 'number' ? humanPlayer.currentClockPosition : null),
            posAfter: (typeof humanPlayer.currentClockPosition === 'number' ? humanPlayer.currentClockPosition : null),
            wasPenaltyTargetBefore: false,
            gotPrecious: false,
            secondHandPending: true
        });
    }

    if (typeof updateUI === 'function') updateUI(gameState);
    return true;
}

function handleHumanSecondHandFinalChoice(gameState, chosenValue) {
    if (gameState && gameState.isOnlineMatch && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
        const ok = window.OnlineLobbyClient.sendAction({ type: 'USE_ABILITY', ability: 'SECOND_HAND_FINAL', value: Number(chosenValue) });
        if (ok) gameState.waitingSecondHandFinalChoice = false;
        return ok;
    }
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    const humanPlayer = gameState.players.find(p => p.id === humanId);
    if (!humanPlayer || humanPlayer.isEjected) return false;

    if (!gameState.waitingSecondHandFinalChoice || gameState.waitingSecondHandFinalChoicePlayerId !== humanId) {
        return false;
    }

    const pending = gameState.secondHandPendingCards || [];
    if (pending.length !== 2) {
        console.warn("秒針備選卡不存在。");
        return false;
    }

    const [a, b] = pending;
    const chosen = (a.value === chosenValue) ? a : (b.value === chosenValue ? b : null);
    if (!chosen) {
        console.warn("無效的秒針選擇。");
        return false;
    }
    const other = (chosen === a) ? b : a;

    // 未選擇的卡回手牌
    humanPlayer.hand.push(other);

    // 即時更新人類最後打出的卡牌（供手牌旁棄牌區頂牌顯示）
    gameState.lastPlayedCard = {
        value: chosen.value,
        gear: chosen.gear,
        card: chosen,
        playerId: humanPlayer.id,
        playerName: humanPlayer.name,
        roleType: humanPlayer.type,
        gameRound: gameState.gameRound,
        roundMarker: gameState.roundMarker,
        isHuman: true
    };

    const baseChoices = gameState.secondHandRevealedChoices || [];

    // M3-1：最終選擇點另外記一筆換牌資訊（蓋放時只知有 2 張，不知最終選哪一張），
    // 供階段 5 判定「改變出牌」是否避險。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordCardSwitch(gameState, {
            chosenValue: chosen.value,
            unchosenValue: other.value,
            otherValues: baseChoices.filter(c => c && c.card && typeof c.card.value === 'number').map(c => c.card.value),
            drawnHourNumbers: (gameState.currentDrawnHourCards || []).map(c => c.number).filter(n => typeof n === 'number')
        });
    }

    const allChoices = [...baseChoices, {
        playerId: humanPlayer.id,
        playerName: humanPlayer.name,
        card: chosen,
        roleType: humanPlayer.type
    }];

    gameState.currentMinuteChoices = allChoices;

    // 清理狀態
    gameState.waitingSecondHandFinalChoice = false;
    gameState.waitingSecondHandFinalChoicePlayerId = null;
    gameState.secondHandPendingCards = null;
    gameState.secondHandRevealedChoices = null;

    appLogger.log(`◈ ${humanPlayer.name} (秒針) 從 2 張中選擇翻開：[ ${chosen.value} ]`);

    // ✅ 進入既有流程，但跳過翻牌 log（避免重複顯示）
    resolveMinuteCardSelection(gameState, allChoices, { skipRevealLog: true });

    if (typeof updateUI === 'function') updateUI(gameState);
    return true;
}

function handleHumanSecondHandSwap(gameState, fromValue, toValue) {
    const fromVal = Number(fromValue);
    const toVal = Number(toValue);
    if (gameState && gameState.isOnlineMatch && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
        const ok = window.OnlineLobbyClient.sendAction({ type: 'PLAY_MINUTE_CARD', value: fromVal, swapTo: toVal });
        if (ok) gameState.currentRoundAIChoices = null;
        return ok;
    }

    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    const humanPlayer = (gameState && Array.isArray(gameState.players))
        ? (gameState.players.find(p => p.id === humanId) || gameState.players[0])
        : null;
    if (!humanPlayer || humanPlayer.isEjected) return false;
    if (gameState.currentRoundAIChoices === null) {
        console.warn("目前不處於出分鐘卡階段。");
        return false;
    }
    if (typeof canUseSecondHandSwap !== 'function' || !canUseSecondHandSwap(gameState, humanPlayer, fromVal, toVal)) {
        console.warn("目前不符合秒針 1/60 互換打出條件。");
        return false;
    }

    const idx = humanPlayer.hand.findIndex(c => c && c.value === fromVal);
    if (idx === -1) return false;

    const COST = window.GAME_DATA?.ABILITY_COSTS?.SECOND_HAND_SWAP || 1;
    const origCard = humanPlayer.hand.splice(idx, 1)[0];
    const swappedCard = {
        ...origCard,
        value: toVal,
        originalValue: fromVal,
        isSecondHandSwapped: true
    };

    // M3-1：先記發動前 MP。
    const _reviewMpBefore = humanPlayer.mana;
    humanPlayer.mana -= COST;
    humanPlayer.specialAbilityUsed = true;
    if (window.gameAudio) window.gameAudio.playAbility();

    gameState.lastPlayedCard = {
        value: swappedCard.value,
        originalValue: fromVal,
        gear: swappedCard.gear,
        card: swappedCard,
        playerId: humanPlayer.id,
        playerName: humanPlayer.name,
        roleType: humanPlayer.type,
        gameRound: gameState.gameRound,
        roundMarker: gameState.roundMarker,
        isHuman: true
    };

    const allChoices = gameState.currentRoundAIChoices || [];
    allChoices.push({
        playerId: humanPlayer.id,
        playerName: humanPlayer.name,
        card: swappedCard,
        roleType: humanPlayer.type
    });

    const swapTag = humanPlayer.type === '天使' ? '天使覺醒·秒針' : '秒針';
    appLogger.log(`⧖【${swapTag}】您耗用 ${COST} MP，將手中的 [${fromVal}] 當成 [${toVal}] 打出！`);

    // 若人類扮演天使（階段 1A 先出牌），於此處理明／暗標並讓其餘 AI 進行階段 1B 出牌
    finalizeHumanAngelBidIfNeeded(gameState, humanPlayer, swappedCard, allChoices);

    // M3-1：結構化記錄（含換牌前後數值，階段 5 判定「改變出牌」是否避險）。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: humanPlayer.id, abilityId: 'second_hand_swap', mpCost: COST,
            mpBefore: _reviewMpBefore, mpAfter: humanPlayer.mana,
            mpMax: window.ReviewStats.getMpCap(humanPlayer),
            posBefore: (typeof humanPlayer.currentClockPosition === 'number' ? humanPlayer.currentClockPosition : null),
            posAfter: (typeof humanPlayer.currentClockPosition === 'number' ? humanPlayer.currentClockPosition : null),
            wasPenaltyTargetBefore: false,
            gotPrecious: false,
            chosenValue: toVal,
            unchosenValue: fromVal,
            otherValues: allChoices.filter(c => c && c.playerId !== humanPlayer.id && c.card && typeof c.card.value === 'number').map(c => c.card.value),
            drawnHourNumbers: (gameState.currentDrawnHourCards || []).map(c => c.number).filter(n => typeof n === 'number')
        });
    }

    gameState.currentRoundAIChoices = null;
    resolveMinuteCardSelection(gameState, allChoices);
    return true;
}

// 階段 1A→1B：當人類扮演天使先出牌時，處理明／暗標揭露並讓其餘 AI 依明牌進行階段 1B 暗拍
function finalizeHumanAngelBidIfNeeded(gameState, humanPlayer, playedCard, allChoices) {
    if (!gameState || !gameState.waitingAngelHumanBidFirst || !humanPlayer || humanPlayer.type !== '天使') {
        return;
    }
    const secretCost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.ANGEL_SECRET_BID) || 1;
    const canSecret = humanPlayer.angelAwakening === '秒針' && !gameState.abilityMarker && (humanPlayer.mana || 0) >= secretCost;
    const useSecret = Boolean(gameState.angelWantSecretBid && canSecret);

    if (useSecret) {
        humanPlayer.mana -= secretCost;
        gameState.angelSecretBidThisTurn = true;
        gameState.angelRevealedBid = null;
        appLogger.log(`✦【天使暗標】您消耗 ${secretCost} MP 選擇暗標覆蓋出牌。`);
    } else {
        gameState.angelRevealedBid = {
            playerId: humanPlayer.id,
            playerName: humanPlayer.name,
            value: playedCard.value,
            card: playedCard
        };
        appLogger.log(`✦【天使明牌】您率先公開打出分鐘卡：[ ${playedCard.value} ]！`);
    }

    gameState.waitingAngelHumanBidFirst = false;
    gameState.angelWantSecretBid = false;

    // 階段 1B：其餘 AI 看過天使明牌（或暗標）後出牌（僅跳過本回合已暗棄回能的時之惡，其餘 AI 正常競標）
    (gameState.players || [])
        .filter(p => p.id !== humanPlayer.id && !p.isEjected && !(p.type === '時之惡' && gameState.sinSkippedBidThisTurn))
        .forEach(player => {
            const card = makeAIChoice(player, gameState);
            if (card) {
                allChoices.push({ playerId: player.id, playerName: player.name, card, roleType: player.type });
            }
        });
    appLogger.log("其他玩家 (AI) 已完成暗拍。");
}

function handleHumanChoice(gameState, chosenCardValue) {
    if (gameState && gameState.isOnlineMatch && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
        const ok = window.OnlineLobbyClient.sendAction({
            type: 'PLAY_MINUTE_CARD',
            value: chosenCardValue,
            angelSecretBid: Boolean(gameState.angelWantSecretBid)
        });
        if (ok) {
            gameState.currentRoundAIChoices = null;
            gameState.angelWantSecretBid = false;
        }
        return ok;
    }
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    const humanPlayer = (gameState && Array.isArray(gameState.players))
        ? (gameState.players.find(p => p.id === humanId) || gameState.players[0])
        : null;
    if (!humanPlayer || !Array.isArray(humanPlayer.hand)) {
        console.warn("無法取得人類玩家手牌。");
        return false;
    }
    const chosenCardIndex = humanPlayer.hand.findIndex(c => c.value === chosenCardValue);
    if (chosenCardIndex === -1) {
        console.warn("無效卡牌選擇，請重新選擇。");
        return false; 
    }
    const chosenCard = humanPlayer.hand.splice(chosenCardIndex, 1)[0];
    gameState.lastPlayedCard = {
        value: chosenCard.value,
        gear: chosenCard.gear,
        card: chosenCard,
        playerId: humanPlayer.id,
        playerName: humanPlayer.name,
        roleType: humanPlayer.type,
        gameRound: gameState.gameRound,
        roundMarker: gameState.roundMarker,
        isHuman: true
    };

    const allChoices = gameState.currentRoundAIChoices || [];
    allChoices.push({ 
        playerId: humanPlayer.id, 
        playerName: humanPlayer.name, 
        card: chosenCard, 
        roleType: humanPlayer.type 
    });
    appLogger.log(`你打出了 ${chosenCard.value} 號分鐘卡。`);

    // 若人類扮演天使（階段 1A 先出牌），於此處理明／暗標並讓其餘 AI 進行階段 1B 出牌
    finalizeHumanAngelBidIfNeeded(gameState, humanPlayer, chosenCard, allChoices);

    gameState.currentRoundAIChoices = null;
    resolveMinuteCardSelection(gameState, allChoices);
    return true; 
}

function resolveMinuteCardSelection(gameState, choices, options = {}) {
    gameState.phase = 'postMinute';
    const skipRevealLog = !!options.skipRevealLog;

    if (!choices || choices.length === 0) {
        deductGearCards(gameState);
        return;
    }

    if (!skipRevealLog) {
        appLogger.log("--- ✦ 翻牌時刻！ ✦ ---");
        choices.forEach(c => {
            if (c.card && c.card.type === 'seconds_pending') {
                appLogger.log(`◈ ${c.playerName} (秒針) 蓋放了 2 張卡牌。`);
            } else {
                appLogger.log(`◈ ${c.playerName} 翻開了：[ ${c.card.value} ]`);
            }
        });
    }

    // === 秒針能力（AI）：翻牌後二選一（在排序/選小時卡前完成）===
    const pendingChoices = choices.filter(c => c.card && c.card.type === 'seconds_pending');
    if (pendingChoices.length > 0) {
        pendingChoices.forEach(pc => {
            const player = gameState.players.find(p => p.id === pc.playerId);
            const opts = pc.card.options || [];
            if (opts.length !== 2) return;

            const [a, b] = opts;

            // AI 策略：依據當前翻出的小時卡及自身位置進行智能二選一
            const drawnHours = gameState.currentDrawnHourCards || [];
            const myPos = player ? player.currentClockPosition : null;
            let wantsHourCard = true;

            if (gameState.gameMode === '3P') {
                // === 3P 秒針專屬翻牌二選一意向判定 ===
                const otherAlive = (gameState.players || []).filter(p => p.id !== player.id && !p.isEjected);
                const otherPositions = otherAlive
                    .map(p => p.currentClockPosition)
                    .filter(pos => typeof pos === 'number');
                const maxOtherPos = otherPositions.length > 0 ? Math.max(...otherPositions) : null;
                const minDrawn = drawnHours.length > 0 ? Math.min(...drawnHours.map(c => c.number)) : 6;

                // 毒牌陷阱判定：場上所有小時卡皆大於其他對手當前位置，且自己目前比翻出的小時卡安全
                const isPoisonTrap = (maxOtherPos !== null && drawnHours.length > 0 &&
                    drawnHours.every(c => c.number > maxOtherPos) &&
                    (myPos === null || myPos < minDrawn));

                if (isPoisonTrap) {
                    wantsHourCard = false; // 故意不要小時卡，爭取第 3 名！
                } else if (myPos !== null && maxOtherPos !== null && myPos >= maxOtherPos && minDrawn < myPos) {
                    wantsHourCard = true; // 緊急逃生，務必拿下前 2 名
                } else if (myPos !== null && myPos <= 4 && maxOtherPos !== null && maxOtherPos > myPos && minDrawn >= 6) {
                    wantsHourCard = false; // 當前位置極優，場上牌沒自己好，不強求拿牌
                } else {
                    wantsHourCard = true;
                }
            } else {
                const currentlyTargeted = typeof getAIPenaltyTargets === 'function' &&
                    getAIPenaltyTargets(gameState).some(p => p.id === player?.id);
                const safeHourCards = drawnHours.filter(card =>
                    typeof getAIPenaltyTargets !== 'function' ||
                    !getAIPenaltyTargets(gameState, { [player.id]: card.number }).some(p => p.id === player.id)
                );

                if (currentlyTargeted) {
                    // 目前正是實際受罰對象：只有取得後能脫離受罰名單，才爭取小時卡。
                    wantsHourCard = safeHourCards.length > 0;
                } else if (drawnHours.length > 0 && safeHourCards.length === 0) {
                    // 所有候選牌都會令自己成為受罰對象，避免為了拿牌而主動承擔風險。
                    wantsHourCard = false;
                } else if (drawnHours.some(c => c.isPrecious && safeHourCards.includes(c))) {
                    // 珍貴卡只有在取得後不會成為受罰對象時，才提高搶牌意願。
                    wantsHourCard = true;
                }
            }

            const isEasy = (window.GAME_CONFIG?.aiDifficulty === 'easy');
            let chosen = null;

            if (isEasy) {
                chosen = wantsHourCard
                    ? ((a.value >= b.value) ? a : b)
                    : ((a.value < b.value) ? a : b);
            } else {
                // 新改良演算法：檢視其他玩家已揭曉分鐘牌，評估排位競爭力
                const higherCard = (a.value >= b.value) ? a : b;
                const lowerCard = (a.value < b.value) ? a : b;
                const otherValues = choices
                    .filter(c => c !== pc && c.card && typeof c.card.value === 'number')
                    .map(c => c.card.value)
                    .sort((x, y) => y - x);

                const safeDrawnCount = (typeof getAIPenaltyTargets === 'function' && drawnHours.length > 0)
                    ? drawnHours.filter(card => !getAIPenaltyTargets(gameState, { [player.id]: card.number }).some(p => p.id === player.id)).length
                    : drawnHours.length;
                const needsFirstPick = wantsHourCard && drawnHours.length >= 2 && safeDrawnCount === 1;

                if (wantsHourCard) {
                    // 場上前 2 名有選牌權 (5P/3P 模式每回合 2 張小時卡)
                    // 若場上僅 1 張安全小時卡、另 1 張會令自己受罰，須以第 1 名門檻判定避免被迫吞下危險卡
                    const highestOther = otherValues.length >= 1 ? otherValues[0] : 0;
                    const secondHighestOther = otherValues.length >= 2 ? otherValues[1] : (otherValues[0] ?? 0);
                    const targetThreshold = needsFirstPick ? highestOther : secondHighestOther;

                    if (lowerCard.value > targetThreshold) {
                        // 小牌就足以達成目標名次，保送出線並省下大牌！
                        chosen = lowerCard;
                    } else if (higherCard.value <= targetThreshold && (needsFirstPick ? otherValues.length >= 1 : otherValues.length >= 2)) {
                        // 即使出大牌也無法達成目標名次，認賠保留大牌給下一輪
                        chosen = lowerCard;
                    } else {
                        chosen = higherCard;
                    }
                } else {
                    chosen = lowerCard;
                }
            }
            const other = (chosen === a) ? b : a;

            // 未選擇者回到手牌
            if (player && Array.isArray(player.hand)) player.hand.push(other);

            pc.card = chosen;

            if (!skipRevealLog) {
                appLogger.log(`◈ ${pc.playerName} (秒針) 從 2 張中選擇翻開：[ ${chosen.value} ]`);
            }
        });
    }

    // 保留翻牌後的原始玩家出牌順序，供「分鐘卡比大小與次序排列動畫」對比換位使用
    const preSortChoices = choices.map(c => ({
        playerId: c.playerId,
        playerName: c.playerName,
        card: c.card,
        roleType: c.roleType
    }));

    choices.sort((a, b) => b.card.value - a.card.value);

    // 記錄本回合天使是否為分鐘卡最後一名（最小），供階段 5.5「飛翔」判定
    const lastBidChoice = choices.length >= 2 ? choices[choices.length - 1] : null;
    gameState.angelLastPlaceThisTurn = Boolean(lastBidChoice && lastBidChoice.roleType === '天使');

    const drawnCards = gameState.currentDrawnHourCards || [];

    const _roundHourNums = (drawnCards || [])
        .map(c => c?.number)
        .filter(n => typeof n === 'number');
    gameState.roundMinHourNumber = _roundHourNums.length ? Math.min(..._roundHourNums) : null;

    gameState.currentMinuteChoices = choices;
    choices.forEach(c => {
        if (!c || !c.card || typeof c.card.value !== 'number') return;
        const p = (gameState.players || []).find(pl => pl.id === c.playerId);
        if (p) p.lastTurnBidValue = c.card.value;
    });
	
	// ✅ 新增：把「這批分鐘卡」所屬回合鎖定下來
	// 之後 moveRoundMarker() 先 roundMarker++ 再 updateUI() 時，UI 也不會誤以為是下一回合的新資料
	gameState.uiMinuteChoicesTurnKey = `${gameState.gameRound}-${gameState.roundMarker}`;

    if (!drawnCards || drawnCards.length === 0) {
        gameState.currentDrawnHourCards = null;
        recordMinuteDiscard(gameState, choices);
        deductGearCards(gameState);
        return;
    }

    const pickers = choices.slice(0, drawnCards.length);

    gameState.hourPickOrder = pickers;
    gameState.nextHourPickerIndex = 0;
    gameState.waitingHourChoice = false;
    gameState.waitingHourChoicePlayerId = null;

    // 比牌三段分離：(1) 核心已完成排序與 hourPickOrder；(2) 單次完成交接；(3) 視覺動畫（快進中略過演出）
    let clashCompleted = false;
    const completeMinuteClashPhase = () => {
        if (clashCompleted) return;
        clashCompleted = true;
        gameState.isPlayingMinuteClash = false;
        processNextHourPicker(gameState);
    };

    const isFastForwarding = Boolean(
        typeof window !== 'undefined' &&
        window.AutoNextRoundTimer &&
        typeof window.AutoNextRoundTimer.isFastForwardActive === 'function' &&
        window.AutoNextRoundTimer.isFastForwardActive()
    );

    if (!isFastForwarding && typeof window !== 'undefined' && typeof window.playMinuteClashAnimation === 'function') {
        const clashEl = document.getElementById('minute-clash-overlay');
        if (clashEl && clashEl.nodeType === 1) {
            const clashCfg = (window.UI_CONFIG && window.UI_CONFIG.MINUTE_CLASH_TIMING) || {
                stageEndSec: 4.25,
                normal: { tailSec: 2.0, totalSec: 6.25, watchdogMs: 8500 },
                spectator: { tailSec: 0.8, totalSec: 5.05, watchdogMs: 7500 }
            };
            const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
            const spec = (typeof evaluateTurnControlState === 'function')
                ? evaluateTurnControlState(gameState, humanId).spectator
                : ((typeof window !== 'undefined' && typeof window.evaluateTurnControlState === 'function')
                    ? window.evaluateTurnControlState(gameState, humanId).spectator
                    : ((typeof window !== 'undefined' && typeof window.getHumanSpectatorStatus === 'function')
                        ? window.getHumanSpectatorStatus(gameState, humanId)
                        : null));
            const profile = (spec && spec.canAccelerate) ? clashCfg.spectator : clashCfg.normal;
            const timingOpts = {
                stageEndSec: clashCfg.stageEndSec,
                tailSec: profile.tailSec,
                totalSec: profile.totalSec,
                watchdogMs: profile.watchdogMs
            };

            gameState.isPlayingMinuteClash = true;
            if (typeof updateUI === 'function') updateUI(gameState);
            window.playMinuteClashAnimation(gameState, preSortChoices, choices, completeMinuteClashPhase, timingOpts);
            return;
        }
    }

    completeMinuteClashPhase();
}


function processNextHourPicker(gameState) {
    const drawnCards = gameState.currentDrawnHourCards || [];
    const pickers = gameState.hourPickOrder || [];

    if (!pickers || drawnCards.length === 0 || gameState.nextHourPickerIndex >= pickers.length) {
        finishHourSelection(gameState);
        return;
    }

    const pickerInfo = pickers[gameState.nextHourPickerIndex];
    const player = gameState.players.find(p => p.id === pickerInfo.playerId);

    if (!player || player.isEjected) {
        gameState.nextHourPickerIndex++;
        GameScheduler.schedule(() => processNextHourPicker(gameState), 0);
        return;
    }

    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    if (player.id === humanId) {
        gameState.waitingHourChoice = true;
        gameState.waitingHourChoicePlayerId = player.id;
        appLogger.log(`▶ ${player.name} 請在右側選擇一張小時卡。`);
        if (typeof window !== 'undefined' && window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.onHumanPromptOpened === 'function') {
            window.AutoNextRoundTimer.onHumanPromptOpened(gameState, 'hour_selection');
        }
        if (typeof updateUI === 'function') {
            updateUI(gameState);
        }
        return; 
    }

    const chosenCard = chooseHourCardForAI(gameState, player, drawnCards);
	
    if (!chosenCard) {
        finishHourSelection(gameState);
        return;
    }

    placeHourCardForPlayer(gameState, player, chosenCard, pickerInfo.playerName);

	if (typeof updateUI === 'function') {
        updateUI(gameState); 
    }

    gameState.nextHourPickerIndex++;
    const isFastForwarding = Boolean(
        typeof window !== 'undefined' &&
        window.AutoNextRoundTimer &&
        typeof window.AutoNextRoundTimer.isFastForwardActive === 'function' &&
        window.AutoNextRoundTimer.isFastForwardActive()
    );
    const pickDelay = isFastForwarding
        ? 0
        : ((typeof window !== 'undefined' && window.EffectQueue && window.EffectQueue.isEnabled())
            ? (window.EffectQueue.getIntervalMs() || 260)
            : 50);
    GameScheduler.schedule(() => {
        processNextHourPicker(gameState);
    }, pickDelay); 
}

// --- 新增輔助函式：受詛者鎖定機制 ---
// game.js - 輔助函式區

// --- 新增輔助函式：受詛者鎖定機制 (接觸即鎖定) ---
function checkAndLockPreciousCards(gameState) {
    const sczPlayer = gameState.players.find(p => p.type === '受詛者' && !p.isEjected);
    if (!sczPlayer || !sczPlayer.currentClockPosition) return;

    // 找出受詛者所在的格子
    const currentSpot = gameState.clockFace.find(s => s.position === sczPlayer.currentClockPosition);
    if (!currentSpot || currentSpot.cards.length === 0) return;

    let newLockedCount = 0;
    
    // 遍歷該格子的所有卡片
    currentSpot.cards.forEach(card => {
        // 只要是珍貴卡，且尚未被鎖定，就執行鎖定
        if (card.isPrecious && !card.isLocked) {
            card.isLocked = true; // 加上鎖定標記 (永久保留在鐘面)
            newLockedCount++;
            appLogger.log(`◈【受詛者】接觸並固定了珍貴小時卡 [${card.number}★]！`);
        }
    });
}

// game.js - placeHourCardForPlayer 修正版

function placeHourCardForPlayer(gameState, player, cardToPlace, playerNameForLog) {
    if (!gameState || !player || !cardToPlace) return;

    const prevPos = player.currentClockPosition;
    const label = playerNameForLog || player.name;

    // 時之惡重製規則：未發動「牽引吞噬」時不進鐘面（維持 null），搶到的小時卡直接移出遊戲（不上鐘面）
    if (player.type === '時之惡' && gameState.sinTargetingMode !== 'sin') {
        player.currentClockPosition = null;
        player.pickedHourThisTurn = true;
        player.pickedHourCardThisTurnNumber = cardToPlace.number;
        player.pickedMinHourThisTurn = false;
        if (!Array.isArray(gameState.removedHourCards)) gameState.removedHourCards = [];
        gameState.removedHourCards.push({
            ...cardToPlace,
            removedBy: player.id,
            gameRound: gameState.gameRound,
            roundMarker: gameState.roundMarker
        });
        appLogger.log(`◆【時之惡】${label} 搶得小時卡 [${cardToPlace.number}${cardToPlace.isPrecious ? '★' : ''}]；未發動「牽引吞噬」，不進鐘面並將該小時卡移出遊戲。`);
        return;
    }

    // 1) 更新玩家位置
    player.currentClockPosition = cardToPlace.number;

    // 若受詛者本回合移動至其他格子，標記延遲鎖定檢核中受詛者已離格
    if (player.type === '受詛者' && prevPos !== cardToPlace.number && Array.isArray(gameState.pendingDeferredPreciousLocks)) {
        gameState.pendingDeferredPreciousLocks.forEach(item => {
            if (item && item.position === prevPos) {
                item.sczMovedThisTurn = true;
            }
        });
    }

    // 記錄本回合資訊
    player.pickedHourThisTurn = true;
    player.pickedHourCardThisTurnNumber = cardToPlace.number;
    player.pickedMinHourThisTurn =
        (player.roleCard === '分針' &&
         gameState.roundMinHourNumber !== null &&
         cardToPlace.number === gameState.roundMinHourNumber);

    appLogger.log(`${label} 挑選小時卡 [${cardToPlace.number}${cardToPlace.isPrecious ? '★' : ''}]，移動到 ${cardToPlace.number} 格。`);

    // 天使獲得珍貴小時卡時恢復 1 MP（不超過開局固定上限＝開局齒輪數 × 2）
    if (player.type === '天使' && cardToPlace.isPrecious) {
        const mpCap = (typeof window !== 'undefined' && window.ReviewStats && typeof window.ReviewStats.getMpCap === 'function')
            ? window.ReviewStats.getMpCap(player)
            : Math.max(0, Math.floor(((typeof player.roundStartGearCards === 'number' ? player.roundStartGearCards : player.gearCards) || 0) * 2));
        const oldMp = player.mana || 0;
        if (oldMp < mpCap) {
            player.mana = oldMp + 1;
            appLogger.log(`✦【天使回能】${label} 獲得珍貴小時卡 [${cardToPlace.number}★]，恢復 1 MP（目前: ${player.mana}/${mpCap}）。`);
        } else {
            appLogger.log(`✦【天使回能】${label} 獲得珍貴小時卡 [${cardToPlace.number}★]，MP 已達上限（${player.mana}/${mpCap}）。`);
        }
    }

    // 2) 幼體時魔：持有卡片
    const isYoungDemonFlag = !player.isEjected && (
        (typeof isYoungTimeDemon === 'function')
            ? isYoungTimeDemon(player)
            : (player.type === '時魔' && String(player.roleCard || '').includes('幼'))
    );

    if (!Array.isArray(player.hourCards)) player.hourCards = [];

    if (isYoungDemonFlag) {
        player.hourCards.push(cardToPlace);
        appLogger.log(`${label} 取得小時卡 ${cardToPlace.number}${cardToPlace.isPrecious ? '★' : ''}`);
        return;
    }

    // 3) 其他角色 (含受詛者)：留在鐘面
    const clockSpot = gameState.clockFace.find(s => s.position === cardToPlace.number);
    if (clockSpot) {
        clockSpot.cards.push(cardToPlace);
        
        // 這樣受詛者一拿到卡片 (一踩上去)，卡片就會立刻被鎖定
        if (typeof checkAndLockPreciousCards === 'function') {
            checkAndLockPreciousCards(gameState);
        }

        return; 
    }

    // 4) 防呆
    gameState.hourDeck.push(cardToPlace);
    console.warn(`※ 找不到鐘面位置 ${cardToPlace.number}，已將小時卡退回牌庫避免遺失。`);
}

function handleHumanHourCardChoice(gameState, chosenIndex) {
    if (gameState && gameState.isOnlineMatch && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
        window.OnlineLobbyClient.sendAction({ type: 'PICK_HOUR_CARD', cardIndex: chosenIndex });
        return;
    }
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    if (!gameState || !gameState.waitingHourChoice || gameState.waitingHourChoicePlayerId !== humanId) {
        return;
    }

    const humanPlayer = gameState.players.find(p => p.id === humanId);
    if (!humanPlayer) return;

    const drawnCards = gameState.currentDrawnHourCards || [];
    if (chosenIndex < 0 || chosenIndex >= drawnCards.length) {
        console.warn("所選小時卡不存在或已被拿走。");
        return;
    }

    if (gameState.isInteractiveTutorial && gameState.gameRound === 1) {
        const forcedHour = window.INTERACTIVE_TUTORIAL_SCRIPT?.rounds?.[gameState.roundMarker]?.humanForcedHour;
        const candidateCard = drawnCards[chosenIndex];
        if (typeof forcedHour === 'number' && candidateCard && candidateCard.number !== forcedHour) {
            appLogger.log(`✦【實戰教學】請點選教學指定的 [ ${forcedHour} ] 號小時卡。`);
            if (typeof window.showFloatingText === 'function') {
                window.showFloatingText(`請點選指定的 ${forcedHour} 號小時卡`, '#feca57');
            }
            return;
        }
    }

    const cardToPlace = drawnCards.splice(chosenIndex, 1)[0];
    placeHourCardForPlayer(gameState, humanPlayer, cardToPlace, humanPlayer.name);

    gameState.waitingHourChoice = false;
    gameState.waitingHourChoicePlayerId = null;
    gameState.nextHourPickerIndex++;

    processNextHourPicker(gameState);

    if (typeof updateUI === 'function') {
        updateUI(gameState);
    }
}

// game.js - finishHourSelection 函式 (已修改：分針取得任意小時卡皆可觸發)

function recordMinuteDiscard(gameState, choices) {
    if (!gameState) return;
    if (!Array.isArray(gameState.minuteDiscard)) gameState.minuteDiscard = [];
    if (!choices || !Array.isArray(choices) || choices.length === 0) return;

    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : (typeof HUMAN_PLAYER_ID !== 'undefined' ? HUMAN_PLAYER_ID : 'SM_1');

    // 過濾尚未決定的秒針暫態卡或無效資料，避免寫入 undefined
    const validChoices = choices.filter(c => c && c.card && c.card.type !== 'seconds_pending' && typeof c.card.value === 'number');
    if (validChoices.length === 0) return;

    // 依序記錄：非人類玩家先入堆，人類玩家卡牌最後入堆，使最上一張為人類打出的卡牌
    const sortedChoices = [...validChoices].sort((a, b) => {
        const aIsHuman = (a.playerId === humanId);
        const bIsHuman = (b.playerId === humanId);
        if (aIsHuman && !bIsHuman) return 1;
        if (!aIsHuman && bIsHuman) return -1;
        return 0;
    });

    sortedChoices.forEach(c => {
        const entry = {
            value: c.card.value,
            originalValue: c.card.originalValue ?? c.card.value,
            gear: c.card.gear,
            card: c.card,
            playerId: c.playerId,
            playerName: c.playerName,
            roleType: c.roleType,
            gameRound: gameState.gameRound,
            roundMarker: gameState.roundMarker,
            isHuman: (c.playerId === humanId)
        };
        gameState.minuteDiscard.push(entry);
    });

    // 若本回合含人類出牌，或尚無 lastPlayedCard 時，更新最上一張牌快取
    const topChoice = sortedChoices[sortedChoices.length - 1];
    if (topChoice.playerId === humanId || !gameState.lastPlayedCard) {
        gameState.lastPlayedCard = {
            value: topChoice.card.value,
            gear: topChoice.card.gear,
            card: topChoice.card,
            playerId: topChoice.playerId,
            playerName: topChoice.playerName,
            roleType: topChoice.roleType,
            gameRound: gameState.gameRound,
            roundMarker: gameState.roundMarker,
            isHuman: (topChoice.playerId === humanId)
        };
    }
}

function finishHourSelection(gameState) {
    // 1. 清理上一階段狀態
    gameState.currentDrawnHourCards = null;
    gameState.waitingHourChoice = false;
    gameState.waitingHourChoicePlayerId = null;
    gameState.hourPickOrder = null;
    gameState.nextHourPickerIndex = 0;

    // 丟棄本回合分鐘卡
    const choices = gameState.currentMinuteChoices || [];
    recordMinuteDiscard(gameState, choices);

    if (typeof gameState?.gameMode === 'string' && gameState.gameMode.startsWith('PURE')) {
        deductGearCards(gameState);
        return;
    }

    // 1.5 AI 分針能力判定
    if (typeof minuteHandPostHourAI === 'function') {
        minuteHandPostHourAI(gameState);
    }

    // 2. 檢查分針觸發條件
    const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
    const humanPlayer = gameState.players.find(p => p.id === humanId);
    
    // 定義基礎條件
    const isMinuteHand = humanPlayer && humanPlayer.roleCard === '分針';
    const isAlive = humanPlayer && !humanPlayer.isEjected;
    const minuteCost = window.GAME_DATA?.ABILITY_COSTS?.MINUTE_HAND_MOVE || 2;
    const hasAffordableDirection = (typeof getMinuteHandJumpCost === 'function' && humanPlayer)
        ? ['ccw', 'cw'].some(dir => {
            const info = getMinuteHandJumpCost(gameState, humanPlayer, dir);
            return info.targetPos !== null && humanPlayer.mana >= info.totalCost;
        })
        : Boolean(humanPlayer && humanPlayer.mana >= minuteCost);
    const hasMP = humanPlayer && hasAffordableDirection;
    const notBlocked = !gameState.abilityMarker;
    const notUsed = humanPlayer && !humanPlayer.specialAbilityUsed;
    const hasEnoughClockCards = (typeof hasEnoughClockCardsForMinuteHand === 'function')
        ? hasEnoughClockCardsForMinuteHand(gameState)
        : true;
    
    // ✅ 修改重點：只要「本回合有取得小時卡」且鐘面上小時卡張數 >= 玩家人數即可觸發
    const gotCard = 
        humanPlayer &&
        humanPlayer.pickedHourThisTurn === true &&
        typeof humanPlayer.pickedHourCardThisTurnNumber === 'number';

    // 綜合判斷
    if (GAME_CONFIG.enableAbilities && isMinuteHand && isAlive && hasMP && notBlocked && notUsed && gotCard && hasEnoughClockCards) {
        
        // 設定專屬等待狀態
        gameState.waitingMinuteHandChoice = true;
        
        appLogger.log(`⧖【分針觸發】條件達成 (取得小時卡 ${humanPlayer.pickedHourCardThisTurnNumber})，暫停遊戲，顯示能力面板。`);

        if (typeof window !== 'undefined' && window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.onHumanPromptOpened === 'function') {
            window.AutoNextRoundTimer.onHumanPromptOpened(gameState, 'minute_hand_move');
        }
        if (typeof updateUI === 'function') updateUI(gameState);
        return; // 暫停流程，等待玩家操作
    }

    // 若沒觸發，直接進入扣血階段
    deductGearCards(gameState);
}

// 處理人類玩家的能力選擇結果
function handleHumanAbilityChoice(gameState, choice) {
    if (gameState && gameState.isOnlineMatch && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
        window.OnlineLobbyClient.sendAction({ type: 'USE_ABILITY', ability: 'MINUTE_HAND_MOVE', choice });
        return;
    }
    // 如果不是在等待分針選擇，就忽略
    if (!gameState || !gameState.waitingMinuteHandChoice) return;

    appLogger.log(`收到分針選擇: ${choice}`);

    if (choice === 'ccw' || choice === 'cw') {
        // 呼叫 abilities.js 的函式 (需確保已載入)
        if (typeof activateMinuteHandAbility === 'function') {
            const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : HUMAN_PLAYER_ID;
            activateMinuteHandAbility(gameState, humanId, choice);
        }
    } else {
        appLogger.log("分針選擇略過能力。");
    }

    // ✅ 清除等待狀態
    gameState.waitingMinuteHandChoice = false;

    // ✅ 恢復遊戲流程
    deductGearCards(gameState);

    if (typeof updateUI === 'function') updateUI(gameState);
}
function moveRoundMarker(gameState) {
    gameState.roundMarker++; 
    gameState.sinTargetingMode = 'default';
    gameState.sinSealCooldown = Math.max(0, (Number(gameState.sinSealCooldown) || 0) - 1);
    gameState.deathCardSealedThisRound = false;
    gameState.abilityMarker = false;
    gameState.angelRevealedBid = null;
    gameState.angelSecretBidThisTurn = false;
    gameState.waitingAngelOpenBidAck = false;
    gameState.pendingAngelOpenBidResolveChoices = null;
	gameState.phase = 'idle';

    if (gameState.roundMarker > 12) {
        endGameRound(gameState);
    } else {
        appLogger.log(`--- 回合結束，準備進入第 ${gameState.roundMarker} 回合 ---`);
        if (typeof updateUI === 'function') updateUI(gameState);
        if (typeof window !== 'undefined' && window.AutoNextRoundTimer) {
            if (typeof window.AutoNextRoundTimer.onTurnCompleted === 'function') {
                window.AutoNextRoundTimer.onTurnCompleted(gameState);
            } else if (typeof window.AutoNextRoundTimer.start === 'function') {
                window.AutoNextRoundTimer.start(gameState);
            }
        }
    }
}

// 計算受詛者已鎖定珍貴卡數量 & 檢查任務
function getSCZLockedPreciousCount(gameState) {
    let lockedPreciousCount = 0;
    if (gameState && Array.isArray(gameState.clockFace)) {
        gameState.clockFace.forEach(spot => {
            // ✅ 修正：必須只計算「已鎖定 (isLocked)」的珍貴卡
            // 否則回合結束前(尚未清理鐘面時)，暫留在場上的未鎖定珍貴卡會被誤算
            lockedPreciousCount += (spot.cards || []).filter(c => c.isPrecious && c.isLocked).length;
        });
    }
    return lockedPreciousCount;
}

function checkSCZMissionSuccess(gameState) {
    return getSCZLockedPreciousCount(gameState) >= 12;
}

function endGameRound(gameState) {
    if (typeof window !== 'undefined' && window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.onRoundEnded === 'function') {
        window.AutoNextRoundTimer.onRoundEnded(gameState);
    }
    appLogger.log(`=== 第 ${gameState.gameRound} 局結束 ===`);
    const numPlayers = gameState.players.length;
    const isPure = typeof gameState?.gameMode === 'string' && gameState.gameMode.startsWith('PURE');

    // 1. 「時之惡飢餓懲罰」判定：若該局無時魔被吞噬，將因飢餓從該局得分中扣除 2 齒輪（最低扣至 0 GP，不出局、不觸發時魔特殊勝利）
    const sinPlayer = !isPure ? gameState.players.find(p => p.type === '時之惡' && !p.isEjected) : null;
    const noDemonDevouredThisRound = !gameState.roundHadTimeDemonEjection;

    if (sinPlayer && noDemonDevouredThisRound) {
        sinPlayer.gearCards = Math.max(0, (sinPlayer.gearCards || 0) - 2);
        appLogger.log(`※【時之惡懲罰】本局無時魔被吞噬，${sinPlayer.name} 因飢餓從該局得分中扣除 2 GP（最低至 0，剩餘 ${sinPlayer.gearCards} GP）。`);
        if (sinPlayer.mana < 0) sinPlayer.mana = 0;
    }

    // 重置本局時魔被吞噬標記
    gameState.roundHadTimeDemonEjection = false;

    // 2. 計算分數（一般角色以本局結束時剩餘齒輪數為準，出局/被吞噬者為 0 分；天使採計分反轉：被扣除齒輪 1:1 換分，出局亦照算）
    const roundSummary = gameState.players.map(player => {
        const wasEjected = !!player.isEjected;
        const roundEarned = (player.type === '天使')
            ? Math.max(0, player.deductedGearCount || 0)
            : (wasEjected ? 0 : Math.max(0, player.gearCards));
        player.score += roundEarned;
        player.bestRoundGear = Math.max(player.bestRoundGear || 0, roundEarned);
        if (player.type === '天使') {
            appLogger.log(`【${player.name}】本局被扣齒輪 ${roundEarned} ➔ 得分: ${roundEarned}. 總分: ${player.score}`);
        } else {
            appLogger.log(`【${player.name}】得分: ${roundEarned}. 總分: ${player.score}`);
        }
        return {
            id: player.id,
            name: player.name,
            roleCard: player.roleCard,
            type: player.type,
            wasEjected: wasEjected,
            deductedGearCount: player.type === '天使' ? Math.max(0, player.deductedGearCount || 0) : undefined,
            angelAwakening: player.type === '天使' ? (player.angelAwakening || null) : undefined,
            roundScore: roundEarned,
            totalScore: player.score
        };
    });
    gameState.lastRoundSummary = roundSummary;

    // M3-1：與局結算快照同一位置凍結本局回顧摘要，再把收集器歸零供下一局使用。
    // 注意：此處在玩家齒輪／手牌重置之前，摘要讀的是剛結束那一局的數據。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.freezeForRound(gameState);
    }

    // 受詛者任務檢查
	const sczPlayer = !isPure ? gameState.players.find(p => p.type === '受詛者') : null;
    if (sczPlayer && !sczPlayer.isEjected) {
        const lockedCount = getSCZLockedPreciousCount(gameState);
        const isMissionSuccess = lockedCount >= 12;
        
        if (isMissionSuccess && !gameState.sczMissionBonusAwarded) {
            let bonus = 0;
            if (gameState.gameRound <= 2) bonus = 6;
            else if (gameState.gameRound === 3) bonus = 4;
            else if (gameState.gameRound === 4) bonus = 2;
            gameState.sczMissionBonusAwarded = true;
            if (bonus > 0) {
                sczPlayer.score += bonus;
                appLogger.log(`✦【受詛者】第 ${gameState.gameRound} 局任務達成！獲得額外 ${bonus} 分！`);
            }
        }
	
        // 【5P 專用】第 5 局結算
        if (numPlayers === 5 && gameState.gameRound === 5) {
            if (isMissionSuccess) {
                appLogger.log("✦【受詛者】最終任務達成！");
            } else {
                const missing = Math.max(0, 12 - lockedCount);
                const penalty = missing * 2;
                sczPlayer.score -= penalty;
                appLogger.log(`※【受詛者】最終任務未滿 12 張（已鎖定 ${lockedCount}/12，缺少 ${missing} 張），扣除 ${penalty} 分！`);
            }
        }
    }

    // 時之惡完全狩獵獎勵分檢查
    applySinFullHuntBonus(gameState);

    // 同步局結算快照中的總分，確保受詛者與時之惡獎勵得分／扣分正確反映於結算彈窗中
    if (Array.isArray(gameState.lastRoundSummary)) {
        gameState.lastRoundSummary.forEach(item => {
            const p = gameState.players.find(x => x.id === item.id);
            if (p) item.totalScore = p.score;
        });
    }

    // 記錄局得分歷程快照 (Score History)
    if (!Array.isArray(gameState.scoreHistory)) {
        gameState.scoreHistory = [];
    }
    const currentFinishedRound = gameState.gameRound;
    const historyEntry = {
        round: currentFinishedRound,
        timestamp: Date.now(),
        players: gameState.lastRoundSummary.map(item => ({
            id: item.id,
            name: item.name,
            roleCard: item.roleCard,
            type: item.type,
            wasEjected: item.wasEjected,
            roundScore: item.roundScore,
            totalScore: item.totalScore
        }))
    };
    const existingIndex = gameState.scoreHistory.findIndex(h => h.round === currentFinishedRound);
    if (existingIndex >= 0) {
        gameState.scoreHistory[existingIndex] = historyEntry;
    } else {
        gameState.scoreHistory.push(historyEntry);
    }

    // 特殊勝利或飢餓懲罰若在局中觸發，仍須完成一次且僅一次的局末分數／任務結算。
    if (gameState.gameEnded) {
        endGame(gameState);
        return;
    }

    // ✅ 重點修正 1：在此處檢查是否達到最後一局 (例如第 5 局結束)
    // 如果是，直接結束遊戲，不再進行後續的手牌分發 (避免 Bug)
    if (gameState.gameRound >= numPlayers) {
        endGame(gameState);
        return;
    }

    // --- 以下為「準備下一局」的邏輯 (只有遊戲繼續時才執行) ---

	// 2.5 幼體時魔交還小時卡
	let returnedFromYoungDemons = [];
	gameState.players.forEach(player => {
	  const isYoungDemonFlag = (typeof isYoungTimeDemon === 'function')
	      ? isYoungTimeDemon(player)
	      : (player.type === '時魔' && typeof player.roleCard === 'string' && player.roleCard.includes('幼'));
	  const shouldReturnHourCards = (gameState.gameMode === '3P') || isYoungDemonFlag;
	  if (player.type === '時魔' && shouldReturnHourCards && Array.isArray(player.hourCards) && player.hourCards.length > 0) {
		returnedFromYoungDemons.push(...player.hourCards);
		player.hourCards = [];
	  }
	});

	if (returnedFromYoungDemons.length > 0) {
	  shuffle(returnedFromYoungDemons);
	  gameState.hourDeck.push(...returnedFromYoungDemons);
	  appLogger.log(`↻ 幼體時魔交還 ${returnedFromYoungDemons.length} 張小時卡。`);
	}

    // 3. 重置鐘面
    const cardsToReturnToDeck = [];
    gameState.clockFace.forEach(spot => {
        if (spot.cards.length === 0) return;

        // 分離「鎖定卡」與「非鎖定卡」
        const lockedCards = spot.cards.filter(c => c.isLocked);
        const unlockedCards = spot.cards.filter(c => !c.isLocked);
        
        // 針對非鎖定卡：執行原本的規則 (只留最上面一張珍貴卡? 或者全部回收?)
        // 為了簡化與配合新規則，這裡設定為：
        // 「鎖定的卡」全部保留，「沒鎖定的卡」全部回收 (或者您可以保留原本邏輯)
        
        // 這裡採用最有利受詛者的規則：鎖定的全留，沒鎖定的全收
        // (這樣受詛者就需要努力去「摸」每一張卡)
        
        // 將該格子的卡片重置為「僅包含鎖定卡」
        spot.cards = lockedCards;
        
        // 其他卡片回收
        if (unlockedCards.length > 0) {
            cardsToReturnToDeck.push(...unlockedCards);
        }
    });
    
    if (cardsToReturnToDeck.length > 0) {
        // 重置鎖定狀態？不，新規則是永久固定，所以回收的卡片必定是沒被鎖過的，不用清除 isLocked
        shuffle(cardsToReturnToDeck);
        gameState.hourDeck.push(...cardsToReturnToDeck);
        appLogger.log(`↻ 回收了 ${cardsToReturnToDeck.length} 張鐘面卡片回牌庫。`);
    }
    
    // 4. 傳遞狀態 (手牌/齒局)
    gameState.players.forEach((player, index) => {
        // ✅ 重點修正 2：修復 JavaScript 負數取餘數的 Bug
        // 原本的寫法在特定情況下會產生負數索引導致崩潰
        const shift = index - gameState.gameRound; 
        const handSetIndex = ((shift % numPlayers) + numPlayers) % numPlayers;

        const initialGear = gameState.originalGearSets[handSetIndex];
        player.gearCards = initialGear; 
        player.mana = isPure ? 0 : (player.type === '天使' ? player.gearCards * 2 : player.gearCards);
        // MP 上限即本局開局齒輪數（天使為開局齒輪數 × 2，局內不隨扣齒輪增減），供回能與 M3-1 mpMax 取用。
        player.roundStartGearCards = player.gearCards;
        player.deductedGearCount = 0;
        player.hourHandSwapUsed = false;
        player.angelFlightUsedThisTurn = false;
        player.hand = gameState.originalHandSets[handSetIndex].map(c => ({ ...c }));
        player.initialHandCount = player.hand.length;

        player.specialAbilityUsed = false;

        // 跨局位置規則：
        // 僅受詛者保留上一局位置；時之惡、時魔、天使與純競標角色於新一局均不保留鐘面位置（時之惡平常不在鐘面上）。
        // 若受詛者於上一局被吞噬導致位置清空（null），新一局重返起始位置 1。
        if (player.type !== '受詛者') {
            player.currentClockPosition = null;
        } else if (player.currentClockPosition === null) {
            player.currentClockPosition = 1;
        }

        // 被吞噬的角色只在本局失去參賽資格；新一局開始時重新加入。
        player.isEjected = false;
        player.hourCards = [];
    });
    appLogger.log("↻ 玩家已接收新一局的手牌與齒局。");

    // 5. 重置護盾（僅受詛者擁有護盾；時之惡重製後一律為 null）
    gameState.players.forEach(player => {
        if (player.type === '時之惡') {
            player.d6Die = null;
        } else if (player.type === '受詛者') {
            player.d6Die = Math.max(1, player.gearCards); 
        }
    });

    // 6. 進入下一局
	// --- 先記下剛結束的局數，給動畫使用 ---
    const finishedRound = gameState.gameRound; 
    // ----------------------------------------
	gameState.gameRound++;
    gameState.roundMarker = 1;
    gameState.currentRoundAIChoices = null;
    gameState.currentMinuteChoices = null; 
    gameState.uiMinuteChoicesTurnKey = null;
    gameState.sinTargetingMode = 'default';
    gameState.sinPullCostThisTurn = 0;
    gameState.sinSkippedBidThisTurn = false;
    gameState.sinSealCooldown = 0;
    gameState.sinPullVisualPosition = null;
    gameState.minuteDiscard = [];
    gameState.lastPlayedCard = null;
    gameState.lastCatchUpInfo = null;

    // 7. 落後追趕機制：3P 第 3 局 / 4P 第 4 局，唯一最低分時魔從未使用分鐘卡隨機獲得 1 張額外分鐘卡
    const isCatchUpRound = !isPure && (
        (gameState.gameMode === '4P' && gameState.gameRound === 4) ||
        (gameState.gameMode === '3P' && gameState.gameRound === 3)
    );
    if (isCatchUpRound) {
        const timeDemons = gameState.players.filter(p => p.type === '時魔');
        if (timeDemons.length > 0) {
            const minScore = Math.min(...timeDemons.map(p => Number(p.score) || 0));
            const lowestDemons = timeDemons.filter(p => (Number(p.score) || 0) === minScore);
            if (lowestDemons.length === 1 && Array.isArray(gameState.minuteDeck) && gameState.minuteDeck.length > 0) {
                const randIdx = (typeof getRandomInt === 'function')
                    ? getRandomInt(gameState.minuteDeck.length)
                    : Math.floor(Math.random() * gameState.minuteDeck.length);
                const bonusCard = gameState.minuteDeck.splice(randIdx, 1)[0];
                if (bonusCard) {
                    lowestDemons[0].hand.push({ ...bonusCard });
                    gameState.lastCatchUpInfo = {
                        round: gameState.gameRound,
                        awarded: true,
                        playerName: lowestDemons[0].name,
                        minScore
                    };
                    appLogger.log(`✦【落後追趕】第 ${gameState.gameRound} 局開始，目前積分最低的 ${lowestDemons[0].name}（${minScore} 分）從未使用分鐘卡中額外獲得 1 張分鐘卡！`);
                }
            } else if (lowestDemons.length > 1) {
                gameState.lastCatchUpInfo = {
                    round: gameState.gameRound,
                    awarded: false,
                    tiedCount: lowestDemons.length,
                    minScore
                };
                appLogger.log(`◈ 第 ${gameState.gameRound} 局開始，有 ${lowestDemons.length} 位時魔同為最低分（${minScore} 分），不發放額外分鐘卡。`);
            }
        }
    }

    // 落後追趕額外分鐘卡亦屬新一局的起始資源，納入初始手牌張數。
    gameState.players.forEach(player => {
        player.initialHandCount = Array.isArray(player.hand) ? player.hand.length : 0;
    });

    // 所有新局初始化完成後才歸回待機階段（確保純競標提前結束局次亦能合法開啟新局）
    gameState.phase = 'idle';
    gameState.turnHadEjection = false;
    gameState.turnHadEvolution = false;

    appLogger.log(`--- 準備開始第 ${gameState.gameRound} 局遊戲 ---`);
	
	if (typeof window.showRoundReadyModal === 'function') {
        window.showRoundReadyModal(
            `第 ${finishedRound} 局結算`, 
            `已重新分配手牌，準備進入第 ${gameState.gameRound} 局`, 
            () => {
                // 玩家點擊「準備完成」後，這段才會執行
                // 此時畫面才會瞬間刷新成下一局的狀態，手牌直接動態發牌飛入！
                gameState.needsHandDealAnimation = true;
                if (typeof updateUI === 'function') updateUI(gameState);
                if (typeof window !== 'undefined' && window.GameOpeningCoordinator && typeof window.GameOpeningCoordinator.notify === 'function') {
                    window.GameOpeningCoordinator.notify('round_ready_confirmed', gameState);
                }
            },
            gameState
        );
    } else {
        if (typeof updateUI === 'function') updateUI(gameState);
    }
}

function applySinFullHuntBonus(gameState) {
    if (!gameState || gameState.sinHuntBonusAwarded) return 0;
    const isPure = typeof gameState.gameMode === 'string' && gameState.gameMode.startsWith('PURE');
    if (isPure || gameState.gameMode === '3P') return 0;

    const sinPlayer = Array.isArray(gameState.players) ? gameState.players.find(p => p.type === '時之惡') : null;
    if (!sinPlayer || sinPlayer.isEjected) return 0;

    const allTimeDemons = gameState.players.filter(p => p.type === '時魔');
    const allDemonsEverEjected = allTimeDemons.length > 0 && allTimeDemons.every(p => p.hasEverBeenEjected);
    if (!allDemonsEverEjected) return 0;

    const numPlayers = gameState.players.length;
    const round = Number(gameState.gameRound) || 1;
    let bonus = 0;

    if (numPlayers === 5) {
        if (round <= 2) bonus = 6;
        else if (round === 3) bonus = 4;
        else if (round === 4) bonus = 2;
    }

    gameState.sinHuntBonusAwarded = true;
    if (bonus > 0) {
        sinPlayer.score += bonus;
        appLogger.log(`✦【時之惡】第 ${round} 局達成「完全狩獵」！獲得額外 ${bonus} 獎勵分！`);
    }
    return bonus;
}

function getFinalScoreWinnerIds(gameState, isPure) {
    if (!gameState || !Array.isArray(gameState.players) || gameState.players.length === 0) return [];

    const maxScore = Math.max(...gameState.players.map(player => Number(player.score) || 0));
    let candidates = gameState.players.filter(player => (Number(player.score) || 0) === maxScore);

    if (isPure && candidates.length > 1) {
        const minEjections = Math.min(...candidates.map(player => Number(player.ejectionCount) || 0));
        candidates = candidates.filter(player => (Number(player.ejectionCount) || 0) === minEjections);
        const bestRound = Math.max(...candidates.map(player => Number(player.bestRoundGear) || 0));
        candidates = candidates.filter(player => (Number(player.bestRoundGear) || 0) === bestRound);
    }

    return candidates.map(player => player.id);
}

function endGame(gameState) {
    if (!gameState || gameState.endGameFinalized) return;
    if (typeof window !== 'undefined' && window.AutoNextRoundTimer && typeof window.AutoNextRoundTimer.onGameEnded === 'function') {
        window.AutoNextRoundTimer.onGameEnded(gameState);
    }
    appLogger.log("=== 遊戲結束 ===");
    const isPure = typeof gameState?.gameMode === 'string' && gameState.gameMode.startsWith('PURE');
    if (gameState.gameMode !== '3P' && !isPure) {
        applySinFullHuntBonus(gameState);
        gameState.players
            .filter(p => !p.isEjected && (
                (typeof isEvolvedTimeDemon === 'function')
                    ? isEvolvedTimeDemon(p)
                    : (p.type === '時魔' && ['時針', '分針', '秒針'].includes(p.roleCard))
            ))
            .forEach(player => {
			    player.score += 3;
            });
    }

    // 若有時魔陣營額外加分，同步至最後一筆歷程的總分
    if (Array.isArray(gameState.scoreHistory) && gameState.scoreHistory.length > 0) {
        const lastEntry = gameState.scoreHistory[gameState.scoreHistory.length - 1];
        if (lastEntry && Array.isArray(lastEntry.players)) {
            lastEntry.players.forEach(item => {
                const p = gameState.players.find(x => x.id === item.id);
                if (p) item.totalScore = p.score;
            });
        }
    }
		
    const finalScores = gameState.players.slice().sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (isPure) {
            const ejectDiff = (a.ejectionCount || 0) - (b.ejectionCount || 0);
            if (ejectDiff !== 0) return ejectDiff;
            return (b.bestRoundGear || 0) - (a.bestRoundGear || 0);
        }
        return 0;
    });
    finalScores.forEach((p, index) => {
        appLogger.log(`#${index + 1}: ${p.name} (總分: ${p.score})`);
    });

    if (!Array.isArray(gameState.winners) || gameState.winners.length === 0) {
        gameState.winners = getFinalScoreWinnerIds(gameState, isPure);
    }
    if (!gameState.victoryType) gameState.victoryType = 'score';
    if (!gameState.winReason) gameState.winReason = isPure ? 'pure_final_score' : 'final_score';
    gameState.isScoreTie = gameState.victoryType === 'score' && gameState.winners.length > 1;
    gameState.victoryRound = gameState.victoryRound || Number(gameState.gameRound) || null;
    gameState.gameEnded = true;
    gameState.endGameFinalized = true;

    // 終局回顧：最後一局的 freezeForRound 已在 endGameRound 執行，整場歷史
    // 陣列已齊全，在此凍結整場摘要快照，終局面板只讀它。
    if (typeof window !== 'undefined' && window.ReviewStats && typeof window.ReviewStats.freezeGameSummary === 'function') {
        window.ReviewStats.freezeGameSummary(gameState);
    }

	if (window.gameAudio) {
        // 判斷人類玩家是否獲勝
        const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1';
        const human = gameState.players.find(p => p.id === humanId);
        
        const isWin = Boolean(human && Array.isArray(gameState.winners) && gameState.winners.includes(human.id));
        
        window.gameAudio.playGameOver(isWin);
    }
	
    if (typeof updateUI === 'function') updateUI(gameState);
}

// ✅ 對 UI 暴露必要 API（避免 scope/載入差異導致 initializeGame 不可見）
try {
    if (typeof window !== 'undefined') {
        if (typeof initializeGame !== 'undefined') window.initializeGame = initializeGame;
        window.startRound = startRound;
        window.handleHumanChoice = handleHumanChoice;
        window.handleHumanHourCardChoice = handleHumanHourCardChoice;
        window.handleHumanAbilityChoice = handleHumanAbilityChoice;
        window.handleHumanSecondHandCommit = handleHumanSecondHandCommit;
        window.handleHumanSecondHandFinalChoice = handleHumanSecondHandFinalChoice;
        window.handleHumanSecondHandSwap = handleHumanSecondHandSwap;
        window.handleHumanSinPreRoundDiscard = handleHumanSinPreRoundDiscard;
        window.getEffectiveHumanPlayerId = getEffectiveHumanPlayerId;
        window.acknowledgeAngelOpenBid = acknowledgeAngelOpenBid;
        window.isAngelOpenBidVisibleInCurrentPhase = isAngelOpenBidVisibleInCurrentPhase;
		
		if (typeof updateUI !== 'undefined') {
            window.updateUI = updateUI;
        }
    }
} catch (e) {
    console.error("[game.js] API 暴露失敗:", e);
}