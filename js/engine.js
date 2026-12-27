import { createRng, formatCards, fullDeck, shuffle } from './cards.js';
import { evaluateHand } from './evaluator.js';

export const STREETS = ['preflop', 'flop', 'turn', 'river'];

/**
 * @typedef {Object} LegalActionSummary
 * @property {boolean} isTurn
 * @property {boolean} canFold
 * @property {boolean} canCheck
 * @property {number} callAmount Chips needed to call, clamped to stack.
 * @property {boolean} canBet True when opening betting is legal.
 * @property {boolean} canRaise True when raising facing a bet is legal.
 * @property {number|null} minRaise Smallest legal raise-to total, or null.
 * @property {number|null} maxRaise Largest legal raise-to total (all-in), or null.
 * @property {number} allInAmount Raise-to total that puts the player all-in.
 */

export function createGame(options = {}) {
  const startingStack = options.startingStack ?? 1000;
  const playerCount = Math.min(6, Math.max(2, Math.floor(options.playerCount ?? 2)));
  const baseSmallBlind = options.smallBlind ?? 5;
  const baseBigBlind = options.bigBlind ?? 10;
  const mode = options.mode === 'tournament' ? 'tournament' : 'match';
  const tournamentStage = Math.min(3, Math.max(1, Math.floor(options.tournamentStage ?? 1)));
  const players = Array.from({ length: playerCount }, (_, index) => {
    const name = index === 0
      ? (options.heroName ?? 'You')
      : playerCount === 2
        ? (options.aiName ?? 'AI')
        : `AI ${index}`;
    return makePlayer(index, name, index !== 0, startingStack);
  });
  return {
    version: 1,
    seed: options.seed ?? 1,
    rngState: (options.seed ?? 1) >>> 0,
    aiRngState: (((options.seed ?? 1) ^ 0x9e3779b9) >>> 0) || 1,
    startingStack,
    mode,
    tournamentStage,
    initialPlayerCount: playerCount,
    baseSmallBlind,
    baseBigBlind,
    blindLevel: 0,
    smallBlind: baseSmallBlind,
    bigBlind: baseBigBlind,
    handNumber: 0,
    dealerIndex: options.randomStart
      ? ((Math.floor(createRng((options.seed ?? 1) ^ 0x51ab).next() * playerCount) - 1 + playerCount) % playerCount)
      : playerCount - 1, // startHand advances, so player 0 deals first
    street: 'complete',
    board: [],
    deck: [],
    players,
    currentBet: 0,
    minRaise: baseBigBlind,
    actorIndex: null,
    acted: Array(playerCount).fill(false),
    actedSinceFullRaise: Array(playerCount).fill(false),
    history: [],
    result: null,
    matchWinner: null,
    tournamentAdvance: false,
    gameOver: false,
    runoutNext: null,
    message: 'Press New hand to start.',
  };
}

function makePlayer(id, name, isAI, stack) {
  return {
    id,
    name,
    isAI,
    stack,
    hole: [],
    bet: 0,
    totalBet: 0,
    folded: false,
    allIn: false,
    lastAction: '',
  };
}

export function potSize(state) {
  if (state.street === 'complete') return 0;
  return state.players.reduce((sum, p) => sum + p.totalBet, 0);
}

export function toCall(state, playerIndex) {
  return Math.max(0, state.currentBet - state.players[playerIndex].bet);
}

function aliveIndices(state) {
  return state.players.filter((p) => p.stack > 0).map((p) => p.id);
}

function nonFoldedIndices(state) {
  return state.players.filter((p) => !p.folded && p.hole.length > 0).map((p) => p.id);
}

function canAct(state, playerIndex) {
  const player = state.players[playerIndex];
  return Boolean(player && !player.folded && !player.allIn && player.stack > 0 && player.hole.length > 0);
}

