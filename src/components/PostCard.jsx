import React from 'react';
import {
  Bookmark,
  MapPin,
  Calendar,
  HandHeart,
  PackageCheck,
  Edit3,
  Trash2,
  ShieldAlert,
  Ban,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';

function statusBadgeClass(status) {
  switch (status) {
    case 'Available':
    case 'Open':
      return 'badge badge-green';
    case 'Requested':
    case 'Accepted':
      return 'badge badge-amber';
    case 'Given':
    case 'Fulfilled':
      return 'badge badge-orange';
    default:
      return 'badge';
  }
}

export function PostCard({
  post,
  onToggleSave,
  onRequestAction,
  onEdit,
  onDelete,
  onMarkGiven,
  onMarkReturned,
  onMarkFulfilled,
  onReport,
  onBlock,
}) {
  const isResource = post.post_type === 'resource';
  const canRequest =
    !post.is_owner &&
    !post.my_request &&
    ((isResource && (post.status === 'Available' || post.status === 'Requested')) ||
      (!isResource && post.status === 'Open'));

  return (
    <article className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {isResource && post.photo_url && (
        <img src={post.photo_url} alt={post.title} className="post-photo" />
      )}

      <div className="row-between">
        <div className="row-wrap">
          <span className={statusBadgeClass(post.status)}>{post.status}</span>
          <span className="badge">{post.category}</span>
          {isResource && post.sharing_type && (
            <span className="badge badge-orange">{post.sharing_type}</span>
          )}
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onToggleSave(post)}
          aria-label={post.is_saved ? 'Remove saved post' : 'Save post'}
          title={post.is_saved ? 'Saved' : 'Save post'}
          style={
            post.is_saved
              ? { background: 'var(--primary-soft)', color: 'var(--primary)', borderColor: '#b7ddd0' }
              : undefined
          }
        >
          <Bookmark size={15} fill={post.is_saved ? 'currentColor' : 'none'} />
          <span>{post.is_saved ? 'Saved' : 'Save'}</span>
        </button>
      </div>

      <div>
        <h3 style={{ fontSize: '1.15rem', marginBottom: 4 }}>{post.title}</h3>
        <p style={{ margin: 0, color: 'var(--ink-muted)', fontSize: '0.94rem' }}>
          {post.description}
        </p>
      </div>

      <div className="row-wrap muted" style={{ fontSize: '0.86rem' }}>
        <span className="row-wrap" style={{ gap: 4 }}>
          <MapPin size={14} />
          <span>{post.general_area}</span>
        </span>
        <span>•</span>
        <span>Posted by {post.is_owner ? 'you' : post.author_username}</span>
        {isResource && post.sharing_type === 'Lend' && post.return_date && (
          <>
            <span>•</span>
            <span className="row-wrap" style={{ gap: 4, color: 'var(--warning)' }}>
              <Calendar size={14} />
              <span>Return by {post.return_date}</span>
            </span>
          </>
        )}
      </div>

      <div className="row-between" style={{ marginTop: 'auto', paddingTop: 4 }}>
        <div className="row-wrap">
          {!post.is_owner && canRequest && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onRequestAction(post)}
            >
              <HandHeart size={16} />
              <span>{isResource ? 'Request' : 'I can help'}</span>
            </button>
          )}

          {!post.is_owner && post.my_request && (
            <span className="badge badge-amber">
              Your {post.my_request.kind}: {post.my_request.status}
            </span>
          )}

          {post.is_owner && isResource && post.status === 'Accepted' && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onMarkGiven(post)}
            >
              <PackageCheck size={16} />
              <span>Mark Given</span>
            </button>
          )}

          {post.is_owner &&
            isResource &&
            post.sharing_type === 'Lend' &&
            post.status === 'Given' && (
              <button
                type="button"
                className="btn btn-accent btn-sm"
                onClick={() => onMarkReturned(post)}
              >
                <RotateCcw size={16} />
                <span>Mark Returned</span>
              </button>
            )}

          {post.is_owner && !isResource && post.status === 'Open' && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onMarkFulfilled(post)}
            >
              <CheckCircle2 size={16} />
              <span>Mark Fulfilled</span>
            </button>
          )}
        </div>

        <div className="row-wrap">
          {post.is_owner ? (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onEdit(post)}
              >
                <Edit3 size={15} />
                <span>Edit</span>
              </button>
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                onClick={() => onDelete(post)}
              >
                <Trash2 size={15} />
                <span>Delete</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  onReport({
                    userId: post.author_id,
                    username: post.author_username,
                    postId: post.id,
                  })
                }
                title="Report user"
              >
                <ShieldAlert size={15} />
                <span>Report</span>
              </button>
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                onClick={() =>
                  onBlock({
                    userId: post.author_id,
                    username: post.author_username,
                  })
                }
                title="Block user"
              >
                <Ban size={15} />
                <span>Block</span>
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
