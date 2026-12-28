import { createRng, displayCard, rankOf, RANKS, SUIT_SYMBOLS, suitOf } from './cards.js';
import {
  advanceRunout,
  applyAction,
  clampRaiseAmount,
  createGame,
  legalActionSummary,
  potSize,
  rebuyPlayer,
  resetStacks,
  startHand,
  viewForPlayer,
} from './engine.js';
import { chooseAiAction, estimateEquity } from './ai.js';
import { evaluateHand } from './evaluator.js';
import { burstConfetti } from './ui-effects.js';

const SAVE_KEY = 'heads-up-holdem-v1';
const PROFILE_KEY = 'heads-up-holdem-profile-v1';
const SETTINGS_KEY = 'heads-up-holdem-settings-v1';
const SUIT_CLASSES = ['suit-spades', 'suit-hearts', 'suit-diamonds', 'suit-clubs'];

const THEME_LIST = [['classic','Classic'],['fontainebleau','Fontainebleau'],['cyberpunk','Cyberpunk'],['volcanic','Volcanic'],['hawaiian','Hawaiian'],['celestial','Celestial'],['western','Western'],['pirate','Pirate'],['tokyo','Tokyo'],['aurora','Aurora'],['abyss','Abyss'],['firefly','Firefly'],['crimson','Crimson'],['sakura','Sakura']];
const els = Object.fromEntries(
  [
    'difficulty', 'theme', 'random-theme', 'theme-swatches', 'theme-name', 'tournament-note', 'reset-settings', 'stack-display', 'speed', 'deal-animation', 'ai-count', 'mode', 'training', 'card-front', 'suit-colors', 'gradient-suit', 'helper-mode', 'sound', 'card-back', 'card-back-style', 'felt', 'volume', 'haptics', 'emotes', 'shortcuts', 'auto-deal', 'large-text', 'high-contrast', 'seed', 'new-session',
    'new-hand', 'rebuy', 'reset-stacks', 'turn-status',
    'ai-seats',
    'pot', 'pot-chip', 'chip-stacks', 'board', 'message', 'training-panel', 'match-banner', 'match-banner-title', 'match-banner-text', 'new-match', 'start-game', 'match-tournament', 'hero-panel', 'hero-bet', 'hero-chip-bet', 'hero-cards', 'hero-dealer', 'hero-to-act', 'hero-stack', 'hero-hand-label', 'hero-action-pill', 'hero-confetti', 'settings-panel', 'hero-fold-badge',
    'fold-button', 'check-call-button', 'bet-raise-button',
    'raise-controls', 'raise-label', 'raise-slider', 'raise-amount', 'raise-input',
    'raise-cancel', 'shortcut-hint', 'pre-actions', 'session-stats', 'history',
  ].map((id) => [id, document.getElementById(id)]),
);

let state = loadState();
let profile = loadJson(PROFILE_KEY, {
  hands: 0,
  netChips: 0,
  vpipHands: 0,
  pfrHands: 0,
  facedBetDecisions: 0,
  foldsToBet: 0,
  countedHand: 0,
});
let settings = loadJson(SETTINGS_KEY, {
  difficulty: 'normal',
  theme: 'classic',
  randomTheme: false,
  aiCount: 5,
  speed: 'normal',
  dealAnimation: 'animated',
  mode: 'match',
  training: false,
  themeCardColors: false,
  themeSuitColors: false,
  suitColors: 'classic',
  gradientSuit: true,
  helperMode: false,
  sound: false,
  cardBack: 'theme',
  felt: 'theme',
  volume: 70,
  haptics: true,
  emotes: true,
  shortcuts: true,
  autoDeal: true,
  largeText: false,
  highContrast: false,
});
if (settings.theme === 'velvet') settings.theme = 'pirate';
if (!['classic', 'fontainebleau', 'cyberpunk', 'volcanic', 'hawaiian', 'celestial', 'western', 'pirate', 'tokyo', 'aurora', 'abyss', 'firefly', 'crimson', 'sakura'].includes(settings.theme)) {
  settings.theme = 'classic';
}
if (!settings.autoDealMigrated) {
  settings.autoDeal = true;
  settings.autoDealMigrated = true;
}
let handStartHeroStack = state.players[0].stack;
let currentHandFlags = { vpip: false, pfr: false };
let aiTimer = null;
let unlockTimer = null;
let inputLockedUntil = 0;
let raisePanelOpen = false;
let trainingCache = { key: '', html: '' };
let audioContext = null;
let foldAnimation = { hand: 0, done: true };
let foldTimer = null;
let autoDealTimer = null;
let boardAnimationKey = `${state.handNumber}:${state.board.length}`;
let dealAnimationPending = false;
let foldAnimatedKeys = new Set(state.players.filter((p) => p.folded).map((p) => `${state.handNumber}:${p.id}`));
let runoutTimer = null;
let lastActionKeys = {};
let restoredRenderDone = false;
let lastBetAmounts = {};
let awardAnimationHand = state.handNumber;
let confettiHand = state.handNumber;
let matchSettingsOpenedHand = 0;
const cardRenderCache = new WeakMap();
let historyRenderKey = '';
let statsRenderKey = '';
let aiTimerKey = '';
let runoutTimerKey = '';
let autoDealTimerKey = '';
let lastStartedHand = -1;
let autoDealToken = 0;
let pendingStart = state.handNumber === 0;
let advancingTournament = false;

settings.aiCount = Math.min(5, Math.max(1, state.players.length - 1));
settings.mode = state.mode || settings.mode;
els.difficulty.value = settings.difficulty;
if (!Array.isArray(settings.randomThemes) || !settings.randomThemes.length) settings.randomThemes = ['classic','fontainebleau','cyberpunk','volcanic','hawaiian','celestial','western','pirate','tokyo','aurora','abyss','firefly','crimson','sakura'];
if (els.theme) els.theme.value = settings.theme;
if (els['stack-display']) els['stack-display'].value = settings.stackDisplay || 'chips';
renderThemeControls();
if (els['random-theme']) els['random-theme'].checked = settings.randomTheme === true;
if (els['ai-count']) els['ai-count'].value = String(settings.aiCount);
if (els.mode) els.mode.value = settings.mode;
if (els.speed) els.speed.value = settings.speed;
if (els['deal-animation']) els['deal-animation'].value = settings.dealAnimation || 'animated';
els.training.checked = settings.training;
if (els['card-front']) els['card-front'].value = settings.cardFront || (settings.themeCardColors ? 'gradient' : 'plain');
if (els['suit-colors']) els['suit-colors'].value = settings.suitColors || (settings.themeSuitColors ? 'theme' : 'classic');
if (els['gradient-suit']) els['gradient-suit'].checked = settings.gradientSuit !== false;
if (els['helper-mode']) els['helper-mode'].checked = settings.helperMode === true;
els.sound.checked = settings.sound;
if (els['card-back']) els['card-back'].value = settings.cardBack || 'theme';
  if (els['card-back-style']) els['card-back-style'].value = settings.cardBackStyle === 'icons' ? 'gradient' : settings.cardBackStyle || 'gradient';
