import { rankValue, suitOf } from './cards.js';

export const CATEGORY_NAMES = [
  'High card',
  'Pair',
  'Two pair',
  'Three of a kind',
  'Straight',
  'Flush',
  'Full house',
  'Four of a kind',
  'Straight flush',
];

function scoreFrom(category, tiebreak) {
  let score = category;
  for (let i = 0; i < 5; i++) score = score * 15 + (tiebreak[i] || 0);
  return score;
}

export function evaluate5(cards) {
  if (cards.length !== 5) throw new Error('evaluate5 needs exactly 5 cards');
  const ranks = cards.map(rankValue).sort((a, b) => b - a);
  const flush = cards.every((card) => suitOf(card) === suitOf(cards[0]));

  const unique = [...new Set(ranks)];
  let straightHigh = 0;
  if (unique.length === 5) {
    if (unique[0] - unique[4] === 4) straightHigh = unique[0];
    if (unique.join(',') === '14,5,4,3,2') straightHigh = 5; // wheel
  }

  const counts = new Map();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) || 0) + 1);
  const groups = [...counts.entries()]
    .map(([rank, count]) => ({ rank, count }))
    .sort((a, b) => b.count - a.count || b.rank - a.rank);
  const groupRanks = groups.map((g) => g.rank);
  const pattern = groups.map((g) => g.count).join(',');

  let category;
  let tiebreak;
  if (straightHigh && flush) {
    category = 8;
    tiebreak = [straightHigh];
  } else if (pattern === '4,1') {
    category = 7;
    tiebreak = groupRanks;
  } else if (pattern === '3,2') {
    category = 6;
    tiebreak = groupRanks;
  } else if (flush) {
    category = 5;
    tiebreak = ranks;
  } else if (straightHigh) {
    category = 4;
    tiebreak = [straightHigh];
  } else if (pattern === '3,1,1') {
    category = 3;
    tiebreak = groupRanks;
  } else if (pattern === '2,2,1') {
    category = 2;
    tiebreak = groupRanks;
  } else if (pattern === '2,1,1,1') {
    category = 1;
    tiebreak = groupRanks;
  } else {
    category = 0;
    tiebreak = ranks;
  }

  return {
    score: scoreFrom(category, tiebreak),
    category,
    name: CATEGORY_NAMES[category],
    tiebreak,
    cards: [...cards],
  };
}

function combinations(items, size) {
  const result = [];
  const current = [];
  function walk(start) {
    if (current.length === size) {
      result.push([...current]);
      return;
    }
    for (let i = start; i <= items.length - (size - current.length); i++) {
      current.push(items[i]);
      walk(i + 1);
      current.pop();
    }
  }
  walk(0);
  return result;
}

// Best 5-card hand from 5-7 cards. Simple combination search is fast enough
// for the MVP and much easier to verify than a lookup-table evaluator.
export function evaluateHand(cards) {
  if (cards.length < 5 || cards.length > 7) throw new Error('evaluateHand needs 5-7 cards');
  let best = null;
  for (const combo of combinations(cards, 5)) {
    const evaluated = evaluate5(combo);
    if (!best || evaluated.score > best.score) best = evaluated;
  }
  return best;
}

export function compareHands(aCards, bCards) {
  const a = evaluateHand(aCards).score;
  const b = evaluateHand(bCards).score;
  return Math.sign(a - b);
}

function straightHighFromMask(mask) {
  // mask bit r set when rank value r (2..14) is present; ace also counts low.
  const withWheel = mask | ((mask >> 14) & 1 ? 1 << 1 : 0);
  for (let high = 14; high >= 5; high--) {
    const needed = 0b11111 << (high - 4);
    if ((withWheel & needed) === needed) return high;
  }
  return 0;
}

function topRanks(mask, count, exclude = new Set()) {
  const ranks = [];
  for (let rank = 14; rank >= 2 && ranks.length < count; rank--) {
    if ((mask >> rank) & 1 && !exclude.has(rank)) ranks.push(rank);
  }
  return ranks;
}

// Fast score-only evaluator for Monte Carlo equity. Must agree with
// evaluateHand().score; tests check this on random hands.
export function evaluateScore(cards) {
  const rankCounts = new Array(15).fill(0);
  const suitCounts = [0, 0, 0, 0];
  const suitMasks = [0, 0, 0, 0];
  let rankMask = 0;
  for (const card of cards) {
    const rank = rankValue(card);
    const suit = suitOf(card);
    rankCounts[rank]++;
    suitCounts[suit]++;
    suitMasks[suit] |= 1 << rank;
    rankMask |= 1 << rank;
  }

  const flushSuit = suitCounts.findIndex((count) => count >= 5);
  const groups = [];
  for (let rank = 14; rank >= 2; rank--) {
    if (rankCounts[rank]) groups.push({ rank, count: rankCounts[rank] });
  }
  groups.sort((a, b) => b.count - a.count || b.rank - a.rank);

  if (flushSuit >= 0) {
    const straightFlushHigh = straightHighFromMask(suitMasks[flushSuit]);
    if (straightFlushHigh) return scoreFrom(8, [straightFlushHigh]);
  }
  if (groups[0].count === 4) {
    const kicker = topRanks(rankMask, 1, new Set([groups[0].rank]))[0];
    return scoreFrom(7, [groups[0].rank, kicker]);
  }
  if (groups[0].count === 3 && groups[1] && groups[1].count >= 2) {
    return scoreFrom(6, [groups[0].rank, groups[1].rank]);
  }
  if (flushSuit >= 0) return scoreFrom(5, topRanks(suitMasks[flushSuit], 5));
  const straightHigh = straightHighFromMask(rankMask);
  if (straightHigh) return scoreFrom(4, [straightHigh]);
  if (groups[0].count === 3) {
    return scoreFrom(3, [groups[0].rank, ...topRanks(rankMask, 2, new Set([groups[0].rank]))]);
  }
  const pairs = groups.filter((g) => g.count === 2).map((g) => g.rank);
  if (pairs.length >= 2) {
    const kicker = topRanks(rankMask, 1, new Set([pairs[0], pairs[1]]))[0];
    return scoreFrom(2, [pairs[0], pairs[1], kicker]);
  }
  if (pairs.length === 1) {
    return scoreFrom(1, [pairs[0], ...topRanks(rankMask, 3, new Set([pairs[0]]))]);
  }
  return scoreFrom(0, topRanks(rankMask, 5));
}

export function categoryFromScore(score) {
  return Math.floor(score / 759375); // 15^5
}