function nextIndex(state, fromIndex, predicate) {
  const count = state.players.length;
  for (let step = 1; step <= count; step++) {
    const index = (fromIndex + step) % count;
    if (predicate(index)) return index;
  }
  return null;
}

function nextAlive(state, fromIndex) {
  return nextIndex(state, fromIndex, (index) => state.players[index].stack > 0);
}

function needsAction(state, playerIndex) {
  const player = state.players[playerIndex];
  return canAct(state, playerIndex) &&
    (!state.acted[playerIndex] || player.bet < state.currentBet);
}

function nextActor(state, fromIndex) {
  return nextIndex(state, fromIndex, (index) => needsAction(state, index));
}

export function startHand(state) {
  if (state.gameOver || (state.matchWinner !== null && state.matchWinner !== undefined)) {
    throw new Error('Match is over; reset stacks to start a new match');
  }
  const alive = aliveIndices(state);
  if (alive.length <= 1) {
    state.matchWinner = alive[0] ?? null;
    state.gameOver = true;
    state.tournamentAdvance = false;
    state.street = 'complete';
    state.actorIndex = null;
    state.message = state.matchWinner === null
      ? 'Game over.'
      : `${state.players[state.matchWinner].name} wins the match.`;
    return state;
  }
  if (state.players[0].stack <= 0) {
    state.gameOver = true;
    state.tournamentAdvance = false;
    state.matchWinner = chipLeader(state);
    state.street = 'complete';
    state.actorIndex = null;
    state.message = 'You are eliminated. Game over.';
    return state;
  }

  state.blindLevel = state.mode === 'tournament'
    ? Math.max(0, (state.initialPlayerCount ?? state.players.length) - alive.length)
    : 0;
  const blindMultiplier = 1.5 ** state.blindLevel;
  const roundBlind = (value) => Math.max(5, Math.round(value / 5) * 5);
  state.smallBlind = roundBlind((state.baseSmallBlind ?? state.smallBlind) * blindMultiplier);
  state.bigBlind = roundBlind((state.baseBigBlind ?? state.bigBlind) * blindMultiplier);

  for (const player of state.players) {
    const eliminated = player.stack <= 0;
    player.hole = [];
    player.bet = 0;
    player.totalBet = 0;
    player.folded = eliminated;
    player.allIn = false;
    player.lastAction = eliminated ? 'Eliminated' : '';
  }

  state.handNumber += 1;
  state.dealerIndex = nextAlive(state, state.dealerIndex);
  state.street = 'preflop';
  state.board = [];
  state.result = null;
  state.runoutNext = null;
  state.currentBet = 0;
  state.minRaise = state.bigBlind;
  state.acted = Array(state.players.length).fill(false);
  state.actedSinceFullRaise = Array(state.players.length).fill(false);

  const rng = createRng(state.rngState);
  const deck = shuffle(fullDeck(), rng);
  state.rngState = rng.state;

  const dealer = state.dealerIndex;
  // Deal two rounds to alive players only, starting left of the dealer.
  let dealSeat = dealer;
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < alive.length; i++) {
      dealSeat = nextAlive(state, dealSeat);
      state.players[dealSeat].hole.push(deck.pop());
    }
  }
  state.deck = deck;

  let smallBlindIndex;
  let bigBlindIndex;
  let firstActor;
  if (alive.length === 2) {
    smallBlindIndex = dealer;
    bigBlindIndex = nextAlive(state, dealer);
    firstActor = dealer;
  } else {
    smallBlindIndex = nextAlive(state, dealer);
    bigBlindIndex = nextAlive(state, smallBlindIndex);
    firstActor = nextAlive(state, bigBlindIndex);
  }
  postBlind(state, smallBlindIndex, state.smallBlind, 'small blind');
  postBlind(state, bigBlindIndex, state.bigBlind, 'big blind');
  state.currentBet = Math.max(...state.players.map((p) => p.bet));

  if (bettingRoundComplete(state)) {
    advanceStreet(state);
  } else {
    state.actorIndex = needsAction(state, firstActor)
      ? firstActor
      : nextActor(state, firstActor);
    state.message = alive.length === 2
      ? `Hand ${state.handNumber}. ${state.players[dealer].name} is dealer/small blind.`
      : `Hand ${state.handNumber}. ${state.players[dealer].name} is dealer. ${state.players[state.actorIndex].name} to act.`;
  }
  return state;
}

