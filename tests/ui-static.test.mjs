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
  assert.match(html, /class="avatar ai-avatar"[\s\S]*id="ai-cards"/);
});

test('fold throw-away animation and badge exist', () => {
  assert.match(css, /@keyframes fold-throw-up/);
  assert.match(css, /@keyframes fold-throw-down/);
  assert.match(html, /id="hero-fold-badge"/);
  assert.match(html, /id="ai-fold-badge"/);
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
  assert.match(html, /id="ai-action-pill"/);
  assert.match(html, /id="pot-chip"/);
  assert.match(css, /\.card\.winning/);
  assert.match(css, /@keyframes pot-to-hero/);
  assert.match(main, /scheduleRunout/);
  assert.match(main, /settings\.autoDeal = true/);
});
