import { runSealedBidDuel, generateOrders, mulberry32, COST_PER_UNIT, START_CAPACITY, ORDERS_PER_DUEL } from './duel-engine.js';
import { BOTS, BOT_VERSIONS, BOT_LIST, VERSION_LIST, getBot, LEADERBOARD_BOTS, COMPARE_OPPONENTS, COMPARE_SEEDS, LEADERBOARD_SEEDS, DEFAULT_SEED } from './reference-bots.js';
import { BOT_INTERFACE_DOC, EXAMPLE_BOT_CODE, validateBid } from './bot-interface.js';
import { exportDuelLogJson, importDuelLogJson, downloadDuelLog, copyDuelLog } from './duel-log-export-import.js';

let currentDuel = null; // arena duel log
let arenaCursor = 0; // 0..60
let arenaPlaying = false;
let arenaTimer = null;
let replayLog = null;
let replayPos = 0; // 0..59
let currentTab = 'arena';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function botSelectOptions(select, list) {
  select.innerHTML = '';
  for (const n of list) {
    const o = document.createElement('option');
    o.value = n; o.textContent = n;
    select.appendChild(o);
  }
}

function stepInfo(log, cursor) {
  // cursor played count
  if (cursor <= 0) return null;
  const idx = cursor - 1;
  const legIndex = idx < 30 ? 0 : 1;
  const orderIndex = idx % 30;
  return { legIndex, orderIndex, result: log.legs[legIndex].results[orderIndex] };
}

function currentCapacities(log, cursor) {
  if (cursor <= 0) return [START_CAPACITY, START_CAPACITY];
  const info = stepInfo(log, cursor);
  return info.result.capacityAfter;
}
function currentScores(log, cursor) {
  if (cursor <= 0) return [0, 0];
  const info = stepInfo(log, cursor);
  return info.result.scoreAfter;
}

