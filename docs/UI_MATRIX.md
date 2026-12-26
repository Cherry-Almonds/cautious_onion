# UI Matrix

Before every UI patch delivery, check one batch:

- Viewports: desktop, mobile landscape, mobile portrait
- States: start, hero turn, raise open, folded, showdown, settings, tournament
- Look for: overlap, clipping, off-screen, pill overflow, hidden elements visible, unreadable cards/themes
- CSS: edit original rules, delete dead rules, no appended override layers
- Invariants: seats/center/banner absolute; raise popup above actions; `[hidden]` hidden; folded greyed visible; suits red/black
- Run: `npm run check` and `node tools/ui-matrix.mjs`
- Confirm exact base, clean-clone verify, visible version/cache bump, tag after apply/check
