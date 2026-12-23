// Bot interface contract for BotArena.
// A bot is a JavaScript function receiving the visible state and returning an integer bid or null to pass.

export const COST_PER_UNIT = 3;

export const BOT_INTERFACE_DOC = `A bot is a JavaScript function:
  function myBot(state) { return bidOrPass; }

The state object has these fields:
  orderIndex        - 0-based index of the current order (0..29)
  ordersLeft        - number of orders remaining including this one
  orderSize         - capacity units needed (1..5)
  priceCeiling      - max bid allowed (8..28)
  costPerUnit       - 3
  myCapacity        - your remaining capacity
  opponentCapacity  - opponent's remaining capacity
  myScore           - your running score
  opponentScore     - opponent's running score
  seat              - 0 (Seat A) or 1 (Seat B)
  leg               - 1 or 2
  seed              - duel seed

Return an integer bid or null to pass.

A bid is valid only if:
  - it is an integer
  - strictly above cost (costPerUnit * orderSize)
  - not above the price ceiling
  - you have enough remaining capacity (orderSize <= myCapacity)`;

export const EXAMPLE_BOT_CODE = `function exampleBot(state) {
  const cost = state.costPerUnit * state.orderSize;
  if (state.orderSize > state.myCapacity) return null;   // not enough capacity
  const bid = cost + 1;                                   // just above cost
  if (bid > state.priceCeiling) return null;              // not profitable
  return bid;
}`;

export function validateBid(bid, ctx) {
  const { orderSize, priceCeiling, myCapacity, costPerUnit } = ctx;
  if (bid === null || bid === undefined) {
    return { valid: true, pass: true, reason: 'pass' };
  }
  if (typeof bid !== 'number' || !Number.isInteger(bid)) {
    return { valid: false, pass: false, reason: 'not an integer' };
  }
  const cost = costPerUnit * orderSize;
  if (bid <= cost) return { valid: false, pass: false, reason: 'not above cost' };
  if (bid > priceCeiling) return { valid: false, pass: false, reason: 'above ceiling' };
  if (orderSize > myCapacity) return { valid: false, pass: false, reason: 'not enough capacity' };
  return { valid: true, pass: false, reason: 'valid' };
}

export function makeBot(name, fn) {
  const f = typeof fn === 'function' ? fn : () => null;
  return { name, play: f, fn: f };
}