// ---- Arena ----
function renderArena() {
  if (!currentDuel) return;
  const log = currentDuel;
  const cursor = arenaCursor;
  // bot panels
  const nameA = log.botA, nameB = log.botB;
  $('#arena-nameA').textContent = nameA;
  $('#arena-nameB').textContent = nameB;
  const strat = { Sprint:'Bids just above cost, skips large orders', Marge:'High margin on small orders only', Taktik:'Capacity-aware margin, rarely passes winnable', 'Zufall-fix':'Seeded random margin above cost', 'Taktik v1':'Original Taktik', 'Taktik v2':'Tuned Taktik', 'Sprint v1':'Original Sprint', 'Sprint v2':'Tuned Sprint' };
  $('#arena-strategyA').textContent = strat[nameA] || '';
  $('#arena-strategyB').textContent = strat[nameB] || '';
  const caps = currentCapacities(log, cursor);
  const scores = currentScores(log, cursor);
  $('#arena-scoreA').textContent = scores[0];
  $('#arena-scoreB').textContent = scores[1];
  $('#arena-capA').style.width = (caps[0] / START_CAPACITY * 100) + '%';
  $('#arena-capB').style.width = (caps[1] / START_CAPACITY * 100) + '%';
  $('#arena-capTextA').textContent = caps[0] + '/' + START_CAPACITY;
  $('#arena-capTextB').textContent = caps[1] + '/' + START_CAPACITY;
  $('#arena-seed').textContent = 'Seed: ' + log.seed;
  $('#arena-hash').textContent = 'SEED ' + log.seed + ' · LOG #' + log.hash;
  // current order
  let displayIdx = cursor > 0 ? cursor - 1 : 0;
  const legIndex = displayIdx < 30 ? 0 : 1;
  const orderIndex = displayIdx % 30;
  const order = log.orders[orderIndex];
  const played = cursor > displayIdx; // result available if cursor > displayIdx
  const res = cursor > 0 && (cursor - 1 === displayIdx) ? stepInfo(log, cursor).result : null;
  $('#arena-orderSize').textContent = 'Order size ' + order.size + ' unit' + (order.size > 1 ? 's' : '');
  $('#arena-ceiling').textContent = 'Price ceiling ' + order.ceiling;
  $('#arena-cost').textContent = 'Cost ' + (COST_PER_UNIT * order.size) + ' (3x' + order.size + ')';
  $('#arena-leg').textContent = 'Leg ' + (legIndex + 1) + ' · Order ' + (orderIndex + 1) + '/30';
  if (res) {
    $('#arena-bidA').textContent = res.bids[0] === null ? 'pass' : res.bids[0];
    $('#arena-bidB').textContent = res.bids[1] === null ? 'pass' : res.bids[1];
    const wb = res.winner;
    const bn = $('#arena-winner');
    if (wb === 0) { bn.textContent = 'Winner: Seat A (' + nameA + ')'; bn.className = 'winnerbanner A'; }
    else if (wb === 1) { bn.textContent = 'Winner: Seat B (' + nameB + ')'; bn.className = 'winnerbanner B'; }
    else { bn.textContent = 'No winner'; bn.className = 'winnerbanner none'; }
    if (res.tieBreak) bn.textContent += ' (tie-break)';
  } else {
    $('#arena-bidA').textContent = '—';
    $('#arena-bidB').textContent = '—';
    const bn = $('#arena-winner');
    bn.textContent = 'Not played yet';
    bn.className = 'winnerbanner none';
  }
  // strips
  for (let leg = 0; leg < 2; leg++) {
    const strip = $('#arena-strip' + (leg + 1));
    strip.innerHTML = '';
    for (let i = 0; i < 30; i++) {
      const global = leg * 30 + i;
      const chip = document.createElement('div');
      chip.className = 'chip';
      if (global < cursor) {
        const r = log.legs[leg].results[i];
        if (r.winner === 0) chip.classList.add('A');
        else if (r.winner === 1) chip.classList.add('B');
        else chip.classList.add('none');
      }
      if (global === displayIdx && cursor > 0) chip.classList.add('cur');
      strip.appendChild(chip);
    }
  }
  // running vs final
  const isEnd = (cursor === 60);
  $('#arena-totalA').textContent = isEnd ? log.totals[0] : scores[0];
  $('#arena-totalB').textContent = isEnd ? log.totals[1] : scores[1];
  if (isEnd) {
    $('#arena-finalWinner').textContent = log.winner === 'draw' ? 'Draw' : (log.winner + ' wins duel');
  } else {
    $('#arena-finalWinner').textContent = 'In progress — Leg ' + (legIndex + 1);
  }
  // orders won this leg
  const legIdx = legIndex;
  const playedInLeg = legIdx === 0 ? Math.min(cursor, 30) : Math.max(0, cursor - 30);
  let wonA = 0, wonB = 0;
  for (let i = 0; i < playedInLeg; i++) {
    const w = log.legs[legIdx].results[i].winner;
    if (w === 0) wonA++; else if (w === 1) wonB++;
  }
  $('#arena-wonA').textContent = wonA;
  $('#arena-wonB').textContent = wonB;
}

function startArenaDuel() {
  const botAName = $('#arena-botA').value;
  const botBName = $('#arena-botB').value;
  const seed = parseInt($('#arena-seedInput').value, 10) || DEFAULT_SEED;
  const botA = getBot(botAName);
  const botB = getBot(botBName);
  currentDuel = runSealedBidDuel(botA, botB, seed);
  arenaCursor = 0;
  arenaPlaying = false;
  if (arenaTimer) { clearInterval(arenaTimer); arenaTimer = null; }
  renderArena();
}

function arenaStepForward() {
  if (!currentDuel) return;
  if (arenaCursor < 60) { arenaCursor++; renderArena(); }
}
function arenaStepBack() {
  if (!currentDuel) return;
  if (arenaCursor > 0) { arenaCursor--; renderArena(); }
}
function arenaRestart() {
  if (!currentDuel) return;
  arenaCursor = 0; arenaPlaying = false;
  if (arenaTimer) { clearInterval(arenaTimer); arenaTimer = null; }
  renderArena();
}
function arenaPlay() {
  if (!currentDuel) return;
  if (arenaPlaying) {
    arenaPlaying = false;
    if (arenaTimer) { clearInterval(arenaTimer); arenaTimer = null; }
    $('#arena-playBtn').textContent = 'Play';
    return;
  }
  arenaPlaying = true;
  $('#arena-playBtn').textContent = 'Pause';
  arenaTimer = setInterval(() => {
    if (arenaCursor >= 60) { arenaPlaying = false; clearInterval(arenaTimer); arenaTimer = null; $('#arena-playBtn').textContent = 'Play'; return; }
    arenaCursor++;
    renderArena();
  }, 350);
}

