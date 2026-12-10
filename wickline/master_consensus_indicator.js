// ============================================================================
// Master Consensus Indicator V2.5 — Wickline Native JS Real-Time Edition
// Integrates 6 Orthogonal V2 Skills:
//   1. turtle_donchian_trend         (海龟唐奇安 V2: 55中轨过滤 + 吊灯止损)
//   2. minervini_vcp_sepa            (米勒维尼 V2: 日内自适应 + 6棒蓄势 + EMA21回踩)
//   3. sperandeo_123_2b              (维克托 V2: ATR显著枢轴 + BOS + 严苛2B)
//   4. bollinger_stat_regime         (布林统计 V2: 中轨回踩 + 严苛背离 + 死水过滤)
//   5. coulling_vpa_effort           (威科夫VPA V2: 连续流 + 无抛压锁票 + 5柱支点)
//   6. structure_box_trendline_stall (实时趋势线 · 动态箱体 · 破位 · 放量滞涨/止跌)
// Dual-Track Real-Time Architecture:
//   - Trendlines, Active Box, Live Preview Tags & HUD Table refresh EVERY TICK (n - 1)!
//   - Confirmed Consensus Buy/Sell Markers remain strictly bar-close (No-Repaint).
// ============================================================================
if (typeof draw === 'undefined') throw new Error('This script needs Wickline 0.1.24 or newer. Update Wickline to run it.');
indicator('Master Consensus V2.5 (6-School Real-Time)', { overlay: true, shortName: 'Master V2.5', requires: '0.1.24' });

// ── 1. User Inputs ──────────────────────────────────────────────────────────
const voteMode     = input('Consensus mode', 'Count', { options: ['Count', 'Weighted'] });
const minVotes     = input('Min agreeing votes (Count)', 3, { min: 1, max: 6, step: 1 });
const minWeight    = input('Min weighted votes', 3.0, { min: 0.5, max: 18.0, step: 0.25 });
const cooldownBars = input('Signal cooldown (bars)', 5, { min: 0, max: 100, step: 1 });
const dirFilter    = input('Direction & Regime', 'Auto Regime', { options: ['Auto Regime', 'Long Only', 'Both', 'Short Only'] });
const vetoStall    = input('Veto long on HV stalling', true);
const stopMode     = input('Stop-loss aggregation', 'Average', { options: ['Average', 'Conservative', 'ATR Fallback'] });
const minStopAtr   = input('Min initial stop (ATR14)', 1.4, { min: 0.8, max: 3.0, step: 0.1 });

const en1 = input('1. Turtle Donchian V2', true);
const w1  = input('1. Weight Turtle', 1.0, { min: 0, max: 3, step: 0.25 });
const en2 = input('2. Minervini VCP V2', true);
const w2  = input('2. Weight Minervini', 1.0, { min: 0, max: 3, step: 0.25 });
const en3 = input('3. Sperandeo BOS/2B V2', true);
const w3  = input('3. Weight Sperandeo', 1.0, { min: 0, max: 3, step: 0.25 });
const en4 = input('4. Bollinger Pullback V2', true);
const w4  = input('4. Weight Bollinger', 1.0, { min: 0, max: 3, step: 0.25 });
const en5 = input('5. Coulling VPA V2', true);
const w5  = input('5. Weight VPA', 1.0, { min: 0, max: 3, step: 0.25 });
const en6 = input('6. Box/Trendline/Stall', true);
const w6  = input('6. Weight Structure', 1.25, { min: 0, max: 3, step: 0.25 });

const mAutoTf    = input('[SK2] Intraday EMA21/50/150', true);
const bOscType   = input('[SK4] Confirm oscillator', 'RSI', { options: ['RSI', 'MFI'] });
const vDecay     = input('[SK5] VPA inertia decay', 0.88, { min: 0.75, max: 0.95, step: 0.01 });
const boxMinB    = input('[SK6] Box min bars', 6, { min: 4, max: 20, step: 1 });
const boxMaxAtr  = input('[SK6] Box max height (ATR)', 3.2, { min: 1.5, max: 6.0, step: 0.2 });
const stallVolM  = input('[SK6] HV stalling vol mult', 1.50, { min: 1.15, max: 2.5, step: 0.05 });

const showTL     = input('Draw auto trendlines', true);
const showBox    = input('Draw consolidation boxes', true);
const showEvTags = input('Draw break/stall labels', true);
const showEma200 = input('Plot EMA200 regime line', true);
const showStop   = input('Plot consensus stop line', true);
const showTable  = input('Show real-time HUD table', true);
const enNotify   = input('Enable live desktop notify()', true);
const enLiveWarn = input('Live intrabar stall/break notify', true);

// ── 2. Deterministic Helpers ────────────────────────────────────────────────
const EPS = 1e-10;
const ok = (x) => x !== null && x !== undefined && Number.isFinite(x);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

