import React, { useEffect, useState } from 'react';
import {
  Check,
  X as XIcon,
  MessageCircle,
  Phone,
  MapPin,
  User,
  ShieldAlert,
  Ban,
} from 'lucide-react';
import { api } from '../api.js';
import { PostCard } from '../components/PostCard.jsx';
import { PostFormModal } from '../components/PostFormModal.jsx';
import { ChatModal } from '../components/ChatModal.jsx';
import { BlockConfirmModal, ReportModal } from '../components/SafetyModals.jsx';

function RequestStatusBadge({ status }) {
  if (status === 'accepted') return <span className="badge badge-green">accepted</span>;
  if (status === 'rejected') return <span className="badge badge-red">rejected</span>;
  return <span className="badge badge-amber">pending</span>;
}

export function ActivityPage({ currentUser, onToast }) {
  const [tab, setTab] = useState('received');
  const [myPosts, setMyPosts] = useState([]);
  const [savedPosts, setSavedPosts] = useState([]);
  const [sent, setSent] = useState([]);
  const [received, setReceived] = useState([]);
  const [loading, setLoading] = useState(true);

  const [editingPost, setEditingPost] = useState(null);
  const [activeChatId, setActiveChatId] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [blockTarget, setBlockTarget] = useState(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [postsRes, savedRes, reqRes] = await Promise.all([
        api.getPosts({ mine: '1' }),
        api.getPosts({ saved: '1' }),
        api.getRequests(),
      ]);
      setMyPosts(postsRes.posts);
      setSavedPosts(savedRes.posts);
      setSent(reqRes.sent);
      setReceived(reqRes.received);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleAccept(reqItem) {
    try {
      const data = await api.acceptRequest(reqItem.id);
      onToast('Accepted! Private chat and contact sharing are now open.', 'success');
      await loadAll();
      if (data.chat_id) setActiveChatId(data.chat_id);
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleReject(reqItem) {
    try {
      await api.rejectRequest(reqItem.id);
      onToast('Request rejected.', 'success');
      await loadAll();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleToggleSave(post) {
    try {
      if (post.is_saved) {
        await api.unsavePost(post.id);
        onToast('Removed from saved posts.');
      } else {
        await api.savePost(post.id);
        onToast('Saved post!', 'success');
      }
      await loadAll();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleDelete(post) {
    if (!window.confirm(`Delete "${post.title}"?`)) return;
    try {
      await api.deletePost(post.id);
      onToast('Post deleted.', 'success');
      await loadAll();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleMarkGiven(post) {
    try {
      await api.markGiven(post.id);
      onToast('Marked item as Given.', 'success');
      await loadAll();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleMarkReturned(post) {
    try {
      await api.markReturned(post.id);
      onToast('Marked Returned! Item is Available again.', 'success');
      await loadAll();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleMarkFulfilled(post) {
    try {
      await api.markFulfilled(post.id);
      onToast('Marked need as Fulfilled!', 'success');
      await loadAll();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  function renderRequestCard(item, direction) {
    const isIncoming = direction === 'received';
    const peerUsername = isIncoming ? item.requester_username : item.owner_username;

    return (
      <article key={item.id} className="card form-stack" style={{ gap: 10 }}>
        <div className="row-between">
          <div className="row-wrap">
            <RequestStatusBadge status={item.status} />
            <span className="badge">{item.kind === 'offer' ? 'Offer to help' : 'Item request'}</span>
            <span className="badge">{item.post_type === 'resource' ? 'Resource' : 'Need'}</span>
          </div>
          <span className="muted" style={{ fontSize: '0.82rem' }}>
            {item.post_general_area}
          </span>
        </div>

        <div>
          <h3 style={{ fontSize: '1.1rem', marginBottom: 4 }}>{item.post_title}</h3>
          <div className="muted">
            {isIncoming
              ? `From ${item.requester_username}`
              : `Posted by ${item.owner_username}`}{' '}
            • Post status: <strong>{item.post_status}</strong>
            {item.post_sharing_type === 'Lend' && item.post_return_date && (
              <span> • Return by {item.post_return_date}</span>
            )}
          </div>
          {item.note && (
            <p
              style={{
                margin: '8px 0 0',
                padding: '8px 10px',
                background: 'var(--bg)',
                borderRadius: 8,
                fontSize: '0.92rem',
              }}
            >
              “{item.note}”
            </p>
          )}
        </div>

        {item.is_blocked && (
          <div className="alert alert-error">
            Blocked interaction: requests, acceptance, messaging, and contact details are
            disabled.
          </div>
        )}

        {item.status === 'accepted' && !item.is_blocked && item.peer_contact && (
          <div className="contact-box">
            <div style={{ fontWeight: 700, marginBottom: 4 }}>
              Contact Details ({peerUsername})
            </div>
            <div className="form-stack" style={{ gap: 4 }}>
              <div className="row-wrap">
                <User size={14} />
                <span>Name: {item.peer_contact.name || 'Not added yet'}</span>
              </div>
              <div className="row-wrap">
                <Phone size={14} />
                <span>Phone: {item.peer_contact.phone || 'Not added yet'}</span>
              </div>
              <div className="row-wrap">
                <MapPin size={14} />
                <span>Full Address: {item.peer_contact.full_address || 'Not added yet'}</span>
              </div>
            </div>
          </div>
        )}

        <div className="row-between" style={{ paddingTop: 4 }}>
          <div className="row-wrap">
            {isIncoming && item.status === 'pending' && !item.is_blocked && (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => handleAccept(item)}
                >
                  <Check size={16} />
                  <span>Accept</span>
                </button>
                <button
                  type="button"
                  className="btn btn-danger-outline btn-sm"
                  onClick={() => handleReject(item)}
                >
                  <XIcon size={16} />
                  <span>Reject</span>
                </button>
              </>
            )}

            {item.status === 'accepted' && item.chat_id && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setActiveChatId(item.chat_id)}
              >
                <MessageCircle size={16} />
                <span>Open chat</span>
              </button>
            )}
          </div>

          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setReportTarget({
                  userId: item.peer_id,
                  username: peerUsername,
                  postId: item.post_id,
                  requestId: item.id,
                })
              }
            >
              <ShieldAlert size={15} />
              <span>Report</span>
            </button>
            {!item.is_blocked && (
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                onClick={() =>
                  setBlockTarget({
                    userId: item.peer_id,
                    username: peerUsername,
                  })
                }
              >
                <Ban size={15} />
                <span>Block</span>
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }

  return (
    <div className="container">
      <div style={{ marginBottom: 16 }}>
        <h1 style={{ fontSize: '1.7rem' }}>My Activity</h1>
        <p className="muted" style={{ margin: 0 }}>
          Manage your posts, incoming requests and offers, sent requests, and private chats.
        </p>
      </div>

      <div className="tabs" role="tablist" style={{ marginBottom: 18 }}>
        <button
          type="button"
          className={`tab-btn ${tab === 'received' ? 'active' : ''}`}
          onClick={() => setTab('received')}
        >
          Requests Received ({received.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'sent' ? 'active' : ''}`}
          onClick={() => setTab('sent')}
        >
          Requests Sent ({sent.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'posts' ? 'active' : ''}`}
          onClick={() => setTab('posts')}
        >
          My Posts ({myPosts.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'saved' ? 'active' : ''}`}
          onClick={() => setTab('saved')}
        >
          Saved ({savedPosts.length})
        </button>
      </div>

      {loading ? (
        <div className="empty-state">Loading your activity...</div>
      ) : tab === 'received' ? (
        received.length === 0 ? (
          <div className="empty-state">No requests or offers received yet.</div>
        ) : (
          <div className="form-stack">
            {received.map((item) => renderRequestCard(item, 'received'))}
          </div>
        )
      ) : tab === 'sent' ? (
        sent.length === 0 ? (
          <div className="empty-state">You have not sent any requests or offers yet.</div>
        ) : (
          <div className="form-stack">
            {sent.map((item) => renderRequestCard(item, 'sent'))}
          </div>
        )
      ) : tab === 'posts' ? (
        myPosts.length === 0 ? (
          <div className="empty-state">You have not created any posts yet.</div>
        ) : (
          <div className="card-grid">
            {myPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onToggleSave={handleToggleSave}
                onRequestAction={() => {}}
                onEdit={(p) => setEditingPost(p)}
                onDelete={handleDelete}
                onMarkGiven={handleMarkGiven}
                onMarkReturned={handleMarkReturned}
                onMarkFulfilled={handleMarkFulfilled}
                onReport={() => {}}
                onBlock={() => {}}
              />
            ))}
          </div>
        )
      ) : savedPosts.length === 0 ? (
        <div className="empty-state">You have no saved posts yet.</div>
      ) : (
        <div className="card-grid">
          {savedPosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onToggleSave={handleToggleSave}
              onRequestAction={() => {}}
              onEdit={(p) => setEditingPost(p)}
              onDelete={handleDelete}
              onMarkGiven={handleMarkGiven}
              onMarkReturned={handleMarkReturned}
              onMarkFulfilled={handleMarkFulfilled}
              onReport={(t) => setReportTarget(t)}
              onBlock={(t) => setBlockTarget(t)}
            />
          ))}
        </div>
      )}

      <PostFormModal
        isOpen={Boolean(editingPost)}
        mode={editingPost?.post_type || 'resource'}
        initialPost={editingPost}
        onClose={() => setEditingPost(null)}
        onSaved={async () => {
          onToast('Post updated!', 'success');
          await loadAll();
        }}
      />

      <ChatModal
        chatId={activeChatId}
        currentUser={currentUser}
        onClose={() => setActiveChatId(null)}
        onReport={(t) => setReportTarget(t)}
        onBlock={(t) => setBlockTarget(t)}
        onToast={onToast}
      />

      <ReportModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmit={async (payload) => {
          await api.reportUser(payload);
          onToast('Report submitted privately.', 'success');
        }}
      />

      <BlockConfirmModal
        target={blockTarget}
        onClose={() => setBlockTarget(null)}
        onConfirm={async (userId) => {
          await api.blockUser(userId);
          onToast('User blocked and contact access revoked.', 'success');
          if (blockTarget?.onDone) await blockTarget.onDone();
          await loadAll();
        }}
      />
    </div>
  );
}
