import { createRng, displayCard, isRed, rankOf, RANKS, SUIT_SYMBOLS, suitOf } from './cards.js';
import { applyAction, createGame, legalActions, potSize, startHand, viewForPlayer } from './engine.js';
import { chooseAiAction, estimateEquity } from './ai.js';

const SAVE_KEY = 'heads-up-holdem-v1';
const PROFILE_KEY = 'heads-up-holdem-profile-v1';
const SETTINGS_KEY = 'heads-up-holdem-settings-v1';

const els = Object.fromEntries(
  [
    'difficulty', 'training', 'new-session', 'ai-name', 'ai-dealer', 'ai-stack', 'ai-cards', 'ai-bet',
    'pot', 'board', 'message', 'training-panel', 'hero-bet', 'hero-cards', 'hero-dealer', 'hero-stack',
    'action-buttons', 'raise-controls', 'raise-slider', 'raise-amount', 'raise-button', 'new-hand',
    'session-stats', 'history',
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
let settings = loadJson(SETTINGS_KEY, { difficulty: 'normal', training: false });
let handStartHeroStack = state.players[0].stack;
let currentHandFlags = { vpip: false, pfr: false };
let aiTimer = null;
let trainingCache = { key: '', html: '' };

els.difficulty.value = settings.difficulty;
els.training.checked = settings.training;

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
        return parsed;
      }
    }
  } catch {
    // fall through to a fresh game
  }
  return createGame({ seed: (Date.now() % 2147483647) || 1 });
}

function save() {
  localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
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
  if (isRed(card)) div.classList.add('red');
  const rank = RANKS[rankOf(card)] === 'T' ? '10' : RANKS[rankOf(card)];
  const suit = SUIT_SYMBOLS[suitOf(card)];
  div.innerHTML = `<span class="corner">${rank}<br>${suit}</span><span class="pip">${suit}</span>`;
  div.setAttribute('aria-label', displayCard(card));
  return div;
}

