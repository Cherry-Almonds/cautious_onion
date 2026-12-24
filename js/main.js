import { createRng, displayCard, rankOf, RANKS, SUIT_SYMBOLS, suitOf } from './cards.js';
import {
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

const SAVE_KEY = 'heads-up-holdem-v1';
const PROFILE_KEY = 'heads-up-holdem-profile-v1';
const SETTINGS_KEY = 'heads-up-holdem-settings-v1';
const SUIT_CLASSES = ['suit-spades', 'suit-hearts', 'suit-diamonds', 'suit-clubs'];

const els = Object.fromEntries(
  [
    'difficulty', 'training', 'four-color', 'sound', 'shortcuts', 'auto-deal', 'seed', 'new-session',
    'new-hand', 'rebuy', 'reset-stacks', 'turn-status',
    'ai-panel', 'ai-name', 'ai-dealer', 'ai-stack', 'ai-cards', 'ai-bet', 'ai-fold-badge',
    'pot', 'board', 'message', 'training-panel', 'hero-panel', 'hero-bet', 'hero-cards', 'hero-dealer', 'hero-stack', 'hero-hand-label', 'hero-fold-badge',
    'fold-button', 'check-call-button', 'bet-raise-button',
    'raise-controls', 'raise-label', 'raise-slider', 'raise-amount', 'raise-input',
    'raise-cancel', 'raise-button', 'shortcut-hint', 'session-stats', 'history',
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
  training: false,
  fourColor: false,
  sound: false,
  shortcuts: true,
  autoDeal: false,
});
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
let boardAnimationKey = '';

els.difficulty.value = settings.difficulty;
els.training.checked = settings.training;
els['four-color'].checked = settings.fourColor;
els.sound.checked = settings.sound;
els.shortcuts.checked = settings.shortcuts;
els['auto-deal'].checked = settings.autoDeal;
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
      if (parsed.version === 1 && Array.isArray(parsed.players) && parsed.players.length === 2) {
        if (!parsed.aiRngState) parsed.aiRngState = ((parsed.seed ^ 0x9e3779b9) >>> 0) || 1;
        return parsed;
      }
    }
  } catch {
    // fall through to a fresh game
  }
  return createGame({ seed: (Date.now() % 2147483647) || 1 });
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

function renderCards(container, cards, faceDown = false, slots = 2, animate = false) {
  container.replaceChildren();
  for (let i = 0; i < slots; i++) {
    const card = cardElement(cards[i] ?? null, faceDown && cards[i] !== undefined);
    if (animate && cards[i] !== undefined) card.classList.add('dealt');
    container.append(card);
  }
}

