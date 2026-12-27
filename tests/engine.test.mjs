import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCards, parseCards } from '../js/cards.js';
import {
  advanceRunout,
  applyAction,
  clampRaiseAmount,
  createGame,
  finishRunout,
  legalActionSummary,
  legalActions,
  potSize,
  rebuyPlayer,
  resetStacks,
  startHand,
  viewForPlayer,
} from '../js/engine.js';

function newHand(seed = 7) {
  const state = createGame({ seed });
  startHand(state);
  return state;
}

test('heads-up blinds and preflop order: dealer is small blind and acts first', () => {
  const state = newHand();
  assert.equal(state.dealerIndex, 0);
  assert.equal(state.players[0].bet, 5);
  assert.equal(state.players[1].bet, 10);
  assert.equal(state.actorIndex, 0);
  assert.equal(potSize(state), 15);
});

test('dealer alternates and big blind acts first postflop', () => {
  const state = newHand();
  applyAction(state, 0, { type: 'call' });
  applyAction(state, 1, { type: 'check' });
  assert.equal(state.street, 'flop');
  assert.equal(state.board.length, 3);
  assert.equal(state.actorIndex, 1);

  applyAction(state, 1, { type: 'check' });
  applyAction(state, 0, { type: 'check' });
  assert.equal(state.street, 'turn');
  applyAction(state, 1, { type: 'check' });
  applyAction(state, 0, { type: 'check' });
  assert.equal(state.street, 'river');
  applyAction(state, 1, { type: 'check' });
  applyAction(state, 0, { type: 'check' });
  assert.equal(state.street, 'complete');
  assert.equal(state.result.type, 'showdown');

  const firstDealer = state.dealerIndex;
  startHand(state);
  assert.equal(state.dealerIndex, 1 - firstDealer);
});

test('minimum raise is enforced', () => {
  const state = newHand();
  assert.throws(() => applyAction(state, 0, { type: 'raise', amount: 15 }), /Minimum raise/);
  applyAction(state, 0, { type: 'raise', amount: 30 });
  assert.equal(state.currentBet, 30);
  assert.equal(state.minRaise, 20);
  assert.throws(() => applyAction(state, 1, { type: 'raise', amount: 40 }), /Minimum raise/);
});

test('fold awards matched pot and returns uncalled excess', () => {
  const state = newHand();
  applyAction(state, 0, { type: 'raise', amount: 100 });
  const heroStackBeforeFold = state.players[0].stack;
  applyAction(state, 1, { type: 'fold' });
  assert.equal(state.result.type, 'fold');
  assert.equal(state.result.pot, 20); // 10 matched from each
  assert.equal(state.result.returned, 90);
  assert.equal(state.players[0].stack, heroStackBeforeFold + 110);
});

test('all-in call enters runout and reveals streets one step at a time', () => {
  const state = createGame({ seed: 11, startingStack: 100 });
  startHand(state);
  applyAction(state, 0, { type: 'raise', amount: 100 });
  applyAction(state, 1, { type: 'call' });
  assert.equal(state.street, 'runout');
  assert.equal(state.board.length, 0);
  advanceRunout(state);
  assert.equal(state.street, 'runout');
  assert.equal(state.board.length, 3);
  advanceRunout(state);
  assert.equal(state.board.length, 4);
  advanceRunout(state);
  assert.equal(state.board.length, 5);
  assert.equal(state.street, 'runout');
  advanceRunout(state);
  assert.equal(state.street, 'complete');
  assert.equal(state.result.type, 'showdown');
  assert.equal(state.players[0].stack + state.players[1].stack, 200);
});

test('busting the AI wins the match and blocks another hand until reset', () => {
  const state = createGame({ seed: 11, startingStack: 100 });
  startHand(state);
  state.players[0].hole = parseCards('As Ah');
  state.players[1].hole = parseCards('7c 2d');
  const board = parseCards('Ks Qs Js Ts 3c'); // hero makes Broadway
  const used = new Set([...state.players[0].hole, ...state.players[1].hole, ...board]);
  const rest = Array.from({ length: 52 }, (_, i) => i).filter((c) => !used.has(c));
  // Deck pops from the end: flop Ks Qs Js, turn Ts, river 3c.
  state.deck = [...rest, board[4], board[3], board[2], board[1], board[0]];
  applyAction(state, 0, { type: 'raise', amount: 100 });
  applyAction(state, 1, { type: 'call' });
  finishRunout(state);
  assert.equal(state.players[1].stack, 0);
  assert.equal(state.matchWinner, 0);
  assert.throws(() => startHand(state), /Match is over/);
  resetStacks(state);
  assert.equal(state.matchWinner, null);
  assert.equal(state.players[1].stack, 100);
});

