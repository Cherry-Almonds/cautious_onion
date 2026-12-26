# Heads-Up Hold'em

Offline heads-up No-Limit Texas Hold'em against an AI opponent. Vanilla
HTML/CSS/JavaScript, no build step, designed for GitHub Pages and mobile PWA
install after a first HTTPS load.

Play money only.

## Current version

**v0.8.5 — avatar left, actions right**

Landscape/desktop: hero avatar left of hole cards with no overlap, bankroll beside avatar, Fold / dynamic Check-Call / Raise bottom right. Card rank and suit separated.

- Two hole cards, five community cards, preflop/flop/turn/river betting
- Blinds 5/10, 1,000-chip bust-out match: bust the AI to win; no mid-match rebuy
- Fold / check / call / bet / raise / all-in, minimum-raise rules
- Dealer alternates; dealer is small blind and acts first preflop,
  big blind acts first postflop
- Showdown hand evaluation with kickers and split pots
- AI difficulty: Easy / Normal / Hard
- Optional training odds display
- Four-color deck, sound, keyboard-shortcut, and auto-deal toggles
- Player avatars beside hole cards, active-turn/winner glow, hero hand label
- Fold throw-away card animation with Folded badge; board-card entrance animation
- Compact adjacent Fold / Check-Call / Bet-Raise segmented buttons directly
  under the hero avatar/hole cards, with dynamic Check vs Call $X labels
- Bet presets: Min, 1/2 Pot, Pot, All-In; slider and numeric input clamped
  to legal raise bounds
- Large-bet/all-in confirmation and brief input lock on turn transitions
- Quick controls: Deal now, Reset match, New session with seed
- New hands auto-deal by default after fold/showdown; match ends when a player busts
- Collapsible settings/session/log, sticky mobile action bar
- Large-text and high-contrast accessibility toggles
- Lit action pills (Fold/Check/Call/Bet/Raise/All-in), To-act badges, chip-bet pills
- All-in runout revealed street by street; pot-chip award animation; winning-card highlights
- Oval table with reserved empty seats for future players
- Hand value listed under each player's hole cards
- Winner confetti over the winning profile; New match lives in Settings panel
- Sleeker/smaller player area and flat Fold/Check-Call/Raise buttons under hole cards
- Raise is one button: first press opens slider/presets, second press confirms
- Themes: Classic Casino, Fontainebleau Blue, Cyberpunk Neon, Volcanic Igneous,
  Hawaiian Island (table + card backs)
- Compact centered player bars; side seats level with AI/hero bars
- Minimal 28px player icons; AI hand label only appears at reveal/showdown
- Showdown stays visible longer before auto-deal
- GitHub Pages cache-busting, boot fallback message, saved-state validation
- Hero bar is long and low; actions sit on the right side under the hole cards
- Actions sit below the table; raise slider appears only when Raise is selected
- Setting for 1-5 AI players (2-6 total seats) with dynamic AI seat bars
- New games/tournaments cycle themes; eliminator-only taunt bubbles on showdown elimination
- Gold highlighted pot in center; chip stacks removed
- Original Volcanic table, fluid radial gradation, glowing orange/yellow; ACTING outside box
- Card-back/felt pickers, chip stacks 5/25/100/500, sound pack + volume, haptics
- Color pop on all themes; Volcanic incandescent lava/embers
- Transitions animate once: no deal/fold replay on refresh or later actions
- Clockwise seat order; dealer deals left, hole cards one by one with sound
- Settings deal toggle: Animated or Instant
- Inner small box removed; one outer seat box
- Circle contains You/AI number once; action outside box; folded seat dimmed
- Dealer badge shifts next to current dealer player
- AI seats restored on table; separate avatar/name/chip box, cards outside
- Bet/call/raise chips go to pot, not beside players
- One Menu button contains Settings, Session, and Hand log
- Bet chips and dealer/blind badge sit outside seat boxes toward table
- Fold shows once; smaller hero box
- Start game overlays the table beside win/loss flow, not in Settings
- Removed duplicate acting banner and chip-bet badges; seats use aligned grid
- Tournament win/loss notification overlays the table; one click advances/restarts
- Player/AI boxes show chip number only; blinds shown on the table center
- Cyberpunk card faces are light/readable
- New games use random seed and random dealer/position, require confirmation,
  and wait for Start/Deal before turns begin
