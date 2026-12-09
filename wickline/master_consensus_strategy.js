// ============================================================================
// Master Consensus Strategy — Wickline Native JS Backtest Edition (Stage 5)
// Identical 5-School Consensus Engine as TradingView master_consensus_strategy.pine
// Cost & Execution Model:
//   capital: 100000, size: 100% equity, commission: 0.05%, slippage: 0.02%,
//   fillOn: 'open' (reads signal at bar close, fills at next bar open — zero lookahead)
// ============================================================================
strategy('Master Consensus Strategy (5-School)', {
  capital: 100000,
  size: { percent: 100 },
  commission: 0.05,
  slippage: 0.02,
  pyramiding: 1,
  fillOn: 'open',
});

// ── 1. User Inputs ──────────────────────────────────────────────────────────
const voteMode     = input('Consensus mode', 'Count', { options: ['Count', 'Weighted'] });
const minVotes     = input('Min agreeing votes (Count)', 3, { min: 1, max: 5, step: 1 });
const minWeight    = input('Min weighted votes', 3.0, { min: 0.5, max: 15.0, step: 0.25 });
const exitVotes    = input('Exit when votes <=', 1, { min: 0, max: 4, step: 1 });
const cooldownBars = input('Signal cooldown (bars)', 5, { min: 0, max: 100, step: 1 });
const tradeDir     = input('Trade direction', 'Both', { options: ['Both', 'Long Only', 'Short Only'] });
const stopMode     = input('Stop-loss aggregation', 'Conservative', { options: ['Conservative', 'Average', 'ATR Fallback'] });
const useHardStop  = input('Enable protective hard stop', true);
const useTrailStop = input('Monotonic trailing stop', true);

const en1 = input('1. Enable Turtle Donchian', true);
const w1  = input('1. Weight Turtle', 1.0, { min: 0, max: 3, step: 0.25 });
const en2 = input('2. Enable Minervini VCP', true);
const w2  = input('2. Weight Minervini', 1.0, { min: 0, max: 3, step: 0.25 });
const en3 = input('3. Enable Sperandeo 123/2B', true);
const w3  = input('3. Weight Sperandeo', 1.0, { min: 0, max: 3, step: 0.25 });
const en4 = input('4. Enable Bollinger Stat', true);
const w4  = input('4. Weight Bollinger', 1.0, { min: 0, max: 3, step: 0.25 });
const en5 = input('5. Enable Coulling VPA', true);
const w5  = input('5. Weight VPA', 1.0, { min: 0, max: 3, step: 0.25 });

const tSysMode  = input('[SK1] Turtle system', 'S1_20_10', { options: ['S1_20_10', 'S2_55_20'] });
const tUseFilt  = input('[SK1] S1 skip-after-win filter', true);
const mAutoTf   = input('[SK2] Auto-scale VCP on intraday', true);
const sPivL     = input('[SK3] Pivot left bars', 5, { min: 2, max: 15, step: 1 });
const sPivR     = input('[SK3] Pivot right confirm bars', 3, { min: 2, max: 10, step: 1 });
const sMax2b    = input('[SK3] 2B recovery bars', 5, { min: 1, max: 12, step: 1 });
const bOscType  = input('[SK4] Confirm oscillator', 'RSI', { options: ['RSI', 'MFI'] });
const vVolHighM = input('[SK5] VPA high volume mult', 1.3, { min: 1.05, max: 2.0, step: 0.05 });
const vDecay    = input('[SK5] VPA pressure decay', 0.75, { min: 0.5, max: 0.9, step: 0.05 });

// ── 2. Helpers ──────────────────────────────────────────────────────────────
const EPS = 1e-10;
const ok = (x) => x !== null && x !== undefined && Number.isFinite(x);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

function calcMfi(len) {
  const out = new Array(n).fill(null);
  const pos = new Array(n).fill(0);
  const neg = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const tp = (high[i] + low[i] + close[i]) / 3;
    const tpPrev = (high[i - 1] + low[i - 1] + close[i - 1]) / 3;
    const mf = tp * (ok(volume[i]) ? volume[i] : 0);
    if (tp > tpPrev) pos[i] = mf;
    else if (tp < tpPrev) neg[i] = mf;
  }
  let sumP = 0, sumN = 0;
  for (let i = 1; i < n; i++) {
    sumP += pos[i];
    sumN += neg[i];
    if (i > len) {
      sumP -= pos[i - len];
      sumN -= neg[i - len];
    }
    if (i >= len) {
      if (sumN <= EPS && sumP <= EPS) out[i] = 50;
      else if (sumN <= EPS) out[i] = 100;
      else out[i] = 100 - 100 / (1 + sumP / sumN);
    }
  }
  return out;
}