function betText(player) {
  const parts = [];
  if (player.bet > 0) parts.push(`Bet ${player.bet}`);
  if (player.lastAction) parts.push(player.lastAction);
  if (player.allIn && state.street !== 'complete') parts.push('All-in');
  return parts.join(' · ');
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

function render() {
  const hero = state.players[0];
  const ai = state.players[1];
  const revealAi =
    (state.street === 'complete' && state.result?.type === 'showdown') ||
    (ai.allIn && hero.allIn && state.street !== 'complete');

  const folderIndex = state.result?.type === 'fold' ? 1 - state.result.winners[0] : null;
  if (folderIndex !== null && foldAnimation.hand !== state.handNumber) {
    foldAnimation = { hand: state.handNumber, done: false };
    if (foldTimer) clearTimeout(foldTimer);
    foldTimer = setTimeout(() => {
      foldAnimation.done = true;
      render();
    }, 850);
  }

  document.body.classList.toggle('four-color', settings.fourColor);
  els['ai-panel'].classList.toggle('active', state.actorIndex === 1 && state.street !== 'complete');
  els['hero-panel'].classList.toggle('active', state.actorIndex === 0 && state.street !== 'complete');
  els['ai-panel'].classList.toggle('winner', state.street === 'complete' && Boolean(state.result?.winners.includes(1)));
  els['hero-panel'].classList.toggle('winner', state.street === 'complete' && Boolean(state.result?.winners.includes(0)));
  els['ai-fold-badge'].hidden = folderIndex !== 1;
  els['hero-fold-badge'].hidden = folderIndex !== 0;
  els['shortcut-hint'].hidden = !settings.shortcuts;
  els['ai-stack'].textContent = `${ai.stack} chips`;
  els['hero-stack'].textContent = `${hero.stack} chips`;
  els['ai-dealer'].hidden = state.dealerIndex !== 1 || state.handNumber === 0;
  els['hero-dealer'].hidden = state.dealerIndex !== 0 || state.handNumber === 0;
  renderCards(els['ai-cards'], ai.hole, !revealAi, 2);
  renderCards(els['hero-cards'], hero.hole, false, 2);
  els['ai-cards'].className = `cards hole-cards${folderIndex === 1 ? (foldAnimation.done ? ' mucked' : ' folding') : ''}`;
  els['hero-cards'].className = `cards hole-cards${folderIndex === 0 ? (foldAnimation.done ? ' mucked' : ' folding') : ''}`;
  const nextBoardKey = `${state.handNumber}:${state.board.length}`;
  const animateBoard = boardAnimationKey !== nextBoardKey && state.board.length > 0;
  boardAnimationKey = nextBoardKey;
  renderCards(els.board, state.board, false, 5, animateBoard);
  els['hero-hand-label'].textContent = heroHandLabel();
  els['ai-bet'].textContent = betText(ai);
  els['hero-bet'].textContent = betText(hero);
  els.pot.textContent = state.street === 'complete' && state.result
    ? `Last pot ${state.result.pot}`
    : `Pot ${potSize(state)}`;
  els.message.textContent = state.message;
  els['turn-status'].textContent = turnStatusText();

  renderActions();
  renderTraining();
  renderStats();
  renderHistory();
  save();
  scheduleAi();
  scheduleAutoDeal();
}

function heroHandLabel() {
  const hero = state.players[0];
  if (hero.hole.length < 2) return '';
  if (state.board.length >= 3) return evaluateHand([...hero.hole, ...state.board]).name;
  const [a, b] = hero.hole;
  if (rankOf(a) === rankOf(b)) return 'Pocket pair';
  return suitOf(a) === suitOf(b) ? 'Suited' : '';
}

function scheduleAutoDeal() {
  if (autoDealTimer) clearTimeout(autoDealTimer);
  if (!settings.autoDeal || state.street !== 'complete' || state.handNumber === 0) return;
  autoDealTimer = setTimeout(startNewHand, 1900);
}

function turnStatusText() {
  if (state.handNumber === 0) return 'Press New hand to start.';
  if (state.street === 'complete') return 'Hand complete — press New hand.';
  if (state.actorIndex === 0) return isInputLocked() ? 'Your turn…' : 'Your turn';
  if (state.actorIndex === 1) return 'AI thinking…';
  return capitalize(state.street);
}

function renderActions() {
  const summary = legalActionSummary(state, 0);
  const locked = isInputLocked();
  const heroTurn = summary.isTurn && !locked;

  els['fold-button'].disabled = !heroTurn || !summary.canFold;
  els['fold-button'].textContent = 'Fold';

  const checkCall = els['check-call-button'];
  checkCall.disabled = !heroTurn || (!summary.canCheck && summary.callAmount <= 0);
  checkCall.textContent = summary.canCheck ? 'Check' : `Call ${summary.callAmount}`;
  checkCall.classList.toggle(
    'danger',
    summary.callAmount > 0 && summary.callAmount >= state.players[0].stack,
  );

  const canBetOrRaise = summary.canBet || summary.canRaise;
  const betRaise = els['bet-raise-button'];
  betRaise.disabled = !heroTurn || !canBetOrRaise;
  betRaise.textContent = summary.canBet ? 'Bet' : 'Raise';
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

  els['new-hand'].disabled = state.street !== 'complete';
  els['new-hand'].textContent = state.handNumber === 0 ? 'Deal first hand' : 'New hand';
  els.rebuy.disabled = state.street !== 'complete' || state.players[0].stack >= state.startingStack;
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
  els['raise-button'].textContent = isAllIn
    ? `Confirm ALL-IN ${clamped}`
    : `${summary.canBet ? 'Confirm bet' : 'Confirm raise'} ${clamped}`;
  els['raise-button'].classList.toggle('danger', isAllIn || isLarge);
  els['raise-button'].classList.toggle('primary', !(isAllIn || isLarge));
}

function renderTraining() {
  const panel = els['training-panel'];
  if (!settings.training || state.actorIndex !== 0 || state.street === 'complete') {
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
        `<br><span>Estimate vs AI's likely range, not its actual cards.</span>`,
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
  const entries = state.history.filter((entry) => entry.hand === state.handNumber).slice(-9);
  els.history.replaceChildren(
    ...entries.map((entry) => {
      const li = document.createElement('li');
      li.textContent = entry.text;
      return li;
    }),
  );
}

function confirmLargeAction(action) {
  const hero = state.players[0];
  if (action.type === 'call') {
    const summary = legalActionSummary(state, 0);
    if (summary.callAmount >= hero.stack) {
      return confirm(`Call all-in for ${summary.callAmount} chips?`);
    }
    if (summary.callAmount >= Math.max(250, hero.stack * 0.5)) {
      return confirm(`Call ${summary.callAmount} chips?`);
    }
  }
  if (action.type === 'raise') {
    const additional = action.amount - hero.bet;
    if (action.amount >= hero.bet + hero.stack) {
      return confirm(`Go ALL-IN to ${action.amount} chips?`);
    }
    if (additional >= Math.max(250, hero.stack * 0.5)) {
      return confirm(`Bet/raise to ${action.amount} chips (${additional} more)?`);
    }
  }
  return true;
}

function heroAction(action) {
  if (state.actorIndex !== 0 || isInputLocked()) return;
  if (!confirmLargeAction(action)) return;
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
  playTone(action.type === 'fold' ? 220 : 440);
  afterAction();
}

function afterAction() {
  if (state.street === 'complete' && profile.countedHand !== state.handNumber && state.handNumber > 0) {
    profile.countedHand = state.handNumber;
    profile.hands += 1;
    profile.netChips += state.players[0].stack - handStartHeroStack;
    if (currentHandFlags.vpip) profile.vpipHands += 1;
    if (currentHandFlags.pfr) profile.pfrHands += 1;
    if (state.result?.winners.includes(0)) playTone(660);
  }
  if (state.actorIndex === 0 && state.street !== 'complete') lockInputBriefly();
  render();
}

function scheduleAi() {
  if (aiTimer) clearTimeout(aiTimer);
  if (state.actorIndex !== 1 || state.street === 'complete') return;
  aiTimer = setTimeout(() => {
    if (state.actorIndex !== 1 || state.street === 'complete') return;
    const view = viewForPlayer(state, 1); // no hero hole cards, no deck
    const rng = createRng(state.aiRngState || 1);
    const decision = chooseAiAction(view, {
      difficulty: settings.difficulty,
      profile: opponentProfileForAi(),
      rng,
    });
    state.aiRngState = rng.state;
    applyAction(state, 1, decision);
    playTone(decision.type === 'fold' ? 196 : 392);
    afterAction();
  }, 650);
}

function startNewHand() {
  if (state.street !== 'complete') return;
  currentHandFlags = { vpip: false, pfr: false };
  trainingCache = { key: '', html: '' };
  raisePanelOpen = false;
  foldAnimation = { hand: 0, done: true };
  boardAnimationKey = '';
  startHand(state);
  handStartHeroStack = state.players[0].stack + state.players[0].totalBet;
  playTone(523);
  if (state.actorIndex === 0) lockInputBriefly();
  render();
}

els['new-hand'].addEventListener('click', startNewHand);

els.rebuy.addEventListener('click', () => {
  if (rebuyPlayer(state, 0)) playTone(587);
  render();
});

els['reset-stacks'].addEventListener('click', () => {
  const midHand = state.street !== 'complete';
  if (!confirm(midHand
    ? 'Abandon this hand and reset both stacks to 1,000?'
    : 'Reset both stacks to 1,000?')) return;
  if (aiTimer) clearTimeout(aiTimer);
  if (autoDealTimer) clearTimeout(autoDealTimer);
  profile.countedHand = state.handNumber;
  resetStacks(state);
  raisePanelOpen = false;
  render();
});

els['new-session'].addEventListener('click', () => {
  if (!confirm('Reset stacks, session stats, and the current hand?')) return;
  const seed = Math.max(1, Math.floor(Number(els.seed.value) || (Date.now() % 2147483647)));
  state = createGame({ seed });
  els.seed.value = seed;
  profile = {
    hands: 0, netChips: 0, vpipHands: 0, pfrHands: 0,
    facedBetDecisions: 0, foldsToBet: 0, countedHand: 0,
  };
  handStartHeroStack = state.players[0].stack;
  currentHandFlags = { vpip: false, pfr: false };
  raisePanelOpen = false;
  if (autoDealTimer) clearTimeout(autoDealTimer);
  render();
});

els.difficulty.addEventListener('change', () => {
  settings.difficulty = els.difficulty.value;
  render();
});
els.training.addEventListener('change', () => {
  settings.training = els.training.checked;
  render();
});
els['four-color'].addEventListener('change', () => {
  settings.fourColor = els['four-color'].checked;
  render();
});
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

els['fold-button'].addEventListener('click', () => heroAction({ type: 'fold' }));
els['check-call-button'].addEventListener('click', () => {
  const summary = legalActionSummary(state, 0);
  heroAction({ type: summary.canCheck ? 'check' : 'call' });
});
els['bet-raise-button'].addEventListener('click', () => {
  if (isInputLocked()) return;
  raisePanelOpen = !raisePanelOpen;
  render();
});
els['raise-cancel'].addEventListener('click', () => {
  raisePanelOpen = false;
  render();
});
els['raise-slider'].addEventListener('input', () => updateRaiseControls(Number(els['raise-slider'].value)));
els['raise-input'].addEventListener('change', () => updateRaiseControls(Number(els['raise-input'].value)));
els['raise-button'].addEventListener('click', () => {
  const amount = clampRaiseAmount(state, 0, Number(els['raise-input'].value));
  if (amount !== null) heroAction({ type: 'raise', amount });
});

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
      const fraction = button.dataset.preset === 'half-pot' ? 0.5 : 1;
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
    if (!isInputLocked()) {
      raisePanelOpen = !raisePanelOpen;
      render();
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
  navigator.serviceWorker.register('service-worker.js').catch(() => {});
}

render();
