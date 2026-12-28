import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');

test('primary actions are adjacent and under the hero panel', () => {
  const heroPanel = html.indexOf('id="hero-panel"');
  const fold = html.indexOf('id="fold-button"');
  const checkCall = html.indexOf('id="check-call-button"');
  const betRaise = html.indexOf('id="bet-raise-button"');
  assert.ok(heroPanel >= 0 && fold > heroPanel);
  assert.ok(fold < checkCall && checkCall < betRaise);
  assert.match(css, /\.action-buttons\s*\{[^}]*display:\s*flex;[^}]*gap:\s*0;/s);
});

test('hole cards are adjacent to player avatars', () => {
  assert.match(html, /class="avatar hero-avatar"[\s\S]*id="hero-cards"/);
  assert.match(main, /class="avatar ai-avatar"[\s\S]*data-cards=/);
});

test('fold throw-away animation and badge exist', () => {
  assert.match(css, /@keyframes fold-throw-up/);
  assert.match(css, /@keyframes fold-throw-down/);
  assert.match(html, /id="hero-fold-badge"/);
  assert.match(main, /fold-badge/);
  assert.match(main, /foldAnimation/);
});

test('settings, session, and log are collapsible', () => {
  assert.match(html, /<details class="panel collapsible" id="settings-panel">/);
  assert.match(html, /<details class="panel collapsible" id="session-panel">/);
  assert.match(html, /<details class="panel collapsible" id="log-panel">/);
});

test('sticky actions, accessibility modes, and match banner exist', () => {
  assert.match(css, /position:\s*sticky/);
  assert.match(css, /body\.large-text/);
  assert.match(css, /body\.high-contrast/);
  assert.match(html, /id="match-banner"/);
  assert.match(html, /id="large-text"/);
  assert.match(html, /id="high-contrast"/);
});

test('action pills, chip bets, pot award, and winning highlights exist', () => {
  assert.match(html, /id="hero-action-pill"/);
  assert.match(main, /data-action-pill=/);
  assert.match(html, /id="pot-chip"/);
  assert.match(css, /\.card\.winning/);
  assert.match(css, /@keyframes pot-to-hero/);
  assert.match(main, /scheduleRunout/);
  assert.match(main, /settings\.autoDeal = true/);
});

test('match banner overlays table', () => {
  const settings = html.indexOf('id="settings-panel"');
  const banner = html.indexOf('id="match-banner"');
  const board = html.indexOf('id="board"');
  assert.ok(banner > board);
  assert.ok(html.indexOf('id="hero-cards"') < html.indexOf('id="hero-hand-label"'));
});

test('oval table reserves seats and winner confetti exists', () => {
  assert.match(css, /\.table\s*\{[^}]*border-radius:\s*999px \/ 240px;/s);
  assert.match(html, /id="ai-seats"/);
  assert.match(html, /id="ai-count"/);
  assert.match(html, /id="hero-confetti"/);
  assert.match(css, /@keyframes confetti-burst/);
  assert.match(main, /burstConfetti/);
});

test('themes and sleek flat actions exist', () => {
  assert.match(html, /id="theme-swatches"/);
  assert.match(main, /Fontainebleau/);
  assert.match(main, /Cyberpunk/);
  assert.match(main, /Classic/);
  assert.match(css, /body\[data-theme="cyberpunk"\]/);
  assert.match(css, /\.action-buttons button\s*\{[^}]*min-height:\s*40px;/s);
});

