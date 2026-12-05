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
        modes: ['5P', '4P', '3P', 'PURE_3P', 'PURE_4P', 'PURE_5P'],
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
            const aiFn = (mode === '3P') ? ctx.makeAIChoice3P : ctx.makeAIChoice;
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
            const hourAiFn = (mode === '3P') ? ctx.chooseHourCardForAI3P : ctx.chooseHourCardForAI;
            if (typeof hourAiFn === 'function' && Array.isArray(gs.currentDrawnHourCards) && gs.currentDrawnHourCards.length > 0) {
                const copy = [...gs.currentDrawnHourCards];
                const picked = hourAiFn(gs, human, copy);
                const foundIdx = gs.currentDrawnHourCards.indexOf(picked);
                if (foundIdx >= 0) pickIdx = foundIdx;
            }
            ctx.handleHumanHourCardChoice(gs, pickIdx);
        } else if (gs.waitingMinuteHandChoice) {
            ctx.handleHumanAbilityChoice(gs, 'skip');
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

    return gs;
}

function summarizeMode(mode, opts) {
    const stats = new Map();
    const victoryCounts = new Map();
    const factionWinCounts = new Map();
    let tieCount = 0;
    const rolePool5P = ['SM_1', 'SM_2', 'SM_3', 'sin', 'SCZ'];
    const rolePool4P = ['SM_1', 'SM_2', 'SM_3', 'sin'];
    const threePRoles = ['時針', '分針', '秒針'];

    for (let i = 0; i < opts.games; i++) {
        const matchSeed = (opts.seed + i * 7919 + mode.charCodeAt(0) * 131) >>> 0;
        const humanId = mode === '5P'
            ? rolePool5P[i % rolePool5P.length]
            : (mode === '4P' ? rolePool4P[i % rolePool4P.length] : 'SM_1');
        const threePRole = threePRoles[i % threePRoles.length];
        const gs = runSingleMatch({
            mode,
            seed: matchSeed,
            enableAbilities: opts.abilities,
            aiDifficulty: opts.difficulty,
            humanId,
            threePRole
        });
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
                : ((mode === '5P' || mode === '4P') ? `${p.id} (${p.type})` : (p.roleCard || p.id));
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
    console.log('角色 / 席位'.padEnd(22) + '個人勝率'.padStart(10) + '陣營勝率'.padStart(10) + '平均總分'.padStart(12) + '場均被吞噬'.padStart(12));
    console.log('-'.repeat(66));
    for (const rec of [...stats.values()].sort((a, b) => (b.personalWins + b.factionWins) - (a.personalWins + a.factionWins))) {
        const personalRate = ((rec.personalWins / rec.games) * 100).toFixed(1) + '%';
        const factionRate = mode.startsWith('PURE') || mode === '3P'
            ? '—'
            : ((rec.factionWins / rec.games) * 100).toFixed(1) + '%';
        const avgScore = (rec.totalScore / rec.games).toFixed(2);
        const avgEject = (rec.totalEjections / rec.games).toFixed(2);
        console.log(rec.key.padEnd(22) + personalRate.padStart(10) + factionRate.padStart(10) + avgScore.padStart(12) + avgEject.padStart(12));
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
}

const opts = parseArgs(process.argv.slice(2));
const isDirectExecution = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;
if (isDirectExecution) {
    console.log('《蝕入記憶》(Eaten into Memory) 角色勝率與平衡性模擬報告');
    for (const mode of opts.modes) summarizeMode(mode, opts);
}
