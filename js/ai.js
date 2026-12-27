import { createRng, fullDeck, rankOf, rankValue, suitOf } from './cards.js';
import { categoryFromScore, evaluateHand, evaluateScore } from './evaluator.js';

export const DIFFICULTIES = {
  easy: { simulations: 400, noise: 0.2, bluffFrequency: 0.04, callMargin: -0.06 },
  normal: { simulations: 1500, noise: 0.06, bluffFrequency: 0.09, callMargin: 0 },
  hard: { simulations: 7000, noise: 0.015, bluffFrequency: 0.12, callMargin: 0.01 },
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Approximate preflop hand percentile (Chen-style score normalized to 0..1).
export function preflopStrength(hole) {
  const [a, b] = hole;
  const high = Math.max(rankValue(a), rankValue(b));
  const low = Math.min(rankValue(a), rankValue(b));
  const pair = high === low;
  const suited = suitOf(a) === suitOf(b);
  const gap = high - low - 1;

  let score;
  if (high === 14) score = 10;
  else if (high === 13) score = 8;
  else if (high === 12) score = 7;
  else if (high === 11) score = 6;
  else score = high / 2;

  if (pair) score = Math.max(5, score * 2);
  if (suited) score += 2;
  if (!pair) {
    if (gap === 1) score -= 1;
    else if (gap === 2) score -= 2;
    else if (gap === 3) score -= 4;
    else if (gap >= 4) score -= 5;
    if (gap <= 1 && high < 12) score += 1;
  }
  return clamp(score / 20, 0.02, 1);
}

function drawBonus(hole, board) {
  if (board.length < 3 || board.length >= 5) return 0;
  const cards = [...hole, ...board];
  let bonus = 0;
  const suitCounts = [0, 0, 0, 0];
  for (const card of cards) suitCounts[suitOf(card)]++;
  if (Math.max(...suitCounts) === 4) bonus += 0.16; // flush draw

  const ranks = new Set(cards.map(rankValue));
  if (ranks.has(14)) ranks.add(1);
  let straightOuts = 0;
  for (let rank = 2; rank <= 14; rank++) {
    if (ranks.has(rank)) continue;
    const test = new Set(ranks);
    test.add(rank);
    if (rank === 14) test.add(1);
    for (let high = 5; high <= 14; high++) {
      if ([0, 1, 2, 3, 4].every((offset) => test.has(high - offset))) {
        straightOuts++;
        break;
      }
    }
  }
  if (straightOuts >= 2) bonus += 0.14;
  else if (straightOuts === 1) bonus += 0.07;
  return bonus;
}

function opponentContext(view) {
  const actions = (view.history || []).filter(
    (entry) => entry.player !== null && entry.player !== view.playerIndex,
  );
  const last = actions[actions.length - 1] || null;
  return {
    lastAction: last?.action || null,
    lastStreet: last?.street || null,
    raises: actions.filter((a) => a.action === 'raise' || a.action === 'bet').length,
    calls: actions.filter((a) => a.action === 'call').length,
    checks: actions.filter((a) => a.action === 'check').length,
  };
}

// Weight for one possible opponent hole-card combination, given only public
// information. This is the imperfect-information core: the AI reasons over a
// weighted range, never over the opponent's actual cards.
export function opponentComboWeight(combo, view) {
  const context = opponentContext(view);
  const preflop = preflopStrength(combo);
  let weight = 0.25 + preflop;

  if (view.board.length === 0) {
    if (context.lastAction === 'raise' || context.lastAction === 'bet') {
      weight *= 0.04 + Math.pow(preflop, 3) * 2.2;
    } else if (context.lastAction === 'call') {
      const mediumPeak = Math.exp(-Math.pow(preflop - 0.55, 2) / (2 * 0.27 * 0.27));
      weight *= 0.12 + mediumPeak;
    } else if (context.lastAction === 'check') {
      weight *= 1.15 - preflop * 0.45;
    }
    return Math.max(weight, 0.001);
  }

  const madeCategory = categoryFromScore(evaluateScore([...combo, ...view.board]));
  const madeStrength = clamp(madeCategory / 6 + drawBonus(combo, view.board), 0, 1.25);
  const aggressiveNow =
    (context.lastAction === 'raise' || context.lastAction === 'bet') &&
    context.lastStreet === view.street;

  if (aggressiveNow) {
    // Betting range: mostly made hands/draws, with some bluffs retained.
    weight *= 0.1 + Math.pow(madeStrength, 2) * 1.7;
  } else if (context.lastAction === 'call') {
    weight *= 0.35 + madeStrength * 0.85;
  } else if (context.lastAction === 'check') {
    weight *= 1.1 - madeStrength * 0.42;
  }
  if (context.raises >= 2) weight *= 0.55 + madeStrength;
  return Math.max(weight, 0.001);
}

function weightedOpponentCombos(view) {
  const known = new Set([...view.hole, ...view.board]);
  const remaining = fullDeck().filter((card) => !known.has(card));
  const combos = [];
  let totalWeight = 0;
  for (let i = 0; i < remaining.length; i++) {
    for (let j = i + 1; j < remaining.length; j++) {
      const combo = [remaining[i], remaining[j]];
      const weight = opponentComboWeight(combo, view);
      totalWeight += weight;
      combos.push({ combo, weight, cumulative: totalWeight });
    }
  }
  return { combos, totalWeight, remaining };
}

function sampleCombo(combos, totalWeight, rng, excluded = new Set()) {
  if (excluded.size === 0) {
    const target = rng.next() * totalWeight;
    let low = 0;
    let high = combos.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (combos[mid].cumulative < target) low = mid + 1;
      else high = mid;
    }
    return combos[low].combo;
  }
  let disjointWeight = 0;
  for (const { combo, weight } of combos) {
    if (!excluded.has(combo[0]) && !excluded.has(combo[1])) disjointWeight += weight;
  }
  let target = rng.next() * disjointWeight;
  for (const { combo, weight } of combos) {
    if (excluded.has(combo[0]) || excluded.has(combo[1])) continue;
    target -= weight;
    if (target <= 0) return combo;
  }
  return combos.find(({ combo }) => !excluded.has(combo[0]) && !excluded.has(combo[1])).combo;
}