function chipLeader(state) {
  let leader = null;
  for (const player of state.players) {
    if (leader === null || player.stack > state.players[leader].stack) leader = player.id;
  }
  return leader;
}

function postBlind(state, playerIndex, amount, label) {
  const player = state.players[playerIndex];
  const posted = Math.min(amount, player.stack);
  player.stack -= posted;
  player.bet += posted;
  player.totalBet += posted;
  player.allIn = player.stack === 0;
  player.lastAction = `${label} ${posted}`;
  log(state, playerIndex, 'blind', posted, `${player.name} posts ${label} ${posted}.`);
}

function log(state, playerIndex, action, amount, text) {
  state.history.push({
    hand: state.handNumber,
    street: state.street,
    player: playerIndex,
    action,
    amount,
    text,
  });
  if (state.history.length > 300) state.history.splice(0, state.history.length - 300);
}

export function legalActions(state, playerIndex) {
  if (state.street === 'complete' || state.street === 'runout' || state.actorIndex !== playerIndex) return [];
  const player = state.players[playerIndex];
  if (!canAct(state, playerIndex)) return [];
  const call = toCall(state, playerIndex);
  const actions = [];

  if (call > 0) {
    actions.push({ type: 'fold' });
    actions.push({ type: 'call', amount: Math.min(call, player.stack) });
  } else {
    actions.push({ type: 'check' });
  }

  const maxRaiseTo = player.bet + player.stack;
  const opponentCanAct = state.players.some(
    (p) => p.id !== playerIndex && canAct(state, p.id),
  );
  // A short all-in does not reopen betting for a player who already acted
  // since the last full raise.
  const bettingReopened = !state.actedSinceFullRaise[playerIndex];
  if (opponentCanAct && bettingReopened && maxRaiseTo > state.currentBet) {
    actions.push({
      type: 'raise',
      minRaiseTo: Math.min(state.currentBet + state.minRaise, maxRaiseTo),
      maxRaiseTo,
    });
  }
  return actions;
}

/** @returns {LegalActionSummary} */
export function legalActionSummary(state, playerIndex) {
  const player = state.players[playerIndex];
  const legal = legalActions(state, playerIndex);
  const byType = new Map(legal.map((action) => [action.type, action]));
  const raise = byType.get('raise');
  return {
    isTurn: state.actorIndex === playerIndex && state.street !== 'complete',
    canFold: byType.has('fold'),
    canCheck: byType.has('check'),
    callAmount: byType.get('call')?.amount ?? 0,
    canBet: Boolean(raise) && state.currentBet === 0,
    canRaise: Boolean(raise) && state.currentBet > 0,
    minRaise: raise?.minRaiseTo ?? null,
    maxRaise: raise?.maxRaiseTo ?? null,
    allInAmount: player.bet + player.stack,
  };
}

export function clampRaiseAmount(state, playerIndex, amount) {
  const summary = legalActionSummary(state, playerIndex);
  if (summary.minRaise === null || summary.maxRaise === null) return null;
  const numeric = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : summary.minRaise;
  return Math.min(summary.maxRaise, Math.max(summary.minRaise, numeric));
}

