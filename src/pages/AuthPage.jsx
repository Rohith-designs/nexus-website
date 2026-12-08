import React, { useState } from 'react';
import { api } from '../api.js';

export function AuthPage({ mode, onAuthSuccess, onNavigate }) {
  const isRegister = mode === 'register';
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');

    if (isRegister && username.trim().length < 2) {
      setError('Username must be at least 2 characters.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < (isRegister ? 6 : 1)) {
      setError(
        isRegister
          ? 'Password must be at least 6 characters long.'
          : 'Please enter your password.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const data = isRegister
        ? await api.register({
            username: username.trim(),
            email: email.trim(),
            password,
          })
        : await api.login({
            email: email.trim(),
            password,
          });
      if (data.needsEmailConfirmation) {
        setInfo(
          `Account created for ${data.email}! Please check your inbox to confirm your email address, then log in.`
        );
        return;
      }
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container" style={{ maxWidth: 460 }}>
      <div className="card" style={{ marginTop: 18 }}>
        <h2 style={{ fontSize: '1.6rem', marginBottom: 6 }}>
          {isRegister ? 'Create your Nexus account' : 'Welcome back'}
        </h2>
        <p className="muted" style={{ marginTop: 0, marginBottom: 18 }}>
          {isRegister
            ? 'Join your neighborhood exchange with a real account you can use on any device.'
            : 'Sign in with your email and password.'}
        </p>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}
        {info && (
          <div className="alert alert-info" role="status" style={{ marginBottom: 14 }}>
            {info}
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit} noValidate>
          {isRegister && (
            <div className="field">
              <label htmlFor="auth-username">Username</label>
              <input
                id="auth-username"
                className="input"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g., maya_k"
                autoComplete="username"
                required
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isRegister ? 'At least 6 characters' : 'Your password'}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting
              ? isRegister
                ? 'Creating account...'
                : 'Signing in...'
              : isRegister
              ? 'Register'
              : 'Login'}
          </button>
        </form>

        <div style={{ marginTop: 16, textAlign: 'center' }} className="muted">
          {isRegister ? (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--primary)',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Login
              </button>
            </>
          ) : (
            <>
              New to Nexus?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/register')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--primary)',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Register
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