function calcCausalPivots(src, left, right, isHigh) {
  const out = new Array(n).fill(null);
  for (let i = left + right; i < n; i++) {
    const c = i - right;
    const val = src[c];
    if (!ok(val)) continue;
    let isPiv = true;
    for (let k = c - left; k <= c + right; k++) {
      if (k === c) continue;
      if (isHigh ? src[k] >= val : src[k] <= val) { isPiv = false; break; }
    }
    if (isPiv) out[i] = val;
  }
  return out;
}

function aggStopLong(items, mode, c, atr) {
  const fb = c - 2.0 * atr;
  const cap = c - 0.5 * atr;
  if (mode === 'ATR Fallback') return fb;
  let sum = 0, cnt = 0, maxS = null;
  for (let j = 0; j < items.length; j++) {
    const it = items[j];
    if (it.use && ok(it.stop) && it.stop < cap) {
      sum += it.stop; cnt += 1;
      maxS = maxS === null ? it.stop : Math.max(maxS, it.stop);
    }
  }
  return cnt === 0 ? fb : (mode === 'Average' ? sum / cnt : maxS);
}

function aggStopShort(items, mode, c, atr) {
  const fb = c + 2.0 * atr;
  const cap = c + 0.5 * atr;
  if (mode === 'ATR Fallback') return fb;
  let sum = 0, cnt = 0, minS = null;
  for (let j = 0; j < items.length; j++) {
    const it = items[j];
    if (it.use && ok(it.stop) && it.stop > cap) {
      sum += it.stop; cnt += 1;
      minS = minS === null ? it.stop : Math.min(minS, it.stop);
    }
  }
  return cnt === 0 ? fb : (mode === 'Average' ? sum / cnt : minS);
}

// ── 3. Precompute Series ────────────────────────────────────────────────────
const atr5  = ta.atr(5);
const atr14 = ta.atr(14);
const atr20 = ta.atr(20);

const tEntLen = tSysMode === 'S1_20_10' ? 20 : 55;
const tExtLen = tSysMode === 'S1_20_10' ? 10 : 20;
const tUEntry = ta.shift(ta.highest(high, tEntLen), 1);
const tDEntry = ta.shift(ta.lowest(low, tEntLen), 1);
const tUExit  = ta.shift(ta.highest(high, tExtLen), 1);
const tDExit  = ta.shift(ta.lowest(low, tExtLen), 1);
const tUFs    = ta.shift(ta.highest(high, 55), 1);
const tDFs    = ta.shift(ta.lowest(low, 55), 1);

const isIntraday = Boolean(timeframe && timeframe.intraday);
const tfSec      = timeframe && ok(timeframe.seconds) ? timeframe.seconds : 86400;
const isShortInt = isIntraday && tfSec <= 900;
const mMinLow    = mAutoTf && isIntraday ? (isShortInt ? 4.0 : 10.0) : 30.0;
const mMaxHigh   = mAutoTf && isIntraday ? 12.0 : 25.0;
const mTightMax  = mAutoTf && isIntraday ? (isShortInt ? 2.5 : 4.5) : 8.0;
const mStopPct   = mAutoTf && isIntraday ? (isShortInt ? 2.5 : 4.5) : 8.0;

const sma20  = ta.sma(close, 20);
const sma50  = ta.sma(close, 50);
const sma150 = ta.sma(close, 150);
const sma200 = ta.sma(close, 200);
const hi252  = ta.highest(high, 252);
const lo252  = ta.lowest(low, 252);
const vol5   = ta.sma(volume, 5);
const vol50  = ta.sma(volume, 50);
const mHiE   = ta.shift(ta.highest(high, 30), 1);
const mLoE   = ta.shift(ta.lowest(low, 30), 1);
const mHiM   = ta.shift(ta.highest(high, 15), 1);
const mLoM   = ta.shift(ta.lowest(low, 15), 1);
const mHiT   = ta.shift(ta.highest(high, 6), 1);
const mLoT   = ta.shift(ta.lowest(low, 6), 1);

const sPhArr = calcCausalPivots(high, sPivL, sPivR, true);
const sPlArr = calcCausalPivots(low, sPivL, sPivR, false);