function renderCards(container, cards, faceDown = false, slots = 2) {
  container.replaceChildren();
  for (let i = 0; i < slots; i++) {
    container.append(cardElement(cards[i] ?? null, faceDown && cards[i] !== undefined));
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

function render() {
  const hero = state.players[0];
  const ai = state.players[1];
  const revealAi = state.street === 'complete' && state.result?.type === 'showdown';

  els['ai-stack'].textContent = `${ai.stack} chips`;
  els['hero-stack'].textContent = `${hero.stack} chips`;
  els['ai-dealer'].hidden = state.dealerIndex !== 1 || state.handNumber === 0;
  els['hero-dealer'].hidden = state.dealerIndex !== 0 || state.handNumber === 0;
  renderCards(els['ai-cards'], ai.hole, !revealAi, 2);
  renderCards(els['hero-cards'], hero.hole, false, 2);
  renderCards(els.board, state.board, false, 5);
  els['ai-bet'].textContent = betText(ai);
  els['hero-bet'].textContent = betText(hero);
  els.pot.textContent = state.street === 'complete' && state.result
    ? `Last pot ${state.result.pot}`
    : `Pot ${potSize(state)}`;
  els.message.textContent = state.message;

  renderActions();
  renderTraining();
  renderStats();
  renderHistory();
  save();
  scheduleAi();
}

function renderActions() {
  const container = els['action-buttons'];
  container.replaceChildren();
  const heroTurn = state.actorIndex === 0 && state.street !== 'complete';
  const legal = heroTurn ? legalActions(state, 0) : [];

  for (const action of legal) {
    if (action.type === 'raise') continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.type === 'call' ? `Call ${action.amount}` : capitalize(action.type);
    if (action.type === 'call' || action.type === 'check') button.classList.add('primary');
    button.addEventListener('click', () => heroAction({ type: action.type }));
    container.append(button);
  }

  const raise = legal.find((action) => action.type === 'raise');
  els['raise-controls'].hidden = !raise;
  if (raise) {
    const slider = els['raise-slider'];
    slider.min = raise.minRaiseTo;
    slider.max = raise.maxRaiseTo;
    if (Number(slider.value) < raise.minRaiseTo || Number(slider.value) > raise.maxRaiseTo) {
      slider.value = raise.minRaiseTo;
    }
    updateRaiseLabel();
    els['raise-button'].textContent = state.currentBet === 0 ? 'Bet' : 'Raise';
  }

  els['new-hand'].hidden = state.street !== 'complete';
  els['new-hand'].textContent = state.handNumber === 0 ? 'Deal first hand' : 'New hand';
}

function updateRaiseLabel() {
  els['raise-amount'].textContent = els['raise-slider'].value;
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
    `Your VPIP ${vpip} · PFR ${pfr} · Fold to bet ${foldToBet}. ` +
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

function heroAction(action) {
  if (state.actorIndex !== 0) return;
  const view = viewForPlayer(state, 0);
  if (view.toCall > 0) {
    profile.facedBetDecisions += 1;
    if (action.type === 'fold') profile.foldsToBet += 1;
  }
  if (state.street === 'preflop' && (action.type === 'call' || action.type === 'raise')) {
    currentHandFlags.vpip = true;
    if (action.type === 'raise') currentHandFlags.pfr = true;
  }
  applyAction(state, 0, action);
  afterAction();
}

function afterAction() {
  if (state.street === 'complete' && profile.countedHand !== state.handNumber && state.handNumber > 0) {
    profile.countedHand = state.handNumber;
    profile.hands += 1;
    profile.netChips += state.players[0].stack - handStartHeroStack;
    if (currentHandFlags.vpip) profile.vpipHands += 1;
    if (currentHandFlags.pfr) profile.pfrHands += 1;
  }
  render();
}

function scheduleAi() {
  if (aiTimer) clearTimeout(aiTimer);
  if (state.actorIndex !== 1 || state.street === 'complete') return;
  aiTimer = setTimeout(() => {
    if (state.actorIndex !== 1 || state.street === 'complete') return;
    const view = viewForPlayer(state, 1); // no hero hole cards, no deck
    const decision = chooseAiAction(view, {
      difficulty: settings.difficulty,
      profile: opponentProfileForAi(),
      rng: createRng((Date.now() % 2147483647) || 1),
    });
    applyAction(state, 1, decision);
    afterAction();
  }, 650);
}

els['new-hand'].addEventListener('click', () => {
  currentHandFlags = { vpip: false, pfr: false };
  trainingCache = { key: '', html: '' };
  startHand(state);
  handStartHeroStack = state.players[0].stack + state.players[0].totalBet;
  render();
});

els['new-session'].addEventListener('click', () => {
  if (!confirm('Reset stacks, session stats, and the current hand?')) return;
  state = createGame({ seed: (Date.now() % 2147483647) || 1 });
  profile = {
    hands: 0, netChips: 0, vpipHands: 0, pfrHands: 0,
    facedBetDecisions: 0, foldsToBet: 0, countedHand: 0,
  };
  handStartHeroStack = state.players[0].stack;
  currentHandFlags = { vpip: false, pfr: false };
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

els['raise-slider'].addEventListener('input', updateRaiseLabel);
els['raise-button'].addEventListener('click', () => {
  heroAction({ type: 'raise', amount: Number(els['raise-slider'].value) });
});

document.querySelectorAll('[data-preset]').forEach((button) => {
  button.addEventListener('click', () => {
    const legal = legalActions(state, 0).find((action) => action.type === 'raise');
    if (!legal) return;
    const slider = els['raise-slider'];
    if (button.dataset.preset === 'allin') {
      slider.value = legal.maxRaiseTo;
    } else {
      const fraction = Number(button.dataset.preset);
      const pot = potSize(state);
      const target = state.currentBet === 0
        ? Math.round(pot * fraction)
        : state.currentBet + Math.round((pot + Math.max(0, state.currentBet - state.players[0].bet)) * fraction);
      slider.value = Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo, target));
    }
    updateRaiseLabel();
  });
});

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
