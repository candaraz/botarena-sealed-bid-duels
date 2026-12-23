import { mulberry32 } from './duel-engine.js';

const COST = 3;

// ---- Version 1 (original) bots ----
function sprintV1(state) {
  const cost = COST * state.orderSize;
  if (state.orderSize > state.myCapacity) return null;
  const bid = cost + 1;
  if (bid > state.priceCeiling) return null;
  return bid;
}

function taktikV1(state) {
  const cost = COST * state.orderSize;
  if (state.orderSize > state.myCapacity) return null;
  const margin = state.priceCeiling - cost;
  const ordersLeft = state.ordersLeft;
  if (ordersLeft > 15 && margin < 4) return null;
  let bid;
  if (ordersLeft <= 10) bid = cost + 1;
  else if (ordersLeft <= 20) bid = cost + 2;
  else bid = cost + 3;
  if (bid > state.priceCeiling) return null;
  const avgNeed = ordersLeft * 2.5;
  if (state.myCapacity < avgNeed * 0.5 && margin < 6) return null;
  return bid;
}

function taktikV2(state) {
  const cost = COST * state.orderSize;
  if (state.orderSize > state.myCapacity) return null;
  const margin = state.priceCeiling - cost;
  if (margin < 3) return null;
  const ordersLeft = state.ordersLeft;
  const avgNeed = ordersLeft * 2.5;
  if (state.myCapacity < avgNeed * 0.5 && margin < 6) return null;
  const bid = cost + 3;
  if (bid > state.priceCeiling) return null;
  return bid;
}

// ---- Version 2 (tuned) bots ----
function sprint(state) {
  const cost = COST * state.orderSize;
  if (state.orderSize > state.myCapacity) return null;
  const margin = state.priceCeiling - cost;
  if (margin < 2) return null;
  // conserve capacity: skip large orders unless early and abundant
  if (state.orderSize >= 4) {
    if (state.ordersLeft < 20) return null;
    if (state.myCapacity < 16) return null;
  }
  const bid = cost + 1;
  if (bid > state.priceCeiling) return null;
  return bid;
}

function marge(state) {
  const cost = COST * state.orderSize;
  if (state.orderSize > state.myCapacity) return null;
  // only size-1 orders
  if (state.orderSize !== 1) return null;
  const margin = state.priceCeiling - cost;
  if (margin < 8) return null;
  return state.priceCeiling - 2;
}

function taktik(state) {
  const cost = COST * state.orderSize;
  if (state.orderSize > state.myCapacity) return null;
  const margin = state.priceCeiling - cost;
  const ordersLeft = state.ordersLeft;
  if (ordersLeft > 15 && margin < 4) return null;
  let bid;
  if (ordersLeft <= 10) bid = cost + 1;
  else if (ordersLeft <= 20) bid = cost + 2;
  else bid = cost + 3;
  if (bid > state.priceCeiling) return null;
  const avgNeed = ordersLeft * 2.5;
  if (state.myCapacity < avgNeed * 0.5 && margin < 6) return null;
  return bid;
}

function zufallFix(state) {
  const cost = COST * state.orderSize;
  if (state.orderSize > state.myCapacity) return null;
  const rng = mulberry32((state.seed >>> 0) + state.orderIndex * 7919 + state.leg * 100003 + state.seat * 97);
  const margin = state.priceCeiling - cost;
  if (margin <= 0) return null;
  if (rng() < 0.55) return null;
  const bid = cost + 3 + Math.floor(rng() * Math.max(0, margin - 3));
  if (bid > state.priceCeiling) return state.priceCeiling;
  if (bid <= cost) return null;
  return bid;
}

function sprintV2(state) { return sprint(state); }


function make(name, fn) { return { name, play: fn, fn: fn }; }

export const BOTS = {
  Sprint: make('Sprint', sprint),
  Marge: make('Marge', marge),
  Taktik: make('Taktik', taktik),
  'Zufall-fix': make('Zufall-fix', zufallFix),
};

export const BOT_VERSIONS = {
  'Taktik v1': make('Taktik v1', taktikV1),
  'Taktik v2': make('Taktik v2', taktikV2),
  'Sprint v1': make('Sprint v1', sprintV1),
  'Sprint v2': make('Sprint v2', sprintV2),
};

export const ALL_BOTS = { ...BOTS };
export const VERSION_BOTS = BOT_VERSIONS;
export const BOT_LIST = Object.keys(BOTS);
export const VERSION_LIST = Object.keys(BOT_VERSIONS);
export function getBot(name) { return BOTS[name] || BOT_VERSIONS[name] || null; }
export const LEADERBOARD_BOTS = ['Sprint', 'Marge', 'Taktik', 'Zufall-fix'];
export const COMPARE_OPPONENTS = ['Sprint', 'Marge', 'Taktik'];
export const COMPARE_SEEDS = [20261223, 1001, 42];
export const LEADERBOARD_SEEDS = [20261223, 1001, 42, 7, 99];
export const DEFAULT_SEED = 20261223;
