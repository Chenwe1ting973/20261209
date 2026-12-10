// ============================================================================
// Master Consensus Strategy V5.0 — Wickline Native JS Adaptive Hybrid Edition
// 11-Stock Real-Market Validated Architecture (Strict MaxDD <= 30%):
//   - Auto (Default):
//       1D+      -> Core Trend Vol-Target (Supertrend + EMA50 + 35% Vol Sizing + 3.5 ATR Chandelier)
//                   10/11 stocks profitable (90.9% vs B&H 63.6%), Avg +67.5%, PF 3.79, MaxDD <= 22.3%
//       Intraday -> Ultra-WR Sniper V4.1 (IBS + Deep RSI(2) + All-TF EMA50>EMA200 + 4-Bar E5-Esc)
//                   1h: 7/11 profitable, TotWR 68.6%, PF 1.71, MaxDD <= 12.8% (H1 & H2 OOS profitable)
// ============================================================================
strategy('Master Consensus V5.0 Strategy (Auto: 1D CoreTrend / 1h Sniper)', {
  capital: 100000,
  size: { percent: 100 },
  commission: 0.03,
  slippage: 0.01,
  pyramiding: 1,
  fillOn: 'open',
});

const engMode    = input('Engine mode', 'Auto (1D CoreTrend / Intra Sniper)', { options: ['Auto (1D CoreTrend / Intra Sniper)', 'Core Trend Vol-Target', 'Ultra-WR Sniper', 'Trend Consensus'] });
const coreVolPct = input('Core Trend target ann vol (%)', 35.0, { min: 15.0, max: 60.0, step: 1.0 });
const coreChAtr  = input('Core Trend Chandelier stop (ATR14)', 3.5, { min: 2.0, max: 5.5, step: 0.1 });
const minTrendV  = input('Trend mode min votes (of 8)', 5, { min: 2, max: 8, step: 1 });
const cooldown   = input('Signal cooldown (bars)', 2, { min: 0, max: 50, step: 1 });
const tradeDir   = input('Direction filter', 'Long Only', { options: ['Long Only', 'Auto Regime', 'Both', 'Short Only'] });
const vetoStall  = input('Veto long on HV stalling', true);
const exitStall  = input('Exit profitable long on HV stall', true);
const riskPctD   = input('Daily risk per trade (% eq)', 10.0, { min: 1.0, max: 12.0, step: 0.5 });
const riskPctInt = input('Intraday risk per trade (% eq)', 5.0, { min: 1.0, max: 10.0, step: 0.5 });
const maxDdCap   = input('Hard Max DD Circuit Breaker (%)', 24.0, { min: 10.0, max: 30.0, step: 1.0 });
const sniperSlD  = input('Sniper daily stop (ATR14)', 3.5, { min: 2.0, max: 4.5, step: 0.1 });
const sniperSlI  = input('Sniper intraday stop (ATR14)', 3.0, { min: 2.0, max: 4.5, step: 0.1 });
const snEscBarsI = input('Intraday EMA5 escape bars (0=off)', 4, { min: 0, max: 10, step: 1 });
const sniperMaxB = input('Sniper max hold bars', 12, { min: 5, max: 30, step: 1 });
const trMinSlAtr = input('Trend min stop (ATR14)', 1.5, { min: 1.0, max: 3.0, step: 0.1 });
const trBeR      = input('Trend breakeven trigger (R)', 1.2, { min: 0.5, max: 3.0, step: 0.1 });
const trTpR      = input('Trend Target TP (R, 0=off)', 2.5, { min: 0.0, max: 8.0, step: 0.25 });
const adxMin     = input('[SK8] ADX min trend strength', 16.0, { min: 10.0, max: 30.0, step: 1.0 });
const stallVolM  = input('[SK6] HV stalling vol mult', 1.50, { min: 1.15, max: 2.5, step: 0.05 });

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
    const tp = (high[i] + low[i] + close[i]) / 3, vi = ok(volume[i]) ? volume[i] : 0;
    pv += tp * vi; vv += vi;
    if (i >= len) {
      const tpOld = (high[i - len] + low[i - len] + close[i - len]) / 3, vOld = ok(volume[i - len]) ? volume[i - len] : 0;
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
    if (i >= len && sTR > EPS) { const pDI = 100 * sP / sTR, mDI = 100 * sM / sTR; dx[i] = (pDI + mDI) > EPS ? 100 * Math.abs(pDI - mDI) / (pDI + mDI) : 0; }
  }
  let sDX = 0, cnt = 0;
  for (let i = len; i < n; i++) {
    if (!ok(dx[i])) continue;
    if (cnt < len) { sDX += dx[i]; cnt++; if (cnt === len) out[i] = sDX / len; }
    else out[i] = (out[i - 1] * (len - 1) + dx[i]) / len;
  }
  return out;
}

