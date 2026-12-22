// BotArena screens. All state is derived from engine.js duels — the UI never
// invents a number: every bid, capacity and score on screen comes from a
// duel record, so what you watch is exactly what replays.

import { BOTS, botById, runDuel, duelLog, verifyLog, START_CAPACITY } from './engine.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const params = new URLSearchParams(location.search);

// --- tabs ---------------------------------------------------------------------
const tabs = [...document.querySelectorAll('nav.tabs button')];
function showTab(name) {
  tabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  document.querySelectorAll('section.panel').forEach((p) =>
    p.classList.toggle('active', p.id === `panel-${name}`));
}
tabs.forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

// --- shared duel viewer (Arena + Replay) ---------------------------------------
function botOptions(selected) {
  return BOTS.map((b) =>
    `<option value="${b.id}" ${b.id === selected ? 'selected' : ''}>${b.name}</option>`).join('');
}

function flatRecords(duel) {
  return duel.legs.flatMap((leg) => leg.records);
}

/** Score/capacity snapshot after `step` revealed orders, per bot id. */
function snapshot(duel, step) {
  const records = flatRecords(duel);
  const snap = {
    [duel.botA]: { score: 0, capacity: START_CAPACITY, won: 0 },
    [duel.botB]: { score: 0, capacity: START_CAPACITY, won: 0 },
  };
  records.slice(0, step).forEach((r) => {
    const legBots = r.leg === 1 ? [duel.botA, duel.botB] : [duel.botB, duel.botA];
    legBots.forEach((id, seat) => { snap[id].capacity = r.capacityAfter[seat]; });
    if (r.winner) { snap[r.winner].score += r.profit; snap[r.winner].won += 1; }
  });
  return snap;
}

function botCard(bot, seatLabel, snap, bid, note, isWinner) {
  const pct = Math.round((snap.capacity / START_CAPACITY) * 100);
  return `<div class="botcard">
    <div class="seat">${seatLabel}</div>
    <div class="name"><span class="dot" style="background:${bot.color}"></span>${bot.name}${isWinner ? ' ✓' : ''}</div>
    <div class="tag">${esc(bot.tagline)}</div>
    <div class="meters">
      <div class="meter"><div class="lab">Score so far</div><div class="val">${snap.score}</div>
        <div class="note">${snap.won} orders won</div></div>
      <div class="meter"><div class="lab">Capacity left (this leg)</div><div class="val">${snap.capacity}<span class="note"> / ${START_CAPACITY}</span></div>
        <div class="bar"><i style="width:${pct}%;background:${bot.color}"></i></div></div>
    </div>
    <div class="orderline" style="margin:12px 0 0">
      <span class="pill ${bid !== null && bid !== undefined ? 'hot' : ''}">bid: ${bid === null || bid === undefined ? 'pass' : bid}${note ? ` (${esc(note)})` : ''}</span>
    </div>
  </div>`;
}

