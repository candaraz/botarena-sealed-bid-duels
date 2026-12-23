// Duel engine for BotArena.
// Exports: mulberry32, generateOrders, validateBid, runSealedBidDuel, computeLogHash,
//          makeDuelLog, canonicalizeLog, DEFAULT_SEEDS, etc.

export const COST_PER_UNIT = 3;
export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;

export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateOrders(seed) {
  const rng = mulberry32(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const ceiling = 8 + Math.floor(rng() * 21);
    orders.push({ index: i, size, ceiling });
  }
  return orders;
}

export function validateBid(bid, ctx) {
  // ctx: { orderSize, priceCeiling, myCapacity, costPerUnit }
  const { orderSize, priceCeiling, myCapacity, costPerUnit } = ctx;
  if (bid === null || bid === undefined) return { valid: true, pass: true };
  if (typeof bid !== 'number' || !Number.isInteger(bid)) return { valid: false, pass: false };
  const cost = costPerUnit * orderSize;
  if (bid <= cost) return { valid: false, pass: false };
  if (bid > priceCeiling) return { valid: false, pass: false };
  if (orderSize > myCapacity) return { valid: false, pass: false };
  return { valid: true, pass: false };
}

export function fnv1a32(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function canonicalizeLog(log) {
  // Fixed key order via explicit construction
  const legs = log.legs.map((leg) => ({
    leg: leg.leg,
    seatA: leg.seatA,
    seatB: leg.seatB,
    results: leg.results.map((r) => ({
      orderIndex: r.orderIndex,
      orderSize: r.orderSize,
      priceCeiling: r.priceCeiling,
      bids: r.bids,
      valid: r.valid,
      winner: r.winner,
      tieBreak: r.tieBreak,
      capacityAfter: r.capacityAfter,
      scoreAfter: r.scoreAfter,
    })),
    totalA: leg.totalA,
    totalB: leg.totalB,
  }));
  const obj = {
    seed: log.seed,
    botA: log.botA,
    botB: log.botB,
    orders: log.orders,
    legs,
    totals: log.totals,
    winner: log.winner,
  };
  return JSON.stringify(obj);
}

export function computeLogHash(log) {
  return fnv1a32(canonicalizeLog(log));
}

// botA/botB are bot objects { name, fn } or names? We accept {name, play} or function with .name.
function botName(b) {
  if (typeof b === 'string') return b;
  if (b && typeof b.name === 'string') return b.name;
  return String(b);
}
function botFn(b) {
  if (typeof b === 'function') return b;
  return b.play || b.fn || b;
}

export function runSealedBidDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const nameA = botName(botA);
  const nameB = botName(botB);
  const fnA = botFn(botA);
  const fnB = botFn(botB);

  const legs = [];
  // leg 0: A seat0, B seat1. leg 1: B seat0, A seat1.
  const legSpecs = [
    { leg: 1, seatA: nameA, seatB: nameB, fnSeat0: fnA, fnSeat1: fnB, nameSeat0: nameA, nameSeat1: nameB, mapScoreA: 0, mapScoreB: 1 },
    { leg: 2, seatA: nameB, seatB: nameA, fnSeat0: fnB, fnSeat1: fnA, nameSeat0: nameB, nameSeat1: nameA, mapScoreA: 1, mapScoreB: 0 },
  ];

  const legTotals = [0, 0]; // legTotals[legIndex] = [score seat0?, ...] we'll track per leg scoreA/seat0
  // We need duel total score for botA and botB across both legs.
  let totalA = 0;
  let totalB = 0;

  for (const spec of legSpecs) {
    const capacity = [START_CAPACITY, START_CAPACITY];
    const score = [0, 0];
    const results = [];
    for (let i = 0; i < orders.length; i++) {
      const order = orders[i];
      const ordersLeft = orders.length - i;
      // state for seat0
      const state0 = {
        orderIndex: i,
        ordersLeft,
        orderSize: order.size,
        priceCeiling: order.ceiling,
        costPerUnit: COST_PER_UNIT,
        myCapacity: capacity[0],
        opponentCapacity: capacity[1],
        myScore: score[0],
        opponentScore: score[1],
        seat: 0,
        leg: spec.leg,
        seed,
      };
      const state1 = {
        orderIndex: i,
        ordersLeft,
        orderSize: order.size,
        priceCeiling: order.ceiling,
        costPerUnit: COST_PER_UNIT,
        myCapacity: capacity[1],
        opponentCapacity: capacity[0],
        myScore: score[1],
        opponentScore: score[0],
        seat: 1,
        leg: spec.leg,
        seed,
      };
      let raw0, raw1;
      try { raw0 = spec.fnSeat0(state0); } catch (e) { raw0 = null; }
      try { raw1 = spec.fnSeat1(state1); } catch (e) { raw1 = null; }

      const v0 = validateBid(raw0, { orderSize: order.size, priceCeiling: order.ceiling, myCapacity: capacity[0], costPerUnit: COST_PER_UNIT });
      const v1 = validateBid(raw1, { orderSize: order.size, priceCeiling: order.ceiling, myCapacity: capacity[1], costPerUnit: COST_PER_UNIT });

      const valid0 = v0.valid && !v0.pass; // valid bid (not pass)
      // careful: validateBid returns valid:true for pass. We need distinguish.
      // Redefine: a pass (null) is "no bid" not a valid competing bid.
      const isPass0 = (raw0 === null || raw0 === undefined);
      const isPass1 = (raw1 === null || raw1 === undefined);
      const bidValid0 = !isPass0 && v0.valid;
      const bidValid1 = !isPass1 && v1.valid;

      // Determine winner among valid bids
      let winner = null; // seat index
      let tieBreak = false;
      if (bidValid0 || bidValid1) {
        if (bidValid0 && bidValid1) {
          if (raw0 < raw1) winner = 0;
          else if (raw1 < raw0) winner = 1;
          else { winner = 0; tieBreak = true; }
        } else if (bidValid0) {
          winner = 0;
        } else {
          winner = 1;
        }
      }

      // Apply winner
      if (winner !== null) {
        const wbid = winner === 0 ? raw0 : raw1;
        const size = order.size;
        capacity[winner] -= size;
        score[winner] += (wbid - COST_PER_UNIT * size);
      }

      const result = {
        orderIndex: i,
        orderSize: order.size,
        priceCeiling: order.ceiling,
        bids: [raw0 === undefined ? null : raw0, raw1 === undefined ? null : raw1],
        valid: [bidValid0, bidValid1],
        winner,
        tieBreak,
        capacityAfter: [capacity[0], capacity[1]],
        scoreAfter: [score[0], score[1]],
      };
      results.push(result);
    }

    const legTotalSeat0 = score[0];
    const legTotalSeat1 = score[1];
    // Map to botA/botB totals
    if (spec.mapScoreA === 0) {
      totalA += legTotalSeat0;
      totalB += legTotalSeat1;
    } else {
      totalA += legTotalSeat1;
      totalB += legTotalSeat0;
    }

    legs.push({
      leg: spec.leg,
      seatA: spec.seatA,
      seatB: spec.seatB,
      results,
      totalA: legTotalSeat0, // score of seat A in this leg
      totalB: legTotalSeat1, // score of seat B in this leg
    });
  }

  const totals = [totalA, totalB];
  let winner = null;
  if (totalA > totalB) winner = nameA;
  else if (totalB > totalA) winner = nameB;
  else winner = 'draw';

  const log = {
    seed,
    botA: nameA,
    botB: nameB,
    orders,
    legs,
    totals,
    winner,
  };
  log.hash = computeLogHash(log);
  return log;
}

export function makeBot(name, fn) {
  return { name, play: fn };
}