export function resetStacks(state) {
  state.street = 'complete';
  state.board = [];
  state.deck = [];
  state.currentBet = 0;
  state.actorIndex = null;
  state.result = null;
  state.matchWinner = null;
  state.tournamentAdvance = false;
  state.gameOver = false;
  state.blindLevel = 0;
  state.smallBlind = state.baseSmallBlind ?? state.smallBlind;
  state.bigBlind = state.baseBigBlind ?? state.bigBlind;
  state.minRaise = state.bigBlind;
  state.runoutNext = null;
  for (const player of state.players) {
    player.stack = state.startingStack;
    player.hole = [];
    player.bet = 0;
    player.totalBet = 0;
    player.folded = false;
    player.allIn = false;
    player.lastAction = '';
  }
  state.message = `New match. Stacks reset to ${state.startingStack}.`;
  return state;
}

export function rebuyPlayer(state, playerIndex) {
  if (state.mode === 'tournament' || state.street !== 'complete' || state.matchWinner !== null || state.gameOver) return false;
  const player = state.players[playerIndex];
  if (player.stack >= state.startingStack) return false;
  player.stack = state.startingStack;
  state.message = `${player.name} rebuys to ${state.startingStack}.`;
  return true;
}

export function applyAction(state, playerIndex, action) {
  if (state.street === 'complete') throw new Error('Hand is complete');
  if (state.street === 'runout') throw new Error('Hand is in all-in runout');
  if (state.actorIndex !== playerIndex) throw new Error('Not this player\'s turn');
  const player = state.players[playerIndex];
  const call = toCall(state, playerIndex);

  if (action.type === 'fold') {
    if (call <= 0) throw new Error('Cannot fold when checking is free');
    player.folded = true;
    player.lastAction = 'Fold';
    state.acted[playerIndex] = true;
    state.actedSinceFullRaise[playerIndex] = true;
    log(state, playerIndex, 'fold', 0, `${player.name} folds.`);
    const remaining = nonFoldedIndices(state);
    if (remaining.length === 1) {
      settle(state, remaining, 'fold');
      return state;
    }
  } else if (action.type === 'check') {
    if (call !== 0) throw new Error('Cannot check facing a bet');
    player.lastAction = 'Check';
    state.acted[playerIndex] = true;
    state.actedSinceFullRaise[playerIndex] = true;
    log(state, playerIndex, 'check', 0, `${player.name} checks.`);
  } else if (action.type === 'call') {
    if (call <= 0) throw new Error('Nothing to call');
    const amount = Math.min(call, player.stack);
    moveChips(player, amount);
    player.lastAction = player.allIn ? `Call all-in ${player.bet}` : `Call ${amount}`;
    state.acted[playerIndex] = true;
    state.actedSinceFullRaise[playerIndex] = true;
    log(state, playerIndex, 'call', amount, `${player.name} calls ${amount}.`);
  } else if (action.type === 'raise') {
    const raiseTo = Math.floor(action.amount);
    const legal = legalActions(state, playerIndex).find((a) => a.type === 'raise');
    if (!legal) throw new Error('Raise is not legal here');
    if (raiseTo <= state.currentBet || raiseTo > legal.maxRaiseTo) {
      throw new Error(`Raise must be to ${legal.minRaiseTo}-${legal.maxRaiseTo}`);
    }
    if (raiseTo < state.currentBet + state.minRaise && raiseTo !== legal.maxRaiseTo) {
      throw new Error(`Minimum raise is to ${state.currentBet + state.minRaise}`);
    }
    const previousBet = state.currentBet;
    const amount = raiseTo - player.bet;
    moveChips(player, amount);
    const raiseSize = raiseTo - previousBet;
    const isFullRaise = raiseSize >= state.minRaise;
    if (isFullRaise) {
      state.minRaise = raiseSize;
      state.actedSinceFullRaise = Array(state.players.length).fill(false);
    }
    state.currentBet = raiseTo;
    player.lastAction = player.allIn
      ? `All-in to ${raiseTo}`
      : previousBet === 0
        ? `Bet ${raiseTo}`
        : `Raise to ${raiseTo}`;
    state.acted = Array(state.players.length).fill(false);
    state.acted[playerIndex] = true;
    state.actedSinceFullRaise[playerIndex] = true;
    log(
      state,
      playerIndex,
      previousBet === 0 ? 'bet' : 'raise',
      raiseTo,
      `${player.name} ${previousBet === 0 ? 'bets' : 'raises to'} ${raiseTo}.`,
    );
  } else {
    throw new Error(`Unknown action: ${action.type}`);
  }

  if (bettingRoundComplete(state)) {
    advanceStreet(state);
  } else {
    state.actorIndex = nextActor(state, playerIndex);
    if (state.actorIndex === null) {
      advanceStreet(state);
    } else {
      state.message = `${state.players[state.actorIndex].name} to act.`;
    }
  }
  return state;
}