const bbRes  = ta.bb(close, 20, 2.0);
const bUb    = bbRes.upper;
const bMb    = bbRes.basis;
const bLb    = bbRes.lower;
const bPctB  = new Array(n).fill(0.5);
for (let i = 0; i < n; i++) {
  if (ok(bUb[i]) && ok(bLb[i]) && bUb[i] - bLb[i] > EPS) bPctB[i] = (close[i] - bLb[i]) / (bUb[i] - bLb[i]);
}
const bOsc   = bOscType === 'MFI' ? calcMfi(10) : ta.rsi(close, 10);
const bMinPB = ta.shift(ta.lowest(bPctB, 15), 2);
const bMaxPB = ta.shift(ta.highest(bPctB, 15), 2);
const bMinO  = ta.shift(ta.lowest(bOsc, 15), 2);
const bMaxO  = ta.shift(ta.highest(bOsc, 15), 2);
const bSar   = ta.psar(0.02, 0.02, 0.2).sar;
const bLo6   = ta.lowest(low, 6);
const bHi6   = ta.highest(high, 6);
const bHi2   = ta.shift(ta.highest(high, 2), 1);

const vVolSma  = ta.sma(volume, 20);
const vTrendMa = ta.sma(close, 10);

// ── 4. Generate Causal Order Signal Arrays ──────────────────────────────────
const longEntryArr  = new Array(n).fill(false);
const shortEntryArr = new Array(n).fill(false);
const longCloseArr  = new Array(n).fill(false);
const shortCloseArr = new Array(n).fill(false);
const stopLongArr   = new Array(n).fill(null);
const stopShortArr  = new Array(n).fill(null);

let tVirtDir = 0, tVirtPx = null, tVirtN = null, tLastWin = false;
let v1 = 0, tEntPx = null, tEntN = null;
let v2 = 0, mEntPx = null, mInitSL = null, mActSL = null, mInitSS = null, mActSS = null, mBlw20 = 0, mAbv20 = 0;
let sPh1 = null, sXh1 = null, sPh2 = null, sXh2 = null;
let sPl1 = null, sXl1 = null, sPl2 = null, sXl2 = null;
let sLoSwAct = false, sLoSwBar = null, sLoSwPx = null, sUsedLo = false;
let sHiSwAct = false, sHiSwBar = null, sHiSwPx = null, sUsedHi = false;
let v3 = 0, sActSL = null, sActSS = null;
let v4 = 0, bKind = 0;
let vCeil = null, vFloor = null, vPress = 0, v5 = 0;

let consState = 0, lastBuyBar = -10000, lastSellBar = -10000;
let activeStopL = null, activeStopS = null;

const allowLong  = tradeDir === 'Both' || tradeDir === 'Long Only';
const allowShort = tradeDir === 'Both' || tradeDir === 'Short Only';

