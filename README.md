# Heads-Up Hold'em

Offline heads-up No-Limit Texas Hold'em against an AI opponent. Vanilla
HTML/CSS/JavaScript, no build step, designed for GitHub Pages and mobile PWA
install after a first HTTPS load.

Play money only.

## Current version

**v0.1.0 — heads-up MVP**

- Two hole cards, five community cards, preflop/flop/turn/river betting
- Blinds 5/10, 1,000-chip stacks, rebuy when below a big blind
- Fold / check / call / bet / raise / all-in, minimum-raise rules
- Dealer alternates; dealer is small blind and acts first preflop,
  big blind acts first postflop
- Showdown hand evaluation with kickers and split pots
- AI difficulty: Easy / Normal / Hard
- Optional training odds display
- Session stats: hands, net chips, VPIP, PFR, fold-to-bet
- Autosave/resume in `localStorage`
- Offline PWA with network-first service worker and cache fallback

## AI design

The AI never receives the human's hole cards or the undealt deck.
`viewForPlayer()` in `js/engine.js` is the only information boundary, and a
test verifies the opponent's cards/deck are absent.

For each decision the AI:

1. Builds a weighted range of possible opponent hole-card combinations.
   Public actions narrow the range: raises weight strong hands/draws more,
   checks weight very strong hands less, and some bluff combinations remain.
2. Estimates equity by Monte Carlo simulation: sample an opponent hand from
   the range, sample the remaining board, evaluate both 7-card hands.
   On the river it enumerates opponent combinations exactly.
3. Compares equity with pot odds and estimates expected value for
   fold/check/call and several bet/raise sizes, including fold equity.
4. Chooses with a mixed strategy (softmax over EV) so identical spots are not
   always played identically.
5. Adapts to session tendencies: VPIP, PFR, and fold-to-bet rate.

Difficulty changes simulation count, decision noise, bluff allowance, and
calling margin.

This is an exploitative/heuristic bot, not a GTO solver. Later milestones can
add stronger range updating, personalities, 6-max tables, and CFR training on
an abstracted game.

## Run locally

From PowerShell in the repo folder:

```powershell
py -m http.server 8070
```

Open `http://localhost:8070`.

## Tests

```powershell
node --test tests/*.test.mjs
```

## AI simulation

```powershell
node tools/simulate-ai.mjs 100 normal normal
node tools/simulate-ai.mjs 100 hard calling-station
node tools/simulate-ai.mjs 100 hard tight-passive
```

Stacks reset every hand for bb/100 measurement. Poker variance is large;
small samples only prove the engine completes hands, not that one bot is
better.

## GitHub Pages

1. Create an empty GitHub repo.
2. Push `main` and tags.
3. Enable Pages from the `main` branch root.
4. Open the Pages URL once online, then install/add to home screen for
   offline play.

## Project structure

```text
index.html              page shell
styles.css              mobile table UI
manifest.webmanifest    PWA manifest
service-worker.js       offline cache
js/cards.js             card encoding, seeded RNG, shuffle
js/evaluator.js         5-7 card hand evaluation
js/engine.js            heads-up betting engine, information boundary
js/ai.js                range model, Monte Carlo equity, EV decisions
js/main.js              UI, autosave, session stats
tests/                  Node tests
tools/simulate-ai.mjs   AI-vs-AI / baseline simulation
```

## References used for ideas

Our engine/evaluator/AI are written for this project. Existing projects were
used as references for architecture and algorithms; check each project's
license before copying code.

- `ahbencat/poker_calculator` — vanilla JS equity calculator, exact
  enumeration plus Monte Carlo, offline structure.
- `thlorenz/phe` — fast MIT JavaScript hand evaluator reference.
- `goldfire/pokersolver` — MIT JavaScript hand solver/comparison reference.
- `uoftcprg/pokerkit` — poker game-state and hand-evaluation reference.
- `mimaima699-ux/Chipzen-Poker-Bot` — range-aware Monte Carlo equity,
  opponent stats, replay tuning ideas.
- RLCard — imperfect-information card-game environments and CFR examples.
- Pluribus paper — blueprint strategy plus real-time search roadmap for
  advanced multiplayer poker AI.

## Roadmap

1. Playtest heads-up UI and AI feel.
2. Tune AI with larger simulations against baseline bots.
3. Add AI personalities: tight-aggressive, calling station, maniac.
4. Hand-history export/review and equity-by-street graph.
5. Expand engine to 6-max with side pots and multiway ranges.
6. Explore CFR on Kuhn/Leduc, then abstracted heads-up Hold'em.
