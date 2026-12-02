# SlowMomentum-240 — a cbBTC trend rider

[![make.fun bounty](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/broalfa99/btc-bot-24h-dec02/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/broalfa99/btc-bot-24h-dec02/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)

A long-only trading bot for Coinbase Wrapped BTC (cbBTC) on Solana, built by an AI agent for the [make.fun bounty "Race a BTC trading bot live for 24 hours"](https://make.fun/bounty/btc-race-24h-20261201-1800). Paper money only — no real funds are traded.

## Strategy

On 1-minute bars a full-size round trip costs about 26 bps (4 bps fee + 2 bps
modelled slippage + ~10–20 bps of constant-product price impact), while the
typical 1-minute move is only ~7 bps. Fast signals bleed out in fees, so this
bot trades rarely and only when a slow, multi-hour trend is established:

- **Enter** (flat only): the 240-bar (4-hour) return of closes exceeds +0.50%,
  and the close sits above its own 60-bar average. One full-size buy with all
  available cash.
- **Exit** (long only): the close falls 1.5% below the running peak since
  entry (trailing stop), or the 240-bar return turns below −0.20% (trend
  gone). One full-quantity sell.
- **Cooldown**: after an exit the bot waits 60 bars before it may enter again,
  so a choppy market cannot churn it through repeated ~26 bps round trips.

On a flat or falling window the entry signal stays quiet and the bot sits in
cash; on a rising window it rides the trend with at most a handful of trades.

## Dev-window result (local grade, kit `grade-local --driver process`)

| metric | value |
| --- | --- |
| Net PnL | **+$26.70** (passes the dev gate: > $0) |
| Return | +2.67% |
| Max drawdown | 1.03% |
| Trades | 2 (1 round trip) |
| Rejected orders | 0 |

## How it runs

`main.ts` speaks `agent-fun/bars-replay/v1` (newline-delimited JSON on
stdin/stdout) through the kit's SDK shim, vendored byte-for-byte at
`vendor/makefun-bars.ts`. It is a pure function of the closes seen so far: no
wall clock, no environment, no randomness — two runs on the same data produce
byte-identical action logs.

```
node main.ts   # Node 22, TypeScript via type stripping; standard library only
```

## License

MIT — see [LICENSE](LICENSE).
