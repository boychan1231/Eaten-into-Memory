// js/core/penalty.js
// 處決規則結算、護盾／GP 扣除、吞噬判定與回合末檢查（由 game.js 拆出）



function handleDiceDeduction(player) {
    let gearCardDeducted = false;
    if (typeof player.d6Die === 'number' && player.d6Die > 0) {
        player.d6Die -= 2;
        player.triggerShieldAnim = true;

        const shieldBroken = player.type === '時之惡' ? player.d6Die < 0 : player.d6Die < 1;
        if (shieldBroken) {
            player.gearCards--;
            player.lastShieldOutcome = 'broken';

            if (player.mana > player.gearCards) {
                player.mana = Math.max(0, player.gearCards);
            }
            gearCardDeducted = true;
            appLogger.log(`【${player.type}】護盾耗盡，扣除 1 齒局。`);

            if (player.gearCards < 0) {
                player.d6Die = 0;
            } else if (player.type === '時之惡') {
                player.d6Die = Math.max(1, Math.min(player.gearCards, 6));
            } else if (player.type === '受詛者') {
                player.d6Die = Math.max(1, player.gearCards);
            } else {
                player.d6Die = Math.max(1, Math.min(player.gearCards, 6));
            }
        } else {
            player.lastShieldOutcome = 'blocked';
            appLogger.log(`⛨【${player.name}】護盾抵消懲罰，消耗 2 點護盾 (剩餘: ${player.d6Die})`);
        }
    } else {
        player.gearCards--;
        player.lastShieldOutcome = 'broken';
        if (player.mana > player.gearCards) {
            player.mana = Math.max(0, player.gearCards);
        }
        gearCardDeducted = true;
        appLogger.log(`【${player.type}】無可用護盾，扣除 1 齒局。`);
        if (player.type === '時之惡') {
            player.d6Die = player.gearCards < 0
                ? 0
                : Math.max(1, Math.min(player.gearCards, 6));
        }
    }
    return gearCardDeducted;
}

// 取得受詛者可消耗護盾保護的「GP 為 0 且接鄰/同格且即將受罰」時魔列表
function getProtectableZeroGearDemons(gameState, sczPlayer, playersToDeduct) {
    if (!gameState || !sczPlayer || sczPlayer.isEjected) return [];
    if (typeof sczPlayer.currentClockPosition !== 'number' || typeof sczPlayer.d6Die !== 'number' || sczPlayer.d6Die <= 0) {
        return [];
    }
    const alreadyProtected = new Set(Array.isArray(gameState.cursedProtectedIds) ? gameState.cursedProtectedIds : []);
    return (playersToDeduct || []).filter(p => {
        if (!p || p.type !== '時魔' || p.isEjected || p.gearCards !== 0) return false;
        if (typeof p.currentClockPosition !== 'number' || alreadyProtected.has(p.id)) return false;
        const isYoungAutoShield = typeof p.roleCard === 'string' && p.roleCard.includes('幼') && !p.shieldUsed && p.mana >= 3;
        if (isYoungAutoShield) return false;
        const dist = (typeof getCircularDistance === 'function')
            ? getCircularDistance(p.currentClockPosition, sczPlayer.currentClockPosition)
            : Math.min(Math.abs(p.currentClockPosition - sczPlayer.currentClockPosition), 12 - Math.abs(p.currentClockPosition - sczPlayer.currentClockPosition));
        return dist <= 1;
    });
}

