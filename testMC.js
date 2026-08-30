import fs from 'fs';

// Pseudo-random number generator for deterministic monte carlo
function Mulberry32(a) {
  return function() {
    var t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
}

// Monte Carlo Robustness Bootstrap
function calculateRobustnessMonteCarlo(closedTrades, paths = 10000) {
  if (closedTrades.length < 10) return null;
  const pnls = closedTrades.map(t => parseMoney(t.pnl));
  const numTrades = pnls.length;
  const finalEquities = new Float64Array(paths);
  const maxDrawdowns = new Float64Array(paths);

  const random = Mulberry32(123456789);

  for (let p = 0; p < paths; p++) {
    let eq = 0;
    let peak = 0;
    let maxDD = 0;
    for (let i = 0; i < numTrades; i++) {
      const rIdx = Math.floor(random() * numTrades);
      eq += pnls[rIdx];
      if (eq > peak) peak = eq;
      const dd = peak - eq;
      if (dd > maxDD) maxDD = dd;
    }
    finalEquities[p] = eq;
    maxDrawdowns[p] = maxDD;
  }

  finalEquities.sort();
  maxDrawdowns.sort();

  return {
    eq5: finalEquities[Math.floor(paths * 0.05)],
    eq50: finalEquities[Math.floor(paths * 0.50)],
    eq95: finalEquities[Math.floor(paths * 0.95)],
    dd5: maxDrawdowns[Math.floor(paths * 0.05)],
    dd50: maxDrawdowns[Math.floor(paths * 0.50)],
    dd95: maxDrawdowns[Math.floor(paths * 0.95)]
  };
}

// Monte Carlo Forward Projection
function calculateForwardMonteCarlo(winRate, avgWin, avgLoss, numFutureTrades, paths = 10000) {
  if (!Number.isFinite(winRate) || !Number.isFinite(avgWin) || !Number.isFinite(avgLoss) || numFutureTrades <= 0) return null;
  
  const finalEquities = new Float64Array(paths);
  const random = Mulberry32(123456789);

  for (let p = 0; p < paths; p++) {
    let eq = 0;
    for (let i = 0; i < numFutureTrades; i++) {
      if (random() < winRate) {
        eq += avgWin;
      } else {
        eq -= avgLoss;
      }
    }
    finalEquities[p] = eq;
  }

  finalEquities.sort();

  return {
    eq5: finalEquities[Math.floor(paths * 0.05)],
    eq50: finalEquities[Math.floor(paths * 0.50)],
    eq95: finalEquities[Math.floor(paths * 0.95)]
  };
}

// Mock hasPnlValue logic (from journalRules)
function hasPnlValue(pnl) {
  if (pnl === null || pnl === undefined || pnl === '') return false;
  return !isNaN(parseFloat(pnl));
}
function parseMoney(val) {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  return parseFloat(val.toString().replace(/[^0-9.-]+/g, ""));
}

// Replicate computeMetrics exactly
function computeMetrics(trades, startingCapital) {
  const closed = trades.filter(t => !t.deleted && hasPnlValue(t.pnl));
  const pnls = closed.map(t => ({ pnl: parseMoney(t.pnl), date: t.date || '1970-01-01', id: t.id, rr: parseMoney(t.rr_raw || t.rr) }));
  
  const wins = pnls.filter(t => t.pnl > 0);
  const losses = pnls.filter(t => t.pnl < 0);
  
  const totalTrades = closed.length;
  const winRate = totalTrades > 0 ? wins.length / totalTrades : 0;
  
  const grossProfit = wins.reduce((sum, t) => sum + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((sum, t) => sum + t.pnl, 0));
  
  const profitFactor = losses.length === 0 && wins.length > 0 ? 'N/A (no losses recorded)' : (grossLoss === 0 ? 'N/A' : (grossProfit / grossLoss));
  
  const avgWin = wins.length > 0 ? grossProfit / wins.length : 0;
  const avgLoss = losses.length > 0 ? grossLoss / losses.length : 0;
  
  const lossRate = totalTrades > 0 ? losses.length / totalTrades : 0;
  const expectancy = (winRate * avgWin) - (lossRate * avgLoss);
  
  const netPnl = pnls.reduce((sum, t) => sum + t.pnl, 0);
  
  let currentWins = 0, maxWins = 0;
  let currentLosses = 0, maxLosses = 0;
  
  const chronoPnls = [...pnls].sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  
  chronoPnls.forEach(t => {
    if (t.pnl > 0) {
      currentWins++;
      if (currentWins > maxWins) maxWins = currentWins;
      currentLosses = 0;
    } else if (t.pnl < 0) {
      currentLosses++;
      if (currentLosses > maxLosses) maxLosses = currentLosses;
      currentWins = 0;
    } else {
      currentWins = 0;
      currentLosses = 0;
    }
  });

  const largestWin = wins.length > 0 ? Math.max(...wins.map(w => w.pnl)) : 'N/A';
  const largestLoss = losses.length > 0 ? Math.min(...losses.map(l => l.pnl)) : 'N/A';
  
  let equity = startingCapital || 0;
  let peak = equity;
  let maxDrawdownUsd = 0;
  let maxDrawdownPct = 0;
  
  const equityPoints = [{ x: 0, y: equity, label: 'Start' }];
  const drawdownPoints = [{ x: 0, y: 0, label: 'Start' }];

  chronoPnls.forEach((t, idx) => {
    equity += t.pnl;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDrawdownUsd) maxDrawdownUsd = dd;
    if (peak > 0) {
      const ddPct = dd / peak;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
    }
    equityPoints.push({ x: idx + 1, y: equity, label: `Trade ${idx+1}` });
    drawdownPoints.push({ x: idx + 1, y: -dd, label: `Trade ${idx+1}` });
  });

  const dailyMap = {};
  chronoPnls.forEach(t => {
    if (!dailyMap[t.date]) dailyMap[t.date] = 0;
    dailyMap[t.date] += t.pnl;
  });
  
  const dailyReturns = Object.values(dailyMap);
  const meanDaily = dailyReturns.length > 0 ? dailyReturns.reduce((a,b)=>a+b,0) / dailyReturns.length : 0;
  
  let sharpe = 'N/A';
  let sortino = 'N/A';
  
  if (dailyReturns.length >= 2 && totalTrades >= 10) {
    const variance = dailyReturns.reduce((sum, r) => sum + Math.pow(r - meanDaily, 2), 0) / dailyReturns.length;
    const stdDev = Math.sqrt(variance);
    if (stdDev > 0) {
      sharpe = (meanDaily / stdDev) * Math.sqrt(252);
    }
    
    const downsideReturns = dailyReturns.filter(r => r < 0);
    if (downsideReturns.length > 0) {
      const downsideVariance = downsideReturns.reduce((sum, r) => sum + Math.pow(r - 0, 2), 0) / dailyReturns.length;
      const downsideDev = Math.sqrt(downsideVariance);
      if (downsideDev > 0) {
        sortino = (meanDaily / downsideDev) * Math.sqrt(252);
      }
    }
  }
  
  const monthly = {};
  chronoPnls.forEach(t => {
    const m = t.date.substring(0, 7);
    if (!monthly[m]) monthly[m] = { month: m, trades: 0, wins: 0, losses: 0, grossWin: 0, grossLoss: 0, net: 0 };
    monthly[m].trades++;
    monthly[m].net += t.pnl;
  });

  const robMC = calculateRobustnessMonteCarlo(closed);
  let fwdMC = null;
  if (totalTrades >= 10) {
    fwdMC = calculateForwardMonteCarlo(winRate, avgWin, avgLoss, 100);
  }

  return {
    totalTrades, winRate, profitFactor, expectancy, netPnl, avgWin, avgLoss, maxWins, maxLosses, maxDrawdownUsd, maxDrawdownPct, sharpe, sortino, robMC, fwdMC, equityPoints, dailyMap, monthly
  };
}