test('raise is one button: first press opens slider, second confirms', () => {
  assert.doesNotMatch(html, /id="raise-button"/);
  assert.match(html, /Press Raise again to confirm/);
  assert.match(main, /if \(!raisePanelOpen\) \{[\s\S]*raisePanelOpen = true;/);
  assert.match(main, /const amount = clampRaiseAmount\(state, 0, Number\(els\['raise-input'\]\.value\)\);[\s\S]*heroAction\(\{ type: 'raise', amount \}\);/);
});

test('volcanic and Hawaiian themes exist; Fontainebleau is deeper/warmer', () => {
  assert.match(main, /Volcanic/);
  assert.match(main, /Hawaiian/);
  assert.match(css, /body\[data-theme="volcanic"\]/);
  assert.match(css, /body\[data-theme="hawaiian"\]/);
  assert.match(css, /--felt:\s*#0a3d63;/);
  assert.match(css, /--gold:\s*#d6a84f;/);
});

test('player bars are compact centered pills with side seats level', () => {
  assert.match(css, /\.player\s*\{[^}]*width:\s*fit-content;[^}]*margin-inline:\s*auto;/s);
  assert.match(css, /\.player\.hero\s*\{[^}]*width:\s*min\(430px, 100%\);/s);
  assert.match(css, /#ai-seats\[data-count="5"\]/);
});

test('minimal icon, no Hidden label, longer showdown, Pages cache busting', () => {
  assert.match(css, /\.avatar\s*\{[^}]*width:\s*28px;[^}]*height:\s*28px;/s);
  assert.doesNotMatch(html, />Hidden</);
  assert.match(main, /speedDelays\(\)\.showdown/);
  assert.match(html, /styles\.css\?v=1\.3.0/);
  assert.match(html, /js\/main\.js\?v=1\.3.0/);
  assert.match(html, /__pokerBooted/);
});

test('hero bar is long and low; raise panel is below table not overlay', () => {
  assert.match(css, /\.player\.hero\s*\{[^}]*width:\s*min\(620px, 100%\);[^}]*grid-template-columns:\s*minmax\(250px, 1fr\) 218px;/s);
  assert.match(css, /\.actions \.raise-controls\s*\{[^}]*position:\s*static;/s);
});


test('actions are below table and tournament settings exist', () => {
  assert.ok(html.indexOf('</section>', html.indexOf('class="table"')) < html.indexOf('class="actions"'));
  assert.match(html, /id="mode"/);
  assert.match(html, /Tournament/);
  assert.match(main, /TOURNAMENT_STAGES/);
  assert.match(css, /\.actions \{[^}]*position:\s*static;/s);
});


test('folded cards muck, buttons above raise slider, action banner tracks players', () => {
  assert.ok(html.indexOf('class="action-buttons"') < html.indexOf('class="raise-controls"'));
  assert.match(main, /renderLastAction/);
  assert.match(css, /\.folded-seat/);
  assert.match(css, /\.hole-cards\.mucked \.card/);
});


test('celestial/western themes, speed setting, tournament difficulty', () => {
  assert.match(main, /THEME_LIST/);
  assert.match(main, /THEME_LIST/);
  assert.match(html, /id="speed"/);
  assert.match(main, /SPEED_DELAYS/);
  assert.match(main, /effectiveDifficulty/);
  assert.match(css, /data-theme="celestial"/);
  assert.match(css, /data-theme="western"/);
});


test('stable in-place rendering and wider table', () => {
  assert.match(main, /cardRenderCache/);
  assert.match(main, /seat\.dataset\.signature/);
  assert.match(main, /ACTING/);
  assert.match(css, /aspect-ratio:\s*2\.05 \/ 1/);
});


test('AI seats do not rotate and board is centered', () => {
  assert.equal((main.match(/container\.append\(seat\)/g) || []).length, 1);
  assert.match(css, /\.center \{[^}]*left:\s*50%;[^}]*top:\s*50%;[^}]*transform:\s*translate\(-50%, -50%\);/s);
});


test('mobile fit, timer keys, folded cards do not rethrow at showdown', () => {
  assert.doesNotMatch(html, /value="emerald"/);
  assert.match(main, /THEME_LIST/);
  assert.match(main, /aiTimerKey/);
  assert.match(main, /autoDealTimerKey/);
  assert.match(css, /100dvh/);
  assert.match(css, /safe-area-inset-bottom/);
});


test('readable cyberpunk cards, random confirmed start', () => {
  assert.match(css, /data-theme="cyberpunk"\] \.card:not\(\.back\)/);
  assert.match(main, /pendingStart/);
  assert.match(main, /randomSeed/);
  assert.match(main, /advancingTournament/);
});


test('table overlay and compact chip numbers', () => {
  assert.match(css, /\.match-banner \{[^}]*position: absolute/s);
  assert.match(main, /Blinds \$\{state\.smallBlind\}/);
  assert.match(main, /hero-stack.*formatStack\(hero\.stack\)/);
});


test('start overlay, no acting banner', () => {
  assert.match(html, /id="start-game"/);
  assert.doesNotMatch(html, /id="last-action"/);
  assert.match(main, /pendingStart/);
});


