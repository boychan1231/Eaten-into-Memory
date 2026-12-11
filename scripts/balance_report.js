import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

function readProjectFile(relPath) {
    return fs.readFileSync(path.join(PROJECT_ROOT, relPath), 'utf8');
}

function parseArgs(argv) {
    const opts = {
        games: 50,
        seed: 20261121,
        modes: ['5P', '5P_ANGEL', '4P', '3P', 'PURE_3P', 'PURE_4P', 'PURE_5P'],
        abilities: true,
        difficulty: 'normal'
    };
    for (const arg of argv) {
        if (arg.startsWith('--games=')) {
            const n = Number(arg.slice('--games='.length));
            if (Number.isFinite(n) && n > 0) opts.games = Math.floor(n);
        } else if (arg.startsWith('--seed=')) {
            const s = Number(arg.slice('--seed='.length));
            if (Number.isFinite(s)) opts.seed = s >>> 0;
        } else if (arg.startsWith('--mode=')) {
            opts.modes = arg.slice('--mode='.length).split(',').map(s => s.trim()).filter(Boolean);
        } else if (arg.startsWith('--abilities=')) {
            opts.abilities = arg.slice('--abilities='.length) !== 'false';
        } else if (arg.startsWith('--difficulty=')) {
            opts.difficulty = arg.slice('--difficulty='.length);
        }
    }
    return opts;
}

function getScoreWinnerIds(gameState) {
    if (!gameState || !Array.isArray(gameState.players) || gameState.players.length === 0) return [];
    const maxScore = Math.max(...gameState.players.map(player => Number(player.score) || 0));
    let candidates = gameState.players.filter(player => (Number(player.score) || 0) === maxScore);
    const isPure = typeof gameState.gameMode === 'string' && gameState.gameMode.startsWith('PURE');
    if (isPure && candidates.length > 1) {
        const minEjections = Math.min(...candidates.map(player => Number(player.ejectionCount) || 0));
        candidates = candidates.filter(player => (Number(player.ejectionCount) || 0) === minEjections);
        const bestRound = Math.max(...candidates.map(player => Number(player.bestRoundGear) || 0));
        candidates = candidates.filter(player => (Number(player.bestRoundGear) || 0) === bestRound);
    }
    return candidates.map(player => player.id);
}

export function resolveMatchOutcome(gameState) {
    const players = Array.isArray(gameState?.players) ? gameState.players : [];
    const validIds = new Set(players.map(player => player.id));
    const victoryType = gameState?.victoryType || 'score';
    const winReason = gameState?.winReason || (String(gameState?.gameMode || '').startsWith('PURE') ? 'pure_final_score' : 'final_score');
    let winnerIds = Array.isArray(gameState?.winners)
        ? gameState.winners.map(winner => (typeof winner === 'string' ? winner : winner?.id)).filter(id => validIds.has(id))
        : [];

    if (winnerIds.length === 0 && victoryType === 'faction' && gameState?.victoryTeam) {
        winnerIds = players.filter(player => player.type === gameState.victoryTeam).map(player => player.id);
    }
    if (winnerIds.length === 0) winnerIds = getScoreWinnerIds(gameState);

    const isTie = victoryType === 'score' && winnerIds.length > 1;
    let winTag = '一般積分勝利';
    if (winReason === 'sin_ejected' || winReason === 'sin_hunger_ejected') {
        winTag = '時魔陣營勝利';
    } else if (winReason === 'all_time_demons_ejected' && gameState?.victoryTeam === '時之惡') {
        winTag = '時之惡陣營勝利';
    } else if (winReason === 'all_time_demons_ejected' && gameState?.gameMode === '3P') {
        winTag = '3P 全員被吞噬後積分判定';
    } else if (winReason === 'simultaneous_elimination') {
        winTag = '雙方同時被吞噬後積分判定';
    } else if (winReason === 'pure_final_score') {
        winTag = isTie ? '純競標積分平手' : '純競標積分勝利';
    } else if (isTie) {
        winTag = '一般積分平手';
    }

    return {
        winnerIds,
        victoryType,
        winReason,
        victoryTeam: gameState?.victoryTeam || null,
        isTie,
        winTag
    };
}


