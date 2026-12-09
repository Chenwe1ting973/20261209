// ============================================================================
// Master Consensus Indicator — Wickline Native JS Edition (Stage 5)
// Faithfully ported from skills/*/SKILL.md (same 5 orthogonal engines as Pine v6):
//   1. turtle_donchian_trend  (《海龟交易法则》)
//   2. minervini_vcp_sepa     (《股票魔法师》)
//   3. sperandeo_123_2b       (《专业投机原理》)
//   4. bollinger_stat_regime  (《布林线》)
//   5. coulling_vpa_effort    (《量价分析》)
// No-Repainting Policy: Evaluates triggers & desktop notify() on confirmed closed bars only.
// ============================================================================
indicator('Master Consensus Engine (5-School)', { overlay: true, shortName: 'Consensus', requires: '0.1.24' });

// ── 1. User Inputs ──────────────────────────────────────────────────────────
const voteMode       = input('Consensus mode', 'Count', { options: ['Count', 'Weighted'] });
const minVotes       = input('Min agreeing votes (Count)', 3, { min: 1, max: 5, step: 1 });
const minWeight      = input('Min weighted votes', 3.0, { min: 0.5, max: 15.0, step: 0.25 });
const exitVotes      = input('Exit when votes <=', 1, { min: 0, max: 4, step: 1 });
const cooldownBars   = input('Signal cooldown (bars)', 5, { min: 0, max: 100, step: 1 });
const dirFilter      = input('Direction filter', 'Both', { options: ['Both', 'Long Only', 'Short Only'] });
const stopMode       = input('Stop-loss aggregation', 'Conservative', { options: ['Conservative', 'Average', 'ATR Fallback'] });
const confirmClose   = input('No-repaint: bar close only', true);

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

const showStop  = input('Show consensus stop line', true);
const showTable = input('Show top-right HUD table', true);
const enNotify  = input('Enable live desktop notify()', true);

// ── 2. Pure Deterministic Helpers (Zero External Assumptions) ───────────────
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
      if (isHigh ? src[k] >= val : src[k] <= val) {
        isPiv = false;
        break;
      }
    }
    if (isPiv) out[i] = val; // Strictly recorded at confirmation bar i (zero repainting)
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
      sum += it.stop;
      cnt += 1;
      maxS = maxS === null ? it.stop : Math.max(maxS, it.stop);
    }
  }
  if (cnt === 0) return fb;
  return mode === 'Average' ? sum / cnt : maxS;
}

function aggStopShort(items, mode, c, atr) {
  const fb = c + 2.0 * atr;
  const cap = c + 0.5 * atr;
  if (mode === 'ATR Fallback') return fb;
  let sum = 0, cnt = 0, minS = null;
  for (let j = 0; j < items.length; j++) {
    const it = items[j];
    if (it.use && ok(it.stop) && it.stop > cap) {
      sum += it.stop;
      cnt += 1;
      minS = minS === null ? it.stop : Math.min(minS, it.stop);
    }
  }
  if (cnt === 0) return fb;
  return mode === 'Average' ? sum / cnt : minS;
}

// ── 3. Precompute Base Technical Series ─────────────────────────────────────
const atr5  = ta.atr(5);
const atr14 = ta.atr(14);
const atr20 = ta.atr(20);

// SK1 Turtle
const tEntLen = tSysMode === 'S1_20_10' ? 20 : 55;
const tExtLen = tSysMode === 'S1_20_10' ? 10 : 20;
const tUEntry = ta.shift(ta.highest(high, tEntLen), 1);
const tDEntry = ta.shift(ta.lowest(low, tEntLen), 1);
const tUExit  = ta.shift(ta.highest(high, tExtLen), 1);
const tDExit  = ta.shift(ta.lowest(low, tExtLen), 1);
const tUFs    = ta.shift(ta.highest(high, 55), 1);
const tDFs    = ta.shift(ta.lowest(low, 55), 1);

// SK2 Minervini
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

// SK3 Sperandeo
const sPhArr = calcCausalPivots(high, sPivL, sPivR, true);
const sPlArr = calcCausalPivots(low, sPivL, sPivR, false);