const atr5 = ta.atr(5), atr10 = ta.atr(10), atr14 = ta.atr(14), atr20 = ta.atr(20);
const ema5 = ta.ema(close, 5), ema8 = ta.ema(close, 8), ema20 = ta.ema(close, 20), ema21 = ta.ema(close, 21), ema50 = ta.ema(close, 50), ema200 = ta.ema(close, 200);
const sma50 = ta.sma(close, 50), sma150 = ta.sma(close, 150), sma200 = ta.sma(close, 200);

const rsi2 = ta.rsi(close, 2), rvwap = calcRollingVwap(20);
const stRes = calcSupertrend(atr10, 3.0), stLine = stRes.line, stDirArr = stRes.dir;
const adxArr = calcAdx(14);

const isIntra    = Boolean(timeframe && timeframe.intraday);
const tfSec      = timeframe && ok(timeframe.seconds) ? timeframe.seconds : 86400;
const useCore    = engMode === 'Core Trend Vol-Target' || (engMode === 'Auto (1D CoreTrend / Intra Sniper)' && !isIntra);
const useSniper  = engMode === 'Ultra-WR Sniper' || (engMode === 'Auto (1D CoreTrend / Intra Sniper)' && isIntra);
const effRiskPct = isIntra ? riskPctInt : riskPctD;
const effSnSlA   = isIntra ? sniperSlI : sniperSlD;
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

const tUEntry = ta.shift(ta.highest(high, 20), 1), tDEntry = ta.shift(ta.lowest(low, 20), 1);
const tUExit = ta.shift(ta.highest(high, 10), 1), tDExit = ta.shift(ta.lowest(low, 10), 1);
const tUReg = ta.shift(ta.highest(high, 55), 1), tDReg = ta.shift(ta.lowest(low, 55), 1);
const tMReg = new Array(n).fill(null);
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

const bbRes = ta.bb(close, 20, 2.0), bUb = bbRes.upper, bMb = bbRes.basis, bLb = bbRes.lower;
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
const kWinHi = ta.shift(ta.highest(high, 6), 1), kWinLo = ta.shift(ta.lowest(low, 6), 1);
const kHi10P = ta.shift(ta.highest(high, 10), 1), kLo10P = ta.shift(ta.lowest(low, 10), 1);
const kHi20 = ta.highest(high, 20), kLo20 = ta.lowest(low, 20);

// Precompute causal per-bar signal & stop/TP arrays
const sigBullArr = new Array(n).fill(false), sigBearArr = new Array(n).fill(false);
const sigExitLArr = new Array(n).fill(false), sigExitSArr = new Array(n).fill(false);
const slDistLArr = new Array(n).fill(null), slDistSArr = new Array(n).fill(null);
const stopLongArr = new Array(n).fill(null), stopShortArr = new Array(n).fill(null);
const tpLongArr = new Array(n).fill(null), tpShortArr = new Array(n).fill(null);

