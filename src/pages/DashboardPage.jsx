import React, { useEffect, useState } from 'react';
import { Plus, Search, Bookmark } from 'lucide-react';
import { api } from '../api.js';
import { PostCard } from '../components/PostCard.jsx';
import { PostFormModal } from '../components/PostFormModal.jsx';
import {
  BlockConfirmModal,
  ReportModal,
  RequestActionModal,
} from '../components/SafetyModals.jsx';

export function DashboardPage({ initialTab = 'needs', initialCompose = null, onToast }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [posts, setPosts] = useState([]);
  const [facets, setFacets] = useState({ categories: [], areas: [] });
  const [loading, setLoading] = useState(true);

  // Filters
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('All');
  const [area, setArea] = useState('All');
  const [sharingType, setSharingType] = useState('All');
  const [savedOnly, setSavedOnly] = useState(false);

  // Modals
  const [formOpen, setFormOpen] = useState(Boolean(initialCompose));
  const [formMode, setFormMode] = useState(
    initialCompose === 'resource' || initialCompose === 'need'
      ? initialCompose
      : initialTab === 'resources'
      ? 'resource'
      : 'need'
  );
  const [editingPost, setEditingPost] = useState(null);
  const [requestPost, setRequestPost] = useState(null);
  const [reportTarget, setReportTarget] = useState(null);
  const [blockTarget, setBlockTarget] = useState(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialCompose === 'resource' || initialCompose === 'need') {
      setFormMode(initialCompose);
      setEditingPost(null);
      setFormOpen(true);
    }
  }, [initialCompose]);

  async function loadPosts() {
    setLoading(true);
    try {
      const type = activeTab === 'needs' ? 'need' : 'resource';
      const data = await api.getPosts({
        type,
        q: q.trim(),
        category,
        area,
        sharing_type: type === 'resource' ? sharingType : undefined,
        saved: savedOnly ? '1' : undefined,
      });
      setPosts(data.posts);
      setFacets(data.facets);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPosts();
  }, [activeTab, q, category, area, sharingType, savedOnly]);

  function openNewPost(type) {
    setEditingPost(null);
    setFormMode(type);
    setFormOpen(true);
  }

  async function handleToggleSave(post) {
    try {
      if (post.is_saved) {
        await api.unsavePost(post.id);
        onToast('Removed from saved posts.');
      } else {
        await api.savePost(post.id);
        onToast('Post saved!', 'success');
      }
      await loadPosts();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleSendRequest(postId, note) {
    const res = await api.createRequest({ post_id: postId, note });
    onToast(
      res.request.kind === 'offer'
        ? 'Your "I can help" offer was sent!'
        : 'Your request was sent!',
      'success'
    );
    await loadPosts();
  }

  async function handleDelete(post) {
    if (!window.confirm(`Delete "${post.title}"?`)) return;
    try {
      await api.deletePost(post.id);
      onToast('Post deleted.', 'success');
      await loadPosts();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleMarkGiven(post) {
    try {
      await api.markGiven(post.id);
      onToast('Item marked as Given.', 'success');
      await loadPosts();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleMarkReturned(post) {
    try {
      await api.markReturned(post.id);
      onToast('Item marked Returned and is Available again!', 'success');
      await loadPosts();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleMarkFulfilled(post) {
    try {
      await api.markFulfilled(post.id);
      onToast('Need marked as Fulfilled!', 'success');
      await loadPosts();
    } catch (err) {
      onToast(err.message, 'error');
    }
  }

  async function handleReportSubmit(payload) {
    await api.reportUser(payload);
    onToast('Report submitted privately.', 'success');
  }

  async function handleBlockConfirm(userId) {
    await api.blockUser(userId);
    onToast('User blocked. Their posts and contact sharing are disabled.', 'success');
    await loadPosts();
  }

  const isResources = activeTab === 'resources';
  const emptyMessage = isResources
    ? area !== 'All'
      ? 'No resources found in this area.'
      : 'No resources found matching your filters.'
    : area !== 'All'
    ? 'No needs found in this area.'
    : 'No needs found matching your filters.';

  return (
    <div className="container">
      <div className="row-between" style={{ marginBottom: 16 }}>
        <div>
          <h1 style={{ fontSize: '1.7rem' }}>Community Dashboard</h1>
          <p className="muted" style={{ margin: 0 }}>
            General areas only—contact details stay private until accepted.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => openNewPost(isResources ? 'resource' : 'need')}
        >
          <Plus size={18} />
          <span>{isResources ? 'Add Resource' : 'Post a Need'}</span>
        </button>
      </div>

      <div className="tabs" role="tablist" style={{ marginBottom: 16 }}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'needs'}
          className={`tab-btn ${activeTab === 'needs' ? 'active' : ''}`}
          onClick={() => setActiveTab('needs')}
        >
          Explore Needs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'resources'}
          className={`tab-btn ${activeTab === 'resources' ? 'active' : ''}`}
          onClick={() => setActiveTab('resources')}
        >
          Resources
        </button>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="filter-bar">
          <div className="field">
            <label htmlFor="filter-q">Search</label>
            <div style={{ position: 'relative' }}>
              <input
                id="filter-q"
                className="input"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Keyword (e.g., book, laptop, desk)..."
                style={{ paddingLeft: 36 }}
              />
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  left: 11,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--ink-muted)',
                }}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="filter-category">Category</label>
            <select
              id="filter-category"
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="All">All Categories</option>
              {facets.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="filter-area">General Area</label>
            <select
              id="filter-area"
              className="select"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            >
              <option value="All">All Areas</option>
              {facets.areas.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          {isResources ? (
            <div className="field">
              <label htmlFor="filter-sharing">Sharing Type</label>
              <select
                id="filter-sharing"
                className="select"
                value={sharingType}
                onChange={(e) => setSharingType(e.target.value)}
              >
                <option value="All">All Types</option>
                <option value="Donate">Donate</option>
                <option value="Lend">Lend</option>
                <option value="Exchange">Exchange</option>
              </select>
            </div>
          ) : (
            <div className="field" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className={`btn ${savedOnly ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSavedOnly((v) => !v)}
              >
                <Bookmark size={16} fill={savedOnly ? 'currentColor' : 'none'} />
                <span>{savedOnly ? 'Showing Saved' : 'Saved Only'}</span>
              </button>
            </div>
          )}
        </div>

        {isResources && (
          <div className="row-wrap" style={{ marginTop: 10 }}>
            <button
              type="button"
              className={`btn btn-sm ${savedOnly ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSavedOnly((v) => !v)}
            >
              <Bookmark size={15} fill={savedOnly ? 'currentColor' : 'none'} />
              <span>{savedOnly ? 'Showing Saved' : 'Saved Only'}</span>
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="empty-state">Loading {isResources ? 'resources' : 'needs'}...</div>
      ) : posts.length === 0 ? (
        <div className="empty-state">
          <p style={{ marginTop: 0, fontWeight: 600 }}>{emptyMessage}</p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => openNewPost(isResources ? 'resource' : 'need')}
          >
            <Plus size={16} />
            <span>{isResources ? 'Add Resource' : 'Post a Need'}</span>
          </button>
        </div>
      ) : (
        <div className="card-grid">
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onToggleSave={handleToggleSave}
              onRequestAction={(p) => setRequestPost(p)}
              onEdit={(p) => {
                setEditingPost(p);
                setFormMode(p.post_type);
                setFormOpen(true);
              }}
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
        isOpen={formOpen}
        mode={formMode}
        initialPost={editingPost}
        onClose={() => setFormOpen(false)}
        onSaved={async (_post, isEdit) => {
          onToast(isEdit ? 'Post updated!' : 'Post published!', 'success');
          await loadPosts();
        }}
      />

      <RequestActionModal
        post={requestPost}
        onClose={() => setRequestPost(null)}
        onSubmit={handleSendRequest}
      />

      <ReportModal
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onSubmit={handleReportSubmit}
      />

      <BlockConfirmModal
        target={blockTarget}
        onClose={() => setBlockTarget(null)}
        onConfirm={handleBlockConfirm}
      />
    </div>
  );
}