let report = "";
function log(msg) { report += msg + "\n"; }

// Test 1: Profit Factor ($600 gross profit / $300 gross loss)
const t1_trades = [
  { id: '1', date: '2023-01-01', pnl: 600, deleted: false },
  { id: '2', date: '2023-01-02', pnl: -300, deleted: false }
];
const m1 = computeMetrics(t1_trades, 0);
log("Test 1: Profit Factor ($600 gross profit / $300 gross loss)");
log("Input values: $600 win, -$300 loss");
log("Expected output: 2");
log("Actual output: " + m1.profitFactor);
log("PASS / FAIL: " + (m1.profitFactor === 2 ? 'PASS' : 'FAIL') + "\n");

// Test 2: Profit Factor with no losses
const t2_trades = [
  { id: '1', date: '2023-01-01', pnl: 600, deleted: false }
];
const m2 = computeMetrics(t2_trades, 0);
log("Test 2: Profit Factor with no losses");
log("Input values: $600 win");
log("Expected output: N/A (no losses recorded)");
log("Actual output: " + m2.profitFactor);
log("PASS / FAIL: " + (m2.profitFactor === 'N/A (no losses recorded)' ? 'PASS' : 'FAIL') + "\n");

// Test 3: Expectancy with zero PnL
const t3_trades = [
  { id: '1', date: '2023-01-01', pnl: 150, deleted: false },
  { id: '2', date: '2023-01-02', pnl: 150, deleted: false },
  { id: '3', date: '2023-01-03', pnl: 150, deleted: false },
  { id: '4', date: '2023-01-04', pnl: 150, deleted: false },
  { id: '5', date: '2023-01-05', pnl: 150, deleted: false },
  { id: '6', date: '2023-01-06', pnl: 150, deleted: false },
  { id: '7', date: '2023-01-07', pnl: -100, deleted: false },
  { id: '8', date: '2023-01-08', pnl: -100, deleted: false },
  { id: '9', date: '2023-01-09', pnl: -100, deleted: false },
  { id: '10', date: '2023-01-10', pnl: 0, deleted: false }, // Zero PnL
  { id: '11', date: '2023-01-11', pnl: -100, deleted: false }
];
// Win Rate: 6/11 = 54.54% | Avg Win: $150 
// Loss Rate: 4/11 = 36.36% | Avg Loss: $100
// Expectancy: (0.545454 * 150) - (0.363636 * 100) = 81.818 - 36.363 = 45.45
const m3 = computeMetrics(t3_trades, 0);
log("Test 3: Expectancy (11 trades: 6x$150, 4x-$100, 1x$0)");
log("Input values: 6x$150, 4x-$100, 1x$0");
log("Expected output: 45.4545...");
log("Actual output: " + m3.expectancy);
log("PASS / FAIL: " + (Math.abs(m3.expectancy - 45.4545) < 0.01 ? 'PASS' : 'FAIL') + "\n");