// =========================================================
// Stage 11：AI 多種子行為分析與統計
// =========================================================
export function createBehaviorMetrics() {
    return {
        minute: {}, hour: {}, abilities: {},
        totals: { minuteDecisions: 0, hourDecisions: 0, abilityUses: 0, abilityMpSpent: 0 }
    };
}

function behaviorRoleKey(player) {
    return player ? String(player.type || 'unknown') + (player.roleCard ? '/' + player.roleCard : '') : 'unknown';
}

export function recordBehaviorDecision(metrics, kind, player, details = {}) {
    if (!metrics || !['minute', 'hour'].includes(kind) || !player) return;
    const section = metrics[kind];
    const key = behaviorRoleKey(player);
    if (!section[key]) section[key] = { decisions: 0, valueTotal: 0, valueCount: 0, valueCounts: {}, candidateValueTotal: 0, candidateValueCount: 0, candidateValueCounts: {}, contextCounts: {}, doubleSelections: 0, swappedSelections: 0 };
    const rec = section[key];
    rec.decisions++;
    const values = Array.isArray(details.values)
        ? details.values.filter(value => Number.isFinite(value))
        : (Number.isFinite(details.value) ? [details.value] : []);
    for (const value of values) {
        rec.valueTotal += value;
        rec.valueCount++;
        rec.valueCounts[value] = (rec.valueCounts[value] || 0) + 1;
    }
    const candidateValues = Array.isArray(details.candidateValues) ? details.candidateValues.filter(value => Number.isFinite(value)) : [];
    for (const value of candidateValues) {
        rec.candidateValueTotal += value;
        rec.candidateValueCount++;
        rec.candidateValueCounts[value] = (rec.candidateValueCounts[value] || 0) + 1;
    }
    for (const tag of (Array.isArray(details.contextTags) ? details.contextTags : [])) {
        rec.contextCounts[tag] = (rec.contextCounts[tag] || 0) + 1;
    }
    if (details.doubleSelection) rec.doubleSelections++;
    if (details.swappedSelection) rec.swappedSelections++;
    metrics.totals[kind === 'minute' ? 'minuteDecisions' : 'hourDecisions']++;
}

export function recordBehaviorAbility(metrics, ability, player, mpSpent = 0) {
    if (!metrics || !ability || !player) return;
    const key = String(ability) + ' | ' + behaviorRoleKey(player);
    if (!metrics.abilities[key]) metrics.abilities[key] = { uses: 0, mpSpent: 0 };
    metrics.abilities[key].uses++;
    const spent = Number.isFinite(mpSpent) ? Math.max(0, mpSpent) : 0;
    metrics.abilities[key].mpSpent += spent;
    metrics.totals.abilityUses++;
    metrics.totals.abilityMpSpent += spent;
}

export function mergeBehaviorMetrics(target, source) {
    if (!target || !source) return target;
    for (const sectionName of ['minute', 'hour']) {
        for (const [key, incoming] of Object.entries(source[sectionName] || {})) {
            if (!target[sectionName][key]) {
                target[sectionName][key] = { decisions: 0, valueTotal: 0, valueCount: 0, valueCounts: {}, candidateValueTotal: 0, candidateValueCount: 0, candidateValueCounts: {}, contextCounts: {}, doubleSelections: 0, swappedSelections: 0 };
            }
            const current = target[sectionName][key];
            for (const field of ['decisions', 'valueTotal', 'valueCount', 'candidateValueTotal', 'candidateValueCount', 'doubleSelections', 'swappedSelections']) {
                current[field] += Number(incoming[field]) || 0;
            }
            for (const field of ['valueCounts', 'candidateValueCounts', 'contextCounts']) {
                for (const [name, count] of Object.entries(incoming[field] || {})) {
                    current[field][name] = (current[field][name] || 0) + count;
                }
            }
        }
    }
    for (const [key, incoming] of Object.entries(source.abilities || {})) {
        if (!target.abilities[key]) target.abilities[key] = { uses: 0, mpSpent: 0 };
        target.abilities[key].uses += Number(incoming.uses) || 0;
        target.abilities[key].mpSpent += Number(incoming.mpSpent) || 0;
    }
    for (const field of Object.keys(target.totals)) {
        target.totals[field] += Number(source.totals?.[field]) || 0;
    }
    return target;
}

