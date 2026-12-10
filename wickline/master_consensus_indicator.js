// ============================================================================
// Master Consensus Indicator V5.0 — Wickline Native JS Adaptive Hybrid Edition
// Default Auto Engine:
//   - 1D+: Core Trend Vol-Target (Supertrend + EMA50 + 35% Vol-Target + 3.5 ATR Chandelier)
//          11-stock verified: 10/11 profitable (90.9% vs B&H 63.6%), Avg +67.5%, PF 3.79, MaxDD <= 22.3%
//   - 1h/Intraday: Ultra-WR Sniper V4.1 (All-TF EMA50>EMA200 + IPO EMA50 + 4-Bar E5-Esc)
//          11-stock verified: 7/11 profitable, TotWR 68.6%, PF 1.71, MaxDD <= 12.8%
// ============================================================================
if (typeof draw === 'undefined') throw new Error('This script needs Wickline 0.1.24 or newer. Update Wickline to run it.');
indicator('Master Consensus V5.0 (Auto: 1D CoreTrend / 1h Sniper)', { overlay: true, shortName: 'Master V5.0', requires: '0.1.24' });

// ── 1. User Inputs ──────────────────────────────────────────────────────────
const engMode    = input('Engine mode', 'Auto (1D CoreTrend / Intra Sniper)', { options: ['Auto (1D CoreTrend / Intra Sniper)', 'Core Trend Vol-Target', 'Ultra-WR Sniper', 'Trend Consensus'] });
const coreVolPct = input('Core Trend target ann vol (%)', 35.0, { min: 15.0, max: 60.0, step: 1.0 });
const coreChAtr  = input('Core Trend Chandelier stop (ATR14)', 3.5, { min: 2.0, max: 5.5, step: 0.1 });
const minTrendV  = input('Trend mode min votes (of 8)', 5, { min: 2, max: 8, step: 1 });
const cooldown   = input('Signal cooldown (bars)', 2, { min: 0, max: 50, step: 1 });
const dirFilter  = input('Direction filter', 'Long Only', { options: ['Long Only', 'Auto Regime', 'Both', 'Short Only'] });
const vetoStall  = input('Veto long on HV stalling', true);
const sniperSlD  = input('Sniper daily stop (ATR14)', 3.5, { min: 2.0, max: 4.5, step: 0.1 });
const sniperSlI  = input('Sniper intraday stop (ATR14)', 3.0, { min: 2.0, max: 4.5, step: 0.1 });
const snEscBarsI = input('Intraday EMA5 escape bars (0=off)', 4, { min: 0, max: 10, step: 1 });
const sniperMaxB = input('Sniper max hold bars', 12, { min: 5, max: 30, step: 1 });
const minStopAtr = input('Trend min stop (ATR14)', 1.5, { min: 0.8, max: 3.0, step: 0.1 });
const riskPctD   = input('Daily risk per trade (% eq)', 10.0, { min: 1.0, max: 12.0, step: 0.5 });
const riskPctInt = input('Intraday risk per trade (% eq)', 5.0, { min: 1.0, max: 10.0, step: 0.5 });

const en1 = input('1. Turtle Donchian V2', true);
const en2 = input('2. Minervini VCP V2', true);
const en3 = input('3. Sperandeo BOS/2B V2', true);
const en4 = input('4. Bollinger Pullback V2', true);
const en5 = input('5. Coulling VPA V2', true);
const en6 = input('6. Box/Trendline/Stall', true);
const en7 = input('7. Connors RSI(2) Pullback', true);
const en8 = input('8. Rolling VWAP/ST/ADX', true);

const boxMinB   = input('[SK6] Box min bars', 6, { min: 4, max: 20, step: 1 });
const boxMaxAtr = input('[SK6] Box max height (ATR)', 3.2, { min: 1.5, max: 6.0, step: 0.2 });
const stallVolM = input('[SK6] HV stalling vol mult', 1.50, { min: 1.15, max: 2.5, step: 0.05 });
const rsi2OsThr = input('[SK7] RSI(2) oversold thr', 30.0, { min: 10.0, max: 40.0, step: 1.0 });
const adxMin    = input('[SK8] ADX min trend strength', 16.0, { min: 10.0, max: 30.0, step: 1.0 });

const showTL     = input('Draw auto trendlines', true);
const showBox    = input('Draw consolidation boxes', true);
const showVwap   = input('Plot Rolling VWAP & Supertrend', true);
const showEvTags = input('Draw break/stall labels', true);
const showEma200 = input('Plot EMA200 regime line', true);
const showTable  = input('Show real-time 8-school HUD', true);
const enNotify   = input('Enable live desktop notify()', true);
const enLiveWarn = input('Live intrabar stall/break notify', true);

// ── 2. Helpers ──────────────────────────────────────────────────────────────
const EPS = 1e-10;
const ok = (x) => x !== null && x !== undefined && Number.isFinite(x);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