test('one menu and outside bets', () => {
  assert.match(html, /id="menu-panel"/);
  assert.match(html, /<summary>Menu<\/summary>/);
  assert.match(css, /\.bet-line \{[^}]*position: absolute/s);
  assert.match(css, /\.fold-badge \{ display: none/);
});


test('separate seat box and bets to pot', () => {
  assert.match(css, /\.ai-seat \{[^}]*position: absolute/s);
  assert.match(css, /\.bet-line \{ display: none/);
});


test('circle name and action outside', () => {
  assert.match(main, /ai-avatar[^>]*>\$\{player\.name\}/);
  assert.match(css, /\.action-pill \{[^}]*position: absolute/s);
});


test('clockwise deal toggle in settings', () => {
  assert.match(html, /id="deal-animation"/);
  assert.match(main, /dealDelayFor/);
  assert.match(css, /Clockwise from hero/);
});


test('animate once keys', () => {
  assert.match(main, /dealAnimationPending/);
  assert.match(main, /foldAnimatedKeys/);
});


test('color pop chips sound haptics', () => {
  assert.match(html, /id="card-back"/);
  assert.match(html, /id="volume"/);
  assert.doesNotMatch(main, /renderChipStacks/);
  assert.match(css, /incandescent|255,220,0/);
});


test('sharp volcanic acting outside', () => {
  assert.match(css, /ellipse 90% 75% at 22% 78%/);
  assert.match(css, /\.table \{ filter: none; \}/);
  assert.match(main, /restoredRenderDone/);
});


test('ai emotes and ios offline', () => {
  assert.match(main, /maybeEliminationEmote/);
  assert.match(html, /apple-mobile-web-app-capable/);
  assert.doesNotMatch(html, /Add to Home Screen/);
});


test('theme cycle eliminator taunts', () => {
  assert.match(main, /ELIMINATOR_TAUNTS/);
  assert.match(main, /settings\.randomTheme/);
});

test("v0.8.5 avatar left actions right card gap dynamic call", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const main = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(css, /v0\.8\.5 avatar left/);
  assert.match(css, /min-aspect-ratio: 4\/3/);
  assert.match(css, /\.card \.corner \{ top:4px;/);
  assert.match(main, /summary\.canCheck \|\| summary\.callAmount <= 0 \? 'Check' : `Call \$\{summary\.callAmount\}`/);
});

test("v0.8.6 raise panel above fixed actions", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const main = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(css, /v0\.8\.6 simple standard raise panel/);
  assert.match(css, /\.raise-controls \{[^}]*position: absolute;[^}]*bottom: calc\(100% \+ 8px\)/s);
  assert.doesNotMatch(css, /flex-direction: column-reverse/);
  assert.match(main, /Raise to/);
  assert.match(css, /v0\.8\.6 simple/);
});

test("v0.8.7 hero center raise popup", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(css, /v0\.8\.7 hero center icon/);
  assert.match(css, /\.actions \.raise-controls \{[^}]*position: fixed;/s);
  assert.match(css, /\.player\.hero \{ left: 50%; transform: translateX\(-50%\);/);
  assert.match(css, /\.player\.hero \.hole-wrap \{ order: 1; \}/);
  assert.match(css, /v0\.8\.7 hero/);
});

test("v0.8.8 clean seats no boxes", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(css, /v0\.8\.8 clean seats no boxes label once/);
  assert.match(css, /\.avatar-column \{ display: contents; \}/);
  assert.match(css, /\.player-info \{[^}]*position: static !important;/s);
  assert.match(css, /\.player-head \{ display: none !important; \}/);
  assert.match(css, /v0\.8\.8 clean/);
});

test("v0.8.9 raise anchored above actions not viewport", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const block = css.slice(css.indexOf("v0.8.9 raise anchored"));
  assert.match(block, /\.actions \{ position: relative !important; \}/);
  assert.match(block, /position: absolute !important;[^}]*bottom: calc\(100% \+ 8px\) !important;/s);
  assert.doesNotMatch(block, /position: fixed/);
  assert.match(css, /v0\.8\.9 raise/);
});

test("v0.9.0 mobile landscape compact", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(css, /v0\.9\.0 mobile landscape compact/);
  assert.match(css, /orientation: landscape[^}]*max-height: 500px/s);
  assert.match(css, /height: calc\(100dvh - 92px\)/);
  assert.match(css, /v0\.9\.0 mobile/);
});