function calcMfi(len) {
  const out = new Array(n).fill(null);
  const pos = new Array(n).fill(0);
  const neg = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const tp = (high[i] + low[i] + close[i]) / 3;
    const tpP = (high[i - 1] + low[i - 1] + close[i - 1]) / 3;
    const mf = tp * (ok(volume[i]) ? volume[i] : 0);
    if (tp > tpP) pos[i] = mf;
    else if (tp < tpP) neg[i] = mf;
  }
  let sp = 0, sn = 0;
  for (let i = 1; i < n; i++) {
    sp += pos[i]; sn += neg[i];
    if (i > len) { sp -= pos[i - len]; sn -= neg[i - len]; }
    if (i >= len) {
      if (sn <= EPS && sp <= EPS) out[i] = 50;
      else if (sn <= EPS) out[i] = 100;
      else out[i] = 100 - 100 / (1 + sp / sn);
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

function aggStopLong(items, mode, c, atr, minA) {
  const fb = c - Math.max(2.0, minA) * atr;
  const cap = c - minA * atr;
  let res = fb;
  if (mode !== 'ATR Fallback') {
    let sum = 0, cnt = 0, maxS = null;
    for (let j = 0; j < items.length; j++) {
      const it = items[j];
      if (it.use && ok(it.stop) && it.stop < cap) {
        sum += it.stop; cnt += 1;
        maxS = maxS === null ? it.stop : Math.max(maxS, it.stop);
      }
    }
    if (cnt > 0) res = mode === 'Average' ? (sum / cnt) : maxS;
  }
  return Math.min(res, cap);
}

function aggStopShort(items, mode, c, atr, minA) {
  const fb = c + Math.max(2.0, minA) * atr;
  const cap = c + minA * atr;
  let res = fb;
  if (mode !== 'ATR Fallback') {
    let sum = 0, cnt = 0, minS = null;
    for (let j = 0; j < items.length; j++) {
      const it = items[j];
      if (it.use && ok(it.stop) && it.stop > cap) {
        sum += it.stop; cnt += 1;
        minS = minS === null ? it.stop : Math.min(minS, it.stop);
      }
    }
    if (cnt > 0) res = mode === 'Average' ? (sum / cnt) : minS;
  }
  return Math.max(res, cap);
}

// ── 3. Precompute Technical Series ──────────────────────────────────────────
const atr5   = ta.atr(5);
const atr14  = ta.atr(14);
const atr20  = ta.atr(20);
const ema20  = ta.ema(close, 20);
const ema21  = ta.ema(close, 21);
const ema200 = ta.ema(close, 200);
const sma50  = ta.sma(close, 50);
const sma150 = ta.sma(close, 150);
const sma200 = ta.sma(close, 200);

// SK1
const tUEntry = ta.shift(ta.highest(high, 20), 1);
const tDEntry = ta.shift(ta.lowest(low, 20), 1);
const tUExit  = ta.shift(ta.highest(high, 10), 1);
const tDExit  = ta.shift(ta.lowest(low, 10), 1);
const tUReg   = ta.shift(ta.highest(high, 55), 1);
const tDReg   = ta.shift(ta.lowest(low, 55), 1);
const tMReg   = new Array(n).fill(null);
for (let i = 0; i < n; i++) if (ok(tUReg[i]) && ok(tDReg[i])) tMReg[i] = (tUReg[i] + tDReg[i]) * 0.5;

// SK2
const isIntra  = mAutoTf && Boolean(timeframe && timeframe.intraday);
const tfSec    = timeframe && ok(timeframe.seconds) ? timeframe.seconds : 86400;
const isShInt  = isIntra && tfSec <= 900;
const mStopCap = isIntra ? (isShInt ? 2.5 : 3.5) : 6.0;
const mFast    = isIntra ? ema21 : sma50;
const mMid     = isIntra ? sma50 : sma150;
const mSlow    = isIntra ? sma150 : sma200;
const mSlpLag  = isIntra ? 15 : 20;
const mHiW     = ta.highest(high, isIntra ? 120 : 252);
const mLoW     = ta.lowest(low, isIntra ? 120 : 252);
const mHiT     = ta.shift(ta.highest(high, 6), 1);
const mLoT     = ta.shift(ta.lowest(low, 6), 1);
const mHiB     = ta.shift(ta.highest(high, 24), 1);
const mLoB     = ta.shift(ta.lowest(low, 24), 1);
const mVol5    = ta.sma(volume, 5);
const mVol30   = ta.sma(volume, 30);
const recLo3   = ta.lowest(low, 3);
const recHi3   = ta.highest(high, 3);
const recLo3P  = ta.shift(recLo3, 1);
const recHi3P  = ta.shift(recHi3, 1);

// SK3 & SK6 Pivots
const sPhArr = calcCausalPivots(high, 4, 2, true);
const sPlArr = calcCausalPivots(low, 4, 2, false);
const kPhArr = calcCausalPivots(high, 5, 2, true);
const kPlArr = calcCausalPivots(low, 5, 2, false);

// SK4 Bollinger V2
const bbRes  = ta.bb(close, 20, 2.0);
const bUb    = bbRes.upper;
const bMb    = bbRes.basis;
const bLb    = bbRes.lower;
const bPctB  = new Array(n).fill(0.5);
const bBw    = new Array(n).fill(0);
for (let i = 0; i < n; i++) {
  if (ok(bUb[i]) && ok(bLb[i]) && bUb[i] - bLb[i] > EPS) {
    bPctB[i] = (close[i] - bLb[i]) / (bUb[i] - bLb[i]);
    if (ok(bMb[i]) && bMb[i] > EPS) bBw[i] = (bUb[i] - bLb[i]) / bMb[i];
  }
}
const bBwLo  = ta.lowest(bBw, 50);
const bOsc   = bOscType === 'MFI' ? calcMfi(10) : ta.rsi(close, 10);
const bMinPB = ta.shift(ta.lowest(bPctB, 15), 2);
const bMaxPB = ta.shift(ta.highest(bPctB, 15), 2);
const bMinO  = ta.shift(ta.lowest(bOsc, 15), 2);
const bMaxO  = ta.shift(ta.highest(bOsc, 15), 2);
const bLo6   = ta.lowest(low, 6);
const bHi6   = ta.highest(high, 6);

// SK5 & SK6 Volume/Box Series
const volSma = ta.sma(volume, 20);
const vTrMa  = ta.sma(close, 10);
const kWinHi = ta.shift(ta.highest(high, boxMinB), 1);
const kWinLo = ta.shift(ta.lowest(low, boxMinB), 1);
const kHi10P = ta.shift(ta.highest(high, 10), 1);
const kLo10P = ta.shift(ta.lowest(low, 10), 1);
const kHi20  = ta.highest(high, 20);
const kLo20  = ta.lowest(low, 20);

// ── 4. Confirmed-Bar State Machine (0 .. n - 2) + Drawings Queue ────────────
const stopLongLine  = new Array(n).fill(null);
const stopShortLine = new Array(n).fill(null);
const buyMarkers    = new Array(n).fill(false);
const sellMarkers   = new Array(n).fill(false);

const boxHistory = []; // { x1, top, x2, bot, state: 'active'|'up'|'dn' }
const evTags     = []; // { idx, price, text, color, pos }

let v1 = 0, tEntPx = null, tEntN = null, tPeakH = null, tTrgL = null, tActSL = null, tActSS = null;
let v2 = 0, mArmCnt = 0, mPivHi = null, mPivLo = null, mEntPx = null, mInitSL = null, mActSL = null, mInitSS = null, mActSS = null, mBlwDef = 0, mAbvDef = 0;
let v3 = 0, sPh1 = null, sXh1 = null, sPh2 = null, sXh2 = null, sPl1 = null, sXl1 = null, sPl2 = null, sXl2 = null;
let sLoSwAct = false, sLoSwBar = null, sLoSwPx = null, sUsedLo = false;
let sHiSwAct = false, sHiSwBar = null, sHiSwPx = null, sUsedHi = false, sActSL = null, sActSS = null;
let v4 = 0, bKind = 0;
let v5 = 0, vCeil = null, vFloor = null, vPress = 0;
let v6 = 0, kPh1 = null, kXh1 = null, kPh2 = null, kXh2 = null, kPl1 = null, kXl1 = null, kPl2 = null, kXl2 = null;
let kBoxAct = false, kBoxTop = null, kBoxBot = null, kBoxStart = null, kLastBTop = null, kLastBBot = null, kBrkBar = -1000, kBrkDir = 0, kStallAgo = 999;

let consState = 0, lastBuyBar = -10000, lastSellBar = -10000, consStopL = null, consStopS = null, indEntPx = null, indInitRisk = null;
let lastConfTrigger = null;

const lastClosed = Math.max(-1, n - 2);
for (let i = 0; i <= lastClosed; i++) {
  const c = close[i], o = open[i], h = high[i], l = low[i];
  const a14 = ok(atr14[i]) ? atr14[i] : Math.max(h - l, EPS);
  const a20 = ok(atr20[i]) ? atr20[i] : a14;
  const bRng = Math.max(h - l, EPS);
  const clsPos = (c - l) / bRng;
  const bodyP  = Math.abs(c - o) / bRng;
  const upWk   = (h - Math.max(o, c)) / bRng;
  const dnWk   = (Math.min(o, c) - l) / bRng;
  const clv    = ((c - l) - (h - c)) / bRng;
  const sprRat = a14 > EPS ? bRng / a14 : 1;

  const regBull = !(ok(ema200[i]) && i >= 5 && ok(ema200[i - 5])) ? true : (c > ema200[i] && ema200[i] >= ema200[i - 5] * 0.999);
  const regBear = !(ok(ema200[i]) && i >= 5 && ok(ema200[i - 5])) ? true : (c < ema200[i] && ema200[i] <= ema200[i - 5] * 1.001);

  // SK1 Turtle V2
  const tChanOk = ok(tUEntry[i]) && ok(tDEntry[i]) && (tUEntry[i] - tDEntry[i]) >= 1.5 * a20;
  const tMOk    = i >= 5 && ok(tMReg[i]) && ok(tMReg[i - 5]);
  const tBullT  = tChanOk && c > tUEntry[i] && clsPos >= 0.55 && (c - tUEntry[i]) / Math.max(a20, EPS) <= 2.5 && tMOk && c > tMReg[i] && tMReg[i] >= tMReg[i - 5];
  const tBearT  = tChanOk && c < tDEntry[i] && clsPos <= 0.45 && (tDEntry[i] - c) / Math.max(a20, EPS) <= 2.5 && tMOk && c < tMReg[i] && tMReg[i] <= tMReg[i - 5];
  if (v1 === 1) {
    tPeakH = ok(tPeakH) ? Math.max(tPeakH, h) : h;
    if (ok(tEntPx) && ok(tEntN) && tPeakH >= tEntPx + tEntN) tActSL = Math.max(ok(tActSL) ? tActSL : tEntPx - 2 * tEntN, tPeakH - 2.2 * a20);
  } else if (v1 === -1) {
    tTrgL = ok(tTrgL) ? Math.min(tTrgL, l) : l;
    if (ok(tEntPx) && ok(tEntN) && tTrgL <= tEntPx - tEntN) tActSS = Math.min(ok(tActSS) ? tActSS : tEntPx + 2 * tEntN, tTrgL + 2.2 * a20);
  }
  if (v1 === 1 && ((ok(tDExit[i]) && c < tDExit[i]) || (ok(tActSL) && c <= tActSL)) && !tBearT) { v1 = 0; tActSL = null; tPeakH = null; }
  else if (v1 === -1 && ((ok(tUExit[i]) && c > tUExit[i]) || (ok(tActSS) && c >= tActSS)) && !tBullT) { v1 = 0; tActSS = null; tTrgL = null; }
  if (tBullT && v1 !== 1) { v1 = 1; tEntPx = c; tEntN = a20; tPeakH = h; tActSL = c - 2.0 * a20; tActSS = null; }
  else if (tBearT && v1 !== -1) { v1 = -1; tEntPx = c; tEntN = a20; tTrgL = l; tActSS = c + 2.0 * a20; tActSL = null; }

  // SK2 Minervini V2
  const mRsPos = ok(mHiW[i]) && ok(mLoW[i]) ? (c - mLoW[i]) / Math.max(mHiW[i] - mLoW[i], EPS) : 0.5;
  const mHasSl = i >= mSlpLag && ok(mSlow[i]) && ok(mSlow[i - mSlpLag]) && ok(mFast[i]) && ok(mMid[i]);
  const mS2Ok  = mHasSl && c > mFast[i] && mFast[i] > mMid[i] && mMid[i] > mSlow[i] && mSlow[i] > mSlow[i - mSlpLag] && mRsPos >= 0.65;
  const mS4Ok  = mHasSl && c < mFast[i] && mFast[i] < mMid[i] && mMid[i] < mSlow[i] && mSlow[i] < mSlow[i - mSlpLag] && mRsPos <= 0.35;
  const mRT = ok(mHiT[i]) && mHiT[i] > 0 ? (mHiT[i] - mLoT[i]) / mHiT[i] : 1;
  const mRB = ok(mHiB[i]) && mHiB[i] > 0 ? (mHiB[i] - mLoB[i]) / mHiB[i] : 1;
  const mAtrSq = i >= 1 && ok(atr20[i - 1]) && atr20[i - 1] > 0 && ok(atr5[i - 1]) && atr5[i - 1] / atr20[i - 1] < 0.85;
  const mAtrDp = i >= 1 && ok(atr20[i - 1]) && atr20[i - 1] > 0 && ok(atr5[i - 1]) && atr5[i - 1] / atr20[i - 1] < 0.78;
  const mVolDr = i >= 1 && ok(mVol30[i - 1]) && mVol30[i - 1] > 0 && ok(mVol5[i - 1]) && mVol5[i - 1] / mVol30[i - 1] < 0.95;
  if (((mRT < 0.72 * mRB && mRB <= 0.45) || mAtrSq) && (mVolDr || mAtrDp)) { mArmCnt = 6; mPivHi = mHiT[i]; mPivLo = mLoT[i]; }
  else if (mArmCnt > 0) mArmCnt -= 1;
  const e21 = ok(ema21[i]) ? ema21[i] : c;
  const mNotExtL = c <= e21 + 3.0 * a14;
  const mNotExtS = c >= e21 - 3.0 * a14;
  const mBullT = (mS2Ok && mArmCnt > 0 && ok(mPivHi) && c > mPivHi && c > o && clsPos >= 0.55 && mNotExtL) || (i >= 1 && mS2Ok && ok(recLo3P[i]) && recLo3P[i] <= e21 + 0.5 * a14 && c > e21 && c > high[i - 1] && c > o && clsPos >= 0.60 && mNotExtL);
  const mBearT = (mS4Ok && mArmCnt > 0 && ok(mPivLo) && c < mPivLo && c < o && clsPos <= 0.45 && mNotExtS) || (i >= 1 && mS4Ok && ok(recHi3P[i]) && recHi3P[i] >= e21 - 0.5 * a14 && c < e21 && c < low[i - 1] && c < o && clsPos <= 0.40 && mNotExtS);
  mBlwDef = c < e21 - 0.5 * a14 ? mBlwDef + 1 : 0;
  mAbvDef = c > e21 + 0.5 * a14 ? mAbvDef + 1 : 0;
  if (v2 === 1 && ok(mEntPx) && ok(mInitSL) && c >= mEntPx + 2.0 * (mEntPx - mInitSL)) mActSL = Math.max(mActSL, mEntPx);
  if (v2 === -1 && ok(mEntPx) && ok(mInitSS) && c <= mEntPx - 2.0 * (mInitSS - mEntPx)) mActSS = Math.min(mActSS, mEntPx);
  if (v2 === 1 && ((ok(mActSL) && c <= mActSL) || (ok(sma50[i]) && c < sma50[i]) || mBlwDef >= 2) && !mBearT) { v2 = 0; mActSL = null; }
  else if (v2 === -1 && ((ok(mActSS) && c >= mActSS) || (ok(sma50[i]) && c > sma50[i]) || mAbvDef >= 2) && !mBullT) { v2 = 0; mActSS = null; }
  if (mBullT && v2 !== 1) {
    v2 = 1; mEntPx = c;
    const rl = ok(recLo3[i]) ? recLo3[i] : l;
    mInitSL = Math.max(Math.min(Math.min(ok(mPivLo) ? mPivLo : rl, rl) - 0.35 * a14, c - 1.2 * a14), c * (1 - mStopCap / 100));
    mActSL = mInitSL; mActSS = null; mArmCnt = 0;
  } else if (mBearT && v2 !== -1) {
    v2 = -1; mEntPx = c;
    const rh = ok(recHi3[i]) ? recHi3[i] : h;
    mInitSS = Math.min(Math.max(Math.max(ok(mPivHi) ? mPivHi : rh, rh) + 0.35 * a14, c + 1.2 * a14), c * (1 + mStopCap / 100));
    mActSS = mInitSS; mActSL = null; mArmCnt = 0;
  }

  // SK3 Sperandeo V2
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
  const sHasDn = ok(sPh1) && ok(sPh2) && sPh1 < sPh2 && sXh1 > sXh2;
  const sHasUp = ok(sPl1) && ok(sPl2) && sPl1 > sPl2 && sXl1 > sXl2;
  const sDnTL  = sHasDn ? sPh1 + ((sPh1 - sPh2) / (sXh1 - sXh2)) * (i - sXh1) : null;
  const sUpTL  = sHasUp ? sPl1 + ((sPl1 - sPl2) / (sXl1 - sXl2)) * (i - sXl1) : null;
  const sBull123 = i >= 1 && sHasDn && c > sDnTL && sHasUp && c > sPh1 && close[i - 1] <= sPh1;
  const sBear123 = i >= 1 && sHasUp && c < sUpTL && sHasDn && c < sPl1 && close[i - 1] >= sPl1;
  const sBullBos = i >= 1 && sHasUp && ok(sPh1) && c > sPh1 && close[i - 1] <= sPh1 && c > o && clsPos >= 0.55;
  const sBearBos = i >= 1 && sHasDn && ok(sPl1) && c < sPl1 && close[i - 1] >= sPl1 && c < o && clsPos <= 0.45;
  let sBull2b = false;
  if (ok(sPl1) && !sUsedLo) {
    if (!sLoSwAct && l < sPl1 - 0.15 * a14) { sLoSwAct = true; sLoSwBar = i; sLoSwPx = l; }
    else if (sLoSwAct) sLoSwPx = Math.min(sLoSwPx, l);
    if (sLoSwAct) {
      if (i - sLoSwBar <= 4) { if (c > sPl1 && c > o && clsPos >= 0.60 && (bodyP >= 0.35 || dnWk >= 0.35)) { sBull2b = true; sUsedLo = true; sLoSwAct = false; } }
      else sLoSwAct = false;
    }
  }
  let sBear2b = false;
  if (ok(sPh1) && !sUsedHi) {
    if (!sHiSwAct && h > sPh1 + 0.15 * a14) { sHiSwAct = true; sHiSwBar = i; sHiSwPx = h; }
    else if (sHiSwAct) sHiSwPx = Math.max(sHiSwPx, h);
    if (sHiSwAct) {
      if (i - sHiSwBar <= 4) { if (c < sPh1 && c < o && clsPos <= 0.40 && (bodyP >= 0.35 || upWk >= 0.35)) { sBear2b = true; sUsedHi = true; sHiSwAct = false; } }
      else sHiSwAct = false;
    }
  }
  const sBullT = sBull123 || sBullBos || sBull2b;
  const sBearT = sBear123 || sBearBos || sBear2b;
  if (v3 === 1 && ((ok(sActSL) && c < sActSL) || (ok(sPl1) && c < sPl1 - 0.25 * a14 && i > sXl1 + 2)) && !sBearT) { v3 = 0; sActSL = null; }
  else if (v3 === -1 && ((ok(sActSS) && c > sActSS) || (ok(sPh1) && c > sPh1 + 0.25 * a14 && i > sXh1 + 2)) && !sBullT) { v3 = 0; sActSS = null; }
  if (sBullT && v3 !== 1) { v3 = 1; sActSL = Math.min((sBull2b && ok(sLoSwPx) ? sLoSwPx : (ok(sPl1) ? sPl1 : l)) - 0.60 * a14, c - 1.2 * a14); sActSS = null; }
  else if (sBearT && v3 !== -1) { v3 = -1; sActSS = Math.max((sBear2b && ok(sHiSwPx) ? sHiSwPx : (ok(sPh1) ? sPh1 : h)) + 0.60 * a14, c + 1.2 * a14); sActSL = null; }

  // SK4 Bollinger V2
  const pb = bPctB[i];
  const osc = ok(bOsc[i]) ? bOsc[i] : 50;
  const oscP = i >= 1 && ok(bOsc[i - 1]) ? bOsc[i - 1] : 50;
  const mbSlp = i >= 5 && ok(bMb[i]) && ok(bMb[i - 5]) ? bMb[i] - bMb[i - 5] : 0;
  const bDead = ok(bBwLo[i]) && bBw[i] <= bBwLo[i] * 1.15 && pb >= 0.35 && pb <= 0.65;
  const bWBot = i >= 2 && ok(bMinPB[i]) && bMinPB[i] < 0 && (bPctB[i - 1] < 0.25 || pb < 0.30) && pb > bMinPB[i] + 0.12 && ok(bMinO[i]) && osc > bMinO[i] + 6 && osc > oscP && c > o && c > high[i - 1];
  const bMTop = i >= 2 && ok(bMaxPB[i]) && bMaxPB[i] > 1 && (bPctB[i - 1] >= 0.85 || pb >= 0.80) && ok(bMaxO[i]) && osc < bMaxO[i] - 6 && osc < oscP && c < o && c < low[i - 1];
  const bMidL = i >= 1 && mbSlp > 0 && ok(recLo3P[i]) && ok(bMb[i]) && recLo3P[i] <= bMb[i] + 0.3 * a14 && ok(bLb[i]) && c > bLb[i] && pb >= 0.52 && pb <= 0.88 && c > o && osc >= 48 && osc > oscP && !bMTop;
  const bMidS = i >= 1 && mbSlp < 0 && ok(recHi3P[i]) && ok(bMb[i]) && recHi3P[i] >= bMb[i] - 0.3 * a14 && ok(bUb[i]) && c < bUb[i] && pb >= 0.12 && pb <= 0.48 && c < o && osc <= 52 && osc < oscP && !bWBot;
  const bHBull = !bMTop && !bDead && pb > 0.55 && mbSlp >= 0 && osc >= 52;
  const bHBear = !bWBot && !bDead && pb < 0.45 && mbSlp <= 0 && osc <= 48;
  if (bMTop) { v4 = -1; bKind = 2; }
  else if (bWBot) { v4 = 1; bKind = 2; }
  else if (bMidL) { v4 = 1; bKind = 3; }
  else if (bMidS) { v4 = -1; bKind = 3; }
  else if (bHBull) { v4 = 1; bKind = 1; }
  else if (bHBear) { v4 = -1; bKind = 1; }
  else { if (v4 === 1 && pb < 0.38) { v4 = 0; bKind = 0; } else if (v4 === -1 && pb > 0.62) { v4 = 0; bKind = 0; } }

  // SK5 VPA V2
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
    const vStop = vInDn && dnWk >= 0.45 && clsPos >= 0.55 && vIsHi;
    if (vStop) evImp += vIsUlt ? 60 : 45;
    const vTop = vInUp && upWk >= 0.45 && clsPos <= 0.45 && vIsHi;
    if (vTop) evImp -= vIsUlt ? 60 : 45;
    if ((sprRat <= 0.70 || bodyP <= 0.25) && vIsUlt && !vStop && !vTop) evImp += vInDn ? 30 : (vInUp ? -30 : 0);
    vTrapB = c > o && sprRat >= 1.25 && bodyP >= 0.60 && vIsTrap;
    vTrapS = c < o && sprRat >= 1.25 && bodyP >= 0.60 && vIsTrap;
    if (vTrapB) evImp -= 25;
    if (vTrapS) evImp += 25;
    if (i >= 1 && ok(prevC) && c > prevC && close[i - 1] <= prevC) { if (vIsHi) evImp += 45; else if (vIsTrap) { evImp -= 20; vTrapB = true; } }
    if (i >= 1 && ok(prevF) && c < prevF && close[i - 1] >= prevF) { if (vIsHi) evImp -= 45; else if (vIsTrap) { evImp += 20; vTrapS = true; } }
    const noSup = v5 === 1 && volRat < 0.85 && sprRat < 0.85 && c >= o - 0.5 * a14;
    const noDem = v5 === -1 && volRat < 0.85 && sprRat < 0.85 && c <= o + 0.5 * a14;
    vPress = clamp(((noSup || noDem) ? 0.95 : vDecay) * vPress + clamp(baseFlow + evImp, -100, 100), -100, 100);
  } else vPress = 0;
  if (!hasVol) v5 = 0;
  else if (v5 === 0) { if (vPress >= 25 && !vTrapB) v5 = 1; else if (vPress <= -25 && !vTrapS) v5 = -1; }
  else if (v5 === 1) { if (vPress <= -25 && !vTrapS) v5 = -1; else if (vPress < 10 || vTrapB) v5 = 0; }
  else if (v5 === -1) { if (vPress >= 25 && !vTrapB) v5 = 1; else if (vPress > -10 || vTrapS) v5 = 0; }

  // SK6: Trendlines, Boxes, Breakdown & High-Volume Stalling
  const kHasDn = ok(kPh1) && ok(kPh2) && kPh1 < kPh2 && kXh1 > kXh2;
  const kHasUp = ok(kPl1) && ok(kPl2) && kPl1 > kPl2 && kXl1 > kXl2;
  const kDnTL  = kHasDn ? kPh1 + ((kPh1 - kPh2) / (kXh1 - kXh2)) * (i - kXh1) : null;
  const kDnTLP = kHasDn ? kPh1 + ((kPh1 - kPh2) / (kXh1 - kXh2)) * (i - 1 - kXh1) : null;
  const kUpTL  = kHasUp ? kPl1 + ((kPl1 - kPl2) / (kXl1 - kXl2)) * (i - kXl1) : null;
  const kUpTLP = kHasUp ? kPl1 + ((kPl1 - kPl2) / (kXl1 - kXl2)) * (i - 1 - kXl1) : null;
  const kTlUp  = i >= 1 && kHasDn && c > kDnTL && close[i - 1] <= kDnTLP && c > o && clsPos >= 0.55;
  const kTlDn  = i >= 1 && kHasUp && c < kUpTL && close[i - 1] >= kUpTLP && c < o && clsPos <= 0.45;
  const kBoxUp = kBoxAct && c > kBoxTop + 0.10 * a14 && c > o && clsPos >= 0.55;
  const kBoxDn = kBoxAct && c < kBoxBot - 0.10 * a14 && c < o && clsPos <= 0.45;
  const kPos20 = ok(kHi20[i]) && ok(kLo20[i]) ? (c - kLo20[i]) / Math.max(kHi20[i] - kLo20[i], EPS) : 0.5;
  const e20 = ok(ema20[i]) ? ema20[i] : c;
  const kStall = hasVol && volRat >= stallVolM && (c > e20 || (ok(kHi10P[i]) && h >= kHi10P[i])) && kPos20 >= 0.65 && ((upWk >= 0.40 && clsPos <= 0.50) || ((sprRat <= 0.85 || bodyP <= 0.25) && volRat >= stallVolM * 1.15) || (ok(kHi10P[i]) && h >= kHi10P[i] && c < o && clsPos <= 0.45));
  const kStopV = hasVol && volRat >= stallVolM && (c < e20 || (ok(kLo10P[i]) && l <= kLo10P[i])) && kPos20 <= 0.35 && ((dnWk >= 0.40 && clsPos >= 0.50) || ((sprRat <= 0.85 || bodyP <= 0.25) && volRat >= stallVolM * 1.15) || (ok(kLo10P[i]) && l <= kLo10P[i] && c > o && clsPos >= 0.55));
  kStallAgo = kStall ? 0 : (kStallAgo + 1);

  if (ok(kPhArr[i]) && (!ok(kPl1) || Math.abs(kPhArr[i] - kPl1) >= 1.0 * a14)) {
    const nXh = i - 2;
    if (ok(kXh1) && (!ok(kXl1) || kXh1 > kXl1)) { if (kPhArr[i] > kPh1) { kPh1 = kPhArr[i]; kXh1 = nXh; } }
    else { kPh2 = kPh1; kXh2 = kXh1; kPh1 = kPhArr[i]; kXh1 = nXh; }
  }
  if (ok(kPlArr[i]) && (!ok(kPh1) || Math.abs(kPh1 - kPlArr[i]) >= 1.0 * a14)) {
    const nXl = i - 2;
    if (ok(kXl1) && (!ok(kXh1) || kXl1 > kXh1)) { if (kPlArr[i] < kPl1) { kPl1 = kPlArr[i]; kXl1 = nXl; } }
    else { kPl2 = kPl1; kXl2 = kXl1; kPl1 = kPlArr[i]; kXl1 = nXl; }
  }

  if (kBoxAct) {
    if (kBoxUp) {
      boxHistory.push({ x1: kBoxStart, top: kBoxTop, x2: i, bot: kBoxBot, state: 'up' });
      kLastBTop = kBoxTop; kLastBBot = kBoxBot; kBrkBar = i; kBrkDir = 1; kBoxAct = false;
      evTags.push({ idx: i, price: l, text: 'BOX↑突破', color: '#26A69A', pos: 'below' });
    } else if (kBoxDn) {
      boxHistory.push({ x1: kBoxStart, top: kBoxTop, x2: i, bot: kBoxBot, state: 'dn' });
      kLastBTop = kBoxTop; kLastBBot = kBoxBot; kBrkBar = i; kBrkDir = -1; kBoxAct = false;
      evTags.push({ idx: i, price: h, text: 'BOX↓破位', color: '#EF5350', pos: 'above' });
    }
  } else if (ok(kWinHi[i]) && ok(kWinLo[i]) && (kWinHi[i] - kWinLo[i]) <= boxMaxAtr * a14 && (kWinHi[i] - kWinLo[i]) >= 0.4 * a14 && c <= kWinHi[i] && c >= kWinLo[i]) {
    kBoxAct = true; kBoxTop = kWinHi[i]; kBoxBot = kWinLo[i]; kBoxStart = Math.max(0, i - boxMinB);
  }
  if (kTlUp && !kBoxUp) evTags.push({ idx: i, price: l, text: 'TL↑突破', color: '#22c55e', pos: 'below' });
  if (kTlDn && !kBoxDn) evTags.push({ idx: i, price: h, text: 'TL↓破位', color: '#f43f5e', pos: 'above' });
  if (kStall) evTags.push({ idx: i, price: h, text: '⚠放量滞涨', color: '#f59e0b', pos: 'above' });
  if (kStopV) evTags.push({ idx: i, price: l, text: '★放量止跌', color: '#38bdf8', pos: 'below' });

  const fakeDnRec = kBrkDir === -1 && (i - kBrkBar <= 3) && ok(kLastBBot) && c > kLastBBot && c > o && clsPos >= 0.60;
  if (kStall || kBoxDn || kTlDn) v6 = -1;
  else if (kBoxUp || kTlUp || kStopV || fakeDnRec) v6 = 1;
  else { if (v6 === 1 && c < e20 - 0.8 * a14) v6 = 0; else if (v6 === -1 && c > e20 + 0.8 * a14) v6 = 0; }

  // Consensus Aggregation
  const sl1 = v1 === 1 && ok(tActSL) ? tActSL : (c - 2 * a20);
  const ss1 = v1 === -1 && ok(tActSS) ? tActSS : (c + 2 * a20);
  const sl2 = v2 === 1 && ok(mActSL) ? mActSL : Math.max(c - 1.5 * a14, c * (1 - mStopCap / 100));
  const ss2 = v2 === -1 && ok(mActSS) ? mActSS : Math.min(c + 1.5 * a14, c * (1 + mStopCap / 100));
  const sl3 = v3 === 1 && ok(sActSL) ? sActSL : Math.min((ok(sPl1) ? sPl1 : l) - 0.6 * a14, c - 1.2 * a14);
  const ss3 = v3 === -1 && ok(sActSS) ? sActSS : Math.max((ok(sPh1) ? sPh1 : h) + 0.6 * a14, c + 1.2 * a14);
  const sl4 = bKind === 2 && v4 === 1 ? Math.min((ok(bLo6[i]) ? bLo6[i] : l) - 0.5 * a14, c - 1.5 * a14) : Math.min(Math.max((ok(bMb[i]) ? bMb[i] : c) - a14, ok(bLb[i]) ? bLb[i] : c - 2 * a14), c - 1.5 * a14);
  const ss4 = bKind === 2 && v4 === -1 ? Math.max((ok(bHi6[i]) ? bHi6[i] : h) + 0.5 * a14, c + 1.5 * a14) : Math.max(Math.min((ok(bMb[i]) ? bMb[i] : c) + a14, ok(bUb[i]) ? bUb[i] : c + 2 * a14), c + 1.5 * a14);
  const sl5 = ok(vFloor) && vFloor < c ? Math.min(Math.max(vFloor - 0.35 * a14, c - 2.2 * a14), c - 1.4 * a14) : (c - 1.6 * a14);
  const ss5 = ok(vCeil) && vCeil > c ? Math.max(Math.min(vCeil + 0.35 * a14, c + 2.2 * a14), c + 1.4 * a14) : (c + 1.6 * a14);
  const sl6 = Math.min((ok(kLastBBot) ? kLastBBot : l) - 0.5 * a14, c - 1.4 * a14);
  const ss6 = Math.max((ok(kLastBTop) ? kLastBTop : h) + 0.5 * a14, c + 1.4 * a14);

  const bullV = (en1 && v1 === 1 ? 1 : 0) + (en2 && v2 === 1 ? 1 : 0) + (en3 && v3 === 1 ? 1 : 0) + (en4 && v4 === 1 ? 1 : 0) + (en5 && v5 === 1 ? 1 : 0) + (en6 && v6 === 1 ? 1 : 0);
  const bearV = (en1 && v1 === -1 ? 1 : 0) + (en2 && v2 === -1 ? 1 : 0) + (en3 && v3 === -1 ? 1 : 0) + (en4 && v4 === -1 ? 1 : 0) + (en5 && v5 === -1 ? 1 : 0) + (en6 && v6 === -1 ? 1 : 0);
  const bullW = (en1 && v1 === 1 ? w1 : 0) + (en2 && v2 === 1 ? w2 : 0) + (en3 && v3 === 1 ? w3 : 0) + (en4 && v4 === 1 ? w4 : 0) + (en5 && v5 === 1 ? w5 : 0) + (en6 && v6 === 1 ? w6 : 0);
  const bearW = (en1 && v1 === -1 ? w1 : 0) + (en2 && v2 === -1 ? w2 : 0) + (en3 && v3 === -1 ? w3 : 0) + (en4 && v4 === -1 ? w4 : 0) + (en5 && v5 === -1 ? w5 : 0) + (en6 && v6 === -1 ? w6 : 0);

  const allowL = dirFilter === 'Both' || dirFilter === 'Long Only' || (dirFilter === 'Auto Regime' && regBull);
  const allowS = dirFilter === 'Both' || dirFilter === 'Short Only' || (dirFilter === 'Auto Regime' && regBear);
  const stallBlk = vetoStall && kStallAgo <= 2;

  const rawBull = allowL && !stallBlk && (voteMode === 'Count' ? (bullV >= minVotes && bullV > bearV) : (bullW >= minWeight && bullW > bearW));
  const rawBear = allowS && (voteMode === 'Count' ? (bearV >= minVotes && bearV > bullV) : (bearW >= minWeight && bearW > bullW));

  const dynSL = aggStopLong([
    { use: en1 && v1 === 1, stop: sl1 }, { use: en2 && v2 === 1, stop: sl2 }, { use: en3 && v3 === 1, stop: sl3 },
    { use: en4 && v4 === 1, stop: sl4 }, { use: en5 && v5 === 1, stop: sl5 }, { use: en6 && v6 === 1, stop: sl6 },
  ], stopMode, c, a14, minStopAtr);
  const dynSS = aggStopShort([
    { use: en1 && v1 === -1, stop: ss1 }, { use: en2 && v2 === -1, stop: ss2 }, { use: en3 && v3 === -1, stop: ss3 },
    { use: en4 && v4 === -1, stop: ss4 }, { use: en5 && v5 === -1, stop: ss5 }, { use: en6 && v6 === -1, stop: ss6 },
  ], stopMode, c, a14, minStopAtr);

  if (consState === 1 && ok(indEntPx) && ok(indInitRisk) && indInitRisk > 0 && c >= indEntPx + 1.2 * indInitRisk) {
    consStopL = Math.max(ok(consStopL) ? consStopL : indEntPx, Math.max(indEntPx, dynSL));
  } else if (consState === -1 && ok(indEntPx) && ok(indInitRisk) && indInitRisk > 0 && c <= indEntPx - 1.2 * indInitRisk) {
    consStopS = Math.min(ok(consStopS) ? consStopS : indEntPx, Math.min(indEntPx, dynSS));
  }

  if (consState === 1 && ((bullV === 0 && c < e20) || rawBear || (ok(consStopL) && c <= consStopL))) { consState = 0; consStopL = null; indEntPx = null; indInitRisk = null; }
  else if (consState === -1 && ((bearV === 0 && c > e20) || rawBull || (ok(consStopS) && c >= consStopS))) { consState = 0; consStopS = null; indEntPx = null; indInitRisk = null; }

  if (rawBull && consState !== 1 && (i - lastBuyBar >= cooldownBars)) {
    consState = 1; lastBuyBar = i; indEntPx = c; consStopL = dynSL; indInitRisk = Math.max(c - dynSL, a14); consStopS = null;
    buyMarkers[i] = true;
    if (i === lastClosed) lastConfTrigger = { dir: 'BUY', bar: i, price: c, votes: bullV, stop: consStopL };
  } else if (rawBear && consState !== -1 && (i - lastSellBar >= cooldownBars)) {
    consState = -1; lastSellBar = i; indEntPx = c; consStopS = dynSS; indInitRisk = Math.max(dynSS - c, a14); consStopL = null;
    sellMarkers[i] = true;
    if (i === lastClosed) lastConfTrigger = { dir: 'SELL', bar: i, price: c, votes: bearV, stop: consStopS };
  }

  stopLongLine[i]  = consState === 1 ? consStopL : null;
  stopShortLine[i] = consState === -1 ? consStopS : null;
}

// ── 5. Real-Time Live Forming Candle (n - 1) Evaluation & Drawings ──────────
const li = n - 1;
if (li >= 0) {
  const c = close[li], o = open[li], h = high[li], l = low[li];
  const a14 = ok(atr14[li]) ? atr14[li] : Math.max(h - l, EPS);
  const bRng = Math.max(h - l, EPS);
  const clsPos = (c - l) / bRng;
  const bodyP  = Math.abs(c - o) / bRng;
  const upWk   = (h - Math.max(o, c)) / bRng;
  const dnWk   = (Math.min(o, c) - l) / bRng;
  const sprRat = a14 > EPS ? bRng / a14 : 1;
  const hasVol = ok(volume[li]) && ok(volSma[li]) && volSma[li] > EPS;
  const volRat = hasVol ? volume[li] / volSma[li] : 1;
  const e20 = ok(ema20[li]) ? ema20[li] : c;
  const kPos20 = ok(kHi20[li]) && ok(kLo20[li]) ? (c - kLo20[li]) / Math.max(kHi20[li] - kLo20[li], EPS) : 0.5;

  // Live extended trendlines up to n - 1
  const kHasDn = ok(kPh1) && ok(kPh2) && kPh1 < kPh2 && kXh1 > kXh2;
  const kHasUp = ok(kPl1) && ok(kPl2) && kPl1 > kPl2 && kXl1 > kXl2;
  const kDnTL  = kHasDn ? kPh1 + ((kPh1 - kPh2) / (kXh1 - kXh2)) * (li - kXh1) : null;
  const kDnTLP = kHasDn ? kPh1 + ((kPh1 - kPh2) / (kXh1 - kXh2)) * (li - 1 - kXh1) : null;
  const kUpTL  = kHasUp ? kPl1 + ((kPl1 - kPl2) / (kXl1 - kXl2)) * (li - kXl1) : null;
  const kUpTLP = kHasUp ? kPl1 + ((kPl1 - kPl2) / (kXl1 - kXl2)) * (li - 1 - kXl1) : null;

  if (showTL) {
    if (kHasUp && ok(kUpTL)) draw.line(kXl2, kPl2, li, kUpTL, { color: '#22c55e', width: 2, style: 'solid' });
    if (kHasDn && ok(kDnTL)) draw.line(kXh2, kPh2, li, kDnTL, { color: '#ef4444', width: 2, style: 'solid' });
  }

  // Draw latest 12 historical boxes + active real-time box
  if (showBox) {
    const startIdx = Math.max(0, boxHistory.length - 12);
    for (let j = startIdx; j < boxHistory.length; j++) {
      const bx = boxHistory[j];
      const col = bx.state === 'up' ? '#26A69A' : '#EF5350';
      draw.box(bx.x1, bx.top, bx.x2, bx.bot, { color: col, opacity: 12, borderWidth: 1 });
    }
    if (kBoxAct) {
      draw.box(kBoxStart, kBoxTop, li, kBoxBot, { color: '#38bdf8', opacity: 14, borderWidth: 1 });
    }
  }

  // Draw latest 28 confirmed event tags
  if (showEvTags) {
    const tStart = Math.max(0, evTags.length - 28);
    for (let j = tStart; j < evTags.length; j++) {
      const tg = evTags[j];
      draw.text(tg.idx, tg.price, { text: tg.text, color: tg.color, fontSize: 10, position: tg.pos, align: 'center', avoidOverlap: true });
    }
  }

  // Live forming bar detections (real-time preview)
  const liveTlUp  = li >= 1 && kHasDn && ok(kDnTL) && c > kDnTL && close[li - 1] <= kDnTLP && c > o && clsPos >= 0.55;
  const liveTlDn  = li >= 1 && kHasUp && ok(kUpTL) && c < kUpTL && close[li - 1] >= kUpTLP && c < o && clsPos <= 0.45;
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

  // Carry stop line cleanly into forming bar for visual continuity
  stopLongLine[li]  = consState === 1 ? consStopL : null;
  stopShortLine[li] = consState === -1 ? consStopS : null;

  // Real-time HUD Table (always shows live price & live structure on n - 1!)
  if (showTable) {
    const liveV6 = (liveStall || liveBoxDn || liveTlDn) ? -1 : ((liveBoxUp || liveTlUp || liveStopV) ? 1 : v6);
    const bTot = (en1 && v1 === 1 ? 1 : 0) + (en2 && v2 === 1 ? 1 : 0) + (en3 && v3 === 1 ? 1 : 0) + (en4 && v4 === 1 ? 1 : 0) + (en5 && v5 === 1 ? 1 : 0) + (en6 && liveV6 === 1 ? 1 : 0);
    const sTot = (en1 && v1 === -1 ? 1 : 0) + (en2 && v2 === -1 ? 1 : 0) + (en3 && v3 === -1 ? 1 : 0) + (en4 && v4 === -1 ? 1 : 0) + (en5 && v5 === -1 ? 1 : 0) + (en6 && liveV6 === -1 ? 1 : 0);
    const fmtV = (v, on) => (!on ? 'OFF' : (v === 1 ? 'BUY +1' : (v === -1 ? 'SELL -1' : 'WAIT 0')));
    const fmtP = (x) => (ok(x) ? x.toFixed(2) : '-');
    const fmtS = (x) => { const r = Math.round(x); return String(r === 0 ? 0 : r); };
    const regBullLive = !(ok(ema200[li]) && li >= 5 && ok(ema200[li - 5])) ? true : (c > ema200[li] && ema200[li] >= ema200[li - 5] * 0.999);
    const regBearLive = !(ok(ema200[li]) && li >= 5 && ok(ema200[li - 5])) ? true : (c < ema200[li] && ema200[li] <= ema200[li - 5] * 1.001);
    const kEvTxt = liveStall ? '⚠实时放量滞涨' : (liveBoxDn || liveTlDn ? '⚡实时破位' : (liveBoxUp || liveTlUp ? '⚡实时突破' : (liveStopV ? '★实时止跌' : (kBoxAct ? '箱体整理' : '结构监控'))));
    const stTxt = consState === 1 ? '共识多 (Call)' : (consState === -1 ? '共识空 (Put)' : '等待共振');
    const refSL = consState === 1 ? consStopL : (consState === -1 ? consStopS : null);

    draw.table([
      ['六流派实时 V2.5', '⚡现价 ' + fmtP(c), '多' + bTot + '/空' + sTot, '阈值>=' + minVotes],
      ['1.海龟通道V2', fmtV(v1, en1), '55中轨', fmtP(tMReg[li])],
      ['2.米勒维尼V2', fmtV(v2, en2), mArmCnt > 0 ? 'VCP上膛' : 'EMA21', fmtP(ema21[li])],
      ['3.维克托BOS', fmtV(v3, en3), '结构低', fmtP(sPl1)],
      ['4.布林回踩V2', fmtV(v4, en4), '%b ' + bPctB[li].toFixed(2), 'RSI ' + (ok(bOsc[li]) ? bOsc[li].toFixed(0) : '-')],
      ['5.威科夫VPA', fmtV(v5, en5), '量' + volRat.toFixed(2) + 'x', '压' + fmtS(vPress)],
      ['6.线/箱/滞涨', fmtV(liveV6, en6), kEvTxt, kBoxAct ? (kBoxBot.toFixed(1) + '-' + kBoxTop.toFixed(1)) : '-'],
      ['大势/风控', regBullLive ? 'EMA200偏多' : (regBearLive ? 'EMA200偏空' : '过渡区'), stTxt, 'SL ' + fmtP(refSL)],
    ], { position: 'topRight', fontSize: 10 });
  }

  // Live Desktop Notifications
  if (enNotify && lastConfTrigger) {
    const k = `cons-v25-${lastConfTrigger.dir}-${time[lastConfTrigger.bar]}`;
    const msg = `${lastConfTrigger.dir} (${lastConfTrigger.votes}/6) @ ${lastConfTrigger.price.toFixed(2)} | SL ${ok(lastConfTrigger.stop) ? lastConfTrigger.stop.toFixed(2) : '-'}`;
    notify(k, msg);
  }
  if (enNotify && enLiveWarn) {
    if (liveStall) notify(`live-stall-${time[li]}`, `⚠盘中实时放量滞涨 @ ${c.toFixed(2)} (量比 ${volRat.toFixed(2)}x)`);
    else if (liveBoxDn || liveTlDn) notify(`live-brkdn-${time[li]}`, `⚡盘中实时破位预警 @ ${c.toFixed(2)}`);
  }
}

// ── 6. Plots & Confirmed Markers ────────────────────────────────────────────
plot(showEma200 ? ema200 : new Array(n).fill(null), { title: 'EMA200 Regime', color: '#eab308', width: 2 });
plot(showStop ? stopLongLine : new Array(n).fill(null), { title: 'Consensus Stop Long', color: '#26A69A', width: 2, style: 'step' });
plot(showStop ? stopShortLine : new Array(n).fill(null), { title: 'Consensus Stop Short', color: '#EF5350', width: 2, style: 'step' });
plot.markers(buyMarkers, { shape: 'triangleUp', position: 'belowBar', color: '#26A69A', text: '共识买' });
plot.markers(sellMarkers, { shape: 'triangleDown', position: 'aboveBar', color: '#EF5350', text: '共识空' });