function moveChips(player, amount) {
  player.stack -= amount;
  player.bet += amount;
  player.totalBet += amount;
  player.allIn = player.stack === 0;
}

function bettingRoundComplete(state) {
  const active = nonFoldedIndices(state);
  if (active.length <= 1) return true;
  return active.every((index) => {
    const player = state.players[index];
    return player.allIn || (state.acted[index] && player.bet === state.currentBet);
  });
}

function advanceStreet(state) {
  const active = nonFoldedIndices(state);
  if (active.length === 1) {
    settle(state, active, 'fold');
    return;
  }
  const canActCount = active.filter((index) => canAct(state, index)).length;
  const someoneAllIn = active.some((index) => state.players[index].allIn);
  if (state.street === 'river') {
    if (someoneAllIn) {
      state.street = 'runout';
      state.runoutNext = 'showdown';
      state.actorIndex = null;
      state.message = 'All-in. Showdown…';
      return;
    }
    showdown(state);
    return;
  }

  const nextStreet = STREETS[STREETS.indexOf(state.street) + 1];
  if (canActCount <= 1) {
    state.street = 'runout';
    state.runoutNext = nextStreet;
    state.actorIndex = null;
    state.message = `All-in. Dealing the ${nextStreet}…`;
    return;
  }

  dealStreet(state, nextStreet);
  state.actorIndex = nextIndex(state, state.dealerIndex, (index) => canAct(state, index));
  state.message = `${capitalize(nextStreet)}: ${formatCards(state.board)}. ${state.players[state.actorIndex].name} to act.`;
}

function dealStreet(state, nextStreet) {
  state.street = nextStreet;
  if (nextStreet === 'flop') state.board.push(state.deck.pop(), state.deck.pop(), state.deck.pop());
  if (nextStreet === 'turn' || nextStreet === 'river') state.board.push(state.deck.pop());
  for (const player of state.players) {
    player.bet = 0;
    if (player.folded) player.lastAction = player.hole.length ? 'Fold' : 'Eliminated';
    else player.lastAction = player.allIn ? 'All-in' : '';
  }
  state.currentBet = 0;
  state.minRaise = state.bigBlind;
  state.acted = Array(state.players.length).fill(false);
  state.actedSinceFullRaise = Array(state.players.length).fill(false);
  log(state, null, 'street', 0, `${capitalize(nextStreet)} dealt.`);
}

// Advance an all-in runout one visible step. UI calls this on a timer so the
// flop/turn/river/showdown are revealed street by street; tests/tools can
// call it in a loop. State persists mid-runout for reload/offline resume.
export function advanceRunout(state) {
  if (state.street !== 'runout') return state;
  if (state.runoutNext === 'showdown' || state.board.length >= 5) {
    state.runoutNext = null;
    showdown(state);
    return state;
  }
  const nextStreet = state.runoutNext;
  dealStreet(state, nextStreet);
  state.street = 'runout';
  state.actorIndex = null;
  state.runoutNext = state.board.length >= 5
    ? 'showdown'
    : STREETS[STREETS.indexOf(nextStreet) + 1];
  state.message = state.runoutNext === 'showdown'
    ? 'All-in. Showdown…'
    : `All-in. Dealing the ${state.runoutNext}…`;
  return state;
}