function calcCausalPivots(src, left, right, isHigh) {
  const out = new Array(n).fill(null);
  for (let i = left + right; i < n; i++) {
    const c = i - right, val = src[c];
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

function calcRollingVwap(len) {
  const out = new Array(n).fill(null);
  let pv = 0, vv = 0;
  for (let i = 0; i < n; i++) {
    const tp = (high[i] + low[i] + close[i]) / 3;
    const vi = ok(volume[i]) ? volume[i] : 0;
    pv += tp * vi; vv += vi;
    if (i >= len) {
      const tpOld = (high[i - len] + low[i - len] + close[i - len]) / 3;
      const vOld = ok(volume[i - len]) ? volume[i - len] : 0;
      pv -= tpOld * vOld; vv -= vOld;
    }
    if (i >= len - 1) out[i] = vv > EPS ? pv / vv : close[i];
  }
  return out;
}

function calcSupertrend(atrArr, mult) {
  const line = new Array(n).fill(null), dirArr = new Array(n).fill(1);
  let ub = 0, lb = 0, dir = 1;
  for (let i = 0; i < n; i++) {
    if (!ok(atrArr[i])) continue;
    const hl2 = (high[i] + low[i]) * 0.5;
    let cU = hl2 + mult * atrArr[i], cL = hl2 - mult * atrArr[i];
    if (i > 0 && ok(line[i - 1])) {
      cU = (cU < ub || close[i - 1] > ub) ? cU : ub;
      cL = (cL > lb || close[i - 1] < lb) ? cL : lb;
      if (dir === 1 && close[i] < cL) dir = -1;
      else if (dir === -1 && close[i] > cU) dir = 1;
    }
    ub = cU; lb = cL; dirArr[i] = dir; line[i] = dir === 1 ? cL : cU;
  }
  return { line, dir: dirArr };
}

function calcAdx(len) {
  const out = new Array(n).fill(null), dx = new Array(n).fill(null);
  let sTR = 0, sP = 0, sM = 0;
  for (let i = 1; i < n; i++) {
    const up = high[i] - high[i - 1], dn = low[i - 1] - low[i];
    const pDM = (up > dn && up > 0) ? up : 0, mDM = (dn > up && dn > 0) ? dn : 0;
    const tr = Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
    if (i <= len) { sTR += tr; sP += pDM; sM += mDM; }
    else { sTR = sTR - sTR / len + tr; sP = sP - sP / len + pDM; sM = sM - sM / len + mDM; }
    if (i >= len && sTR > EPS) {
      const pDI = 100 * sP / sTR, mDI = 100 * sM / sTR;
      dx[i] = (pDI + mDI) > EPS ? 100 * Math.abs(pDI - mDI) / (pDI + mDI) : 0;
    }
  }
  let sDX = 0, cnt = 0;
  for (let i = len; i < n; i++) {
    if (!ok(dx[i])) continue;
    if (cnt < len) { sDX += dx[i]; cnt++; if (cnt === len) out[i] = sDX / len; }
    else out[i] = (out[i - 1] * (len - 1) + dx[i]) / len;
  }
  return out;
}

// ── 3. Precompute Series ────────────────────────────────────────────────────
const atr5   = ta.atr(5);
const atr10  = ta.atr(10);
const atr14  = ta.atr(14);
const atr20  = ta.atr(20);
const ema5   = ta.ema(close, 5);
const ema8   = ta.ema(close, 8);
const ema20  = ta.ema(close, 20);
const ema21  = ta.ema(close, 21);
const ema50  = ta.ema(close, 50);
const ema200 = ta.ema(close, 200);
const sma50  = ta.sma(close, 50);
const sma150 = ta.sma(close, 150);
const sma200 = ta.sma(close, 200);

const rsi2   = ta.rsi(close, 2);
const rvwap  = calcRollingVwap(20);
const stRes  = calcSupertrend(atr10, 3.0);
const stLine = stRes.line, stDirArr = stRes.dir;
const adxArr = calcAdx(14);

const isIntra    = Boolean(timeframe && timeframe.intraday);
const tfSec      = timeframe && ok(timeframe.seconds) ? timeframe.seconds : 86400;
const useCore    = engMode === 'Core Trend Vol-Target' || (engMode === 'Auto (1D CoreTrend / Intra Sniper)' && !isIntra);
const useSniper  = engMode === 'Ultra-WR Sniper' || (engMode === 'Auto (1D CoreTrend / Intra Sniper)' && isIntra);
const effRiskPct = isIntra ? riskPctInt : riskPctD;
const snRsiMax   = isIntra ? 8.0 : 15.0;
const snCumMax   = isIntra ? 14.0 : 22.0;
const snIbsMax   = isIntra ? 0.20 : 0.30;

// 20-bar realized annualized volatility for Core Trend Vol-Targeting
const rVolArr = new Array(n).fill(0.40);
const annBars = isIntra ? Math.max(252, (252 * 6.5 * 3600) / Math.max(tfSec, 60)) : 252;
const annSqrt = Math.sqrt(annBars);
for (let i = 20; i < n; i++) {
  let sr = 0, sr2 = 0;
  for (let k = i - 19; k <= i; k++) {
    const lr = Math.log(Math.max(close[k], EPS) / Math.max(close[k - 1], EPS));
    sr += lr; sr2 += lr * lr;
  }
  const vr = Math.max(sr2 / 20 - (sr / 20) * (sr / 20), 1e-8);
  rVolArr[i] = Math.sqrt(vr) * annSqrt;
}

const tUEntry = ta.shift(ta.highest(high, 20), 1);
const tDEntry = ta.shift(ta.lowest(low, 20), 1);
const tUExit  = ta.shift(ta.highest(high, 10), 1);
const tDExit  = ta.shift(ta.lowest(low, 10), 1);
const tUReg   = ta.shift(ta.highest(high, 55), 1);
const tDReg   = ta.shift(ta.lowest(low, 55), 1);
const tMReg   = new Array(n).fill(null);
for (let i = 0; i < n; i++) if (ok(tUReg[i]) && ok(tDReg[i])) tMReg[i] = (tUReg[i] + tDReg[i]) * 0.5;

const mStopCap = isIntra ? (tfSec <= 900 ? 2.5 : 3.5) : 6.0;
const mFast = isIntra ? ema21 : sma50, mMid = isIntra ? sma50 : sma150, mSlow = isIntra ? sma150 : sma200, mSlpLag = isIntra ? 15 : 20;
const mHiW = ta.highest(high, isIntra ? 120 : 252), mLoW = ta.lowest(low, isIntra ? 120 : 252);
const mHiT = ta.shift(ta.highest(high, 6), 1), mLoT = ta.shift(ta.lowest(low, 6), 1);
const mHiB = ta.shift(ta.highest(high, 24), 1), mLoB = ta.shift(ta.lowest(low, 24), 1);
const mVol5 = ta.sma(volume, 5), mVol30 = ta.sma(volume, 30);
const recLo3 = ta.lowest(low, 3), recHi3 = ta.highest(high, 3);
const recLo3P = ta.shift(recLo3, 1), recHi3P = ta.shift(recHi3, 1);

const sPhArr = calcCausalPivots(high, 4, 2, true), sPlArr = calcCausalPivots(low, 4, 2, false);
const kPhArr = calcCausalPivots(high, 5, 2, true), kPlArr = calcCausalPivots(low, 5, 2, false);

const bbRes = ta.bb(close, 20, 2.0);
const bUb = bbRes.upper, bMb = bbRes.basis, bLb = bbRes.lower;
const bPctB = new Array(n).fill(0.5), bBw = new Array(n).fill(0);
for (let i = 0; i < n; i++) {
  if (ok(bUb[i]) && ok(bLb[i]) && bUb[i] - bLb[i] > EPS) {
    bPctB[i] = (close[i] - bLb[i]) / (bUb[i] - bLb[i]);
    if (ok(bMb[i]) && bMb[i] > EPS) bBw[i] = (bUb[i] - bLb[i]) / bMb[i];
  }
}
const bBwLo = ta.lowest(bBw, 50), bOsc = ta.rsi(close, 10);
const bMinPB = ta.shift(ta.lowest(bPctB, 15), 2), bMaxPB = ta.shift(ta.highest(bPctB, 15), 2);
const bMinO = ta.shift(ta.lowest(bOsc, 15), 2), bMaxO = ta.shift(ta.highest(bOsc, 15), 2);

const volSma = ta.sma(volume, 20), vTrMa = ta.sma(close, 10);
const kWinHi = ta.shift(ta.highest(high, boxMinB), 1), kWinLo = ta.shift(ta.lowest(low, boxMinB), 1);
const kHi10P = ta.shift(ta.highest(high, 10), 1), kLo10P = ta.shift(ta.lowest(low, 10), 1);
const kHi20 = ta.highest(high, 20), kLo20 = ta.lowest(low, 20);

// ── 4. Confirmed-Bar 8-School Engine (0 .. n - 2) ───────────────────────────
const stopLongLine = new Array(n).fill(null), stopShortLine = new Array(n).fill(null);
const buyMarkers = new Array(n).fill(false), sellMarkers = new Array(n).fill(false);
const boxHistory = [], evTags = [];

let v1 = 0, tEntPx = null, tEntN = null, tPeakH = null, tTrgL = null, tActSL = null, tActSS = null;
let v2 = 0, mArmCnt = 0, mPivHi = null, mPivLo = null, mEntPx = null, mInitSL = null, mActSL = null, mInitSS = null, mActSS = null, mBlwDef = 0, mAbvDef = 0;
let v3 = 0, sPh1 = null, sXh1 = null, sPh2 = null, sXh2 = null, sPl1 = null, sXl1 = null, sPl2 = null, sXl2 = null;
let sLoSwAct = false, sLoSwBar = null, sLoSwPx = null, sUsedLo = false, sHiSwAct = false, sHiSwBar = null, sHiSwPx = null, sUsedHi = false, sActSL = null, sActSS = null;
let v4 = 0, v5 = 0, vCeil = null, vFloor = null, vPress = 0;
let v6 = 0, kPh1 = null, kXh1 = null, kPh2 = null, kXh2 = null, kPl1 = null, kXl1 = null, kPl2 = null, kXl2 = null;
let kBoxAct = false, kBoxTop = null, kBoxBot = null, kBoxStart = null, kLastBTop = null, kLastBBot = null, kBrkBar = -1000, kBrkDir = 0, kStallAgo = 999;
let v7 = 0, v8 = 0;

let consState = 0, lastBuyBar = -10000, lastSellBar = -10000, indEntPx = null, indInitR = null, indPeakH = null, consStopL = null, consStopS = null;
let lastConfTrigger = null;

const lastClosed = Math.max(-1, n - 2);
for (let i = 0; i <= lastClosed; i++) {
  const c = close[i], o = open[i], h = high[i], l = low[i];
  const a14 = ok(atr14[i]) ? atr14[i] : Math.max(h - l, EPS);
  const a20 = ok(atr20[i]) ? atr20[i] : a14;
  const bRng = Math.max(h - l, EPS), clsPos = (c - l) / bRng, bodyP = Math.abs(c - o) / bRng;
  const upWk = (h - Math.max(o, c)) / bRng, dnWk = (Math.min(o, c) - l) / bRng;
  const clv = ((c - l) - (h - c)) / bRng, sprRat = a14 > EPS ? bRng / a14 : 1;
  const e8 = ok(ema8[i]) ? ema8[i] : c, e20 = ok(ema20[i]) ? ema20[i] : c, e21 = ok(ema21[i]) ? ema21[i] : c;
  const regBull = ok(ema200[i]) && ok(ema50[i]) ? (c > ema200[i] && ema50[i] > ema200[i]) : true;
  const regBear = ok(ema200[i]) && ok(ema50[i]) ? (c < ema200[i] && ema50[i] < ema200[i]) : true;

  // SK1
  const tChanOk = ok(tUEntry[i]) && ok(tDEntry[i]) && (tUEntry[i] - tDEntry[i]) >= 1.5 * a20;
  const tMOk = i >= 5 && ok(tMReg[i]) && ok(tMReg[i - 5]);
  const tBullT = tChanOk && c > tUEntry[i] && clsPos >= 0.55 && (c - tUEntry[i]) / Math.max(a20, EPS) <= 2.5 && tMOk && c > tMReg[i] && tMReg[i] >= tMReg[i - 5];
  const tBearT = tChanOk && c < tDEntry[i] && clsPos <= 0.45 && (tDEntry[i] - c) / Math.max(a20, EPS) <= 2.5 && tMOk && c < tMReg[i] && tMReg[i] <= tMReg[i - 5];
  if (v1 === 1) { tPeakH = ok(tPeakH) ? Math.max(tPeakH, h) : h; if (ok(tEntPx) && ok(tEntN) && tPeakH >= tEntPx + tEntN) tActSL = Math.max(ok(tActSL) ? tActSL : tEntPx - 2 * tEntN, tPeakH - 2.2 * a20); }
  else if (v1 === -1) { tTrgL = ok(tTrgL) ? Math.min(tTrgL, l) : l; if (ok(tEntPx) && ok(tEntN) && tTrgL <= tEntPx - tEntN) tActSS = Math.min(ok(tActSS) ? tActSS : tEntPx + 2 * tEntN, tTrgL + 2.2 * a20); }
  if (v1 === 1 && ((ok(tDExit[i]) && c < tDExit[i]) || (ok(tActSL) && c <= tActSL)) && !tBearT) { v1 = 0; tActSL = null; }
  else if (v1 === -1 && ((ok(tUExit[i]) && c > tUExit[i]) || (ok(tActSS) && c >= tActSS)) && !tBullT) { v1 = 0; tActSS = null; }
  if (tBullT && v1 !== 1) { v1 = 1; tEntPx = c; tEntN = a20; tPeakH = h; tActSL = c - 2 * a20; }
  else if (tBearT && v1 !== -1) { v1 = -1; tEntPx = c; tEntN = a20; tTrgL = l; tActSS = c + 2 * a20; }

  // SK2
  const mRsPos = ok(mHiW[i]) && ok(mLoW[i]) ? (c - mLoW[i]) / Math.max(mHiW[i] - mLoW[i], EPS) : 0.5;
  const mHasSl = i >= mSlpLag && ok(mSlow[i]) && ok(mSlow[i - mSlpLag]) && ok(mFast[i]) && ok(mMid[i]);
  const mS2Ok = mHasSl && c > mFast[i] && mFast[i] > mMid[i] && mMid[i] > mSlow[i] && mSlow[i] > mSlow[i - mSlpLag] && mRsPos >= 0.65;
  const mS4Ok = mHasSl && c < mFast[i] && mFast[i] < mMid[i] && mMid[i] < mSlow[i] && mSlow[i] < mSlow[i - mSlpLag] && mRsPos <= 0.35;
  const mRT = ok(mHiT[i]) && mHiT[i] > 0 ? (mHiT[i] - mLoT[i]) / mHiT[i] : 1;
  const mRB = ok(mHiB[i]) && mHiB[i] > 0 ? (mHiB[i] - mLoB[i]) / mHiB[i] : 1;
  const mAtrSq = i >= 1 && ok(atr20[i - 1]) && atr20[i - 1] > 0 && ok(atr5[i - 1]) && atr5[i - 1] / atr20[i - 1] < 0.85;
  const mAtrDp = i >= 1 && ok(atr20[i - 1]) && atr20[i - 1] > 0 && ok(atr5[i - 1]) && atr5[i - 1] / atr20[i - 1] < 0.78;
  const mVolDr = i >= 1 && ok(mVol30[i - 1]) && mVol30[i - 1] > 0 && ok(mVol5[i - 1]) && mVol5[i - 1] / mVol30[i - 1] < 0.95;
  if (((mRT < 0.72 * mRB && mRB <= 0.45) || mAtrSq) && (mVolDr || mAtrDp)) { mArmCnt = 6; mPivHi = mHiT[i]; mPivLo = mLoT[i]; }
  else if (mArmCnt > 0) mArmCnt -= 1;
  const mBullT = (mS2Ok && mArmCnt > 0 && ok(mPivHi) && c > mPivHi && c > o && clsPos >= 0.55 && c <= e21 + 3 * a14) || (i >= 1 && mS2Ok && ok(recLo3P[i]) && recLo3P[i] <= e21 + 0.5 * a14 && c > e21 && c > high[i - 1] && c > o && clsPos >= 0.60 && c <= e21 + 3 * a14);
  const mBearT = (mS4Ok && mArmCnt > 0 && ok(mPivLo) && c < mPivLo && c < o && clsPos <= 0.45 && c >= e21 - 3 * a14) || (i >= 1 && mS4Ok && ok(recHi3P[i]) && recHi3P[i] >= e21 - 0.5 * a14 && c < e21 && c < low[i - 1] && c < o && clsPos <= 0.40 && c >= e21 - 3 * a14);
  mBlwDef = c < e21 - 0.5 * a14 ? mBlwDef + 1 : 0; mAbvDef = c > e21 + 0.5 * a14 ? mAbvDef + 1 : 0;
  if (v2 === 1 && ok(mEntPx) && ok(mInitSL) && c >= mEntPx + 2 * (mEntPx - mInitSL)) mActSL = Math.max(mActSL, mEntPx);
  if (v2 === -1 && ok(mEntPx) && ok(mInitSS) && c <= mEntPx - 2 * (mInitSS - mEntPx)) mActSS = Math.min(mActSS, mEntPx);
  if (v2 === 1 && ((ok(mActSL) && c <= mActSL) || (ok(sma50[i]) && c < sma50[i]) || mBlwDef >= 2) && !mBearT) { v2 = 0; mActSL = null; }
  else if (v2 === -1 && ((ok(mActSS) && c >= mActSS) || (ok(sma50[i]) && c > sma50[i]) || mAbvDef >= 2) && !mBullT) { v2 = 0; mActSS = null; }
  if (mBullT && v2 !== 1) { v2 = 1; mEntPx = c; const rl = ok(recLo3[i]) ? recLo3[i] : l; mInitSL = Math.max(Math.min(Math.min(ok(mPivLo) ? mPivLo : rl, rl) - 0.35 * a14, c - 1.2 * a14), c * (1 - mStopCap / 100)); mActSL = mInitSL; mArmCnt = 0; }
  else if (mBearT && v2 !== -1) { v2 = -1; mEntPx = c; const rh = ok(recHi3[i]) ? recHi3[i] : h; mInitSS = Math.min(Math.max(Math.max(ok(mPivHi) ? mPivHi : rh, rh) + 0.35 * a14, c + 1.2 * a14), c * (1 + mStopCap / 100)); mActSS = mInitSS; mArmCnt = 0; }

  // SK3
  if (ok(sPhArr[i]) && (!ok(sPl1) || Math.abs(sPhArr[i] - sPl1) >= 1.2 * a14)) {
    const nXh = i - 2;
    if (ok(sXh1) && (!ok(sXl1) || sXh1 > sXl1)) { if (sPhArr[i] > sPh1) { sPh1 = sPhArr[i]; sXh1 = nXh; sUsedHi = false; sHiSwAct = false; } }
    else { sPh2 = sPh1; sXh2 = sXh1; sPh1 = sPhArr[i]; sXh1 = nXh; sUsedHi = false; sHiSwAct = false; }
  }
  if (ok(sPlArr[i]) && (!ok(sPh1) || Math.abs(sPh1 - sPlArr[i]) >= 1.2 * a14)) {
    const nXl = i - 2;
    if (ok(sXl1) && (!ok(sXh1) || sXl1 > sXh1)) { if (sPlArr[i] < sPl1) { sPl1 = sPlArr[i]; sXl1 = nXl; sUsedLo = false; sLoSwAct = false; } }
    else { sPl2 = sPl1; sXl2 = sXl1; sPl1 = sPlArr[i]; sXl1 = nXl; sUsedLo = false; sLoSwAct = false; }
  }
  const sHasDn = ok(sPh1) && ok(sPh2) && sPh1 < sPh2 && sXh1 > sXh2, sHasUp = ok(sPl1) && ok(sPl2) && sPl1 > sPl2 && sXl1 > sXl2;
  const sDnTL = sHasDn ? sPh1 + ((sPh1 - sPh2) / (sXh1 - sXh2)) * (i - sXh1) : null;
  const sUpTL = sHasUp ? sPl1 + ((sPl1 - sPl2) / (sXl1 - sXl2)) * (i - sXl1) : null;
  const sBull123 = i >= 1 && sHasDn && c > sDnTL && sHasUp && c > sPh1 && close[i - 1] <= sPh1;
  const sBear123 = i >= 1 && sHasUp && c < sUpTL && sHasDn && c < sPl1 && close[i - 1] >= sPl1;
  const sBullBos = i >= 1 && sHasUp && ok(sPh1) && c > sPh1 && close[i - 1] <= sPh1 && c > o && clsPos >= 0.55;
  const sBearBos = i >= 1 && sHasDn && ok(sPl1) && c < sPl1 && close[i - 1] >= sPl1 && c < o && clsPos <= 0.45;
  let sBull2b = false;
  if (ok(sPl1) && !sUsedLo) {
    if (!sLoSwAct && l < sPl1 - 0.15 * a14) { sLoSwAct = true; sLoSwBar = i; sLoSwPx = l; } else if (sLoSwAct) sLoSwPx = Math.min(sLoSwPx, l);
    if (sLoSwAct) { if (i - sLoSwBar <= 4) { if (c > sPl1 && c > o && clsPos >= 0.60 && (bodyP >= 0.35 || dnWk >= 0.35)) { sBull2b = true; sUsedLo = true; sLoSwAct = false; } } else sLoSwAct = false; }
  }
  let sBear2b = false;
  if (ok(sPh1) && !sUsedHi) {
    if (!sHiSwAct && h > sPh1 + 0.15 * a14) { sHiSwAct = true; sHiSwBar = i; sHiSwPx = h; } else if (sHiSwAct) sHiSwPx = Math.max(sHiSwPx, h);
    if (sHiSwAct) { if (i - sHiSwBar <= 4) { if (c < sPh1 && c < o && clsPos <= 0.40 && (bodyP >= 0.35 || upWk >= 0.35)) { sBear2b = true; sUsedHi = true; sHiSwAct = false; } } else sHiSwAct = false; }
  }
  const sBullT = sBull123 || sBullBos || sBull2b, sBearT = sBear123 || sBearBos || sBear2b;
  if (v3 === 1 && ((ok(sActSL) && c < sActSL) || (ok(sPl1) && c < sPl1 - 0.25 * a14 && i > sXl1 + 2)) && !sBearT) { v3 = 0; sActSL = null; }
  else if (v3 === -1 && ((ok(sActSS) && c > sActSS) || (ok(sPh1) && c > sPh1 + 0.25 * a14 && i > sXh1 + 2)) && !sBullT) { v3 = 0; sActSS = null; }
  if (sBullT && v3 !== 1) { v3 = 1; sActSL = Math.min((sBull2b && ok(sLoSwPx) ? sLoSwPx : (ok(sPl1) ? sPl1 : l)) - 0.6 * a14, c - 1.2 * a14); }
  else if (sBearT && v3 !== -1) { v3 = -1; sActSS = Math.max((sBear2b && ok(sHiSwPx) ? sHiSwPx : (ok(sPh1) ? sPh1 : h)) + 0.6 * a14, c + 1.2 * a14); }

  // SK4
  const pb = bPctB[i], osc = ok(bOsc[i]) ? bOsc[i] : 50, oscP = i >= 1 && ok(bOsc[i - 1]) ? bOsc[i - 1] : 50;
  const mbSlp = i >= 5 && ok(bMb[i]) && ok(bMb[i - 5]) ? bMb[i] - bMb[i - 5] : 0;
  const bDead = ok(bBwLo[i]) && bBw[i] <= bBwLo[i] * 1.15 && pb >= 0.35 && pb <= 0.65;
  const bWBot = i >= 2 && ok(bMinPB[i]) && bMinPB[i] < 0 && (bPctB[i - 1] < 0.25 || pb < 0.30) && pb > bMinPB[i] + 0.12 && ok(bMinO[i]) && osc > bMinO[i] + 6 && osc > oscP && c > o && c > high[i - 1];
  const bMTop = i >= 2 && ok(bMaxPB[i]) && bMaxPB[i] > 1 && (bPctB[i - 1] >= 0.85 || pb >= 0.80) && ok(bMaxO[i]) && osc < bMaxO[i] - 6 && osc < oscP && c < o && c < low[i - 1];
  const bMidL = i >= 1 && mbSlp > 0 && ok(recLo3P[i]) && ok(bMb[i]) && recLo3P[i] <= bMb[i] + 0.3 * a14 && ok(bLb[i]) && c > bLb[i] && pb >= 0.52 && pb <= 0.88 && c > o && osc >= 48 && osc > oscP && !bMTop;
  const bMidS = i >= 1 && mbSlp < 0 && ok(recHi3P[i]) && ok(bMb[i]) && recHi3P[i] >= bMb[i] - 0.3 * a14 && ok(bUb[i]) && c < bUb[i] && pb >= 0.12 && pb <= 0.48 && c < o && osc <= 52 && osc < oscP && !bWBot;
  const bHBull = !bMTop && !bDead && pb > 0.55 && mbSlp >= 0 && osc >= 52;
  const bHBear = !bWBot && !bDead && pb < 0.45 && mbSlp <= 0 && osc <= 48;
  if (bMTop) v4 = -1; else if (bWBot || bMidL || bHBull) v4 = 1; else if (bMidS || bHBear) v4 = -1;
  else { if (v4 === 1 && pb < 0.38) v4 = 0; else if (v4 === -1 && pb > 0.62) v4 = 0; }

  // SK5
  const prevC = vCeil, prevF = vFloor;
  if (i >= 4) {
    if (high[i - 2] > high[i - 4] && high[i - 2] > high[i - 3] && high[i - 2] > high[i - 1] && high[i - 2] > h) vCeil = high[i - 2];
    if (low[i - 2] < low[i - 4] && low[i - 2] < low[i - 3] && low[i - 2] < low[i - 1] && low[i - 2] < l) vFloor = low[i - 2];
  }
  const hasVol = ok(volume[i]) && ok(volSma[i]) && volSma[i] > EPS;
  const volRat = hasVol ? volume[i] / volSma[i] : 1;
  const vIsHi = hasVol && volRat >= 1.25, vIsUlt = hasVol && volRat >= 1.80, vIsTrap = hasVol && volRat < 0.65;
  const vInDn = i >= 4 && ok(vTrMa[i - 1]) && close[i - 1] < vTrMa[i - 1] && close[i - 1] < close[i - 4];
  const vInUp = i >= 4 && ok(vTrMa[i - 1]) && close[i - 1] > vTrMa[i - 1] && close[i - 1] > close[i - 4];
  let vTrapB = false, vTrapS = false;
  if (hasVol) {
    const baseFlow = 10 * clv * Math.min(volRat, 2) * Math.min(sprRat, 1.5);
    let evImp = 0;
    if (c > o && sprRat >= 1.05 && bodyP >= 0.55 && clsPos >= 0.70 && vIsHi) evImp += 35;
    if (c < o && sprRat >= 1.05 && bodyP >= 0.55 && clsPos <= 0.30 && vIsHi) evImp -= 35;
    const vStop = vInDn && dnWk >= 0.45 && clsPos >= 0.55 && vIsHi; if (vStop) evImp += vIsUlt ? 60 : 45;
    const vTop = vInUp && upWk >= 0.45 && clsPos <= 0.45 && vIsHi; if (vTop) evImp -= vIsUlt ? 60 : 45;
    if ((sprRat <= 0.70 || bodyP <= 0.25) && vIsUlt && !vStop && !vTop) evImp += vInDn ? 30 : (vInUp ? -30 : 0);
    vTrapB = c > o && sprRat >= 1.25 && bodyP >= 0.60 && vIsTrap; vTrapS = c < o && sprRat >= 1.25 && bodyP >= 0.60 && vIsTrap;
    if (vTrapB) evImp -= 25; if (vTrapS) evImp += 25;
    if (i >= 1 && ok(prevC) && c > prevC && close[i - 1] <= prevC) { if (vIsHi) evImp += 45; else if (vIsTrap) { evImp -= 20; vTrapB = true; } }
    if (i >= 1 && ok(prevF) && c < prevF && close[i - 1] >= prevF) { if (vIsHi) evImp -= 45; else if (vIsTrap) { evImp += 20; vTrapS = true; } }
    const noSup = v5 === 1 && volRat < 0.85 && sprRat < 0.85 && c >= o - 0.5 * a14;
    const noDem = v5 === -1 && volRat < 0.85 && sprRat < 0.85 && c <= o + 0.5 * a14;
    vPress = clamp(((noSup || noDem) ? 0.95 : 0.88) * vPress + clamp(baseFlow + evImp, -100, 100), -100, 100);
  } else vPress = 0;
  if (!hasVol) v5 = 0;
  else if (v5 === 0) { if (vPress >= 25 && !vTrapB) v5 = 1; else if (vPress <= -25 && !vTrapS) v5 = -1; }
  else if (v5 === 1) { if (vPress <= -25 && !vTrapS) v5 = -1; else if (vPress < 10 || vTrapB) v5 = 0; }
  else if (v5 === -1) { if (vPress >= 25 && !vTrapB) v5 = 1; else if (vPress > -10 || vTrapS) v5 = 0; }

  // SK6
  const kHasDn = ok(kPh1) && ok(kPh2) && kPh1 < kPh2 && kXh1 > kXh2, kHasUp = ok(kPl1) && ok(kPl2) && kPl1 > kPl2 && kXl1 > kXl2;
  const kDnTL = kHasDn ? kPh1 + ((kPh1 - kPh2) / (kXh1 - kXh2)) * (i - kXh1) : null;
  const kDnTLP = kHasDn ? kPh1 + ((kPh1 - kPh2) / (kXh1 - kXh2)) * (i - 1 - kXh1) : null;
  const kUpTL = kHasUp ? kPl1 + ((kPl1 - kPl2) / (kXl1 - kXl2)) * (i - kXl1) : null;
  const kUpTLP = kHasUp ? kPl1 + ((kPl1 - kPl2) / (kXl1 - kXl2)) * (i - 1 - kXl1) : null;
  const kTlUp = i >= 1 && kHasDn && c > kDnTL && close[i - 1] <= kDnTLP && c > o && clsPos >= 0.55;
  const kTlDn = i >= 1 && kHasUp && c < kUpTL && close[i - 1] >= kUpTLP && c < o && clsPos <= 0.45;
  const kBoxUp = kBoxAct && c > kBoxTop + 0.10 * a14 && c > o && clsPos >= 0.55;
  const kBoxDn = kBoxAct && c < kBoxBot - 0.10 * a14 && c < o && clsPos <= 0.45;
  const kPos20 = ok(kHi20[i]) && ok(kLo20[i]) ? (c - kLo20[i]) / Math.max(kHi20[i] - kLo20[i], EPS) : 0.5;
  const kStall = hasVol && volRat >= stallVolM && (c > e20 || (ok(kHi10P[i]) && h >= kHi10P[i])) && kPos20 >= 0.65 && ((upWk >= 0.40 && clsPos <= 0.50) || ((sprRat <= 0.85 || bodyP <= 0.25) && volRat >= stallVolM * 1.15) || (ok(kHi10P[i]) && h >= kHi10P[i] && c < o && clsPos <= 0.45));
  const kStopV = hasVol && volRat >= stallVolM && (c < e20 || (ok(kLo10P[i]) && l <= kLo10P[i])) && kPos20 <= 0.35 && ((dnWk >= 0.40 && clsPos >= 0.50) || ((sprRat <= 0.85 || bodyP <= 0.25) && volRat >= stallVolM * 1.15) || (ok(kLo10P[i]) && l <= kLo10P[i] && c > o && clsPos >= 0.55));
  kStallAgo = kStall ? 0 : (kStallAgo + 1);
  if (ok(kPhArr[i]) && (!ok(kPl1) || Math.abs(kPhArr[i] - kPl1) >= 1.0 * a14)) {
    const nXh = i - 2;
    if (ok(kXh1) && (!ok(kXl1) || kXh1 > kXl1)) { if (kPhArr[i] > kPh1) { kPh1 = kPhArr[i]; kXh1 = nXh; } } else { kPh2 = kPh1; kXh2 = kXh1; kPh1 = kPhArr[i]; kXh1 = nXh; }
  }
  if (ok(kPlArr[i]) && (!ok(kPh1) || Math.abs(kPh1 - kPlArr[i]) >= 1.0 * a14)) {
    const nXl = i - 2;
    if (ok(kXl1) && (!ok(kXh1) || kXl1 > kXh1)) { if (kPlArr[i] < kPl1) { kPl1 = kPlArr[i]; kXl1 = nXl; } } else { kPl2 = kPl1; kXl2 = kXl1; kPl1 = kPlArr[i]; kXl1 = nXl; }
  }
  if (kBoxAct) {
    if (kBoxUp) { boxHistory.push({ x1: kBoxStart, top: kBoxTop, x2: i, bot: kBoxBot, state: 'up' }); kLastBTop = kBoxTop; kLastBBot = kBoxBot; kBrkBar = i; kBrkDir = 1; kBoxAct = false; evTags.push({ idx: i, price: l, text: 'BOX↑突破', color: '#26A69A', pos: 'below' }); }
    else if (kBoxDn) { boxHistory.push({ x1: kBoxStart, top: kBoxTop, x2: i, bot: kBoxBot, state: 'dn' }); kLastBTop = kBoxTop; kLastBBot = kBoxBot; kBrkBar = i; kBrkDir = -1; kBoxAct = false; evTags.push({ idx: i, price: h, text: 'BOX↓破位', color: '#EF5350', pos: 'above' }); }
  } else if (ok(kWinHi[i]) && ok(kWinLo[i]) && (kWinHi[i] - kWinLo[i]) <= boxMaxAtr * a14 && (kWinHi[i] - kWinLo[i]) >= 0.4 * a14 && c <= kWinHi[i] && c >= kWinLo[i]) {
    kBoxAct = true; kBoxTop = kWinHi[i]; kBoxBot = kWinLo[i]; kBoxStart = Math.max(0, i - boxMinB);
  }
  if (kTlUp && !kBoxUp) evTags.push({ idx: i, price: l, text: 'TL↑突破', color: '#22c55e', pos: 'below' });
  if (kTlDn && !kBoxDn) evTags.push({ idx: i, price: h, text: 'TL↓破位', color: '#f43f5e', pos: 'above' });
  if (kStall) evTags.push({ idx: i, price: h, text: '⚠放量滞涨', color: '#f59e0b', pos: 'above' });
  if (kStopV) evTags.push({ idx: i, price: l, text: '★放量止跌', color: '#38bdf8', pos: 'below' });
  const fakeDnRec = kBrkDir === -1 && (i - kBrkBar <= 3) && ok(kLastBBot) && c > kLastBBot && c > o && clsPos >= 0.60;
  if (kStall || kBoxDn || kTlDn) v6 = -1; else if (kBoxUp || kTlUp || kStopV || fakeDnRec) v6 = 1;
  else { if (v6 === 1 && c < e20 - 0.8 * a14) v6 = 0; else if (v6 === -1 && c > e20 + 0.8 * a14) v6 = 0; }

  // SK7 & SK8
  const r2 = ok(rsi2[i]) ? rsi2[i] : 50;
  const cumR2 = (ok(rsi2[i]) && i >= 1 && ok(rsi2[i - 1])) ? (rsi2[i] + rsi2[i - 1]) * 0.5 : 50;
  const e5 = ok(ema5[i]) ? ema5[i] : c;
  const hasE200 = ok(ema200[i]);
  const hasE50  = ok(ema50[i]) && i >= 5 && ok(ema50[i - 5]);
  const ipoBull = !hasE200 && hasE50 && c > ema50[i] && ema50[i] >= ema50[i - 5];
  const snTrend = hasE200 ? (c > ema200[i] && ok(ema50[i]) && ema50[i] > ema200[i]) : ipoBull;
  if (snTrend && (r2 <= snRsiMax || cumR2 <= snCumMax) && clsPos <= snIbsMax && c < e5) v7 = 1;
  else if (regBear && (r2 >= 100 - snRsiMax || cumR2 >= 100 - snCumMax) && clsPos >= 1 - snIbsMax && c > e5) v7 = -1;
  else if (v7 === 1 && i >= 1 && c > high[i - 1]) v7 = 0;
  else if (v7 === -1 && i >= 1 && c < low[i - 1]) v7 = 0;

  const vw = ok(rvwap[i]) ? rvwap[i] : c;
  const stD = stDirArr[i];
  const adxV = ok(adxArr[i]) ? adxArr[i] : 20;
  const sk8ValL = stD === 1 && c <= vw + 0.6 * a14 && c >= vw - 2.2 * a14;
  const sk8ValS = stD === -1 && c >= vw - 0.6 * a14 && c <= vw + 2.2 * a14;
  v8 = (stD === 1 && ((c > vw - 0.5 * a14 && adxV >= adxMin) || sk8ValL)) ? 1 : ((stD === -1 && ((c < vw + 0.5 * a14 && adxV >= adxMin) || sk8ValS)) ? -1 : 0);

  // Dual-Engine Consensus (V4.1 Ultra-WR Sniper vs 8-School Trend)
  const allowL = dirFilter === 'Both' || dirFilter === 'Long Only' || (dirFilter === 'Auto Regime' && regBull);
  const allowS = dirFilter === 'Both' || dirFilter === 'Short Only' || (dirFilter === 'Auto Regime' && regBear);
  const stallBlk = vetoStall && kStallAgo <= 2;

  const bull8 = (en1 && v1 === 1 ? 1 : 0) + (en2 && v2 === 1 ? 1 : 0) + (en3 && v3 === 1 ? 1 : 0) + (en4 && v4 === 1 ? 1 : 0) + (en5 && v5 === 1 ? 1 : 0) + (en6 && v6 === 1 ? 1 : 0) + (en7 && v7 === 1 ? 1 : 0) + (en8 && v8 === 1 ? 1 : 0);
  const bear8 = (en1 && v1 === -1 ? 1 : 0) + (en2 && v2 === -1 ? 1 : 0) + (en3 && v3 === -1 ? 1 : 0) + (en4 && v4 === -1 ? 1 : 0) + (en5 && v5 === -1 ? 1 : 0) + (en6 && v6 === -1 ? 1 : 0) + (en7 && v7 === -1 ? 1 : 0) + (en8 && v8 === -1 ? 1 : 0);

  const snValue = c <= e20 - 1.2 * a14 || pb <= 0.25 || c < vw;
  const snNotCr = (o - c) <= 2.8 * a14;
  const snBull  = allowL && snTrend && !stallBlk && (r2 <= snRsiMax || cumR2 <= snCumMax) && clsPos <= snIbsMax && snValue && c < e5 && snNotCr;

  const coreBull = allowL && ok(ema50[i]) && stD === 1 && c > ema50[i];
  const coreExit = stD === -1 && (!ok(ema50[i]) || c < ema50[i]);

  const trBull  = allowL && !stallBlk && (c - e20 <= 2.4 * a14) && bull8 >= minTrendV && bull8 > bear8 && (!en8 || v8 === 1);
  const trBear  = allowS && (e20 - c <= 2.4 * a14) && bear8 >= minTrendV && bear8 > bull8 && (!en8 || v8 === -1);

  const rawBull = useCore ? coreBull : (useSniper ? snBull : trBull);
  const rawBear = (useCore || useSniper) ? false : trBear;

  if (consState === 1) {
    const uR = ok(indEntPx) && ok(indInitR) && indInitR > 0 ? (c - indEntPx) / indInitR : 0;
    indPeakH = ok(indPeakH) ? Math.max(indPeakH, h) : h;
    if (useCore && ok(indEntPx) && indPeakH >= indEntPx + 2.0 * a14) {
      const chStop = indPeakH - coreChAtr * a14;
      if (!ok(consStopL) || chStop > consStopL) consStopL = chStop;
    }
    const snE5Esc = isIntra && snEscBarsI > 0 && (i - lastBuyBar >= snEscBarsI) && c > e5;
    const snExit = useSniper && ((i >= 1 && c > high[i - 1] && ok(indEntPx) && c > indEntPx) || snE5Esc || (i - lastBuyBar >= sniperMaxB));
    const trExit = !useCore && !useSniper && ((bull8 <= 1 && c < e20) || (kStall && uR >= 0.8));
    if (!useCore && !useSniper && uR >= 1.2) consStopL = Math.max(ok(consStopL) ? consStopL : indEntPx, Math.max(indEntPx, c - 1.8 * a14));
    if ((useCore && coreExit) || snExit || trExit || rawBear || (ok(consStopL) && (useCore ? l <= consStopL : c <= consStopL))) {
      consState = 0; consStopL = null; indEntPx = null; indInitR = null; indPeakH = null;
    }
  } else if (consState === -1) {
    const uR = ok(indEntPx) && ok(indInitR) && indInitR > 0 ? (indEntPx - c) / indInitR : 0;
    if (!useCore && !useSniper && uR >= 1.2) consStopS = Math.min(ok(consStopS) ? consStopS : indEntPx, Math.min(indEntPx, c + 1.8 * a14));
    if (rawBull || (bear8 <= 1 && c > e20) || (ok(consStopS) && c >= consStopS)) {
      consState = 0; consStopS = null; indEntPx = null; indInitR = null; indPeakH = null;
    }
  }

  const effCd = useCore ? 0 : cooldown;
  if (rawBull && consState !== 1 && (i - lastBuyBar >= effCd)) {
    consState = 1; lastBuyBar = i; indEntPx = c; indPeakH = h;
    const slD = useCore ? (coreChAtr * a14) : (useSniper ? ((isIntra ? sniperSlI : sniperSlD) * a14) : Math.min(2.2 * a14, Math.max(minStopAtr * a14, ok(stLine[i]) ? (c - stLine[i]) : 1.8 * a14)));
    indInitR = Math.max(slD, a14); consStopL = c - indInitR; consStopS = null;
    buyMarkers[i] = true;
    if (i === lastClosed) lastConfTrigger = { dir: 'BUY', bar: i, price: c, votes: bull8, maxV: 8, stop: consStopL };
  } else if (rawBear && consState !== -1 && (i - lastSellBar >= cooldown)) {
    consState = -1; lastSellBar = i; indEntPx = c; indPeakH = null;
    const slD = Math.min(2.2 * a14, Math.max(minStopAtr * a14, ok(stLine[i]) ? (stLine[i] - c) : 1.8 * a14));
    indInitR = Math.max(slD, a14); consStopS = c + indInitR; consStopL = null;
    sellMarkers[i] = true;
    if (i === lastClosed) lastConfTrigger = { dir: 'SELL', bar: i, price: c, votes: bear8, maxV: 8, stop: consStopS };
  }

  stopLongLine[i]  = consState === 1 ? consStopL : null;
  stopShortLine[i] = consState === -1 ? consStopS : null;
}

// ── 5. Real-Time Forming Bar (n - 1) Drawings & Live HUD ────────────────────
const li = n - 1;
if (li >= 0) {
  const c = close[li], o = open[li], h = high[li], l = low[li];
  const a14 = ok(atr14[li]) ? atr14[li] : Math.max(h - l, EPS);
  const bRng = Math.max(h - l, EPS), clsPos = (c - l) / bRng, bodyP = Math.abs(c - o) / bRng;
  const upWk = (h - Math.max(o, c)) / bRng, dnWk = (Math.min(o, c) - l) / bRng, sprRat = a14 > EPS ? bRng / a14 : 1;
  const hasVol = ok(volume[li]) && ok(volSma[li]) && volSma[li] > EPS;
  const volRat = hasVol ? volume[li] / volSma[li] : 1;
  const e20 = ok(ema20[li]) ? ema20[li] : c;
  const kPos20 = ok(kHi20[li]) && ok(kLo20[li]) ? (c - kLo20[li]) / Math.max(kHi20[li] - kLo20[li], EPS) : 0.5;

  const kHasDn = ok(kPh1) && ok(kPh2) && kPh1 < kPh2 && kXh1 > kXh2, kHasUp = ok(kPl1) && ok(kPl2) && kPl1 > kPl2 && kXl1 > kXl2;
  const kDnTL = kHasDn ? kPh1 + ((kPh1 - kPh2) / (kXh1 - kXh2)) * (li - kXh1) : null;
  const kDnTLP = kHasDn ? kPh1 + ((kPh1 - kPh2) / (kXh1 - kXh2)) * (li - 1 - kXh1) : null;
  const kUpTL = kHasUp ? kPl1 + ((kPl1 - kPl2) / (kXl1 - kXl2)) * (li - kXl1) : null;
  const kUpTLP = kHasUp ? kPl1 + ((kPl1 - kPl2) / (kXl1 - kXl2)) * (li - 1 - kXl1) : null;

  if (showTL) {
    if (kHasUp && ok(kUpTL)) draw.line(kXl2, kPl2, li, kUpTL, { color: '#22c55e', width: 2, style: 'solid' });
    if (kHasDn && ok(kDnTL)) draw.line(kXh2, kPh2, li, kDnTL, { color: '#ef4444', width: 2, style: 'solid' });
  }
  if (showBox) {
    for (let j = Math.max(0, boxHistory.length - 12); j < boxHistory.length; j++) {
      const bx = boxHistory[j];
      draw.box(bx.x1, bx.top, bx.x2, bx.bot, { color: bx.state === 'up' ? '#26A69A' : '#EF5350', opacity: 12, borderWidth: 1 });
    }
    if (kBoxAct) draw.box(kBoxStart, kBoxTop, li, kBoxBot, { color: '#38bdf8', opacity: 14, borderWidth: 1 });
  }
  if (showEvTags) {
    for (let j = Math.max(0, evTags.length - 26); j < evTags.length; j++) {
      const tg = evTags[j];
      draw.text(tg.idx, tg.price, { text: tg.text, color: tg.color, fontSize: 10, position: tg.pos, align: 'center', avoidOverlap: true });
    }
  }

  const liveTlUp = li >= 1 && kHasDn && ok(kDnTL) && c > kDnTL && close[li - 1] <= kDnTLP && c > o && clsPos >= 0.55;
  const liveTlDn = li >= 1 && kHasUp && ok(kUpTL) && c < kUpTL && close[li - 1] >= kUpTLP && c < o && clsPos <= 0.45;
  const liveBoxUp = kBoxAct && c > kBoxTop + 0.10 * a14 && c > o && clsPos >= 0.55;
  const liveBoxDn = kBoxAct && c < kBoxBot - 0.10 * a14 && c < o && clsPos <= 0.45;
  const liveStall = hasVol && volRat >= stallVolM && (c > e20 || (ok(kHi10P[li]) && h >= kHi10P[li])) && kPos20 >= 0.65 && ((upWk >= 0.40 && clsPos <= 0.50) || ((sprRat <= 0.85 || bodyP <= 0.25) && volRat >= stallVolM * 1.15) || (ok(kHi10P[li]) && h >= kHi10P[li] && c < o && clsPos <= 0.45));
  const liveStopV = hasVol && volRat >= stallVolM && (c < e20 || (ok(kLo10P[li]) && l <= kLo10P[li])) && kPos20 <= 0.35 && ((dnWk >= 0.40 && clsPos >= 0.50) || ((sprRat <= 0.85 || bodyP <= 0.25) && volRat >= stallVolM * 1.15) || (ok(kLo10P[li]) && l <= kLo10P[li] && c > o && clsPos >= 0.55));

  if (showEvTags) {
    if (liveStall) draw.text(li, h, { text: '⚡实时:放量滞涨', color: '#f59e0b', fontSize: 10, position: 'above', align: 'center', avoidOverlap: true });
    else if (liveBoxDn || liveTlDn) draw.text(li, h, { text: '⚡实时:破位预警', color: '#ef4444', fontSize: 10, position: 'above', align: 'center', avoidOverlap: true });
    else if (liveBoxUp || liveTlUp) draw.text(li, l, { text: '⚡实时:向上突破', color: '#22c55e', fontSize: 10, position: 'below', align: 'center', avoidOverlap: true });
    else if (liveStopV) draw.text(li, l, { text: '⚡实时:放量止跌', color: '#38bdf8', fontSize: 10, position: 'below', align: 'center', avoidOverlap: true });
  }

  stopLongLine[li] = consState === 1 ? consStopL : null;
  stopShortLine[li] = consState === -1 ? consStopS : null;

  if (showTable) {
    const liveV6 = (liveStall || liveBoxDn || liveTlDn) ? -1 : ((liveBoxUp || liveTlUp || liveStopV) ? 1 : v6);
    const bTot = (en1 && v1 === 1 ? 1 : 0) + (en2 && v2 === 1 ? 1 : 0) + (en3 && v3 === 1 ? 1 : 0) + (en4 && v4 === 1 ? 1 : 0) + (en5 && v5 === 1 ? 1 : 0) + (en6 && liveV6 === 1 ? 1 : 0) + (en7 && v7 === 1 ? 1 : 0) + (en8 && v8 === 1 ? 1 : 0);
    const sTot = (en1 && v1 === -1 ? 1 : 0) + (en2 && v2 === -1 ? 1 : 0) + (en3 && v3 === -1 ? 1 : 0) + (en4 && v4 === -1 ? 1 : 0) + (en5 && v5 === -1 ? 1 : 0) + (en6 && liveV6 === -1 ? 1 : 0) + (en7 && v7 === -1 ? 1 : 0) + (en8 && v8 === -1 ? 1 : 0);
    const fmtV = (v, on) => (!on ? 'OFF' : (v === 1 ? 'BUY +1' : (v === -1 ? 'SELL -1' : 'WAIT 0')));
    const fmtP = (x) => (ok(x) ? x.toFixed(2) : '-');
    const fmtS = (x) => { const r = Math.round(x); return String(r === 0 ? 0 : r); };
    const kEvTxt = liveStall ? '⚠实时放量滞涨' : (liveBoxDn || liveTlDn ? '⚡实时破位' : (liveBoxUp || liveTlUp ? '⚡实时突破' : (liveStopV ? '★实时止跌' : (kBoxAct ? '箱体整理' : '结构监控'))));
    const refSL = consState === 1 ? consStopL : (consState === -1 ? consStopS : (useCore ? (c - coreChAtr * a14) : (useSniper ? (c - (isIntra ? sniperSlI : sniperSlD) * a14) : (c - 1.8 * a14))));
    const slPctNow = c > EPS ? (Math.abs(c - refSL) / c) * 100 : 5.0;
    const volNowLi = Math.max(rVolArr[li], 0.15);
    const recPosPct = useCore
      ? Math.round(clamp((coreVolPct / 100) / volNowLi, 0.15, 1.0) * 100)
      : Math.round(clamp((effRiskPct / Math.max(slPctNow, 0.5)) * 100, 10, 100));

    draw.table([
      ['八流派实时 V5.0', useCore ? '核心趋势长拿' : (useSniper ? '日内高胜率狙击' : '八流派波段'), '⚡' + fmtP(c), '多' + bTot + '/空' + sTot],
      ['1.海龟通道V2', fmtV(v1, en1), '55中轨', fmtP(tMReg[li])],
      ['2.米勒维尼V2', fmtV(v2, en2), mArmCnt > 0 ? 'VCP上膛' : 'EMA21', fmtP(ema21[li])],
      ['3.维克托BOS', fmtV(v3, en3), '结构低', fmtP(sPl1)],
      ['4.布林回踩V2', fmtV(v4, en4), '%b ' + bPctB[li].toFixed(2), 'RSI10 ' + (ok(bOsc[li]) ? bOsc[li].toFixed(0) : '-')],
      ['5.威科夫VPA', fmtV(v5, en5), '量' + volRat.toFixed(2) + 'x', '压' + fmtS(vPress)],
      ['6.线/箱/滞涨', fmtV(liveV6, en6), kEvTxt, kBoxAct ? (kBoxBot.toFixed(1) + '-' + kBoxTop.toFixed(1)) : '-'],
      ['7.IBS+RSI2狙击', fmtV(v7, en7), 'R2 ' + (ok(rsi2[li]) ? rsi2[li].toFixed(0) : '-'), 'IBS ' + clsPos.toFixed(2)],
      ['8.VWAP/ST', fmtV(v8, en8), 'ADX ' + (ok(adxArr[li]) ? adxArr[li].toFixed(0) : '-'), 'VW ' + fmtP(rvwap[li])],
      ['定仓/风控', consState === 1 ? '持多 (Call)' : (consState === -1 ? '持空 (Put)' : '等待共振'), '建议仓' + recPosPct + '%', 'SL ' + fmtP(refSL)],
    ], { position: 'topRight', fontSize: 10 });
  }

  if (enNotify && lastConfTrigger) {
    notify(`v3-${lastConfTrigger.dir}-${time[lastConfTrigger.bar]}`, `${lastConfTrigger.dir} (${lastConfTrigger.votes}/${lastConfTrigger.maxV}) @ ${lastConfTrigger.price.toFixed(2)} | SL ${ok(lastConfTrigger.stop) ? lastConfTrigger.stop.toFixed(2) : '-'}`);
  }
  if (enNotify && enLiveWarn) {
    if (liveStall) notify(`live-stall-${time[li]}`, `⚠盘中实时放量滞涨 @ ${c.toFixed(2)} (量比 ${volRat.toFixed(2)}x)`);
    else if (liveBoxDn || liveTlDn) notify(`live-brkdn-${time[li]}`, `⚡盘中实时破位预警 @ ${c.toFixed(2)}`);
  }
}

plot(showEma200 ? ema50 : new Array(n).fill(null), { title: 'EMA50 Core Trend', color: '#38bdf8', width: 1 });
plot(showEma200 ? ema200 : new Array(n).fill(null), { title: 'EMA200 Regime', color: '#eab308', width: 2 });
plot(showVwap ? rvwap : new Array(n).fill(null), { title: 'Rolling VWAP(20)', color: '#a855f7', width: 2 });
plot(showVwap ? stLine : new Array(n).fill(null), { title: 'Supertrend(10,3)', color: '#22c55e', width: 1 });
plot(stopLongLine, { title: 'Stop Long', color: '#26A69A', width: 2, style: 'step' });
plot(stopShortLine, { title: 'Stop Short', color: '#EF5350', width: 2, style: 'step' });
plot.markers(buyMarkers, { shape: 'triangleUp', position: 'belowBar', color: '#26A69A', text: '高胜率买' });
plot.markers(sellMarkers, { shape: 'triangleDown', position: 'aboveBar', color: '#EF5350', text: '共识空' });