test('legal actions reflect facing a bet', () => {
  const state = newHand();
  const types = legalActions(state, 0).map((a) => a.type);
  assert.deepEqual(types, ['fold', 'call', 'raise']);
});

test('AI view hides opponent hole cards and deck', () => {
  const state = newHand();
  const view = viewForPlayer(state, 1);
  assert.deepEqual(view.hole, state.players[1].hole);
  assert.equal('deck' in view, false);
  const serialized = JSON.stringify(view);
  for (const card of state.players[0].hole) {
    assert.equal(view.hole.includes(card), false);
  }
  assert.equal(serialized.includes(formatCards(state.players[0].hole)), false);
});


test('legal action summary exposes check/call/raise bounds', () => {
  const state = newHand();
  const summary = legalActionSummary(state, 0);
  assert.equal(summary.isTurn, true);
  assert.equal(summary.canFold, true);
  assert.equal(summary.canCheck, false);
  assert.equal(summary.callAmount, 5);
  assert.equal(summary.canBet, false);
  assert.equal(summary.canRaise, true);
  assert.equal(summary.minRaise, 20);
  assert.equal(summary.maxRaise, 1000);
  assert.equal(summary.allInAmount, 1000);
});

test('raise amount clamping respects min and all-in max', () => {
  const state = newHand();
  assert.equal(clampRaiseAmount(state, 0, 1), 20);
  assert.equal(clampRaiseAmount(state, 0, 55), 55);
  assert.equal(clampRaiseAmount(state, 0, 99999), 1000);
  assert.equal(clampRaiseAmount(state, 1, 100), null); // not AI turn
});

test('reset stacks and rebuy work between hands', () => {
  const state = newHand();
  state.players[0].stack = 120;
  assert.equal(rebuyPlayer(state, 0), false); // mid-hand
  resetStacks(state);
  assert.equal(state.street, 'complete');
  assert.equal(state.players[0].stack, 1000);
  assert.equal(state.players[1].stack, 1000);
  state.players[0].stack = 250;
  assert.equal(rebuyPlayer(state, 0), true);
  assert.equal(state.players[0].stack, 1000);
});

test('four-player blinds, action order, folds, and street progression', () => {
  const state = createGame({ seed: 19, playerCount: 4 });
  assert.deepEqual(state.players.map((p) => p.name), ['You', 'AI 1', 'AI 2', 'AI 3']);
  startHand(state);
  assert.equal(state.dealerIndex, 0);
  assert.equal(state.players[1].bet, 5);
  assert.equal(state.players[2].bet, 10);
  assert.equal(state.actorIndex, 3);

  applyAction(state, 3, { type: 'call' });
  applyAction(state, 0, { type: 'call' });
  applyAction(state, 1, { type: 'call' });
  applyAction(state, 2, { type: 'check' });
  assert.equal(state.street, 'flop');
  assert.equal(state.actorIndex, 1);

  applyAction(state, 1, { type: 'raise', amount: 20 });
  applyAction(state, 2, { type: 'fold' });
  assert.equal(state.street, 'flop'); // hand continues with 3 players
  applyAction(state, 3, { type: 'call' });
  applyAction(state, 0, { type: 'fold' });
  assert.equal(state.street, 'turn');
  assert.equal(state.actorIndex, 1);
  assert.equal(state.players[2].folded, true);
  assert.equal(state.players[0].folded, true);
});

test('multiway side pots conserve chips and handNames align to seats', () => {
  const state = createGame({ seed: 23, playerCount: 3, startingStack: 100 });
  startHand(state);
  state.street = 'river';
  state.board = parseCards('Qs Js Ts 3c 2d');
  state.players[0].hole = parseCards('As Ah');
  state.players[1].hole = parseCards('7c 2h');
  state.players[2].hole = parseCards('Kd Kh');
  const totals = [100, 50, 100];
  state.players.forEach((player, index) => {
    player.totalBet = totals[index];
    player.bet = 0;
    player.stack = 100 - totals[index];
    player.allIn = player.stack === 0;
    player.folded = false;
  });
  state.currentBet = 0;
  state.acted = [true, false, true];
  state.actedSinceFullRaise = [true, false, true];
  state.actorIndex = 1;
  applyAction(state, 1, { type: 'check' });
  finishRunout(state);
  assert.equal(state.street, 'complete');
  assert.deepEqual(state.result.winners, [0]);
  assert.equal(state.result.pot, 250);
  assert.equal(state.players.reduce((sum, p) => sum + p.stack, 0), 300);
  assert.equal(state.result.handNames.length, 3);
  assert.equal(state.players[0].stack, 250);
});