export function formatBehaviorReport(mode, metrics) {
    const lines = [
        'AI 行為統計｜' + mode + '｜分鐘決策 ' + metrics.totals.minuteDecisions + ' 次｜小時挑牌 ' + metrics.totals.hourDecisions + ' 次｜異能發動 ' + metrics.totals.abilityUses + ' 次｜異能消耗 ' + metrics.totals.abilityMpSpent + ' MP'
    ];
    for (const [key, rec] of Object.entries(metrics.minute)) {
        const avg = rec.valueCount ? (rec.valueTotal / rec.valueCount).toFixed(2) + '（' + rec.valueCount + ' 張已決定出牌）' : '無單張出牌樣本';
        const candidateAvg = rec.candidateValueCount ? (rec.candidateValueTotal / rec.candidateValueCount).toFixed(2) : '—';
        const contexts = Object.entries(rec.contextCounts).map(([tag, count]) => tag + ':' + count).join(', ') || '無標記情境';
        lines.push('  分鐘｜' + key + '：' + rec.decisions + ' 次，平均實際出牌值 ' + avg + '；秒針雙選 ' + rec.doubleSelections + ' 次（候選牌平均 ' + candidateAvg + '）；換牌 ' + rec.swappedSelections + ' 次；情境 ' + contexts);
    }
    for (const [key, rec] of Object.entries(metrics.hour)) {
        const avg = rec.valueCount ? (rec.valueTotal / rec.valueCount).toFixed(2) : '—';
        const contexts = Object.entries(rec.contextCounts).map(([tag, count]) => tag + ':' + count).join(', ') || '無標記情境';
        lines.push('  小時｜' + key + '：' + rec.decisions + ' 次，平均挑牌 ' + avg + '；情境 ' + contexts);
    }
    for (const [key, rec] of Object.entries(metrics.abilities)) {
        lines.push('  異能｜' + key + '：' + rec.uses + ' 次，合計消耗 ' + rec.mpSpent + ' MP');
    }
    return lines.join('\n');
}

function getMinuteContextTags(player, gameState) {
    const tags = [];
    const drawn = Array.isArray(gameState?.currentDrawnHourCards) ? gameState.currentDrawnHourCards : [];
    const nums = drawn.map(card => card?.number).filter(Number.isFinite);
    const pos = player?.currentClockPosition;
    const others = (gameState?.players || []).filter(p => p.id !== player.id && !p.isEjected && Number.isFinite(p.currentClockPosition));
    const maxOther = others.length ? Math.max(...others.map(p => p.currentClockPosition)) : null;
    const minDrawn = nums.length ? Math.min(...nums) : null;
    const maxDrawn = nums.length ? Math.max(...nums) : null;
    if (gameState?.gameMode === '3P' && nums.length && maxOther !== null && nums.every(value => value > maxOther) && (pos === null || pos === undefined || pos < minDrawn)) tags.push('poisonTrap');
    if (Number.isFinite(pos) && minDrawn !== null && minDrawn < pos && (pos >= 9 || (maxOther !== null && pos >= maxOther))) tags.push('dangerEscapeOpportunity');
    if (Number.isFinite(pos) && pos <= 4 && maxOther !== null && maxOther > pos && maxDrawn >= 7) tags.push('safeStall');
    if (minDrawn !== null && minDrawn <= 3) tags.push('lowHourOpportunity');
    return tags;
}