// 處理人類受詛者「保護 GP=0 時魔」的選擇結果
function handleHumanCursedProtectChoice(gameState, targetIdOrSkip) {
    if (gameState && gameState.isOnlineMatch && typeof window !== 'undefined' && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
        window.OnlineLobbyClient.sendAction({ type: 'USE_ABILITY', ability: 'CURSED_PROTECT', targetId: targetIdOrSkip });
        return;
    }
    if (!gameState || !gameState.waitingCursedProtectChoice) return;

    const sczPlayer = gameState.players.find(p => p.type === '受詛者' && !p.isEjected);
    if (!Array.isArray(gameState.cursedProtectedIds)) gameState.cursedProtectedIds = [];

    if (targetIdOrSkip && targetIdOrSkip !== 'skip' && sczPlayer && typeof sczPlayer.d6Die === 'number' && sczPlayer.d6Die > 0) {
        const target = gameState.players.find(p => p.id === targetIdOrSkip && p.type === '時魔' && !p.isEjected);
        if (target && !gameState.cursedProtectedIds.includes(target.id)) {
            gameState.cursedProtectedIds.push(target.id);
            handleDiceDeduction(sczPlayer);
            sczPlayer.score = (sczPlayer.score || 0) + 1;
            appLogger.log(`⛨【受詛者保護】${sczPlayer.name} 消耗護盾保護 0 GP 的 ${target.name}（守護回饋 +1 積分，總分: ${sczPlayer.score}）！`);
        }

        // 若還有其他可保護的目標且受詛者仍有護盾，則更新清單繼續等待；否則進入結算
        const remainingTargets = (gameState.cursedProtectTargets || []).filter(t => !gameState.cursedProtectedIds.includes(t.id));
        if (remainingTargets.length > 0 && !sczPlayer.isEjected && sczPlayer.d6Die > 0 && sczPlayer.gearCards >= 0) {
            gameState.cursedProtectTargets = remainingTargets;
            if (typeof updateUI === 'function') updateUI(gameState);
            return;
        }
    } else {
        appLogger.log('【受詛者】選擇不消耗護盾保護時魔。');
    }

    gameState.waitingCursedProtectChoice = false;
    gameState.waitingCursedProtectPlayerId = null;
    gameState.cursedProtectTargets = null;
    gameState.cursedProtectResolved = true;
    deductGearCards(gameState);
    if (typeof updateUI === 'function') updateUI(gameState);
}

if (typeof window !== 'undefined') {
    window.getProtectableZeroGearDemons = getProtectableZeroGearDemons;
    window.handleHumanCursedProtectChoice = handleHumanCursedProtectChoice;
}