test("v0.9.1 desktop seats random theme toggle", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(html, /Randomize theme on new game/);
  assert.match(js, /randomTheme: false/);
  assert.match(js, /if \(settings\.randomTheme\)/);
  assert.match(css, /data-count="5"[^}]*nth-child\(3\)[^}]*left: 50%/s);
  assert.match(css, /v0\.9\.1 desktop/);
});

test("v0.9.2 landscape fold box call label", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(css, /backdrop-filter: none !important/);
  assert.match(css, /\.folded-seat[^}]*filter: none !important/s);
  assert.match(js, /summary\.callAmount <= 0 \? 'Check'/);
  assert.match(css, /v0\.9\.2 landscape/);
});

test("v0.9.3 fold mucked tournament advance button", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(css, /v0\.9\.3 fold/);
  assert.match(js, /if \(!advancingTournament\) button\.disabled = false;/);
  assert.match(css, /v0\.9\.3 fold/);
});

test("v0.9.4 folded greyed remove comments", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(css, /v0\.9\.4 folded cards greyed visible/);
  assert.match(css, /opacity: \.38 !important; visibility: visible !important; filter: grayscale\(1\)/);
  assert.doesNotMatch(html, /AI never sees your hole cards|Heads-up, multi-AI/);
  assert.match(css, /v0\.9\.4 folded/);
});

test("v0.9.5 action pill fits text", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(css, /width: max-content !important/);
  assert.match(css, /\.hole-cards \.card\.empty \{ visibility: hidden;/);
  assert.match(css, /v0\.9\.5 action/);
});

test("v0.9.6 previous hand action pill hidden", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(css, /\.action-pill\[hidden\] \{ display: none !important; \}/);
  assert.match(css, /v0\.9\.6 hidden/);
});

test("v0.9.7 glowing themes", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  for (const t of ["tokyo","aurora","abyss","firefly","crimson","sakura"]) {
    assert.match(css, new RegExp(`data-theme="${t}"`));
    assert.match(js, new RegExp(`'${t}'`));
  }
  assert.doesNotMatch(html, /Laser Arcade|Ultraviolet/);
  assert.match(css, /v0\.9\.7 glowing/);
});

test("v0.9.8 geometric textures removed themes acid sakura", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(css, /v0\.9\.8 geometric table textures sharp/);
  assert.match(css, /repeating-linear-gradient/);
  assert.match(css, /#a3ff00/);
  assert.match(css, /#ff2e9a/);
  assert.doesNotMatch(html, /Solar Flare|Ember Gold|Emerald Noir/);
  assert.doesNotMatch(js, /'solar'|'ember'|'emerald'/);
  assert.match(css, /v0\.9\.8 geometric/);
});

test("v0.9.9 subtle tables sakura blossom", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(css, /v0\.9\.9 subtle tables smooth gradients sakura blossom/);
  assert.match(css, /#fff7fb 0%, #ffe4f1/);
  assert.match(css, /body\[data-theme="classic"\]\[data-felt\] \.table \{ background: radial-gradient/);
  assert.match(css, /v0\.9\.9 subtle/);
});

test("v1.0.0 theme polish all", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(css, /v1\.0\.0 theme polish all/);
  assert.match(html, /theme-swatches/);
  assert.match(js, /renderThemeControls/); assert.match(js, /randomThemes/);
  assert.match(css, /v1\.0\.0 theme/);
});

test("v1.0.1 restore seat positions", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(css, /\.center, \.ai-seat, \.player\.hero, \.match-banner \{ position:absolute !important;/);
  assert.match(css, /v1\.0\.1 restore/);
});

test("v1.0.2 settings organized", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  for (const g of ["Game","Table","Display","Sound &amp; Feel","Session"]) assert.match(html, new RegExp(g));
  assert.doesNotMatch(html, /id="theme"/);
  assert.match(js, /tournament-note/); assert.match(js, /reset-settings/);
  assert.match(css, /v1\.0\.2 settings/);
});

test("v1.0.3 compact settings tabs no random pool", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(html, /data-settings-tab="table"/);
  assert.doesNotMatch(html, /theme-favorites|Random pool/);
  assert.match(html, /id="stack-display"/);
  assert.match(js, /formatStack/);
  assert.match(css, /v1\.0\.3 compact/);
});

