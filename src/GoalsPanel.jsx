import React, { useState, useMemo } from 'react';
import { Target, AlertCircle, Plus, CheckCircle2, Trash2, Edit2, Play, Pause } from 'lucide-react';
import { Notice, Field, money } from './App.jsx';
import { hasPnlValue, parseMoney } from './journalRules.js';

export default function GoalsPanel({ store, activeAccountName, onSave, onRemove }) {
  const [isEditing, setIsEditing] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [error, setError] = useState('');

  const account = activeAccountName || 'Personal';
  const goals = store.goals || [];
  const trades = store.trades || [];

  // Filter trades for the active account and current calendar month
  const currentMonthPrefix = new Date().toISOString().slice(0, 7); // 'YYYY-MM'
  
  const relevantTrades = useMemo(() => {
    return trades.filter(t => {
      const tradeAccount = t.account || 'Personal';
      const tradeMonth = (t.date || '').slice(0, 7);
      return tradeAccount === account && tradeMonth === currentMonthPrefix && hasPnlValue(t.pnl) && !t.deleted_at;
    });
  }, [trades, account, currentMonthPrefix]);

  const activeAccountGoals = goals.filter(g => g.account === account);

  function handleSave(e) {
    e.preventDefault();
    setError('');

    const formData = new FormData(e.target);
    const type = formData.get('type');
    const targetVal = Number(formData.get('target'));
    const isActive = formData.get('active') === 'true';

    if (!type) {
      setError('Please select a goal type.');
      return;
    }
    if (isNaN(targetVal) || targetVal <= 0) {
      setError('Target value must be a number greater than 0.');
      return;
    }

    // Check for duplicate active goal of same type
    if (isActive) {
      const duplicate = activeAccountGoals.find(g => g.type === type && g.active && g.id !== editingGoal?.id);
      if (duplicate) {
        setError(`An active ${type} goal already exists for this account. Please edit or pause the existing one.`);
        return;
      }
    }

    const payload = {
      ...(editingGoal || {}),
      account,
      type,
      target: targetVal,
      active: isActive
    };

    onSave(payload);
    setIsEditing(false);
    setEditingGoal(null);
  }

  function toggleActive(goal) {
    if (!goal.active) {
      const duplicate = activeAccountGoals.find(g => g.type === goal.type && g.active && g.id !== goal.id);
      if (duplicate) {
        alert(`An active ${goal.type} goal already exists for this account. Please pause it first.`);
        return;
      }
    }
    onSave({ ...goal, active: !goal.active });
  }

  return (
    <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div className="panel-head" style={{ marginBottom: 0 }}>
        <div>
          <span className="eyebrow">{account}</span>
          <h2>Goals & Progress</h2>
          <p className="muted">Track monthly targets and daily loss limits.</p>
        </div>
        {!isEditing && (
          <button className="primary" onClick={() => { setEditingGoal(null); setIsEditing(true); setError(''); }}>
            <Plus size={16} /> New Goal
          </button>
        )}
      </div>

      {isEditing && (
        <form onSubmit={handleSave} style={{ backgroundColor: 'var(--surface)', padding: '24px', borderRadius: 'var(--radius)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <h3>{editingGoal ? 'Edit Goal' : 'Create Goal'}</h3>
          {error && <Notice tone="error">{error}</Notice>}
          
          <div className="form-grid">
            <Field label="Goal Type">
              <select name="type" defaultValue={editingGoal?.type || 'Monthly P&L'}>
                <option value="Monthly P&L">Monthly P&L Goal</option>
                <option value="Max Daily Loss">Max Daily Loss Limit</option>
                <option value="Win Rate">Win Rate Goal (%)</option>
              </select>
            </Field>
            <Field label="Target Value (Magnitude)">
              <input type="number" step="0.01" name="target" defaultValue={editingGoal?.target || ''} placeholder="e.g. 500" />
            </Field>
            <Field label="Status">
              <select name="active" defaultValue={editingGoal ? (editingGoal.active ? 'true' : 'false') : 'true'}>
                <option value="true">Active</option>
                <option value="false">Paused</option>
              </select>
            </Field>
          </div>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
            <button type="button" className="secondary" onClick={() => { setIsEditing(false); setEditingGoal(null); }}>Cancel</button>
            <button type="submit" className="primary">Save Goal</button>
          </div>
        </form>
      )}

      {!isEditing && activeAccountGoals.length === 0 && (
        <Notice tone="info">No goals set for this account. Create one to start tracking progress.</Notice>
      )}

      {!isEditing && activeAccountGoals.length > 0 && (
        <div style={{ display: 'grid', gap: '16px', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', minWidth: 0 }}>
          {activeAccountGoals.sort((a, b) => Number(b.active) - Number(a.active)).map(goal => (
            <GoalCard 
              key={goal.id} 
              goal={goal} 
              trades={relevantTrades} 
              onEdit={() => { setEditingGoal(goal); setIsEditing(true); setError(''); }}
              onToggle={() => toggleActive(goal)}
              onRemove={() => { if(window.confirm('Delete this goal?')) onRemove(goal.id); }}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function GoalCard({ goal, trades, onEdit, onToggle, onRemove }) {
  let content = null;

  if (goal.type === 'Monthly P&L') {
    const actual = trades.reduce((sum, t) => sum + parseMoney(t.pnl), 0);
    const progressPct = goal.target > 0 ? (actual / goal.target) * 100 : 0;
    const isNegative = actual < 0;
    const isExceeded = actual >= goal.target;
    
    content = (
      <>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
          <span style={{ fontSize: '1.2rem', fontWeight: 600, color: isNegative ? 'var(--red)' : (isExceeded ? 'var(--green)' : 'var(--text)') }}>
            {money(actual)}
          </span>
          <span style={{ color: 'var(--text-dim)' }}>Target: {money(goal.target)}</span>
        </div>
        
        <ProgressBar pct={isNegative ? 0 : progressPct} color={isExceeded ? 'var(--green)' : 'var(--brand)'} />
        
        <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
          <span style={{ color: trades.length === 0 ? 'var(--text-dim)' : (isNegative ? 'var(--red)' : 'var(--text-dim)') }}>
            {trades.length === 0 ? 'No trades this month' : (isNegative ? 'Currently negative' : `${Math.floor(progressPct)}% completed`)}
          </span>
          {isExceeded && trades.length > 0 && <span style={{ color: 'var(--green)', fontWeight: 600 }}>Goal exceeded!</span>}
        </div>
      </>
    );
  } else if (goal.type === 'Win Rate') {
    const total = trades.length;
    const wins = trades.filter(t => parseMoney(t.pnl) > 0).length;
    const actualRate = total > 0 ? (wins / total) * 100 : 0;
    const isExceeded = actualRate >= goal.target;

    content = (
      <>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
          <span style={{ fontSize: '1.2rem', fontWeight: 600, color: (isExceeded && total > 0) ? 'var(--green)' : 'var(--text)' }}>
            {total > 0 ? `${actualRate.toFixed(1)}%` : '--'}
          </span>
          <span style={{ color: 'var(--text-dim)' }}>Target: {goal.target}%</span>
        </div>
        
        <ProgressBar pct={total > 0 ? actualRate : 0} color={isExceeded ? 'var(--green)' : 'var(--brand)'} />
        
        <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
          <span style={{ color: 'var(--text-dim)' }}>
            {total === 0 ? 'Insufficient trades this month' : `${wins}W / ${total} total`}
          </span>
          {(isExceeded && total > 0) && <span style={{ color: 'var(--green)', fontWeight: 600 }}>Goal exceeded!</span>}
        </div>
      </>
    );
  } else if (goal.type === 'Max Daily Loss') {
    // Group by date
    const dailyPnl = {};
    trades.forEach(t => {
      if (!t.date) return;
      if (!dailyPnl[t.date]) dailyPnl[t.date] = 0;
      dailyPnl[t.date] += parseMoney(t.pnl);
    });

    const days = Object.values(dailyPnl);
    const limitMagnitude = Math.abs(goal.target);
    const violations = days.filter(pnl => pnl < -limitMagnitude).length;
    const worstDay = days.length > 0 ? Math.min(...days) : 0;
    const hasData = days.length > 0;

    content = (
      <>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '1.2rem', fontWeight: 600, color: violations > 0 ? 'var(--red)' : 'var(--text)' }}>
              {hasData ? `${violations} Violation${violations !== 1 ? 's' : ''}` : '--'}
            </span>
            <span style={{ color: 'var(--text-dim)', fontSize: '0.85rem' }}>Worst Day: {hasData ? money(worstDay) : '--'}</span>
          </div>
          <span style={{ color: 'var(--text-dim)' }}>Limit: {money(-limitMagnitude)}</span>
        </div>
        
        {!hasData && (
          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-dim)' }}>No trading days recorded yet.</p>
        )}
        {hasData && violations === 0 && (
          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--green)', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <CheckCircle2 size={14} /> Daily loss limit respected
          </p>
        )}
        {hasData && violations > 0 && (
          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--red)', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <AlertCircle size={14} /> Limit breached {violations} time{violations !== 1 ? 's' : ''}
          </p>
        )}
      </>
    );
  }

  return (
    <div style={{ 
      backgroundColor: 'var(--surface)', 
      border: '1px solid var(--border)', 
      borderRadius: 'var(--radius)', 
      padding: '20px',
      display: 'flex',
      flexDirection: 'column',
      opacity: goal.active ? 1 : 0.6,
      minWidth: 0
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Target size={18} color="var(--brand)" />
          <h3 style={{ margin: 0, fontSize: '1rem' }}>{goal.type}</h3>
          {!goal.active && <span style={{ fontSize: '0.7rem', padding: '2px 6px', backgroundColor: 'var(--bg-inset)', borderRadius: '4px' }}>PAUSED</span>}
        </div>
        <div style={{ display: 'flex', gap: '4px' }}>
          <button className="ghost-icon" onClick={onToggle} title={goal.active ? 'Pause Goal' : 'Resume Goal'}>
            {goal.active ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button className="ghost-icon" onClick={onEdit} title="Edit Goal"><Edit2 size={14} /></button>
          <button className="ghost-icon" onClick={onRemove} title="Delete Goal"><Trash2 size={14} /></button>
        </div>
      </div>
      
      {content}
    </div>
  );
}

function ProgressBar({ pct, color }) {
  const boundedPct = Math.min(Math.max(pct, 0), 100);
  return (
    <div style={{ height: '8px', backgroundColor: 'var(--bg-inset)', borderRadius: '4px', overflow: 'hidden' }}>
      <div style={{ 
        height: '100%', 
        width: `${boundedPct}%`, 
        backgroundColor: color,
        transition: 'width 0.3s ease'
      }} />
    </div>
  );
}
