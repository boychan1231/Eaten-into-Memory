import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CORE_FILES = [
  'js/core/config.js',
  'js/core/logger.js',
  'js/core/abilities.js',
  'js/core/game_setup.js',
  'js/core/ai_engine.js',
  'js/core/penalty.js',
  'js/core/game.js',
];

const CORE_SCRIPTS = CORE_FILES.map((rel) => ({
  rel,
  script: new vm.Script(fs.readFileSync(path.join(ROOT_DIR, rel), 'utf-8'), { filename: rel }),
}));

export function normalizeGameMode(rawMode) {
  const m = String(rawMode || '5P').trim().toUpperCase();
  if (['5P', '5P_ANGEL', '4P', '3P', 'PURE_3P', 'PURE_4P', 'PURE_5P'].includes(m)) return m;
  return '5P';
}

/**
 * 《蝕入記憶》無頭權威規則引擎（每個多人房間獨立一個 vm 隔離沙盒）
 * 直接複用 js/core/ 全套 3P/4P/5P 規則、角色異能、幼體進化與 AI 補位
 */
export class HeadlessGameEngine {
  constructor({
    mode = '5P',
    enableAbilities = true,
    aiDifficulty = 'normal',
    seed = null,
    humanPlayers = [], // [{ controllerId, name }]
  } = {}) {
    this.mode = normalizeGameMode(mode);
    this.isPure = this.mode.startsWith('PURE');
    this.enableAbilities = this.isPure ? false : Boolean(enableAbilities);
    this.aiDifficulty = aiDifficulty === 'easy' ? 'easy' : 'normal';
    this.seed = Number.isInteger(seed) ? seed : (Date.now() & 0x7fffffff);

    this.matchId = `M_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
    this.stateVersion = 0;
    this.nextEventId = 1;
    this.lastEmittedEventId = 0;
    this._diffDepth = 0;
    this.isFaulted = false;
    this.faultError = null;

    this.timerQueue = [];
    this.nextTimerId = 1;
    this.eventBuffer = [];
    this.roundHistory = [];

    // 多人類狀態追蹤
    this.seatToController = new Map(); // seatId -> controllerId
    this.controllerToSeat = new Map(); // controllerId -> seatId
    this.humanSeatIds = new Set();

    // 暗拍階段暫存（支援多人類同步蓋牌）
    this.pendingMinuteSeatIds = new Set();
    this.submittedMinuteChoices = new Map(); // seatId -> choice entry
    this.aiMinuteChoices = [];
    this.pendingSecondHandSeatId = null;

    // 建立隔離沙盒並載入原汁原味 js/core/
    this.ctx = this._createSandbox();
    this._installMultiplayerHooks();

    // 套用開局設定
    if (typeof this.ctx.setRandomSeed === 'function') {
      this.ctx.setRandomSeed(this.seed);
    }
    this.ctx.GAME_CONFIG.gameMode = this.mode;
    this.ctx.GAME_CONFIG.enableAbilities = this.enableAbilities;
    this.ctx.GAME_CONFIG.aiDifficulty = this.aiDifficulty;
    this.ctx.GAME_CONFIG.testMode = false;
    this.ctx.GAME_CONFIG.tutorialMode = false;

    // 初始化牌局
    this.gs = this.ctx.initializeGame(this.mode);

    // 將真實人類玩家依序綁定至席位，缺位自動由原生 AI 控制
    const maxHumans = Math.min(humanPlayers.length, this.gs.players.length);
    for (let i = 0; i < maxHumans; i++) {
      const seat = this.gs.players[i];
      const hp = humanPlayers[i];
      seat.name = hp.name || seat.name;
      this.humanSeatIds.add(seat.id);
      this.seatToController.set(seat.id, hp.controllerId);
      this.controllerToSeat.set(hp.controllerId, seat.id);
    }

    if (maxHumans > 0 && typeof this.ctx.setHumanPlayerId === 'function') {
      this.ctx.setHumanPlayerId(this.gs.players[0].id);
    }

    // 啟動第 1 局第 1 回合
    this._runWithDiff(() => {
      this.ctx.startRound(this.gs);
      this._flushTimers();
    });
  }

  _createSandbox() {
    const fakeSetTimeout = (fn) => {
      const id = this.nextTimerId++;
      this.timerQueue.push({ id, fn });
      return id;
    };
    const fakeClearTimeout = (id) => {
      const idx = this.timerQueue.findIndex((t) => t.id === id);
      if (idx >= 0) this.timerQueue.splice(idx, 1);
    };

    const windowMock = {
      appLogger: { log: () => {}, warn: () => {}, error: () => {} },
      AutoNextRoundTimer: { start: () => {}, stop: () => {}, pause: () => {}, resume: () => {} },
      updateUI: () => {},
      renderGameOverPanel: () => {},
    };
    windowMock.window = windowMock;

    const documentMock = {
      getElementById: () => ({
        disabled: false,
        textContent: '',
        classList: { add: () => {}, remove: () => {} },
        style: {},
      }),
      querySelector: () => null,
      querySelectorAll: () => [],
    };

    const ctx = {
      window: windowMock,
      document: documentMock,
      console: { log: () => {}, warn: () => {}, error: console.error },
      setTimeout: fakeSetTimeout,
      clearTimeout: fakeClearTimeout,
      appLogger: windowMock.appLogger,
      updateUI: () => {},
      renderGameOverPanel: () => {},
    };

    vm.createContext(ctx);
    for (const src of CORE_SCRIPTS) {
      src.script.runInContext(ctx);
    }
    return ctx;
  }

  _installMultiplayerHooks() {
    const engine = this;
    const ctx = this.ctx;
    const origResolveMinute = ctx.resolveMinuteCardSelection;
    const origStartRound = ctx.startRound;

    // 1. 記錄新回合開始與翻出的小時卡
    ctx.startRound = function (gs) {
      gs.__serverHumanSeatIds = Array.from(engine.humanSeatIds);
      const prevRound = gs.gameRound;
      const prevMarker = gs.roundMarker;
      origStartRound(gs);
      if (Array.isArray(gs.currentDrawnHourCards) && gs.currentDrawnHourCards.length > 0) {
        engine._emitEvent({
          type: 'ROUND_STARTED',
          gameRound: gs.gameRound,
          roundMarker: gs.roundMarker,
          isNewGameRound: gs.gameRound !== prevRound || prevMarker === 1,
          drawnHourCards: gs.currentDrawnHourCards.map((c) => ({
            number: c.number,
            ageGroup: c.ageGroup,
            isPrecious: Boolean(c.isPrecious),
          })),
        });
      }
    };

    // 2. 多人類同步暗拍（含 5P_ANGEL 階段 1A 天使先公開明牌／暗標 → 階段 1B 其餘角色暗拍）
    ctx.processMinuteCardSelection = function (gs) {
      engine.pendingMinuteSeatIds.clear();
      engine.submittedMinuteChoices.clear();
      engine.aiMinuteChoices = [];
      engine.pendingSecondHandSeatId = null;
      gs.angelRevealedBid = null;
      gs.angelSecretBidThisTurn = false;
      gs.waitingAngelHumanBidFirst = false;

      const angelPlayer =
        gs.gameMode === '5P_ANGEL'
          ? gs.players.find((p) => p && p.type === '天使' && !p.isEjected && Array.isArray(p.hand) && p.hand.length > 0)
          : null;

      // 階段 1A：若人類扮演天使，先只等天使出牌（明標或秒針覺醒暗標），待天使提交後再開放階段 1B
      if (angelPlayer && engine.humanSeatIds.has(angelPlayer.id)) {
        gs.waitingAngelHumanBidFirst = true;
        engine.pendingMinuteSeatIds.add(angelPlayer.id);
        gs.phase = 'minute';
        gs.currentRoundAIChoices = [];
        return;
      }

      // 階段 1A：若 AI 扮演天使，先由 AI 天使出牌並決定明標／暗標
      if (angelPlayer && !engine.humanSeatIds.has(angelPlayer.id)) {
        const angelCard = ctx.makeAIChoice(angelPlayer, gs);
        if (angelCard) {
          const secretCost = ctx.GAME_DATA?.ABILITY_COSTS?.ANGEL_SECRET_BID || 1;
          const canSecret =
            angelPlayer.angelAwakening === '秒針' &&
            !gs.abilityMarker &&
            (angelPlayer.mana || 0) >= secretCost;
          const wantsSecret =
            canSecret &&
            typeof ctx.chooseAngelSecretBidAI === 'function' &&
            ctx.chooseAngelSecretBidAI(gs, angelPlayer, angelCard);
          if (wantsSecret) {
            angelPlayer.mana -= secretCost;
            gs.angelSecretBidThisTurn = true;
            gs.angelRevealedBid = null;
          } else {
            gs.angelRevealedBid = {
              playerId: angelPlayer.id,
              playerName: angelPlayer.name,
              value: angelCard.value,
              card: angelCard,
            };
            engine._emitEvent({
              type: 'ANGEL_OPEN_BID',
              seatId: angelPlayer.id,
              name: angelPlayer.name,
              value: angelCard.value,
            });
          }
          engine.aiMinuteChoices.push({
            playerId: angelPlayer.id,
            playerName: angelPlayer.name,
            card: angelCard,
            roleType: angelPlayer.type,
          });
        }
      }

      // 階段 1B：其餘所有存活且有手牌的玩家（AI 已可讀取 gs.angelRevealedBid）
      for (const player of gs.players) {
        if (player.isEjected) continue;
        if (player.type === '時之惡' && gs.sinSkippedBidThisTurn) continue;
        if (!Array.isArray(player.hand) || player.hand.length === 0) continue;
        if (angelPlayer && player.id === angelPlayer.id) continue;

        if (engine.humanSeatIds.has(player.id)) {
          engine.pendingMinuteSeatIds.add(player.id);
        } else {
          const card = ctx.makeAIChoice(player, gs);
          if (card) {
            engine.aiMinuteChoices.push({
              playerId: player.id,
              playerName: player.name,
              card,
              roleType: player.type,
            });
          }
        }
      }

      if (engine.pendingMinuteSeatIds.size > 0) {
        gs.phase = 'minute';
        gs.currentRoundAIChoices = engine.aiMinuteChoices;
        return;
      }

      gs.currentRoundAIChoices = null;
      ctx.resolveMinuteCardSelection(gs, [...engine.aiMinuteChoices]);
    };

    // 3. 攔截開牌結算，輸出 REVEAL_BIDS 事件
    ctx.resolveMinuteCardSelection = function (gs, choices, options = {}) {
      origResolveMinute(gs, choices, options);
      if (Array.isArray(gs.currentMinuteChoices) && gs.currentMinuteChoices.length > 0) {
        const bids = gs.currentMinuteChoices
          .filter((c) => c && c.card && typeof c.card.value === 'number')
          .map((c) => ({
            seatId: c.playerId,
            name: c.playerName,
            value: c.card.value,
            gear: c.card.gear ?? 0,
          }));
        if (bids.length > 0) {
          engine._emitEvent({
            type: 'REVEAL_BIDS',
            gameRound: gs.gameRound,
            roundMarker: gs.roundMarker,
            bids,
            winner: bids[0] || null,
          });
        }
      }
    };

    // 4. 多人類挑小時卡：依順位輪到真實人類即暫停，AI 則自動執行
    ctx.processNextHourPicker = function (gs) {
      const drawnCards = gs.currentDrawnHourCards || [];
      const pickers = gs.hourPickOrder || [];

      if (!pickers || drawnCards.length === 0 || gs.nextHourPickerIndex >= pickers.length) {
        ctx.finishHourSelection(gs);
        return;
      }

      const pickerInfo = pickers[gs.nextHourPickerIndex];
      const player = gs.players.find((p) => p.id === pickerInfo.playerId);

      if (!player || player.isEjected) {
        gs.nextHourPickerIndex++;
        ctx.processNextHourPicker(gs);
        return;
      }

      if (engine.humanSeatIds.has(player.id)) {
        gs.phase = 'hour';
        gs.waitingHourChoice = true;
        gs.waitingHourChoicePlayerId = player.id;
        return;
      }

      const chosenCard = ctx.chooseHourCardForAI(gs, player, drawnCards);
      if (!chosenCard) {
        ctx.finishHourSelection(gs);
        return;
      }

      ctx.placeHourCardForPlayer(gs, player, chosenCard, pickerInfo.playerName);
      gs.nextHourPickerIndex++;
      ctx.processNextHourPicker(gs);
    };

    // 5. 多人類放牌後分針跳格判定
    ctx.finishHourSelection = function (gs) {
      gs.currentDrawnHourCards = null;
      gs.waitingHourChoice = false;
      gs.waitingHourChoicePlayerId = null;
      gs.hourPickOrder = null;
      gs.nextHourPickerIndex = 0;

      const choices = gs.currentMinuteChoices || [];
      ctx.recordMinuteDiscard(gs, choices);

      if (engine.isPure) {
        ctx.deductGearCards(gs);
        return;
      }

      const minuteCost = ctx.GAME_DATA?.ABILITY_COSTS?.MINUTE_HAND_MOVE || 2;
      const hasEnoughClockCards =
        typeof ctx.hasEnoughClockCardsForMinuteHand === 'function'
          ? ctx.hasEnoughClockCardsForMinuteHand(gs)
          : true;

      // 先檢查是否有真實人類分針符合觸發條件（僅可移至相鄰有牌小時格，全模式統一 2 MP）
      const humanMinutePlayer = hasEnoughClockCards
        ? gs.players.find(
            (p) => {
              if (
                !engine.humanSeatIds.has(p.id) ||
                p.roleCard !== '分針' ||
                p.isEjected ||
                gs.abilityMarker ||
                p.specialAbilityUsed ||
                p.pickedHourThisTurn !== true ||
                typeof p.pickedHourCardThisTurnNumber !== 'number'
              ) {
                return false;
              }
              if (typeof ctx.getMinuteHandJumpCost === 'function') {
                return ['ccw', 'cw'].some((dir) => {
                  const info = ctx.getMinuteHandJumpCost(gs, p, dir);
                  return info.targetPos !== null && p.mana >= info.totalCost;
                });
              }
              return p.mana >= minuteCost;
            }
          )
        : null;

      if (ctx.GAME_CONFIG.enableAbilities && humanMinutePlayer) {
        if (typeof ctx.setHumanPlayerId === 'function') {
          ctx.setHumanPlayerId(humanMinutePlayer.id);
        }
        gs.phase = 'postHour';
        gs.waitingMinuteHandChoice = true;
        gs.waitingMinuteHandChoicePlayerId = humanMinutePlayer.id;
        return;
      }

      if (typeof ctx.minuteHandPostHourAI === 'function') {
        ctx.minuteHandPostHourAI(gs);
      }

      ctx.deductGearCards(gs);
    };
  }

  _flushTimers(maxFlush = 200) {
    let count = 0;
    while (this.timerQueue.length > 0) {
      if (count++ >= maxFlush) {
        throw new Error('伺服器計時器佇列超過上限，中止以防止死鎖');
      }
      const item = this.timerQueue.shift();
      item.fn();
    }
  }

  _snapshotPlayers() {
    return this.gs.players.map((p) => ({
      id: p.id,
      name: p.name,
      pos: p.currentClockPosition,
      gear: p.gearCards,
      mana: p.mana,
      ejected: Boolean(p.isEjected),
      score: p.score,
    }));
  }

  _emitEvent(ev) {
    const eventId = this.nextEventId++;
    this.lastEmittedEventId = eventId;
    const stamped = { ...ev, eventId };
    this.eventBuffer.push(stamped);
    return stamped;
  }

  _advanceStateVersion() {
    this.stateVersion += 1;
    return this.stateVersion;
  }

  /**
   * 僅供 server/index.js 於非引擎廣播（例如未達門檻投票、重連、對局中加入）對齊版本號；
   * 故障保護或 _runWithDiff 交易執行期間拒絕推進。
   */
  bumpRoomStateVersion() {
    if (this.isFaulted || this._diffDepth > 0) return null;
    return this._advanceStateVersion();
  }

  _faultResponse() {
    return {
      ok: false,
      code: 'ENGINE_FAULTED',
      message: '對局引擎已進入故障保護狀態，請由房主重新開始對局',
    };
  }

  _copyPublicRoundSummary() {
    if (!Array.isArray(this.gs.lastRoundSummary)) return null;
    return this.gs.lastRoundSummary.map((item) => {
      const entry = {
        id: item.id,
        name: item.name,
        roleCard: item.roleCard,
        type: item.type,
        wasEjected: Boolean(item.wasEjected),
        roundScore: Number(item.roundScore || 0),
        totalScore: Number(item.totalScore || 0),
      };
      if (item.deductedGearCount !== undefined) {
        entry.deductedGearCount = Number(item.deductedGearCount || 0);
      }
      if (item.angelAwakening !== undefined) {
        entry.angelAwakening = item.angelAwakening || null;
      }
      return entry;
    });
  }

  _copyScoreHistory() {
    if (!Array.isArray(this.gs.scoreHistory)) return [];
    return this.gs.scoreHistory.map((h) => ({
      round: h.round,
      timestamp: h.timestamp,
      players: Array.isArray(h.players)
        ? h.players.map((p) => ({
            id: p.id,
            name: p.name,
            roleCard: p.roleCard,
            type: p.type,
            wasEjected: Boolean(p.wasEjected),
            roundScore: Number(p.roundScore || 0),
            totalScore: Number(p.totalScore || 0),
          }))
        : [],
    }));
  }

  _copyLastCatchUpInfo() {
    const info = this.gs.lastCatchUpInfo;
    if (!info || typeof info !== 'object') return null;
    return {
      round: info.round,
      awarded: Boolean(info.awarded),
      playerName: info.playerName || null,
      minScore: info.minScore,
      tiedCount: info.tiedCount ?? null,
    };
  }

  _runWithDiff(fn) {
    if (this.isFaulted) {
      const err = new Error('Engine is faulted');
      err.code = 'ENGINE_FAULTED';
      throw err;
    }

    // 內層重入呼叫：不重複建立快照、不獨立推進版本號；例外會冒泡至最外層統一鎖定故障。
    if (this._diffDepth > 0) {
      this._diffDepth += 1;
      try {
        fn();
      } finally {
        this._diffDepth -= 1;
      }
      return;
    }

    const eventStartIndex = this.eventBuffer.length;
    const savedNextEventId = this.nextEventId;
    const savedLastEmittedEventId = this.lastEmittedEventId;
    const beforePlayers = this._snapshotPlayers();
    const beforeGameRound = this.gs.gameRound;
    const beforeGameEnded = Boolean(this.gs.gameEnded);

    this._diffDepth = 1;
    try {
      fn();

      const afterPlayers = this._snapshotPlayers();

      for (let i = 0; i < afterPlayers.length; i++) {
        const b = beforePlayers[i];
        const a = afterPlayers[i];
        if (!b || !a) continue;

        if (a.pos !== b.pos && a.pos !== null) {
          this._emitEvent({
            type: 'MOVE_TOKEN',
            seatId: a.id,
            name: a.name,
            from: b.pos,
            to: a.pos,
          });
        }
        if (a.gear !== b.gear || a.mana !== b.mana) {
          this._emitEvent({
            type: 'UPDATE_GP_MP',
            seatId: a.id,
            name: a.name,
            gearDelta: a.gear - b.gear,
            manaDelta: a.mana - b.mana,
            gearCards: a.gear,
            mana: a.mana,
          });
        }
        if (!b.ejected && a.ejected) {
          this._emitEvent({
            type: 'EATEN',
            seatId: a.id,
            name: a.name,
          });
        }
      }

      if (this.gs.gameRound !== beforeGameRound) {
        const frozenSummary = this._copyPublicRoundSummary();
        const roundScores = frozenSummary
          ? frozenSummary.map((item) => ({
              seatId: item.id,
              name: item.name,
              roleCard: item.roleCard,
              type: item.type,
              score: item.totalScore,
              roundScore: item.roundScore,
              ejected: item.wasEjected,
            }))
          : afterPlayers.map((p) => ({ seatId: p.id, name: p.name, score: p.score, gear: p.gear, ejected: p.ejected }));
        this.roundHistory.push({ gameRound: beforeGameRound, scores: roundScores });
        this._emitEvent({
          type: 'ROUND_ENDED',
          completedGameRound: beforeGameRound,
          nextGameRound: this.gs.gameRound,
          scores: roundScores.map((s) => ({
            seatId: s.seatId,
            name: s.name,
            score: s.score,
            roundScore: s.roundScore,
          })),
          summary: frozenSummary,
        });
      }

      if (!beforeGameEnded && this.gs.gameEnded) {
        const maxScore = Math.max(...afterPlayers.map((p) => p.score));
        const fallbackWinners = afterPlayers.filter((p) => p.score === maxScore).map((p) => p.id);
        const winners = Array.isArray(this.gs.winners) && this.gs.winners.length > 0
          ? this.gs.winners.slice()
          : fallbackWinners;
        this._emitEvent({
          type: 'GAME_OVER',
          winners,
          victoryType: this.gs.victoryType || 'score',
          winReason: this.gs.winReason || 'final_score',
          victoryTeam: this.gs.victoryTeam || null,
          isScoreTie: Boolean(this.gs.isScoreTie),
          scores: afterPlayers.map((p) => ({ seatId: p.id, name: p.name, score: p.score })),
        });
      }

      const nextVer = this._advanceStateVersion();
      for (let i = eventStartIndex; i < this.eventBuffer.length; i++) {
        this.eventBuffer[i].stateVersion = nextVer;
      }
    } catch (err) {
      // Fail-Closed 故障隔離：僅丟棄本次未提交的事件輸出與殘留計時器並鎖定引擎，不宣稱無損還原 this.gs。
      this.isFaulted = true;
      this.faultError = String(err?.message || err || 'Unknown engine fault');
      this.eventBuffer.length = eventStartIndex;
      this.nextEventId = savedNextEventId;
      this.lastEmittedEventId = savedLastEmittedEventId;
      this.timerQueue.length = 0;
      throw err;
    } finally {
      this._diffDepth = 0;
    }
  }

  consumeEvents() {
    const events = this.eventBuffer.slice();
    this.eventBuffer.length = 0;
    return events;
  }

  getSeatIdByController(controllerId) {
    return this.controllerToSeat.get(controllerId) || null;
  }

  /**
   * 玩家斷線時自動切回 AI 代打，並立即推進卡住的等待階段
   */
  convertControllerToAI(controllerId) {
    if (this.isFaulted) return false;
    const seatId = this.controllerToSeat.get(controllerId);
    if (!seatId) return false;

    this.controllerToSeat.delete(controllerId);
    this.seatToController.delete(seatId);
    this.humanSeatIds.delete(seatId);

    this._runWithDiff(() => {
      const player = this.gs.players.find((p) => p.id === seatId);
      if (player && this.pendingMinuteSeatIds.has(seatId)) {
        this.pendingMinuteSeatIds.delete(seatId);
        const card = this.ctx.makeAIChoice(player, this.gs);
        if (card) {
          this.submittedMinuteChoices.set(seatId, {
            playerId: player.id,
            playerName: player.name,
            card,
            roleType: player.type,
          });
        }
        if (this.gs.waitingAngelHumanBidFirst && player.type === '天使') {
          this._advanceFromAngelOpenBid(player, card, false);
        } else if (this.pendingMinuteSeatIds.size === 0) {
          this._resolveAllMinuteBids();
        }
      }

      if (this.gs.waitingHourChoice && this.gs.waitingHourChoicePlayerId === seatId) {
        this.gs.waitingHourChoice = false;
        this.gs.waitingHourChoicePlayerId = null;
        this.ctx.processNextHourPicker(this.gs);
      }

      if (this.gs.waitingMinuteHandChoice && this.gs.waitingMinuteHandChoicePlayerId === seatId) {
        this.gs.waitingMinuteHandChoice = false;
        this.gs.waitingMinuteHandChoicePlayerId = null;
        this.ctx.deductGearCards(this.gs);
      }

      if (this.gs.waitingSecondHandFinalChoice && this.gs.waitingSecondHandFinalChoicePlayerId === seatId) {
        const fallbackCard = Array.isArray(this.gs.secondHandPendingCards)
          ? this.gs.secondHandPendingCards[0]
          : null;
        if (fallbackCard && typeof fallbackCard.value === 'number') {
          if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
          this.ctx.handleHumanSecondHandFinalChoice(this.gs, fallbackCard.value);
          this.pendingSecondHandSeatId = null;
        }
      }

      if (this.gs.waitingSinPreRoundDiscard && this.gs.waitingSinPreRoundDiscardPlayerId === seatId) {
        if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
        this.ctx.handleHumanSinPreRoundDiscard(this.gs, 'max');
      }

      if (this.gs.waitingAngelProtectChoice && this.gs.waitingAngelProtectPlayerId === seatId) {
        const angelTargets = Array.isArray(this.gs.angelProtectTargets) ? this.gs.angelProtectTargets : [];
        const picked = typeof this.ctx.chooseAngelProtectTargetAI === 'function'
          ? this.ctx.chooseAngelProtectTargetAI(this.gs, player, angelTargets)
          : null;
        if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
        this.ctx.handleHumanAngelProtectChoice(this.gs, picked ? picked.id : 'skip');
      }

      if (this.gs.waitingAngelFlightChoice && this.gs.waitingAngelFlightPlayerId === seatId) {
        const flightTargets = Array.isArray(this.gs.angelFlightTargets) ? this.gs.angelFlightTargets : [];
        const pickedPos = typeof this.ctx.chooseAngelFlightTargetAI === 'function'
          ? this.ctx.chooseAngelFlightTargetAI(this.gs, player, flightTargets)
          : null;
        if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
        this.ctx.handleHumanAngelFlightChoice(this.gs, typeof pickedPos === 'number' ? pickedPos : 'skip');
      }

      let cursedGuard = 0;
      while (this.gs.waitingCursedProtectChoice && this.gs.waitingCursedProtectPlayerId === seatId && cursedGuard++ < 10) {
        const sczPlayer = this.gs.players.find((p) => p.id === seatId);
        const targets = Array.isArray(this.gs.cursedProtectTargets) ? this.gs.cursedProtectTargets : [];
        const firstTarget = targets[0] || null;
        const aliveDemonsCount = this.gs.players.filter((p) => p.type === '時魔' && !p.isEjected).length;
        const canAbsorbWithoutBreak = Boolean(sczPlayer && typeof sczPlayer.d6Die === 'number' && sczPlayer.d6Die >= 3);
        const preventTotalWipeout = Boolean(sczPlayer && aliveDemonsCount <= targets.length && sczPlayer.gearCards >= 1);
        const shouldProtect = Boolean(
          firstTarget &&
          sczPlayer &&
          !sczPlayer.isEjected &&
          typeof sczPlayer.d6Die === 'number' &&
          sczPlayer.d6Die > 0 &&
          sczPlayer.gearCards >= 0 &&
          (canAbsorbWithoutBreak || preventTotalWipeout)
        );
        if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
        this.ctx.handleHumanCursedProtectChoice(this.gs, shouldProtect ? firstTarget.id : 'skip');
      }
      if (this.gs.waitingCursedProtectChoice && this.gs.waitingCursedProtectPlayerId === seatId) {
        if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
        this.ctx.handleHumanCursedProtectChoice(this.gs, 'skip');
      }

      this._flushTimers();
    });

    return true;
  }

  /**
   * 恢復斷線期間由 AI 暫時接管的原真人席位。
   * 不回滾 AI 已完成的動作；玩家只接管恢復當下尚未完成的後續操作。
   */
  restoreControllerFromAI(controllerId, seatId) {
    if (this.isFaulted) return false;
    if (!controllerId || !seatId) return false;
    if (this.controllerToSeat.has(controllerId) || this.seatToController.has(seatId)) return false;
    const player = this.gs.players.find((p) => p.id === seatId);
    if (!player) return false;

    this.seatToController.set(seatId, controllerId);
    this.controllerToSeat.set(controllerId, seatId);
    this.humanSeatIds.add(seatId);
    return true;
  }

  /**
   * 處理客戶端指令：PLAY_MINUTE_CARD
   */
  playMinuteCard(controllerId, msg) {
    if (this.isFaulted) return this._faultResponse();
    const seatId = this.getSeatIdByController(controllerId);
    if (!seatId) return { ok: false, message: '你不是本局參戰玩家' };
    if (!this.pendingMinuteSeatIds.has(seatId)) {
      return { ok: false, message: '目前不處於你的暗拍出牌階段' };
    }

    const player = this.gs.players.find((p) => p.id === seatId);
    if (!player || player.isEjected) {
      return { ok: false, message: '玩家已被吞噬，無法出牌' };
    }

    const useSecondHand = Boolean(msg.useSecondHand);

    if (useSecondHand) {
      if (!this.enableAbilities || player.roleCard !== '秒針') {
        return { ok: false, message: '目前不能使用秒針雙牌能力' };
      }
      if (this.gs.abilityMarker || player.specialAbilityUsed) {
        return { ok: false, message: '本回合異能被封印或已使用過' };
      }
      const cost = this.mode === '3P' ? 2 : 3;
      if (player.mana < cost) {
        return { ok: false, message: `MP 不足（需要 ${cost} MP）` };
      }
      const values = Array.isArray(msg.values) ? msg.values.map(Number) : [];
      if (values.length !== 2 || values[0] === values[1]) {
        return { ok: false, message: '秒針能力必須選擇 2 張不同的分鐘卡' };
      }
      const idx1 = player.hand.findIndex((c) => c.value === values[0]);
      const idx2 = player.hand.findIndex((c) => c.value === values[1]);
      if (idx1 === -1 || idx2 === -1) {
        return { ok: false, message: '手牌中找不到指定的秒針雙牌' };
      }

      this._runWithDiff(() => {
        const card1 = player.hand.splice(idx1, 1)[0];
        const nextIdx2 = player.hand.findIndex((c) => c.value === values[1]);
        const card2 = player.hand.splice(nextIdx2, 1)[0];
        player.mana -= cost;
        player.specialAbilityUsed = true;
        this.gs.secondHandPendingCards = [card1, card2];
        this.pendingSecondHandSeatId = seatId;

        this.submittedMinuteChoices.set(seatId, {
          playerId: player.id,
          playerName: player.name,
          card: { type: 'seconds_pending', options: [card1, card2] },
          roleType: player.type,
        });
        this.pendingMinuteSeatIds.delete(seatId);
        this._emitEvent({
          type: 'PLAYER_BID_LOCKED',
          seatId: player.id,
          name: player.name,
          isSecondHand: true,
        });

        if (this.pendingMinuteSeatIds.size === 0) {
          this._enterSecondHandFinalOrResolve();
        }
        this._flushTimers();
      });
      return { ok: true };
    }

    const value = Number(msg.value);
    const swapTo = msg.swapTo !== undefined ? Number(msg.swapTo) : null;
    const isSwap = (value === 60 && swapTo === 1) || (value === 1 && swapTo === 60);
    if (msg.swapTo !== undefined && !isSwap) {
      return { ok: false, message: '無效的秒針 1/60 互換參數' };
    }

    if (isSwap) {
      const canUseSwapRole = player.roleCard === '秒針' || (player.type === '天使' && player.angelAwakening === '秒針');
      if (!this.enableAbilities || !canUseSwapRole) {
        return { ok: false, message: '目前不能使用秒針 1/60 互換能力' };
      }
      if (this.gs.abilityMarker || player.specialAbilityUsed) {
        return { ok: false, message: '本回合異能被封印或已使用過' };
      }
      if (player.mana < 1) {
        return { ok: false, message: 'MP 不足（需要 1 MP）' };
      }
      const targetPlayed = Array.isArray(this.gs.minuteDiscard)
        && this.gs.minuteDiscard.some((d) =>
          d
          && !d.faceDown
          && (typeof d.gameRound !== 'number' || d.gameRound === this.gs.gameRound)
          && (d.originalValue ?? d.value) === swapTo
        );
      if (!targetPlayed) {
        return { ok: false, message: `本局尚未打出分鐘卡 ${swapTo}，無法互換` };
      }
    }

    const idx = player.hand.findIndex((c) => c.value === value);
    if (idx === -1) {
      return { ok: false, message: `手牌中沒有點數 ${value} 的分鐘卡` };
    }

    const wantAngelSecretBid = Boolean(msg.angelSecretBid);

    this._runWithDiff(() => {
      const origCard = player.hand.splice(idx, 1)[0];
      let card = origCard;
      if (isSwap) {
        player.mana -= 1;
        player.specialAbilityUsed = true;
        card = {
          ...origCard,
          value: swapTo,
          originalValue: value,
          isSecondHandSwapped: true,
        };
      }
      this.submittedMinuteChoices.set(seatId, {
        playerId: player.id,
        playerName: player.name,
        card,
        roleType: player.type,
      });
      this.pendingMinuteSeatIds.delete(seatId);
      this._emitEvent({
        type: 'PLAYER_BID_LOCKED',
        seatId: player.id,
        name: player.name,
      });

      if (this.gs.waitingAngelHumanBidFirst && player.type === '天使') {
        this._advanceFromAngelOpenBid(player, card, wantAngelSecretBid);
      } else if (this.pendingMinuteSeatIds.size === 0) {
        this._enterSecondHandFinalOrResolve();
      }
      this._flushTimers();
    });

    return { ok: true };
  }

  /**
   * 階段 1A → 1B：真人天使完成出牌後，依明標／暗標決定是否公開 angelRevealedBid，
   * 並開放其餘真人進入 pendingMinuteSeatIds、讓其餘 AI 看過明牌後出牌。
   */
  _advanceFromAngelOpenBid(angelPlayer, angelCard, wantSecretBid) {
    const secretCost = this.ctx.GAME_DATA?.ABILITY_COSTS?.ANGEL_SECRET_BID || 1;
    const canSecret =
      angelPlayer &&
      angelPlayer.angelAwakening === '秒針' &&
      !this.gs.abilityMarker &&
      (angelPlayer.mana || 0) >= secretCost;
    const useSecret = Boolean(wantSecretBid && canSecret);

    if (useSecret) {
      angelPlayer.mana -= secretCost;
      this.gs.angelSecretBidThisTurn = true;
      this.gs.angelRevealedBid = null;
      this._emitEvent({
        type: 'ABILITY_USED',
        seatId: angelPlayer.id,
        ability: 'ANGEL_SECRET_BID',
      });
    } else if (angelCard && typeof angelCard.value === 'number') {
      this.gs.angelRevealedBid = {
        playerId: angelPlayer.id,
        playerName: angelPlayer.name,
        value: angelCard.value,
        card: angelCard,
      };
      this._emitEvent({
        type: 'ANGEL_OPEN_BID',
        seatId: angelPlayer.id,
        name: angelPlayer.name,
        value: angelCard.value,
      });
    }

    this.gs.waitingAngelHumanBidFirst = false;

    for (const p of this.gs.players) {
      if (!p || p.isEjected) continue;
      if (p.type === '時之惡' && this.gs.sinSkippedBidThisTurn) continue;
      if (angelPlayer && p.id === angelPlayer.id) continue;
      if (!Array.isArray(p.hand) || p.hand.length === 0) continue;

      if (this.humanSeatIds.has(p.id)) {
        this.pendingMinuteSeatIds.add(p.id);
      } else {
        const aiCard = this.ctx.makeAIChoice(p, this.gs);
        if (aiCard) {
          this.aiMinuteChoices.push({
            playerId: p.id,
            playerName: p.name,
            card: aiCard,
            roleType: p.type,
          });
        }
      }
    }

    if (this.pendingMinuteSeatIds.size > 0) {
      this.gs.phase = 'minute';
      this.gs.currentRoundAIChoices = this.aiMinuteChoices;
      return;
    }

    this._enterSecondHandFinalOrResolve();
  }

  _enterSecondHandFinalOrResolve() {
    if (this.pendingSecondHandSeatId) {
      const allOthers = [
        ...this.aiMinuteChoices,
        ...Array.from(this.submittedMinuteChoices.values()).filter(
          (c) => c.playerId !== this.pendingSecondHandSeatId
        ),
      ];
      this.gs.phase = 'postMinute';
      this.gs.waitingSecondHandFinalChoice = true;
      this.gs.waitingSecondHandFinalChoicePlayerId = this.pendingSecondHandSeatId;
      this.gs.secondHandRevealedChoices = allOthers;
      this.gs.currentMinuteChoices = [
        ...allOthers,
        this.submittedMinuteChoices.get(this.pendingSecondHandSeatId),
      ];
      this.gs.currentRoundAIChoices = null;
      return;
    }
    this._resolveAllMinuteBids();
  }

  _resolveAllMinuteBids() {
    const allChoices = [
      ...this.aiMinuteChoices,
      ...Array.from(this.submittedMinuteChoices.values()),
    ];
    this.gs.currentRoundAIChoices = null;
    this.ctx.resolveMinuteCardSelection(this.gs, allChoices);
  }

  /**
   * 處理客戶端指令：PICK_HOUR_CARD
   */
  pickHourCard(controllerId, cardIndex) {
    if (this.isFaulted) return this._faultResponse();
    const seatId = this.getSeatIdByController(controllerId);
    if (!seatId) return { ok: false, message: '你不是本局參戰玩家' };
    if (!this.gs.waitingHourChoice || this.gs.waitingHourChoicePlayerId !== seatId) {
      return { ok: false, message: '目前不是由你挑選小時卡' };
    }

    const idx = Number(cardIndex);
    const drawn = this.gs.currentDrawnHourCards || [];
    if (!Number.isInteger(idx) || idx < 0 || idx >= drawn.length) {
      return { ok: false, message: '無效的小時卡索引' };
    }

    this._runWithDiff(() => {
      if (typeof this.ctx.setHumanPlayerId === 'function') {
        this.ctx.setHumanPlayerId(seatId);
      }
      this.ctx.handleHumanHourCardChoice(this.gs, idx);
      this._flushTimers();
    });

    return { ok: true };
  }

  /**
   * 處理客戶端指令：USE_ABILITY
   */
  useAbility(controllerId, msg) {
    if (this.isFaulted) return this._faultResponse();
    const seatId = this.getSeatIdByController(controllerId);
    if (!seatId) return { ok: false, message: '你不是本局參戰玩家' };

    const ability = String(msg.ability || '').trim().toUpperCase();

    if (ability === 'SIN_PRE_ROUND_DISCARD') {
      if (!this.gs.waitingSinPreRoundDiscard || this.gs.waitingSinPreRoundDiscardPlayerId !== seatId) {
        return { ok: false, message: '目前不處於你的開局棄牌階段' };
      }
      let ok = false;
      this._runWithDiff(() => {
        ok = Boolean(this.ctx.handleHumanSinPreRoundDiscard(this.gs, msg.choice));
        this._flushTimers();
      });
      return ok ? { ok: true } : { ok: false, message: '無效的開局棄牌選擇' };
    }

    if (ability === 'SECOND_HAND_FINAL') {
      if (
        !this.gs.waitingSecondHandFinalChoice ||
        this.gs.waitingSecondHandFinalChoicePlayerId !== seatId
      ) {
        return { ok: false, message: '目前不處於你的秒針二選一階段' };
      }
      const value = Number(msg.value);
      let ok = false;
      this._runWithDiff(() => {
        if (typeof this.ctx.setHumanPlayerId === 'function') {
          this.ctx.setHumanPlayerId(seatId);
        }
        ok = Boolean(this.ctx.handleHumanSecondHandFinalChoice(this.gs, value));
        if (ok) {
          this.pendingSecondHandSeatId = null;
          this._emitEvent({
            type: 'ABILITY_USED',
            seatId,
            ability: 'SECOND_HAND_FINAL',
            detail: value,
          });
        }
        this._flushTimers();
      });
      return ok ? { ok: true } : { ok: false, message: '無效的秒針二選一點數' };
    }

    if (ability === 'MINUTE_HAND_MOVE') {
      if (
        !this.gs.waitingMinuteHandChoice ||
        this.gs.waitingMinuteHandChoicePlayerId !== seatId
      ) {
        return { ok: false, message: '目前不處於你的分針跳格選擇階段' };
      }
      const choice = String(msg.choice || 'skip').toLowerCase();
      if (!['cw', 'ccw', 'skip'].includes(choice)) {
        return { ok: false, message: '無效的分針跳格方向 (cw / ccw / skip)' };
      }
      this._runWithDiff(() => {
        if (typeof this.ctx.setHumanPlayerId === 'function') {
          this.ctx.setHumanPlayerId(seatId);
        }
        this.gs.waitingMinuteHandChoicePlayerId = null;
        this.ctx.handleHumanAbilityChoice(this.gs, choice);
        this._emitEvent({
          type: 'ABILITY_USED',
          seatId,
          ability: 'MINUTE_HAND_MOVE',
          detail: choice,
        });
        this._flushTimers();
      });
      return { ok: true };
    }

    if (ability === 'ANGEL_PROTECT') {
      if (
        !this.gs.waitingAngelProtectChoice ||
        this.gs.waitingAngelProtectPlayerId !== seatId
      ) {
        return { ok: false, message: '目前不處於天使守護選擇階段' };
      }
      const targetId = msg.targetId === undefined || msg.targetId === null ? 'skip' : String(msg.targetId);
      if (targetId !== 'skip') {
        const valid = (this.gs.angelProtectTargets || []).some((t) => t.id === targetId);
        if (!valid) {
          return { ok: false, message: '無效的天使守護目標' };
        }
      }
      this._runWithDiff(() => {
        if (typeof this.ctx.setHumanPlayerId === 'function') {
          this.ctx.setHumanPlayerId(seatId);
        }
        this.ctx.handleHumanAngelProtectChoice(this.gs, targetId);
        this._emitEvent({
          type: 'ABILITY_USED',
          seatId,
          ability: 'ANGEL_PROTECT',
          detail: targetId,
        });
        this._flushTimers();
      });
      return { ok: true };
    }

    if (ability === 'ANGEL_FLIGHT') {
      if (
        !this.gs.waitingAngelFlightChoice ||
        this.gs.waitingAngelFlightPlayerId !== seatId
      ) {
        return { ok: false, message: '目前不處於天使飛翔選擇階段' };
      }
      const targetPos = msg.targetPos === undefined || msg.targetPos === null || msg.targetPos === 'skip'
        ? 'skip'
        : Number(msg.targetPos);
      if (targetPos !== 'skip') {
        const valid = (this.gs.angelFlightTargets || []).some((t) => t.position === targetPos);
        if (!valid) {
          return { ok: false, message: '無效的天使飛翔目標格' };
        }
      }
      this._runWithDiff(() => {
        if (typeof this.ctx.setHumanPlayerId === 'function') {
          this.ctx.setHumanPlayerId(seatId);
        }
        this.ctx.handleHumanAngelFlightChoice(this.gs, targetPos);
        this._emitEvent({
          type: 'ABILITY_USED',
          seatId,
          ability: 'ANGEL_FLIGHT',
          detail: String(targetPos),
        });
        this._flushTimers();
      });
      return { ok: true };
    }

    if (ability === 'CURSED_PROTECT') {
      if (
        !this.gs.waitingCursedProtectChoice ||
        this.gs.waitingCursedProtectPlayerId !== seatId
      ) {
        return { ok: false, message: '目前不處於受詛者保護選擇階段' };
      }
      const targetId = msg.targetId === undefined || msg.targetId === null ? 'skip' : String(msg.targetId);
      if (targetId !== 'skip') {
        const valid = (this.gs.cursedProtectTargets || []).some((t) => t.id === targetId);
        if (!valid) {
          return { ok: false, message: '無效的受詛者保護目標' };
        }
      }
      this._runWithDiff(() => {
        if (typeof this.ctx.setHumanPlayerId === 'function') {
          this.ctx.setHumanPlayerId(seatId);
        }
        this.ctx.handleHumanCursedProtectChoice(this.gs, targetId);
        this._emitEvent({
          type: 'ABILITY_USED',
          seatId,
          ability: 'CURSED_PROTECT',
          detail: targetId,
        });
        this._flushTimers();
      });
      return { ok: true };
    }

    if (ability === 'CURSED_SHIELD_UP' && typeof this.ctx.activateCursedShieldAbility === 'function') {
      const player = this.gs.players.find((p) => p.id === seatId);
      if (!this.enableAbilities || !player || player.isEjected || player.type !== '受詛者') {
        return { ok: false, message: '當前身份無法使用受詛者補盾能力' };
      }
      if (!this.pendingMinuteSeatIds.has(seatId)) {
        return { ok: false, message: '只能在出牌前發動受詛者補盾' };
      }
      let ok = false;
      this._runWithDiff(() => {
        ok = this.ctx.activateCursedShieldAbility(this.gs, seatId);
        if (ok) {
          this._emitEvent({
            type: 'ABILITY_USED',
            seatId,
            ability: 'CURSED_SHIELD_UP',
          });
        }
      });
      return ok ? { ok: true } : { ok: false, message: '受詛者補盾發動失敗（MP 不足、已使用或已被封鎖）' };
    }

    if (ability === 'SET_TARGET_ROLE') {
      const player = this.gs.players.find((p) => p.id === seatId);
      const targetRole = String(msg.role || '').trim();
      if (!player || player.isEjected || player.type !== '時魔' || !String(player.roleCard || '').includes('幼')) {
        return { ok: false, message: '只有未進化的幼體時魔可以指定目標身份' };
      }
      if (!['時針', '分針', '秒針'].includes(targetRole)) {
        return { ok: false, message: '無效的目標進化身份' };
      }
      const taken = this.gs.players.some(
        (p) => p.id !== seatId && !p.isEjected && p.roleCard === targetRole
      );
      if (taken) {
        return { ok: false, message: `${targetRole} 已被其他存活玩家佔用` };
      }
      player.targetRoleName = targetRole;
      return { ok: true };
    }

    if (ability === 'HOUR_HAND_SWAP_TOP' && typeof this.ctx.hourHandSwapTopCard === 'function') {
      const player = this.gs.players.find((p) => p.id === seatId);
      if (!this.enableAbilities || !player || player.isEjected || player.roleCard !== '時針' || player.type !== '時魔') {
        return { ok: false, message: '目前無法發動時針頂牌置換能力' };
      }
      if (!this.pendingMinuteSeatIds.has(seatId)) {
        return { ok: false, message: '只能在出牌前發動時針頂牌置換' };
      }
      if (this.gs.abilityMarker) {
        return { ok: false, message: '本回合異能已被封印' };
      }
      let ok = false;
      this._runWithDiff(() => {
        if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
        ok = Boolean(this.ctx.hourHandSwapTopCard(this.gs, seatId));
        if (ok) {
          this._emitEvent({ type: 'ABILITY_USED', seatId, ability: 'HOUR_HAND_SWAP_TOP' });
        }
        this._flushTimers();
      });
      return ok ? { ok: true } : { ok: false, message: '目前無法發動時針頂牌置換（MP 不足、已使用、與頂牌移底互斥或腳下無未鎖定卡）' };
    }

    if (ability === 'HOUR_HAND_BOTTOM' && typeof this.ctx.hourHandMoveTopToBottom === 'function') {
      const player = this.gs.players.find((p) => p.id === seatId);
      const canUseBottom = player && (player.roleCard === '時針' || (player.type === '天使' && player.angelAwakening === '時針'));
      if (!this.enableAbilities || !player || player.isEjected || !canUseBottom) {
        return { ok: false, message: '目前無法發動時針能力' };
      }
      if (!this.pendingMinuteSeatIds.has(seatId)) {
        return { ok: false, message: '只能在出牌前發動時針能力' };
      }
      if (this.gs.abilityMarker) {
        return { ok: false, message: '本回合異能已被封印' };
      }
      let ok = false;
      this._runWithDiff(() => {
        if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
        ok = Boolean(this.ctx.hourHandMoveTopToBottom(this.gs, seatId));
        if (ok) {
          this._emitEvent({ type: 'ABILITY_USED', seatId, ability: 'HOUR_HAND_BOTTOM' });
        }
        this._flushTimers();
      });
      return ok ? { ok: true } : { ok: false, message: '目前無法發動時針能力（MP 不足或次數已達上限）' };
    }

    if (ability === 'SIN_SEAL' && typeof this.ctx.activateSinSealAbility === 'function') {
      if (!this.pendingMinuteSeatIds.has(seatId)) {
        return { ok: false, message: '只能在出牌前發動時之惡封印能力' };
      }
      let ok = false;
      this._runWithDiff(() => {
        if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
        ok = Boolean(this.ctx.activateSinSealAbility(this.gs, seatId));
        if (ok) {
          this._emitEvent({ type: 'ABILITY_USED', seatId, ability: 'SIN_SEAL' });
        }
        this._flushTimers();
      });
      return ok ? { ok: true } : { ok: false, message: '目前無法發動時之惡封印能力' };
    }

    if (ability === 'SIN_TARGETING' && typeof this.ctx.activateSinAbility === 'function') {
      if (!this.pendingMinuteSeatIds.has(seatId)) {
        return { ok: false, message: '只能在出牌前發動牽引吞噬能力' };
      }
      let ok = false;
      this._runWithDiff(() => {
        if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
        ok = Boolean(this.ctx.activateSinAbility(this.gs, seatId));
        if (ok) {
          this._emitEvent({ type: 'ABILITY_USED', seatId, ability: 'SIN_TARGETING' });
        }
        this._flushTimers();
      });
      return ok ? { ok: true } : { ok: false, message: '目前無法發動牽引吞噬能力' };
    }

    if (ability === 'SIN_SKIP_BID_RECOVER' && typeof this.ctx.activateSinSkipBidRecover === 'function') {
      if (!this.pendingMinuteSeatIds.has(seatId)) {
        return { ok: false, message: '只能在出牌前發動不參與競標棄牌回能' };
      }
      const cardValue = Number(msg && msg.cardValue);
      if (!Number.isFinite(cardValue)) {
        return { ok: false, message: '請指定要面朝下棄掉的分鐘卡' };
      }
      let ok = false;
      this._runWithDiff(() => {
        if (typeof this.ctx.setHumanPlayerId === 'function') this.ctx.setHumanPlayerId(seatId);
        ok = Boolean(this.ctx.activateSinSkipBidRecover(this.gs, seatId, cardValue));
        if (ok) {
          // 僅時之惡退出本回合競標；其他玩家繼續競標，且廣播事件絕不攜帶 cardValue
          this.pendingMinuteSeatIds.delete(seatId);
          this._emitEvent({ type: 'ABILITY_USED', seatId, ability: 'SIN_SKIP_BID_RECOVER' });
          if (this.pendingMinuteSeatIds.size === 0) {
            this._enterSecondHandFinalOrResolve();
          }
        }
        this._flushTimers();
      });
      return ok ? { ok: true } : { ok: false, message: '目前無法發動不參與競標棄牌回能' };
    }

    return { ok: false, message: `不支援的異能類型: ${ability}` };
  }

  /**
   * 推進下一回合（若仍在等待操作則忽略）
   */
  advanceNextRound() {
    if (this.isFaulted) return this._faultResponse();
    if (this.gs.gameEnded) return { ok: false, message: '對局已結束' };
    if (this.getPendingAction().type !== 'NEXT_ROUND') {
      return { ok: false, message: '目前仍有未完成的操作，不能進入下一回合' };
    }
    this._runWithDiff(() => {
      this.ctx.startRound(this.gs);
      this._flushTimers();
    });
    return { ok: true };
  }

  getPendingAction() {
    if (this.gs.gameEnded) {
      return { type: 'GAME_OVER', waitingSeatIds: [] };
    }
    if (this.gs.waitingSinPreRoundDiscard && this.gs.waitingSinPreRoundDiscardPlayerId) {
      return {
        type: 'SIN_PRE_ROUND_DISCARD',
        waitingSeatIds: [this.gs.waitingSinPreRoundDiscardPlayerId],
        options: this.gs.sinPreRoundDiscardOptions || null,
      };
    }
    if (this.gs.waitingSecondHandFinalChoice && this.gs.waitingSecondHandFinalChoicePlayerId) {
      return {
        type: 'SECOND_HAND_FINAL',
        waitingSeatIds: [this.gs.waitingSecondHandFinalChoicePlayerId],
      };
    }
    if (this.pendingMinuteSeatIds.size > 0) {
      return {
        type: 'PLAY_MINUTE_CARD',
        waitingSeatIds: Array.from(this.pendingMinuteSeatIds),
      };
    }
    if (this.gs.waitingHourChoice && this.gs.waitingHourChoicePlayerId) {
      return {
        type: 'PICK_HOUR_CARD',
        waitingSeatIds: [this.gs.waitingHourChoicePlayerId],
      };
    }
    if (this.gs.waitingMinuteHandChoice && this.gs.waitingMinuteHandChoicePlayerId) {
      return {
        type: 'MINUTE_HAND_MOVE',
        waitingSeatIds: [this.gs.waitingMinuteHandChoicePlayerId],
      };
    }
    if (this.gs.waitingAngelProtectChoice && this.gs.waitingAngelProtectPlayerId) {
      return {
        type: 'ANGEL_PROTECT',
        waitingSeatIds: [this.gs.waitingAngelProtectPlayerId],
        angelProtectTargets: this.gs.angelProtectTargets || [],
      };
    }
    if (this.gs.waitingCursedProtectChoice && this.gs.waitingCursedProtectPlayerId) {
      return {
        type: 'CURSED_PROTECT',
        waitingSeatIds: [this.gs.waitingCursedProtectPlayerId],
        cursedProtectTargets: this.gs.cursedProtectTargets || [],
      };
    }
    if (this.gs.waitingAngelFlightChoice && this.gs.waitingAngelFlightPlayerId) {
      return {
        type: 'ANGEL_FLIGHT',
        waitingSeatIds: [this.gs.waitingAngelFlightPlayerId],
        angelFlightTargets: this.gs.angelFlightTargets || [],
      };
    }
    return { type: 'NEXT_ROUND', waitingSeatIds: [] };
  }

  /**
   * 產生依指定玩家過濾的視野快照（Fog of War）
   */
  getStateForController(roomId, controllerId) {
    const mySeatId = this.getSeatIdByController(controllerId);
    const pendingAction = this.getPendingAction();

    const players = this.gs.players.map((p) => {
      const isMe = p.id === mySeatId;
      const isAI = !this.humanSeatIds.has(p.id);
      const hasPlayedMinute =
        this.submittedMinuteChoices.has(p.id) ||
        (isAI && this.aiMinuteChoices.some((c) => c.playerId === p.id)) ||
        (p.type === '時之惡' && Boolean(this.gs.sinSkippedBidThisTurn));

      return {
        seatId: p.id,
        controllerId: this.seatToController.get(p.id) || null,
        name: p.name,
        isAI,
        type: p.type,
        roleCard: p.roleCard || null,
        gearCards: p.gearCards,
        roundStartGearCards: typeof p.roundStartGearCards === 'number' ? p.roundStartGearCards : p.gearCards,
        deductedGearCount: Number(p.deductedGearCount || 0),
        angelAwakening: p.angelAwakening || null,
        hourHandSwapUsed: Boolean(p.hourHandSwapUsed),
        mana: p.mana,
        score: p.score,
        d6Die: typeof p.d6Die === 'number' ? p.d6Die : null,
        shieldUsed: Boolean(p.shieldUsed),
        currentClockPosition: p.currentClockPosition ?? null,
        isEjected: Boolean(p.isEjected),
        hasEverBeenEjected: Boolean(p.hasEverBeenEjected),
        hasPlayedMinute,
        isWaitingAction: Array.isArray(pendingAction.waitingSeatIds) && pendingAction.waitingSeatIds.includes(p.id),
        specialAbilityUsed: Boolean(p.specialAbilityUsed),
        hourHandMoveCount: Number(p.hourHandMoveCount || 0),
        targetRoleName: isMe ? (p.targetRoleName || '時針') : null,
        hourCardsCount: Array.isArray(p.hourCards) ? p.hourCards.length : 0,
        preciousCount: Array.isArray(p.hourCards) ? p.hourCards.filter((c) => c && c.isPrecious).length : 0,
        hourCards: (isMe || this.gs.gameEnded) && Array.isArray(p.hourCards)
          ? p.hourCards.map((c) => ({
              number: c.number,
              ageGroup: c.ageGroup,
              isPrecious: Boolean(c.isPrecious),
            }))
          : null,
        handCount: Array.isArray(p.hand) ? p.hand.length : 0,
        // 嚴格視野過濾：只有本人可取得完整分鐘卡手牌與秒針雙牌
        hand: isMe && Array.isArray(p.hand)
          ? p.hand.map((c) => ({ value: c.value, gear: c.gear ?? 0 }))
          : null,
        secondHandPendingCards:
          isMe &&
          this.gs.waitingSecondHandFinalChoice &&
          this.gs.waitingSecondHandFinalChoicePlayerId === p.id &&
          Array.isArray(this.gs.secondHandPendingCards)
            ? this.gs.secondHandPendingCards.map((c) => ({ value: c.value, gear: c.gear ?? 0 }))
            : null,
      };
    });

    const clockFace = (this.gs.clockFace || []).map((spot) => ({
      position: spot.position,
      cards: (spot.cards || []).map((c) => ({
        number: c.number,
        ageGroup: c.ageGroup,
        isPrecious: Boolean(c.isPrecious),
        isLocked: Boolean(c.isLocked),
      })),
    }));

    const drawnHours = Array.isArray(this.gs.currentDrawnHourCards)
      ? this.gs.currentDrawnHourCards.map((c) => ({
          number: c.number,
          ageGroup: c.ageGroup,
          isPrecious: Boolean(c.isPrecious),
        }))
      : [];

    const myPlayer = this.gs.players.find((p) => p.id === mySeatId);
    const isHourPeekRole = Boolean(
      myPlayer && (myPlayer.roleCard === '時針' || (myPlayer.type === '天使' && myPlayer.angelAwakening === '時針'))
    );
    const canPeekTopHour =
      this.enableAbilities &&
      !this.gs.abilityMarker &&
      myPlayer &&
      !myPlayer.isEjected &&
      isHourPeekRole &&
      Array.isArray(this.gs.hourDeck) &&
      this.gs.hourDeck.length > 0;
    const topHourCard = canPeekTopHour
      ? this.gs.hourDeck[this.gs.hourDeck.length - 1]
      : null;

    const minuteDiscard = Array.isArray(this.gs.minuteDiscard)
      ? this.gs.minuteDiscard.map((d) => {
          const isFaceDown = Boolean(d && d.faceDown);
          const ownerSeat = d.playerId || d.discardedBy || null;
          const canSeeValue = !isFaceDown || Boolean(mySeatId && ownerSeat === mySeatId);
          return {
            value: canSeeValue ? d.value : null,
            originalValue: canSeeValue ? (d.originalValue ?? d.value) : null,
            gear: canSeeValue ? (d.gear ?? 0) : 0,
            faceDown: isFaceDown,
            seatId: ownerSeat,
            playerName: d.playerName || '',
            gameRound: d.gameRound,
            roundMarker: d.roundMarker,
          };
        })
      : [];

    const isMySecondFinal =
      Boolean(this.gs.waitingSecondHandFinalChoice) &&
      this.gs.waitingSecondHandFinalChoicePlayerId === mySeatId;
    const secondHandRevealedChoices =
      isMySecondFinal && Array.isArray(this.gs.secondHandRevealedChoices)
        ? this.gs.secondHandRevealedChoices
            .filter((c) => c && c.playerId !== mySeatId && c.card && typeof c.card.value === 'number')
            .map((c) => ({
              playerId: c.playerId,
              playerName: c.playerName,
              card: { value: c.card.value, gear: c.card.gear ?? 0 },
              roleType: c.roleType || '',
            }))
        : null;

    let hourDeckRemainingAges = null;
    if ((this.mode === '4P' || this.mode === '5P' || this.mode === '5P_ANGEL') && Array.isArray(this.gs.hourDeck)) {
      hourDeckRemainingAges = {};
      for (let pos = 1; pos <= 12; pos++) hourDeckRemainingAges[pos] = [];
      this.gs.hourDeck.forEach((c) => {
        if (c && typeof c.number === 'number' && c.ageGroup && hourDeckRemainingAges[c.number]) {
          if (!hourDeckRemainingAges[c.number].includes(c.ageGroup)) {
            hourDeckRemainingAges[c.number].push(c.ageGroup);
          }
        }
      });
    }

    const angelRevealedBid =
      this.gs.angelRevealedBid && typeof this.gs.angelRevealedBid.value === 'number'
        ? {
            playerId: this.gs.angelRevealedBid.playerId,
            playerName: this.gs.angelRevealedBid.playerName,
            value: this.gs.angelRevealedBid.value,
          }
        : null;

    return {
      roomId,
      matchId: this.matchId,
      stateVersion: this.stateVersion,
      eventThroughId: this.lastEmittedEventId,
      isFaulted: Boolean(this.isFaulted),
      status: this.gs.gameEnded ? 'ended' : 'playing',
      gameMode: this.mode,
      enableAbilities: this.enableAbilities,
      gameRound: this.gs.gameRound,
      totalGameRounds: this.gs.totalGameRounds || (this.mode === '3P' || this.mode === 'PURE_3P' ? 3 : (this.mode === '4P' || this.mode === 'PURE_4P' ? 4 : 5)),
      roundMarker: this.gs.roundMarker,
      phase: this.gs.phase,
      abilityMarker: Boolean(this.gs.abilityMarker),
      deathCardSealedThisRound: Boolean(this.gs.deathCardSealedThisRound),
      sinTargetingMode: this.gs.sinTargetingMode || 'default',
      sinSkippedBidThisTurn: Boolean(this.gs.sinSkippedBidThisTurn),
      sinSealCooldown: Math.max(0, Number(this.gs.sinSealCooldown || 0)),
      sinPullVisualPosition: (typeof this.gs.sinPullVisualPosition === 'number') ? this.gs.sinPullVisualPosition : null,
      angelRevealedBid,
      waitingAngelHumanBidFirst: Boolean(this.gs.waitingAngelHumanBidFirst),
      hourDeckRemainingAges,
      secondHandRevealedChoices,
      hourDeckCount: Array.isArray(this.gs.hourDeck) ? this.gs.hourDeck.length : 0,
      hourDeckTop: topHourCard
        ? {
            number: topHourCard.number,
            ageGroup: topHourCard.ageGroup,
            isPrecious: Boolean(topHourCard.isPrecious),
          }
        : null,
      currentDrawnHourCards: drawnHours,
      minuteDiscard,
      roundHistory: this.roundHistory,
      lastRoundSummary: this._copyPublicRoundSummary(),
      scoreHistory: this._copyScoreHistory(),
      lastCatchUpInfo: this._copyLastCatchUpInfo(),
      clockFace,
      mySeatId,
      pendingAction,
      players,
      gameEnded: Boolean(this.gs.gameEnded),
      winners: Array.isArray(this.gs.winners) ? this.gs.winners.slice() : [],
      victoryType: this.gs.victoryType || null,
      winReason: this.gs.winReason || null,
      victoryTeam: this.gs.victoryTeam || null,
      isScoreTie: Boolean(this.gs.isScoreTie),
    };
  }
}