// --- 5. 扣除齒局卡邏輯 (確認版) ---
function deductGearCards(gameState) {
    const targetingMode = gameState.sinTargetingMode || 'default';
    const modeText = targetingMode === 'sin' ? '距離時之惡最近' : '數值最大(接近12)';
    const currentMode = gameState.gameMode || getGameMode();
    const isPure = typeof currentMode === 'string' && currentMode.startsWith('PURE');

    // M3-1：階段 5 前快照人類齒輪／護盾，並準備收集本回合實際被扣的玩家 id。
    const _reviewBefore = (typeof window !== 'undefined' && window.ReviewStats)
        ? window.ReviewStats.snapshotHumanVitals(gameState) : null;
    const _reviewPenalizedIds = [];

    appLogger.log(`--扣除齒局/護盾 (當前規則: ${isPure ? '數值最大(接近12)' : modeText}) --`);

    if (isPure) {
        const candidates = gameState.players.filter(p => !p.isEjected && typeof p.currentClockPosition === 'number');
        if (candidates.length > 0) {
            const maxPos = Math.max(...candidates.map(p => p.currentClockPosition));
            const targets = candidates.filter(p => p.currentClockPosition === maxPos);
            targets.forEach(player => {
                player.gearCards--;
                _reviewPenalizedIds.push(player.id);
                appLogger.log(`【純競標】${player.name} 位於最高刻度 ${maxPos}，扣除 1 GP (剩餘: ${player.gearCards})。`);
            });
        }
        // M3-1：純競標亦有實際扣除，階段 5 結果照常記錄。
        if (typeof window !== 'undefined' && window.ReviewStats) {
            window.ReviewStats.recordPenaltyOutcome(gameState, _reviewBefore, _reviewPenalizedIds);
        }
        checkEjectionAndWinCondition(gameState);
        return;
    }
    
    const sinPlayer = gameState.players.find(p => p.type === '時之惡' && !p.isEjected);
    // 若時之惡不在場且非 3P 模式，無人受罰 (直接檢查勝利條件)
    if (currentMode !== '3P' && (!sinPlayer || !sinPlayer.currentClockPosition)) {
        checkEjectionAndWinCondition(gameState);
        return;
    }
    
    const sinPosition = sinPlayer?.currentClockPosition ?? null;
    let playersToDeduct = [];

    // 1. 決定受罰對象
    if (targetingMode === 'default' || currentMode === '3P') {
        const candidates = gameState.players.filter(p => {
            const allowedTypes = (currentMode === '3P')
                ? (p.type === '時魔')
                : (p.type === '時魔' || p.type === '受詛者' || p.type === '時之惡' || p.type === '天使');
            return allowedTypes && !p.isEjected && p.currentClockPosition;
        });

        if (candidates.length > 0) {
            let maxPos = 0;
            candidates.forEach(p => {
                if (p.currentClockPosition > maxPos) maxPos = p.currentClockPosition;
            });
            playersToDeduct = candidates.filter(p => p.currentClockPosition === maxPos);
        }
    } else {
        const targets = gameState.players.filter(p =>
            (p.type === '時魔' || p.type === '受詛者' || p.type === '天使') &&
            !p.isEjected &&
            p.currentClockPosition
        );
        if (targets.length > 0) {
            let closestDistance = 7; 
            targets.forEach(player => {
                const distance = getCircularDistance(player.currentClockPosition, sinPosition);
                if (distance < closestDistance) closestDistance = distance;
            });
            playersToDeduct = targets.filter(player =>
                getCircularDistance(player.currentClockPosition, sinPosition) === closestDistance
            );
        }
    }

    const isSinAloneTarget = (currentMode !== '3P' && sinPlayer && playersToDeduct.length === 1 && playersToDeduct[0] === sinPlayer);
    const isNoOneTargetedInSin = (currentMode !== '3P' && sinPlayer && targetingMode === 'sin' && playersToDeduct.length === 0);

    // 1.5 受詛者保護 GP=0 鄰近/同格時魔判定（被封鎖時無法使用）
    if (currentMode !== '3P' && !gameState.cursedProtectResolved && !gameState.abilityMarker) {
        const sczPlayer = gameState.players.find(p => p.type === '受詛者' && !p.isEjected);
        const protectableDemons = getProtectableZeroGearDemons(gameState, sczPlayer, playersToDeduct);

        if (protectableDemons.length > 0) {
            const humanId = (typeof getEffectiveHumanPlayerId === 'function')
                ? getEffectiveHumanPlayerId()
                : (typeof HUMAN_PLAYER_ID !== 'undefined' ? HUMAN_PLAYER_ID : 'SM_1');
            const serverHumanIds = Array.isArray(gameState.__serverHumanSeatIds) ? gameState.__serverHumanSeatIds : null;
            const isSczHuman = Boolean(
                sczPlayer &&
                (sczPlayer.isHuman || (serverHumanIds ? serverHumanIds.includes(sczPlayer.id) : sczPlayer.id === humanId))
            );

            if (isSczHuman) {
                gameState.waitingCursedProtectChoice = true;
                gameState.waitingCursedProtectPlayerId = sczPlayer.id;
                gameState.cursedProtectTargets = protectableDemons.map(p => ({
                    id: p.id,
                    name: p.name,
                    pos: p.currentClockPosition
                }));
                appLogger.log(`⛨【受詛者觸發】可消耗護盾保護接鄰/同格的 0 GP 時魔（${protectableDemons.map(p => p.name).join('、')}），等待玩家決定。`);
                if (typeof updateUI === 'function') updateUI(gameState);
                return;
            } else {
                // AI 受詛者決策：護盾充足 (>=3 不破盾) 主動保護；或為防止時魔全滅導致遊戲結束且自己不會死時捨身保護
                if (!Array.isArray(gameState.cursedProtectedIds)) gameState.cursedProtectedIds = [];
                const aliveDemonsCount = gameState.players.filter(p => p.type === '時魔' && !p.isEjected).length;
                for (const demon of protectableDemons) {
                    if (!sczPlayer || sczPlayer.isEjected || typeof sczPlayer.d6Die !== 'number' || sczPlayer.d6Die <= 0 || sczPlayer.gearCards < 0) {
                        break;
                    }
                    const canAbsorbWithoutBreak = sczPlayer.d6Die >= 3;
                    const preventTotalWipeout = aliveDemonsCount <= protectableDemons.length && sczPlayer.gearCards >= 1;
                    if (canAbsorbWithoutBreak || preventTotalWipeout) {
                        gameState.cursedProtectedIds.push(demon.id);
                        handleDiceDeduction(sczPlayer);
                        sczPlayer.score = (sczPlayer.score || 0) + 1;
                        appLogger.log(`⛨【受詛者保護】${sczPlayer.name} 消耗護盾保護 0 GP 的 ${demon.name}（守護回饋 +1 積分，總分: ${sczPlayer.score}）！`);
                    }
                }
                gameState.cursedProtectResolved = true;
            }
        }
    }

    const protectedSet = new Set(Array.isArray(gameState.cursedProtectedIds) ? gameState.cursedProtectedIds : []);

    // 新手教學聚光燈指引：首次觸發處決受罰時以 Spotlight 聚焦提示
    if (typeof window !== 'undefined' && window.TutorialModeManager && typeof window.TutorialModeManager.showPenaltySpotlight === 'function' && playersToDeduct.length > 0) {
        window.TutorialModeManager.showPenaltySpotlight(playersToDeduct, targetingMode, gameState);
    }

    // 2. 執行扣除
    playersToDeduct.forEach(player => {
        if (protectedSet.has(player.id)) {
            appLogger.log(`⛨【受詛者保護】${player.name} 受到受詛者護盾保護，免於本次處決！`);
            return;
        }
        if (player.type === '時魔') {
            // 檢查是否為「幼體」 (只有幼體有護盾)
            const isYoungTimeDemon = typeof player.roleCard === 'string' && player.roleCard.includes('幼');

            // 【幼體防禦】：若是幼體、未用過盾、且 MP 足夠且未被封鎖，則擋下傷害
            if (!gameState.abilityMarker && isYoungTimeDemon && !player.shieldUsed && player.mana >= 3) {
                const spent = player.mana;
                player.shieldUsed = true;
                player.mana = 0;
                appLogger.log(`⛨【幼體防禦】${player.name} 耗用所有 ${spent} MP，抵擋本次攻擊。`);
                return; // 成功抵擋，不扣齒局
            }

            // 若已進化 (非幼體) 或 MP 不足，直接扣齒局
            player.gearCards--;
            _reviewPenalizedIds.push(player.id);
            
            // MP 不能超過當前齒局數
            if (player.mana > player.gearCards) player.mana = Math.max(0, player.gearCards);
            
            appLogger.log(`【時魔】${player.name} (${modeText}) 扣除 1 齒局 (剩餘: ${player.gearCards})。`);

        } else if (player.type === '受詛者' || player.type === '時之惡') {
            handleDiceDeduction(player); // 護盾或齒輪必有其一被扣（護盾 -2，或破盾扣 1 齒）
            _reviewPenalizedIds.push(player.id);
        } else if (player.type === '天使') {
            player.gearCards--;
            _reviewPenalizedIds.push(player.id);
            if (player.mana > player.gearCards) player.mana = Math.max(0, player.gearCards);
            appLogger.log(`【天使】${player.name} (${modeText}) 扣除 1 齒局 (剩餘: ${player.gearCards})。`);
        }
    });

    // M3-1：階段 5 執行完畢，回填本回合能力紀錄的 penalizedAfter／evaded，
    // 並統計被時惡吞噬（人類在 10/11/12 且被扣）。幼體防禦擋下者未進
    // _reviewPenalizedIds；受詛者保護重入時靠 lastPenaltyTurnKey 去重。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordPenaltyOutcome(gameState, _reviewBefore, _reviewPenalizedIds);
    }

    // 2.5 時之惡單獨受罰回能機制（4P 模式不適用）：
    // 若全場無其他角色受罰（時之惡單獨受罰），時之惡如常先扣盾／GP 並重置，若仍存活再恢復 1 點 MP（上限為當前 GP）
    if (currentMode !== '4P' && (isSinAloneTarget || isNoOneTargetedInSin) && sinPlayer && sinPlayer.gearCards >= 0) {
        const maxMP = Math.max(0, sinPlayer.gearCards);
        const oldMP = sinPlayer.mana || 0;
        if (oldMP < maxMP) {
            sinPlayer.mana = oldMP + 1;
            appLogger.log(`◆【時之惡】單獨適用受罰規則，結算後恢復 1 點 MP (目前: ${sinPlayer.mana}/${maxMP})。`);
        } else {
            appLogger.log(`◆【時之惡】單獨適用受罰規則，結算後 MP 已達上限 (${sinPlayer.mana}/${maxMP})。`);
        }
    }
	
    // 清除受詛者保護回合暫存旗標
    gameState.waitingCursedProtectChoice = false;
    gameState.waitingCursedProtectPlayerId = null;
    gameState.cursedProtectTargets = null;
    gameState.cursedProtectedIds = null;
    gameState.cursedProtectResolved = false;

    // 3. 檢查是否有人因此死亡
    checkEjectionAndWinCondition(gameState);
}

