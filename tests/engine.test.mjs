import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCards } from '../js/cards.js';
import {
  applyAction,
  createGame,
  legalActions,
  potSize,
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

test('all-in call runs out the board to showdown', () => {
  const state = createGame({ seed: 11, startingStack: 100 });
  startHand(state);
  applyAction(state, 0, { type: 'raise', amount: 100 });
  applyAction(state, 1, { type: 'call' });
  assert.equal(state.street, 'complete');
  assert.equal(state.board.length, 5);
  assert.equal(state.result.type, 'showdown');
  assert.equal(state.players[0].stack + state.players[1].stack, 200);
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
