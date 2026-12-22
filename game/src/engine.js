// BotArena engine — the whole duel, deterministic and dependency-free.
//
// Rules (shown in the app, enforced here):
//   * A duel is 30 delivery orders, each 1–5 capacity units, price ceiling 8–28 points.
//   * Each bot starts every leg with 24 capacity units. Cost is 3 points per unit.
//   * On each order both bots hand in one hidden whole-number bid, or pass.
//   * A bid is valid only above cost, not above the ceiling, with capacity to spare.
//   * The lowest valid bid wins; equal bids go to seat A (fixed seat priority).
//   * The winner spends the capacity and earns bid − cost. No valid bid: nobody.
//   * The same 30 orders are played twice with the seats swapped; totals decide.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// --- deterministic randomness: same seed, same orders, same bids, same log ---

/** mulberry32: tiny seeded PRNG, identical in every browser and in Node. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a string, as 8 hex digits. Used for seeds and the log hash. */
export function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The 30 orders of a duel, drawn from the seed alone. */
export function makeOrders(seed) {
  const rand = mulberry32(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(rand() * 5), // 1–5 capacity units
      ceiling: 8 + Math.floor(rand() * 21), // 8–28 points
    });
  }
  return orders;
}

// --- bots -------------------------------------------------------------------
// A bot is a plain function: it receives the visible state and returns a
// whole-number bid, or null to pass. Visible state:
//   { order: {index, size, ceiling}, cost, capacityLeft, ordersLeft,
//     leg, seat, seed, rand }  — rand() is seeded per decision, so even the
//   "random" bot replays exactly. Bots never see the opponent's bid.

function clampBid(state, bid) {
  if (bid === null || bid === undefined) return null;
  bid = Math.round(bid);
  if (bid <= state.cost || bid > state.order.ceiling) return null;
  if (state.capacityLeft < state.order.size) return null;
  return bid;
}

export const BOTS = [
  {
    id: 'sprint',
    name: 'Sprint',
    tagline: 'Bids a whisker above cost to win volume before its capacity runs out.',
    color: '#e4572e',
    versions: {
      v1: { label: 'v1 · margin 1', params: { margin: 1 } },
      v2: { label: 'v2 · margin 2, skips thin orders', params: { margin: 2, minHeadroom: 3 } },
    },
    bid(state, p) {
      if (p.minHeadroom && state.order.ceiling - state.cost < p.minHeadroom) return null;
      return clampBid(state, state.cost + p.margin);
    },
  },
  {
    id: 'marge',
    name: 'Marge',
    tagline: 'Asks for most of the headroom and accepts losing cheap orders.',
    color: '#7c4dbd',
    versions: {
      v1: { label: 'v1 · takes 60% of headroom', params: { share: 0.6 } },
      v2: { label: 'v2 · takes 45% of headroom', params: { share: 0.45 } },
    },
    bid(state, p) {
      const headroom = state.order.ceiling - state.cost;
      if (headroom < 2) return null;
      return clampBid(state, state.cost + Math.max(1, Math.round(headroom * p.share)));
    },
  },
  {
    id: 'taktik',
    name: 'Taktik',
    tagline: 'Adapts to remaining capacity and orders left: cheap when flush, picky when scarce.',
    color: '#0e7c86',
    versions: {
      v1: { label: 'v1 · scarcity-aware', params: { greed: 0.35 } },
      v2: { label: 'v2 · scarcity-aware, greedier late', params: { greed: 0.5 } },
    },
    bid(state, p) {
      const headroom = state.order.ceiling - state.cost;
      if (headroom < 1) return null;
      // Capacity per remaining order: ~0.8 is the starting ratio (24 / 30).
      const ratio = state.capacityLeft / Math.max(1, state.ordersLeft);
      const scarcity = Math.min(1, Math.max(0, 1 - ratio / 0.8));
      // Scarce capacity must earn more per unit; late in the leg, spend it or lose it.
      const late = state.ordersLeft <= 6 ? 0.25 : 0;
      const share = Math.min(0.85, Math.max(0.08, p.greed * scarcity + 0.12 - late));
      if (scarcity > 0.75 && headroom / state.order.size < 1.2) return null;
      return clampBid(state, state.cost + Math.max(1, Math.round(headroom * share)));
    },
  },
  {
    id: 'zufall',
    name: 'Zufall-fix',
    tagline: 'Seeded pseudo-random bids — wild, but every replay lands identically.',
    color: '#c2187a',
    versions: {
      v1: { label: 'v1 · uniform random, passes 15%', params: { passRate: 0.15 } },
      v2: { label: 'v2 · low-biased random, passes 5%', params: { passRate: 0.05, lowBias: true } },
    },
    bid(state, p) {
      const headroom = state.order.ceiling - state.cost;
      if (headroom < 1) return null;
      if (state.rand() < p.passRate) return null;
      const r = p.lowBias ? state.rand() * state.rand() : state.rand();
      return clampBid(state, state.cost + 1 + Math.floor(r * headroom));
    },
  },
  {
    id: 'sniper',
    name: 'Sniper',
    tagline: 'Waits for fat orders only, then bids just under the ceiling crowd.',
    color: '#2e7d32',
    versions: {
      v1: { label: 'v1 · needs 2.2 pts/unit headroom', params: { density: 2.2, share: 0.5 } },
      v2: { label: 'v2 · needs 1.6 pts/unit, bids lower', params: { density: 1.6, share: 0.35 } },
    },
    bid(state, p) {
      const headroom = state.order.ceiling - state.cost;
      if (headroom / state.order.size < p.density) return null;
      return clampBid(state, state.cost + Math.max(1, Math.round(headroom * p.share)));
    },
  },
];

