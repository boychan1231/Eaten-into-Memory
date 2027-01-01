// js/core/penalty.js
// 處決規則結算、護盾／GP 扣除、吞噬判定與回合末檢查（由 game.js 拆出）



function handleDiceDeduction(player) {
    let gearCardDeducted = false;
    if (typeof player.d6Die === 'number' && player.d6Die > 0) {
        player.d6Die -= 2;
        player.triggerShieldAnim = true;

        const shieldBroken = player.d6Die < 1;
        if (shieldBroken) {
            player.gearCards--;
            player.lastShieldOutcome = 'broken';

            gearCardDeducted = true;
            appLogger.log(`【${player.type}】護盾耗盡，扣除 1 齒局。`);

            if (player.gearCards < 0) {
                player.d6Die = 0;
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
        gearCardDeducted = true;
        appLogger.log(`【${player.type}】無可用護盾，扣除 1 齒局。`);
    }
    return gearCardDeducted;
}

// 取得受詛者可消耗護盾保護的「位於已鎖定珍貴回憶格、GP 為 0 且即將受罰」時魔列表（標準 5P 與 5P_ANGEL 同步適用）
function getProtectableZeroGearDemons(gameState, sczPlayer, playersToDeduct) {
    if (!gameState || !sczPlayer || sczPlayer.isEjected) return [];
    if (typeof sczPlayer.d6Die !== 'number' || sczPlayer.d6Die <= 0) {
        return [];
    }
    const alreadyProtected = new Set([
        ...(Array.isArray(gameState.cursedProtectedIds) ? gameState.cursedProtectedIds : []),
        ...(Array.isArray(gameState.angelProtectedIds) ? gameState.angelProtectedIds : [])
    ]);
    return (playersToDeduct || []).filter(p => {
        if (!p || p.type !== '時魔' || p.isEjected || p.gearCards !== 0) return false;
        if (typeof p.currentClockPosition !== 'number' || alreadyProtected.has(p.id)) return false;
        const isYoungAutoShield = (
            (typeof isYoungTimeDemon === 'function')
                ? isYoungTimeDemon(p)
                : (p.type === '時魔' && typeof p.roleCard === 'string' && p.roleCard.includes('幼'))
        ) && !p.shieldUsed && p.mana >= 3;
        if (isYoungAutoShield) return false;
        const spot = (gameState.clockFace || []).find(s => s.position === p.currentClockPosition);
        if (!spot || !Array.isArray(spot.cards)) return false;
        return spot.cards.some(c => c && c.isPrecious && c.isLocked);
    });
}

// 取得天使可發動「守護」的同格受罰目標（時魔或受詛者，不限 0 GP，無幼體防禦）
function getAngelProtectableTargets(gameState, angelPlayer, playersToDeduct) {
    if (!gameState || !angelPlayer || angelPlayer.isEjected || angelPlayer.type !== '天使') return [];
    const abilitiesEnabled = typeof GAME_CONFIG !== 'undefined'
        ? Boolean(GAME_CONFIG.enableAbilities)
        : Boolean(window?.GAME_CONFIG?.enableAbilities);
    if (!abilitiesEnabled || gameState.abilityMarker) return [];
    const cost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.ANGEL_GUARDIAN) || 1;
    if ((angelPlayer.mana || 0) < cost) return [];
    if (typeof angelPlayer.currentClockPosition !== 'number') return [];
    const alreadyProtected = new Set([
        ...(Array.isArray(gameState.angelProtectedIds) ? gameState.angelProtectedIds : []),
        ...(Array.isArray(gameState.cursedProtectedIds) ? gameState.cursedProtectedIds : [])
    ]);
    return (playersToDeduct || []).filter(p => {
        if (!p || p.isEjected || alreadyProtected.has(p.id)) return false;
        if (p.type !== '時魔' && p.type !== '受詛者') return false;
        if (p.currentClockPosition !== angelPlayer.currentClockPosition) return false;
        if (p.type === '時魔') {
            const isYoungAutoShield = (
            (typeof isYoungTimeDemon === 'function')
                ? isYoungTimeDemon(p)
                : (p.type === '時魔' && typeof p.roleCard === 'string' && p.roleCard.includes('幼'))
        ) && !p.shieldUsed && p.mana >= 3;
            if (isYoungAutoShield) return false;
        }
        return true;
    });
}

// 執行天使單次守護（消耗 1 MP + 扣 1 GP，每回合最多 1 次，無額外加分）
function executeAngelProtect(gameState, angelPlayer, target) {
    if (!gameState || !angelPlayer || !target) return false;
    const abilitiesEnabled = (typeof GAME_CONFIG !== 'undefined')
        ? Boolean(GAME_CONFIG.enableAbilities)
        : Boolean(typeof window !== 'undefined' && window.GAME_CONFIG && window.GAME_CONFIG.enableAbilities);
    if (!abilitiesEnabled) return false;
    const cost = (typeof window !== 'undefined' && window.GAME_DATA?.ABILITY_COSTS?.ANGEL_GUARDIAN) || 1;
    if ((angelPlayer.mana || 0) < cost) return false;

    const _reviewMpBefore = angelPlayer.mana;
    if (!Array.isArray(gameState.angelProtectedIds)) gameState.angelProtectedIds = [];
    gameState.angelProtectedIds.push(target.id);

    angelPlayer.mana -= cost;
    angelPlayer.gearCards -= 1;
    angelPlayer.deductedGearCount = (angelPlayer.deductedGearCount || 0) + 1;

    if (typeof window !== 'undefined' && window.gameAudio && typeof window.gameAudio.playAbility === 'function') {
        window.gameAudio.playAbility();
    }
    appLogger.log(`⛨【天使守護】${angelPlayer.name} 消耗 ${cost} MP 並扣除 1 齒輪（剩餘 GP: ${angelPlayer.gearCards}，本局累計被扣: ${angelPlayer.deductedGearCount}），代替同格的 ${target.name} 承受本次處決！`);

    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordAbility(gameState, {
            playerId: angelPlayer.id, abilityId: 'angel_guardian', mpCost: cost,
            mpBefore: _reviewMpBefore, mpAfter: angelPlayer.mana,
            mpMax: window.ReviewStats.getMpCap(angelPlayer),
            posBefore: (typeof angelPlayer.currentClockPosition === 'number' ? angelPlayer.currentClockPosition : null),
            posAfter: (typeof angelPlayer.currentClockPosition === 'number' ? angelPlayer.currentClockPosition : null),
            wasPenaltyTargetBefore: false,
            gotPrecious: false
        });
    }
    return true;
}

