import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, parseCards } from '../js/cards.js';
import { applyAction, createGame, finishRunout, resetStacks, startHand, viewForPlayer } from '../js/engine.js';
import { chooseAiAction, estimateEquity, preflopStrength } from '../js/ai.js';

function fakeView(overrides = {}) {
  return {
    playerIndex: 1,
    dealerIndex: 0,
    inPosition: false,
    street: 'preflop',
    board: [],
    hole: parseCards('As Ah'),
    stack: 990,
    opponentStack: 995,
    bet: 10,
    opponentBet: 5,
    totalBet: 10,
    opponentTotalBet: 5,
    pot: 15,
    currentBet: 10,
    minRaise: 10,
    toCall: 5,
    smallBlind: 5,
    bigBlind: 10,
    legalActions: [
      { type: 'fold' },
      { type: 'call', amount: 5 },
      { type: 'raise', minRaiseTo: 20, maxRaiseTo: 1000 },
    ],
    history: [],
    ...overrides,
  };
}

test('preflop strength ranks premium above trash', () => {
  assert.ok(preflopStrength(parseCards('As Ah')) > preflopStrength(parseCards('7c 2d')));
  assert.ok(preflopStrength(parseCards('As Ks')) > preflopStrength(parseCards('As Kd')));
});

test('pocket aces have high equity versus an unknown hand', () => {
  const info = estimateEquity(fakeView(), { simulations: 1200, rng: createRng(99) });
  assert.ok(info.equity > 0.78, `AA equity was ${info.equity}`);
});

test('seven-deuce offsuit has low equity', () => {
  const info = estimateEquity(fakeView({ hole: parseCards('7c 2d') }), {
    simulations: 1200,
    rng: createRng(99),
  });
  assert.ok(info.equity < 0.42, `72o equity was ${info.equity}`);
});

test('river nuts have exact 100% equity', () => {
  const view = fakeView({
    street: 'river',
    hole: parseCards('As Ks'),
    board: parseCards('Qs Js Ts 2c 3d'),
  });
  const info = estimateEquity(view, { rng: createRng(1) });
  assert.equal(info.exact, true);
  assert.equal(info.equity, 1);
});

test('AI does not fold pocket aces to a small raise', () => {
  const decision = chooseAiAction(fakeView(), { difficulty: 'normal', rng: createRng(5) });
  assert.notEqual(decision.type, 'fold');
  assert.ok(decision.diagnostics.equity > 0.7);
});

test('AI folds weak hand to a huge river bet usually', () => {
  const view = fakeView({
    street: 'river',
    hole: parseCards('7c 2d'),
    board: parseCards('As Kd Qh Js 9c'),
    pot: 1010,
    currentBet: 1000,
    bet: 10,
    opponentBet: 1000,
    totalBet: 10,
    opponentTotalBet: 1000,
    toCall: 990,
    stack: 990,
    opponentStack: 0,
    legalActions: [{ type: 'fold' }, { type: 'call', amount: 990 }],
    history: [{ street: 'river', player: 0, action: 'bet', amount: 1000 }],
  });
  const decision = chooseAiAction(view, { difficulty: 'hard', rng: createRng(3) });
  assert.equal(decision.type, 'fold');
});

test('AI can complete full hands through the engine', () => {
  const state = createGame({ seed: 123 });
  const rng = createRng(456);
  for (let hand = 0; hand < 12; hand++) {
    if (state.matchWinner !== null) resetStacks(state);
    startHand(state);
    let guard = 0;
    while (state.street !== 'complete' && guard++ < 100) {
      const actor = state.actorIndex;
      const decision = chooseAiAction(viewForPlayer(state, actor), {
        difficulty: 'easy',
        rng,
      });
      applyAction(state, actor, decision);
      if (state.street === 'runout') finishRunout(state);
    }
    assert.equal(state.street, 'complete');
    assert.equal(state.players[0].stack + state.players[1].stack >= 2000, true);
  }
});

test('multiway equity samples multiple opponents and AI completes a 4-player hand', () => {
  const headsUp = estimateEquity(fakeView({ activeOpponents: 1 }), {
    simulations: 900,
    rng: createRng(77),
  });
  const multiway = estimateEquity(fakeView({ activeOpponents: 3 }), {
    simulations: 900,
    rng: createRng(77),
  });
  assert.equal(multiway.activeOpponents, 3);
  assert.ok(multiway.equity < headsUp.equity);
  assert.ok(multiway.equity > 0.35);

  const state = createGame({ seed: 41, playerCount: 4 });
  const rng = createRng(43);
  startHand(state);
  let guard = 0;
  while (state.street !== 'complete' && guard++ < 200) {
    if (state.street === 'runout') {
      finishRunout(state);
      break;
    }
    const actor = state.actorIndex;
    assert.notEqual(actor, null);
    const view = viewForPlayer(state, actor);
    assert.equal(view.playerCount, 4);
    assert.ok(view.activeOpponents >= 1);
    assert.equal(view.opponents.length, 3);
    const decision = chooseAiAction(view, { difficulty: 'easy', rng });
    applyAction(state, actor, decision);
  }
  assert.equal(state.street, 'complete');
  assert.equal(state.players.reduce((sum, p) => sum + p.stack, 0), 4000);
  assert.equal(state.result.handNames.length, 4);
});

test('v1.2.1 ai diagnostics include spr icm position', () => {
  const state = createGame({ seed: 7, playerCount: 6, mode: 'tournament', startingStack: 100, smallBlind: 5, bigBlind: 10 });
  startHand(state);
  const view = viewForPlayer(state, state.actorIndex);
  const decision = chooseAiAction(view, { difficulty: 'hard', simulations: 50, rng: createRng(9) });
  assert.equal(typeof decision.diagnostics.spr, 'number');
  assert.ok(decision.diagnostics.icmPressure > 0);
  assert.equal(typeof decision.diagnostics.positionAdjustment, 'number');
});