export function estimateEquity(view, options = {}) {
  const simulations = options.simulations ?? 1500;
  const rng = options.rng ?? createRng(12345);
  const activeOpponents = Math.min(5, Math.max(1, Math.floor(view.activeOpponents ?? 1)));
  const { combos, totalWeight, remaining } = weightedOpponentCombos(view);
  let win = 0;
  let tie = 0;
  let loss = 0;
  let equitySum = 0;
  let weightSum = 0;

  if (view.board.length === 5 && activeOpponents === 1) {
    // River heads-up: enumerate every opponent combo exactly, weighted.
    const heroScore = evaluateScore([...view.hole, ...view.board]);
    for (const { combo, weight } of combos) {
      const opponentScore = evaluateScore([...combo, ...view.board]);
      weightSum += weight;
      if (heroScore > opponentScore) {
        win += weight;
        equitySum += weight;
      } else if (heroScore === opponentScore) {
        tie += weight;
        equitySum += weight / 2;
      } else {
        loss += weight;
      }
    }
  } else {
    for (let sim = 0; sim < simulations; sim++) {
      const used = new Set();
      const opponentHoles = [];
      for (let opponent = 0; opponent < activeOpponents; opponent++) {
        const hole = sampleCombo(combos, totalWeight, rng, used);
        opponentHoles.push(hole);
        used.add(hole[0]);
        used.add(hole[1]);
      }
      const deck = remaining.filter((card) => !used.has(card));
      const board = [...view.board];
      while (board.length < 5) {
        const index = rng.int(deck.length);
        board.push(deck.splice(index, 1)[0]);
      }
      const heroScore = evaluateScore([...view.hole, ...board]);
      const opponentScores = opponentHoles.map((hole) => evaluateScore([...hole, ...board]));
      const bestOpponent = Math.max(...opponentScores);
      weightSum += 1;
      if (heroScore > bestOpponent) {
        win++;
        equitySum += 1;
      } else if (heroScore === bestOpponent) {
        const tiedOpponents = opponentScores.filter((score) => score === heroScore).length;
        tie++;
        equitySum += 1 / (tiedOpponents + 1);
      } else {
        loss++;
      }
    }
  }

  return {
    equity: equitySum / weightSum,
    win: win / weightSum,
    tie: tie / weightSum,
    loss: loss / weightSum,
    simulations: view.board.length === 5 && activeOpponents === 1 ? combos.length : simulations,
    exact: view.board.length === 5 && activeOpponents === 1,
    activeOpponents,
  };
}

function estimateFoldProbability(view, additional, profile) {
  const pot = Math.max(view.pot, view.bigBlind);
  const sizeFactor = additional / (pot + additional);
  let fold = 0.07 + sizeFactor * 0.48;
  fold += ((profile.foldToBet ?? 0.45) - 0.45) * 0.5;
  fold -= (profile.looseness ?? 0.5) * 0.06;
  if (view.street === 'river') fold += 0.04;
  if (view.toCall > 0) fold -= 0.06; // opponent already showed strength
  const singleFold = clamp(fold, 0.04, 0.68);
  const activeOpponents = Math.min(5, Math.max(1, Math.floor(view.activeOpponents ?? 1)));
  return Math.pow(singleFold, activeOpponents);
}