// 處理人類天使「守護同格時魔／受詛者」的選擇結果（每回合最多救 1 位）
function handleHumanAngelProtectChoice(gameState, targetIdOrSkip) {
    if (gameState && gameState.isOnlineMatch && typeof window !== 'undefined' && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
        window.OnlineLobbyClient.sendAction({ type: 'USE_ABILITY', ability: 'ANGEL_PROTECT', targetId: targetIdOrSkip });
        return;
    }
    if (!gameState || !gameState.waitingAngelProtectChoice) return;

    const angelPlayer = (gameState.players || []).find(p => p.type === '天使' && !p.isEjected);
    if (!Array.isArray(gameState.angelProtectedIds)) gameState.angelProtectedIds = [];

    if (targetIdOrSkip && targetIdOrSkip !== 'skip' && angelPlayer) {
        const target = (gameState.players || []).find(p => p.id === targetIdOrSkip && (p.type === '時魔' || p.type === '受詛者') && !p.isEjected);
        if (target && !gameState.angelProtectedIds.includes(target.id)) {
            executeAngelProtect(gameState, angelPlayer, target);
        }
    } else {
        appLogger.log('【天使】選擇不發動守護。');
    }

    gameState.waitingAngelProtectChoice = false;
    gameState.waitingAngelProtectPlayerId = null;
    gameState.angelProtectTargets = null;
    gameState.angelProtectResolved = true;
    deductGearCards(gameState);
    if (typeof updateUI === 'function') updateUI(gameState);
}