function getHourContextTags(player, gameState, candidates) {
    const tags = [];
    const pos = player?.currentClockPosition;
    const alive = (gameState?.players || []).filter(p => !p.isEjected && Number.isFinite(p.currentClockPosition));
    const maxPos = alive.length ? Math.max(...alive.map(p => p.currentClockPosition)) : null;
    if (Number.isFinite(pos) && pos === maxPos) tags.push('highestPosition');
    if (gameState?.sinTargetingMode === 'sin') tags.push('sinTargeting');
    if (Number.isFinite(pos) && candidates.some(card => Number.isFinite(card?.number) && card.number < pos)) tags.push('lowerEscapeCardAvailable');
    if (candidates.some(card => card?.isPrecious)) tags.push('preciousAvailable');
    return tags;
}

export function installBehaviorInstrumentation(ctx, metrics) {
    const wrap = (name, handler) => {
        const original = ctx[name];
        if (typeof original !== 'function') return;
        ctx[name] = function (...args) { return handler(original, args, this); };
    };

    wrap('makeAIChoice', (original, args, receiver) => {
        const player = args[0], gameState = args[1];
        const beforeMana = Number(player?.mana) || 0;
        const result = original.apply(receiver, args);
        const simulatedHumanId = typeof ctx.getEffectiveHumanPlayerId === 'function' ? ctx.getEffectiveHumanPlayerId() : null;
        if (player && result && player.id !== simulatedHumanId) {
            const doubleSelection = result.type === 'seconds_pending';
            const values = doubleSelection ? [] : [result.value];
            const candidateValues = doubleSelection ? (result.options || []).map(card => card?.value) : [];
            const afterMana = Number(player.mana) || 0;
            const swappedSelection = result.isSecondHandSwapped === true;
            recordBehaviorDecision(metrics, 'minute', player, {
                values, candidateValues, contextTags: getMinuteContextTags(player, gameState),
                doubleSelection, swappedSelection
            });
            if (doubleSelection) recordBehaviorAbility(metrics, 'secondHandDouble', player, beforeMana - afterMana);
            if (swappedSelection) recordBehaviorAbility(metrics, 'secondHandSwap', player, beforeMana - afterMana);
        }
        return result;
    });

    wrap('chooseHourCardForAI', (original, args, receiver) => {
        const gameState = args[0], player = args[1], candidates = args[2] || [];
        const candidateSnapshot = Array.isArray(candidates) ? candidates.slice() : [];
        const result = original.apply(receiver, args);
        const simulatedHumanId = typeof ctx.getEffectiveHumanPlayerId === 'function' ? ctx.getEffectiveHumanPlayerId() : null;
        if (player && result && player.id !== simulatedHumanId) recordBehaviorDecision(metrics, 'hour', player, {
            value: result.number, contextTags: getHourContextTags(player, gameState, candidateSnapshot)
        });
        return result;
    });

    wrap('hourHandPreMinuteAI', (original, args, receiver) => {
        const gameState = args[0];
        const before = (gameState?.players || [])
            .filter(p => !p.isEjected && (p.roleCard === '時針' || (p.type === '天使' && p.angelAwakening === '時針')))
            .map(p => ({
                player: p,
                moves: Number(p.hourHandMoveCount) || 0,
                swapUsed: Boolean(p.hourHandSwapUsed),
                mana: Number(p.mana) || 0
            }));
        const result = original.apply(receiver, args);
        for (const item of before) {
            const totalSpent = Math.max(0, item.mana - (Number(item.player.mana) || 0));
            const didSwap = !item.swapUsed && Boolean(item.player.hourHandSwapUsed);
            if (didSwap) {
                recordBehaviorAbility(metrics, 'hourHandSwapTop', item.player, totalSpent);
                continue;
            }
            const used = Math.max(0, (Number(item.player.hourHandMoveCount) || 0) - item.moves);
            for (let i = 0; i < used; i++) {
                const useCost = used === 1 ? totalSpent : (i === 0 ? Math.min(1, totalSpent) : Math.max(0, totalSpent - 1));
                recordBehaviorAbility(metrics, 'hourHandMove', item.player, useCost);
            }
        }
        return result;
    });

    wrap('cursedPreMinuteAI', (original, args, receiver) => {
        const gameState = args[0];
        const before = (gameState?.players || []).filter(p => p.type === '受詛者' && !p.isEjected)
            .map(p => ({ player: p, shield: Number(p.d6Die) || 0, mana: Number(p.mana) || 0 }));
        const result = original.apply(receiver, args);
        for (const item of before) {
            if ((Number(item.player.d6Die) || 0) > item.shield) recordBehaviorAbility(metrics, 'cursedShield', item.player, item.mana - (Number(item.player.mana) || 0));
        }
        return result;
    });

    wrap('activateSinSealAI', (original, args, receiver) => {
        const gameState = args[0];
        const sin = (gameState?.players || []).find(p => p.type === '時之惡' && !p.isEjected);
        const beforeMana = Number(sin?.mana) || 0;
        const beforeSeal = Boolean(gameState?.abilityMarker);
        const result = original.apply(receiver, args);
        if (sin && !beforeSeal && gameState?.abilityMarker) recordBehaviorAbility(metrics, 'sinSeal', sin, beforeMana - (Number(sin.mana) || 0));
        return result;
    });

    wrap('activateSinTargetingAbility', (original, args, receiver) => {
        const gameState = args[0];
        const sin = (gameState?.players || []).find(p => p.type === '時之惡' && !p.isEjected);
        const beforeMana = Number(sin?.mana) || 0;
        const result = original.apply(receiver, args);
        if (sin && gameState?.sinTargetingMode === 'sin' && (Number(sin.mana) || 0) < beforeMana) recordBehaviorAbility(metrics, 'sinPull', sin, beforeMana - (Number(sin.mana) || 0));
        return result;
    });

    wrap('minuteHandPostHourAI', (original, args, receiver) => {
        const gameState = args[0];
        const before = (gameState?.players || []).filter(p => p.roleCard === '分針' && !p.isEjected)
            .map(p => ({ player: p, pos: p.currentClockPosition, mana: Number(p.mana) || 0 }));
        const result = original.apply(receiver, args);
        for (const item of before) {
            if (item.player.currentClockPosition !== item.pos) recordBehaviorAbility(metrics, 'minuteHandMove', item.player, item.mana - (Number(item.player.mana) || 0));
        }
        return result;
    });

    wrap('executeAngelProtect', (original, args, receiver) => {
        const angel = args[1];
        const beforeMana = Number(angel?.mana) || 0;
        const result = original.apply(receiver, args);
        if (result && angel) {
            recordBehaviorAbility(metrics, 'angelGuardian', angel, Math.max(0, beforeMana - (Number(angel.mana) || 0)));
        }
        return result;
    });

    wrap('activateAngelFlight', (original, args, receiver) => {
        const gameState = args[0], playerId = args[1];
        const angel = (gameState?.players || []).find(p => p && p.id === playerId);
        const beforeMana = Number(angel?.mana) || 0;
        const result = original.apply(receiver, args);
        if (result && angel) {
            recordBehaviorAbility(metrics, 'angelFlight', angel, Math.max(0, beforeMana - (Number(angel.mana) || 0)));
        }
        return result;
    });

    wrap('chooseAngelSecretBidAI', (original, args, receiver) => {
        const angel = args[1];
        const result = original.apply(receiver, args);
        if (result && angel) {
            recordBehaviorAbility(metrics, 'angelSecretBid', angel, 1);
        }
        return result;
    });
}