// Test 4: Insufficient sample (5 trades)
const t4_trades = Array(5).fill().map((_, i) => ({ id: i.toString(), date: '2023-01-01', pnl: 10, deleted: false }));
const m4 = computeMetrics(t4_trades, 0);
log("Test 4: Insufficient sample (5 closed trades)");
log("Input values: 5 trades");
log("Expected output: sharpe N/A, sortino N/A, MC null");
log("Actual output: " + m4.sharpe + ", " + m4.sortino + ", " + (m4.robMC === null ? 'null' : 'calculated'));
log("PASS / FAIL: " + (m4.sharpe === 'N/A' && m4.sortino === 'N/A' && m4.robMC === null ? 'PASS' : 'FAIL') + "\n");

// Test 5: Exact minimum boundary (10 trades)
const t5_trades = Array(10).fill().map((_, i) => ({ id: i.toString(), date: `2023-01-${(i+1).toString().padStart(2, '0')}`, pnl: i % 2 === 0 ? 10 : -5, deleted: false }));
const m5 = computeMetrics(t5_trades, 0);
log("Test 5: Exact minimum boundary (10 closed trades)");
log("Input values: 10 trades");
log("Expected output: metrics calculated");
log("Actual output: sharpe is " + (m5.sharpe !== 'N/A') + ", MC is " + (m5.robMC !== null));
log("PASS / FAIL: " + (m5.sharpe !== 'N/A' && m5.robMC !== null ? 'PASS' : 'FAIL') + "\n");

// Test 6: Monte Carlo determinism
const mc1 = calculateRobustnessMonteCarlo(t5_trades, 10000);
const mc2 = calculateRobustnessMonteCarlo(t5_trades, 10000);
log("Test 6: Monte Carlo determinism");
log("Input values: 10 trades, 10k paths twice");
log("Expected output: Exact match");
log("Actual output: Run 1 EQ50: " + mc1.eq50 + " | Run 2 EQ50: " + mc2.eq50);
log("PASS / FAIL: " + (JSON.stringify(mc1) === JSON.stringify(mc2) ? 'PASS' : 'FAIL') + "\n");