if (els.felt) els.felt.value = settings.felt || 'theme';
if (els.volume) els.volume.value = settings.volume ?? 70;
if (els.haptics) els.haptics.checked = settings.haptics !== false;
if (els.emotes) els.emotes.checked = settings.emotes !== false;
els.shortcuts.checked = settings.shortcuts;
els['auto-deal'].checked = settings.autoDeal;
els['large-text'].checked = settings.largeText;
els['high-contrast'].checked = settings.highContrast;
els.seed.value = state.seed;

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.version === 1 && Array.isArray(parsed.players) && parsed.players.length >= 2 && parsed.players.length <= 6) {
        if (!parsed.aiRngState) parsed.aiRngState = ((parsed.seed ^ 0x9e3779b9) >>> 0) || 1;
        if (parsed.matchWinner === undefined) parsed.matchWinner = null;
        if (parsed.runoutNext === undefined) parsed.runoutNext = null;
        const validStreets = ['preflop', 'flop', 'turn', 'river', 'runout', 'complete'];
        const validPlayers = Array.isArray(parsed.players) && parsed.players.length >= 2 && parsed.players.length <= 6 &&
          parsed.players.every((player) => Number.isFinite(player.stack) && Array.isArray(player.hole));
        if (!validPlayers || !Array.isArray(parsed.board) || !validStreets.includes(parsed.street)) {
          return createGame({ seed: Number(parsed.seed) || 1 });
        }
        return parsed;
      }
    }
  } catch {
    // fall through to a fresh game
  }
  return createGame({ seed: (Date.now() % 2147483647) || 1 });
}

const TOURNAMENT_STAGES = [
  { stack: 100, smallBlind: 5, bigBlind: 10 },
  { stack: 200, smallBlind: 10, bigBlind: 20 },
  { stack: 500, smallBlind: 25, bigBlind: 50 },
];

function randomSeed() {
  if (globalThis.crypto?.getRandomValues) {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return (values[0] % 2147483646) + 1;
  }
  return (Date.now() % 2147483646) + 1;
}

function createConfiguredGame(seed = randomSeed(), tournamentStage = 1) {
  const aiCount = Math.min(5, Math.max(1, Number(settings.aiCount) || 1));
  if (settings.mode === 'tournament') {
    const stage = TOURNAMENT_STAGES[tournamentStage - 1] || TOURNAMENT_STAGES[0];
    return createGame({
      seed,
      playerCount: aiCount + 1,
      startingStack: stage.stack,
      smallBlind: stage.smallBlind,
      bigBlind: stage.bigBlind,
      mode: 'tournament',
      tournamentStage,
      randomStart: true,
    });
  }
  return createGame({
    seed,
    playerCount: aiCount + 1,
    startingStack: 1000,
    smallBlind: 5,
    bigBlind: 10,
    mode: 'match',
    tournamentStage: 1,
    randomStart: true,
  });
}

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable in some private-browsing modes; play continues.
  }
}

function cardElement(card, faceDown = false) {
  const div = document.createElement('div');
  div.className = 'card';
  if (card === null || card === undefined) {
    div.classList.add('empty');
    return div;
  }
  if (faceDown) {
    div.classList.add('back');
    div.setAttribute('aria-label', 'Face-down card');
    return div;
  }
  div.classList.add(SUIT_CLASSES[suitOf(card)]);
  const rank = RANKS[rankOf(card)] === 'T' ? '10' : RANKS[rankOf(card)];
  const suit = SUIT_SYMBOLS[suitOf(card)];
  div.innerHTML = `<span class="corner">${rank}<br>${suit}</span><span class="pip">${suit}</span>`;
  div.setAttribute('aria-label', displayCard(card));
  return div;
}

function renderCards(container, cards, faceDown = false, slots = 2, animate = false, highlightSet = null) {
  const signature = JSON.stringify([
    cards, faceDown, slots, settings.theme, settings.suitColors, settings.gradientSuit, settings.cardFront,
    highlightSet ? [...highlightSet].sort((a, b) => a - b) : [],
  ]);
  if (cardRenderCache.get(container) === signature) return;
  cardRenderCache.set(container, signature);
  container.replaceChildren();
  for (let i = 0; i < slots; i++) {
    const card = cardElement(cards[i] ?? null, faceDown && cards[i] !== undefined);
    if (animate && cards[i] !== undefined) card.classList.add('dealt');
    if (highlightSet && cards[i] !== undefined && highlightSet.has(cards[i])) {
      card.classList.add('winning');
    }
    container.append(card);
  }
}

function betText(player) {
  return player.bet > 0 ? `${player.bet}` : '';
}