test("v1.0.4 card felt suits helper defaults", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.doesNotMatch(html, /four-color|Four-color/);
  assert.match(html, /id="card-front"/); assert.match(html, /id="helper-mode"/);
  assert.match(html, /Move to tournament/);
  assert.match(js, /aiCount: 5/); assert.match(js, /helperAction/);
  assert.match(js, /card-back.*addEventListener/);
  assert.match(css, /suit-hearts/);
  assert.match(css, /v1\.0\.4 card/);
});

test("v1.0.5 helper tournament mix showdown", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  const engine = readFileSync(new URL("../js/engine.js", import.meta.url), "utf8");
  assert.match(css, /\.center \.training \{ font-size:\.78rem;/);
  assert.match(js, /tournamentStage === 2.*hard.*normal/s);
  assert.match(js, /tournamentStage === 1.*easy/s);
  assert.match(engine, /wins \$\{pot\} with \$\{handNames/);
  assert.match(css, /v1\.0\.5 helper/);
});

test("v1.0.6 awards only split side pots", () => {
  const engine = readFileSync(new URL("../js/engine.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(engine, /Object\.keys\(awards\)\.length > 1/);
  assert.match(html, /v1\.3.0/);
});

test("v1.0.7 picks preaction presets labels helper update", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(html, /data-pre-action="call-any"/);
  assert.match(html, /data-preset="third-pot"/);
  assert.doesNotMatch(js, /difficulty-label/);
  assert.match(js, /helperDrawText/);
  assert.match(js, /Update available/);
  assert.match(html, /v1\.3.0/);
});

test("v1.0.8 ui matrix harness", () => {
  const tool = readFileSync(new URL("../tools/ui-matrix.mjs", import.meta.url), "utf8");
  const doc = readFileSync(new URL("../docs/UI_MATRIX.md", import.meta.url), "utf8");
  assert.match(tool, /seats absolute/);
  assert.match(doc, /mobile landscape/);
});

test("v1.0.9 weak themes volcanic random special no normal label", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(js, /tournamentSpecialSeat/);
  assert.doesNotMatch(js, /difficulty-label/);
  assert.match(css, /255,45,0,0\.95/);
  assert.match(css, /hibiscus|255,105,150/);
});

test("v1.1.0 aurora flat labels hidden", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /difficulty-label/);
  assert.match(css, /aurora.*0b2b3a/s);
});

test("v1.1.1 ai watchdog crimson golden back", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(js, /aiTimerKey && aiTimer/);
  assert.match(js, /aiTimer = null; aiTimerKey = ''/);
  assert.match(css, /crimson.*#ffd700/s);
});

test("v1.1.2 card back styles", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(html, /Theme gradient/); assert.match(html, /Classic stripes/); assert.match(html, /Minimal solid/);
  assert.match(css, /data-card-back-style="gradient"/); assert.match(css, /crimson.*#fff7cc/s);
});

test("v1.1.3 pirate gradient backs", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(js, /pirate/); assert.match(css, /pirate.*#0369a1/s); assert.doesNotMatch(css, /content:"♛"/);
});

test("v1.1.4 burst gradient backs", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(css, /crimson.*#ff2e63/s); assert.match(css, /pirate.*#facc15/s); 
});

test("v1.1.5 card front styles", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(html, /Card front/); assert.match(html, /Theme edge only/); assert.match(css, /data-card-front="gradient"/);
});

test("v1.1.6 card front applies table settings", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.ok(html.indexOf('data-settings-group="table"') < html.indexOf('id="card-front"') && html.indexOf('id="card-front"') < html.indexOf('data-settings-group="display"'));
  assert.match(js, /dataset\.cardFront/); assert.match(js, /settings\.cardFront = els/);
});

test("v1.1.7 holographic glass pip fix", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(css, /hole-cards \.card \.pip/); assert.doesNotMatch(css, /repeating-linear-gradient\(90deg, rgba\(0,229,255/);
});

test("v1.1.8 no ambient card back glow", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /data-card-back-style="gradient"\] \.card\.back\{[^}]*box-shadow:0 0 22px/);
  assert.match(css, /volcanic.*#450a0a/s);
});

test("v1.1.9 all themes gradient no stripes", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  for (const t of ["volcanic","crimson","pirate","abyss","western","aurora"]) assert.ok(css.includes(`data-theme="${t}"][data-card-back="theme"][data-card-back-style="gradient"]`));
});