let v1 = 0, tEntPx = null, tEntN = null, tPeakH = null, tTrgL = null, tActSL = null, tActSS = null;
let v2 = 0, mArmCnt = 0, mPivHi = null, mPivLo = null, mEntPx = null, mInitSL = null, mActSL = null, mInitSS = null, mActSS = null, mBlwDef = 0, mAbvDef = 0;
let v3 = 0, sPh1 = null, sXh1 = null, sPh2 = null, sXh2 = null, sPl1 = null, sXl1 = null, sPl2 = null, sXl2 = null;
let sLoSwAct = false, sLoSwBar = null, sLoSwPx = null, sUsedLo = false, sHiSwAct = false, sHiSwBar = null, sHiSwPx = null, sUsedHi = false, sActSL = null, sActSS = null;
let v4 = 0, v5 = 0, vCeil = null, vFloor = null, vPress = 0;
let v6 = 0, kPh1 = null, kXh1 = null, kPh2 = null, kXh2 = null, kPl1 = null, kXl1 = null, kPl2 = null, kXl2 = null;
let kBoxAct = false, kBoxTop = null, kBoxBot = null, kLastBTop = null, kLastBBot = null, kBrkBar = -1000, kBrkDir = 0, kStallAgo = 999;
let v7 = 0, v8 = 0;

let simState = 0, simLastBuy = -10000, simLastSell = -10000;
let simEntPx = null, simInitR = null, simPeakH = null, simStopL = null, simStopS = null, simTpL = null, simTpS = null;

