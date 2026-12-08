import React from 'react';
import { ShieldCheck, ArrowRight } from 'lucide-react';

export function LandingPage({ onNavigate, user }) {
  return (
    <div className="container">
      <section className="hero">
        <div className="row-wrap">
          <span
            className="badge"
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff' }}
          >
            <ShieldCheck size={14} />
            <span>Neighborhood sharing with privacy first</span>
          </span>
        </div>

        <h1>Nexus</h1>
        <p className="hero-tagline">Share what's idle, find what you need</p>

        <div className="row-wrap" style={{ marginTop: 6 }}>
          {user ? (
            <button
              type="button"
              className="btn"
              style={{ background: '#fff', color: 'var(--primary)' }}
              onClick={() => onNavigate('/home')}
            >
              <span>Go to Home</span>
              <ArrowRight size={17} />
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn"
                style={{ background: '#fff', color: 'var(--primary)' }}
                onClick={() => onNavigate('/login')}
              >
                Login
              </button>
              <button
                type="button"
                className="btn"
                style={{
                  background: 'rgba(255,255,255,0.14)',
                  color: '#fff',
                  borderColor: 'rgba(255,255,255,0.45)',
                }}
                onClick={() => onNavigate('/register')}
              >
                Register
              </button>
            </>
          )}
        </div>
      </section>

      <section style={{ marginTop: 28 }}>
        <h2 style={{ fontSize: '1.4rem', marginBottom: 6 }}>How it works</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Browse listings by general area. Phone numbers and full addresses stay private until both
          sides agree to connect.
        </p>

        <div className="steps-grid">
          <div className="card">
            <div className="step-num">1</div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: 6 }}>Post a need or item</h3>
            <p className="muted" style={{ margin: 0 }}>
              Share something you no longer use to donate, lend, or exchange—or post a need with
              only your general area shown.
            </p>
          </div>

          <div className="card">
            <div className="step-num">2</div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: 6 }}>Send a request or offer</h3>
            <p className="muted" style={{ margin: 0 }}>
              Tap Request on an available resource or “I can help” on an open need to express
              interest.
            </p>
          </div>

          <div className="card">
            <div className="step-num">3</div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: 6 }}>Connect after acceptance</h3>
            <p className="muted" style={{ margin: 0 }}>
              Once the post owner accepts, a private chat opens and both participants can view
              contact details to complete the exchange.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