export function botById(id) {
  return BOTS.find((b) => b.id === id) ?? BOTS[0];
}

// --- running a duel -----------------------------------------------------------

function judgeBid(state, raw) {
  // Returns {bid, valid, note}. An invalid bid is recorded, never silently fixed.
  if (raw === null || raw === undefined) return { bid: null, valid: false, note: 'pass' };
  if (!Number.isInteger(raw)) return { bid: raw, valid: false, note: 'invalid: not a whole number' };
  if (raw <= state.cost) return { bid: raw, valid: false, note: `invalid: not above cost ${state.cost}` };
  if (raw > state.order.ceiling) return { bid: raw, valid: false, note: `invalid: above ceiling ${state.order.ceiling}` };
  if (state.capacityLeft < state.order.size) return { bid: raw, valid: false, note: 'invalid: not enough capacity' };
  return { bid: raw, valid: true, note: '' };
}

function runLeg(orders, seatA, seatB, seed, leg) {
  // seatA / seatB: {bot, version}. Seat A holds the fixed tie priority.
  const sides = [seatA, seatB].map((s) => ({
    bot: s.bot, version: s.version, capacity: START_CAPACITY, score: 0, won: 0,
  }));
  const records = [];
  orders.forEach((order, i) => {
    const cost = order.size * COST_PER_UNIT;
    const judged = sides.map((side, seat) => {
      const state = {
        order, cost,
        capacityLeft: side.capacity,
        ordersLeft: ORDERS_PER_DUEL - i,
        leg, seat: seat === 0 ? 'A' : 'B', seed,
        rand: mulberry32(parseInt(hashText(`${seed}|${leg}|${order.index}|${side.bot.id}`), 16)),
      };
      return judgeBid(state, side.bot.bid(state, side.bot.versions[side.version].params));
    });
    let winner = -1;
    let reason;
    const [a, b] = judged;
    if (a.valid && b.valid) {
      if (a.bid < b.bid) { winner = 0; reason = `lowest valid bid (${a.bid} < ${b.bid})`; }
      else if (b.bid < a.bid) { winner = 1; reason = `lowest valid bid (${b.bid} < ${a.bid})`; }
      else { winner = 0; reason = `equal bids ${a.bid} — seat A priority decides`; }
    } else if (a.valid || b.valid) {
      winner = a.valid ? 0 : 1;
      reason = 'only valid bid';
    } else {
      reason = order.ceiling <= cost
        ? `no valid bid possible: ceiling ${order.ceiling} ≤ cost ${cost}`
        : 'no valid bid: both passed or bid invalid';
    }
    let profit = 0;
    if (winner >= 0) {
      profit = judged[winner].bid - cost;
      sides[winner].capacity -= order.size;
      sides[winner].score += profit;
      sides[winner].won += 1;
    }
    records.push({
      leg, index: order.index, size: order.size, ceiling: order.ceiling, cost,
      headroom: order.ceiling - cost, // points on the table above cost
      bids: judged.map((j) => j.bid),
      notes: judged.map((j) => j.note),
      winner: winner >= 0 ? sides[winner].bot.id : null,
      winnerSeat: winner >= 0 ? (winner === 0 ? 'A' : 'B') : null,
      profit, reason,
      capacityAfter: sides.map((s) => s.capacity),
      scoreAfter: sides.map((s) => s.score),
    });
  });
  return { records, sides: sides.map((s) => ({ bot: s.bot.id, version: s.version, score: s.score, won: s.won, capacityLeft: s.capacity })) };
}

/**
 * A full duel: the same 30 orders twice, seats swapped.
 * Returns everything the screens need, plus a JSON-able log and its hash.
 */
export function runDuel(botAId, botBId, seed, versionA = 'v1', versionB = 'v1') {
  const botA = botById(botAId);
  const botB = botById(botBId);
  const orders = makeOrders(seed);
  const leg1 = runLeg(orders, { bot: botA, version: versionA }, { bot: botB, version: versionB }, seed, 1);
  const leg2 = runLeg(orders, { bot: botB, version: versionB }, { bot: botA, version: versionA }, seed, 2);
  const totals = {
    [botA.id]: leg1.sides[0].score + leg2.sides[1].score,
    [botB.id]: leg1.sides[1].score + leg2.sides[0].score,
  };
  const winner = totals[botA.id] === totals[botB.id] ? null
    : totals[botA.id] > totals[botB.id] ? botA.id : botB.id;
  const duel = {
    seed, botA: botA.id, botB: botB.id, versionA, versionB,
    orders, legs: [leg1, leg2], totals, winner,
  };
  duel.log = duelLog(duel);
  duel.hash = hashText(JSON.stringify(duel.log));
  return duel;
}

/** The portable duel log: export it, import it, replay it anywhere. */
export function duelLog(duel) {
  return {
    format: 'botarena-duel/v1',
    seed: duel.seed, botA: duel.botA, botB: duel.botB,
    versionA: duel.versionA, versionB: duel.versionB,
    totals: duel.totals, winner: duel.winner,
    records: duel.legs.flatMap((leg) => leg.records),
  };
}

/** Re-run an imported log from its seed and check it reproduces exactly. */
export function verifyLog(log) {
  if (!log || log.format !== 'botarena-duel/v1') return { ok: false, error: 'not a botarena-duel/v1 log' };
  const duel = runDuel(log.botA, log.botB, log.seed, log.versionA, log.versionB);
  const same = JSON.stringify(duel.log.records) === JSON.stringify(log.records);
  return { ok: same, duel, error: same ? '' : 'records do not reproduce from the seed' };
}
