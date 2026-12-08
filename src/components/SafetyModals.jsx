import React, { useState } from 'react';
import { X, ShieldAlert, Ban, Send } from 'lucide-react';

const REPORT_REASONS = [
  'Spam or misleading post',
  'Harassment or unsafe behavior',
  'Requesting personal info outside exchange',
  'No-show or unreturned item',
  'Other',
];

export function ReportModal({ target, onClose, onSubmit }) {
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [customReason, setCustomReason] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!target) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    const finalReason = reason === 'Other' ? customReason.trim() : reason;
    if (!finalReason) {
      setError('Please enter a reason for your report.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmit({
        reported_user_id: target.userId,
        post_id: target.postId || null,
        request_id: target.requestId || null,
        reason: finalReason,
        details: details.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-panel">
        <div className="modal-header">
          <div className="row-wrap">
            <ShieldAlert size={20} color="var(--danger)" />
            <h3>Report {target.username}</h3>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <p className="muted" style={{ marginTop: 0 }}>
          Reports are strictly private. Only you can see the reports you submit—the reported user
          will not be shown your report.
        </p>

        {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="report-reason">Reason</label>
            <select
              id="report-reason"
              className="select"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {reason === 'Other' && (
            <div className="field">
              <label htmlFor="report-custom-reason">Specify reason</label>
              <input
                id="report-custom-reason"
                className="input"
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="Describe the issue"
                required
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="report-details">Additional details (optional)</label>
            <textarea
              id="report-details"
              className="textarea"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Share any context that helps explain what happened"
            />
          </div>

          <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-danger" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Private Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function BlockConfirmModal({ target, onClose, onConfirm }) {
  const [submitting, setSubmitting] = useState(false);
  if (!target) return null;

  async function handleConfirm() {
    setSubmitting(true);
    try {
      await onConfirm(target.userId);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-panel">
        <div className="modal-header">
          <div className="row-wrap">
            <Ban size={20} color="var(--danger)" />
            <h3>Block {target.username}?</h3>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <p style={{ marginTop: 0 }}>
          Blocking <strong>{target.username}</strong> immediately prevents:
        </p>
        <ul className="muted" style={{ paddingLeft: 20, marginTop: 0 }}>
          <li>New requests or offers between you</li>
          <li>Accepting any pending requests between you</li>
          <li>Sending further messages in any shared chat</li>
          <li>Access to each other’s private phone number and full address</li>
        </ul>
        <div className="row-wrap" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleConfirm}
            disabled={submitting}
          >
            {submitting ? 'Blocking...' : 'Confirm Block'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function RequestActionModal({ post, onClose, onSubmit }) {
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!post) return null;

  const isNeed = post.post_type === 'need';
  const heading = isNeed ? `Offer help for "${post.title}"` : `Request "${post.title}"`;
  const cta = isNeed ? 'Send "I can help" Offer' : 'Send Request';

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(post.id, note.trim());
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-panel">
        <div className="modal-header">
          <h3>{heading}</h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="alert alert-info" style={{ marginBottom: 14 }}>
          Sending this {isNeed ? 'offer' : 'request'} is your agreement to connect. Your phone
          number and full address remain hidden unless <strong>{post.author_username}</strong>{' '}
          accepts.
        </div>

        {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="request-note">Message to {post.author_username} (optional)</label>
            <textarea
              id="request-note"
              className="textarea"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                isNeed
                  ? 'Let them know how you can help and general timing...'
                  : 'Mention when you could pick it up or any helpful details...'
              }
            />
          </div>

          <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Send size={16} />
              <span>{submitting ? 'Sending...' : cta}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
