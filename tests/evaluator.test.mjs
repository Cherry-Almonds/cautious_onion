import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, fullDeck, parseCards, shuffle } from '../js/cards.js';
import { compareHands, evaluateHand, evaluateScore } from '../js/evaluator.js';

test('evaluates categories in order', () => {
  const hands = [
    'As Kd Qc Jh 9s 4d 2c', // high card
    'As Ad Qc Jh 9s 4d 2c', // pair
    'As Ad Qc Qh 9s 4d 2c', // two pair
    'As Ad Ac Jh 9s 4d 2c', // trips
    'As Kd Qc Jh Ts 4d 2c', // straight
    'As Ks Qs Js 9s 4d 2c', // flush
    'As Ad Ac Jh Js 4d 2c', // full house
    'As Ad Ac Ah 9s 4d 2c', // quads
    'As Ks Qs Js Ts 4d 2c', // straight flush
  ].map(parseCards);
  for (let i = 1; i < hands.length; i++) {
    assert.equal(compareHands(hands[i], hands[i - 1]), 1);
  }
});

test('wheel straight loses to six-high straight', () => {
  assert.equal(compareHands(parseCards('As 2d 3c 4h 5s Kd Qc'), parseCards('2s 3d 4c 5h 6s Kd Qc')), -1);
});

test('kickers break pair ties', () => {
  assert.equal(compareHands(parseCards('As Ad Kc Qh 9s 4d 2c'), parseCards('Ah Ac Kd Qs 8h 4s 2d')), 1);
});

test('board can play for a split', () => {
  const board = parseCards('As Ks Qs Js Ts');
  assert.equal(compareHands([...parseCards('2c 3d'), ...board], [...parseCards('4h 5d'), ...board]), 0);
});

test('full house compares trips before pair', () => {
  assert.equal(compareHands(parseCards('Ks Kd Kc 2h 2s 4d 9c'), parseCards('Qs Qd Qc Ah As 4d 9c')), 1);
});

test('evaluateHand names the best hand', () => {
  assert.equal(evaluateHand(parseCards('As Ks Qs Js Ts 2c 3d')).name, 'Straight flush');
});

test('fast score evaluator agrees with combination evaluator on random hands', () => {
  const rng = createRng(20261224);
  for (let i = 0; i < 600; i++) {
    const deck = shuffle(fullDeck(), rng);
    for (const size of [5, 6, 7]) {
      const cards = deck.slice(0, size);
      assert.equal(evaluateScore(cards), evaluateHand(cards).score);
    }
  }
});