- Tournament advance cannot be repeated by double-clicking
- Simulation prints progress and uses capped sims for bulk runs
- iOS/mobile fit: table, opponents, and actions visible with safe-area actions
- Timer keys prevent AI/showdown delays resetting on re-render
- Folded cards stay mucked after showdown instead of throwing again
- Emerald Noir and Royal Velvet themes
- Fixed AI seats rotating/duplicating during in-place rendering
- Pot awards/returned chips are itemized; bets clear after settlement
- Community cards are absolutely centered on the table
- In-place rendering: seats/cards update without rebuilding the page
- Wider, longer-than-taller table; current actor clearly marked ACTING
- Tournament blinds rise gently on eliminations only
- Celestial Nebula and Western Saloon themes
- Slow / Normal / Fast game speed; showdown pause is longer
- Tournament tables ascend Easy → Normal → Hard and play fast
- Folded cards throw away and grey out; action banner/pills track each player
- Fold/Check/Raise sit above the optional raise presets/slider
- Tournament mode: 3 stages starting 100 / 200 / 500 chips, blinds rise as
  players are eliminated, stage win advances, knockout is game over
- Repo/module plan: `docs/ARCHITECTURE.md`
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

## Controls

- Primary buttons stay in fixed positions: **Fold**, **Check/Call $X**,
  **Bet/Raise**.
- Bet/Raise opens sizing controls: Min, 1/2 Pot, Pot, All-In presets, a
  slider, and a numeric amount clamped to `[minRaise, maxRaise]`.
- All-in and large bets are highlighted and require confirmation.
- Keyboard shortcuts, when enabled: `F` fold, `C` check/call, `R` or `B`
  bet/raise panel, `Enter` confirm, `Esc` cancel, `N` new hand.
- Settings persist: difficulty, training odds, four-color deck, sound,
  shortcuts. The seed controls deck shuffle and AI randomness for a session.

## Run locally

From PowerShell in the repo folder:

```powershell
py -m http.server 8070
```

Open `http://localhost:8070`.

## Tests / production check

No build step is required; the production site is the static files in this
repo. Verify syntax and tests with:

```powershell
npm run check
```

Equivalent direct test command:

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

All asset paths are relative (`styles.css`, `js/main.js`, `icons/...`), and
the manifest uses `start_url: "."` / `scope: "."`, so the app works under a
GitHub Pages project subpath such as `https://USER.github.io/poker-game/`.

1. Create an empty GitHub repo with no README/license/gitignore.
2. Push `main` and tags.
3. In repo **Settings → Pages**, deploy from branch `main`, folder `/ (root)`.
4. Open the Pages URL once online, then install/add to home screen for
   offline play.

Example push from PowerShell, after creating the empty repo:

```powershell
cd "$env:USERPROFILE\Downloads\poker-game"
git remote add origin https://github.com/YOUR-USERNAME/poker-game.git
git push -u origin main
git push origin --tags
```

If `origin` already exists, check it first with `git remote -v`.

## Offline behavior and testing

The service worker precaches the HTML, CSS, JS modules, manifest, and icons.
Fetch handling is **network-first**: online visits get fresh files and update
the cache, so new deploys are not masked by stale JavaScript; offline visits
fall back to the cache. Bump `CACHE_NAME` in `service-worker.js` on releases.

Test locally:

```powershell
py -m http.server 8070
```

Open `http://localhost:8070`, deal a hand, then stop the server or enable
browser offline mode and reload. The table should load from cache and the
saved session should resume. Service workers require HTTPS or localhost;
opening `index.html` as a `file://` page will not register offline caching.

Test after deploy: open the GitHub Pages URL online once, add it to the home
screen, enable airplane mode, and launch it again.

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
