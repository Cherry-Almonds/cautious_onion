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
