import React, { useState, useMemo, useEffect } from 'react';
import { AlertCircle, Percent, DollarSign, Target, Activity } from 'lucide-react';
import { Notice, Field, accountSummaries, money, pct } from './App.jsx';
import { calculateStats, parseMoney } from './journalRules.js';

function isNumeric(val) {
  if (val === '' || val === null || val === undefined) return false;
  const num = Number(val);
  return !isNaN(num) && isFinite(num);
}

export default function CalculatorsPanel({ store = {}, activeAccountName = '' }) {
  const [activeTab, setActiveTab] = useState('position-size');

  return (
    <div className="panel" style={{ maxWidth: '800px', margin: '0 auto', minWidth: 0 }}>
      <div className="panel-head">
        <div>
          <span className="eyebrow">Tools</span>
          <h2>Risk Management Calculators</h2>
        </div>
      </div>
      <div className="tab-menu" style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border)', paddingBottom: '12px', marginBottom: '24px', flexWrap: 'wrap' }}>
        <button className={activeTab === 'position-size' ? 'primary' : 'secondary'} onClick={() => setActiveTab('position-size')}>Position Size</button>
        <button className={activeTab === 'rr' ? 'primary' : 'secondary'} onClick={() => setActiveTab('rr')}>Risk:Reward</button>
        <button className={activeTab === 'drawdown' ? 'primary' : 'secondary'} onClick={() => setActiveTab('drawdown')}>Drawdown Recovery</button>
        <button className={activeTab === 'ror' ? 'primary' : 'secondary'} onClick={() => setActiveTab('ror')}>Risk of Ruin</button>
      </div>

      <div style={{ minWidth: 0 }}>
        {activeTab === 'position-size' && <PositionSizeCalculator store={store} activeAccountName={activeAccountName} />}
        {activeTab === 'rr' && <RRCalculator />}
        {activeTab === 'drawdown' && <DrawdownCalculator />}
        {activeTab === 'ror' && <RiskOfRuinCalculator store={store} activeAccountName={activeAccountName} />}
      </div>
    </div>
  );
}

