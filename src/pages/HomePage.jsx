import React from 'react';
import { HandHeart, PackagePlus, ClipboardList, ArrowRight } from 'lucide-react';

export function HomePage({ user, onNavigate }) {
  return (
    <div className="container">
      <div className="card" style={{ padding: 24, marginBottom: 20 }}>
        <h1 style={{ fontSize: '1.85rem', marginBottom: 10 }}>Welcome, {user.username}</h1>
        <p style={{ margin: 0, fontSize: '1.05rem', color: 'var(--ink-muted)' }}>
          Nexus is a community platform where people post what they need and share resources they
          no longer use, such as books and laptops.
        </p>
      </div>

      <div className="steps-grid" style={{ marginTop: 0 }}>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="row-wrap">
            <HandHeart size={22} color="var(--primary)" />
            <h2 style={{ fontSize: '1.2rem' }}>Explore needs</h2>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            Browse open requests from neighbors nearby and offer help where you can.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-block"
            style={{ marginTop: 'auto' }}
            onClick={() => onNavigate('/dashboard?tab=needs')}
          >
            <span>Explore needs</span>
            <ArrowRight size={16} />
          </button>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="row-wrap">
            <PackagePlus size={22} color="var(--accent)" />
            <h2 style={{ fontSize: '1.2rem' }}>Share an item</h2>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            Post an item to donate, lend, or exchange—with photos and a general area only.
          </p>
          <button
            type="button"
            className="btn btn-accent btn-block"
            style={{ marginTop: 'auto' }}
            onClick={() => onNavigate('/dashboard?tab=resources&compose=resource')}
          >
            <span>Share an item</span>
            <ArrowRight size={16} />
          </button>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="row-wrap">
            <ClipboardList size={22} color="var(--primary)" />
            <h2 style={{ fontSize: '1.2rem' }}>View their activity</h2>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            Track your posts, requests sent and received, private chats, and handovers.
          </p>
          <button
            type="button"
            className="btn btn-secondary btn-block"
            style={{ marginTop: 'auto' }}
            onClick={() => onNavigate('/activity')}
          >
            <span>View your activity</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
