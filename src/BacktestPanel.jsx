import React, { useState, useMemo } from 'react';
import { Target, TrendingUp, TrendingDown, BarChart3, Activity, AlertTriangle, Play, Settings, Plus, ArrowRight, Save, Trash2, LineChart, FlaskConical, Edit3 } from 'lucide-react';
import { hasPnlValue, parseMoney } from './journalRules';
import { Mulberry32 } from './Calculators';

function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// Helper Formatters
function pct(val) {
  if (!Number.isFinite(val)) return 'N/A';
  return (val * 100).toFixed(1) + '%';
}

function money(val) {
  if (!Number.isFinite(val)) return 'N/A';
  return '$' + val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Monte Carlo Robustness Bootstrap
export function calculateRobustnessMonteCarlo(closedTrades, paths = 10000) {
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
export function calculateForwardMonteCarlo(winRate, avgWin, avgLoss, numFutureTrades, paths = 10000) {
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

function StatCard({ Icon, label, value, tone = 'neutral', sub }) {
  return (
    <div className={`stat-card ${tone !== 'neutral' ? 'tone-' + tone : ''}`}>
      <div className="stat-label"><Icon size={14} /> {label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

// Metrics Engine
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
  
  const tradesWithR = pnls.filter(t => !isNaN(t.rr));
  const avgR = tradesWithR.length > 0 ? (tradesWithR.reduce((sum, t) => sum + t.rr, 0) / tradesWithR.length) : 'N/A';
  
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

  // Monthly breakdown
  const monthly = {};
  chronoPnls.forEach(t => {
    const m = t.date.substring(0, 7);
    if (!monthly[m]) monthly[m] = { month: m, trades: 0, wins: 0, losses: 0, grossWin: 0, grossLoss: 0, net: 0 };
    monthly[m].trades++;
    monthly[m].net += t.pnl;
    if (t.pnl > 0) {
      monthly[m].wins++;
      monthly[m].grossWin += t.pnl;
    } else if (t.pnl < 0) {
      monthly[m].losses++;
      monthly[m].grossLoss += Math.abs(t.pnl);
    }
  });

  const monthlyList = Object.values(monthly).sort((a,b) => b.month.localeCompare(a.month)).map(m => {
    const wr = m.trades > 0 ? m.wins / m.trades : 0;
    const pf = m.losses === 0 && m.wins > 0 ? 'N/A (no losses recorded)' : (m.grossLoss === 0 ? 'N/A' : (m.grossWin / m.grossLoss));
    return { ...m, winRate: wr, profitFactor: pf };
  });

  // Yearly breakdown
  const yearly = {};
  chronoPnls.forEach(t => {
    const y = t.date.substring(0, 4);
    if (!yearly[y]) yearly[y] = { year: y, trades: 0, wins: 0, losses: 0, grossWin: 0, grossLoss: 0, net: 0 };
    yearly[y].trades++;
    yearly[y].net += t.pnl;
    if (t.pnl > 0) {
      yearly[y].wins++;
      yearly[y].grossWin += t.pnl;
    } else if (t.pnl < 0) {
      yearly[y].losses++;
      yearly[y].grossLoss += Math.abs(t.pnl);
    }
  });

  const yearlyList = Object.values(yearly).sort((a,b) => b.year.localeCompare(a.year)).map(y => {
    const wr = y.trades > 0 ? y.wins / y.trades : 0;
    const pf = y.losses === 0 && y.wins > 0 ? 'N/A (no losses recorded)' : (y.grossLoss === 0 ? 'N/A' : (y.grossWin / y.grossLoss));
    return { ...y, winRate: wr, profitFactor: pf };
  });

  const robMC = calculateRobustnessMonteCarlo(closed);
  let fwdMC = null;
  if (totalTrades >= 10) {
    fwdMC = calculateForwardMonteCarlo(winRate, avgWin, avgLoss, 100);
  }

  return {
    totalTrades, winRate, profitFactor, expectancy, netPnl, avgWin, avgLoss, avgR,
    largestWin, largestLoss, maxWins, maxLosses, maxDrawdownUsd, maxDrawdownPct,
    sharpe, sortino, equityPoints, drawdownPoints, monthlyList, yearlyList, robMC, fwdMC, closed
  };
}

function SimpleSVGChart({ points, color, height = 200, reverseY = false }) {
  if (!points || points.length === 0) return null;
  const yVals = points.map(p => p.y);
  let min = Math.min(...yVals);
  let max = Math.max(...yVals);
  
  if (reverseY) {
    // For drawdown, values are negative. We want 0 at top, max drawdown at bottom.
    // So visually, yMax (0) is mapped to 0, yMin is mapped to height
  }
  
  const range = (max - min) || 1;
  const padding = range * 0.1;
  const yMin = min - padding;
  const yMax = max + padding;
  
  const width = 1000;
  
  const scaleX = (idx) => (points.length > 1) ? (idx / (points.length - 1)) * width : width/2;
  const scaleY = (val) => height - (((val - yMin) / (yMax - yMin)) * height);
  
  const d = points.map((p, i) => `${i===0?'M':'L'} ${scaleX(i)} ${scaleY(p.y)}`).join(' ');
  const dFill = `${d} L ${width} ${height} L 0 ${height} Z`;

  return (
    <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ overflow: 'visible', padding: '10px 0' }}>
      <path d={dFill} fill={color} fillOpacity="0.1" />
      <path d={d} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}


// Cross-Session Trend
function StrategyAnalyticsView({ store, activeAccount }) {
  const allAccountTrades = store.trades.filter(t => t.account === activeAccount);
  
  const activeSessions = (store.backtestSessions || []).filter(s => s.account === activeAccount);
  const defaultCapital = (store.accounts || []).find(a => a.name === activeAccount)?.startingBalance || 0;
  
  const sessionMetrics = activeSessions.map(session => {
    let filtered = allAccountTrades.filter(t => t.backtestSessionId === session.id);
    return {
      sessionId: session.id,
      displayName: session.name,
      metrics: computeMetrics(filtered, Number(session.startingCapital) || 0)
    };
  }).filter(s => s.metrics.totalTrades > 0).sort((a,b) => b.metrics.netPnl - a.metrics.netPnl);

  if (sessionMetrics.length === 0) {
    return <div className="empty-state"><BarChart3 size={32} style={{ opacity: 0.5, marginBottom: '12px' }} /><p>No backtest sessions with closed trades found for {activeAccount}.</p></div>;
  }

  return (
    <div style={{ marginTop: '24px', overflowX: 'auto' }}>
      <table className="zella-table" style={{ width: '100%', minWidth: '900px' }}>
        <thead>
          <tr>
            <th>Session Name</th>
            <th>Trades</th>
            <th>Win Rate</th>
            <th>Profit Factor</th>
            <th>Expectancy</th>
            <th>Net P&L</th>
            <th>Avg R</th>
            <th>Max Drawdown</th>
            <th>Sharpe</th>
            <th>Sortino</th>
            <th>Avg Win</th>
            <th>Avg Loss</th>
          </tr>
        </thead>
        <tbody>
          {sessionMetrics.map(s => {
            const m = s.metrics;
            const gated = m.totalTrades < 10;
            return (
              <tr key={s.sessionId}>
                <td><strong>{s.displayName}</strong></td>
                <td>{m.totalTrades}</td>
                <td>{pct(m.winRate)}</td>
                <td>{Number.isFinite(m.profitFactor) ? m.profitFactor.toFixed(2) : m.profitFactor}</td>
                <td style={{ color: m.expectancy > 0 ? 'var(--success-color)' : (m.expectancy < 0 ? 'var(--danger-color)' : 'inherit') }}>{money(m.expectancy)}</td>
                <td style={{ color: m.netPnl > 0 ? 'var(--success-color)' : (m.netPnl < 0 ? 'var(--danger-color)' : 'inherit') }}><strong>{money(m.netPnl)}</strong></td>
                <td>{m.avgR === 'N/A' ? 'N/A' : m.avgR.toFixed(2) + 'R'}</td>
                <td>{gated ? 'N/A' : money(m.maxDrawdownUsd)}</td>
                <td>{gated || m.sharpe === 'N/A' ? 'N/A' : m.sharpe.toFixed(2)}</td>
                <td>{gated || m.sortino === 'N/A' ? 'N/A' : m.sortino.toFixed(2)}</td>
                <td>{money(m.avgWin)}</td>
                <td>{money(m.avgLoss)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

import { Insights } from './App';
import Dashboard from './Dashboard';
import TradeLog from './TradeLog';
export default function BacktestPanel({ store, onSaveSession, onRemoveSession, onReview, onEdit, onDelete, onToggleReview }) {
  const [accountFilter, setAccountFilter] = useState('');
  const [activeTab, setActiveTab] = useState('calendar');
  const [selectedSessionId, setSelectedSessionId] = useState('all');
  
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState(null);
  
  const allSessions = store.backtestSessions || [];
  const accounts = store.accounts || [];
  const activeAccount = accountFilter ? accountFilter : (accounts[0]?.name || '');

  const filteredSessions = allSessions.filter(s => s.account === activeAccount);
  const selectedSession = filteredSessions.find(s => s.id === selectedSessionId) || null;

  // GLOBAL BACKTEST SCOPE
  // 1. Must have backtestSessionId
  // 2. Must match the globally selected account filter
  let scopedTrades = (store.trades || []).filter(t => t.backtestSessionId != null && t.account === activeAccount);

  // SESSION FILTER
  if (selectedSessionId && selectedSessionId !== 'all') {
    scopedTrades = scopedTrades.filter(t => t.backtestSessionId === selectedSessionId);
  }

  function handleCreate() {
    setEditForm({
      id: crypto.randomUUID?.() || Date.now().toString(),
      name: 'New Backtest Session',
      account: activeAccount,
      strategy: '',
      asset: '',
      timeframe: '',
      startDate: '',
      endDate: '',
      startingCapital: 10000,
      positionSizing: 'Fixed Fractional',
      riskPercent: 1,
      commission: 0,
      slippage: 0
    });
    setIsEditing(true);
  }

  function handleSave() {
    onSaveSession(editForm);
    setIsEditing(false);
  }

  // Pre-calculate metrics for Advanced Analysis
  const metrics = useMemo(() => computeMetrics(scopedTrades, selectedSession ? (Number(selectedSession.startingCapital) || 0) : 0), [scopedTrades, selectedSession]);
  const gatedLabel = metrics.totalTrades < 10 ? 'Insufficient data (min. 10 closed trades)' : 'Reasonable sample';

  return (
    <div className="analytics-view">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <h2>Backtesting Workspace</h2>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: '14px' }}>Session Filter:</span>
          <select value={selectedSessionId || 'all'} onChange={(e) => setSelectedSessionId(e.target.value)} style={{ padding: '6px' }}>
            <option value="all">All Sessions</option>
            {filteredSessions.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <span className="muted" style={{ fontSize: '14px', marginLeft: '12px' }}>Workspace Account:</span>
          <select value={activeAccount} onChange={(e) => { setAccountFilter(e.target.value); setSelectedSessionId('all'); setIsEditing(false); }} style={{ padding: '6px' }}>
            {accounts.map(a => <option key={a.id} value={a.name}>{a.name}</option>)}
          </select>
        </div>
      </div>
      
      <div className="dashboard-tabs" style={{ marginBottom: '24px' }}>
        <button className={activeTab === 'calendar' ? 'active' : ''} onClick={() => setActiveTab('calendar')}>Calendar</button>
        <button className={activeTab === 'log' ? 'active' : ''} onClick={() => setActiveTab('log')}>Trade Log</button>
        <button className={activeTab === 'analytics' ? 'active' : ''} onClick={() => setActiveTab('analytics')}>Analytics</button>
        <button className={activeTab === 'sessions' ? 'active' : ''} onClick={() => setActiveTab('sessions')}>Sessions</button>
        <button className={activeTab === 'advanced' ? 'active' : ''} onClick={() => setActiveTab('advanced')}>Advanced Analysis</button>
      </div>

      {activeTab === 'calendar' && (
        <div style={{ marginTop: '24px' }}>
          <Insights trades={scopedTrades} onReview={onReview} />
        </div>
      )}

      {activeTab === 'log' && (
        <div style={{ marginTop: '24px' }}>
          <TradeLog trades={scopedTrades} playbooks={store.playbooks || []} onDelete={onDelete} onEdit={onEdit} onToggleReview={onToggleReview} onReview={onReview} />
        </div>
      )}

      {activeTab === 'analytics' && (
        <div style={{ marginTop: '24px' }}>
          <Dashboard trades={scopedTrades} playbooks={store.playbooks || []} accounts={store.accounts || []} settings={store.settings || {}} setTab={() => {}} onSaveSettings={() => {}} />
        </div>
      )}

      {activeTab === 'advanced' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', minWidth: 0, marginTop: '24px' }}>
          <div className="dashboard-grid">
            <div className="chart-panel">
              <h3>Monte Carlo Robustness (10k Paths)</h3>
              <p className="muted" style={{ fontSize: '13px', marginBottom: '16px' }}>How sensitive is this historical result to the ordering/luck of the observed trades? (Resampling)</p>
              {metrics.totalTrades < 10 ? (
                <p className="muted">{gatedLabel}</p>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <th style={{ padding: '8px' }}>Percentile</th>
                      <th style={{ padding: '8px' }}>Final Equity</th>
                      <th style={{ padding: '8px' }}>Max Drawdown</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td style={{ padding: '8px' }}>5th (Worst 5%)</td><td style={{ padding: '8px' }}>{money(metrics.robMC.eq5)}</td><td style={{ padding: '8px' }}>{money(metrics.robMC.dd95)}</td></tr>
                    <tr><td style={{ padding: '8px' }}>50th (Median)</td><td style={{ padding: '8px' }}>{money(metrics.robMC.eq50)}</td><td style={{ padding: '8px' }}>{money(metrics.robMC.dd50)}</td></tr>
                    <tr><td style={{ padding: '8px' }}>95th (Best 5%)</td><td style={{ padding: '8px' }}>{money(metrics.robMC.eq95)}</td><td style={{ padding: '8px' }}>{money(metrics.robMC.dd5)}</td></tr>
                  </tbody>
                </table>
              )}
            </div>
            
            <div className="chart-panel">
              <h3>Monte Carlo Forward Projection (10k Paths)</h3>
              <p className="muted" style={{ fontSize: '13px', marginBottom: '16px' }}>Projection of next 100 trades based on historical patterns continuing, not a guarantee.</p>
              {metrics.totalTrades < 10 ? (
                <p className="muted">{gatedLabel}</p>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <th style={{ padding: '8px' }}>Percentile</th>
                      <th style={{ padding: '8px' }}>Projected Equity</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td style={{ padding: '8px' }}>5th (Worst 5%)</td><td style={{ padding: '8px' }}>{money(metrics.fwdMC.eq5)}</td></tr>
                    <tr><td style={{ padding: '8px' }}>50th (Median)</td><td style={{ padding: '8px' }}>{money(metrics.fwdMC.eq50)}</td></tr>
                    <tr><td style={{ padding: '8px' }}>95th (Best 5%)</td><td style={{ padding: '8px' }}>{money(metrics.fwdMC.eq95)}</td></tr>
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="dashboard-grid">
            <div className="chart-panel" style={{ minWidth: 0, overflowX: 'auto' }}>
              <h3>Monthly Breakdown</h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', marginTop: '16px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <th style={{ padding: '8px' }}>Month</th>
                    <th style={{ padding: '8px' }}>Trades</th>
                    <th style={{ padding: '8px' }}>Win Rate</th>
                    <th style={{ padding: '8px' }}>Net P&L</th>
                    <th style={{ padding: '8px' }}>Profit Factor</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.monthlyList.map(m => (
                    <tr key={m.month} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '8px' }}>{m.month}</td>
                      <td style={{ padding: '8px' }}>{m.trades}</td>
                      <td style={{ padding: '8px' }}>{pct(m.winRate)}</td>
                      <td style={{ padding: '8px', color: m.net > 0 ? 'var(--success-color)' : (m.net < 0 ? 'var(--danger-color)' : 'inherit') }}>{money(m.net)}</td>
                      <td style={{ padding: '8px' }}>{Number.isFinite(m.profitFactor) ? m.profitFactor.toFixed(2) : m.profitFactor}</td>
                    </tr>
                  ))}
                  {metrics.monthlyList.length === 0 && <tr><td colSpan="5" style={{ padding: '8px' }}>No data</td></tr>}
                </tbody>
              </table>
            </div>
            
            <div className="chart-panel" style={{ minWidth: 0, overflowX: 'auto' }}>
              <h3>Yearly Breakdown</h3>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', marginTop: '16px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <th style={{ padding: '8px' }}>Year</th>
                    <th style={{ padding: '8px' }}>Trades</th>
                    <th style={{ padding: '8px' }}>Win Rate</th>
                    <th style={{ padding: '8px' }}>Net P&L</th>
                    <th style={{ padding: '8px' }}>Profit Factor</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.yearlyList.map(y => (
                    <tr key={y.year} style={{ borderBottom: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '8px' }}>{y.year}</td>
                      <td style={{ padding: '8px' }}>{y.trades}</td>
                      <td style={{ padding: '8px' }}>{pct(y.winRate)}</td>
                      <td style={{ padding: '8px', color: y.net > 0 ? 'var(--success-color)' : (y.net < 0 ? 'var(--danger-color)' : 'inherit') }}>{money(y.net)}</td>
                      <td style={{ padding: '8px' }}>{Number.isFinite(y.profitFactor) ? y.profitFactor.toFixed(2) : y.profitFactor}</td>
                    </tr>
                  ))}
                  {metrics.yearlyList.length === 0 && <tr><td colSpan="5" style={{ padding: '8px' }}>No data</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          
          <div className="chart-panel">
            <h3>Cross-Session Trend</h3>
            <StrategyAnalyticsView store={store} activeAccount={activeAccount} />
          </div>
        </div>
      )}

      {activeTab === 'sessions' && !isEditing && (
        <div style={{ marginTop: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
            <button className="primary" onClick={handleCreate}><Plus size={16} /> New Session</button>
          </div>
          {filteredSessions.length === 0 ? (
            <div className="empty-state"><FlaskConical size={32} style={{ opacity: 0.5, marginBottom: '12px' }} /><p>No backtest sessions saved for {activeAccount}.</p></div>
          ) : (
            <div className="form-grid">
              {filteredSessions.map(s => (
                <div key={s.id} className="stat-card">
                  <div className="stat-label">{s.name}</div>
                  <div className="stat-value" style={{ fontSize: '16px', marginTop: '8px' }}>{s.strategy || 'All Strategies'} &middot; {s.asset || 'All Assets'}</div>
                  <div className="stat-sub" style={{ marginTop: '4px' }}>Starting Capital: {money(Number(s.startingCapital) || 0)}</div>
                  <div style={{ marginTop: '12px', display: 'flex', gap: '8px' }}>
                    <button className="secondary" onClick={() => { setEditForm(s); setIsEditing(true); }}><Edit3 size={14} /> Edit</button>
                    <button className="secondary" onClick={() => {
                        if (confirm('Delete this session? Trades will NOT be deleted, only unlinked.')) {
                          onRemoveSession(s.id);
                          if (selectedSessionId === s.id) setSelectedSessionId('all');
                        }
                    }} style={{ color: 'var(--danger-color)' }}><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'sessions' && isEditing && editForm && (
        <div className="panel" style={{ marginTop: '24px' }}>
          <div className="panel-head"><h2>{editForm.name === 'New Backtest Session' ? 'Create Session' : 'Edit Session'}</h2></div>
          <div className="form-grid" style={{ marginTop: '16px' }}>
            <div className="form-field"><label>Session Name</label><input value={editForm.name} onChange={e => setEditForm({...editForm, name: e.target.value})} /></div>
            <div className="form-field"><label>Target Account</label><input value={editForm.account} disabled title="Fixed to workspace account" /></div>
            <div className="form-field">
              <label>Strategy (Playbook)</label>
              <select value={editForm.strategy} onChange={e => setEditForm({...editForm, strategy: e.target.value})}>
                <option value="">All Strategies</option>
                {(store.playbooks || []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="form-field"><label>Asset</label><input value={editForm.asset} onChange={e => setEditForm({...editForm, asset: e.target.value})} placeholder="e.g. EURUSD" /></div>
            <div className="form-field"><label>Timeframe</label><input value={editForm.timeframe} onChange={e => setEditForm({...editForm, timeframe: e.target.value})} placeholder="e.g. 15m" /></div>
            <div className="form-field"><label>Start Date</label><input type="date" value={editForm.startDate} onChange={e => setEditForm({...editForm, startDate: e.target.value})} /></div>
            <div className="form-field"><label>End Date</label><input type="date" value={editForm.endDate} onChange={e => setEditForm({...editForm, endDate: e.target.value})} /></div>
            <div className="form-field"><label>Starting Capital</label><input type="number" step="0.01" value={editForm.startingCapital} onChange={e => setEditForm({...editForm, startingCapital: e.target.value})} /></div>
            <div className="form-field">
              <label>Position Sizing</label>
              <select value={editForm.positionSizing} onChange={e => setEditForm({...editForm, positionSizing: e.target.value})}>
                <option value="Fixed Fractional">Fixed Fractional</option>
                <option value="Fixed Dollar">Fixed Dollar</option>
                <option value="Fixed Lot">Fixed Lot</option>
              </select>
            </div>
            <div className="form-field"><label>Risk % (or Amount)</label><input type="number" step="0.01" value={editForm.riskPercent} onChange={e => setEditForm({...editForm, riskPercent: e.target.value})} /></div>
            <div className="form-field"><label>Commission / Trade</label><input type="number" step="0.01" value={editForm.commission} onChange={e => setEditForm({...editForm, commission: e.target.value})} /></div>
            <div className="form-field"><label>Slippage / Trade</label><input type="number" step="0.01" value={editForm.slippage} onChange={e => setEditForm({...editForm, slippage: e.target.value})} /></div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '24px', paddingTop: '16px', borderTop: '1px solid var(--border-color)' }}>
            <button type="button" className="secondary" onClick={() => setIsEditing(false)}>Cancel</button>
            <button type="button" className="primary" onClick={handleSave}><Save size={16} /> Save Session</button>
          </div>
        </div>
      )}
    </div>
  );
}