// SK4 Bollinger
const bbRes  = ta.bb(close, 20, 2.0);
const bUb    = bbRes.upper;
const bMb    = bbRes.basis;
const bLb    = bbRes.lower;
const bPctB  = new Array(n).fill(0.5);
for (let i = 0; i < n; i++) {
  if (ok(bUb[i]) && ok(bLb[i]) && bUb[i] - bLb[i] > EPS) {
    bPctB[i] = (close[i] - bLb[i]) / (bUb[i] - bLb[i]);
  }
}
const bOsc   = bOscType === 'MFI' ? calcMfi(10) : ta.rsi(close, 10);
const bMinPB = ta.shift(ta.lowest(bPctB, 15), 2);
const bMaxPB = ta.shift(ta.highest(bPctB, 15), 2);
const bMinO  = ta.shift(ta.lowest(bOsc, 15), 2);
const bMaxO  = ta.shift(ta.highest(bOsc, 15), 2);
const psar   = ta.psar(0.02, 0.02, 0.2);
const bSar   = psar.sar;
const bLo6   = ta.lowest(low, 6);
const bHi6   = ta.highest(high, 6);
const bHi2   = ta.shift(ta.highest(high, 2), 1);

// SK5 VPA
const vVolSma  = ta.sma(volume, 20);
const vTrendMa = ta.sma(close, 10);

// ── 4. Sequential Confirmed-Bar State Machine ───────────────────────────────
const stopLongLine  = new Array(n).fill(null);
const stopShortLine = new Array(n).fill(null);
const buyMarkers    = new Array(n).fill(false);
const sellMarkers   = new Array(n).fill(false);

// Persistent states across bars
let tVirtDir = 0, tVirtPx = null, tVirtN = null, tLastWin = false;
let v1 = 0, tEntPx = null, tEntN = null;

let v2 = 0, mEntPx = null, mInitSL = null, mActSL = null, mInitSS = null, mActSS = null, mBlw20 = 0, mAbv20 = 0;

let sPh1 = null, sXh1 = null, sPh2 = null, sXh2 = null;
let sPl1 = null, sXl1 = null, sPl2 = null, sXl2 = null;
let sLoSwAct = false, sLoSwBar = null, sLoSwPx = null, sUsedLo = false;
let sHiSwAct = false, sHiSwBar = null, sHiSwPx = null, sUsedHi = false;
let v3 = 0, sKind = 0, sActSL = null, sActSS = null;

let v4 = 0, bKind = 0;

let vCeil = null, vFloor = null, vPress = 0, v5 = 0;

let consState = 0, lastBuyBar = -10000, lastSellBar = -10000;
let consStopL = null, consStopS = null;

// Snapshot for HUD & live notify()
let snap = null;

const lastEval = confirmClose ? Math.max(-1, n - 2) : n - 1;
const allowBuyShow  = dirFilter === 'Both' || dirFilter === 'Long Only';
const allowSellShow = dirFilter === 'Both' || dirFilter === 'Short Only';