// --- 檢查吞噬與勝利條件 (確認版) ---
function checkEjectionAndWinCondition(gameState) {
    if (!gameState || !gameState.players || gameState.gameEnded || gameState.endGameFinalized) return;

    // 1. 檢查齒輪 < 0（即 -1）才被吞噬。 0 是安全的。
    gameState.players.forEach(player => {
        if (!player.isEjected && player.gearCards < 0) {
            player.isEjected = true;
            player.hasEverBeenEjected = true;
            player.ejectionCount = (player.ejectionCount || 0) + 1;
            player.gearCards = 0; // 歸零僅為了 UI 顯示好看
            player.mana = 0;
            player.currentClockPosition = null;
            if (typeof player.d6Die === 'number') player.d6Die = 0;

            // 標記本局有時魔被吞噬 (影響時之惡懲罰判定)
            if (player.type === '時魔') {
                gameState.roundHadTimeDemonEjection = true;
            }

            appLogger.log(`☠【吞噬】${player.name} 的齒輪耗盡 (${player.gearCards})，被吞噬出局。`);
        }
    });

	// 2. 勝利判定
	const currentMode = gameState.gameMode || getGameMode();
	if (typeof currentMode === 'string' && currentMode.startsWith('PURE')) {
	    const alivePure = gameState.players.filter(p => !p.isEjected);
	    if (alivePure.length <= 1) {
	        appLogger.log('✦【純競標】場上僅剩 1 名（或以下）存活者，本局提前結束並結算積分。');
	        endGameRound(gameState);
	        return;
	    }
	    moveRoundMarker(gameState);
	    return;
	}

	const aliveTimeDemons = gameState.players.filter(p => p.type === '時魔' && !p.isEjected);
    const sinAlive = gameState.players.some(p => p.type === '時之惡' && !p.isEjected);

    // 檢查是否「所有時魔都曾被吞噬過」（完全狩獵：改為獎勵分，不再直接結束遊戲）
    const allTimeDemons = gameState.players.filter(p => p.type === '時魔');
    const allDemonsEverEjected = allTimeDemons.length > 0 && allTimeDemons.every(p => p.hasEverBeenEjected);
    if (allDemonsEverEjected && sinAlive && !gameState.sinHuntLogged) {
        gameState.sinHuntLogged = true;
        appLogger.log('✦【時之惡】完成「完全狩獵」（所有時魔皆曾被吞噬）！將於本局結算時獲得獎勵分！');
    }

    // 判斷陣營終局；先記錄正式勝者，再執行完整的當局結算。
    if (currentMode === '3P') {
        if (aliveTimeDemons.length === 0) {
            appLogger.log('✦ 遊戲結束：所有時魔皆被吞噬，依累積積分判定最終結果。');
            recordGameVictory(gameState, {
                type: 'score',
                reason: 'all_time_demons_ejected'
            });
        }
    } else if (!sinAlive || aliveTimeDemons.length === 0) {
        if (!sinAlive && aliveTimeDemons.length > 0) {
            appLogger.log('✦ 遊戲結束：時之惡被吞噬，時魔陣營勝利！');
            recordGameVictory(gameState, {
                type: 'faction',
                reason: 'sin_ejected',
                team: '時魔',
                winnerIds: gameState.players.filter(p => p.type === '時魔').map(p => p.id)
            });
        } else if (sinAlive && aliveTimeDemons.length === 0) {
            appLogger.log('✦ 遊戲結束：場上時魔已全數陣亡，時之惡陣營勝利！');
            recordGameVictory(gameState, {
                type: 'faction',
                reason: 'all_time_demons_ejected',
                team: '時之惡',
                winnerIds: gameState.players.filter(p => p.type === '時之惡').map(p => p.id)
            });
        } else {
            appLogger.log('✦ 遊戲結束：雙方陣營同時失去存活角色，依累積積分判定最終結果。');
            recordGameVictory(gameState, {
                type: 'score',
                reason: 'simultaneous_elimination'
            });
        }
    }

    if (gameState.gameEnded) {
        endGameRound(gameState);
        return;
    }

    inRoundEndActions(gameState);
}

