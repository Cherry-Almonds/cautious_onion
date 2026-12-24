# Poker testing checklist

## Automated
```powershell
npm run check
npm run simulate -- 200 normal hard 7 2
npm run simulate -- 100 normal hard 7 6
```
Check: all tests pass; simulation completes without illegal-action errors.
Small bb/100 samples are noisy; use 1,000+ hands for AI tuning claims.

## Manual desktop
- Heads-up, 3 AI, 5 AI: seats do not rotate or duplicate.
- Fold: cards throw once, stay greyed through showdown, do not throw again.
- Raise: presets/slider only after Raise; buttons above slider.
- Pot: awards + returned chips match last pot; stacks sum stays constant.
- Tournament: tables Easy/Normal/Hard, blinds rise only on eliminations.
- Themes/speed: switch each theme; Slow/Normal/Fast; showdown pause readable.

## iOS Safari / installed PWA
- Portrait and landscape: table, all opponents, hero cards, action banner,
  and Fold/Check/Raise visible without horizontal scrolling.
- Raise panel opens above safe-area; buttons remain tappable.
- Hard-refresh after Pages deploy; confirm version header.
- Airplane mode after first load: game loads offline, saved hand resumes.

## Bug report format
Version, mode, AI count, theme, speed, hand/street, screenshot, and exact
action sequence. Export/copy hand log text if available.