export function finishRunout(state) {
  let guard = 0;
  while (state.street === 'runout' && guard++ < 10) advanceRunout(state);
  return state;
}

function showdown(state) {
  while (state.board.length < 5) state.board.push(state.deck.pop());
  const evaluations = state.players.map((player) =>
    !player.folded && player.hole.length > 0
      ? evaluateHand([...player.hole, ...state.board])
      : null,
  );
  settle(state, null, 'showdown', evaluations);
}

function settle(state, foldWinners, type, evaluations = null) {
  const levels = [...new Set(state.players.map((p) => p.totalBet).filter((n) => n > 0))]
    .sort((a, b) => a - b);
  let previousLevel = 0;
  let pot = 0;
  let returned = 0;
  const winnersSet = new Set();
  const awards = {};
  const returnedAwards = {};
  let awardedLevels = 0;

  for (const level of levels) {
    const contributors = state.players.filter((p) => p.totalBet >= level);
    const amount = (level - previousLevel) * contributors.length;
    previousLevel = level;
    if (amount <= 0) continue;

    if (contributors.length === 1) {
      // Sole contributor at this level: uncalled excess is returned, even
      // if that player later folded to a smaller matched amount.
      contributors[0].stack += amount;
      returnedAwards[contributors[0].id] = (returnedAwards[contributors[0].id] || 0) + amount;
      returned += amount;
      continue;
    }

    const eligible = contributors.filter((p) => !p.folded && p.hole.length > 0);
    if (eligible.length === 0) {
      // Dead money with no eligible winner at this level is returned
      // proportionally to its contributors rather than disappearing.
      const share = Math.floor(amount / contributors.length);
      let remainder = amount - share * contributors.length;
      for (const contributor of contributors) {
        const award = share + (remainder-- > 0 ? 1 : 0);
        contributor.stack += award;
        returnedAwards[contributor.id] = (returnedAwards[contributor.id] || 0) + award;
      }
      returned += amount;
      continue;
    }

    let potWinners;
    if (type === 'fold') {
      potWinners = eligible.filter((p) => foldWinners.includes(p.id));
    } else {
      const best = Math.max(...eligible.map((p) => evaluations[p.id].score));
      potWinners = eligible.filter((p) => evaluations[p.id].score === best);
    }
    if (potWinners.length === 0) potWinners = eligible;

    pot += amount;
    awardedLevels += 1;
    const share = Math.floor(amount / potWinners.length);
    let remainder = amount - share * potWinners.length;
    // Odd chips go to the first winner(s) after the dealer.
    const orderedWinners = [...potWinners].sort((a, b) => {
      const distance = (p) => (p.id - state.dealerIndex - 1 + state.players.length) % state.players.length;
      return distance(a) - distance(b);
    });
    for (const winner of orderedWinners) {
      const award = share + (remainder-- > 0 ? 1 : 0);
      winner.stack += award;
      awards[winner.id] = (awards[winner.id] || 0) + award;
      winnersSet.add(winner.id);
    }
  }

  const winners = [...winnersSet].sort((a, b) => a - b);
  const handNames = state.players.map((player) =>
    evaluations && evaluations[player.id] ? evaluations[player.id].name : null,
  );
  let description;
  if (type === 'fold') {
    description = `${state.players[winners[0]].name} wins ${pot} by fold.`;
  } else if (winners.length > 1 && awardedLevels > 1) {
    description = `Pot ${pot}.`;
  } else if (winners.length > 1) {
    const names = winners.map((index) => state.players[index].name).join(' and ');
    description = `Split pot ${pot}. ${names} win with ${handNames[winners[0]]}.`;
  } else {
    description = `${state.players[winners[0]].name} wins ${pot} with ${handNames[winners[0]]}.`;
  }
  const awardText = Object.entries(awards)
    .map(([id, amount]) => `${state.players[id].name} +${amount}`)
    .join(', ');
  if (awardText && Object.keys(awards).length > 1) description += ` Awards: ${awardText}.`;
  if (returned > 0) description += ` ${returned} uncalled returned.`;

  state.result = {
    type,
    winners,
    pot,
    returned,
    awards,
    returnedAwards,
    handNames,
    description,
  };
  state.street = 'complete';
  state.actorIndex = null;
  state.currentBet = 0;
  state.runoutNext = null;
  for (const player of state.players) {
    player.bet = 0;
    player.totalBet = 0;
  }

  const alive = aliveIndices(state);
  state.tournamentAdvance = false;
  if (state.players[0].stack <= 0) {
    state.gameOver = true;
    state.matchWinner = alive.length === 1 ? alive[0] : chipLeader(state);
    description += ' You are eliminated. Game over.';
  } else if (alive.length === 1) {
    state.matchWinner = alive[0];
    if (state.mode === 'tournament' && alive[0] === 0 && state.tournamentStage < 3) {
      state.tournamentAdvance = true;
      state.gameOver = false;
      description += ` You win tournament stage ${state.tournamentStage} and advance.`;
    } else if (state.mode === 'tournament' && alive[0] === 0) {
      state.gameOver = true;
      description += ' You win the tournament.';
    } else {
      state.gameOver = true;
      description += ` ${state.players[alive[0]].name} wins the match.`;
    }
  } else {
    state.matchWinner = null;
    state.gameOver = false;
  }
  state.result.description = description;
  state.message = description;
  log(state, null, 'result', pot, description);
}