function inRoundEndActions(gameState) {

	const shouldCollectHourCards = (gameState.gameMode === '3P');
	gameState.players.filter(p =>
		p.type === '時魔' &&
		!p.isEjected &&
		p.currentClockPosition &&
		(shouldCollectHourCards || (typeof p.roleCard === 'string' && p.roleCard.includes('幼')))
	  )
	  .forEach(player => {
		const currentSpot = gameState.clockFace.find(s => s.position === player.currentClockPosition);
		if (!currentSpot || currentSpot.cards.length <= 1) return;

		const collectedCard = currentSpot.cards.pop();

		if (!Array.isArray(player.hourCards)) player.hourCards = [];

		const alreadyHas = player.hourCards.some(c => c.number === collectedCard.number);
		if (alreadyHas) {
		  // 不應收就放回去，避免卡被吃掉
		  currentSpot.cards.push(collectedCard);
		  return;
		}

		player.hourCards.push(collectedCard);
		appLogger.log(`【時魔】${player.name} 取得小時卡 (${collectedCard.number})。`);
	  });


    //舊 時之惡封印能力
    //const sinPlayer = gameState.players.find(p => p.type === '時之惡' && !p.isEjected);
	// 判斷是否為 AI
    //const humanId = (typeof getEffectiveHumanPlayerId === 'function') ? getEffectiveHumanPlayerId() : 'SM_1';
    //const isAI = sinPlayer && sinPlayer.id !== humanId;
    // 計算場上「已進化」的時魔數量 (時針、分針、秒針)
    //const evolvedCount = gameState.players.filter(p => 
    //    p.type === '時魔' && 
    //    !p.isEjected && 
    //    ['時針', '分針', '秒針'].includes(p.roleCard)
    //).length;
	// 條件：
    // 1. MP >= 3
    // 2. 進化時魔 >= 2
    // 3. 機率 50% (0.5)
	//const COST = window.GAME_DATA?.ABILITY_COSTS?.SIN_SEAL || 3;//讀取mana設定
    //if (GAME_CONFIG.enableAbilities && 
    //    sinPlayer && 
    //    sinPlayer.mana >= COST && 
    //    evolvedCount >= 2 && 
    //    checkChance(0.5)
    //) { 
    //    sinPlayer.mana -= COST; 
    //    gameState.abilityMarker = true; 
    //    appLogger.log(`◆【時之惡】耗用 ${COST} MP 封印全場特殊能力！`);
    //}

    // 受詛者保護卡片
	// 受詛者保護卡片
    const sczPlayer = gameState.players.find(p => p.type === '受詛者' && !p.isEjected);
    if (sczPlayer && sczPlayer.currentClockPosition) {
        const currentSpot = gameState.clockFace.find(s => s.position === sczPlayer.currentClockPosition);
        // ✅ 加上 currentSpot 與其陣列的安全防護
        if (currentSpot && currentSpot.cards) {
            const preciousCardIndex = currentSpot.cards.findIndex(c => c.isPrecious);
            if (preciousCardIndex !== -1) {
                const preciousCard = currentSpot.cards.splice(preciousCardIndex, 1)[0];
                currentSpot.cards.unshift(preciousCard); 
                appLogger.log(`◈【受詛者】將珍貴小時卡 [${preciousCard.number}] 移至鐘面最底部保護。`);
            }
        }
    }

    // 角色升級嘗試
    
    // 角色升級嘗試：依「當回合分鐘卡點數較大者」優先，同點時依「當前 GP 較低者（落後補償）」優先
    const upgradeCandidates = gameState.players
        .filter(p => p.type === '時魔' && !p.isEjected)
        .slice()
        .sort((a, b) => {
            const bidA = typeof a.lastTurnBidValue === 'number' ? a.lastTurnBidValue : -1;
            const bidB = typeof b.lastTurnBidValue === 'number' ? b.lastTurnBidValue : -1;
            if (bidB !== bidA) return bidB - bidA;
            return (a.gearCards || 0) - (b.gearCards || 0);
        });

    upgradeCandidates.forEach(player => {
        if (typeof attemptRoleUpgrade === 'function') {
            attemptRoleUpgrade(player, gameState);
        }
    });

    moveRoundMarker(gameState);
}

