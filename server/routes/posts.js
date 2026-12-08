import express from 'express';
import { isBlockedBetween } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

const SHARING_TYPES = new Set(['Donate', 'Lend', 'Exchange']);

function formatPost(row, viewerId, db) {
  const isSaved = Boolean(
    db
      .prepare(`SELECT 1 FROM saved_posts WHERE user_id = ? AND post_id = ?`)
      .get(viewerId, row.id)
  );
  const myRequest =
    db
      .prepare(
        `SELECT id, status, kind, handover_state, cycle
         FROM requests
         WHERE post_id = ? AND requester_id = ? AND cycle = ?
         ORDER BY id DESC LIMIT 1`
      )
      .get(row.id, viewerId, row.current_cycle) || null;

  const pendingCountRow = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM requests
       WHERE post_id = ? AND cycle = ? AND status = 'pending'`
    )
    .get(row.id, row.current_cycle);

  return {
    id: row.id,
    author_id: row.author_id,
    author_username: row.author_username,
    post_type: row.post_type,
    title: row.title,
    category: row.category,
    description: row.description,
    general_area: row.general_area,
    photo_url: row.photo_url,
    sharing_type: row.sharing_type,
    return_date: row.return_date,
    status: row.status,
    current_cycle: row.current_cycle,
    created_at: row.created_at,
    updated_at: row.updated_at,
    is_owner: row.author_id === viewerId,
    is_saved: isSaved,
    my_request: myRequest,
    pending_count: pendingCountRow ? pendingCountRow.count : 0,
  };
}

export function createPostsRouter(db, uploadMiddleware) {
  const router = express.Router();

  // Photo upload endpoint
  router.post('/uploads', requireAuth, (req, res) => {
    uploadMiddleware.single('photo')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Image upload failed.' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'Please select or capture a photo to upload.' });
      }
      return res.status(201).json({ photo_url: `/uploads/${req.file.filename}` });
    });
  });

  // Browse Needs & Resources with search and filters
  router.get('/posts', requireAuth, (req, res) => {
    const { type, q, category, area, sharing_type, saved, mine, status } = req.query;
    const conditions = [];
    const params = [];

    if (type === 'need' || type === 'resource') {
      conditions.push(`p.post_type = ?`);
      params.push(type);
    }

    if (mine === '1' || mine === 'true') {
      conditions.push(`p.author_id = ?`);
      params.push(req.user.id);
    } else {
      // Exclude posts by users who have a mutual block with the viewer
      conditions.push(`NOT EXISTS (
        SELECT 1 FROM blocks b
        WHERE (b.blocker_id = ? AND b.blocked_id = p.author_id)
           OR (b.blocker_id = p.author_id AND b.blocked_id = ?)
      )`);
      params.push(req.user.id, req.user.id);
    }

    if (saved === '1' || saved === 'true') {
      conditions.push(`EXISTS (
        SELECT 1 FROM saved_posts sp WHERE sp.user_id = ? AND sp.post_id = p.id
      )`);
      params.push(req.user.id);
    }

    if (typeof category === 'string' && category.trim() && category !== 'All') {
      conditions.push(`LOWER(p.category) = LOWER(?)`);
      params.push(category.trim());
    }

    if (typeof area === 'string' && area.trim() && area !== 'All') {
      conditions.push(`LOWER(p.general_area) = LOWER(?)`);
      params.push(area.trim());
    }

    if (
      typeof sharing_type === 'string' &&
      sharing_type.trim() &&
      sharing_type !== 'All' &&
      SHARING_TYPES.has(sharing_type.trim())
    ) {
      conditions.push(`p.sharing_type = ?`);
      params.push(sharing_type.trim());
    }

    if (typeof status === 'string' && status.trim() && status !== 'All') {
      conditions.push(`p.status = ?`);
      params.push(status.trim());
    }

    if (typeof q === 'string' && q.trim()) {
      const pattern = `%${q.trim()}%`;
      conditions.push(
        `(p.title LIKE ? OR p.description LIKE ? OR p.category LIKE ? OR p.general_area LIKE ?)`
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT p.* FROM public_posts_view p ${whereClause} ORDER BY p.id DESC`)
      .all(...params);

    const posts = rows.map((row) => formatPost(row, req.user.id, db));

    const categoryRows = db
      .prepare(`SELECT DISTINCT category FROM public_posts_view ORDER BY category ASC`)
      .all();
    const areaRows = db
      .prepare(`SELECT DISTINCT general_area FROM public_posts_view ORDER BY general_area ASC`)
      .all();

    return res.json({
      posts,
      facets: {
        categories: categoryRows.map((r) => r.category),
        areas: areaRows.map((r) => r.general_area),
      },
    });
  });

  // Single post view (still strictly via public_posts_view - never exposes private contact info)
  router.get('/posts/:id', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }
    const row = db.prepare(`SELECT * FROM public_posts_view WHERE id = ?`).get(postId);
    if (!row) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    const blocked = isBlockedBetween(db, req.user.id, row.author_id);
    return res.json({
      post: { ...formatPost(row, req.user.id, db), is_blocked: blocked },
    });
  });

  // Create Need or Resource
  router.post('/posts', requireAuth, (req, res) => {
    const {
      post_type,
      title,
      category,
      description,
      general_area,
      photo_url,
      sharing_type,
      return_date,
    } = req.body || {};

    if (post_type !== 'need' && post_type !== 'resource') {
      return res.status(400).json({ error: 'Post type must be "need" or "resource".' });
    }

    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanCategory = typeof category === 'string' ? category.trim() : '';
    const cleanDesc = typeof description === 'string' ? description.trim() : '';
    const cleanArea = typeof general_area === 'string' ? general_area.trim() : '';

    if (!cleanTitle) return res.status(400).json({ error: 'Title is required.' });
    if (!cleanCategory) return res.status(400).json({ error: 'Category is required.' });
    if (!cleanDesc) return res.status(400).json({ error: 'Description is required.' });
    if (!cleanArea) return res.status(400).json({ error: 'General area is required.' });

    let cleanPhotoUrl = null;
    let cleanSharingType = null;
    let cleanReturnDate = null;
    const initialStatus = post_type === 'need' ? 'Open' : 'Available';

    if (post_type === 'resource') {
      if (!SHARING_TYPES.has(sharing_type)) {
        return res
          .status(400)
          .json({ error: 'Sharing type must be Donate, Lend, or Exchange.' });
      }
      cleanSharingType = sharing_type;

      if (sharing_type === 'Lend') {
        cleanReturnDate = typeof return_date === 'string' ? return_date.trim() : '';
        if (!cleanReturnDate) {
          return res.status(400).json({ error: 'Return date is required when lending an item.' });
        }
      }

      if (typeof photo_url === 'string' && photo_url.trim()) {
        if (!photo_url.trim().startsWith('/uploads/')) {
          return res.status(400).json({ error: 'Invalid photo URL.' });
        }
        cleanPhotoUrl = photo_url.trim();
      }
    }

    const result = db
      .prepare(
        `INSERT INTO posts
         (author_id, post_type, title, category, description, general_area, photo_url, sharing_type, return_date, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        post_type,
        cleanTitle,
        cleanCategory,
        cleanDesc,
        cleanArea,
        cleanPhotoUrl,
        cleanSharingType,
        cleanReturnDate,
        initialStatus
      );

    const created = db
      .prepare(`SELECT * FROM public_posts_view WHERE id = ?`)
      .get(Number(result.lastInsertRowid));

    return res.status(201).json({ post: formatPost(created, req.user.id, db) });
  });

  // Update post (author only)
  router.put('/posts/:id', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }

    const existing = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(postId);
    if (!existing) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    if (existing.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the author can edit this post.' });
    }

    const { title, category, description, general_area, photo_url, sharing_type, return_date } =
      req.body || {};

    const cleanTitle = typeof title === 'string' ? title.trim() : existing.title;
    const cleanCategory = typeof category === 'string' ? category.trim() : existing.category;
    const cleanDesc = typeof description === 'string' ? description.trim() : existing.description;
    const cleanArea =
      typeof general_area === 'string' ? general_area.trim() : existing.general_area;

    if (!cleanTitle || !cleanCategory || !cleanDesc || !cleanArea) {
      return res
        .status(400)
        .json({ error: 'Title, category, description, and general area are required.' });
    }

    let nextSharingType = existing.sharing_type;
    let nextReturnDate = existing.return_date;
    let nextPhotoUrl = existing.photo_url;

    if (existing.post_type === 'resource') {
      if (sharing_type !== undefined) {
        if (!SHARING_TYPES.has(sharing_type)) {
          return res
            .status(400)
            .json({ error: 'Sharing type must be Donate, Lend, or Exchange.' });
        }
        nextSharingType = sharing_type;
      }

      if (nextSharingType === 'Lend') {
        nextReturnDate =
          return_date !== undefined
            ? typeof return_date === 'string'
              ? return_date.trim()
              : ''
            : existing.return_date;
        if (!nextReturnDate) {
          return res.status(400).json({ error: 'Return date is required when lending an item.' });
        }
      } else {
        nextReturnDate = null;
      }

      if (photo_url !== undefined) {
        if (photo_url === null || photo_url === '') {
          nextPhotoUrl = null;
        } else if (typeof photo_url === 'string' && photo_url.trim().startsWith('/uploads/')) {
          nextPhotoUrl = photo_url.trim();
        } else {
          return res.status(400).json({ error: 'Invalid photo URL.' });
        }
      }
    }

    db.prepare(
      `UPDATE posts
       SET title = ?, category = ?, description = ?, general_area = ?,
           photo_url = ?, sharing_type = ?, return_date = ?, updated_at = datetime('now')
       WHERE id = ? AND author_id = ?`
    ).run(
      cleanTitle,
      cleanCategory,
      cleanDesc,
      cleanArea,
      nextPhotoUrl,
      nextSharingType,
      nextReturnDate,
      postId,
      req.user.id
    );

    const updated = db.prepare(`SELECT * FROM public_posts_view WHERE id = ?`).get(postId);
    return res.json({ post: formatPost(updated, req.user.id, db) });
  });

  // Delete post (author only)
  router.delete('/posts/:id', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Invalid post ID.' });
    }
    const existing = db.prepare(`SELECT id, author_id FROM posts WHERE id = ?`).get(postId);
    if (!existing) {
      return res.status(404).json({ error: 'Post not found.' });
    }
    if (existing.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the author can delete this post.' });
    }

    db.prepare(`DELETE FROM posts WHERE id = ? AND author_id = ?`).run(postId, req.user.id);
    return res.json({ ok: true });
  });

  // Save / Unsave post
  router.post('/posts/:id/save', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    const exists = db.prepare(`SELECT id FROM posts WHERE id = ?`).get(postId);
    if (!exists) return res.status(404).json({ error: 'Post not found.' });

    db.prepare(`INSERT OR IGNORE INTO saved_posts (user_id, post_id) VALUES (?, ?)`).run(
      req.user.id,
      postId
    );
    return res.json({ saved: true });
  });

  router.delete('/posts/:id/save', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    db.prepare(`DELETE FROM saved_posts WHERE user_id = ? AND post_id = ?`).run(
      req.user.id,
      postId
    );
    return res.json({ saved: false });
  });

  // Mark resource Given (after acceptance)
  router.post('/posts/:id/mark-given', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    const post = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(postId);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    if (post.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the owner can mark this item as given.' });
    }
    if (post.post_type !== 'resource') {
      return res.status(400).json({ error: 'Only resources can be marked as given.' });
    }
    if (post.status !== 'Accepted') {
      return res
        .status(400)
        .json({ error: 'Accept a request before marking the item as given.' });
    }

    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE posts SET status = 'Given', updated_at = datetime('now') WHERE id = ?`
      ).run(postId);
      db.prepare(
        `UPDATE requests SET handover_state = 'given', updated_at = datetime('now')
         WHERE post_id = ? AND cycle = ? AND status = 'accepted'`
      ).run(postId, post.current_cycle);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db.prepare(`SELECT * FROM public_posts_view WHERE id = ?`).get(postId);
    return res.json({ post: formatPost(updated, req.user.id, db) });
  });

  // Mark lent resource Returned -> makes item Available again for a new request cycle
  router.post('/posts/:id/mark-returned', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    const post = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(postId);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    if (post.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the owner can mark this loan as returned.' });
    }
    if (post.post_type !== 'resource' || post.sharing_type !== 'Lend') {
      return res.status(400).json({ error: 'Only lent items can be marked as returned.' });
    }
    if (post.status !== 'Given') {
      return res
        .status(400)
        .json({ error: 'Item must be marked Given before it can be marked Returned.' });
    }

    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE requests SET handover_state = 'returned', updated_at = datetime('now')
         WHERE post_id = ? AND cycle = ? AND status = 'accepted'`
      ).run(postId, post.current_cycle);
      db.prepare(
        `UPDATE posts
         SET status = 'Available', current_cycle = current_cycle + 1, updated_at = datetime('now')
         WHERE id = ?`
      ).run(postId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db.prepare(`SELECT * FROM public_posts_view WHERE id = ?`).get(postId);
    return res.json({ post: formatPost(updated, req.user.id, db) });
  });

  // Mark need Fulfilled
  router.post('/posts/:id/mark-fulfilled', requireAuth, (req, res) => {
    const postId = Number(req.params.id);
    const post = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(postId);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    if (post.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the author can mark this need as fulfilled.' });
    }
    if (post.post_type !== 'need') {
      return res.status(400).json({ error: 'Only needs can be marked as fulfilled.' });
    }
    if (post.status !== 'Open') {
      return res.status(400).json({ error: 'This need is already fulfilled.' });
    }

    db.prepare(
      `UPDATE posts SET status = 'Fulfilled', updated_at = datetime('now') WHERE id = ?`
    ).run(postId);

    const updated = db.prepare(`SELECT * FROM public_posts_view WHERE id = ?`).get(postId);
    return res.json({ post: formatPost(updated, req.user.id, db) });
  });

  return router;
}