// 處理人類受詛者「保護已鎖定珍貴格 GP=0 時魔」的選擇結果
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
            appLogger.log(`⛨【受詛者保護】${sczPlayer.name} 消耗護盾遠距守護已鎖定珍貴格中 0 GP 的 ${target.name}（守護回饋 +1 積分，總分: ${sczPlayer.score}）！`);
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
    window.getAngelProtectableTargets = getAngelProtectableTargets;
    window.handleHumanAngelProtectChoice = handleHumanAngelProtectChoice;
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
    // 非 3P 模式下，只要時之惡存活即照常執行處決（即使平常不在鐘面上亦執行預設處決）
    if (currentMode !== '3P' && !sinPlayer) {
        checkEjectionAndWinCondition(gameState);
        return;
    }

    let effectiveTargetingMode = targetingMode;
    let sinPosition = (sinPlayer && typeof sinPlayer.currentClockPosition === 'number') ? sinPlayer.currentClockPosition : null;

    // 牽引吞噬未搶到小時卡（未上鐘面）：自動改回預設處決並全額退還本次消耗的 MP（不超過開局 GP + 2 上限）
    if (currentMode !== '3P' && effectiveTargetingMode === 'sin' && sinPosition === null) {
        effectiveTargetingMode = 'default';
        gameState.sinTargetingMode = 'default';
        const refund = Number(gameState.sinPullCostThisTurn) || 0;
        if (sinPlayer && refund > 0) {
            const sinMpCap = (typeof window !== 'undefined' && window.ReviewStats && typeof window.ReviewStats.getMpCap === 'function')
                ? window.ReviewStats.getMpCap(sinPlayer)
                : ((typeof sinPlayer.roundStartGearCards === 'number' ? sinPlayer.roundStartGearCards : (sinPlayer.gearCards || 0)) + 2);
            sinPlayer.mana = Math.min(sinMpCap, Math.max(0, (sinPlayer.mana || 0) + refund));
            gameState.sinPullCostThisTurn = 0;
            appLogger.log(`◆【牽引吞噬未上板】${sinPlayer.name} 本回合未搶到小時卡，改回預設處決（刻度最大者）並全額退還 ${refund} MP（目前 MP: ${sinPlayer.mana}/${sinMpCap}）。`);
        } else {
            appLogger.log(`◆【牽引吞噬未上板】時之惡本回合未搶到小時卡，改回預設處決（刻度最大者）。`);
        }
    }

    const effectiveModeText = effectiveTargetingMode === 'sin' ? '距離時之惡最近' : '數值最大(接近12)';
    let playersToDeduct = [];

    // 1. 決定受罰對象
    if (effectiveTargetingMode === 'default' || currentMode === '3P') {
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

    // 記錄本回合實際處決刻度清單（供階段 5.5 天使「飛翔」排除當回合懲罰格）
    gameState.lastTurnPenaltyPositions = [...new Set(
        playersToDeduct
            .map(p => p && p.currentClockPosition)
            .filter(pos => typeof pos === 'number')
    )];

    // 1.4 天使守護同格時魔／受詛者判定（優先於受詛者守護，每回合最多救 1 位，被封鎖時無法使用）
    if (currentMode === '5P_ANGEL' && !gameState.angelProtectResolved && !gameState.abilityMarker) {
        const angelPlayer = gameState.players.find(p => p.type === '天使' && !p.isEjected);
        const angelTargets = getAngelProtectableTargets(gameState, angelPlayer, playersToDeduct);

        if (angelTargets.length > 0) {
            const humanId = (typeof getEffectiveHumanPlayerId === 'function')
                ? getEffectiveHumanPlayerId()
                : (typeof HUMAN_PLAYER_ID !== 'undefined' ? HUMAN_PLAYER_ID : 'SM_1');
            const serverHumanIds = Array.isArray(gameState.__serverHumanSeatIds) ? gameState.__serverHumanSeatIds : null;
            const isAngelHuman = Boolean(
                angelPlayer &&
                (angelPlayer.isHuman || (serverHumanIds ? serverHumanIds.includes(angelPlayer.id) : angelPlayer.id === humanId))
            );

            if (isAngelHuman) {
                gameState.waitingAngelProtectChoice = true;
                gameState.waitingAngelProtectPlayerId = angelPlayer.id;
                gameState.angelProtectTargets = angelTargets.map(p => ({
                    id: p.id,
                    name: p.name,
                    pos: p.currentClockPosition,
                    type: p.type,
                    gearCards: p.gearCards
                }));
                appLogger.log(`⛨【天使守護觸發】可消耗 1 MP 並扣除 1 齒輪守護同格受罰目標（${angelTargets.map(p => p.name).join('、')}），等待玩家決定。`);
                if (typeof updateUI === 'function') updateUI(gameState);
                return;
            } else {
                // AI 天使決策：守護是天使唯一得分途徑；優先救 0 GP 時魔（防全滅），其餘同格目標在存活安全時積極守護換分
                let chosenTarget = null;
                if (typeof chooseAngelProtectTargetAI === 'function') {
                    chosenTarget = chooseAngelProtectTargetAI(gameState, angelPlayer, angelTargets);
                } else {
                    const zeroGearDemon = angelTargets.find(t => t.type === '時魔' && t.gearCards === 0);
                    if (zeroGearDemon) {
                        chosenTarget = zeroGearDemon;
                    } else if ((angelPlayer.gearCards || 0) >= 1) {
                        chosenTarget = angelTargets[0];
                    }
                }
                if (chosenTarget) {
                    executeAngelProtect(gameState, angelPlayer, chosenTarget);
                }
                gameState.angelProtectResolved = true;
            }
        }
    }

    // 1.5 受詛者保護「已鎖定珍貴回憶格」之 GP=0 時魔判定（被封鎖時無法使用，標準 5P 與 5P_ANGEL 同步適用）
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
                appLogger.log(`⛨【受詛者觸發】可消耗護盾遠距守護已鎖定珍貴格中的 0 GP 時魔（${protectableDemons.map(p => p.name).join('、')}），等待玩家決定。`);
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
                        appLogger.log(`⛨【受詛者保護】${sczPlayer.name} 消耗護盾遠距守護已鎖定珍貴格中 0 GP 的 ${demon.name}（守護回饋 +1 積分，總分: ${sczPlayer.score}）！`);
                    }
                }
                gameState.cursedProtectResolved = true;
            }
        }
    }

    const angelProtectedSet = new Set(Array.isArray(gameState.angelProtectedIds) ? gameState.angelProtectedIds : []);
    const protectedSet = new Set(Array.isArray(gameState.cursedProtectedIds) ? gameState.cursedProtectedIds : []);

    // 新手教學聚光燈指引：首次觸發處決受罰時以 Spotlight 聚焦提示
    if (typeof window !== 'undefined' && window.TutorialModeManager && typeof window.TutorialModeManager.showPenaltySpotlight === 'function' && playersToDeduct.length > 0) {
        window.TutorialModeManager.showPenaltySpotlight(playersToDeduct, effectiveTargetingMode, gameState);
    }

    // 2. 執行扣除
    playersToDeduct.forEach(player => {
        if (angelProtectedSet.has(player.id)) {
            appLogger.log(`⛨【天使守護】${player.name} 受到天使守護，免於本次處決！`);
            return;
        }
        if (protectedSet.has(player.id)) {
            appLogger.log(`⛨【受詛者保護】${player.name} 受到受詛者護盾保護，免於本次處決！`);
            return;
        }
        if (player.type === '時魔') {
            // 檢查是否為「幼體」 (只有幼體有護盾)
            const isYoungDemonFlag = (typeof isYoungTimeDemon === 'function')
                ? isYoungTimeDemon(player)
                : (typeof player.roleCard === 'string' && player.roleCard.includes('幼'));

            // 【幼體防禦】：若是幼體、未用過盾、且 MP 足夠且未被封鎖，則擋下傷害
            if (!gameState.abilityMarker && isYoungDemonFlag && !player.shieldUsed && player.mana >= 3) {
                const spent = player.mana;
                player.shieldUsed = true;
                player.mana = 0;
                appLogger.log(`⛨【幼體防禦】${player.name} 耗用所有 ${spent} MP，抵擋本次攻擊。`);
                return; // 成功抵擋，不扣齒局
            }

            // 若已進化 (非幼體) 或 MP 不足，直接扣齒局
            player.gearCards--;
            _reviewPenalizedIds.push(player.id);
            
            appLogger.log(`【時魔】${player.name} (${effectiveModeText}) 扣除 1 齒局 (剩餘: ${player.gearCards})。`);

        } else if (player.type === '受詛者') {
            handleDiceDeduction(player); // 護盾或齒輪必有其一被扣（護盾 -2，或破盾扣 1 齒）
            _reviewPenalizedIds.push(player.id);
        } else if (player.type === '時之惡') {
            // 時之惡無護盾，任何情況受罰一律改扣 2 MP（最低扣至 0，不扣 GP）
            const oldMp = Math.max(0, player.mana || 0);
            player.mana = Math.max(0, oldMp - 2);
            _reviewPenalizedIds.push(player.id);
            appLogger.log(`【時之惡】${player.name} (${effectiveModeText}) 受罰改扣 2 MP（剩餘 MP: ${player.mana}，不扣 GP）。`);
        } else if (player.type === '天使') {
            // 天使一般受罰改為扣除 1 MP（最低至 0，永不因一般受罰扣 GP）
            const oldMp = Math.max(0, player.mana || 0);
            player.mana = Math.max(0, oldMp - 1);
            if (oldMp > 0) {
                appLogger.log(`【天使】${player.name} (${effectiveModeText}) 一般受罰改扣 1 MP (剩餘 MP: ${player.mana}，GP 不扣)。`);
            } else {
                appLogger.log(`【天使】${player.name} (${effectiveModeText}) 一般受罰時 MP 已為 0（不扣 GP）。`);
            }
        }
    });

    // M3-1：階段 5 執行完畢，回填本回合能力紀錄的 penalizedAfter／evaded，
    // 並統計被時惡吞噬（人類在 10/11/12 且被扣）。幼體防禦擋下者未進
    // _reviewPenalizedIds；受詛者保護重入時靠 lastPenaltyTurnKey 去重。
    if (typeof window !== 'undefined' && window.ReviewStats) {
        window.ReviewStats.recordPenaltyOutcome(gameState, _reviewBefore, _reviewPenalizedIds);
    }

    // 階段 5 結束：時之惡若本回合因牽引吞噬站上鐘面，處決完成後立即離開鐘面（小時卡保留於鐘面）
    // 同步寫入純視覺駐留欄位 sinPullVisualPosition（僅供 ModernBoard 繪製結算畫面，核心邏輯禁讀）
    if (sinPlayer && typeof sinPlayer.currentClockPosition === 'number') {
        const leftPos = sinPlayer.currentClockPosition;
        gameState.sinPullVisualPosition = leftPos;
        sinPlayer.currentClockPosition = null;
        appLogger.log(`◆【時之惡】階段 5 處決完畢，離開鐘面刻度 ${leftPos}（小時卡保留於鐘面）。`);
    }
    gameState.sinPullCostThisTurn = 0;

    // 清除天使守護與受詛者保護回合暫存旗標
    gameState.waitingAngelProtectChoice = false;
    gameState.waitingAngelProtectPlayerId = null;
    gameState.angelProtectTargets = null;
    gameState.angelProtectedIds = null;
    gameState.angelProtectResolved = false;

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

            // 清除歸屬該被吞噬玩家的專屬待決狀態，避免殘留旗標造成核心與 UI 判定分歧
            if (typeof clearPendingPromptsForPlayer === 'function') {
                clearPendingPromptsForPlayer(gameState, player.id);
            } else if (typeof window !== 'undefined' && typeof window.clearPendingPromptsForPlayer === 'function') {
                window.clearPendingPromptsForPlayer(gameState, player.id);
            }

            // 標記本局有時魔被吞噬 (影響時之惡懲罰判定) 與本回合發生吞噬事件
            gameState.turnHadEjection = true;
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
    // 重製規則：移除「吞噬時之惡」時魔特殊勝利，僅保留「場上時魔全滅」時之惡陣營勝利。
    if (currentMode === '3P') {
        if (aliveTimeDemons.length === 0) {
            appLogger.log('✦ 遊戲結束：所有時魔皆被吞噬，依累積積分判定最終結果。');
            recordGameVictory(gameState, {
                type: 'score',
                reason: 'all_time_demons_ejected'
            });
        }
    } else if (aliveTimeDemons.length === 0) {
        if (sinAlive) {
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
		(shouldCollectHourCards || ((typeof isYoungTimeDemon === 'function')
		    ? isYoungTimeDemon(p)
		    : (typeof p.roleCard === 'string' && p.roleCard.includes('幼'))))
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

    // 回合結束前檢核時針「頂牌置換」換上的珍貴卡（若受詛者未移離該格則於回合結束時鎖定）
    if (typeof resolveDeferredPreciousLocks === 'function') {
        resolveDeferredPreciousLocks(gameState);
    }

    // 階段 5.5：天使「飛翔」（本回合分鐘卡最後一名，於階段 5 處決後、回合結束前發動）
    if (gameState.gameMode === '5P_ANGEL' && gameState.angelLastPlaceThisTurn && !gameState.angelFlightResolved) {
        const angelPlayer = (gameState.players || []).find(p => p.type === '天使' && !p.isEjected);
        const flightTargets = (angelPlayer && typeof getAngelFlightTargets === 'function')
            ? getAngelFlightTargets(gameState, angelPlayer)
            : [];

        if (flightTargets.length > 0) {
            const humanId = (typeof getEffectiveHumanPlayerId === 'function')
                ? getEffectiveHumanPlayerId()
                : (typeof HUMAN_PLAYER_ID !== 'undefined' ? HUMAN_PLAYER_ID : 'SM_1');
            const serverHumanIds = Array.isArray(gameState.__serverHumanSeatIds) ? gameState.__serverHumanSeatIds : null;
            const isAngelHuman = Boolean(
                angelPlayer &&
                (angelPlayer.isHuman || (serverHumanIds ? serverHumanIds.includes(angelPlayer.id) : angelPlayer.id === humanId))
            );

            if (isAngelHuman) {
                gameState.waitingAngelFlightChoice = true;
                gameState.waitingAngelFlightPlayerId = angelPlayer.id;
                gameState.angelFlightTargets = flightTargets;
                appLogger.log(`✦【天使飛翔觸發】${angelPlayer.name} 本回合為最後一名，可選擇移動目標（${flightTargets.map(t => `${t.position}號/${t.cost}MP`).join('、')}），等待玩家決定。`);
                if (typeof updateUI === 'function') updateUI(gameState);
                return;
            } else {
                let chosenPos = null;
                if (typeof chooseAngelFlightTargetAI === 'function') {
                    chosenPos = chooseAngelFlightTargetAI(gameState, angelPlayer, flightTargets);
                } else {
                    // 預設 AI 策略：優先飛向有隊友站立的格子，否則飛向較低刻度
                    const allyPositions = new Set(
                        (gameState.players || [])
                            .filter(p => !p.isEjected && (p.type === '時魔' || p.type === '受詛者') && typeof p.currentClockPosition === 'number')
                            .map(p => p.currentClockPosition)
                    );
                    const allyMatch = flightTargets.find(t => allyPositions.has(t.position));
                    chosenPos = allyMatch ? allyMatch.position : flightTargets[0].position;
                }
                if (typeof chosenPos === 'number' && typeof activateAngelFlight === 'function') {
                    activateAngelFlight(gameState, angelPlayer.id, chosenPos);
                }
            }
        }
    }

    gameState.waitingAngelFlightChoice = false;
    gameState.waitingAngelFlightPlayerId = null;
    gameState.angelFlightTargets = null;
    gameState.angelFlightResolved = false;
    gameState.angelLastPlaceThisTurn = false;

    moveRoundMarker(gameState);
}

// 處理人類天使「飛翔」的目標選擇結果
function handleHumanAngelFlightChoice(gameState, targetPosOrSkip) {
    if (gameState && gameState.isOnlineMatch && typeof window !== 'undefined' && window.OnlineLobbyClient && typeof window.OnlineLobbyClient.sendAction === 'function') {
        window.OnlineLobbyClient.sendAction({ type: 'USE_ABILITY', ability: 'ANGEL_FLIGHT', targetPos: targetPosOrSkip });
        return;
    }
    if (!gameState || !gameState.waitingAngelFlightChoice) return;
    const angelPlayer = (gameState.players || []).find(p => p.type === '天使' && !p.isEjected);

    if (targetPosOrSkip && targetPosOrSkip !== 'skip' && angelPlayer && typeof activateAngelFlight === 'function') {
        activateAngelFlight(gameState, angelPlayer.id, Number(targetPosOrSkip));
    } else {
        appLogger.log('【天使】選擇本回合不發動飛翔。');
    }

    gameState.waitingAngelFlightChoice = false;
    gameState.waitingAngelFlightPlayerId = null;
    gameState.angelFlightTargets = null;
    gameState.angelFlightResolved = true;
    gameState.angelLastPlaceThisTurn = false;
    moveRoundMarker(gameState);
    if (typeof updateUI === 'function') updateUI(gameState);
}

if (typeof window !== 'undefined') {
    window.handleHumanAngelFlightChoice = handleHumanAngelFlightChoice;
}