function runSingleMatch({ mode, seed, enableAbilities, aiDifficulty, humanId, threePRole }) {
    const timerQueue = [];
    let nextTimerId = 1;
    const fakeSetTimeout = (fn) => {
        const id = nextTimerId++;
        timerQueue.push({ id, fn });
        return id;
    };
    const fakeClearTimeout = (id) => {
        const pos = timerQueue.findIndex(t => t.id === id);
        if (pos >= 0) timerQueue.splice(pos, 1);
    };
    const flushTimers = (maxFlush = 300) => {
        let count = 0;
        while (timerQueue.length > 0) {
            if (count++ >= maxFlush) {
                throw new Error(`計時器迴圈上限超出 (mode=${mode}, seed=${seed})`);
            }
            timerQueue.shift().fn();
        }
    };

    const windowMock = {
        appLogger: { log: () => {}, warn: () => {}, error: () => {} },
        AutoNextRoundTimer: { start: () => {}, stop: () => {}, pause: () => {}, resume: () => {} },
        updateUI: () => {},
        renderGameOverPanel: () => {}
    };
    windowMock.window = windowMock;

    const documentMock = {
        getElementById: () => ({ disabled: false, textContent: '', classList: { add: () => {}, remove: () => {} }, style: {} }),
        querySelector: () => null,
        querySelectorAll: () => []
    };

    const ctx = {
        window: windowMock,
        document: documentMock,
        console: { log: () => {}, warn: () => {}, error: console.error },
        setTimeout: fakeSetTimeout,
        clearTimeout: fakeClearTimeout,
        appLogger: windowMock.appLogger,
        updateUI: () => {},
        renderGameOverPanel: () => {}
    };
    vm.createContext(ctx);
    for (const rel of ['js/core/config.js', 'js/core/logger.js', 'js/core/abilities.js', 'js/core/game_setup.js', 'js/core/ai_engine.js', 'js/core/penalty.js', 'js/core/game.js']) {
        vm.runInContext(readProjectFile(rel), ctx);
    }

    ctx.setRandomSeed(seed);
    ctx.GAME_CONFIG.gameMode = mode;
    ctx.GAME_CONFIG.enableAbilities = enableAbilities;
    ctx.GAME_CONFIG.aiDifficulty = aiDifficulty;
    ctx.GAME_CONFIG.threePStartingRole = threePRole;
    ctx.GAME_CONFIG.testMode = false;
    ctx.GAME_CONFIG.tutorialMode = false;
    if (typeof ctx.setHumanPlayerId === 'function') {
        ctx.setHumanPlayerId(humanId);
    }

    const behaviorMetrics = createBehaviorMetrics();
    if (!mode.startsWith('PURE')) installBehaviorInstrumentation(ctx, behaviorMetrics);
    const gs = ctx.initializeGame(mode);
    let steps = 0;
    const maxSteps = 450;

    while (!gs.gameEnded && steps < maxSteps) {
        steps++;
        flushTimers();
        if (gs.gameEnded) break;

        const effectiveHumanId = typeof ctx.getEffectiveHumanPlayerId === 'function' ? ctx.getEffectiveHumanPlayerId() : humanId;
        const human = gs.players.find(p => p.id === effectiveHumanId) || gs.players[0];

        if (gs.waitingSinPreRoundDiscard) {
            ctx.handleHumanSinPreRoundDiscard(gs, 'max');
        } else if (gs.waitingSecondHandFinalChoice && Array.isArray(gs.secondHandPendingCards) && gs.secondHandPendingCards.length > 0) {
            ctx.handleHumanSecondHandFinalChoice(gs, gs.secondHandPendingCards[0].value);
        } else if (gs.currentRoundAIChoices !== null) {
            let chosenVal = human.hand[0].value;
            const aiFn = ctx.makeAIChoice;
            if (typeof aiFn === 'function') {
                const humanCopy = { ...human, hand: [...human.hand] };
                const picked = aiFn(humanCopy, gs);
                if (picked && typeof picked.value === 'number' && human.hand.some(c => c.value === picked.value)) {
                    chosenVal = picked.value;
                }
            }
            ctx.handleHumanChoice(gs, chosenVal);
        } else if (gs.waitingHourChoice) {
            let pickIdx = 0;
            const hourAiFn = ctx.chooseHourCardForAI;
            if (typeof hourAiFn === 'function' && Array.isArray(gs.currentDrawnHourCards) && gs.currentDrawnHourCards.length > 0) {
                const copy = [...gs.currentDrawnHourCards];
                const picked = hourAiFn(gs, human, copy);
                const foundIdx = gs.currentDrawnHourCards.indexOf(picked);
                if (foundIdx >= 0) pickIdx = foundIdx;
            }
            ctx.handleHumanHourCardChoice(gs, pickIdx);
        } else if (gs.waitingMinuteHandChoice) {
            ctx.handleHumanAbilityChoice(gs, 'skip');
        } else if (gs.waitingAngelProtectChoice) {
            const firstTarget = Array.isArray(gs.angelProtectTargets) && gs.angelProtectTargets[0];
            const shouldProtect = firstTarget && human && (human.gearCards || 0) >= 1 && (human.mana || 0) >= 1;
            ctx.handleHumanAngelProtectChoice(gs, shouldProtect ? firstTarget.id : 'skip');
        } else if (gs.waitingAngelFlightChoice) {
            const firstTarget = Array.isArray(gs.angelFlightTargets) && gs.angelFlightTargets[0];
            ctx.handleHumanAngelFlightChoice(gs, firstTarget ? firstTarget.position : 'skip');
        } else if (gs.waitingCursedProtectChoice) {
            const firstTarget = Array.isArray(gs.cursedProtectTargets) && gs.cursedProtectTargets[0];
            const shouldProtect = firstTarget && human && typeof human.d6Die === 'number' && human.d6Die >= 3;
            ctx.handleHumanCursedProtectChoice(gs, shouldProtect ? firstTarget.id : 'skip');
        } else {
            ctx.startRound(gs);
        }

        flushTimers();
    }

    if (!gs.gameEnded) {
        const flags = {
            gameRound: gs.gameRound,
            roundMarker: gs.roundMarker,
            waitingHourChoice: gs.waitingHourChoice,
            waitingMinuteHandChoice: gs.waitingMinuteHandChoice,
            waitingAbilityChoice: gs.waitingAbilityChoice,
            waitingSecondHandFinalChoice: gs.waitingSecondHandFinalChoice,
            currentRoundAIChoices: gs.currentRoundAIChoices !== null,
            drawnLen: (gs.currentDrawnHourCards || []).length,
            pickOrderLen: (gs.hourPickOrder || []).length
        };
        throw new Error(`對局未於 ${maxSteps} 步內結束 (mode=${mode}, seed=${seed}, flags=${JSON.stringify(flags)})`);
    }

    return { gameState: gs, behaviorMetrics };
}

