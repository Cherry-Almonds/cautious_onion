// Usage:
//   node tools/simulate-ai.mjs [hands] [difficultyA] [difficultyB|calling-station|tight-passive|random] [seed] [playerCount]
// Examples:
//   node tools/simulate-ai.mjs 200 normal normal
//   node tools/simulate-ai.mjs 200 hard calling-station
//
// Stacks reset to 100 BB every hand so bb/100 is not distorted by busts/rebuys.
// Dealer alternates. This is a tuning smoke test, not a solver-grade benchmark:
// poker variance is huge, so use thousands of hands before trusting small edges.

import { createRng } from '../js/cards.js';
import { applyAction, createGame, finishRunout, resetStacks, startHand, viewForPlayer } from '../js/engine.js';
import { chooseAiAction, chooseBaselineAction } from '../js/ai.js';

const hands = Number(process.argv[2] || 100);
const kindA = process.argv[3] || 'normal';
const kindB = process.argv[4] || 'normal';
const seed = Number(process.argv[5] || 20261224);
const playerCount = Math.min(6, Math.max(2, Number(process.argv[6] || 2)));
const baselines = new Set(['calling-station', 'tight-passive', 'random']);

const state = createGame({ seed, playerCount });
const rng = createRng(seed ^ 0x9e3779b9);
let netA = 0;
let showdowns = 0;
let folds = 0;

const simulationCaps = { easy: 100, normal: 200, hard: 350 };
function decide(view, kind) {
  if (baselines.has(kind)) return chooseBaselineAction(view, kind, rng);
  return chooseAiAction(view, {
    difficulty: kind,
    simulations: simulationCaps[kind] || 500,
    rng,
  });
}
const startedAt = Date.now();
console.log(`Simulating ${hands} hands, ${playerCount} players, A=${kindA} B=${kindB} seed=${seed}...`);

for (let hand = 0; hand < hands; hand++) {
  resetStacks(state);
  startHand(state);
  const startStackA = state.players[0].stack + state.players[0].totalBet;
  let guard = 0;
  while (state.street !== 'complete' && guard++ < 200) {
    const actor = state.actorIndex;
    const decision = decide(viewForPlayer(state, actor), actor === 0 ? kindA : kindB);
    applyAction(state, actor, decision);
    if (state.street === 'runout') finishRunout(state);
  }
  if (state.street !== 'complete') throw new Error(`Hand ${hand + 1} did not complete`);
  netA += state.players[0].stack - startStackA;
  if (state.result.type === 'showdown') showdowns++;
  else folds++;
  if ((hand + 1) % 10 === 0 || hand + 1 === hands) {
    console.log(`...${hand + 1}/${hands} hands netA=${netA} elapsed=${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
  }
}

const bbPer100 = (netA / state.bigBlind / hands) * 100;
console.log(
  `hands=${hands} players=${playerCount} A=${kindA} B=${kindB} seed=${seed} netA=${netA} chips ` +
  `bb/100=${bbPer100.toFixed(1)} showdowns=${showdowns} folds=${folds}`,
);