function opponentProfileForAi() {
  const hands = Math.max(profile.hands, 1);
  return {
    foldToBet: (profile.foldsToBet + 4.5) / (profile.facedBetDecisions + 10),
    looseness: clamp01((profile.vpipHands + 4) / (hands + 10)),
    aggression: clamp01((profile.pfrHands + 2) / (Math.max(profile.vpipHands, 1) + 5)),
  };
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function isInputLocked() {
  return Date.now() < inputLockedUntil;
}

function lockInputBriefly() {
  inputLockedUntil = Date.now() + 350;
  if (unlockTimer) clearTimeout(unlockTimer);
  unlockTimer = setTimeout(render, 370);
}

const SPEED_DELAYS = {
  slow: { ai: 1700, showdown: 6000, fold: 2600, runout: 1250 },
  normal: { ai: 1150, showdown: 4600, fold: 2000, runout: 1000 },
  fast: { ai: 550, showdown: 3400, fold: 1300, runout: 650 },
};

function speedDelays() {
  if (state.mode === 'tournament') return { ...SPEED_DELAYS.fast, showdown: 4600, fold: 2000 };
  return SPEED_DELAYS[settings.speed] || SPEED_DELAYS.normal;
}

function tournamentSpecialSeat() {
  const count = Math.max(1, state.players.length - 1);
  return 1 + (Math.abs((state.seed || 1) + state.tournamentStage * 97) % count);
}
function effectiveDifficulty(playerIndex = 1) {
  if (state.mode !== 'tournament') return settings.difficulty || 'normal';
  if (state.tournamentStage === 1) return 'easy';
  if (state.tournamentStage === 2) return playerIndex === tournamentSpecialSeat() ? 'hard' : 'normal';
  return playerIndex === tournamentSpecialSeat() ? 'normal' : 'hard';
}

function renderThemeControls() { if (els['theme-name']) els['theme-name'].textContent = THEME_LIST.find(([id])=>id===settings.theme)?.[1] || settings.theme;
  const sw = els['theme-swatches'];
  if (sw) { sw.replaceChildren(); for (const [id,label] of THEME_LIST) { const b=document.createElement('button'); b.type='button'; b.className='theme-swatch'+(settings.theme===id?' selected':''); b.dataset.themeChoice=id; b.title=label; b.setAttribute('aria-label',label); b.addEventListener('click',()=>{settings.theme=id; if(els.theme)els.theme.value=id; save(); renderThemeControls(); render();}); sw.append(b); } }
}
function formatStack(stack) { return settings.stackDisplay === 'bb' && state.bigBlind ? `${(stack / state.bigBlind).toFixed(1)} BB` : `${stack}`; }
function render() {
  const tournament = settings.mode === 'tournament' || state.mode === 'tournament';
  if (els.difficulty) els.difficulty.disabled = tournament;
  if (els['ai-count']) els['ai-count'].disabled = tournament;
  if (els['tournament-note']) els['tournament-note'].hidden = !tournament;
  if (els.volume) els.volume.disabled = !settings.sound;
  const hero = state.players[0];
  const revealAll =
    (state.street === 'complete' && state.result?.type === 'showdown') ||
    state.street === 'runout';
  const folders = new Set(
    state.handNumber > 0
      ? state.players.filter((player) => player.folded && player.hole.length).map((player) => player.id)
      : [],
  );

  document.body.dataset.theme = settings.theme;
  document.body.dataset.cardBack = settings.cardBack || 'theme';
  document.body.dataset.cardBackStyle = settings.cardBackStyle === 'icons' ? 'gradient' : settings.cardBackStyle || 'gradient';
  document.body.dataset.felt = settings.felt || 'theme';
  document.body.dataset.cardFront = settings.cardFront || (settings.themeCardColors ? 'gradient' : 'plain');
  document.body.dataset.suitColors = settings.suitColors || (settings.themeSuitColors ? 'theme' : 'classic');
  document.body.dataset.gradientSuit = settings.gradientSuit !== false ? 'true' : 'false';
  document.body.classList.toggle('large-text', settings.largeText);
  document.body.classList.toggle('high-contrast', settings.highContrast);
  els['hero-panel'].classList.toggle('active', state.actorIndex === 0 && state.street !== 'complete');
  els['hero-panel'].classList.toggle('folded-seat', folders.has(0));
  els['hero-panel'].classList.toggle('last-actor', lastActionEntry()?.player === 0);
  els['hero-panel'].classList.toggle('winner', state.street === 'complete' && Boolean(state.result?.winners.includes(0)));
  els['hero-to-act'].hidden = !(state.actorIndex === 0 && state.street !== 'complete');
  els['hero-to-act'].textContent = 'ACTING';
  renderActionPill(0, els['hero-action-pill']);
  els['hero-chip-bet'].hidden = true;
  els['hero-fold-badge'].hidden = true;
  els['shortcut-hint'].hidden = !settings.shortcuts;
  els['hero-stack'].textContent = formatStack(hero.stack);
  els['hero-dealer'].hidden = state.dealerIndex !== 0 || state.handNumber === 0;
  els['hero-dealer'].textContent = 'D';
  const winningCards = winningCardSet();
  renderAiSeats(revealAll, folders, winningCards);
  els['hero-cards'].style.setProperty('--deal-delay', `${dealDelayFor(0)}ms`);
  renderCards(els['hero-cards'], hero.hole, false, 2, dealAnimationPending && settings.dealAnimation !== 'instant', winningCards);
  els['hero-cards'].className = `cards hole-cards${folders.has(0) ? (foldAnimatedKeys.has(`${state.handNumber}:0`) ? ' mucked' : ' folding mucked') : ''}`;
  const nextBoardKey = `${state.handNumber}:${state.board.length}`;
  const animateBoard = boardAnimationKey !== nextBoardKey && state.board.length > 0;
  boardAnimationKey = nextBoardKey;
  renderCards(els.board, state.board, false, 5, animateBoard, winningCards);
  els['hero-hand-label'].textContent = '';
  els['hero-bet'].textContent = betText(hero);
  els.pot.textContent = `Blinds ${state.smallBlind}/${state.bigBlind} · ` + (state.street === 'complete' && state.result
    ? `Last pot ${state.result.pot}${state.result.returned ? ` (+${state.result.returned} returned)` : ''}`
    : `Pot ${potSize(state)}`);
  els.message.textContent = state.message;
  els.message.hidden = pendingStart || state.matchWinner !== null;
  els['turn-status'].hidden = pendingStart || state.matchWinner !== null;
  renderPotAward();
  renderConfetti();
  renderMatchBanner();
  els['turn-status'].textContent = turnStatusText();

  renderActions();
  renderTraining();
  renderStats();
  renderHistory();
  save();
  for (const id of folders) foldAnimatedKeys.add(`${state.handNumber}:${id}`);
  dealAnimationPending = false;
  restoredRenderDone = true;
  scheduleAi();
  scheduleRunout();
  scheduleAutoDeal();
}

function renderAiSeats(revealAll, folders, winningCards) {
  const container = els['ai-seats'];
  if (!container) return;
  const aiPlayers = state.players.slice(1);
  container.dataset.count = String(aiPlayers.length);
  if (container.children.length !== aiPlayers.length) container.replaceChildren();
  for (const [index, player] of aiPlayers.entries()) {
    let seat = container.children[index];
    if (!seat || seat.dataset.playerId !== String(player.id)) {
      seat = document.createElement('div');
      seat.dataset.playerId = String(player.id);
      if (container.children[index]) container.children[index].replaceWith(seat);
      else container.append(seat);
    }
    seat.className = 'ai-seat';
    seat.classList.toggle('active', state.actorIndex === player.id && state.street !== 'complete');
    seat.classList.toggle('winner', state.street === 'complete' && Boolean(state.result?.winners.includes(player.id)));
    seat.classList.toggle('eliminated', player.stack <= 0 && state.street === 'complete');
    seat.classList.toggle('folded-seat', folders.has(player.id));
    seat.classList.toggle('last-actor', lastActionEntry()?.player === player.id);
    const seatSignature = JSON.stringify([
      player.name, player.stack, player.bet, player.lastAction, player.allIn,
      state.dealerIndex === player.id, state.actorIndex === player.id,
      folders.has(player.id), revealAll && !player.folded ? handLabel(player) : '',
      state.street,
    ]);
    if (seat.dataset.signature !== seatSignature) {
      seat.dataset.signature = seatSignature;
      seat.innerHTML = `
      <div class="player-row">
        <div class="avatar-column">
          <div class="avatar-wrap">
            <div class="avatar ai-avatar" aria-hidden="true">${player.name}</div>${state.dealerIndex === player.id && state.handNumber > 0 ? '<span class="badge dealer-pill">D</span>' : ''}
            <div class="confetti" data-confetti="${player.id}" aria-hidden="true"></div>
          </div>
          <div class="action-pill" data-action-pill="${player.id}" hidden></div><div class="emote-bubble" data-emote="${player.id}" hidden></div>
        </div>
        <div class="player-info">
          <div class="player-head">
            <span>${player.name}</span>
            ${state.actorIndex === player.id && state.street !== 'complete' ? '<span class="to-act acting">ACTING</span>' : ''}
          </div>
          <div class="stack">${formatStack(player.stack)}</div>
          <div class="bet-line">${betText(player)}</div>
        </div>
        <div class="hole-wrap">
          <div class="cards hole-cards" data-cards="${player.id}"></div>
        </div>
      </div>`;
    }
    const cards = seat.querySelector(`[data-cards="${player.id}"]`);
    cards.style.setProperty('--deal-delay', `${dealDelayFor(player.id)}ms`);
    renderCards(cards, player.hole, !revealAll || player.folded, 2, dealAnimationPending && settings.dealAnimation !== 'instant', winningCards);
    cards.className = `cards hole-cards${folders.has(player.id) ? (foldAnimatedKeys.has(`${state.handNumber}:${player.id}`) ? ' mucked' : ' folding mucked') : ''}`;
    renderActionPill(player.id, seat.querySelector(`[data-action-pill="${player.id}"]`));
    const bubble = seat.querySelector(`[data-emote="${player.id}"]`);
    if (bubble) {
      const show = emoteState.id === player.id && Date.now() < emoteState.until;
      bubble.hidden = !show;
      bubble.textContent = show ? emoteState.text : '';
    }
  }
}

function handLabel(player) {
  if (player.hole.length < 2) return '';
  if (state.board.length >= 3) return evaluateHand([...player.hole, ...state.board]).name;
  const [a, b] = player.hole;
  if (rankOf(a) === rankOf(b)) return 'Pocket pair';
  const high = Math.max(rankOf(a), rankOf(b));
  const highName = ['Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Jack','Queen','King','Ace'][high];
  return suitOf(a) === suitOf(b) ? `${highName} high suited` : `${highName} high`;
}

function lastActionFor(playerIndex) {
  const actions = state.history.filter(
    (entry) => entry.hand === state.handNumber && entry.player === playerIndex &&
      ['fold', 'check', 'call', 'bet', 'raise', 'blind'].includes(entry.action),
  );
  return actions[actions.length - 1] || null;
}

function lastActionEntry() {
  const actions = state.history.filter(
    (entry) => entry.hand === state.handNumber &&
      ['fold', 'check', 'call', 'bet', 'raise'].includes(entry.action),
  );
  return actions[actions.length - 1] || null;
}

function actionText(entry) {
  if (!entry) return '';
  const name = state.players[entry.player]?.name || 'Player';
  const labels = {
    fold: 'folds',
    check: 'checks',
    call: `calls ${entry.amount}`,
    bet: `bets ${entry.amount}`,
    raise: `raises to ${entry.amount}`,
  };
  return `${name} ${labels[entry.action]}`;
}

function renderLastAction() {
  const banner = els['last-action'];
  if (!banner) return;
  const recent = state.history.filter(
    (entry) => entry.hand === state.handNumber &&
      ['fold', 'check', 'call', 'bet', 'raise'].includes(entry.action),
  ).slice(-4);
  if (!recent.length) {
    banner.textContent = state.handNumber ? 'Blinds posted — action starting' : '';
    banner.className = 'last-action';
    return;
  }
  const latest = recent[recent.length - 1];
  banner.className = `last-action action-${latest.action}`;
  const acting = state.actorIndex !== null && state.street !== 'complete'
    ? `<span class="acting-now">${state.players[state.actorIndex].name} acting</span>`
    : '';
  banner.innerHTML = `${acting}<span class="latest">${actionText(latest)}</span>`;
}

function renderActionPill(playerIndex, pill) {
  if (!pill) return;
  const entry = lastActionFor(playerIndex);
  if (!entry) {
    pill.hidden = true;
    return;
  }
  const player = state.players[playerIndex];
  const isAllIn = player.allIn && ['call', 'bet', 'raise'].includes(entry.action);
  const labels = {
    fold: 'Fold',
    check: 'Check',
    call: `Call ${entry.amount}`,
    bet: `Bet ${entry.amount}`,
    raise: `Raise to ${entry.amount}`,
    blind: `Blind ${entry.amount}`,
  };
  pill.textContent = isAllIn ? `ALL-IN ${player.bet || entry.amount}` : labels[entry.action];
  pill.className = `action-pill action-${isAllIn ? 'allin' : entry.action}`;
  const key = `${state.handNumber}:${state.history.length}:${entry.action}:${entry.amount}`;
  if (restoredRenderDone && lastActionKeys[playerIndex] !== key) {
    pill.classList.add('pop');
    lastActionKeys[playerIndex] = key;
  }
  pill.hidden = false;
}

function renderChipBet(playerIndex, chip) {
  if (!chip) return;
  const bet = state.players[playerIndex].bet;
  chip.hidden = bet <= 0 || state.street === 'complete';
  chip.textContent = bet > 0 ? `${bet}` : '';
  chip.classList.toggle('chip-move', bet !== lastBetAmounts[playerIndex] && bet > 0);
  lastBetAmounts[playerIndex] = bet;
}

function winningCardSet() {
  if (state.street !== 'complete' || state.result?.type !== 'showdown') return null;
  const set = new Set();
  for (const winner of state.result.winners) {
    const evaluation = evaluateHand([...state.players[winner].hole, ...state.board]);
    for (const card of evaluation.cards) set.add(card);
  }
  return set;
}

function renderPotAward() {
  const chip = els['pot-chip'];
  if (state.street !== 'complete' || !state.result || state.result.winners.length !== 1) {
    if (state.street !== 'complete') {
      chip.className = 'pot-chip';
      awardAnimationHand = 0;
    }
    return;
  }
  if (awardAnimationHand === state.handNumber) return;
  awardAnimationHand = state.handNumber;
  chip.className = `pot-chip ${state.result.winners[0] === 0 ? 'award-hero' : 'award-ai'}`;
}

function renderConfetti() {
  if (state.street !== 'complete' || !state.result || state.result.winners.length !== 1) return;
  if (confettiHand === state.handNumber) return;
  confettiHand = state.handNumber;
  const winner = state.result.winners[0];
  burstConfetti(
    winner === 0
      ? els['hero-confetti']
      : document.querySelector(`[data-confetti="${winner}"]`),
    state.matchWinner !== null ? 46 : 24,
  );
}

function renderMatchBanner() {
  const banner = els['match-banner'];
  const ended = state.matchWinner !== null && state.matchWinner !== undefined;
  if (!ended && !pendingStart) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  const button = els['new-match'];
  const startButton = els['start-game'];
  const tournamentButton = els['match-tournament'];
  if (tournamentButton) tournamentButton.hidden = true;
  if (!advancingTournament) button.disabled = false;
  if (pendingStart) {
    banner.hidden = false;
    els['match-banner-title'].textContent = state.mode === 'tournament'
      ? `Tournament table ${state.tournamentStage}`
      : 'Ready';
    els['match-banner-text'].textContent = 'Press Start game when ready.';
    button.hidden = true;
    startButton.hidden = false;
    return;
  }
  startButton.hidden = true;
  button.hidden = false;
  if (state.mode === 'tournament' && state.tournamentAdvance) {
    els['match-banner-title'].textContent = `Tournament stage ${state.tournamentStage} won`;
    els['match-banner-text'].textContent = `Advance to stage ${state.tournamentStage + 1}: ${TOURNAMENT_STAGES[state.tournamentStage].stack} chips, blinds ${TOURNAMENT_STAGES[state.tournamentStage].smallBlind}/${TOURNAMENT_STAGES[state.tournamentStage].bigBlind}.`;
    button.textContent = 'Next tournament stage';
  } else if (state.mode === 'tournament' && state.matchWinner === 0) {
    els['match-banner-title'].textContent = 'Tournament champion';
    els['match-banner-text'].textContent = 'You won all 3 tournament stages.';
    button.textContent = 'New tournament';
  } else if (state.mode === 'tournament') {
    els['match-banner-title'].textContent = 'Game over';
    els['match-banner-text'].textContent = 'You were knocked out of the tournament.';
    button.textContent = 'New tournament';
  } else {
    els['match-banner-title'].textContent = state.matchWinner === 0 ? 'You win the match' : 'AI wins the match';
    els['match-banner-text'].textContent = state.matchWinner === 0
      ? 'All AI players are busted. Start a new match when ready.'
      : 'You are busted. Start a new match to run it back.';
    button.textContent = 'Try again';
    if (tournamentButton) tournamentButton.hidden = false;
  }
}

function scheduleRunout() {
  if (state.street !== 'runout') {
    if (runoutTimer) clearTimeout(runoutTimer);
    runoutTimerKey = '';
    return;
  }
  const key = `${state.handNumber}:${state.board.length}:${state.runoutNext}`;
  if (key === runoutTimerKey) return;
  runoutTimerKey = key;
  if (runoutTimer) clearTimeout(runoutTimer);
  runoutTimer = setTimeout(() => {
    if (state.street !== 'runout') return;
    advanceRunout(state);
    playTone(state.street === 'complete' ? 660 : 523);
    afterAction();
  }, speedDelays().runout);
}

function scheduleAutoDeal() {
  if (pendingStart || !settings.autoDeal || state.matchWinner !== null || state.gameOver || state.tournamentAdvance || (state.handNumber > 0 && state.street !== 'complete')) {
    if (autoDealTimer) clearTimeout(autoDealTimer);
    autoDealTimerKey = '';
    return;
  }
  const key = `${state.handNumber}:${state.result?.type || 'first'}:${settings.speed}:${state.mode}`;
  if (key === autoDealTimerKey) return;
  autoDealTimerKey = key;
  if (autoDealTimer) clearTimeout(autoDealTimer);
  const delay = state.handNumber === 0
    ? 350
    : state.result?.type === 'showdown' ? speedDelays().showdown : speedDelays().fold;
  const token = ++autoDealToken;
  autoDealTimer = setTimeout(() => { if (token === autoDealToken) startNewHand(); }, delay);
}

function turnStatusText() {
  const stage = state.mode === 'tournament' ? `Tournament table ${state.tournamentStage}/3 · mixed AI · blinds ${state.smallBlind}/${state.bigBlind} · ` : '';
  if (state.tournamentAdvance) return `${stage}Stage won — advance when ready`;
  if (state.matchWinner === 0) return state.mode === 'tournament' ? 'Tournament champion' : 'You win — AI busted';
  if (state.matchWinner !== null && state.matchWinner !== undefined) return state.mode === 'tournament' ? 'Game over — knocked out' : 'AI wins — you busted';
  if (pendingStart) return `${stage}Press Start game when ready`;
  if (state.handNumber === 0) return `${stage}Dealing first hand…`;
  if (state.street === 'runout') return `${stage}All-in — dealing runout…`;
  if (state.street === 'complete') return settings.autoDeal ? `${stage}Next hand dealing…` : `${stage}Hand complete`;
  if (state.actorIndex === 0) return isInputLocked() ? `${stage}Your turn…` : `${stage}Your turn`;
  if (state.actorIndex !== null) return `${stage}${state.players[state.actorIndex].name} thinking…`;
  return stage + capitalize(state.street);
}

let preAction = null;
function executePreAction() {
  if (!preAction || state.actorIndex !== 0 || state.street === 'complete' || pendingStart) return;
  const summary = legalActionSummary(state, 0);
  const action = preAction; preAction = null;
  if (action === 'fold' && summary.canFold) heroAction({ type: 'fold' });
  else if (action === 'check-fold') heroAction(summary.canCheck ? { type: 'check' } : { type: 'fold' });
  else if (action === 'call-any' && summary.callAmount > 0) heroAction({ type: 'call' });
  else if (action === 'call-any' && summary.canCheck) heroAction({ type: 'check' });
}
function renderActions() {
  if (els['pre-actions']) {
    els['pre-actions'].hidden = state.actorIndex === 0 || state.street === 'complete' || pendingStart;
    els['pre-actions'].querySelectorAll('[data-pre-action]').forEach((b)=>b.classList.toggle('selected', b.dataset.preAction===preAction));
  }
  setTimeout(executePreAction, 0);
  const summary = legalActionSummary(state, 0);
  const locked = isInputLocked();
  const heroTurn = summary.isTurn && !locked;

  els['fold-button'].disabled = !heroTurn || !summary.canFold;
  els['fold-button'].textContent = 'Fold';

  const checkCall = els['check-call-button'];
  checkCall.disabled = !heroTurn || (!summary.canCheck && summary.callAmount <= 0);
  checkCall.textContent = summary.canCheck || summary.callAmount <= 0 ? 'Check' : `Call ${summary.callAmount}`;
  checkCall.classList.toggle(
    'danger',
    summary.callAmount > 0 && summary.callAmount >= state.players[0].stack,
  );

  const canBetOrRaise = summary.canBet || summary.canRaise;
  const betRaise = els['bet-raise-button'];
  betRaise.disabled = !heroTurn || !canBetOrRaise;
  betRaise.textContent = summary.canBet ? 'Bet' : 'Raise';
  betRaise.classList.toggle('confirming', raisePanelOpen && canBetOrRaise);
  if (!raisePanelOpen) betRaise.classList.remove('danger');
  betRaise.setAttribute('aria-expanded', String(raisePanelOpen && canBetOrRaise));

  if (!canBetOrRaise || !heroTurn) raisePanelOpen = false;
  els['raise-controls'].hidden = !raisePanelOpen;
  if (raisePanelOpen && summary.minRaise !== null) {
    const slider = els['raise-slider'];
    slider.min = summary.minRaise;
    slider.max = summary.maxRaise;
    const clamped = clampRaiseAmount(state, 0, Number(slider.value) || summary.minRaise);
    slider.value = clamped;
    els['raise-input'].min = summary.minRaise;
    els['raise-input'].max = summary.maxRaise;
    els['raise-label'].textContent = summary.canBet ? 'Bet' : 'Raise to';
    updateRaiseControls(clamped);
  }

  els['new-hand'].disabled = state.street !== 'complete' || state.matchWinner !== null || state.gameOver || state.tournamentAdvance;
  els['new-hand'].textContent = state.handNumber === 0 ? 'Deal now' : 'Deal next hand now';
  els.rebuy.disabled = true;
  els.rebuy.title = 'Rebuy is disabled during a bust-out match; reset the match instead.';
  els['reset-stacks'].disabled = false;
}

function updateRaiseControls(amount) {
  const summary = legalActionSummary(state, 0);
  const clamped = clampRaiseAmount(state, 0, amount);
  if (clamped === null) return;
  els['raise-slider'].value = clamped;
  els['raise-input'].value = clamped;
  els['raise-amount'].textContent = clamped;
  const additional = clamped - state.players[0].bet;
  const isAllIn = clamped >= summary.allInAmount;
  const isLarge = additional >= Math.max(250, state.players[0].stack * 0.5);
  const betRaise = els['bet-raise-button'];
  betRaise.textContent = isAllIn
    ? `ALL-IN ${clamped}`
    : `${summary.canBet ? 'Bet' : 'Raise to'} ${clamped}`;
  betRaise.classList.toggle('danger', isAllIn || isLarge);
  betRaise.classList.add('confirming');
}

function helperDrawText(view) {
  const cards = [...view.hole, ...view.board];
  const suits = {}; for (const c of cards) suits[suitOf(c)] = (suits[suitOf(c)] || 0) + 1;
  const flushDraw = Object.values(suits).some((n) => n === 4);
  const ranks = [...new Set(cards.map(rankOf))].sort((a,b)=>a-b);
  let straightDraw = false;
  for (let i=0;i<ranks.length;i++) if (ranks.filter(r=>r>=ranks[i]&&r<ranks[i]+5).length===4) straightDraw=true;
  const made = view.board.length>=3 ? evaluateHand(cards).name : 'preflop';
  return `${made}${flushDraw?' - flush draw, about 9 outs':''}${straightDraw?' - straight draw':''}.`;
}
function helperAction(equity, potOdds, view) {
  if (view.toCall > 0) {
    if (equity < potOdds) return `Fold - equity ${percent(equity)} is below pot odds ${percent(potOdds)}.`;
    if (equity > 0.65) return `Raise - strong equity ${percent(equity)}.`;
    return `Call ${view.toCall} - equity ${percent(equity)} beats pot odds ${percent(potOdds)}.`;
  }
  if (equity > 0.6) return `Bet/Raise - strong equity ${percent(equity)}.`;
  return `Check - equity ${percent(equity)}, take the free card.`;
}
function renderTraining() {
  const panel = els['training-panel'];
  if ((!settings.training && !settings.helperMode) || state.actorIndex !== 0 || state.street === 'complete') {
    panel.hidden = true;
    return;
  }
  const view = viewForPlayer(state, 0);
  const key = JSON.stringify([
    state.handNumber, state.street, view.hole, view.board, view.pot, view.toCall,
    view.history.length,
  ]);
  if (trainingCache.key !== key) {
    const info = estimateEquity(view, { simulations: 900, rng: createRng(20261224) });
    const potOdds = view.toCall > 0 ? view.toCall / (view.pot + view.toCall) : 0;
    trainingCache = {
      key,
      html: `Estimated equity <strong>${percent(info.equity)}</strong>` +
        (view.toCall > 0 ? ` · pot odds to call <strong>${percent(potOdds)}</strong>` : '') +
        (settings.helperMode ? `<br><strong>Helper: ${helperAction(info.equity, potOdds, view)}</strong>` : '') +
        `<br><span>${helperDrawText(view)} Estimate vs likely range, not actual AI cards.</span>`,
    };
  }
  panel.innerHTML = trainingCache.html;
  panel.hidden = false;
}

function renderStats() {
  const hands = profile.hands;
  const vpip = hands ? percent(profile.vpipHands / hands) : '—';
  const pfr = hands ? percent(profile.pfrHands / hands) : '—';
  const foldToBet = profile.facedBetDecisions
    ? percent(profile.foldsToBet / profile.facedBetDecisions)
    : '—';
  els['session-stats'].textContent =
    `Hands ${hands} · Net ${profile.netChips >= 0 ? '+' : ''}${profile.netChips} chips · ` +
    `Seed ${state.seed} · Your VPIP ${vpip} · PFR ${pfr} · Fold to bet ${foldToBet}. ` +
    'The AI adapts to these tendencies.';
}

function renderHistory() {
  const key = `${state.handNumber}:${state.history.length}`;
  if (key === historyRenderKey) return;
  historyRenderKey = key;
  const entries = state.history.filter((entry) => entry.hand === state.handNumber).slice(-9);
  els.history.replaceChildren(
    ...entries.map((entry) => {
      const li = document.createElement('li');
      li.textContent = entry.text;
      return li;
    }),
  );
}

let emoteState = { id: null, text: '', until: 0 };
let lastEmoteHand = 0;
const ELIMINATOR_TAUNTS = [
  '🔥 One down. Who is next?',
  '💀 That seat is mine now.',
  '😈 Thanks for the chips.',
  '👑 Elimination looks good on me.',
  '⚔️ No mercy at this table.',
  '🗡️ Another stack collected.',
  '😏 You saw that coming, right?',
  '🏆 Champion pace. Keep up.',
  '🧊 Cold. Calculated. Gone.',
  '🎯 Target eliminated.',
];
function maybeEliminationEmote() {
  if (settings.emotes === false || state.street !== 'complete' || !state.result) return;
  if (lastEmoteHand === state.handNumber) return;
  const eliminated = state.players.filter((p) => p.stack === 0 && p.hole.length);
  if (!eliminated.length) return;
  const winner = state.result.winners.find((id) => id !== 0 && !eliminated.some((p) => p.id === id));
  if (winner === undefined) return; // loser stays silent; hero eliminator says nothing
  lastEmoteHand = state.handNumber;
  if (Math.random() > 0.75) return; // occasional, mostly elimination showdowns
  emoteState = {
    id: winner,
    text: ELIMINATOR_TAUNTS[Math.floor(Math.random() * ELIMINATOR_TAUNTS.length)],
    until: Date.now() + 3200,
  };
  setTimeout(render, 3250);
}

function heroAction(action) {
  if (state.actorIndex !== 0 || isInputLocked()) return;
  const view = viewForPlayer(state, 0);
  if (view.toCall > 0) {
    profile.facedBetDecisions += 1;
    if (action.type === 'fold') profile.foldsToBet += 1;
  }
  if (state.street === 'preflop' && (action.type === 'call' || action.type === 'raise')) {
    currentHandFlags.vpip = true;
    if (action.type === 'raise') currentHandFlags.pfr = true;
  }
  raisePanelOpen = false;
  applyAction(state, 0, action);
  playSound(action.type === 'fold' ? 'fold' : action.type === 'check' ? 'check' : 'chip');
  if (action.type === 'raise' && state.players[0].stack === 0) buzz([40, 40, 80]);
  afterAction();
}

function afterAction() {
  maybeEliminationEmote();
  if (state.street === 'complete' && profile.countedHand !== state.handNumber && state.handNumber > 0) {
    profile.countedHand = state.handNumber;
    profile.hands += 1;
    profile.netChips += state.players[0].stack - handStartHeroStack;
    if (currentHandFlags.vpip) profile.vpipHands += 1;
    if (currentHandFlags.pfr) profile.pfrHands += 1;
    if (state.result?.winners.includes(0)) { playSound('win'); buzz([60, 40, 120]); }
  }
  if (state.actorIndex === 0 && state.street !== 'complete') { lockInputBriefly(); buzz(25); }
  render();
}

function scheduleAi() {
  if (!state.actorIndex || state.street === 'complete') {
    if (aiTimer) clearTimeout(aiTimer);
    aiTimerKey = '';
    return;
  }
  const actor = state.actorIndex;
  const key = `${state.handNumber}:${state.history.length}:${actor}:${settings.speed}:${state.mode}`;
  if (key === aiTimerKey && aiTimer) return;
  aiTimerKey = key;
  if (aiTimer) clearTimeout(aiTimer);
  aiTimer = setTimeout(() => {
    aiTimer = null; aiTimerKey = '';
    if (state.actorIndex !== actor || state.street === 'complete') return;
    try {
      const view = viewForPlayer(state, actor);
      const rng = createRng(state.aiRngState || 1);
      const decision = chooseAiAction(view, { difficulty: effectiveDifficulty(actor), profile: opponentProfileForAi(), rng });
      state.aiRngState = rng.state;
      applyAction(state, actor, decision);
      playSound(decision.type === 'fold' ? 'fold' : decision.type === 'check' ? 'check' : 'chip');
    } catch {
      const summary = legalActionSummary(state, actor);
      applyAction(state, actor, summary.canCheck ? { type: 'check' } : { type: 'fold' });
    }
    afterAction();
  }, speedDelays().ai);
}

function dealDelayFor(playerId) {
  if (settings.dealAnimation === 'instant' || state.handNumber === 0) return 0;
  const count = state.players.length;
  const order = (playerId - state.dealerIndex - 1 + count) % count;
  return order * 70;
}

function startNewHand() {
  if (state.handNumber > 0 && state.street !== 'complete') return;
  if (lastStartedHand === state.handNumber && state.handNumber > 0) return;
  if (!pendingStart && (state.street !== 'complete' || state.matchWinner !== null || state.gameOver || state.tournamentAdvance)) return;
  pendingStart = false;
  autoDealToken++;
  lastStartedHand = state.handNumber;
  if (autoDealTimer) clearTimeout(autoDealTimer);
  currentHandFlags = { vpip: false, pfr: false };
  trainingCache = { key: '', html: '' };
  raisePanelOpen = false;
  foldAnimation = { hand: 0, done: true };
  boardAnimationKey = '';
  awardAnimationHand = 0;
  confettiHand = 0;
  foldAnimatedKeys = new Set();
  dealAnimationPending = true;
  lastActionKeys = {};
  lastBetAmounts = {};
  startHand(state);
  if (settings.dealAnimation !== 'instant' && settings.sound) {
    const alive = state.players.filter((p) => p.stack > 0 || p.hole.length).length;
    for (let i = 0; i < alive * 2; i++) setTimeout(() => playTone(720 + (i % 3) * 60), i * 140);
  }
  handStartHeroStack = state.players[0].stack + state.players[0].totalBet;
  playTone(523);
  if (state.actorIndex === 0) lockInputBriefly();
  render();
}

els['new-hand'].addEventListener('click', startNewHand);
els['start-game'].addEventListener('click', startNewHand);

els.rebuy.addEventListener('click', () => {
  if (rebuyPlayer(state, 0)) playTone(587);
  render();
});

function restartConfiguredGame(tournamentStage = 1, seed = randomSeed(), confirmLabel = null) {
  if (confirmLabel && !confirm(confirmLabel)) return false;
  if (aiTimer) clearTimeout(aiTimer);
  if (autoDealTimer) clearTimeout(autoDealTimer);
  if (runoutTimer) clearTimeout(runoutTimer);
  aiTimerKey = ''; autoDealTimerKey = ''; runoutTimerKey = '';
  profile.countedHand = state.handNumber;
  if (settings.randomTheme) {
    const themes = THEME_LIST.map(([id])=>id).filter((t) => t !== settings.theme); if (themes.length) {
    settings.theme = themes[Math.floor(Math.random() * themes.length)];
    if (els.theme) els.theme.value = settings.theme;
    renderThemeControls();
    }
  }
  state = createConfiguredGame(seed, tournamentStage);
  handStartHeroStack = state.players[0].stack;
  currentHandFlags = { vpip: false, pfr: false };
  raisePanelOpen = false;
  matchSettingsOpenedHand = 0;
  pendingStart = true;
  advancingTournament = false;
  if (els.seed) els.seed.value = state.seed;
  state.message = 'New game ready. Press Start game when ready.';
  render();
  return true;
}

els['reset-stacks'].addEventListener('click', () => {
  const label = settings.mode === 'tournament' ? 'Restart the tournament at stage 1?' : 'Reset the match?';
  restartConfiguredGame(1, randomSeed(), label);
});

els['new-match'].addEventListener('click', () => {
  if (advancingTournament) return;
  advancingTournament = true;
  els['new-match'].disabled = true;
  const advancing = state.mode === 'tournament' && state.tournamentAdvance;
  const started = restartConfiguredGame(advancing ? state.tournamentStage + 1 : 1, randomSeed(), null);
  if (!started) {
    advancingTournament = false;
    els['new-match'].disabled = false;
  }
});

els['new-session'].addEventListener('click', () => {
  const seed = randomSeed();
  els.seed.value = seed;
  profile = {
    hands: 0, netChips: 0, vpipHands: 0, pfrHands: 0,
    facedBetDecisions: 0, foldsToBet: 0, countedHand: 0,
  };
  restartConfiguredGame(1, seed, 'Reset stacks, session stats, and the current hand?');
});

els.difficulty.addEventListener('change', () => {
  settings.difficulty = els.difficulty.value;
  render();
});
if (els.theme) els.theme.addEventListener('change', () => {
  settings.theme = els.theme.value;
  save();
  renderThemeControls();
  render();
});
if (els['random-theme']) els['random-theme'].addEventListener('change', () => {
  settings.randomTheme = els['random-theme'].checked;
  render();
});
if (els.speed) els.speed.addEventListener('change', () => {
  settings.speed = els.speed.value;
  render();
});
if (els['ai-count']) els['ai-count'].addEventListener('change', () => {
  const previous = settings.aiCount;
  settings.aiCount = Number(els['ai-count'].value) || 1;
  if (!restartConfiguredGame(1, randomSeed(), 'Start a new game with this many AI players?')) {
    settings.aiCount = previous;
    els['ai-count'].value = String(previous);
    render();
  }
});
if (els.mode) els.mode.addEventListener('change', () => {
  const previous = settings.mode;
  settings.mode = els.mode.value;
  if (!restartConfiguredGame(1, randomSeed(), 'Start a new game in this mode?')) {
    settings.mode = previous;
    els.mode.value = previous;
    render();
  }
});
els.training.addEventListener('change', () => {
  settings.training = els.training.checked;
  render();
});
if (els['card-front']) els['card-front'].addEventListener('change', () => { settings.cardFront = els['card-front'].value; settings.themeCardColors = settings.cardFront !== 'plain'; render(); });
if (els['suit-colors']) els['suit-colors'].addEventListener('change', () => { settings.suitColors = els['suit-colors'].value; settings.themeSuitColors = settings.suitColors === 'theme'; save(); render(); });
if (els['suit-colors']) els['suit-colors'].value = settings.suitColors || (settings.themeSuitColors ? 'theme' : 'classic');
if (els['gradient-suit']) els['gradient-suit'].addEventListener('change', () => { settings.gradientSuit = els['gradient-suit'].checked; save(); render(); });
if (els['helper-mode']) els['helper-mode'].addEventListener('change', () => { settings.helperMode = els['helper-mode'].checked; trainingCache = { key: '', html: '' }; render(); });
if (els['card-back']) els['card-back'].addEventListener('change', () => { settings.cardBack = els['card-back'].value; render(); });
if (els['card-back-style']) els['card-back-style'].addEventListener('change', () => { settings.cardBackStyle = els['card-back-style'].value; render(); });
if (els.felt) els.felt.addEventListener('change', () => { settings.felt = els.felt.value; render(); });
if (els['match-tournament']) els['match-tournament'].addEventListener('click', () => { settings.mode = 'tournament'; if (els.mode) els.mode.value = 'tournament'; restartConfiguredGame(1, randomSeed(), 'Move to tournament?'); });
if (els['deal-animation']) els['deal-animation'].addEventListener('change', () => {
  settings.dealAnimation = els['deal-animation'].value;
  render();
});
for (const [id, key] of [['card-back', 'cardBack'], ['felt', 'felt']]) {
  if (els[id]) els[id].addEventListener('change', () => { settings[key] = els[id].value; render(); });
}
if (els.volume) els.volume.addEventListener('input', () => { settings.volume = Number(els.volume.value); save(); });
if (els.emotes) els.emotes.addEventListener('change', () => { settings.emotes = els.emotes.checked; render(); });
if (els.haptics) els.haptics.addEventListener('change', () => { settings.haptics = els.haptics.checked; buzz(20); render(); });
els.sound.addEventListener('change', () => {
  settings.sound = els.sound.checked;
  if (settings.sound) playTone(440);
  render();
});
els.shortcuts.addEventListener('change', () => {
  settings.shortcuts = els.shortcuts.checked;
  render();
});

els['auto-deal'].addEventListener('change', () => {
  settings.autoDeal = els['auto-deal'].checked;
  render();
});

els['large-text'].addEventListener('change', () => {
  settings.largeText = els['large-text'].checked;
  render();
});
els['high-contrast'].addEventListener('change', () => {
  settings.highContrast = els['high-contrast'].checked;
  render();
});

els['fold-button'].addEventListener('click', () => heroAction({ type: 'fold' }));
els['check-call-button'].addEventListener('click', () => {
  const summary = legalActionSummary(state, 0);
  heroAction({ type: summary.canCheck ? 'check' : 'call' });
});
els['bet-raise-button'].addEventListener('click', () => {
  if (isInputLocked()) return;
  if (!raisePanelOpen) {
    raisePanelOpen = true;
    render();
    return;
  }
  const amount = clampRaiseAmount(state, 0, Number(els['raise-input'].value));
  if (amount !== null) heroAction({ type: 'raise', amount });
});
els['raise-cancel'].addEventListener('click', () => {
  raisePanelOpen = false;
  render();
});
els['raise-slider'].addEventListener('input', () => updateRaiseControls(Number(els['raise-slider'].value)));
els['raise-input'].addEventListener('change', () => updateRaiseControls(Number(els['raise-input'].value)));

document.querySelectorAll('[data-preset]').forEach((button) => {
  button.addEventListener('click', () => {
    const summary = legalActionSummary(state, 0);
    if (summary.minRaise === null) return;
    const pot = potSize(state);
    const toCall = Math.max(0, state.currentBet - state.players[0].bet);
    let target;
    if (button.dataset.preset === 'min') target = summary.minRaise;
    else if (button.dataset.preset === 'allin') target = summary.maxRaise;
    else {
      const fraction = { 'third-pot': 0.33, 'half-pot': 0.5, 'three-quarter-pot': 0.75, pot: 1 }[button.dataset.preset] || 1;
      target = state.currentBet === 0
        ? Math.round(pot * fraction)
        : state.currentBet + Math.round((pot + toCall) * fraction);
    }
    updateRaiseControls(target);
  });
});

document.addEventListener('keydown', (event) => {
  if (!settings.shortcuts || event.metaKey || event.ctrlKey || event.altKey) return;
  const tag = document.activeElement?.tagName;
  const typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
  const key = event.key.toLowerCase();
  if (typing && key !== 'escape' && key !== 'enter') return;

  if (key === 'f') heroAction({ type: 'fold' });
  else if (key === 'c') {
    const summary = legalActionSummary(state, 0);
    heroAction({ type: summary.canCheck ? 'check' : 'call' });
  } else if (key === 'r' || key === 'b') {
    if (!isInputLocked() && !raisePanelOpen) {
      raisePanelOpen = true;
      render();
    } else if (raisePanelOpen) {
      const amount = clampRaiseAmount(state, 0, Number(els['raise-input'].value));
      if (amount !== null) heroAction({ type: 'raise', amount });
    }
  } else if (key === 'enter' && raisePanelOpen) {
    const amount = clampRaiseAmount(state, 0, Number(els['raise-input'].value));
    if (amount !== null) heroAction({ type: 'raise', amount });
  } else if (key === 'escape') {
    raisePanelOpen = false;
    render();
  } else if (key === 'n') startNewHand();
  else return;
  event.preventDefault();
});

function buzz(pattern) {
  if (settings.haptics !== false && navigator.vibrate) navigator.vibrate(pattern);
}

function playSound(kind) {
  const notes = { chip: [880, 1320], check: [180, 180], fold: [320, 220], win: [660, 880, 1100], turn: [520] };
  (notes[kind] || []).forEach((freq, i) => setTimeout(() => playTone(freq), i * 90));
}

function playTone(frequency) {
  if (!settings.sound) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = frequency;
    oscillator.type = 'sine';
    gain.gain.setValueAtTime(0.05, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.12);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.13);
  } catch {
    // Sound is optional; ignore browser audio restrictions.
  }
}