for (let i = 0; i <= lastEval; i++) {
  const c = close[i], o = open[i], h = high[i], l = low[i];
  const a14 = ok(atr14[i]) ? atr14[i] : Math.max(h - l, EPS);
  const a20 = ok(atr20[i]) ? atr20[i] : a14;

  // --- SK1: Turtle ---
  const tRawL = ok(tUEntry[i]) && c > tUEntry[i];
  const tRawS = ok(tDEntry[i]) && c < tDEntry[i];
  const tFsL  = ok(tUFs[i]) && c > tUFs[i];
  const tFsS  = ok(tDFs[i]) && c < tDFs[i];
  const tAppF = tSysMode === 'S1_20_10' && tUseFilt;
  const tBullT = tAppF ? ((tRawL && !tLastWin) || tFsL) : tRawL;
  const tBearT = tAppF ? ((tRawS && !tLastWin) || tFsS) : tRawS;
  const tExitL = v1 === 1 && ((ok(tDExit[i]) && c < tDExit[i]) || (ok(tEntPx) && ok(tEntN) && c <= tEntPx - 2.0 * tEntN));
  const tExitS = v1 === -1 && ((ok(tUExit[i]) && c > tUExit[i]) || (ok(tEntPx) && ok(tEntN) && c >= tEntPx + 2.0 * tEntN));
  if (v1 === 1 && tExitL && !tBearT) { v1 = 0; tEntPx = null; tEntN = null; }
  else if (v1 === -1 && tExitS && !tBullT) { v1 = 0; tEntPx = null; tEntN = null; }
  if (tBullT && v1 !== 1) { v1 = 1; tEntPx = c; tEntN = a20; }
  else if (tBearT && v1 !== -1) { v1 = -1; tEntPx = c; tEntN = a20; }

  if (tVirtDir === 1) {
    if (ok(tVirtPx) && ok(tVirtN) && c <= tVirtPx - 2.0 * tVirtN) { tLastWin = false; tVirtDir = 0; }
    else if (ok(tDExit[i]) && c < tDExit[i]) { tLastWin = c > tVirtPx; tVirtDir = 0; }
  } else if (tVirtDir === -1) {
    if (ok(tVirtPx) && ok(tVirtN) && c >= tVirtPx + 2.0 * tVirtN) { tLastWin = false; tVirtDir = 0; }
    else if (ok(tUExit[i]) && c > tUExit[i]) { tLastWin = c < tVirtPx; tVirtDir = 0; }
  }
  if (tVirtDir === 0) {
    if (tRawL) { tVirtDir = 1; tVirtPx = c; tVirtN = a20; }
    else if (tRawS) { tVirtDir = -1; tVirtPx = c; tVirtN = a20; }
  }

  // --- SK2: Minervini VCP ---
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
  if (v2 === 1 && ok(mEntPx) && ok(mInitSL)) {
    const rkL = mEntPx - mInitSL;
    if (rkL > 0 && c >= mEntPx + 3.0 * rkL) mActSL = Math.max(mActSL, mEntPx);
  }
  if (v2 === -1 && ok(mEntPx) && ok(mInitSS)) {
    const rkS = mInitSS - mEntPx;
    if (rkS > 0 && c <= mEntPx - 3.0 * rkS) mActSS = Math.min(mActSS, mEntPx);
  }
  const mExitL = v2 === 1 && ((ok(mActSL) && c <= mActSL) || (ok(sma50[i]) && c < sma50[i]) || mBlw20 >= 2);
  const mExitS = v2 === -1 && ((ok(mActSS) && c >= mActSS) || (ok(sma50[i]) && c > sma50[i]) || mAbv20 >= 2);
  if (v2 === 1 && mExitL && !mBearT) { v2 = 0; mEntPx = null; mInitSL = null; mActSL = null; }
  else if (v2 === -1 && mExitS && !mBullT) { v2 = 0; mEntPx = null; mInitSS = null; mActSS = null; }
  if (mBullT && v2 !== 1) {
    v2 = 1; mEntPx = c;
    mInitSL = Math.max((ok(mLoT[i]) ? mLoT[i] : c - 1.5 * a14) - 0.1 * a14, c * (1 - mStopPct / 100));
    mActSL = mInitSL; mInitSS = null; mActSS = null;
  } else if (mBearT && v2 !== -1) {
    v2 = -1; mEntPx = c;
    mInitSS = Math.min((ok(mHiT[i]) ? mHiT[i] : c + 1.5 * a14) + 0.1 * a14, c * (1 + mStopPct / 100));
    mActSS = mInitSS; mInitSL = null; mActSL = null;
  }

  // --- SK3: Sperandeo 1-2-3 & 2B ---
  if (ok(sPhArr[i])) {
    sPh2 = sPh1; sXh2 = sXh1; sPh1 = sPhArr[i]; sXh1 = i - sPivR;
    sUsedHi = false; sHiSwAct = false;
    if (v3 === -1 && ok(sActSS)) {
      const trS = sPh1 + 0.25 * a14;
      if (trS < sActSS && trS > c) sActSS = trS;
    }
  }
  if (ok(sPlArr[i])) {
    sPl2 = sPl1; sXl2 = sXl1; sPl1 = sPlArr[i]; sXl1 = i - sPivR;
    sUsedLo = false; sLoSwAct = false;
    if (v3 === 1 && ok(sActSL)) {
      const trL = sPl1 - 0.25 * a14;
      if (trL > sActSL && trL < c) sActSL = trL;
    }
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
      if (i - sLoSwBar <= sMax2b) {
        if (c > sPl1 && c > o) { sBull2b = true; sUsedLo = true; sLoSwAct = false; }
      } else { sLoSwAct = false; }
    }
  }
  let sBear2b = false;
  if (ok(sPh1) && !sUsedHi) {
    if (!sHiSwAct && h > sPh1) { sHiSwAct = true; sHiSwBar = i; sHiSwPx = h; }
    else if (sHiSwAct) { sHiSwPx = Math.max(sHiSwPx, h); }
    if (sHiSwAct) {
      if (i - sHiSwBar <= sMax2b) {
        if (c < sPh1 && c < o) { sBear2b = true; sUsedHi = true; sHiSwAct = false; }
      } else { sHiSwAct = false; }
    }
  }
  const sBullT = sBull123 || sBull2b;
  const sBearT = sBear123 || sBear2b;
  const sExitL = v3 === 1 && ((ok(sActSL) && c < sActSL) || (ok(sPl1) && c < sPl1 && i > sXl1 + sPivR));
  const sExitS = v3 === -1 && ((ok(sActSS) && c > sActSS) || (ok(sPh1) && c > sPh1 && i > sXh1 + sPivR));
  if (v3 === 1 && sExitL && !sBearT) { v3 = 0; sKind = 0; sActSL = null; }
  else if (v3 === -1 && sExitS && !sBullT) { v3 = 0; sKind = 0; sActSS = null; }
  if (sBullT && v3 !== 1) {
    v3 = 1; sKind = sBull123 ? 1 : 2;
    sActSL = (sBull2b && ok(sLoSwPx) ? sLoSwPx : (ok(sPl1) ? sPl1 : l)) - 0.25 * a14;
    sActSS = null;
  } else if (sBearT && v3 !== -1) {
    v3 = -1; sKind = sBear123 ? 1 : 2;
    sActSS = (sBear2b && ok(sHiSwPx) ? sHiSwPx : (ok(sPh1) ? sPh1 : h)) + 0.25 * a14;
    sActSL = null;
  }

  // --- SK4: Bollinger Dual-State ---
  const pb = bPctB[i];
  const osc = ok(bOsc[i]) ? bOsc[i] : 50;
  const oscPrev = i >= 1 && ok(bOsc[i - 1]) ? bOsc[i - 1] : 50;
  const mbSlp = i >= 3 && ok(bMb[i]) && ok(bMb[i - 3]) ? bMb[i] - bMb[i - 3] : 0;
  const bWBot = i >= 2 && ok(bMinPB[i]) && bMinPB[i] < 0.0 && (bPctB[i - 1] < 0.20 || pb < 0.25) && pb > bMinPB[i] + 0.10 && osc > oscPrev && ok(bMinO[i]) && osc > bMinO[i] + 3.0 && c > o;
  const bMTop = (i >= 2 && ok(bMaxPB[i]) && bMaxPB[i] > 1.0 && (pb >= 0.85 || bPctB[i - 1] >= 0.90) && ok(bMaxO[i]) && osc < bMaxO[i] - 3.0 && osc < oscPrev && ok(bHi2[i]) && c < bHi2[i]) || (pb > 0.95 && osc < 55.0 && osc < oscPrev);
  const bHBull = !bMTop && ((pb > 0.55 && pb < 0.95 && mbSlp >= 0 && osc >= 50.0) || (pb >= 0.95 && osc >= 60.0 && osc >= oscPrev - 2.0));
  const bHBear = !bWBot && ((pb < 0.45 && pb > 0.05 && mbSlp <= 0 && osc <= 50.0) || (pb <= 0.05 && osc <= 40.0 && osc <= oscPrev + 2.0));
  if (bMTop) { v4 = -1; bKind = 2; }
  else if (bWBot) { v4 = 1; bKind = 2; }
  else if (bHBull) { v4 = 1; bKind = 1; }
  else if (bHBear) { v4 = -1; bKind = 1; }
  else {
    const sarI = ok(bSar[i]) ? bSar[i] : c;
    if (v4 === 1 && (pb < 0.45 || (sarI > c && pb < 0.50))) { v4 = 0; bKind = 0; }
    else if (v4 === -1 && (pb > 0.55 || (sarI < c && pb > 0.50))) { v4 = 0; bKind = 0; }
  }

  // --- SK5: Coulling VPA ---
  const prevCeil = vCeil, prevFloor = vFloor;
  if (i >= 2) {
    if (high[i - 1] > high[i - 2] && high[i - 1] > h && low[i - 1] > low[i - 2] && low[i - 1] > l) vCeil = high[i - 1];
    if (low[i - 1] < low[i - 2] && low[i - 1] < l && high[i - 1] < high[i - 2] && high[i - 1] < h) vFloor = low[i - 1];
  }
  const hasVol = ok(volume[i]) && ok(vVolSma[i]) && vVolSma[i] > EPS;
  const volRat = hasVol ? volume[i] / vVolSma[i] : 1.0;
  const isVLow = hasVol && volRat < 0.80;
  const isVHi  = hasVol && volRat >= vVolHighM;
  const isVUlt = hasVol && volRat >= 1.80;
  const bRng = Math.max(h - l, EPS);
  const sprRat = a14 > EPS ? bRng / a14 : 1.0;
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
    if (i >= 1 && ok(prevCeil) && c > prevCeil && close[i - 1] <= prevCeil) {
      if (isVHi) vImp += 55;
      else if (isVLow) { vImp -= 20; vTrapB = true; }
    }
    if (i >= 1 && ok(prevFloor) && c < prevFloor && close[i - 1] >= prevFloor) {
      if (isVHi) vImp -= 55;
      else if (isVLow) { vImp += 20; vTrapS = true; }
    }
    vImp = clamp(vImp, -100, 100);
    vPress = clamp(vDecay * vPress + vImp, -100, 100);
  } else {
    vPress = 0;
  }
  v5 = !hasVol ? 0 : (vPress >= 25 && !vTrapB ? 1 : (vPress <= -25 && !vTrapS ? -1 : 0));

  // --- Per-Skill Scores & Reference Stops ---
  const tMid  = ok(tUEntry[i]) && ok(tDEntry[i]) ? (tUEntry[i] + tDEntry[i]) * 0.5 : c;
  const tHalf = ok(tUEntry[i]) && ok(tDEntry[i]) ? Math.max((tUEntry[i] - tDEntry[i]) * 0.5, EPS) : EPS;
  const sc1 = v1 === 1 ? clamp(50 + 25 * (c - (ok(tUEntry[i]) ? tUEntry[i] : c)) / Math.max(a20, EPS), 20, 100)
    : (v1 === -1 ? clamp(-50 - 25 * ((ok(tDEntry[i]) ? tDEntry[i] : c) - c) / Math.max(a20, EPS), -100, -20)
    : clamp(30 * (c - tMid) / tHalf, -30, 30));
  const sl1 = v1 === 1 ? Math.max((ok(tEntPx) ? tEntPx : c) - 2 * (ok(tEntN) ? tEntN : a20), ok(tDExit[i]) ? tDExit[i] : c - 2 * a20)
    : Math.max(c - 2 * a20, ok(tDExit[i]) ? tDExit[i] : c - 2 * a20);
  const ss1 = v1 === -1 ? Math.min((ok(tEntPx) ? tEntPx : c) + 2 * (ok(tEntN) ? tEntN : a20), ok(tUExit[i]) ? tUExit[i] : c + 2 * a20)
    : Math.min(c + 2 * a20, ok(tUExit[i]) ? tUExit[i] : c + 2 * a20);

  const sc2 = clamp((mS2Ok ? 35 : (mS4Ok ? -35 : 0)) + (mS2Ok && mVcpOk ? 25 : (mS4Ok && mVcpOk ? -25 : 0)) + (v2 === 1 ? 40 : (v2 === -1 ? -40 : 0)), -100, 100);
  const sl2 = v2 === 1 && ok(mActSL) ? mActSL : Math.max((ok(mLoT[i]) ? mLoT[i] : c - 1.5 * a14) - 0.1 * a14, c * (1 - mStopPct / 100));
  const ss2 = v2 === -1 && ok(mActSS) ? mActSS : Math.min((ok(mHiT[i]) ? mHiT[i] : c + 1.5 * a14) + 0.1 * a14, c * (1 + mStopPct / 100));

  const sc3 = v3 === 1 ? (sKind === 1 ? 85 : 70) : (v3 === -1 ? (sKind === 1 ? -85 : -70) : 0);
  const sl3 = v3 === 1 && ok(sActSL) ? sActSL : (ok(sPl1) ? sPl1 : l) - 0.25 * a14;
  const ss3 = v3 === -1 && ok(sActSS) ? sActSS : (ok(sPh1) ? sPh1 : h) + 0.25 * a14;

  const bRawSc = clamp(60 * clamp(2 * (pb - 0.5), -1.2, 1.2) + 0.8 * (osc - 50), -100, 100);
  const sc4 = v4 === 1 && bKind === 2 ? 90 : (v4 === -1 && bKind === 2 ? -90 : (v4 === 1 ? Math.max(20, bRawSc) : (v4 === -1 ? Math.min(-20, bRawSc) : bRawSc)));
  const bSarL = ok(bSar[i]) && bSar[i] < c ? bSar[i] : (ok(bLb[i]) ? bLb[i] : c - 2 * a14);
  const bSarS = ok(bSar[i]) && bSar[i] > c ? bSar[i] : (ok(bUb[i]) ? bUb[i] : c + 2 * a14);
  const sl4 = bKind === 2 && v4 === 1 ? Math.max((ok(bLo6[i]) ? bLo6[i] : l) - 0.2 * a14, bSarL) : Math.max((ok(bMb[i]) ? bMb[i] : c) - 0.5 * a14, bSarL);
  const ss4 = bKind === 2 && v4 === -1 ? Math.min((ok(bHi6[i]) ? bHi6[i] : h) + 0.2 * a14, bSarS) : Math.min((ok(bMb[i]) ? bMb[i] : c) + 0.5 * a14, bSarS);

  const sc5 = vPress;
  const sl5 = ok(vFloor) && vFloor < c ? Math.max(vFloor - 0.25 * a14, c - 2 * a14) : l - 1.5 * a14;
  const ss5 = ok(vCeil) && vCeil > c ? Math.min(vCeil + 0.25 * a14, c + 2 * a14) : h + 1.5 * a14;

  // --- Consensus Aggregation ---
  const activeCnt  = (en1 ? 1 : 0) + (en2 ? 1 : 0) + (en3 ? 1 : 0) + (en4 ? 1 : 0) + (en5 ? 1 : 0);
  const bullVotes  = (en1 && v1 === 1 ? 1 : 0) + (en2 && v2 === 1 ? 1 : 0) + (en3 && v3 === 1 ? 1 : 0) + (en4 && v4 === 1 ? 1 : 0) + (en5 && v5 === 1 ? 1 : 0);
  const bearVotes  = (en1 && v1 === -1 ? 1 : 0) + (en2 && v2 === -1 ? 1 : 0) + (en3 && v3 === -1 ? 1 : 0) + (en4 && v4 === -1 ? 1 : 0) + (en5 && v5 === -1 ? 1 : 0);
  const totWeight  = (en1 ? w1 : 0) + (en2 ? w2 : 0) + (en3 ? w3 : 0) + (en4 ? w4 : 0) + (en5 ? w5 : 0);
  const bullWeight = (en1 && v1 === 1 ? w1 : 0) + (en2 && v2 === 1 ? w2 : 0) + (en3 && v3 === 1 ? w3 : 0) + (en4 && v4 === 1 ? w4 : 0) + (en5 && v5 === 1 ? w5 : 0);
  const bearWeight = (en1 && v1 === -1 ? w1 : 0) + (en2 && v2 === -1 ? w2 : 0) + (en3 && v3 === -1 ? w3 : 0) + (en4 && v4 === -1 ? w4 : 0) + (en5 && v5 === -1 ? w5 : 0);
  const netScore   = totWeight > EPS ? ((en1 ? w1 * sc1 : 0) + (en2 ? w2 * sc2 : 0) + (en3 ? w3 * sc3 : 0) + (en4 ? w4 * sc4 : 0) + (en5 ? w5 * sc5 : 0)) / totWeight : 0;

  const rawBull = voteMode === 'Count' ? (bullVotes >= minVotes && bullVotes > bearVotes) : (bullWeight >= minWeight && bullWeight > bearWeight);
  const rawBear = voteMode === 'Count' ? (bearVotes >= minVotes && bearVotes > bullVotes) : (bearWeight >= minWeight && bearWeight > bullWeight);

  const dynStopL = aggStopLong([
    { use: en1 && v1 === 1, stop: sl1 },
    { use: en2 && v2 === 1, stop: sl2 },
    { use: en3 && v3 === 1, stop: sl3 },
    { use: en4 && v4 === 1, stop: sl4 },
    { use: en5 && v5 === 1, stop: sl5 },
  ], stopMode, c, a14);

  const dynStopS = aggStopShort([
    { use: en1 && v1 === -1, stop: ss1 },
    { use: en2 && v2 === -1, stop: ss2 },
    { use: en3 && v3 === -1, stop: ss3 },
    { use: en4 && v4 === -1, stop: ss4 },
    { use: en5 && v5 === -1, stop: ss5 },
  ], stopMode, c, a14);

  if (consState === 1 && (bullVotes <= exitVotes || rawBear || (ok(consStopL) && c <= consStopL))) {
    consState = 0; consStopL = null;
  } else if (consState === -1 && (bearVotes <= exitVotes || rawBull || (ok(consStopS) && c >= consStopS))) {
    consState = 0; consStopS = null;
  }

  let firedBuy = false, firedSell = false;
  if (rawBull && consState !== 1 && (i - lastBuyBar >= cooldownBars)) {
    consState = 1; lastBuyBar = i; consStopL = dynStopL; consStopS = null;
    firedBuy = allowBuyShow;
  } else if (rawBear && consState !== -1 && (i - lastSellBar >= cooldownBars)) {
    consState = -1; lastSellBar = i; consStopS = dynStopS; consStopL = null;
    firedSell = allowSellShow;
  } else if (consState === 1 && ok(consStopL) && dynStopL > consStopL && dynStopL < c) {
    consStopL = dynStopL;
  } else if (consState === -1 && ok(consStopS) && dynStopS < consStopS && dynStopS > c) {
    consStopS = dynStopS;
  }

  buyMarkers[i]  = firedBuy;
  sellMarkers[i] = firedSell;
  if (showStop) {
    stopLongLine[i]  = consState === 1 ? consStopL : null;
    stopShortLine[i] = consState === -1 ? consStopS : null;
  }

  if (i === lastEval) {
    const votersFor = (dir) => {
      const list = [];
      if (en1 && v1 === dir) list.push('Turtle');
      if (en2 && v2 === dir) list.push('VCP');
      if (en3 && v3 === dir) list.push('123/2B');
      if (en4 && v4 === dir) list.push('BB');
      if (en5 && v5 === dir) list.push('VPA');
      return list;
    };
    snap = {
      i, c, v1, v2, v3, v4, v5, sc1, sc2, sc3, sc4, sc5,
      sl1, ss1, sl2, ss2, sl3, ss3, sl4, ss4, sl5, ss5,
      activeCnt, bullVotes, bearVotes, netScore, consState,
      refStop: consState === 1 ? (ok(consStopL) ? consStopL : dynStopL) : (consState === -1 ? (ok(consStopS) ? consStopS : dynStopS) : dynStopL),
      firedBuy, firedSell,
      bullList: votersFor(1),
      bearList: votersFor(-1),
    };
  }
}

