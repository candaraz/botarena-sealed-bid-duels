# BotArena

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/candaraz/botarena-sealed-bid-duels/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/candaraz/botarena-sealed-bid-duels/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a replayable duel arena for autonomous bots. Two bot strategies bid on delivery orders in sealed-bid duels. Developers watch a duel, replay a loss order by order, see a round-robin leaderboard, and compare two versions of their own bot on identical tasks. Everything is deterministic from a seed. No network requests, no external fonts or scripts.

## Duel rules

- A duel is one order sequence of exactly 30 delivery orders, generated deterministically from the seed. Each order needs 1 to 5 capacity units and pays at most 8 to 28 points (its price ceiling).
- Each bot starts each playing with 24 capacity units.
- On every order both bots see the order size, the price ceiling, and their own remaining capacity (plus orders left and scores). Each bot submits one hidden integer bid, or passes.
- A bid is valid only if it is strictly above the bot's cost (3 points per capacity unit), not above the price ceiling, and the bot has enough capacity left.
- The lowest valid bid wins the order. On equal bids, Seat A has fixed priority. Tie-break: Seat A priority.
- The winner spends the capacity units and earns its own bid minus its cost (bid - 3*size).
- An order with no valid bid goes to nobody.
- Every order sequence is played twice with the seats swapped (leg 1 and leg 2; capacity resets to 24 each leg). The higher total score across both legs wins the duel; equal totals are a draw.

## Open the app

Run `node serve.ts` then open http://localhost:8080, or any static server on `game/`.

## Bot interface

A bot is a JavaScript function receiving the visible state `{orderIndex, ordersLeft, orderSize, priceCeiling, costPerUnit, myCapacity, opponentCapacity, myScore, opponentScore, seat, leg, seed}` and returning an integer bid or null to pass.

## Add a bot

Add a function in `game/src/reference-bots.js` and register it in `BOTS` or `BOT_VERSIONS`. Use `make(name, fn)`.

## Determinism

Same seed + same two bots = exactly the same duel log, always. A seeded PRNG (mulberry32) drives order generation and Zufall-fix. A short hex hash (FNV-1a) of the canonical duel log is computed and shown with the seed on Arena and Replay.

## Screens

1. Arena / live duel
2. Replay
3. Leaderboard
4. Version comparison
5. Developer
