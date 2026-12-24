# Architecture and repo considerations

Current shape is intentionally vanilla HTML/CSS/JS with no build step, so the
repo can deploy directly to GitHub Pages and run offline as a PWA.

## Current modules

- `js/cards.js` — card encoding, deck, seeded RNG, formatting/parsing.
- `js/evaluator.js` — 7-card hand evaluation and fast scoring.
- `js/engine.js` — game state and rules: blinds, legal actions, betting,
  streets, all-in runout, showdown, bust-out match state, AI-safe player view.
- `js/ai.js` — opponent range, Monte Carlo equity, EV/pot-odds decisions,
  session adaptation. It must only receive `viewForPlayer()` output.
- `js/ui-effects.js` — small visual effects such as winner confetti.
- `js/main.js` — DOM wiring, rendering, controls, timers, persistence,
  training panel, session stats. This is the file most likely to need splitting.
- `tests/` — evaluator, engine, AI, and static UI regression tests.
- `tools/simulate-ai.mjs` — AI-vs-baseline simulation harness.

## Split plan as features grow

Keep the engine UI-free. When `main.js` grows further, split it in this order:

1. `js/storage.js` — localStorage keys, state/settings/profile load/save,
   migrations.
2. `js/render.js` — table, seats, cards, pot, action pills, banners.
3. `js/controls.js` — action buttons, raise panel, shortcuts, confirmations.
4. `js/timers.js` — AI delay, runout reveal, auto-deal scheduling.
5. `js/training.js` — equity/pot-odds panel and hand-history review helpers.

Do not split rules into the UI. Legal actions, clamping, side pots, and match
state belong in `engine.js` or a future `js/engine/` folder:

- `engine/state.js` — create/reset/start hand.
- `engine/actions.js` — legal actions and applyAction.
- `engine/showdown.js` — settlement, side pots, match winner.
- `engine/view.js` — information-hiding player view for AI/UI training.

## Multi-player readiness

The oval table now reserves visual seat space, but the engine is still
heads-up. Before 6-max, generalize:

- `players[]` seats with stable seat indexes and empty-seat support.
- Dealer/button rotation, blind posting, first-to-act rules by street.
- Actor rotation skipping folded/all-in/busted players.
- Side-pot settlement for multiple all-ins.
- Per-player AI views; never expose other hole cards or deck.
- Multiway ranges in AI; heads-up range weights will not transfer directly.

## State, versioning, and offline

- Saved state needs migrations whenever fields are added. Keep defaults for
  missing fields in load code.
- Bump `package.json`, header version, README version, and service-worker
  cache name together for every patch.
- Add every new JS/CSS/icon asset to the service-worker precache list.
- Keep asset paths relative for GitHub Pages project subpaths.
- Network-first service worker prevents stale deploys while preserving
  offline play after first load.

## Delivery workflow

- Alex's local repo is the source of truth.
- Deliver git patches only, not full zips, unless Alex asks otherwise.
- State the base tag each patch expects, e.g. apply v0.3.1 after v0.3.0.
- Verify each patch on a clean clone of its base tag and run `npm run check`.
- Keep `main` playable; use a feature branch per milestone and tag releases.