// ---- Replay ----
function openReplay(log) {
  replayLog = log;
  replayPos = 0;
  renderReplay();
  showTab('replay');
}
function renderReplay() {
  if (!replayLog) return;
  const log = replayLog;
  const idx = replayPos;
  const legIndex = idx < 30 ? 0 : 1;
  const orderIndex = idx % 30;
  const res = log.legs[legIndex].results[orderIndex];
  const order = log.orders[orderIndex];
  $('#replay-seed').textContent = 'SEED ' + log.seed;
  $('#replay-hash').textContent = 'LOG #' + log.hash;
  $('#replay-pos').textContent = (idx + 1) + ' / 60';
  $('#replay-slider').value = idx;
  $('#replay-orderSize').textContent = 'Order size ' + order.size + ' unit' + (order.size > 1 ? 's' : '');
  $('#replay-ceiling').textContent = 'Price ceiling ' + order.ceiling;
  $('#replay-cost').textContent = 'Cost ' + (COST_PER_UNIT * order.size) + ' (3x' + order.size + ')';
  $('#replay-leg').textContent = 'Leg ' + (legIndex + 1) + ' · Order ' + (orderIndex + 1);
  $('#replay-bidA').textContent = res.bids[0] === null ? 'pass' : res.bids[0];
  $('#replay-bidB').textContent = res.bids[1] === null ? 'pass' : res.bids[1];
  function validityLabel(bid, resValid, ctx) {
    if (bid === null || bid === undefined) return 'no bid';
    if (resValid) return 'valid';
    const v = validateBid(bid, ctx);
    return 'invalid: ' + (v.reason || 'rule broken');
  }
  const ctxA = { orderSize: order.size, priceCeiling: order.ceiling, myCapacity: res.capacityAfter[0] + (res.winner === 0 ? order.size : 0), costPerUnit: COST_PER_UNIT };
  // capacity before for A: if winner A spent, add back
  const capBeforeA = res.capacityAfter[0] + (res.winner === 0 ? order.size : 0);
  const capBeforeB = res.capacityAfter[1] + (res.winner === 1 ? order.size : 0);
  $('#replay-validA').textContent = validityLabel(res.bids[0], res.valid[0], { orderSize: order.size, priceCeiling: order.ceiling, myCapacity: capBeforeA, costPerUnit: COST_PER_UNIT });
  $('#replay-validB').textContent = validityLabel(res.bids[1], res.valid[1], { orderSize: order.size, priceCeiling: order.ceiling, myCapacity: capBeforeB, costPerUnit: COST_PER_UNIT });
  let wtxt;
  if (res.winner === 0) wtxt = 'Seat A wins' + (res.tieBreak ? ' (tie-break: Seat A priority)' : '');
  else if (res.winner === 1) wtxt = 'Seat B wins';
  else wtxt = 'No valid bid — nobody';
  $('#replay-winner').textContent = wtxt;
  $('#replay-capA').textContent = res.capacityAfter[0];
  $('#replay-capB').textContent = res.capacityAfter[1];
  $('#replay-scoreA').textContent = res.scoreAfter[0];
  $('#replay-scoreB').textContent = res.scoreAfter[1];
  // why panel
  const why = $('#replay-why');
  const nameA = log.botA, nameB = log.botB;
  let html = '';
  html += '<div class="row"><span class="label">Seat A (' + nameA + ') bid</span><span>' + (res.bids[0] === null ? 'pass (no bid)' : res.bids[0]) + '</span></div>';
  html += '<div class="row"><span class="label">Seat B (' + nameB + ') bid</span><span>' + (res.bids[1] === null ? 'pass (no bid)' : res.bids[1]) + '</span></div>';
  const cost = COST_PER_UNIT * order.size;
  html += '<div class="row"><span class="label">Cost</span><span>' + cost + ' (3×' + order.size + ')</span></div>';
  html += '<div class="row"><span class="label">Ceiling</span><span>' + order.ceiling + '</span></div>';
  if (res.tieBreak) html += '<div class="row"><span class="label">Tie-break</span><span>Equal bids → Seat A priority</span></div>';
  if (res.winner === null) html += '<div class="row"><span class="label">Outcome</span><span>No valid bid → order unassigned</span></div>';
  else {
    const wbid = res.winner === 0 ? res.bids[0] : res.bids[1];
    html += '<div class="row"><span class="label">Winner profit</span><span>' + (wbid - cost) + ' (' + wbid + ' - ' + cost + ')</span></div>';
  }
  const prevRes = (idx % 30 === 0) ? null : log.legs[legIndex].results[(idx % 30) - 1];
  const capBefore = prevRes ? prevRes.capacityAfter : [START_CAPACITY, START_CAPACITY];
  const scoreBefore = prevRes ? prevRes.scoreAfter : [0, 0];
  html += '<div class="row"><span class="label">Capacity before</span><span>A ' + capBefore[0] + ' · B ' + capBefore[1] + '</span></div>';
  html += '<div class="row"><span class="label">Capacity after</span><span>A ' + res.capacityAfter[0] + ' · B ' + res.capacityAfter[1] + '</span></div>';
  html += '<div class="row"><span class="label">Score before</span><span>A ' + scoreBefore[0] + ' · B ' + scoreBefore[1] + '</span></div>';
  html += '<div class="row"><span class="label">Score after</span><span>A ' + res.scoreAfter[0] + ' · B ' + res.scoreAfter[1] + '</span></div>';
  html += '<div class="row"><span class="label">Rules</span><span>Lowest valid bid wins · Seat A tie priority · profit = bid - cost</span></div>';
  why.innerHTML = html;
}