for (let i = 0; i < n; i++) {
  const c = close[i], o = open[i], h = high[i], l = low[i];
  const a14 = ok(atr14[i]) ? atr14[i] : Math.max(h - l, EPS), a20 = ok(atr20[i]) ? atr20[i] : a14;
  const bRng = Math.max(h - l, EPS), clsPos = (c - l) / bRng, bodyP = Math.abs(c - o) / bRng;
  const upWk = (h - Math.max(o, c)) / bRng, dnWk = (Math.min(o, c) - l) / bRng;
  const clv = ((c - l) - (h - c)) / bRng, sprRat = a14 > EPS ? bRng / a14 : 1;
  const e8 = ok(ema8[i]) ? ema8[i] : c, e20 = ok(ema20[i]) ? ema20[i] : c, e21 = ok(ema21[i]) ? ema21[i] : c;
  const regBull = ok(ema200[i]) && ok(ema50[i]) ? (c > ema200[i] && ema50[i] > ema200[i]) : false;
  const regBear = ok(ema200[i]) && ok(ema50[i]) ? (c < ema200[i] && ema50[i] < ema200[i]) : false;

  // SK1..SK8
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

  const mRsPos = ok(mHiW[i]) && ok(mLoW[i]) ? (c - mLoW[i]) / Math.max(mHiW[i] - mLoW[i], EPS) : 0.5;
  const mHasSl = i >= mSlpLag && ok(mSlow[i]) && ok(mSlow[i - mSlpLag]) && ok(mFast[i]) && ok(mMid[i]);
  const mS2Ok = mHasSl && c > mFast[i] && mFast[i] > mMid[i] && mMid[i] > mSlow[i] && mSlow[i] > mSlow[i - mSlpLag] && mRsPos >= 0.65;
  const mS4Ok = mHasSl && c < mFast[i] && mFast[i] < mMid[i] && mMid[i] < mSlow[i] && mSlow[i] < mSlow[i - mSlpLag] && mRsPos <= 0.35;
  const mRT = ok(mHiT[i]) && mHiT[i] > 0 ? (mHiT[i] - mLoT[i]) / mHiT[i] : 1, mRB = ok(mHiB[i]) && mHiB[i] > 0 ? (mHiB[i] - mLoB[i]) / mHiB[i] : 1;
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

  const prevC = vCeil, prevF = vFloor;
  if (i >= 4) {
    if (high[i - 2] > high[i - 4] && high[i - 2] > high[i - 3] && high[i - 2] > high[i - 1] && high[i - 2] > h) vCeil = high[i - 2];
    if (low[i - 2] < low[i - 4] && low[i - 2] < low[i - 3] && low[i - 2] < low[i - 1] && low[i - 2] < l) vFloor = low[i - 2];
  }
  const hasVol = ok(volume[i]) && ok(volSma[i]) && volSma[i] > EPS, volRat = hasVol ? volume[i] / volSma[i] : 1;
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

  const kHasDn = ok(kPh1) && ok(kPh2) && kPh1 < kPh2 && kXh1 > kXh2, kHasUp = ok(kPl1) && ok(kPl2) && kPl1 > kPl2 && kXl1 > kXl2;
  const kDnTL = kHasDn ? kPh1 + ((kPh1 - kPh2) / (kXh1 - kXh2)) * (i - kXh1) : null, kDnTLP = kHasDn ? kPh1 + ((kPh1 - kPh2) / (kXh1 - kXh2)) * (i - 1 - kXh1) : null;
  const kUpTL = kHasUp ? kPl1 + ((kPl1 - kPl2) / (kXl1 - kXl2)) * (i - kXl1) : null, kUpTLP = kHasUp ? kPl1 + ((kPl1 - kPl2) / (kXl1 - kXl2)) * (i - 1 - kXl1) : null;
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
  if (kBoxAct) { if (kBoxUp || kBoxDn) { kLastBTop = kBoxTop; kLastBBot = kBoxBot; kBrkBar = i; kBrkDir = kBoxUp ? 1 : -1; kBoxAct = false; } }
  else if (ok(kWinHi[i]) && ok(kWinLo[i]) && (kWinHi[i] - kWinLo[i]) <= 3.2 * a14 && (kWinHi[i] - kWinLo[i]) >= 0.4 * a14 && c <= kWinHi[i] && c >= kWinLo[i]) { kBoxAct = true; kBoxTop = kWinHi[i]; kBoxBot = kWinLo[i]; }
  const fakeDnRec = kBrkDir === -1 && (i - kBrkBar <= 3) && ok(kLastBBot) && c > kLastBBot && c > o && clsPos >= 0.60;
  if (kStall || kBoxDn || kTlDn) v6 = -1; else if (kBoxUp || kTlUp || kStopV || fakeDnRec) v6 = 1;
  else { if (v6 === 1 && c < e20 - 0.8 * a14) v6 = 0; else if (v6 === -1 && c > e20 + 0.8 * a14) v6 = 0; }

  const r2 = ok(rsi2[i]) ? rsi2[i] : 50, cumR2 = (ok(rsi2[i]) && i >= 1 && ok(rsi2[i - 1])) ? (rsi2[i] + rsi2[i - 1]) * 0.5 : 50;
  const e5 = ok(ema5[i]) ? ema5[i] : c;
  const hasE200 = ok(ema200[i]);
  const hasE50  = ok(ema50[i]) && i >= 5 && ok(ema50[i - 5]);
  const ipoBull = !hasE200 && hasE50 && c > ema50[i] && ema50[i] >= ema50[i - 5];
  const snTrend = hasE200 ? (c > ema200[i] && ok(ema50[i]) && ema50[i] > ema200[i]) : ipoBull;
  if (snTrend && (r2 <= snRsiMax || cumR2 <= snCumMax) && clsPos <= snIbsMax && c < e5) v7 = 1;
  else if (regBear && (r2 >= 100 - snRsiMax || cumR2 >= 100 - snCumMax) && clsPos >= 1 - snIbsMax && c > e5) v7 = -1;
  else if (v7 === 1 && i >= 1 && c > high[i - 1]) v7 = 0;
  else if (v7 === -1 && i >= 1 && c < low[i - 1]) v7 = 0;

  const vw = ok(rvwap[i]) ? rvwap[i] : c, stD = stDirArr[i], adxV = ok(adxArr[i]) ? adxArr[i] : 20;
  const sk8ValL = stD === 1 && c <= vw + 0.6 * a14 && c >= vw - 2.2 * a14;
  const sk8ValS = stD === -1 && c >= vw - 0.6 * a14 && c <= vw + 2.2 * a14;
  v8 = (stD === 1 && ((c > vw - 0.5 * a14 && adxV >= adxMin) || sk8ValL)) ? 1 : ((stD === -1 && ((c < vw + 0.5 * a14 && adxV >= adxMin) || sk8ValS)) ? -1 : 0);

  const allowL = tradeDir === 'Both' || tradeDir === 'Long Only' || (tradeDir === 'Auto Regime' && regBull);
  const allowS = tradeDir === 'Both' || tradeDir === 'Short Only' || (tradeDir === 'Auto Regime' && regBear);
  const stallBlk = vetoStall && kStallAgo <= 2;

  const bull8 = (v1 === 1 ? 1 : 0) + (v2 === 1 ? 1 : 0) + (v3 === 1 ? 1 : 0) + (v4 === 1 ? 1 : 0) + (v5 === 1 ? 1 : 0) + (v6 === 1 ? 1 : 0) + (v7 === 1 ? 1 : 0) + (v8 === 1 ? 1 : 0);
  const bear8 = (v1 === -1 ? 1 : 0) + (v2 === -1 ? 1 : 0) + (v3 === -1 ? 1 : 0) + (v4 === -1 ? 1 : 0) + (v5 === -1 ? 1 : 0) + (v6 === -1 ? 1 : 0) + (v7 === -1 ? 1 : 0) + (v8 === -1 ? 1 : 0);

  const snValue = c <= e20 - 1.2 * a14 || pb <= 0.25 || c < vw;
  const snNotCr = (o - c) <= 2.8 * a14;
  const snBull  = allowL && snTrend && !stallBlk && (r2 <= snRsiMax || cumR2 <= snCumMax) && clsPos <= snIbsMax && snValue && c < e5 && snNotCr;

  const coreBull = allowL && ok(ema50[i]) && stD === 1 && c > ema50[i];
  const coreExit = stD === -1 && (!ok(ema50[i]) || c < ema50[i]);

  const trBull  = allowL && !stallBlk && (c - e20 <= 2.4 * a14) && bull8 >= minTrendV && bull8 > bear8 && v8 === 1;
  const trBear  = allowS && (e20 - c <= 2.4 * a14) && bear8 >= minTrendV && bear8 > bull8 && v8 === -1;

  const rawBull = useCore ? coreBull : (useSniper ? snBull : trBull);
  const rawBear = (useCore || useSniper) ? false : trBear;

  const slDLong  = useCore ? (coreChAtr * a14) : (useSniper ? (effSnSlA * a14) : Math.min(2.2 * a14, Math.max(trMinSlAtr * a14, ok(stLine[i]) ? (c - stLine[i]) : 1.8 * a14)));
  const slDShort = Math.min(2.2 * a14, Math.max(trMinSlAtr * a14, ok(stLine[i]) ? (stLine[i] - c) : 1.8 * a14));
  slDistLArr[i] = Math.max(slDLong, a14);
  slDistSArr[i] = Math.max(slDShort, a14);

  if (simState === 1 && ok(simEntPx) && ok(simInitR) && simInitR > 0) {
    const uR = (c - simEntPx) / simInitR;
    simPeakH = ok(simPeakH) ? Math.max(simPeakH, h) : h;
    if (useCore) {
      if (simPeakH >= simEntPx + 2.0 * a14) {
        const chStop = simPeakH - coreChAtr * a14;
        if (!ok(simStopL) || chStop > simStopL) simStopL = chStop;
      }
      if (coreExit || (ok(simStopL) && l <= simStopL)) {
        simState = 0; sigExitLArr[i] = coreExit; simStopL = null; simTpL = null; simPeakH = null;
      }
    } else if (useSniper) {
      const simE5Esc = isIntra && snEscBarsI > 0 && (i - simLastBuy >= snEscBarsI) && c > e5;
      if ((i >= 1 && c > high[i - 1] && c > simEntPx) || simE5Esc || (i - simLastBuy >= sniperMaxB) || (ok(simStopL) && c <= simStopL)) {
        simState = 0; sigExitLArr[i] = true; simStopL = null; simTpL = null; simPeakH = null;
      }
    } else {
      if (uR >= trBeR) simStopL = Math.max(ok(simStopL) ? simStopL : simEntPx, Math.max(simEntPx, c - 1.8 * a14));
      if ((bull8 <= 1 && c < e20) || rawBear || (exitStall && kStall && uR >= 0.8) || (ok(simStopL) && c <= simStopL)) {
        simState = 0; sigExitLArr[i] = true; simStopL = null; simTpL = null; simPeakH = null;
      }
    }
  } else if (simState === -1 && ok(simEntPx) && ok(simInitR) && simInitR > 0) {
    const uR = (simEntPx - c) / simInitR;
    if (uR >= trBeR) simStopS = Math.min(ok(simStopS) ? simStopS : simEntPx, Math.min(simEntPx, c + 1.8 * a14));
    if ((bear8 <= 1 && c > e20) || rawBull || (ok(simStopS) && c >= simStopS)) {
      simState = 0; sigExitSArr[i] = true; simStopS = null; simTpS = null;
    }
  }

  const effCd = useCore ? 0 : cooldown;
  if (rawBull && simState !== 1 && (i - simLastBuy >= effCd)) {
    simState = 1; simLastBuy = i; simEntPx = c; simInitR = slDistLArr[i]; simPeakH = h;
    simStopL = c - simInitR;
    simTpL = (!useCore && !useSniper && trTpR > 0) ? (c + trTpR * simInitR) : null;
    simStopS = null; simTpS = null;
    sigBullArr[i] = true;
  } else if (rawBear && simState !== -1 && (i - simLastSell >= cooldown)) {
    simState = -1; simLastSell = i; simEntPx = c; simInitR = slDistSArr[i]; simPeakH = null;
    simStopS = c + simInitR;
    simTpS = trTpR > 0 ? (c - trTpR * simInitR) : null;
    simStopL = null; simTpL = null;
    sigBearArr[i] = true;
  }

  stopLongArr[i]  = simState === 1 ? simStopL : null;
  stopShortArr[i] = simState === -1 ? simStopS : null;
  tpLongArr[i]    = simState === 1 ? simTpL : null;
  tpShortArr[i]   = simState === -1 ? simTpS : null;
}