function recordsTable(duel, step) {
  const records = flatRecords(duel);
  const name = (id) => (id ? botById(id).name : '— nobody —');
  const rows = records.map((r, i) => {
    const legBots = r.leg === 1 ? [duel.botA, duel.botB] : [duel.botB, duel.botA];
    const cls = i === step - 1 ? 'current' : i >= step ? 'future' : '';
    const bid = (seat) => (r.bids[seat] === null ? 'pass' : r.bids[seat]);
    return `<tr class="${cls}">
      <td>${r.leg}.${r.index}</td><td>${r.size} u</td><td>${r.ceiling}</td><td>${r.cost}</td>
      <td>${esc(botById(legBots[0]).name)}: ${bid(0)}</td>
      <td>${esc(botById(legBots[1]).name)}: ${bid(1)}</td>
      <td class="win">${esc(name(r.winner))}</td>
      <td>${r.winner ? `+${r.profit}` : '0'}</td>
      <td>${r.capacityAfter[0]} / ${r.capacityAfter[1]}</td>
      <td>${esc(r.reason)}</td></tr>`;
  }).join('');
  return `<div class="scroll"><table aria-label="Order by order duel log">
    <thead><tr><th>Leg.order</th><th>Size</th><th>Ceiling</th><th>Cost</th>
    <th>Seat A bid</th><th>Seat B bid</th><th>Winner</th><th>Profit</th>
    <th>Capacity A/B</th><th>Why</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function duelView(duel, step, { showWhy = false } = {}) {
  const records = flatRecords(duel);
  const current = step > 0 ? records[step - 1] : null;
  const leg = current ? current.leg : 1;
  const legBots = leg === 1 ? [duel.botA, duel.botB] : [duel.botB, duel.botA];
  const snap = snapshot(duel, step);
  const done = step >= records.length;
  const verdict = done
    ? (duel.winner
      ? `${botById(duel.winner).name} wins the duel ${duel.totals[duel.botA]}–${duel.totals[duel.botB]} over both legs.`
      : `Draw, ${duel.totals[duel.botA]}–${duel.totals[duel.botB]} over both legs.`)
    : `Leg ${leg} of 2${leg === 2 ? ' (seats swapped)' : ''} — order ${current ? current.index : 0} of 30 revealed.`;
  const why = showWhy && current
    ? `<p class="verdict">Why: ${esc(current.reason)}.
       ${current.winner
         ? `${esc(botById(current.winner).name)} spent ${current.size} capacity and earned ${current.bids[current.winnerSeat === 'A' ? 0 : 1]} − ${current.cost} = +${current.profit}.`
         : 'The order goes to nobody; no capacity is spent.'}</p>`
    : '';
  return `
    <div class="orderline">
      <span class="pill">seed <code>${duel.seed}</code></span>
      <span class="pill">duel-log hash <code>${duel.hash}</code></span>
      ${current ? `<span class="pill hot">order ${current.leg}.${current.index}: ${current.size} units · ceiling ${current.ceiling} · cost ${current.cost}</span>` : '<span class="pill">press play or step →</span>'}
    </div>
    <div class="versus">
      ${botCard(botById(legBots[0]), 'Seat A · wins ties', snap[legBots[0]],
        current ? current.bids[0] : undefined, current ? current.notes[0] : '',
        current && current.winner === legBots[0])}
      <div class="vs">vs</div>
      ${botCard(botById(legBots[1]), 'Seat B', snap[legBots[1]],
        current ? current.bids[1] : undefined, current ? current.notes[1] : '',
        current && current.winner === legBots[1])}
    </div>
    ${why}
    <p class="verdict">${esc(verdict)} <span class="hash">seed ${duel.seed} · hash ${duel.hash}</span></p>
    <div style="height:14px"></div>
    ${recordsTable(duel, step)}`;
}

// A transport bar: play/pause, step back/forward, scrub. Returns wiring help.
function transportHTML(id) {
  return `<div class="transport">
    <button class="btn secondary" data-act="reset" aria-label="Back to start">⏮ Start</button>
    <button class="btn secondary" data-act="back" aria-label="Step back">← Step</button>
    <button class="btn" data-act="play">▶ Play</button>
    <button class="btn secondary" data-act="fwd" aria-label="Step forward">Step →</button>
    <button class="btn secondary" data-act="end">End ⏭</button>
    <input type="range" min="0" max="60" value="0" data-act="scrub" aria-label="Scrub through the duel">
    <span class="where" data-role="where"></span>
  </div><div data-role="view"></div>`;
}

function wireTransport(root, state, render) {
  const playBtn = $('[data-act=play]', root);
  const stop = () => { state.playing = false; clearInterval(state.timer); playBtn.textContent = '▶ Play'; };
  const clamp = () => { state.step = Math.max(0, Math.min(60, state.step)); };
  root.addEventListener('click', (e) => {
    const act = e.target.dataset?.act;
    if (!act) return;
    if (act === 'play') {
      if (state.playing) { stop(); return; }
      if (state.step >= 60) state.step = 0;
      state.playing = true; playBtn.textContent = '⏸ Pause';
      state.timer = setInterval(() => {
        state.step += 1; clamp(); render();
        if (state.step >= 60) stop();
      }, 650);
      return;
    }
    stop();
    if (act === 'reset') state.step = 0;
    if (act === 'back') state.step -= 1;
    if (act === 'fwd') state.step += 1;
    if (act === 'end') state.step = 60;
    clamp(); render();
  });
  $('[data-act=scrub]', root).addEventListener('input', (e) => {
    stop(); state.step = Number(e.target.value); render();
  });
  return { stop };
}

/** Scroll the log table (never the page) so the current order is visible. */
function scrollCurrent(root) {
  const box = $('.scroll', root);
  const cur = $('tr.current', root);
  if (box && cur) box.scrollTop = Math.max(0, cur.offsetTop - box.clientHeight + 90);
}

function syncTransport(root, state) {
  $('[data-act=scrub]', root).value = state.step;
  $('[data-role=where]', root).textContent =
    `order ${state.step} of 60 (2 legs × 30)`;
}

// --- Arena ----------------------------------------------------------------------
const arena = { botA: 'taktik', botB: 'sprint', seed: 42, step: 0, playing: false, timer: null };
function renderArena() {
  const duel = runDuel(arena.botA, arena.botB, arena.seed);
  const root = $('#panel-arena');
  $('[data-role=view]', root).innerHTML = duelView(duel, arena.step);
  syncTransport(root, arena);
  scrollCurrent(root);
}
function buildArena() {
  const root = $('#panel-arena');
  root.innerHTML = `<div class="card">
    <h2>Arena — live duel</h2>
    <p class="sub">Pick two bots and a seed. Bids are sealed until each order is
      revealed; the same 30 orders then run again with the seats swapped, so seat
      priority can never decide the duel on its own.</p>
    <div class="controls">
      <label class="field">Bot A (seat A in leg 1)<select id="arena-a">${botOptions(arena.botA)}</select></label>
      <label class="field">Bot B<select id="arena-b">${botOptions(arena.botB)}</select></label>
      <label class="field">Seed<input type="number" id="arena-seed" value="${arena.seed}"></label>
      <button class="btn secondary" id="arena-random">Random seed</button>
      <button class="btn secondary" id="arena-export">Export duel log (JSON)</button>
    </div>
    ${transportHTML('arena')}
  </div>`;
  const reset = () => { arena.step = 0; renderArena(); };
  $('#arena-a', root).addEventListener('change', (e) => { arena.botA = e.target.value; reset(); });
  $('#arena-b', root).addEventListener('change', (e) => { arena.botB = e.target.value; reset(); });
  $('#arena-seed', root).addEventListener('change', (e) => { arena.seed = Number(e.target.value) || 0; reset(); });
  $('#arena-random', root).addEventListener('click', () => {
    arena.seed = Math.floor(Math.random() * 100000);
    $('#arena-seed', root).value = arena.seed; reset();
  });
  $('#arena-export', root).addEventListener('click', () => {
    const duel = runDuel(arena.botA, arena.botB, arena.seed);
    download(`botarena-duel-seed${arena.seed}.json`, JSON.stringify(duelLog(duel), null, 2));
  });
  wireTransport(root, arena, renderArena);
  renderArena();
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

// --- Replay ---------------------------------------------------------------------
const replay = { botA: 'marge', botB: 'taktik', seed: 42, step: 17, playing: false, timer: null };
function renderReplay() {
  const duel = runDuel(replay.botA, replay.botB, replay.seed);
  const root = $('#panel-replay');
  $('[data-role=view]', root).innerHTML = duelView(duel, replay.step, { showWhy: true });
  syncTransport(root, replay);
  scrollCurrent(root);
}
function buildReplay() {
  const root = $('#panel-replay');
  root.innerHTML = `<div class="card">
    <h2>Replay — reopen any duel from its seed</h2>
    <p class="sub">A duel is fully described by its seed and the two bots. Enter them
      and step through all 60 orders; the hash below is computed from the log, so
      two replays with the same hash are the same duel, bid for bid.</p>
    <div class="controls">
      <label class="field">Bot A<select id="replay-a">${botOptions(replay.botA)}</select></label>
      <label class="field">Bot B<select id="replay-b">${botOptions(replay.botB)}</select></label>
      <label class="field">Seed<input type="number" id="replay-seed" value="${replay.seed}"></label>
      <button class="btn" id="replay-open">Open replay</button>
    </div>
    ${transportHTML('replay')}
    <h3 style="margin-top:22px">Import a duel log</h3>
    <p class="note">Paste an exported <code>botarena-duel/v1</code> JSON log. BotArena
      re-runs it from the seed and checks every record reproduces exactly.</p>
    <textarea id="replay-import" placeholder='{"format":"botarena-duel/v1","seed":42,...}'></textarea>
    <div class="controls" style="margin-top:10px">
      <button class="btn secondary" id="replay-verify">Verify &amp; load</button>
      <span id="replay-import-msg" role="status"></span>
    </div>
  </div>`;
  $('#replay-open', root).addEventListener('click', () => {
    replay.botA = $('#replay-a', root).value;
    replay.botB = $('#replay-b', root).value;
    replay.seed = Number($('#replay-seed', root).value) || 0;
    replay.step = 0; renderReplay();
  });
  $('#replay-verify', root).addEventListener('click', () => {
    const msg = $('#replay-import-msg', root);
    let log;
    try { log = JSON.parse($('#replay-import', root).value); }
    catch { msg.innerHTML = '<span class="err">That is not valid JSON.</span>'; return; }
    const { ok, duel, error } = verifyLog(log);
    if (!ok) { msg.innerHTML = `<span class="err">Rejected: ${esc(error)}.</span>`; return; }
    replay.botA = duel.botA; replay.botB = duel.botB; replay.seed = duel.seed; replay.step = 60;
    $('#replay-a', root).value = duel.botA;
    $('#replay-b', root).value = duel.botB;
    $('#replay-seed', root).value = duel.seed;
    msg.innerHTML = `<span class="ok">Verified — log reproduces exactly (hash ${duel.hash}).</span>`;
    renderReplay();
  });
  wireTransport(root, replay, renderReplay);
  renderReplay();
}

// --- Leaderboard ------------------------------------------------------------------
const LEAGUE_SEEDS = [7, 42, 123, 2024];
function leagueTable() {
  const rows = new Map(BOTS.map((b) => [b.id,
    { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, score: 0 }]));
  const pairResults = [];
  for (let i = 0; i < BOTS.length; i++) {
    for (let j = i + 1; j < BOTS.length; j++) {
      const a = BOTS[i]; const b = BOTS[j];
      // Both seat orders: every duel already swaps seats between its legs, and
      // the pairing is also run listed the other way round on the same seeds.
      for (const seed of LEAGUE_SEEDS) {
        for (const [x, y] of [[a, b], [b, a]]) {
          const duel = runDuel(x.id, y.id, seed);
          const rx = rows.get(x.id); const ry = rows.get(y.id);
          rx.played++; ry.played++;
          rx.score += duel.totals[x.id]; ry.score += duel.totals[y.id];
          if (!duel.winner) { rx.draws++; ry.draws++; rx.points++; ry.points++; }
          else if (duel.winner === x.id) { rx.wins++; ry.losses++; rx.points += 3; }
          else { ry.wins++; rx.losses++; ry.points += 3; }
          pairResults.push({ x: x.name, y: y.name, seed, tx: duel.totals[x.id], ty: duel.totals[y.id] });
        }
      }
    }
  }
  const table = [...rows.values()].sort((p, q) =>
    q.points - p.points || (q.score / q.played) - (p.score / p.played));
  return { table, pairResults };
}

function buildLeague() {
  const { table, pairResults } = leagueTable();
  const body = table.map((r, i) => `<tr class="${i === 0 ? 'rank1' : ''}">
    <td>${i + 1}</td>
    <td><span class="dot" style="background:${r.bot.color}"></span><b>${r.bot.name}</b>
      <div class="note">${esc(r.bot.tagline)}</div></td>
    <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
    <td><b>${r.points}</b></td><td>${(r.score / r.played).toFixed(1)}</td></tr>`).join('');
  const pairs = pairResults.map((p) =>
    `<tr><td>${esc(p.x)} vs ${esc(p.y)}</td><td>${p.seed}</td><td>${p.tx}–${p.ty}</td></tr>`).join('');
  $('#panel-league').innerHTML = `<div class="card">
    <h2>Leaderboard — round-robin of the built-in bots</h2>
    <p class="sub">Every pair meets on seeds ${LEAGUE_SEEDS.join(', ')}, listed in both
      seat orders, and every duel itself swaps seats between legs — so no bot profits
      from seat priority. League points: 3 per win, 1 per draw. The table is computed
      live from the engine when this page loads; it is identical on every visit.</p>
    <table aria-label="Round-robin leaderboard">
      <thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
      <th>League pts</th><th>Avg score / duel</th></tr></thead>
      <tbody>${body}</tbody></table>
    <h3 style="margin-top:24px">Every duel behind the table (${pairResults.length})</h3>
    <div class="scroll" style="max-height:300px"><table aria-label="All round-robin duels">
      <thead><tr><th>Pairing (as listed)</th><th>Seed</th><th>Total score</th></tr></thead>
      <tbody>${pairs}</tbody></table></div>
  </div>`;
}

// --- Version comparison -------------------------------------------------------------
const compare = { bot: 'taktik', seeds: [42, 7, 123] };
function runComparison() {
  const bot = botById(compare.bot);
  const opponents = BOTS.filter((b) => b.id !== bot.id).slice(0, 3);
  const perOpponent = [];
  const changed = [];
  let totalV1 = 0; let totalV2 = 0; let winsV1 = 0; let winsV2 = 0; let draws = 0;
  for (const opp of opponents) {
    let s1 = 0; let s2 = 0;
    for (const seed of compare.seeds) {
      const d1 = runDuel(bot.id, opp.id, seed, 'v1', 'v1');
      const d2 = runDuel(bot.id, opp.id, seed, 'v2', 'v1');
      s1 += d1.totals[bot.id]; s2 += d2.totals[bot.id];
      if (d1.winner === bot.id) winsV1++; else if (!d1.winner) draws++;
      if (d2.winner === bot.id) winsV2++;
      const r1 = flatRecords(d1); const r2 = flatRecords(d2);
      r1.forEach((rec, i) => {
        const other = r2[i];
        const mine1 = rec.winner === bot.id ? rec.profit : 0;
        const mine2 = other.winner === bot.id ? other.profit : 0;
        if (rec.winner !== other.winner || mine1 !== mine2) {
          changed.push({
            opp: opp.name, seed, leg: rec.leg, index: rec.index,
            size: rec.size, ceiling: rec.ceiling,
            before: rec.winner ? `${botById(rec.winner).name} +${rec.profit}` : 'nobody',
            after: other.winner ? `${botById(other.winner).name} +${other.profit}` : 'nobody',
            delta: mine2 - mine1,
          });
        }
      });
    }
    perOpponent.push({ opp, s1, s2 });
    totalV1 += s1; totalV2 += s2;
  }
  return { bot, opponents, perOpponent, changed, totalV1, totalV2, winsV1, winsV2, draws };
}

function renderCompare() {
  const c = runComparison();
  const root = $('#panel-versions');
  const diff = c.totalV2 - c.totalV1;
  const oppRows = c.perOpponent.map(({ opp, s1, s2 }) => `<tr>
    <td><span class="dot" style="background:${opp.color}"></span>${opp.name}</td>
    <td>${s1}</td><td>${s2}</td><td><b>${s2 - s1 >= 0 ? '+' : ''}${s2 - s1}</b></td></tr>`).join('');
  const changedRows = c.changed.slice(0, 40).map((r) => `<tr>
    <td>${esc(r.opp)}</td><td>${r.seed}</td><td>${r.leg}.${r.index}</td>
    <td>${r.size} u · ceiling ${r.ceiling}</td>
    <td>${esc(r.before)}</td><td>${esc(r.after)}</td>
    <td><b>${r.delta >= 0 ? '+' : ''}${r.delta}</b></td></tr>`).join('');
  $('[data-role=compare-out]', root).innerHTML = `
    <p class="verdict">${c.bot.name} ${esc(c.bot.versions.v2.label)} vs
      ${esc(c.bot.versions.v1.label)}: <b>${diff >= 0 ? '+' : ''}${diff} points</b>
      over ${c.opponents.length * compare.seeds.length} duels against the same three
      opponents (${c.opponents.map((o) => o.name).join(', ')}) on the same seeds
      (${compare.seeds.join(', ')}). Duel wins: v1 ${c.winsV1}, v2 ${c.winsV2}.</p>
    <div style="height:12px"></div>
    <table aria-label="Version comparison by opponent">
      <thead><tr><th>Opponent</th><th>${c.bot.name} v1 score</th><th>${c.bot.name} v2 score</th><th>Difference</th></tr></thead>
      <tbody>${oppRows}
      <tr class="rank1"><td>Total</td><td>${c.totalV1}</td><td>${c.totalV2}</td>
      <td>${diff >= 0 ? '+' : ''}${diff}</td></tr></tbody></table>
    <h3 style="margin-top:24px">Orders where the result changed (${c.changed.length})</h3>
    <p class="note">Every order whose winner or ${c.bot.name} profit differs between
      versions, on identical orders and opponents — the exact spots the change
      helped or hurt.</p>
    <div class="scroll" style="max-height:340px"><table aria-label="Changed orders">
      <thead><tr><th>Opponent</th><th>Seed</th><th>Leg.order</th><th>Order</th>
      <th>v1 result</th><th>v2 result</th><th>${c.bot.name} Δ</th></tr></thead>
      <tbody>${changedRows || '<tr><td colspan="7">No order changed — the versions play identically here.</td></tr>'}</tbody></table></div>`;
}

function buildCompare() {
  const root = $('#panel-versions');
  root.innerHTML = `<div class="card">
    <h2>Version comparison — did the change actually help?</h2>
    <p class="sub">Version X and version Y of one bot face the same three opponents
      on the same seeds. Because the orders are identical, every point of difference
      is the version change — nothing is luck of the draw.</p>
    <div class="controls">
      <label class="field">Bot under test<select id="cmp-bot">${botOptions(compare.bot)}</select></label>
      <label class="field">Seeds (comma separated)<input type="text" id="cmp-seeds" value="${compare.seeds.join(', ')}"></label>
      <button class="btn" id="cmp-run">Run comparison</button>
    </div>
    <div data-role="compare-out"></div>
  </div>`;
  const run = () => {
    compare.bot = $('#cmp-bot', root).value;
    const seeds = $('#cmp-seeds', root).value.split(',')
      .map((s) => parseInt(s.trim(), 10)).filter(Number.isFinite);
    if (seeds.length) compare.seeds = seeds.slice(0, 6);
    renderCompare();
  };
  $('#cmp-run', root).addEventListener('click', run);
  $('#cmp-bot', root).addEventListener('change', run);
  renderCompare();
}

// --- Developer ----------------------------------------------------------------------
function buildDev() {
  const duel = runDuel('taktik', 'sprint', 42);
  $('#panel-dev').innerHTML = `<div class="card">
    <h2>Developer — write your own bot</h2>
    <p class="sub">A bot is one JavaScript function. On every order it receives the
      visible state — the order, its own capacity left, orders left, leg and seat —
      and returns a whole-number bid, or <code>null</code> to pass. It never sees the
      opponent's bid. Invalid bids are recorded as invalid, never silently fixed.</p>
    <div class="grid2">
      <div>
        <h3>The interface</h3>
        <pre>// state = {
//   order: { index, size, ceiling },  // 1–5 units, 8–28 pts
//   cost,            // 3 × size
//   capacityLeft,    // your units left this leg (start 24)
//   ordersLeft,      // including this order
//   leg, seat, seed, // 1|2, 'A'|'B', duel seed
//   rand,            // seeded per decision: replay-safe
// }
// return a whole-number bid, or null to pass.
// Valid only if: cost &lt; bid ≤ ceiling
// and capacityLeft ≥ order.size.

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
    return bid &lt;= state.order.ceiling ? bid : null;
  },
};</pre>
        <p class="note">Add it to the <code>BOTS</code> array in
          <code>game/src/engine.js</code> and it appears in every screen —
          arena, replay, leaderboard and version comparison — with no other
          wiring. Keep it deterministic: use <code>state.rand()</code>, never
          <code>Math.random()</code>, or replays will diverge.</p>
      </div>
      <div>
        <h3>Duel log: export &amp; import</h3>
        <p class="note">Export from the Arena, or copy this example
          (Taktik vs Sprint, seed 42, hash <code>${duel.hash}</code>).
          Import on the Replay screen: the log is re-run from its seed and
          every record must reproduce exactly, or it is rejected.</p>
        <textarea id="dev-log" readonly>${esc(JSON.stringify(duelLog(duel), null, 2))}</textarea>
        <div class="controls" style="margin-top:10px">
          <button class="btn secondary" id="dev-download">Download this log</button>
          <button class="btn secondary" id="dev-copy">Copy to clipboard</button>
          <span id="dev-msg" role="status"></span>
        </div>
        <h3 style="margin-top:18px">The five built-in bots</h3>
        <table aria-label="Built-in bots"><thead><tr><th>Bot</th><th>Strategy</th><th>Versions</th></tr></thead>
        <tbody>${BOTS.map((b) => `<tr>
          <td><span class="dot" style="background:${b.color}"></span><b>${b.name}</b></td>
          <td>${esc(b.tagline)}</td>
          <td>${esc(b.versions.v1.label)}<br>${esc(b.versions.v2.label)}</td></tr>`).join('')}
        </tbody></table>
      </div>
    </div>
  </div>`;
  $('#dev-download').addEventListener('click', () =>
    download('botarena-duel-seed42.json', $('#dev-log').value));
  $('#dev-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('#dev-log').value);
      $('#dev-msg').innerHTML = '<span class="ok">Copied.</span>';
    } catch {
      $('#dev-msg').innerHTML = '<span class="err">Clipboard blocked — select the text and copy manually.</span>';
    }
  });
}

// --- boot (+ screenshot presets: ?shot=arena|replay|league|versions&seed=42) --------
buildArena();
buildReplay();
buildLeague();
buildCompare();
buildDev();

const shot = params.get('shot');
if (shot) {
  const seed = Number(params.get('seed')) || 42;
  if (shot === 'arena') { arena.seed = seed; arena.step = 21; $('#arena-seed').value = seed; renderArena(); showTab('arena'); }
  if (shot === 'replay') { replay.seed = seed; replay.step = 47; $('#replay-seed').value = seed; renderReplay(); showTab('replay'); }
  if (shot === 'league') showTab('league');
  if (shot === 'versions') showTab('versions');
  if (shot === 'dev') showTab('dev');
}