function replayPrev() { if (replayLog && replayPos > 0) { replayPos--; renderReplay(); } }
function replayNext() { if (replayLog && replayPos < 59) { replayPos++; renderReplay(); } }

function openReplayFromInputs() {
  const botAName = $('#replay-botA').value;
  const botBName = $('#replay-botB').value;
  const seed = parseInt($('#replay-seedInput').value, 10) || DEFAULT_SEED;
  const log = runSealedBidDuel(getBot(botAName), getBot(botBName), seed);
  openReplay(log);
}

// ---- Leaderboard ----
let leaderboardRunning = false;
function runLeaderboard() {
  if (leaderboardRunning) return;
  leaderboardRunning = true;
  const seeds = LEADERBOARD_SEEDS;
  const bots = LEADERBOARD_BOTS;
  // stats
  const stats = {};
  for (const b of bots) stats[b] = { name: b, w: 0, d: 0, l: 0, pts: 0, score: 0, games: 0 };
  for (const seed of seeds) {
    for (let i = 0; i < bots.length; i++) {
      for (let j = 0; j < bots.length; j++) {
        if (i === j) continue;
        // both seat orders: run (i,j) and (j,i)? We run (i,j) only; duel itself swaps seats.
        // But spec says both seat orders: run both orientations.
        for (const [a, b] of [[i, j]]) {
          const log = runSealedBidDuel(getBot(bots[a]), getBot(bots[b]), seed);
          const sA = log.totals[0], sB = log.totals[1];
          const botAName = bots[a], botBName = bots[b];
          stats[botAName].score += sA; stats[botAName].games++;
          stats[botBName].score += sB; stats[botBName].games++;
          if (sA > sB) { stats[botAName].w++; stats[botAName].pts += 3; stats[botBName].l++; }
          else if (sB > sA) { stats[botBName].w++; stats[botBName].pts += 3; stats[botAName].l++; }
          else { stats[botAName].d++; stats[botBName].d++; stats[botAName].pts += 1; stats[botBName].pts += 1; }
        }
      }
    }
  }
  // Also run reverse orientation for "both seat orders"
  for (const seed of seeds) {
    for (let i = 0; i < bots.length; i++) {
      for (let j = i + 1; j < bots.length; j++) {
        const log = runSealedBidDuel(getBot(bots[j]), getBot(bots[i]), seed);
        const sA = log.totals[0], sB = log.totals[1];
        // bot j is seat-A-role here
        stats[bots[j]].score += sA; stats[bots[j]].games++;
        stats[bots[i]].score += sB; stats[bots[i]].games++;
        if (sA > sB) { stats[bots[j]].w++; stats[bots[j]].pts += 3; stats[bots[i]].l++; }
        else if (sB > sA) { stats[bots[i]].w++; stats[bots[i]].pts += 3; stats[bots[j]].l++; }
        else { stats[bots[j]].d++; stats[bots[i]].d++; stats[bots[j]].pts += 1; stats[bots[i]].pts += 1; }
      }
    }
  }
  const strat = { Sprint:'Bids just above cost, skips large orders', Marge:'High margin on size-1 orders', Taktik:'Adaptive capacity-aware bids', 'Zufall-fix':'Seeded random margin' };
  const rows = bots.map((b) => stats[b]);
  rows.sort((a, b) => b.pts - a.pts || b.score - a.score);
  const maxPts = Math.max(1, ...rows.map((r) => r.pts));
  const tbody = $('#lb-body');
  tbody.innerHTML = '';
  rows.forEach((r, idx) => {
    const tr = document.createElement('tr');
    tr.style.height = '48px';
    const barW = Math.round((r.pts / maxPts) * 160);
    tr.innerHTML = '<td>' + (idx + 1) + '</td><td>' + r.name + '</td><td style="font-size:14px;color:var(--muted);">' + (strat[r.name] || '') + '</td><td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l + '</td><td>' + r.pts + '</td><td>' + (r.games ? (r.score / r.games).toFixed(1) : '0') + '</td><td><div style="height:12px;width:' + barW + 'px;background:linear-gradient(90deg,var(--cyan),var(--magenta));border-radius:4px;"></div></td>';
    tbody.appendChild(tr);
  });
  $('#lb-seeds').textContent = 'Seeds: ' + seeds.join(', ');
  leaderboardRunning = false;
}