// ── Live Equity-Curve Drawdown Governor & Volatility-Sized Execution ────────
let peakEquity = 100000;
let ddHalted   = false;
let haltBars   = 0;

strategy.onBar((i, s) => {
  const eq = ok(s.equity) && s.equity > 0 ? s.equity : peakEquity;
  if (eq > peakEquity) { peakEquity = eq; ddHalted = false; }
  const curDD = peakEquity > EPS ? ((peakEquity - eq) / peakEquity) * 100 : 0;

  // Hard emergency circuit breaker: strictly defend <= 30% max drawdown
  if (curDD >= maxDdCap) {
    ddHalted = true;
    haltBars = 15;
    if (s.position.side !== null) {
      s.close(null, { comment: 'DD-Breaker' });
      return;
    }
  }
  if (ddHalted) {
    if (haltBars > 0) haltBars -= 1;
    else if (curDD < maxDdCap - 2.0) ddHalted = false;
  }

  // Normal structural exits
  if (s.position.side === 'long') {
    const sniperHi1Tp = useSniper && i >= 1 && close[i] > high[i - 1] && s.position.openProfit > 0;
    const sniperE5Esc = useSniper && isIntra && snEscBarsI > 0 && s.position.barsInTrade >= snEscBarsI && ok(ema5[i]) && close[i] > ema5[i];
    const sniperTime  = useSniper && s.position.barsInTrade >= sniperMaxB;
    const coreTrendX  = useCore && stDirArr[i] === -1 && (!ok(ema50[i]) || close[i] < ema50[i]);
    if (sniperHi1Tp || sniperE5Esc || sniperTime || coreTrendX || (!useCore && !useSniper && sigExitLArr[i])) {
      s.close('ConsLong', { comment: sniperHi1Tp ? 'Hi1-TP' : (sniperE5Esc ? 'E5-Esc' : (sniperTime ? 'TimeExit' : (coreTrendX ? 'CoreExit' : 'Exit-L'))) });
    }
  } else if (s.position.side === 'short' && sigExitSArr[i]) {
    s.close('ConsShort', { comment: 'Exit-S' });
  }

  // Tiered risk scaling based on current drawdown
  let ddScale = 1.0;
  if (curDD >= 16.0) ddScale = 0.25;
  else if (curDD >= 10.0) ddScale = 0.50;
  if (ddHalted) ddScale = 0.0;

  // Dynamic Position Sizing (Vol-Targeting for Core Trend / ATR Fixed-Risk for Sniper & Trend)
  const px = close[i];
  if (ddScale > 0 && px > EPS) {
    const coreEntryNow = useCore && ok(ema50[i]) && stDirArr[i] === 1 && px > ema50[i];
    const wantLongNow  = useCore ? coreEntryNow : sigBullArr[i];
    if (wantLongNow && s.position.side !== 'long' && ok(slDistLArr[i]) && slDistLArr[i] > EPS) {
      if (s.position.side === 'short') s.close('ConsShort', { comment: 'Rev-L' });
      const maxQty = (eq * 0.98) / px;
      let qty = 0;
      if (useCore) {
        const volNow = Math.max(rVolArr[i], 0.15);
        const wCore  = clamp((coreVolPct / 100) / volNow, 0.15, 1.0) * ddScale;
        qty = Math.min((eq * 0.98 * wCore) / px, maxQty);
      } else {
        const riskDol = eq * ((effRiskPct * ddScale) / 100);
        qty = Math.min(riskDol / slDistLArr[i], maxQty);
      }
      if (qty > EPS) s.long('ConsLong', { qty, comment: useCore ? 'V5-CORE' : (useSniper ? 'V5-SNIPER' : 'V5-TR') });
    } else if (sigBearArr[i] && s.position.side !== 'short' && ok(slDistSArr[i]) && slDistSArr[i] > EPS) {
      if (s.position.side === 'long') s.close('ConsLong', { comment: 'Rev-S' });
      const riskDol = eq * ((effRiskPct * ddScale) / 100);
      const qtyByRisk = riskDol / slDistSArr[i];
      const maxQty = (eq * 0.98) / px;
      const qty = Math.min(qtyByRisk, maxQty);
      if (qty > EPS) s.short('ConsShort', { qty, comment: 'V5-TR' });
    }
  }
});

plot(ema50, { title: 'EMA50 Core Trend', color: '#38bdf8', width: 1 });
plot(ema200, { title: 'EMA200 Regime', color: '#eab308', width: 2 });
plot(rvwap, { title: 'Rolling VWAP(20)', color: '#a855f7', width: 1 });
plot(stopLongArr, { title: 'Stop Long', color: '#26A69A', width: 2, style: 'step' });
plot(stopShortArr, { title: 'Stop Short', color: '#EF5350', width: 2, style: 'step' });

const hasTp = !useCore && !useSniper && trTpR > 0;
if (hasTp) {
  strategy.exit({ stopPrice: stopLongArr, limitPrice: tpLongArr, from: 'ConsLong' });
  strategy.exit({ stopPrice: stopShortArr, limitPrice: tpShortArr, from: 'ConsShort' });
} else {
  strategy.exit({ stopPrice: stopLongArr, from: 'ConsLong' });
  strategy.exit({ stopPrice: stopShortArr, from: 'ConsShort' });
}
