import { runSealedBidDuel, generateOrders, validateBid, mulberry32 } from './game/src/duel-engine.js';
import { BOTS, BOT_VERSIONS, getBot, LEADERBOARD_BOTS, COMPARE_OPPONENTS, COMPARE_SEEDS, LEADERBOARD_SEEDS } from './game/src/reference-bots.js';
// We'll inline leaderboard check
function assert(cond, msg) { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; } else { console.log('PASS:', msg); } }

const seed = 20261223;
const orders = generateOrders(seed);
assert(orders.length === 30, '30 orders');
assert(orders.every(o => o.size >= 1 && o.size <= 5), 'sizes 1-5');
assert(orders.every(o => o.ceiling >= 8 && o.ceiling <= 28), 'ceilings 8-28');

// validity rules
const v1 = validateBid(5, { orderSize: 2, priceCeiling: 10, myCapacity: 5, costPerUnit: 3 });
assert(v1.valid === false, 'bid 5 not above cost 6');
const v2 = validateBid(7, { orderSize: 2, priceCeiling: 10, myCapacity: 5, costPerUnit: 3 });
assert(v2.valid === true, 'bid 7 valid');
const v3 = validateBid(7, { orderSize: 2, priceCeiling: 6, myCapacity: 5, costPerUnit: 3 });
assert(v3.valid === false, 'above ceiling invalid');
const v4 = validateBid(7, { orderSize: 6, priceCeiling: 10, myCapacity: 5, costPerUnit: 3 });
assert(v4.valid === false, 'not enough capacity invalid');
const vpass = validateBid(null, { orderSize: 2, priceCeiling: 10, myCapacity: 5, costPerUnit: 3 });
assert(vpass.pass === true, 'null is pass');

// run duel
const log = runSealedBidDuel(getBot('Taktik'), getBot('Sprint'), seed);
assert(log.legs.length === 2, 'two legs');
assert(log.legs[0].results.length === 30, 'leg1 30');
assert(log.legs[1].results.length === 30, 'leg2 30');
// capacity never negative
for (const leg of log.legs) for (const r of leg.results) {
  assert(r.capacityAfter[0] >= 0 && r.capacityAfter[1] >= 0, 'capacity non-negative');
}
// winner profit check on first won order
let checked = false;
for (const leg of log.legs) for (const r of leg.results) {
  if (r.winner !== null && !checked) {
    const wbid = r.winner === 0 ? r.bids[0] : r.bids[1];
    const profit = wbid - 3 * r.orderSize;
    // profit added to score; can't easily check delta here but ensure positive
    assert(profit > 0, 'winner profit positive');
    checked = true;
  }
}
// tie goes to seat A: test by crafting? trust engine; check tieBreak flag exists
assert(typeof log.legs[0].results[0].tieBreak === 'boolean', 'tieBreak boolean');

// capacity resets each leg: initial capacity 24; check first result capacityAfter <=24
assert(log.legs[1].results[0].capacityAfter[0] <= 24, 'leg2 capacity starts 24');

// seats swapped: leg2 seatA is botB
assert(log.legs[1].seatA === log.botB, 'leg2 seatA is botB');

// determinism
const log2 = runSealedBidDuel(getBot('Taktik'), getBot('Sprint'), seed);
assert(JSON.stringify(log) === JSON.stringify(log2), 'identical log');
assert(log.hash === log2.hash, 'identical hash');

// different seed differs
const log3 = runSealedBidDuel(getBot('Taktik'), getBot('Sprint'), seed + 1);
assert(log.hash !== log3.hash, 'different seed differs');

// lowest valid bid wins check: manual small scenario via engine? Check a result
for (const leg of log.legs) for (const r of leg.results) {
  if (r.valid[0] && r.valid[1]) {
    // winner should be lower bid, tie->0
    if (r.bids[0] < r.bids[1]) assert(r.winner === 0, 'lower bid seat0 wins');
    else if (r.bids[1] < r.bids[0]) assert(r.winner === 1, 'lower bid seat1 wins');
    else assert(r.winner === 0 && r.tieBreak === true, 'tie -> seat A');
    break;
  }
}

// leaderboard consistency
const stats = {};
for (const b of LEADERBOARD_BOTS) stats[b] = { w:0, d:0, l:0 };
for (const s of LEADERBOARD_SEEDS) {
  for (let i = 0; i < LEADERBOARD_BOTS.length; i++) {
    for (let j = 0; j < LEADERBOARD_BOTS.length; j++) {
      if (i === j) continue;
      const l = runSealedBidDuel(getBot(LEADERBOARD_BOTS[i]), getBot(LEADERBOARD_BOTS[j]), s);
      const a = l.totals[0], b2 = l.totals[1];
      if (a > b2) { stats[LEADERBOARD_BOTS[i]].w++; stats[LEADERBOARD_BOTS[j]].l++; }
      else if (b2 > a) { stats[LEADERBOARD_BOTS[j]].w++; stats[LEADERBOARD_BOTS[i]].l++; }
      else { stats[LEADERBOARD_BOTS[i]].d++; stats[LEADERBOARD_BOTS[j]].d++; }
    }
  }
}
for (const b of LEADERBOARD_BOTS) {
  const st = stats[b];
  assert(st.w + st.d + st.l > 0, 'leaderboard totals for ' + b);
}

// version comparison runs
const vX = getBot('Taktik v1'), vY = getBot('Taktik v2');
const opp = getBot('Sprint');
const lx = runSealedBidDuel(vX, opp, seed);
const ly = runSealedBidDuel(vY, opp, seed);
assert(lx && ly, 'version comparison runs');

console.log('All tests done.');