function PositionSizeCalculator({ store, activeAccountName }) {
  const accounts = store.accounts || [];
  const activeAccount = activeAccountName ? accounts.find(a => a.name === activeAccountName) : (accounts.length > 0 ? accounts[0] : null);
  const defaultBalance = activeAccount ? accountSummaries(store.trades || [], accounts).find(a => a.name === activeAccount.name)?.currentBalance || 0 : 0;

  const [balance, setBalance] = useState(defaultBalance ? String(defaultBalance) : '');
  const [riskMode, setRiskMode] = useState('%');
  const [riskInput, setRiskInput] = useState('1');
  const [direction, setDirection] = useState('Long');
  const [entry, setEntry] = useState('');
  const [stop, setStop] = useState('');

  // Math checks & validation
  let error = '';
  let dollarRisk = 0;
  let riskPct = 0;
  let riskPerUnit = 0;
  let positionSize = 0;

  const numBalance = Number(balance);
  const numRiskInput = Number(riskInput);
  const numEntry = Number(entry);
  const numStop = Number(stop);

  if (!isNumeric(balance) || !isNumeric(riskInput) || !isNumeric(entry) || !isNumeric(stop)) {
    // waiting for inputs
  } else if (numBalance <= 0) {
    error = 'Account balance must be greater than zero.';
  } else if (numRiskInput <= 0) {
    error = 'Risk must be greater than zero.';
  } else if (numEntry <= 0 || numStop <= 0) {
    error = 'Prices must be greater than zero.';
  } else if (numEntry === numStop) {
    error = 'Stop price cannot equal entry price.';
  } else if (direction === 'Long' && numStop >= numEntry) {
    error = 'Invalid direction: Long position requires a stop below the entry.';
  } else if (direction === 'Short' && numStop <= numEntry) {
    error = 'Invalid direction: Short position requires a stop above the entry.';
  } else {
    // Calculate Dollar Risk
    if (riskMode === '%') {
      dollarRisk = numBalance * (numRiskInput / 100);
      riskPct = numRiskInput;
    } else {
      dollarRisk = numRiskInput;
      riskPct = (dollarRisk / numBalance) * 100;
    }

    if (dollarRisk <= 0) {
      error = 'Dollar risk must be greater than zero.';
    } else {
      riskPerUnit = Math.abs(numEntry - numStop);
      positionSize = dollarRisk / riskPerUnit;
    }
  }

  return (
    <div style={{ display: 'grid', gap: '24px', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
      <div className="form-grid" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <Field label="Account Balance ($)">
          <input type="number" step="any" value={balance} onChange={e => setBalance(e.target.value)} placeholder="e.g. 10000" />
        </Field>
        
        <div style={{ display: 'flex', gap: '12px' }}>
          <Field label="Risk Mode">
            <select value={riskMode} onChange={e => setRiskMode(e.target.value)}>
              <option value="%">% of Balance</option>
              <option value="$">Fixed $</option>
            </select>
          </Field>
          <Field label={riskMode === '%' ? 'Risk %' : 'Risk $'}>
            <input type="number" step="any" value={riskInput} onChange={e => setRiskInput(e.target.value)} placeholder={riskMode === '%' ? '1.0' : '100'} />
          </Field>
        </div>

        <Field label="Direction">
          <select value={direction} onChange={e => setDirection(e.target.value)}>
            <option>Long</option>
            <option>Short</option>
          </select>
        </Field>

        <div style={{ display: 'flex', gap: '12px' }}>
          <Field label="Entry Price">
            <input type="number" step="any" value={entry} onChange={e => setEntry(e.target.value)} />
          </Field>
          <Field label="Stop Price">
            <input type="number" step="any" value={stop} onChange={e => setStop(e.target.value)} />
          </Field>
        </div>
      </div>

      <div className="results-container" style={{ padding: '24px', backgroundColor: 'var(--surface-sunken)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <h3 style={{ margin: 0 }}>Calculation Breakdown</h3>
        {error ? (
          <Notice tone="error">{error}</Notice>
        ) : (!isNumeric(balance) || !isNumeric(riskInput) || !isNumeric(entry) || !isNumeric(stop)) ? (
          <p style={{ color: 'var(--text-dim)' }}>Fill out all fields to see position size.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Account Balance:</span> <strong>{money(numBalance)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Risk %:</span> <strong>{riskPct.toFixed(2)}%</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Dollar Risk:</span> <strong>{money(dollarRisk)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Risk Per Unit:</span> <strong>${riskPerUnit.toLocaleString(undefined, { maximumFractionDigits: 6 })}</strong></div>
            
            <hr style={{ border: 'none', borderTop: '1px solid var(--border)' }} />
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '1.1rem', fontWeight: 600 }}>Position Size:</span> 
              <strong style={{ fontSize: '1.5rem', color: 'var(--text-bright)' }}>{positionSize.toLocaleString(undefined, { maximumFractionDigits: 4 })} units</strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function RRCalculator() {
  const [direction, setDirection] = useState('Long');
  const [entry, setEntry] = useState('');
  const [stop, setStop] = useState('');
  const [target, setTarget] = useState('');

  let error = '';
  let risk = 0;
  let reward = 0;
  let rr = 0;

  const numEntry = Number(entry);
  const numStop = Number(stop);
  const numTarget = Number(target);

  if (!isNumeric(entry) || !isNumeric(stop) || !isNumeric(target)) {
    // waiting
  } else if (numEntry === numStop) {
    error = 'Zero-distance stop: Entry cannot equal Stop.';
  } else {
    if (direction === 'Long') {
      if (numStop >= numEntry) error = 'Long position requires Stop below Entry.';
      else if (numTarget <= numEntry) error = 'Long position requires Target above Entry.';
      else {
        risk = numEntry - numStop;
        reward = numTarget - numEntry;
        rr = reward / risk;
      }
    } else {
      if (numStop <= numEntry) error = 'Short position requires Stop above Entry.';
      else if (numTarget >= numEntry) error = 'Short position requires Target below Entry.';
      else {
        risk = numStop - numEntry;
        reward = numEntry - numTarget;
        rr = reward / risk;
      }
    }
  }

  return (
    <div style={{ display: 'grid', gap: '24px', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
      <div className="form-grid" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <Field label="Direction">
          <select value={direction} onChange={e => setDirection(e.target.value)}>
            <option>Long</option>
            <option>Short</option>
          </select>
        </Field>
        <Field label="Entry Price">
          <input type="number" step="any" value={entry} onChange={e => setEntry(e.target.value)} />
        </Field>
        <Field label="Stop Price">
          <input type="number" step="any" value={stop} onChange={e => setStop(e.target.value)} />
        </Field>
        <Field label="Target Price">
          <input type="number" step="any" value={target} onChange={e => setTarget(e.target.value)} />
        </Field>
      </div>

      <div className="results-container" style={{ padding: '24px', backgroundColor: 'var(--surface-sunken)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <h3 style={{ margin: 0 }}>Risk:Reward Result</h3>
        {error ? (
          <Notice tone="error">{error}</Notice>
        ) : (!isNumeric(entry) || !isNumeric(stop) || !isNumeric(target)) ? (
          <p style={{ color: 'var(--text-dim)' }}>Fill out all fields to calculate R:R.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Risk (price distance):</span> <strong>{risk.toLocaleString(undefined, { maximumFractionDigits: 6 })}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Reward (price distance):</span> <strong>{reward.toLocaleString(undefined, { maximumFractionDigits: 6 })}</strong></div>
            <hr style={{ border: 'none', borderTop: '1px solid var(--border)' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '1.1rem', fontWeight: 600 }}>R:R Ratio:</span> 
              <strong style={{ fontSize: '1.5rem', color: 'var(--text-bright)' }}>1 : {rr.toFixed(2)}</strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DrawdownCalculator() {
  const [drawdown, setDrawdown] = useState('');
  
  let error = '';
  let requiredGain = 0;
  
  const numDrawdown = Number(drawdown);
  
  if (!isNumeric(drawdown)) {
    // waiting
  } else if (numDrawdown < 0) {
    error = 'Drawdown cannot be negative.';
  } else if (numDrawdown >= 100) {
    error = 'Drawdown of 100% or more means ruin. Recovery is impossible.';
  } else {
    // nonlinear formula
    requiredGain = numDrawdown / (1 - (numDrawdown / 100));
  }

  return (
    <div style={{ display: 'grid', gap: '24px', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
      <div className="form-grid" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <Field label="Current Drawdown (%)">
          <input type="number" step="any" value={drawdown} onChange={e => setDrawdown(e.target.value)} placeholder="e.g. 20" />
        </Field>
      </div>

      <div className="results-container" style={{ padding: '24px', backgroundColor: 'var(--surface-sunken)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <h3 style={{ margin: 0 }}>Recovery Result</h3>
        {error ? (
          <Notice tone="error">{error}</Notice>
        ) : !isNumeric(drawdown) ? (
          <p style={{ color: 'var(--text-dim)' }}>Enter a drawdown percentage.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <p style={{ margin: 0, color: 'var(--text-dim)' }}>Note the non-linear relationship required to recover from a loss.</p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'var(--surface)', padding: '12px', borderRadius: 'var(--radius)' }}>
              <span>Drawdown:</span> 
              <strong style={{ color: 'var(--red)' }}>-{numDrawdown}%</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'var(--surface)', padding: '12px', borderRadius: 'var(--radius)' }}>
              <span>Required Recovery Gain:</span> 
              <strong style={{ color: 'var(--green)' }}>+{requiredGain.toFixed(2)}%</strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Pseudo-random number generator for deterministic monte carlo
export function Mulberry32(a) {
  return function() {
    var t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
}

function RiskOfRuinCalculator({ store, activeAccountName }) {
  const [winRate, setWinRate] = useState('');
  const [avgWin, setAvgWin] = useState('');
  const [avgLoss, setAvgLoss] = useState('');
  const [riskPerTrade, setRiskPerTrade] = useState('1'); // percent
  
  const [isSimulating, setIsSimulating] = useState(false);
  const [result, setResult] = useState(null);
  
  const numWinRate = Number(winRate);
  const numAvgWin = Number(avgWin);
  const numAvgLoss = Number(avgLoss);
  const numRisk = Number(riskPerTrade);

  function autofill() {
    const trades = store.trades || [];
    const accounts = store.accounts || [];
    const activeAccount = activeAccountName ? accounts.find(a => a.name === activeAccountName) : (accounts.length > 0 ? accounts[0] : null);
    const targetAccountName = activeAccount ? activeAccount.name : 'Personal';
    
    // Use active/non-deleted trades only
    const accountTrades = trades.filter(t => (t.account || 'Personal') === targetAccountName);
    
    let sampleLabel = 'No trades';
    if (accountTrades.length >= 30) sampleLabel = 'Reasonable sample';
    else if (accountTrades.length >= 10) sampleLabel = 'Limited sample';
    else if (accountTrades.length >= 1) sampleLabel = 'Very small sample';
    
    if (accountTrades.length === 0) {
      alert('No trades available in the active account to pull statistics from.');
      return;
    }
    
    const stats = calculateStats(accountTrades);
    setWinRate(stats.winRate.toFixed(2));
    setAvgWin(stats.averageWin.toFixed(2));
    setAvgLoss(Math.abs(stats.averageLoss).toFixed(2));
    
    alert(`Autofilled from ${accountTrades.length} trades (${sampleLabel}).\n\nEnsure these values represent a stationary edge before relying on the simulation.`);
  }

  function simulate() {
    if (!isNumeric(winRate) || !isNumeric(avgWin) || !isNumeric(avgLoss) || !isNumeric(riskPerTrade)) return;
    if (numWinRate < 0 || numWinRate > 100 || numRisk <= 0) return;

    setIsSimulating(true);
    
    // We use a small timeout to allow UI to render "Calculating..." state
    setTimeout(() => {
      const startTime = performance.now();
      
      const SIMULATIONS = 10000;
      const TRADES_PER_SIM = 1000;
      const STARTING_EQUITY = 10000; // arbitrary unit baseline
      const RUIN_THRESHOLD = STARTING_EQUITY * 0.01; // 99% drawdown threshold to avoid asymptotic zero
      
      let ruinedCount = 0;
      const prng = Mulberry32(123456789); // deterministic seed
      
      const winProb = numWinRate / 100;
      const riskFraction = numRisk / 100;
      
      for (let i = 0; i < SIMULATIONS; i++) {
        let equity = STARTING_EQUITY;
        let ruined = false;
        
        for (let t = 0; t < TRADES_PER_SIM; t++) {
          const riskAmount = equity * riskFraction;
          
          if (prng() < winProb) {
            // win
            equity += riskAmount * (numAvgWin / numAvgLoss);
          } else {
            // loss
            equity -= riskAmount;
          }
          
          if (equity <= RUIN_THRESHOLD || isNaN(equity)) {
            ruined = true;
            break;
          }
        }
        
        if (ruined) {
          ruinedCount++;
        }
      }
      
      const runTime = performance.now() - startTime;
      
      setResult({
        probability: (ruinedCount / SIMULATIONS) * 100,
        runTimeMs: runTime
      });
      
      setIsSimulating(false);
    }, 10);
  }

  let error = '';
  if (isNumeric(winRate) && (numWinRate < 0 || numWinRate > 100)) error = 'Win rate must be between 0 and 100.';
  else if (isNumeric(riskPerTrade) && numRisk <= 0) error = 'Risk per trade must be greater than zero.';
  else if (isNumeric(avgWin) && numAvgWin < 0) error = 'Average win must be positive.';
  else if (isNumeric(avgLoss) && numAvgLoss <= 0) error = 'Average loss must be strictly greater than zero.';

  return (
    <div style={{ display: 'grid', gap: '24px', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
      <div className="form-grid" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-dim)' }}>
          This tool runs a <strong>Monte Carlo fixed-fractional equity simulation</strong>. It assumes independent sequential trials, stationary win rates, and no withdrawals. It is an estimate, not a guarantee.
        </p>
        
        <button className="secondary" type="button" onClick={autofill} style={{ marginBottom: '8px' }}>Auto-fill from Active Account</button>

        <div style={{ display: 'flex', gap: '12px' }}>
          <Field label="Win Rate (%)">
            <input type="number" step="any" value={winRate} onChange={e => setWinRate(e.target.value)} />
          </Field>
          <Field label="Risk per Trade (%)">
            <input type="number" step="any" value={riskPerTrade} onChange={e => setRiskPerTrade(e.target.value)} />
          </Field>
        </div>

        <div style={{ display: 'flex', gap: '12px' }}>
          <Field label="Average Win ($/R)">
            <input type="number" step="any" value={avgWin} onChange={e => setAvgWin(e.target.value)} />
          </Field>
          <Field label="Average Loss ($/R)">
            <input type="number" step="any" value={avgLoss} onChange={e => setAvgLoss(e.target.value)} />
          </Field>
        </div>
        
        <button 
          className="primary" 
          type="button" 
          onClick={simulate} 
          disabled={!!error || !isNumeric(winRate) || !isNumeric(avgWin) || !isNumeric(avgLoss) || !isNumeric(riskPerTrade) || isSimulating}
        >
          {isSimulating ? 'Simulating 10,000 paths...' : 'Run Simulation'}
        </button>
      </div>

      <div className="results-container" style={{ padding: '24px', backgroundColor: 'var(--surface-sunken)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <h3 style={{ margin: 0 }}>Estimated Risk of Ruin</h3>
        {error ? (
          <Notice tone="error">{error}</Notice>
        ) : !result ? (
          <p style={{ color: 'var(--text-dim)' }}>Enter parameters and run the simulation to see the estimated probability of ruin.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <p style={{ margin: 0, color: 'var(--text-dim)', fontSize: '0.9rem' }}>
              <strong>Ruin Definition:</strong> Simulated equity falling below 1% of starting equity (a 99% drawdown) within 1,000 trades.
            </p>
            <div style={{ padding: '16px', backgroundColor: 'var(--surface)', borderRadius: 'var(--radius)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600 }}>Probability of Ruin:</span>
              <strong style={{ fontSize: '1.5rem', color: result.probability > 10 ? 'var(--red)' : result.probability > 1 ? 'var(--orange)' : 'var(--green)' }}>
                {result.probability.toFixed(2)}%
              </strong>
            </div>
            <p style={{ margin: 0, color: 'var(--text-dim)', fontSize: '0.75rem', textAlign: 'right' }}>
              Simulated in {result.runTimeMs.toFixed(0)}ms (deterministic seed)
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
