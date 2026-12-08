import React, { useEffect, useState } from 'react';
import { Lock, Ban, ShieldAlert } from 'lucide-react';
import { api } from '../api.js';

export function ProfilePage({ user, onUserUpdated, onToast }) {
  const [name, setName] = useState(user.name || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [fullAddress, setFullAddress] = useState(user.full_address || '');
  const [saving, setSaving] = useState(false);
  const [blocks, setBlocks] = useState([]);
  const [myReports, setMyReports] = useState([]);

  async function loadSafetyLists() {
    try {
      const [blocksRes, reportsRes] = await Promise.all([api.getBlocks(), api.getMyReports()]);
      setBlocks(blocksRes.blocks);
      setMyReports(reportsRes.reports);
    } catch {
      // Ignore secondary list error
    }
  }

  useEffect(() => {
    setName(user.name || '');
    setPhone(user.phone || '');
    setFullAddress(user.full_address || '');
    loadSafetyLists();
  }, [user]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await api.updateProfile({
        name: name.trim(),
        phone: phone.trim(),
        full_address: fullAddress.trim(),
      });
      onUserUpdated(data.user);
      onToast('Profile details saved!', 'success');
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleUnblock(userId, username) {
    try {
      await api.unblockUser(userId);
      onToast(`Unblocked ${username}.`, 'success');
      await loadSafetyLists();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  return (
    <div className="container" style={{ maxWidth: 680 }}>
      <div className="card" style={{ marginBottom: 18 }}>
        <h1 style={{ fontSize: '1.65rem', marginBottom: 4 }}>Your Profile</h1>
        <p className="muted" style={{ marginTop: 0 }}>
          Signed in as <strong>{user.username}</strong> ({user.email})
        </p>

        <div className="alert alert-info" style={{ marginBottom: 16 }}>
          <div className="row-wrap" style={{ fontWeight: 700, marginBottom: 4 }}>
            <Lock size={16} />
            <span>Who can see your contact details?</span>
          </div>
          <p style={{ margin: 0 }}>
            Only your general area is shown on public listings. Your name, phone number, and full
            address stay private until two sides agree to connect (one sends a request or offer, and
            the post owner accepts). If either person blocks the other, access to these contact
            details is immediately revoked.
          </p>
        </div>

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="profile-name">Full Name</label>
            <input
              id="profile-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name for pickups or handovers"
            />
          </div>

          <div className="field">
            <label htmlFor="profile-phone">Phone Number</label>
            <input
              id="profile-phone"
              className="input"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g., +1 555 019 2834"
            />
          </div>

          <div className="field">
            <label htmlFor="profile-address">Full Address</label>
            <textarea
              id="profile-address"
              className="textarea"
              value={fullAddress}
              onChange={(e) => setFullAddress(e.target.value)}
              placeholder="Street, apartment, or pickup instructions"
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="row-wrap" style={{ marginBottom: 10 }}>
          <Ban size={18} color="var(--danger)" />
          <h2 style={{ fontSize: '1.2rem' }}>Blocked Users</h2>
        </div>
        {blocks.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            You have not blocked anyone.
          </p>
        ) : (
          <div className="form-stack">
            {blocks.map((b) => (
              <div key={b.user_id} className="row-between">
                <span>
                  <strong>{b.username}</strong>
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => handleUnblock(b.user_id, b.username)}
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="row-wrap" style={{ marginBottom: 10 }}>
          <ShieldAlert size={18} color="var(--warning)" />
          <h2 style={{ fontSize: '1.2rem' }}>Your Private Reports</h2>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>
          Only you can see the reports you have submitted.
        </p>
        {myReports.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No reports submitted.
          </p>
        ) : (
          <div className="form-stack">
            {myReports.map((r) => (
              <div
                key={r.id}
                style={{
                  padding: '10px 12px',
                  background: 'var(--bg)',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ fontWeight: 600 }}>
                  Reported {r.reported_username}: {r.reason}
                </div>
                {r.details && <div className="muted">{r.details}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
