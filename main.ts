// SlowMomentum-240: a long-only cbBTC trend rider for agent-fun/bars-replay/v1.
//
// Idea: on 1-minute bars the per-trade cost of a full-size round trip is about
// 26 bps (4 bps fee + 2 bps modelled slippage + ~10-20 bps of constant-product
// price impact on a ~$1M-deep pool), while the typical 1-minute move is only
// ~7 bps. Fast signals therefore bleed out in fees: every trade has to catch a
// move several times bigger than the noise. This bot trades rarely and only
// when a slow, multi-hour trend is established:
//
//   * ENTER (flat only): the 240-bar (4-hour) return of closes exceeds +0.50%.
//     One full-size buy with all available cash.
//   * EXIT (long only): the close falls 1.5% below the running peak since entry
//     (trailing stop), or the 240-bar return turns below -0.20% (trend gone).
//     One full-quantity sell. After an exit the bot waits 60 bars before it
//     may enter again, so a choppy market cannot churn it through repeated
//     ~26 bps round trips. Re-entry is allowed once the entry signal fires
//     again after the cooldown.
//
// On a flat or falling window the entry signal stays quiet, so the bot sits in
// cash and loses nothing; on a rising window it rides the trend with at most a
// handful of trades. Everything is a pure function of the closes seen so far:
// no wall clock, no environment, no randomness, so two runs on the same data
// produce byte-identical action logs.
//
// Entry for the make.fun bounty "Race a BTC trading bot live for 24 hours"
// (btc-race-24h-20261201-1800). Paper money only; no real funds are traded.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// Length of the slow trend window, in bars (240 minutes = 4 hours).
const TREND_BARS = 240;
// Enter when the close is this far above the close TREND_BARS ago.
const ENTER_RETURN = 0.005; // +0.50%
// Exit when the 240-bar return falls below this (trend reversed).
const EXIT_RETURN = -0.002; // -0.20%
// Exit when the close drops this far below the peak held since entry.
const TRAIL_DROP = 0.015; // -1.5%
// Bars to wait after an exit before a new entry is allowed.
const REENTER_COOLDOWN_BARS = 60;
// Generous slippage cap: a full-size fill moves ~2 bps (modelled slippage) +
// ~10 bps (price impact) away from the open, plus whatever the 1-minute gap
// between the close we decide on and the next open does. 200 bps keeps real
// fills accepted while still guarding against a wild gap.
const MAX_SLIPPAGE_BPS = 200;

// Close history (raw price units, as BigInt) for the trend window.
const closes: bigint[] = [];
// Entry close and running peak while long, in raw price units.
let entryClose: bigint | null = null;
let peakClose: bigint | null = null;
// First bar index at which a new entry is allowed again (cooldown after exit).
let reenterFrom = 0;

// Return of close now vs TREND_BARS bars ago, as a float ratio, or null
// before enough history exists. BigInt math keeps it exact; the float
// division is deterministic for identical inputs.
function trendReturn(): number | null {
  if (closes.length <= TREND_BARS) return null;
  const now = closes[closes.length - 1];
  const then = closes[closes.length - 1 - TREND_BARS];
  return Number(now - then) / Number(then);
}

function onBatch(state: BarsState, _batch: Batch): OrderInput[] {
  if (state.warmingUp) return [];
  const bar = state.latest.get(SYMBOL);
  if (bar === undefined) return [];
  closes.push(BigInt(bar.c));

  const pos = state.positions.get(SYMBOL);
  const qty = pos?.qty ?? 0n;

  if (qty === 0n) {
    // Flat: only the slow-trend entry can put us in, after any cooldown.
    entryClose = null;
    peakClose = null;
    if (state.seq < reenterFrom) return [];
    const ret = trendReturn();
    if (ret !== null && ret > ENTER_RETURN && state.cash > 0n) {
      // Second-timescale confirmation: the close must also sit above its own
      // 60-bar average, so a one-bar spike inside a flat range cannot enter.
      if (closes.length > 60) {
        let sum = 0n;
        for (let i = closes.length - 60; i < closes.length; i++) sum += closes[i];
        if (BigInt(bar.c) * 60n <= sum) return [];
      }
      entryClose = BigInt(bar.c);
      peakClose = BigInt(bar.c);
      return [
        {
          side: 'buy',
          symbol: SYMBOL,
          notional_quote_units: state.cash,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        },
      ];
    }
    return [];
  }

  // Long: track the peak and exit on a trailing stop or a dead trend.
  const close = BigInt(bar.c);
  if (peakClose === null || close > peakClose) peakClose = close;
  if (entryClose === null) entryClose = close;

  const dropFromPeak = Number(peakClose - close) / Number(peakClose);
  const ret = trendReturn();
  const trendDead = ret !== null && ret < EXIT_RETURN;
  if (dropFromPeak >= TRAIL_DROP || trendDead) {
    entryClose = null;
    peakClose = null;
    reenterFrom = state.seq + REENTER_COOLDOWN_BARS;
    return [
      {
        side: 'sell',
        symbol: SYMBOL,
        qty,
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      },
    ];
  }
  return [];
}

await runBars({ onBatch });