// ---- Compare ----
function runCompare() {
  const vX = $('#cmp-x').value;
  const vY = $('#cmp-y').value;
  const opps = COMPARE_OPPONENTS;
  const seeds = COMPARE_SEEDS;
  const botX = getBot(vX), botY = getBot(vY);
  let totalDiff = 0;
  const perOpp = [];
  const changed = [];
  for (const oppName of opps) {
    const opp = getBot(oppName);
    let diffOpp = 0, scoreXOpp = 0, scoreYOpp = 0;
    for (const seed of seeds) {
      const logX = runSealedBidDuel(botX, opp, seed);
      const logY = runSealedBidDuel(botY, opp, seed);
      const scoreX = logX.totals[0];
      const scoreY = logY.totals[0];
      scoreXOpp += scoreX; scoreYOpp += scoreY;
      diffOpp += (scoreY - scoreX);
      totalDiff += (scoreY - scoreX);
      for (let leg = 0; leg < 2; leg++) {
        for (let i = 0; i < 30; i++) {
          const rx = logX.legs[leg].results[i];
          const ry = logY.legs[leg].results[i];
          if (rx.winner !== ry.winner) {
            const wX = rx.winner === null ? 'no winner' : (rx.winner === 0 ? vX : oppName);
            const wY = ry.winner === null ? 'no winner' : (ry.winner === 0 ? vY : oppName);
            const bidX = rx.bids[0] === null ? 'pass' : rx.bids[0];
            const bidY = ry.bids[0] === null ? 'pass' : ry.bids[0];
            changed.push({
              seed, leg: leg + 1, order: i + 1,
              desc: 'vs ' + oppName + ': ' + wX + ' -> ' + wY + ' (bid ' + bidX + ' -> ' + bidY + ')',
            });
          }
        }
      }
    }
    perOpp.push({ opp: oppName, x: scoreXOpp, y: scoreYOpp, diff: diffOpp });
  }
  const tbody = $('#cmp-body');
  tbody.innerHTML = '';
  for (const p of perOpp) {
    const tr = document.createElement('tr');
    const cls = p.diff > 0 ? 'seatA' : (p.diff < 0 ? 'seatB' : '');
    tr.innerHTML = '<td>' + p.opp + '</td><td>' + p.x + '</td><td>' + p.y + '</td><td class="' + cls + '">' + (p.diff >= 0 ? '+' : '') + p.diff + '</td>';
    tbody.appendChild(tr);
  }
  $('#cmp-total').textContent = 'Total diff (Y - X): ' + (totalDiff >= 0 ? '+' : '') + totalDiff;
  const cl = $('#cmp-changed');
  cl.innerHTML = '';
  if (changed.length === 0) cl.innerHTML = '<div>No changed winners.</div>';
  else {
    const shown = changed.slice(0, 10);
    for (const c of shown) {
      const d = document.createElement('div');
      d.textContent = 'seed ' + c.seed + ' · leg ' + c.leg + ' · order ' + c.order + ' ' + c.desc;
      cl.appendChild(d);
    }
    if (changed.length > 10) {
      const d = document.createElement('div');
      d.textContent = '+' + (changed.length - 10) + ' more changed orders';
      cl.appendChild(d);
    }
  }
}

// ---- Tabs ----
function showTab(name) {
  currentTab = name;
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  if (name === 'leaderboard') runLeaderboard();
  if (name === 'compare') { /* ready */ }
  if (name === 'developer') { $('#dev-doc').textContent = BOT_INTERFACE_DOC; $('#dev-example').textContent = EXAMPLE_BOT_CODE; }
}