// ── 5. Plots, Markers, HUD Table & Live Desktop notify() ────────────────────
plot(stopLongLine, { title: 'Consensus Long Stop', color: '#26A69A', width: 2, style: 'step' });
plot(stopShortLine, { title: 'Consensus Short Stop', color: '#EF5350', width: 2, style: 'step' });

marker(buyMarkers, { position: 'below', shape: 'up', color: '#089981', text: 'BUY' });
marker(sellMarkers, { position: 'above', shape: 'down', color: '#F23645', text: 'SELL' });

const fmtVote = (en, v) => (!en ? 'OFF' : (v === 1 ? 'BUY (+1)' : (v === -1 ? 'SELL (-1)' : 'WAIT (0)')));
const fmtPx   = (x) => (ok(x) ? x.toFixed(2) : '-');
const fmtSc   = (x) => { const v = Math.round(x); return v === 0 ? '0' : String(v); };

if (snap && showTable && typeof draw !== 'undefined' && draw && typeof draw.table === 'function') {
  const banner = snap.consState === 1 ? 'CONSENSUS BUY' : (snap.consState === -1 ? 'CONSENSUS SELL' : 'WAIT');
  const distP  = snap.c > EPS ? (Math.abs(snap.c - snap.refStop) / snap.c * 100).toFixed(2) + '%' : '-';
  draw.table([
    ['5-School Consensus', 'Vote', 'Score', 'Stop'],
    ['1. Turtle', fmtVote(en1, snap.v1), en1 ? fmtSc(snap.sc1) : '-', en1 ? fmtPx(snap.v1 === -1 ? snap.ss1 : snap.sl1) : '-'],
    ['2. Minervini VCP', fmtVote(en2, snap.v2), en2 ? fmtSc(snap.sc2) : '-', en2 ? fmtPx(snap.v2 === -1 ? snap.ss2 : snap.sl2) : '-'],
    ['3. Sperandeo 123/2B', fmtVote(en3, snap.v3), en3 ? fmtSc(snap.sc3) : '-', en3 ? fmtPx(snap.v3 === -1 ? snap.ss3 : snap.sl3) : '-'],
    ['4. Bollinger Stat', fmtVote(en4, snap.v4), en4 ? fmtSc(snap.sc4) : '-', en4 ? fmtPx(snap.v4 === -1 ? snap.ss4 : snap.sl4) : '-'],
    ['5. Coulling VPA', fmtVote(en5, snap.v5), en5 ? fmtSc(snap.sc5) : '-', en5 ? fmtPx(snap.v5 === -1 ? snap.ss5 : snap.sl5) : '-'],
    ['Votes (B/S)', `${snap.bullVotes}/${snap.bearVotes} of ${snap.activeCnt}`, `Net ${snap.netScore.toFixed(1)}`, voteMode === 'Count' ? `Min>=${minVotes}` : `Wt>=${minWeight}`],
    ['Status', banner, 'Ref Stop', `${fmtPx(snap.refStop)} (${distP})`],
  ], { position: 'topRight', fontSize: 10 });
}

if (snap && enNotify && typeof notify === 'function') {
  const barTs = ok(time[snap.i]) ? time[snap.i] : snap.i;
  if (snap.firedBuy) {
    const key = `cons-buy-${barTs}`;
    const msg = `BUY (${snap.bullVotes}/${snap.activeCnt}: ${snap.bullList.join(',')}) @ ${fmtPx(snap.c)} | SL ${fmtPx(snap.refStop)}`;
    notify(key, msg.slice(0, 200));
  } else if (snap.firedSell) {
    const key = `cons-sell-${barTs}`;
    const msg = `SELL (${snap.bearVotes}/${snap.activeCnt}: ${snap.bearList.join(',')}) @ ${fmtPx(snap.c)} | SL ${fmtPx(snap.refStop)}`;
    notify(key, msg.slice(0, 200));
  }
}