function percent(value) {
  return `${Math.round(value * 100)}%`;
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' }).then((reg) => {
    reg.update();
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          const bar = document.createElement('div'); bar.className = 'update-bar';
          bar.innerHTML = 'Update available <button type="button">Refresh</button>';
          bar.querySelector('button').addEventListener('click', () => location.reload());
          document.body.append(bar);
        }
      });
    });
  })
    .then((registration) => registration.update())
    .catch(() => {});
}

render();
window.__pokerBooted = true;
if (window.__pokerBootTimer) clearTimeout(window.__pokerBootTimer);

if (els['reset-settings']) els['reset-settings'].addEventListener('click', () => { if (confirm('Reset all settings to defaults?')) { localStorage.removeItem(SETTINGS_KEY); location.reload(); } });

document.querySelectorAll('[data-settings-tab]').forEach((button) => button.addEventListener('click', () => {
  document.querySelectorAll('[data-settings-tab]').forEach((b) => b.classList.toggle('selected', b === button));
  document.querySelectorAll('[data-settings-group]').forEach((group) => { group.hidden = group.dataset.settingsGroup !== button.dataset.settingsTab; });
}));
document.querySelectorAll('[data-settings-group]').forEach((group) => { group.hidden = group.dataset.settingsGroup !== 'game'; });
if (els['stack-display']) els['stack-display'].addEventListener('change', () => { settings.stackDisplay = els['stack-display'].value; render(); });

document.querySelectorAll('[data-pre-action]').forEach((button) => button.addEventListener('click', () => {
  preAction = preAction === button.dataset.preAction ? null : button.dataset.preAction;
  render();
}));