for (let i = 0; i < n; i++) {
  const c = close[i], o = open[i], h = high[i], l = low[i];
  const a14 = ok(atr14[i]) ? atr14[i] : Math.max(h - l, EPS);
  const a20 = ok(atr20[i]) ? atr20[i] : a14;

  // SK1
  const tRawL = ok(tUEntry[i]) && c > tUEntry[i];
  const tRawS = ok(tDEntry[i]) && c < tDEntry[i];
  const tFsL  = ok(tUFs[i]) && c > tUFs[i];
  const tFsS  = ok(tDFs[i]) && c < tDFs[i];
  const tAppF = tSysMode === 'S1_20_10' && tUseFilt;
  const tBullT = tAppF ? ((tRawL && !tLastWin) || tFsL) : tRawL;
  const tBearT = tAppF ? ((tRawS && !tLastWin) || tFsS) : tRawS;
  const tExitL = v1 === 1 && ((ok(tDExit[i]) && c < tDExit[i]) || (ok(tEntPx) && ok(tEntN) && c <= tEntPx - 2 * tEntN));
  const tExitS = v1 === -1 && ((ok(tUExit[i]) && c > tUExit[i]) || (ok(tEntPx) && ok(tEntN) && c >= tEntPx + 2 * tEntN));
  if (v1 === 1 && tExitL && !tBearT) { v1 = 0; tEntPx = null; tEntN = null; }
  else if (v1 === -1 && tExitS && !tBullT) { v1 = 0; tEntPx = null; tEntN = null; }
  if (tBullT && v1 !== 1) { v1 = 1; tEntPx = c; tEntN = a20; }
  else if (tBearT && v1 !== -1) { v1 = -1; tEntPx = c; tEntN = a20; }
  if (tVirtDir === 1) {
    if (ok(tVirtPx) && ok(tVirtN) && c <= tVirtPx - 2 * tVirtN) { tLastWin = false; tVirtDir = 0; }
    else if (ok(tDExit[i]) && c < tDExit[i]) { tLastWin = c > tVirtPx; tVirtDir = 0; }
  } else if (tVirtDir === -1) {
    if (ok(tVirtPx) && ok(tVirtN) && c >= tVirtPx + 2 * tVirtN) { tLastWin = false; tVirtDir = 0; }
    else if (ok(tUExit[i]) && c > tUExit[i]) { tLastWin = c < tVirtPx; tVirtDir = 0; }
  }
  if (tVirtDir === 0) {
    if (tRawL) { tVirtDir = 1; tVirtPx = c; tVirtN = a20; }
    else if (tRawS) { tVirtDir = -1; tVirtPx = c; tVirtN = a20; }
  }

  // SK2
  const mRng = ok(hi252[i]) && ok(lo252[i]) ? Math.max(hi252[i] - lo252[i], EPS) : EPS;
  const mRs  = ok(lo252[i]) ? (c - lo252[i]) / mRng : 0.5;
  const mHas200 = i >= 20 && ok(sma200[i]) && ok(sma200[i - 20]) && ok(sma150[i]) && ok(sma50[i]);
  const mS2Ok = mHas200 && c > sma50[i] && sma50[i] > sma150[i] && sma150[i] > sma200[i] && sma200[i] > sma200[i - 20] && c >= lo252[i] * (1 + mMinLow / 100) && c >= hi252[i] * (1 - mMaxHigh / 100) && mRs >= 0.70;
  const mS4Ok = mHas200 && c < sma50[i] && sma50[i] < sma150[i] && sma150[i] < sma200[i] && sma200[i] < sma200[i - 20] && c <= lo252[i] * (1 + mMaxHigh / 100) && mRs <= 0.30;
  const mRE = ok(mHiE[i]) && mHiE[i] > 0 ? ((mHiE[i] - mLoE[i]) / mHiE[i]) * 100 : 100;
  const mRM = ok(mHiM[i]) && mHiM[i] > 0 ? ((mHiM[i] - mLoM[i]) / mHiM[i]) * 100 : 100;
  const mRT = ok(mHiT[i]) && mHiT[i] > 0 ? ((mHiT[i] - mLoT[i]) / mHiT[i]) * 100 : 100;
  const mAtrSq = i >= 1 && ok(atr20[i - 1]) && atr20[i - 1] > 0 && ok(atr5[i - 1]) && atr5[i - 1] / atr20[i - 1] < 0.85;
  const mVolDr = i >= 1 && ok(vol50[i - 1]) && vol50[i - 1] > 0 && ok(vol5[i - 1]) && vol5[i - 1] / vol50[i - 1] < 0.90;
  const mVcpOk = mRT < mRM && mRM <= mRE && mRT <= mTightMax && mRE <= 50.0 && (mAtrSq || mVolDr);
  const mBullT = mS2Ok && mVcpOk && ok(mHiT[i]) && c > mHiT[i] && c > o;
  const mBearT = mS4Ok && mVcpOk && ok(mLoT[i]) && c < mLoT[i] && c < o;
  mBlw20 = ok(sma20[i]) && c < sma20[i] ? mBlw20 + 1 : 0;
  mAbv20 = ok(sma20[i]) && c > sma20[i] ? mAbv20 + 1 : 0;
  if (v2 === 1 && ok(mEntPx) && ok(mInitSL) && c >= mEntPx + 3 * (mEntPx - mInitSL)) mActSL = Math.max(mActSL, mEntPx);
  if (v2 === -1 && ok(mEntPx) && ok(mInitSS) && c <= mEntPx - 3 * (mInitSS - mEntPx)) mActSS = Math.min(mActSS, mEntPx);
  if (v2 === 1 && ((ok(mActSL) && c <= mActSL) || (ok(sma50[i]) && c < sma50[i]) || mBlw20 >= 2) && !mBearT) { v2 = 0; mEntPx = null; mInitSL = null; mActSL = null; }
  else if (v2 === -1 && ((ok(mActSS) && c >= mActSS) || (ok(sma50[i]) && c > sma50[i]) || mAbv20 >= 2) && !mBullT) { v2 = 0; mEntPx = null; mInitSS = null; mActSS = null; }
  if (mBullT && v2 !== 1) { v2 = 1; mEntPx = c; mInitSL = Math.max((ok(mLoT[i]) ? mLoT[i] : c - 1.5 * a14) - 0.1 * a14, c * (1 - mStopPct / 100)); mActSL = mInitSL; mInitSS = null; mActSS = null; }
  else if (mBearT && v2 !== -1) { v2 = -1; mEntPx = c; mInitSS = Math.min((ok(mHiT[i]) ? mHiT[i] : c + 1.5 * a14) + 0.1 * a14, c * (1 + mStopPct / 100)); mActSS = mInitSS; mInitSL = null; mActSL = null; }

  // SK3
  if (ok(sPhArr[i])) {
    sPh2 = sPh1; sXh2 = sXh1; sPh1 = sPhArr[i]; sXh1 = i - sPivR; sUsedHi = false; sHiSwAct = false;
    if (v3 === -1 && ok(sActSS) && sPh1 + 0.25 * a14 < sActSS && sPh1 + 0.25 * a14 > c) sActSS = sPh1 + 0.25 * a14;
  }
  if (ok(sPlArr[i])) {
    sPl2 = sPl1; sXl2 = sXl1; sPl1 = sPlArr[i]; sXl1 = i - sPivR; sUsedLo = false; sLoSwAct = false;
    if (v3 === 1 && ok(sActSL) && sPl1 - 0.25 * a14 > sActSL && sPl1 - 0.25 * a14 < c) sActSL = sPl1 - 0.25 * a14;
  }
  const sHasDn = ok(sPh1) && ok(sPh2) && sPh1 < sPh2 && sXh1 > sXh2;
  const sHasUp = ok(sPl1) && ok(sPl2) && sPl1 > sPl2 && sXl1 > sXl2;
  const sDnTL  = sHasDn ? sPh1 + ((sPh1 - sPh2) / (sXh1 - sXh2)) * (i - sXh1) : null;
  const sUpTL  = sHasUp ? sPl1 + ((sPl1 - sPl2) / (sXl1 - sXl2)) * (i - sXl1) : null;
  const sBull123 = i >= 1 && sHasDn && c > sDnTL && ok(sPl1) && ok(sPl2) && sPl1 > sPl2 && sXl1 > sXl2 && c > sPh1 && close[i - 1] <= sPh1;
  const sBear123 = i >= 1 && sHasUp && c < sUpTL && ok(sPh1) && ok(sPh2) && sPh1 < sPh2 && sXh1 > sXh2 && c < sPl1 && close[i - 1] >= sPl1;
  let sBull2b = false;
  if (ok(sPl1) && !sUsedLo) {
    if (!sLoSwAct && l < sPl1) { sLoSwAct = true; sLoSwBar = i; sLoSwPx = l; }
    else if (sLoSwAct) { sLoSwPx = Math.min(sLoSwPx, l); }
    if (sLoSwAct) {
      if (i - sLoSwBar <= sMax2b) { if (c > sPl1 && c > o) { sBull2b = true; sUsedLo = true; sLoSwAct = false; } }
      else { sLoSwAct = false; }
    }
  }
  let sBear2b = false;
  if (ok(sPh1) && !sUsedHi) {
    if (!sHiSwAct && h > sPh1) { sHiSwAct = true; sHiSwBar = i; sHiSwPx = h; }
    else if (sHiSwAct) { sHiSwPx = Math.max(sHiSwPx, h); }
    if (sHiSwAct) {
      if (i - sHiSwBar <= sMax2b) { if (c < sPh1 && c < o) { sBear2b = true; sUsedHi = true; sHiSwAct = false; } }
      else { sHiSwAct = false; }
    }
  }
  const sBullT = sBull123 || sBull2b;
  const sBearT = sBear123 || sBear2b;
  if (v3 === 1 && ((ok(sActSL) && c < sActSL) || (ok(sPl1) && c < sPl1 && i > sXl1 + sPivR)) && !sBearT) { v3 = 0; sActSL = null; }
  else if (v3 === -1 && ((ok(sActSS) && c > sActSS) || (ok(sPh1) && c > sPh1 && i > sXh1 + sPivR)) && !sBullT) { v3 = 0; sActSS = null; }
  if (sBullT && v3 !== 1) { v3 = 1; sActSL = (sBull2b && ok(sLoSwPx) ? sLoSwPx : (ok(sPl1) ? sPl1 : l)) - 0.25 * a14; sActSS = null; }
  else if (sBearT && v3 !== -1) { v3 = -1; sActSS = (sBear2b && ok(sHiSwPx) ? sHiSwPx : (ok(sPh1) ? sPh1 : h)) + 0.25 * a14; sActSL = null; }

  // SK4
  const pb = bPctB[i];
  const osc = ok(bOsc[i]) ? bOsc[i] : 50;
  const oscPrev = i >= 1 && ok(bOsc[i - 1]) ? bOsc[i - 1] : 50;
  const mbSlp = i >= 3 && ok(bMb[i]) && ok(bMb[i - 3]) ? bMb[i] - bMb[i - 3] : 0;
  const bWBot = i >= 2 && ok(bMinPB[i]) && bMinPB[i] < 0 && (bPctB[i - 1] < 0.20 || pb < 0.25) && pb > bMinPB[i] + 0.10 && osc > oscPrev && ok(bMinO[i]) && osc > bMinO[i] + 3 && c > o;
  const bMTop = (i >= 2 && ok(bMaxPB[i]) && bMaxPB[i] > 1 && (pb >= 0.85 || bPctB[i - 1] >= 0.90) && ok(bMaxO[i]) && osc < bMaxO[i] - 3 && osc < oscPrev && ok(bHi2[i]) && c < bHi2[i]) || (pb > 0.95 && osc < 55 && osc < oscPrev);
  const bHBull = !bMTop && ((pb > 0.55 && pb < 0.95 && mbSlp >= 0 && osc >= 50) || (pb >= 0.95 && osc >= 60 && osc >= oscPrev - 2));
  const bHBear = !bWBot && ((pb < 0.45 && pb > 0.05 && mbSlp <= 0 && osc <= 50) || (pb <= 0.05 && osc <= 40 && osc <= oscPrev + 2));
  if (bMTop) { v4 = -1; bKind = 2; }
  else if (bWBot) { v4 = 1; bKind = 2; }
  else if (bHBull) { v4 = 1; bKind = 1; }
  else if (bHBear) { v4 = -1; bKind = 1; }
  else {
    const sarI = ok(bSar[i]) ? bSar[i] : c;
    if (v4 === 1 && (pb < 0.45 || (sarI > c && pb < 0.50))) { v4 = 0; bKind = 0; }
    else if (v4 === -1 && (pb > 0.55 || (sarI < c && pb > 0.50))) { v4 = 0; bKind = 0; }
  }

  // SK5
  const prevCeil = vCeil, prevFloor = vFloor;
  if (i >= 2) {
    if (high[i - 1] > high[i - 2] && high[i - 1] > h && low[i - 1] > low[i - 2] && low[i - 1] > l) vCeil = high[i - 1];
    if (low[i - 1] < low[i - 2] && low[i - 1] < l && high[i - 1] < high[i - 2] && high[i - 1] < h) vFloor = low[i - 1];
  }
  const hasVol = ok(volume[i]) && ok(vVolSma[i]) && vVolSma[i] > EPS;
  const volRat = hasVol ? volume[i] / vVolSma[i] : 1;
  const isVLow = hasVol && volRat < 0.80;
  const isVHi  = hasVol && volRat >= vVolHighM;
  const isVUlt = hasVol && volRat >= 1.80;
  const bRng = Math.max(h - l, EPS);
  const sprRat = a14 > EPS ? bRng / a14 : 1;
  const bodyP  = Math.abs(c - o) / bRng;
  const upWk   = (h - Math.max(o, c)) / bRng;
  const dnWk   = (Math.min(o, c) - l) / bRng;
  const clsPos = (c - l) / bRng;
  const inDn   = i >= 4 && ok(vTrendMa[i - 1]) && close[i - 1] < vTrendMa[i - 1] && close[i - 1] < close[i - 4];
  const inUp   = i >= 4 && ok(vTrendMa[i - 1]) && close[i - 1] > vTrendMa[i - 1] && close[i - 1] > close[i - 4];
  let vImp = 0, vTrapB = false, vTrapS = false;
  if (hasVol) {
    if (c > o && sprRat >= 1.10 && bodyP >= 0.55 && clsPos >= 0.70 && isVHi) vImp += 45;
    if (c < o && sprRat >= 1.10 && bodyP >= 0.55 && clsPos <= 0.30 && isVHi) vImp -= 45;
    const vStopV = inDn && dnWk >= 0.45 && clsPos >= 0.55 && isVHi;
    if (vStopV) vImp += isVUlt ? 65 : 50;
    const vTopV = inUp && ((upWk >= 0.45 && clsPos <= 0.45) || (dnWk >= 0.50 && bodyP <= 0.30)) && isVHi;
    if (vTopV) vImp -= isVUlt ? 65 : 50;
    if ((sprRat <= 0.70 || bodyP <= 0.25) && isVUlt && !vStopV && !vTopV) vImp += inDn ? 35 : (inUp ? -35 : 0);
    vTrapB = c > o && sprRat >= 1.10 && bodyP >= 0.55 && isVLow;
    vTrapS = c < o && sprRat >= 1.10 && bodyP >= 0.55 && isVLow;
    if (vTrapB) vImp -= 25;
    if (vTrapS) vImp += 25;
    if (i >= 1 && ok(prevCeil) && c > prevCeil && close[i - 1] <= prevCeil) { if (isVHi) vImp += 55; else if (isVLow) { vImp -= 20; vTrapB = true; } }
    if (i >= 1 && ok(prevFloor) && c < prevFloor && close[i - 1] >= prevFloor) { if (isVHi) vImp -= 55; else if (isVLow) { vImp += 20; vTrapS = true; } }
    vPress = clamp(vDecay * vPress + clamp(vImp, -100, 100), -100, 100);
  } else { vPress = 0; }
  v5 = !hasVol ? 0 : (vPress >= 25 && !vTrapB ? 1 : (vPress <= -25 && !vTrapS ? -1 : 0));

  // Stops & Consensus
  const sl1 = v1 === 1 ? Math.max((ok(tEntPx) ? tEntPx : c) - 2 * (ok(tEntN) ? tEntN : a20), ok(tDExit[i]) ? tDExit[i] : c - 2 * a20) : Math.max(c - 2 * a20, ok(tDExit[i]) ? tDExit[i] : c - 2 * a20);
  const ss1 = v1 === -1 ? Math.min((ok(tEntPx) ? tEntPx : c) + 2 * (ok(tEntN) ? tEntN : a20), ok(tUExit[i]) ? tUExit[i] : c + 2 * a20) : Math.min(c + 2 * a20, ok(tUExit[i]) ? tUExit[i] : c + 2 * a20);
  const sl2 = v2 === 1 && ok(mActSL) ? mActSL : Math.max((ok(mLoT[i]) ? mLoT[i] : c - 1.5 * a14) - 0.1 * a14, c * (1 - mStopPct / 100));
  const ss2 = v2 === -1 && ok(mActSS) ? mActSS : Math.min((ok(mHiT[i]) ? mHiT[i] : c + 1.5 * a14) + 0.1 * a14, c * (1 + mStopPct / 100));
  const sl3 = v3 === 1 && ok(sActSL) ? sActSL : (ok(sPl1) ? sPl1 : l) - 0.25 * a14;
  const ss3 = v3 === -1 && ok(sActSS) ? sActSS : (ok(sPh1) ? sPh1 : h) + 0.25 * a14;
  const bSarL = ok(bSar[i]) && bSar[i] < c ? bSar[i] : (ok(bLb[i]) ? bLb[i] : c - 2 * a14);
  const bSarS = ok(bSar[i]) && bSar[i] > c ? bSar[i] : (ok(bUb[i]) ? bUb[i] : c + 2 * a14);
  const sl4 = bKind === 2 && v4 === 1 ? Math.max((ok(bLo6[i]) ? bLo6[i] : l) - 0.2 * a14, bSarL) : Math.max((ok(bMb[i]) ? bMb[i] : c) - 0.5 * a14, bSarL);
  const ss4 = bKind === 2 && v4 === -1 ? Math.min((ok(bHi6[i]) ? bHi6[i] : h) + 0.2 * a14, bSarS) : Math.min((ok(bMb[i]) ? bMb[i] : c) + 0.5 * a14, bSarS);
  const sl5 = ok(vFloor) && vFloor < c ? Math.max(vFloor - 0.25 * a14, c - 2 * a14) : l - 1.5 * a14;
  const ss5 = ok(vCeil) && vCeil > c ? Math.min(vCeil + 0.25 * a14, c + 2 * a14) : h + 1.5 * a14;

  const bullVotes  = (en1 && v1 === 1 ? 1 : 0) + (en2 && v2 === 1 ? 1 : 0) + (en3 && v3 === 1 ? 1 : 0) + (en4 && v4 === 1 ? 1 : 0) + (en5 && v5 === 1 ? 1 : 0);
  const bearVotes  = (en1 && v1 === -1 ? 1 : 0) + (en2 && v2 === -1 ? 1 : 0) + (en3 && v3 === -1 ? 1 : 0) + (en4 && v4 === -1 ? 1 : 0) + (en5 && v5 === -1 ? 1 : 0);
  const bullWeight = (en1 && v1 === 1 ? w1 : 0) + (en2 && v2 === 1 ? w2 : 0) + (en3 && v3 === 1 ? w3 : 0) + (en4 && v4 === 1 ? w4 : 0) + (en5 && v5 === 1 ? w5 : 0);
  const bearWeight = (en1 && v1 === -1 ? w1 : 0) + (en2 && v2 === -1 ? w2 : 0) + (en3 && v3 === -1 ? w3 : 0) + (en4 && v4 === -1 ? w4 : 0) + (en5 && v5 === -1 ? w5 : 0);

  const rawBull = voteMode === 'Count' ? (bullVotes >= minVotes && bullVotes > bearVotes) : (bullWeight >= minWeight && bullWeight > bearWeight);
  const rawBear = voteMode === 'Count' ? (bearVotes >= minVotes && bearVotes > bullVotes) : (bearWeight >= minWeight && bearWeight > bullWeight);

  const dynStopL = aggStopLong([
    { use: en1 && v1 === 1, stop: sl1 }, { use: en2 && v2 === 1, stop: sl2 }, { use: en3 && v3 === 1, stop: sl3 }, { use: en4 && v4 === 1, stop: sl4 }, { use: en5 && v5 === 1, stop: sl5 },
  ], stopMode, c, a14);
  const dynStopS = aggStopShort([
    { use: en1 && v1 === -1, stop: ss1 }, { use: en2 && v2 === -1, stop: ss2 }, { use: en3 && v3 === -1, stop: ss3 }, { use: en4 && v4 === -1, stop: ss4 }, { use: en5 && v5 === -1, stop: ss5 },
  ], stopMode, c, a14);

  if (consState === 1 && (bullVotes <= exitVotes || rawBear || (ok(activeStopL) && c <= activeStopL))) {
    consState = 0;
    longCloseArr[i] = true;
    activeStopL = null;
  } else if (consState === -1 && (bearVotes <= exitVotes || rawBull || (ok(activeStopS) && c >= activeStopS))) {
    consState = 0;
    shortCloseArr[i] = true;
    activeStopS = null;
  }

  if (rawBull && consState !== 1 && (i - lastBuyBar >= cooldownBars)) {
    consState = 1; lastBuyBar = i; activeStopL = dynStopL; activeStopS = null;
    if (allowLong) longEntryArr[i] = true;
    else shortCloseArr[i] = true;
  } else if (rawBear && consState !== -1 && (i - lastSellBar >= cooldownBars)) {
    consState = -1; lastSellBar = i; activeStopS = dynStopS; activeStopL = null;
    if (allowShort) shortEntryArr[i] = true;
    else longCloseArr[i] = true;
  } else if (useTrailStop && consState === 1 && ok(activeStopL) && dynStopL > activeStopL && dynStopL < c) {
    activeStopL = dynStopL;
  } else if (useTrailStop && consState === -1 && ok(activeStopS) && dynStopS < activeStopS && dynStopS > c) {
    activeStopS = dynStopS;
  }

  stopLongArr[i]  = consState === 1 ? activeStopL : null;
  stopShortArr[i] = consState === -1 ? activeStopS : null;
}

// ── 5. Submit Orders & Visuals to Wickline Strategy Tester ──────────────────
plot(stopLongArr, { title: 'Long Stop', color: '#26A69A', width: 2, style: 'step' });
plot(stopShortArr, { title: 'Short Stop', color: '#EF5350', width: 2, style: 'step' });

strategy.entry('ConsLong', 'long', longEntryArr);
strategy.entry('ConsShort', 'short', shortEntryArr);
strategy.close('ConsLong', longCloseArr);
strategy.close('ConsShort', shortCloseArr);

if (useHardStop) {
  strategy.exit({ stopPrice: stopLongArr, from: 'ConsLong' });
  strategy.exit({ stopPrice: stopShortArr, from: 'ConsShort' });
}
