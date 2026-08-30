import React, { useState } from 'react';
import { supabase } from './supabaseClient.js';

export default function AuthGate() {
  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'forgot'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  if (!supabase) {
    return (
      <div className="auth-gate-backdrop">
        <div className="auth-gate-card">
          <h1 className="auth-gate-title">Configuration Missing</h1>
          <p className="auth-gate-subtitle" style={{ color: 'var(--error)' }}>
            Supabase is not configured. Please ensure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set in your .env.local file.
          </p>
        </div>
      </div>
    );
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) throw authError;
    } catch (err) {
      setError(err.message || 'Login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSignup(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const { error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: displayName || 'Trader' } },
      });
      if (authError) throw authError;
      setMessage('Account created! Check your email to confirm, then log in.');
      setMode('login');
    } catch (err) {
      setError(err.message || 'Signup failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const { error: authError } = await supabase.auth.resetPasswordForEmail(email);
      if (authError) throw authError;
      setMessage('Password reset email sent. Check your inbox.');
    } catch (err) {
      setError(err.message || 'Could not send reset email.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-gate-backdrop">
      <div className="auth-gate-card">
        <div className="auth-gate-logo">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none" style={{ marginBottom: 8 }}>
            <rect width="32" height="32" rx="8" fill="var(--surface-3)" />
            <path d="M8 22 L12 12 L16 18 L20 10 L24 22" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </svg>
          <h1 className="auth-gate-title">Trading Journal</h1>
          <p className="auth-gate-subtitle">
            {mode === 'login' && 'Sign in to your journal'}
            {mode === 'signup' && 'Create your account'}
            {mode === 'forgot' && 'Reset your password'}
          </p>
        </div>

        {error && <div className="auth-gate-error">{error}</div>}
        {message && <div className="auth-gate-message">{message}</div>}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="auth-gate-form">
            <label className="auth-gate-label">
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
                className="auth-gate-input"
              />
            </label>
            <label className="auth-gate-label">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                autoComplete="current-password"
                className="auth-gate-input"
              />
            </label>
            <button type="submit" disabled={loading} className="auth-gate-btn primary">
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
            <div className="auth-gate-links">
              <button type="button" onClick={() => { setMode('forgot'); setError(''); setMessage(''); }} className="auth-gate-link">
                Forgot password?
              </button>
              <button type="button" onClick={() => { setMode('signup'); setError(''); setMessage(''); }} className="auth-gate-link">
                Create account
              </button>
            </div>
          </form>
        )}

        {mode === 'signup' && (
          <form onSubmit={handleSignup} className="auth-gate-form">
            <label className="auth-gate-label">
              <span>Display Name</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Trader"
                autoComplete="name"
                className="auth-gate-input"
              />
            </label>
            <label className="auth-gate-label">
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
                className="auth-gate-input"
              />
            </label>
            <label className="auth-gate-label">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                minLength={6}
                autoComplete="new-password"
                className="auth-gate-input"
              />
            </label>
            <button type="submit" disabled={loading} className="auth-gate-btn primary">
              {loading ? 'Creating account...' : 'Create Account'}
            </button>
            <div className="auth-gate-links">
              <button type="button" onClick={() => { setMode('login'); setError(''); setMessage(''); }} className="auth-gate-link">
                Already have an account? Sign in
              </button>
            </div>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} className="auth-gate-form">
            <label className="auth-gate-label">
              <span>Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
                className="auth-gate-input"
              />
            </label>
            <button type="submit" disabled={loading} className="auth-gate-btn primary">
              {loading ? 'Sending...' : 'Send Reset Link'}
            </button>
            <div className="auth-gate-links">
              <button type="button" onClick={() => { setMode('login'); setError(''); setMessage(''); }} className="auth-gate-link">
                Back to sign in
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