export function chooseAiAction(view, options = {}) {
  const difficulty = DIFFICULTIES[options.difficulty] || DIFFICULTIES.normal;
  const profile = options.profile || {};
  const rng = options.rng || createRng(98765);
  const equityInfo = estimateEquity(view, { simulations: options.simulations ?? difficulty.simulations, rng });
  const boardSuits = view.board.map((card) => card % 4);
  const boardRanks = view.board.map((card) => Math.floor(card / 4));
  const flushyBoard = boardSuits.some((suit) => boardSuits.filter((item) => item === suit).length >= 3);
  const pairedBoard = new Set(boardRanks).size < boardRanks.length;
  const activeOpponents = Math.min(5, Math.max(1, Math.floor(view.activeOpponents ?? 1)));
  const positionAdjustment = view.board.length === 0
    ? (view.inPosition ? 0.025 : view.positionFromDealer === 1 || view.positionFromDealer === 2 ? -0.025 : -0.008)
    : 0;
  const spr = Math.min(view.stack + view.bet, view.opponentStack + view.opponentBet) / Math.max(view.pot, view.bigBlind);
  const icmPressure = view.mode === 'tournament'
    ? clamp(((view.aliveCount ?? 6) <= 3 ? 0.035 : 0.015) + ((view.stack + view.bet) / Math.max(view.bigBlind,1) <= 15 ? 0.03 : 0), 0, 0.07)
    : 0;
  const contextAdjustment =
    positionAdjustment + (view.inPosition ? 0.012 : -0.012) -
    (flushyBoard ? 0.012 : 0) -
    (pairedBoard ? 0.008 : 0) -
    Math.max(0, activeOpponents - 1) * 0.01;
  const equity = clamp(equityInfo.equity + difficulty.callMargin + contextAdjustment - icmPressure * (view.toCall > 0 ? 1 : 0.35), 0.001, 0.999);
  const pot = Math.max(view.pot, 0);
  const toCall = view.toCall;
  const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
  const streetRealization = { preflop: 0.88, flop: 0.9, turn: 0.95, river: 1 }[view.street] || 0.9;
  const realization = (view.inPosition ? 0.98 : 0.9) * streetRealization;
  const legal = new Map(view.legalActions.map((action) => [action.type, action]));
  const candidates = [];

  if (legal.has('fold')) candidates.push({ type: 'fold', ev: 0, label: 'Fold' });
  if (legal.has('check')) {
    candidates.push({ type: 'check', ev: equity * pot * realization, label: 'Check' });
  }
  if (legal.has('call')) {
    const amount = legal.get('call').amount;
    const impliedBonus = view.street === 'river' ? 0 : Math.min(view.opponentStack, pot) * 0.04;
    candidates.push({
      type: 'call',
      ev: equity * realization * (pot + amount + impliedBonus) - amount,
      label: `Call ${amount}`,
    });
  }

  if (legal.has('raise')) {
    const raise = legal.get('raise');
    const fractions = options.difficulty === 'hard' ? [0.25, 0.5, 0.75, 1.25] : [0.33, 0.66, 1.0];
    const targets = new Set();
    for (const fraction of fractions) {
      let target;
      if (view.currentBet === 0) {
        target = Math.max(raise.minRaiseTo, Math.round(pot * fraction));
      } else {
        const potAfterCall = pot + toCall;
        target = view.currentBet + Math.max(view.minRaise, Math.round(potAfterCall * fraction));
      }
      targets.add(clamp(target, raise.minRaiseTo, raise.maxRaiseTo));
    }
    const effectiveStack = Math.min(view.stack + view.bet, view.opponentStack + view.opponentBet);
    if (effectiveStack <= view.bigBlind * 18 || equity > 0.82) targets.add(raise.maxRaiseTo);

    for (const target of targets) {
      const additional = target - view.bet;
      const activeOpponents = Math.min(5, Math.max(1, Math.floor(view.activeOpponents ?? 1)));
      const expectedCallers = 1 + (activeOpponents - 1) * 0.35;
      const opponentCall = Math.max(0, target - view.opponentBet) * expectedCallers;
      const foldProbability = estimateFoldProbability(view, additional, profile);
      const calledEquity = clamp(equity - 0.12 - 0.16 * Math.min(1, additional / Math.max(pot, 1)), 0.02, 0.985);
      const baselineEv = Math.max(
        0,
        ...candidates.filter((c) => c.type === 'check' || c.type === 'call').map((c) => c.ev),
      );
      const rawEv =
        foldProbability * pot +
        (1 - foldProbability) * (calledEquity * (pot + additional + opponentCall) - additional) -
        additional * 0.06 * (1 - equity);
      // The raw model treats a called bet as an immediate showdown. Discount
      // the aggression premium on early streets, where the opponent can raise
      // and more money will go in before showdown.
      const aggressionFactor = { preflop: 0.42, flop: 0.58, turn: 0.78, river: 1 }[view.street] || 0.6;
      let ev = baselineEv + (rawEv - baselineEv) * aggressionFactor;
      // Semi-bluff / bluff allowance: low-equity hands with fold equity get a
      // small bonus so the AI is not value-only and predictable.
      if (equity < 0.42) ev += difficulty.bluffFrequency * pot * foldProbability;
      if (view.board.length === 0) ev += (preflopStrength(view.hole) - 0.45 + positionAdjustment) * pot * 0.35;
      if (spr <= 2 && equity > 0.55) ev += pot * 0.12;
      if (spr >= 8 && equity < 0.55) ev -= pot * 0.08;
      ev -= icmPressure * additional * 0.7;
      candidates.push({
        type: 'raise',
        amount: target,
        ev,
        label: view.currentBet === 0 ? `Bet ${target}` : `Raise to ${target}`,
        foldProbability,
      });
    }
  }

  // Short-stack push/fold: under ~12bb, prefer shove-or-fold over small raises.
  const stackBb = (view.stack + view.bet) / Math.max(view.bigBlind, 1);
  if (stackBb <= 12 && legal.has('raise')) {
    const shove = candidates.find((c) => c.type === 'raise' && c.amount === legal.get('raise').maxRaiseTo);
    if (shove && equity >= 0.52) shove.ev += pot * 0.18;
    if (shove && equity < 0.42) shove.ev -= pot * 0.22;
  }
  // Minimum-defense guard: do not over-fold to small bets with decent equity.
  if (toCall > 0 && toCall <= pot * 0.4 && equity > potOdds + 0.08) {
    const call = candidates.find((c) => c.type === 'call');
    if (call) call.ev += pot * 0.05;
  }

  // Guardrails against softmax producing silly folds/calls.
  let pool = candidates;
  if (equity > 0.72) pool = pool.filter((c) => c.type !== 'fold');
  if (toCall > 0 && equity < potOdds - 0.18) {
    const nonCall = pool.filter((c) => c.type !== 'call');
    if (nonCall.length) pool = nonCall;
  }

  const temperature = Math.max(view.bigBlind, pot * difficulty.noise);
  const maxEv = Math.max(...pool.map((c) => c.ev));
  const weights = pool.map((c) => Math.exp((c.ev - maxEv) / temperature));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let pick = rng.next() * total;
  let chosen = pool[pool.length - 1];
  for (let i = 0; i < pool.length; i++) {
    pick -= weights[i];
    if (pick <= 0) {
      chosen = pool[i];
      break;
    }
  }

  return {
    type: chosen.type,
    amount: chosen.amount,
    diagnostics: {
      equity,
      win: equityInfo.win,
      tie: equityInfo.tie,
      potOdds,
      candidates: candidates.map(({ label, ev }) => ({ label, ev: Math.round(ev * 10) / 10 })),
      chosen: chosen.label,
      simulations: equityInfo.simulations,
      exact: equityInfo.exact,
      spr: Math.round(spr * 100) / 100,
      icmPressure,
      positionAdjustment,
    },
  };
}

export function chooseBaselineAction(view, kind = 'calling-station', rng = createRng(42)) {
  const legal = view.legalActions;
  const byType = new Map(legal.map((a) => [a.type, a]));
  if (kind === 'random') {
    const action = legal[rng.int(legal.length)];
    if (action.type === 'raise') {
      return { type: 'raise', amount: action.minRaiseTo };
    }
    return { type: action.type };
  }
  if (kind === 'tight-passive') {
    const strength = view.board.length === 0
      ? preflopStrength(view.hole)
      : evaluateHand([...view.hole, ...view.board]).category / 6;
    if (view.toCall > 0 && strength < 0.45 && byType.has('fold')) return { type: 'fold' };
    if (byType.has('check')) return { type: 'check' };
    if (byType.has('call')) return { type: 'call' };
  }
  // calling-station default
  if (byType.has('check')) return { type: 'check' };
  if (byType.has('call')) return { type: 'call' };
  return { type: legal[0].type };
}