// Test 7: Zero-trade month/year
log("Test 7: Zero-trade month/year");
log("Input values: Trades in Jan 2023 and Mar 2023");
log("Expected output: No Feb 2023 row fabricated in keys");
const m7 = computeMetrics([
  { id: '1', date: '2023-01-05', pnl: 100, deleted: false },
  { id: '2', date: '2023-03-05', pnl: 100, deleted: false }
], 0);
log("Actual output: Months found = " + Object.keys(m7.monthly).join(', '));
log("PASS / FAIL: " + (!m7.monthly['2023-02'] ? 'PASS' : 'FAIL') + "\n");

// Test 8: Drawdown consistency
const t8_trades = [
  { id: '1', date: '2023-01-01', pnl: -100, deleted: false },
  { id: '2', date: '2023-01-02', pnl: 50, deleted: false },
  { id: '3', date: '2023-01-03', pnl: -150, deleted: false }
];
// Start eq 0. Trade 1: -100 (DD 100). Trade 2: -50 (DD 50). Trade 3: -200 (DD 200). Peak is 0. Max DD is 200.
const m8 = computeMetrics(t8_trades, 0);
log("Test 8: Drawdown consistency");
log("Input values: 0 capital, trades: -100, +50, -150");
log("Expected output: maxDrawdownUsd 200, equity trough -200");
log("Actual output: maxDrawdownUsd " + m8.maxDrawdownUsd + ", eq points min " + Math.min(...m8.equityPoints.map(p=>p.y)));
log("PASS / FAIL: " + (m8.maxDrawdownUsd === 200 && Math.min(...m8.equityPoints.map(p=>p.y)) === -200 ? 'PASS' : 'FAIL') + "\n");

// Test 9: Open/unrealized trade exclusion
const t9_trades = [
  { id: '1', date: '2023-01-01', pnl: 100, deleted: false },
  { id: '2', date: '2023-01-02', pnl: null, deleted: false }
];
const m9 = computeMetrics(t9_trades, 0);
log("Test 9: Open/unrealized trade exclusion");
log("Input values: 1 closed, 1 open trade");
log("Expected output: 1 total trade");
log("Actual output: " + m9.totalTrades);
log("PASS / FAIL: " + (m9.totalTrades === 1 ? 'PASS' : 'FAIL') + "\n");

// Test 10: Deleted trade exclusion
const t10_trades = [
  { id: '1', date: '2023-01-01', pnl: 100, deleted: false },
  { id: '2', date: '2023-01-02', pnl: 200, deleted: true }
];
const m10 = computeMetrics(t10_trades, 0);
log("Test 10: Deleted trade exclusion");
log("Input values: 1 closed, 1 soft-deleted trade");
log("Expected output: 1 total trade");
log("Actual output: " + m10.totalTrades);
log("PASS / FAIL: " + (m10.totalTrades === 1 ? 'PASS' : 'FAIL') + "\n");

// Test 13: Same-day aggregation
const t13_trades = [
  { id: '1', date: '2023-01-01', pnl: -100, deleted: false },
  { id: '2', date: '2023-01-01', pnl: 150, deleted: false }
];
const m13 = computeMetrics(t13_trades, 0);
log("Test 13: Same-day aggregation");
log("Input values: -100 and +150 on same day");
log("Expected output: Daily map has one entry of 50");
log("Actual output: " + m13.dailyMap['2023-01-01']);
log("PASS / FAIL: " + (m13.dailyMap['2023-01-01'] === 50 ? 'PASS' : 'FAIL') + "\n");

// Test 14: Zero-P&L streak
const t14_trades = [
  { id: '1', date: '2023-01-01', pnl: 100, deleted: false },
  { id: '2', date: '2023-01-02', pnl: 100, deleted: false },
  { id: '3', date: '2023-01-03', pnl: 0, deleted: false },
  { id: '4', date: '2023-01-04', pnl: 100, deleted: false }
];
const m14 = computeMetrics(t14_trades, 0);
log("Test 14: Zero-P&L streak");
log("Input values: Win, Win, Zero, Win");
log("Expected output: maxWins 2");
log("Actual output: " + m14.maxWins);
log("PASS / FAIL: " + (m14.maxWins === 2 ? 'PASS' : 'FAIL') + "\n");

fs.writeFileSync('report.txt', report);
console.log("Done");