test('tournament blinds rise as players are eliminated', () => {
  const state = createGame({
    seed: 29,
    playerCount: 4,
    mode: 'tournament',
    tournamentStage: 1,
    startingStack: 100,
    smallBlind: 5,
    bigBlind: 10,
  });
  state.players[1].stack = 0;
  startHand(state);
  assert.equal(state.blindLevel, 1);
  assert.equal(state.smallBlind, 10);
  assert.equal(state.bigBlind, 15);
  assert.deepEqual(state.players[1].hole, []);
  assert.equal(state.players[1].folded, true);
  assert.equal(state.dealerIndex, 0);
  assert.equal(state.players[2].bet, 10);
  assert.equal(state.players[3].bet, 15);
  assert.equal(state.actorIndex, 0);
});

test('tournament stage advance and hero elimination game over', () => {
  const advancing = createGame({
    seed: 31,
    playerCount: 2,
    mode: 'tournament',
    tournamentStage: 2,
    startingStack: 100,
  });
  startHand(advancing);
  advancing.players[0].hole = parseCards('As Ah');
  advancing.players[1].hole = parseCards('7c 2d');
  const board = parseCards('Ks Qs Js Ts 3c');
  const used = new Set([...advancing.players[0].hole, ...advancing.players[1].hole, ...board]);
  const rest = Array.from({ length: 52 }, (_, i) => i).filter((c) => !used.has(c));
  advancing.deck = [...rest, board[4], board[3], board[2], board[1], board[0]];
  applyAction(advancing, 0, { type: 'raise', amount: 100 });
  applyAction(advancing, 1, { type: 'call' });
  finishRunout(advancing);
  assert.equal(advancing.matchWinner, 0);
  assert.equal(advancing.tournamentAdvance, true);
  assert.equal(advancing.gameOver, false);

  const eliminated = createGame({
    seed: 37,
    playerCount: 3,
    mode: 'tournament',
    tournamentStage: 1,
    startingStack: 100,
  });
  eliminated.players[0].stack = 0;
  eliminated.players[1].stack = 150;
  eliminated.players[2].stack = 50;
  startHand(eliminated);
  assert.equal(eliminated.gameOver, true);
  assert.equal(eliminated.tournamentAdvance, false);
  assert.equal(eliminated.matchWinner, 1);
});


test('settlement itemizes awards and clears bets so chips are not double-counted', () => {
  const state = createGame({ seed: 41, playerCount: 4, mode: 'tournament', startingStack: 100 });
  startHand(state);
  const totalBefore = state.players.reduce((sum, p) => sum + p.stack + p.totalBet, 0);
  let guard = 0;
  while (state.street !== 'complete' && guard++ < 100) {
    if (state.street === 'runout') {
      advanceRunout(state);
      continue;
    }
    const actor = state.actorIndex;
    const legal = legalActions(state, actor);
    applyAction(state, actor, legal.find((a) => a.type === 'check') || legal.find((a) => a.type === 'call') || legal[0]);
  }
  assert.equal(state.street, 'complete');
  assert.ok(state.result.awards);
  assert.equal(Object.values(state.result.awards).reduce((a, b) => a + b, 0), state.result.pot);
  assert.ok(state.players.every((p) => p.bet === 0 && p.totalBet === 0));
  assert.equal(state.players.reduce((sum, p) => sum + p.stack, 0), totalBefore);
});


test('random start can move dealer away from hero', () => {
  const dealers = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const state = createGame({ seed, playerCount: 6, randomStart: true });
    startHand(state);
    dealers.add(state.dealerIndex);
  }
  assert.ok(dealers.size > 1);
});

test('v1.2.0 odd chip goes left of dealer and side pot wording', () => {
  const state = createGame({ seed: 41, playerCount: 3, startingStack: 100 });
  startHand(state);
  state.dealerIndex = 0;
  state.street = 'river';
  state.board = parseCards('Qs Js Ts 3c 2d');
  state.players[0].hole = parseCards('As Ah');
  state.players[1].hole = parseCards('Ad Ac');
  state.players[2].hole = parseCards('7c 2h');
  const totals = [50, 50, 49];
  state.players.forEach((player, index) => { player.totalBet = totals[index]; player.bet = 0; player.stack = 100 - totals[index]; player.folded = false; player.allIn = false; });
  state.currentBet = 0; state.acted = [true,true,true]; state.actedSinceFullRaise = [true,true,true]; state.actorIndex = 2;
  applyAction(state, 2, { type: 'check' });
  assert.equal(state.result.awards[1], state.result.awards[0] + 1);
});