test("v1.2.0 dealer pill no allin confirm single banner", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(html, /dealer-pill" id="hero-dealer"/);
  assert.match(js, /badge dealer-pill/);
  assert.doesNotMatch(js, /confirmLargeAction|Go ALL-IN|Call all-in for/);
  assert.doesNotMatch(js, /Move to tournament table/);
  assert.match(js, /els\.message\.hidden = pendingStart/);
});

test("v1.2.1 dealer pill hidden state", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(css, /dealer-pill\[hidden\] \{ display:none !important; \}/);
});

test("v1.2.2 suit colors default classic theme toggle", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(html, /id="suit-colors"/);
  assert.match(js, /themeSuitColors: false/);
  assert.match(css, /suit-hearts:not\(\.back\).*#b91c1c !important/);
  assert.match(css, /data-suit-colors="theme"\]\[data-theme="volcanic"/);
  assert.doesNotMatch(css, /card:not\(\.red\):not\(\.back\):not\(\.empty\)\{color:#111/);
});

test("v1.2.3 wild suit colors pirate ghost green", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(css, /data-suit-colors="wild"\]\[data-theme="western"\].*#5b6b7a/);
  assert.match(css, /data-suit-colors="wild"\]\[data-theme="pirate"\].*#d9a400/);
  assert.match(css, /data-suit-colors="wild"\]\[data-theme="tokyo"\].*#0099c6/);
  assert.match(css, /data-suit-colors="wild"\]\[data-theme="cyberpunk"\].*#e6007e/);
  assert.doesNotMatch(css, /--accent: #e879f9/);
});

test("v1.2.4 glass cyberpunk tokyo volcanic", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(css, /cyberpunk.*linear-gradient\(115deg, rgba\(255,255,255,\.18\)/s);
  assert.match(css, /tokyo.*linear-gradient\(115deg, rgba\(255,255,255,\.20\)/s);
  assert.match(css, /volcanic.*linear-gradient\(115deg, rgba\(255,255,255,\.16\)/s);
});

test("v1.2.5 deal guard pirate ghost celestial glass", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(js, /lastStartedHand/);
  assert.match(js, /autoDealToken/);
  assert.doesNotMatch(css, /--button: #4a044e/);
  assert.match(css, /--button: #00785a/);
  assert.match(css, /repeating-linear-gradient\(96deg, rgba\(160,240,255,\.15\)/);
});

test("v1.2.6 wild suit select value wired", () => {
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(js, /settings\.suitColors = els\['suit-colors'\]\.value/);
  assert.doesNotMatch(js, /suit-colors.*\.checked/);
});

test("v1.2.7 wild persist western silver pirate gold", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  assert.match(css, /western.*#5b6b7a/);
  assert.match(css, /pirate.*#d9a400/);
  assert.match(js, /settings\.theme, settings\.suitColors, settings\.gradientSuit, settings\.cardFront/);
  for (const t of ["classic","fontainebleau","cyberpunk","volcanic","hawaiian","celestial","western","pirate","tokyo","aurora","abyss","firefly","crimson","sakura"]) assert.match(css, new RegExp(`data-suit-colors="wild"\\]\\[data-theme="${t}"`));
});

test("v1.2.8 sharp wild pirate gold nebula geometric", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /text-shadow:0 0 7px currentColor/);
  assert.match(css, /pirate.*linear-gradient\(180deg,#92600a/);
  assert.match(css, /crimson.*gaseous|crimson.*rgba\(124,58,237,\.48\)/);
  assert.match(css, /repeating-linear-gradient\(128deg, rgba\(255,180,90/);
  assert.match(css, /repeating-linear-gradient\(96deg/);
  assert.match(css, /repeating-linear-gradient\(60deg, rgba\(255,120,220/);
});

test("v1.2.9 tokyo rain uniform cards crimson nebula", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(css, /repeating-linear-gradient\(96deg, rgba\(160,240,255/);
  assert.equal((css.match(/data-theme="crimson"\]\[data-felt\] \.table/g)||[]).length, 1);
  assert.match(css, /\.card \{[\s\S]*border: 2px solid #fff/);
  assert.doesNotMatch(css, /box-shadow:inset 0 0 0 2px rgba\(255,255,255,\.75\)/);
});

test("v1.3.0 gradient suit ink toggle dark top light bottom", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.match(html, /id="gradient-suit"/);
  assert.match(js, /gradientSuit/);
  assert.match(css, /data-gradient-suit="true".*linear-gradient\(180deg,color-mix/);
});
