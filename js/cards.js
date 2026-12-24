// Card encoding: id = rankIndex * 4 + suitIndex
// rankIndex: 0=2 ... 8=T, 9=J, 10=Q, 11=K, 12=A
// suitIndex: 0=spades, 1=hearts, 2=diamonds, 3=clubs

export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
export const SUITS = ['s', 'h', 'd', 'c'];
export const SUIT_SYMBOLS = ['♠', '♥', '♦', '♣'];

export function cardId(rankIndex, suitIndex) {
  return rankIndex * 4 + suitIndex;
}

export function rankOf(card) {
  return Math.floor(card / 4);
}

export function suitOf(card) {
  return card % 4;
}

export function rankValue(card) {
  return rankOf(card) + 2; // 2..14
}

export function parseCard(text) {
  if (typeof text !== 'string' || text.length !== 2) throw new Error(`Bad card: ${text}`);
  const rank = RANKS.indexOf(text[0].toUpperCase());
  const suit = SUITS.indexOf(text[1].toLowerCase());
  if (rank < 0 || suit < 0) throw new Error(`Bad card: ${text}`);
  return cardId(rank, suit);
}

export function parseCards(text) {
  return text.trim().split(/\s+/).filter(Boolean).map(parseCard);
}

export function formatCard(card) {
  return `${RANKS[rankOf(card)]}${SUITS[suitOf(card)]}`;
}

export function formatCards(cards) {
  return cards.map(formatCard).join(' ');
}

export function displayCard(card) {
  const rank = RANKS[rankOf(card)] === 'T' ? '10' : RANKS[rankOf(card)];
  return `${rank}${SUIT_SYMBOLS[suitOf(card)]}`;
}

export function isRed(card) {
  const suit = suitOf(card);
  return suit === 1 || suit === 2;
}

export function fullDeck() {
  return Array.from({ length: 52 }, (_, i) => i);
}

// Small deterministic RNG (mulberry32). State is a single uint32 so a game
// can be saved/resumed and simulations can be reproduced exactly.
export function createRng(seed = 1) {
  let state = (seed >>> 0) || 1;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(maxExclusive) {
      return Math.floor(this.next() * maxExclusive);
    },
    get state() {
      return state;
    },
    set state(value) {
      state = (value >>> 0) || 1;
    },
  };
}

export function shuffle(deck, rng) {
  const cards = [...deck];
  for (let i = cards.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}