// The only view an AI (or training helper) is allowed to use for a player.
// It deliberately excludes the opponent's hole cards and the undealt deck.
export function viewForPlayer(state, playerIndex) {
  const player = state.players[playerIndex];
  const opponents = state.players
    .filter((p) => p.id !== playerIndex)
    .map((p) => ({
      id: p.id,
      name: p.name,
      isAI: p.isAI,
      stack: p.stack,
      bet: p.bet,
      totalBet: p.totalBet,
      folded: p.folded,
      allIn: p.allIn,
      lastAction: p.lastAction,
    }));
  const activeOpponents = opponents.filter((p) => !p.folded).length;
  const alive = aliveIndices(state);
  const dealerPosition = alive.indexOf(state.dealerIndex);
  const playerPosition = alive.indexOf(playerIndex);
  const positionFromDealer = dealerPosition >= 0 && playerPosition >= 0
    ? (playerPosition - dealerPosition + alive.length) % alive.length
    : null;
  const inPosition = playerIndex === state.dealerIndex ||
    (alive.length >= 4 && positionFromDealer === alive.length - 1);
  return {
    playerIndex,
    playerCount: state.players.length,
    mode: state.mode,
    tournamentStage: state.tournamentStage,
    blindLevel: state.blindLevel,
    dealerIndex: state.dealerIndex,
    inPosition,
    positionFromDealer,
    aliveCount: alive.length,
    street: state.street,
    board: [...state.board],
    hole: [...player.hole],
    stack: player.stack,
    opponentStack: opponents.length ? Math.max(...opponents.map((p) => p.stack)) : 0,
    bet: player.bet,
    opponentBet: opponents.length ? Math.max(...opponents.map((p) => p.bet)) : 0,
    totalBet: player.totalBet,
    opponentTotalBet: opponents.length ? Math.max(...opponents.map((p) => p.totalBet)) : 0,
    opponents,
    activeOpponents,
    pot: potSize(state),
    currentBet: state.currentBet,
    minRaise: state.minRaise,
    toCall: toCall(state, playerIndex),
    smallBlind: state.smallBlind,
    bigBlind: state.bigBlind,
    legalActions: legalActions(state, playerIndex),
    legalSummary: legalActionSummary(state, playerIndex),
    history: state.history
      .filter((entry) => entry.hand === state.handNumber)
      .map(({ street, player: actor, action, amount }) => ({ street, player: actor, action, amount })),
  };
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