export function summarizeMode(mode, opts) {
    const stats = new Map();
    const victoryCounts = new Map();
    const factionWinCounts = new Map();
    let tieCount = 0;
    const behaviorTotals = createBehaviorMetrics();
    const rolePool5P = ['SM_1', 'SM_2', 'SM_3', 'sin', 'SCZ'];
    const rolePool5PAngel = ['SM_1', 'SM_2', 'ANGEL', 'sin', 'SCZ'];
    const rolePool4P = ['SM_1', 'SM_2', 'SM_3', 'sin'];
    const threePRoles = ['時針', '分針', '秒針'];

    for (let i = 0; i < opts.games; i++) {
        const matchSeed = (opts.seed + i * 7919 + mode.charCodeAt(0) * 131) >>> 0;
        const humanId = mode === '5P'
            ? rolePool5P[i % rolePool5P.length]
            : (mode === '5P_ANGEL'
                ? rolePool5PAngel[i % rolePool5PAngel.length]
                : (mode === '4P' ? rolePool4P[i % rolePool4P.length] : 'SM_1'));
        const threePRole = threePRoles[i % threePRoles.length];
        const match = runSingleMatch({
            mode,
            seed: matchSeed,
            enableAbilities: opts.abilities,
            aiDifficulty: opts.difficulty,
            humanId,
            threePRole
        });
        const gs = match.gameState;
        mergeBehaviorMetrics(behaviorTotals, match.behaviorMetrics);
        const outcome = resolveMatchOutcome(gs);
        const winnerIds = new Set(outcome.winnerIds);
        if (outcome.isTie) tieCount++;
        victoryCounts.set(outcome.winTag, (victoryCounts.get(outcome.winTag) || 0) + 1);
        if (outcome.victoryType === 'faction' && outcome.victoryTeam) {
            factionWinCounts.set(outcome.victoryTeam, (factionWinCounts.get(outcome.victoryTeam) || 0) + 1);
        }

        const ejectCountById = new Map();
        if (Array.isArray(gs.scoreHistory)) {
            for (const roundEntry of gs.scoreHistory) {
                if (!Array.isArray(roundEntry.players)) continue;
                for (const pEntry of roundEntry.players) {
                    if (pEntry.wasEjected) {
                        ejectCountById.set(pEntry.id, (ejectCountById.get(pEntry.id) || 0) + 1);
                    }
                }
            }
        }

        for (const p of gs.players) {
            const key = mode.startsWith('PURE')
                ? `${p.id} (${p.name})`
                : ((mode === '5P' || mode === '5P_ANGEL' || mode === '4P') ? `${p.id} (${p.type})` : (p.roleCard || p.id));
            if (!stats.has(key)) {
                stats.set(key, { key, games: 0, personalWins: 0, factionWins: 0, totalScore: 0, totalEjections: 0 });
            }
            const rec = stats.get(key);
            rec.games++;
            if (winnerIds.has(p.id)) {
                if (outcome.victoryType === 'faction') rec.factionWins++;
                else rec.personalWins++;
            }
            rec.totalScore += Number(p.score) || 0;
            rec.totalEjections += ejectCountById.get(p.id) || 0;
        }
    }

    console.log(`\n=== 模式：${mode}｜場次：${opts.games}｜異能：${opts.abilities ? '開' : '關'}｜難度：${opts.difficulty}｜種子：${opts.seed} ===`);
    console.log('角色 / 席位'.padEnd(22) + '出場數'.padStart(8) + '個人勝率'.padStart(10) + '陣營勝率'.padStart(10) + '平均總分'.padStart(12) + '場均被吞噬'.padStart(12));
    console.log('-'.repeat(74));
    for (const rec of [...stats.values()].sort((a, b) => (b.personalWins + b.factionWins) - (a.personalWins + a.factionWins))) {
        const personalRate = ((rec.personalWins / rec.games) * 100).toFixed(1) + '%';
        const factionRate = mode.startsWith('PURE') || mode === '3P'
            ? '—'
            : ((rec.factionWins / rec.games) * 100).toFixed(1) + '%';
        const avgScore = (rec.totalScore / rec.games).toFixed(2);
        const avgEject = (rec.totalEjections / rec.games).toFixed(2);
        console.log(rec.key.padEnd(22) + String(rec.games).padStart(8) + personalRate.padStart(10) + factionRate.padStart(10) + avgScore.padStart(12) + avgEject.padStart(12));
    }

    const winSummary = [...victoryCounts.entries()]
        .map(([key, value]) => `${key}: ${value} 場 (${((value / opts.games) * 100).toFixed(1)}%)`)
        .join(' | ');
    console.log(`勝利類型分佈：${winSummary}`);
    if (factionWinCounts.size > 0) {
        const factionSummary = [...factionWinCounts.entries()]
            .map(([team, value]) => `${team}：${value} 場 (${((value / opts.games) * 100).toFixed(1)}%)`)
            .join(' | ');
        console.log(`陣營勝率：${factionSummary}`);
    }
    console.log(`積分平手：${tieCount} 場 (${((tieCount / opts.games) * 100).toFixed(1)}%)`);
    console.log(`口徑備註：積分平手與陣營勝利會產生多名勝者，各席位勝率總和可能大於 100%（樣本數 N=${opts.games}）。`);
    if (!mode.startsWith('PURE')) console.log(formatBehaviorReport(mode, behaviorTotals));
    return { mode, games: opts.games, behaviorMetrics: behaviorTotals, roleStats: [...stats.values()] };
}

const opts = parseArgs(process.argv.slice(2));
const isDirectExecution = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;
if (isDirectExecution) {
    console.log('《蝕入記憶》(Eaten into Memory) 角色勝率與平衡性模擬報告');
    for (const mode of opts.modes) summarizeMode(mode, opts);
}
