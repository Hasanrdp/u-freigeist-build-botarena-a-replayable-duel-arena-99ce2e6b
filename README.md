# BotArena — a replayable duel arena for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Hasanrdp/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Hasanrdp/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two autonomous bots duel over 30 delivery orders with sealed bids. Watch a duel
live, replay any loss order by order, run a round-robin leaderboard, and compare
two versions of your bot on identical tasks. Same seed, same duel — every time.

## Open the app

The app is plain static files under `game/` — no build step, no network request.

```sh
node serve.ts        # then open http://localhost:8080
```

Any static file server pointed at `game/` works the same way.

## The duel

- 30 delivery orders, each 1–5 capacity units, price ceiling 8–28 points.
- Each bot starts every leg with 24 capacity units. Cost is 3 points per unit.
- On every order both bots see the size, the ceiling and their own capacity
  left, and hand in one hidden whole-number bid, or pass.
- A bid is valid only above cost, not above the ceiling, and with enough
  capacity left. Invalid bids are recorded as invalid, never silently fixed.
- The lowest valid bid wins; equal bids go to seat A (fixed seat priority,
  shown on screen). An order with no valid bid goes to nobody.
- The winner spends the capacity and earns bid − cost.
- The same 30 orders are played twice with the seats swapped; the higher
  total score wins, equal totals are a draw.

## Screens

1. **Arena** — choose bot A, bot B and a seed; play, pause, step forward and
   back, or scrub. Both bids, the winner, capacity left and running score are
   visible for every order.
2. **Replay** — reopen any finished duel from its seed and step through all
   60 orders, with the reason each order was won or lost. The seed and a short
   hash of the duel log are shown; identical hash, identical duel.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat
   orders, several seeds) with wins, draws, losses, league points (3 per win,
   1 per draw) and average score.
4. **Version comparison** — run version X and version Y of a bot against the
   same three opponents on the same seeds; see the total difference and every
   order where the result changed.
5. **Developer** — the bot interface, plus JSON export and import of a full
   duel log. Imported logs are re-run from their seed and rejected unless
   every record reproduces exactly.

## Built-in bots

Five deterministic bots ship with the app, each in two versions:
**Sprint** (bids low to win volume), **Marge** (bids for margin),
**Taktik** (adapts to remaining capacity and orders left),
**Zufall-fix** (seeded pseudo-random) and **Sniper** (waits for fat orders).

## The bot interface

A bot is a JavaScript object with a `bid(state, params)` function. It receives
the visible state and returns a whole-number bid, or `null` to pass:

```js
// state = {
//   order: { index, size, ceiling },  // 1–5 units, 8–28 pts
//   cost,            // 3 × size
//   capacityLeft,    // your units left this leg (start 24)
//   ordersLeft,      // including this order
//   leg, seat, seed, // 1|2, 'A'|'B', duel seed
//   rand,            // seeded per decision: replay-safe
// }
// Valid only if: cost < bid ≤ ceiling and capacityLeft ≥ order.size.

const myBot = {
  id: 'mybot', name: 'MyBot',
  tagline: 'What it tries to do.',
  color: '#3366cc',
  versions: {
    v1: { label: 'v1', params: { margin: 2 } },
    v2: { label: 'v2', params: { margin: 3 } },
  },
  bid(state, params) {
    const bid = state.cost + params.margin;
    return bid <= state.order.ceiling ? bid : null;
  },
};
```

## Add a bot

Add the object to the `BOTS` array in `game/src/engine.js`. It then appears in
every screen — arena, replay, leaderboard and version comparison — with no
other wiring. Keep it deterministic: use `state.rand()`, never
`Math.random()`, or replays will diverge.

## Determinism

Orders come from a seeded PRNG (mulberry32); each bot decision gets its own
seeded `rand()`. The same seed and the same two bots always produce exactly
the same duel log, whose FNV-1a hash is shown on the arena and replay screens.

## Layout

- `game/index.html` — the page and its styles
- `game/src/engine.js` — rules, bots, duel runner, log export/verify
- `game/src/app.js` — the five screens, all driven by engine records
- `main.ts` — hands in `game/`, `screenshots/` and `dossier.json` (make.fun kit)
- `serve.ts` — tiny local static server for development

## License

MIT — see `LICENSE`.
