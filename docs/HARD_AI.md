# Hard AI considerations

Current Hard AI is exploitative/heuristic, not a GTO solver: weighted opponent
range, Monte Carlo equity (7,000 sims), pot odds/EV, position, board texture,
multiway discount, bet-size menu, fold-equity estimate, and session profile
(VPIP/PFR/fold-to-bet).

Useful online resources and what to borrow:
- awesome-poker: index of solvers, engines, evaluators, CFR/RL frameworks.
  https://github.com/pokerworks/awesome-poker/blob/HEAD/readme.md
- TexasSolver / poker_solver: postflop CFR subgame solving ideas; too heavy to
  ship whole in a static PWA, but river/turn abstractions could be distilled.
- slumbot2019: MIT CFR/MCCFR code for Hold'em-like games, card/betting
  abstraction, head-to-head evaluation.
- RLCard / PokerRL / OpenSpiel: imperfect-information environments, Deep CFR,
  NFSP, self-play training and evaluation.
- Libratus/Pluribus/DeepStack papers: blueprint strategy + real-time subgame
  solving; Pluribus is the six-player reference.
- PokerKit / OMPEval / PokerStove / eval7: fast evaluation, range parsing,
  equity enumeration.

Next optimal-play upgrades, in order:
1. Preflop range charts by position/stack depth (push/fold under ~15bb).
2. Range-vs-range equity and nut advantage by board texture.
3. Minimum defense frequency and bluff:value ratios by bet size.
4. SPR-aware commitment thresholds and geometric bet sizing.
5. Tournament ICM/survival pressure near elimination.
6. Distilled CFR blueprint for common heads-up spots; real-time river solve.
7. Self-play simulation tuning with duplicate hands/AIVAT-style variance cuts.
