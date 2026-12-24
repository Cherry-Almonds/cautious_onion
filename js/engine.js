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
  return {
    version: 1,
    seed: options.seed ?? 1,
    rngState: (options.seed ?? 1) >>> 0,
    aiRngState: (((options.seed ?? 1) ^ 0x9e3779b9) >>> 0) || 1,
    startingStack,
    smallBlind: options.smallBlind ?? 5,
    bigBlind: options.bigBlind ?? 10,
    handNumber: 0,
    dealerIndex: 1, // startHand flips this, so player 0 deals first
    street: 'complete',
    board: [],
    deck: [],
    players: [
      makePlayer(0, options.heroName ?? 'You', false, startingStack),
      makePlayer(1, options.aiName ?? 'AI', true, startingStack),
    ],
    currentBet: 0,
    minRaise: options.bigBlind ?? 10,
    actorIndex: null,
    acted: [false, false],
    actedSinceFullRaise: [false, false],
    history: [],
    result: null,
    matchWinner: null,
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

export function startHand(state) {
  if (state.matchWinner !== null && state.matchWinner !== undefined) {
    throw new Error('Match is over; reset stacks to start a new match');
  }
  if (state.players.some((player) => player.stack <= 0)) {
    state.matchWinner = state.players[0].stack > 0 ? 0 : 1;
    state.street = 'complete';
    state.actorIndex = null;
    state.message = `${state.players[state.matchWinner].name} wins the match.`;
    return state;
  }
  for (const player of state.players) {
    player.hole = [];
    player.bet = 0;
    player.totalBet = 0;
    player.folded = false;
    player.allIn = false;
    player.lastAction = '';
  }

  state.handNumber += 1;
  state.dealerIndex = 1 - state.dealerIndex;
  state.street = 'preflop';
  state.board = [];
  state.result = null;
  state.runoutNext = null;
  state.currentBet = 0;
  state.minRaise = state.bigBlind;
  state.acted = [false, false];
  state.actedSinceFullRaise = [false, false];

  const rng = createRng(state.rngState);
  const deck = shuffle(fullDeck(), rng);
  state.rngState = rng.state;

  const dealer = state.dealerIndex;
  const other = 1 - dealer;
  // Deal order heads-up: big blind first, dealer/small blind second, repeat.
  state.players[other].hole.push(deck.pop());
  state.players[dealer].hole.push(deck.pop());
  state.players[other].hole.push(deck.pop());
  state.players[dealer].hole.push(deck.pop());
  state.deck = deck;

  postBlind(state, dealer, state.smallBlind, 'small blind');
  postBlind(state, other, state.bigBlind, 'big blind');
  state.currentBet = Math.max(state.players[0].bet, state.players[1].bet);
  state.actorIndex = dealer; // dealer/small blind acts first preflop heads-up
  state.message = `Hand ${state.handNumber}. ${state.players[dealer].name} is dealer/small blind.`;
  return state;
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
  if (state.street === 'complete' || state.actorIndex !== playerIndex) return [];
  const player = state.players[playerIndex];
  const opponent = state.players[1 - playerIndex];
  const call = toCall(state, playerIndex);
  const actions = [];

  if (call > 0) {
    actions.push({ type: 'fold' });
    actions.push({ type: 'call', amount: Math.min(call, player.stack) });
  } else {
    actions.push({ type: 'check' });
  }

  const maxRaiseTo = player.bet + player.stack;
  const facingShortAllIn =
    opponent.allIn && state.currentBet > 0 && state.actedSinceFullRaise[playerIndex];
  if (!opponent.allIn && !facingShortAllIn && maxRaiseTo > state.currentBet) {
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
  if (state.street !== 'complete' || state.matchWinner !== null) return false;
  const player = state.players[playerIndex];
  if (player.stack >= state.startingStack) return false;
  player.stack = state.startingStack;
  state.message = `${player.name} rebuys to ${state.startingStack}.`;
  return true;
}

export function applyAction(state, playerIndex, action) {
  if (state.street === 'complete') throw new Error('Hand is complete');
  if (state.actorIndex !== playerIndex) throw new Error('Not this player\'s turn');
  const player = state.players[playerIndex];
  const opponentIndex = 1 - playerIndex;
  const opponent = state.players[opponentIndex];
  const call = toCall(state, playerIndex);

  if (action.type === 'fold') {
    if (call <= 0) throw new Error('Cannot fold when checking is free');
    player.folded = true;
    player.lastAction = 'Fold';
    log(state, playerIndex, 'fold', 0, `${player.name} folds.`);
    settle(state, [opponentIndex], 'fold');
    return state;
  }

  if (action.type === 'check') {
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
      state.actedSinceFullRaise = [false, false];
    }
    state.currentBet = raiseTo;
    player.lastAction = player.allIn
      ? `All-in to ${raiseTo}`
      : previousBet === 0
        ? `Bet ${raiseTo}`
        : `Raise to ${raiseTo}`;
    state.acted = [false, false];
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
    state.actorIndex = opponentIndex;
    state.message = `${opponent.name} to act.`;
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
  const [a, b] = state.players;
  if (!state.acted[0] || !state.acted[1]) return false;
  return a.bet === b.bet || a.allIn || b.allIn;
}

function advanceStreet(state) {
  const someoneAllIn = state.players.some((p) => p.allIn);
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
  if (someoneAllIn) {
    state.street = 'runout';
    state.runoutNext = nextStreet;
    state.actorIndex = null;
    state.message = `All-in. Dealing the ${nextStreet}…`;
    return;
  }

  dealStreet(state, nextStreet);
  state.actorIndex = 1 - state.dealerIndex; // big blind acts first postflop heads-up
  state.message = `${capitalize(nextStreet)}: ${formatCards(state.board)}. ${state.players[state.actorIndex].name} to act.`;
}

function dealStreet(state, nextStreet) {
  state.street = nextStreet;
  if (nextStreet === 'flop') state.board.push(state.deck.pop(), state.deck.pop(), state.deck.pop());
  if (nextStreet === 'turn' || nextStreet === 'river') state.board.push(state.deck.pop());
  for (const player of state.players) {
    player.bet = 0;
    player.lastAction = player.allIn ? 'All-in' : '';
  }
  state.currentBet = 0;
  state.minRaise = state.bigBlind;
  state.acted = [false, false];
  state.actedSinceFullRaise = [false, false];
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
  const evaluations = state.players.map((p) => evaluateHand([...p.hole, ...state.board]));
  const best = Math.max(evaluations[0].score, evaluations[1].score);
  const winners = evaluations
    .map((evaluation, index) => (evaluation.score === best ? index : -1))
    .filter((index) => index >= 0);
  settle(state, winners, 'showdown', evaluations);
}

function settle(state, winners, type, evaluations = null) {
  const totals = state.players.map((p) => p.totalBet);
  const matched = Math.min(totals[0], totals[1]);
  const excess = Math.abs(totals[0] - totals[1]);
  const excessPlayer = totals[0] > totals[1] ? 0 : 1;
  if (excess > 0) state.players[excessPlayer].stack += excess;

  const pot = matched * 2;
  const share = Math.floor(pot / winners.length);
  for (const winner of winners) state.players[winner].stack += share;

  const handNames = evaluations ? evaluations.map((e) => e.name) : null;
  let description;
  if (type === 'fold') {
    description = `${state.players[winners[0]].name} wins ${pot} by fold.`;
  } else if (winners.length === 2) {
    description = `Split pot ${pot}. Both have ${handNames[0]}.`;
  } else {
    const loser = 1 - winners[0];
    description = `${state.players[winners[0]].name} wins ${pot} with ${handNames[winners[0]]} vs ${handNames[loser]}.`;
  }
  if (excess > 0) description += ` ${excess} uncalled returned.`;

  state.result = {
    type,
    winners,
    pot,
    returned: excess,
    handNames,
    description,
  };
  state.street = 'complete';
  state.actorIndex = null;
  state.currentBet = 0;
  state.runoutNext = null;
  if (state.players[0].stack <= 0 || state.players[1].stack <= 0) {
    state.matchWinner = state.players[0].stack > 0 ? 0 : 1;
    description += ` ${state.players[state.matchWinner].name} wins the match — ${state.players[1 - state.matchWinner].name} is busted.`;
    state.result.description = description;
  }
  state.message = description;
  log(state, null, 'result', pot, description);
}

// The only view an AI (or training helper) is allowed to use for a player.
// It deliberately excludes the opponent's hole cards and the undealt deck.
export function viewForPlayer(state, playerIndex) {
  const player = state.players[playerIndex];
  const opponent = state.players[1 - playerIndex];
  return {
    playerIndex,
    dealerIndex: state.dealerIndex,
    inPosition: playerIndex === state.dealerIndex, // heads-up dealer is in position postflop
    street: state.street,
    board: [...state.board],
    hole: [...player.hole],
    stack: player.stack,
    opponentStack: opponent.stack,
    bet: player.bet,
    opponentBet: opponent.bet,
    totalBet: player.totalBet,
    opponentTotalBet: opponent.totalBet,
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