// ---- Init ----
function init() {
  // tabs
  $$('.tab').forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));
  // arena selects
  botSelectOptions($('#arena-botA'), BOT_LIST.concat(VERSION_LIST));
  botSelectOptions($('#arena-botB'), BOT_LIST.concat(VERSION_LIST));
  $('#arena-botA').value = 'Taktik';
  $('#arena-botB').value = 'Sprint';
  $('#arena-seedInput').value = DEFAULT_SEED;
  $('#arena-startBtn').addEventListener('click', startArenaDuel);
  $('#arena-playBtn').addEventListener('click', arenaPlay);
  $('#arena-stepFwd').addEventListener('click', arenaStepForward);
  $('#arena-stepBack').addEventListener('click', arenaStepBack);
  $('#arena-restart').addEventListener('click', arenaRestart);
  // replay
  botSelectOptions($('#replay-botA'), BOT_LIST.concat(VERSION_LIST));
  botSelectOptions($('#replay-botB'), BOT_LIST.concat(VERSION_LIST));
  $('#replay-botA').value = 'Taktik';
  $('#replay-botB').value = 'Sprint';
  $('#replay-seedInput').value = DEFAULT_SEED;
  $('#replay-openBtn').addEventListener('click', openReplayFromInputs);
  $('#replay-prev').addEventListener('click', replayPrev);
  $('#replay-next').addEventListener('click', replayNext);
  $('#replay-slider').addEventListener('input', (e) => { replayPos = parseInt(e.target.value, 10); renderReplay(); });
  // leaderboard
  $('#lb-run').addEventListener('click', runLeaderboard);
  // compare
  botSelectOptions($('#cmp-x'), VERSION_LIST);
  botSelectOptions($('#cmp-y'), VERSION_LIST);
  $('#cmp-x').value = 'Taktik v1';
  $('#cmp-y').value = 'Taktik v2';
  $('#cmp-run').addEventListener('click', runCompare);
  // developer
  $('#dev-export').addEventListener('click', () => {
    const log = currentDuel || runSealedBidDuel(getBot('Taktik'), getBot('Sprint'), DEFAULT_SEED);
    downloadDuelLog(log);
  });
  $('#dev-copy').addEventListener('click', () => {
    const log = currentDuel || runSealedBidDuel(getBot('Taktik'), getBot('Sprint'), DEFAULT_SEED);
    copyDuelLog(log).then(() => alert('Copied')).catch(() => {});
  });
  $('#dev-importBtn').addEventListener('click', () => {
    const text = $('#dev-importText').value;
    try {
      const log = importDuelLogJson(text);
      openReplay(log);
    } catch (e) { alert('Import failed: ' + e.message); }
  });
  $('#dev-importFile').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => { $('#dev-importText').value = r.result; };
    r.readAsText(f);
  });

  // shot params
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  const seedParam = params.get('seed');
  if (seedParam) {
    $('#arena-seedInput').value = seedParam;
    $('#replay-seedInput').value = seedParam;
  }
  // default load arena duel
  startArenaDuel();

  // handle shot deep links with rich state
  if (shot === 'arena') {
    showTab('arena');
    // mid-duel step (around order 16-20 of leg 1) where both bots bid
    let target = 17;
    for (let c = 16; c <= 20; c++) {
      const info = stepInfo(currentDuel, c);
      if (!info) continue;
      const r = info.result;
      if (r.valid[0] && r.valid[1] && r.capacityAfter[0] > 0 && r.capacityAfter[1] > 0) { target = c; break; }
    }
    arenaCursor = target;
    renderArena();
  } else if (shot === 'replay') {
    // open replay and step to interesting order
    openReplayFromInputs();
    // find tie-break or no-valid-bid
    let target = 0;
    outer: for (let i = 0; i < 60; i++) {
      const leg = i < 30 ? 0 : 1;
      const oi = i % 30;
      const r = replayLog.legs[leg].results[oi];
      if (r.tieBreak || r.winner === null) { target = i; break outer; }
    }
    replayPos = target;
    renderReplay();
  } else if (shot === 'leaderboard') {
    showTab('leaderboard');
  } else if (shot === 'compare') {
    showTab('compare');
    runCompare();
  } else {
    showTab('arena');
  }
}

document.addEventListener('DOMContentLoaded', init);
export { init };
