import express from 'express';
import { getAuthorizedContact, isBlockedBetween } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

function enrichRequestRow(row, viewerId, db) {
  const peerId = row.post_owner_id === viewerId ? row.requester_id : row.post_owner_id;
  const blocked = isBlockedBetween(db, viewerId, peerId);
  // Strictly read contact details via authorized_contact_details DB view
  const peerContact =
    row.status === 'accepted' && !blocked
      ? getAuthorizedContact(db, viewerId, peerId)
      : null;

  return {
    id: row.id,
    post_id: row.post_id,
    post_type: row.post_type,
    post_title: row.post_title,
    post_category: row.post_category,
    post_general_area: row.post_general_area,
    post_photo_url: row.post_photo_url,
    post_sharing_type: row.post_sharing_type,
    post_return_date: row.post_return_date,
    post_status: row.post_status,
    post_current_cycle: row.post_current_cycle,
    post_owner_id: row.post_owner_id,
    owner_username: row.owner_username,
    requester_id: row.requester_id,
    requester_username: row.requester_username,
    cycle: row.cycle,
    kind: row.kind,
    note: row.note,
    status: row.status,
    handover_state: row.handover_state,
    chat_id: row.chat_id || null,
    is_blocked: blocked,
    peer_id: peerId,
    peer_contact: peerContact,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createRequestsRouter(db) {
  const router = express.Router();

  // Create a resource Request or need "I can help" Offer
  router.post('/requests', requireAuth, (req, res) => {
    const { post_id, note } = req.body || {};
    const postId = Number(post_id);
    if (!Number.isInteger(postId) || postId <= 0) {
      return res.status(400).json({ error: 'Valid post_id is required.' });
    }

    const post = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(postId);
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author_id === req.user.id) {
      return res
        .status(403)
        .json({ error: 'You cannot send a request or offer on your own post.' });
    }

    if (isBlockedBetween(db, req.user.id, post.author_id)) {
      return res
        .status(403)
        .json({ error: 'You cannot connect with this user because a block is active.' });
    }

    if (post.post_type === 'need' && post.status !== 'Open') {
      return res.status(400).json({ error: 'This need is already fulfilled.' });
    }

    if (post.post_type === 'resource' && !['Available', 'Requested'].includes(post.status)) {
      return res
        .status(400)
        .json({ error: 'This resource is currently not available for new requests.' });
    }

    const duplicate = db
      .prepare(
        `SELECT id FROM requests
         WHERE post_id = ? AND requester_id = ? AND cycle = ? AND status IN ('pending', 'accepted')`
      )
      .get(post.id, req.user.id, post.current_cycle);

    if (duplicate) {
      return res
        .status(409)
        .json({ error: 'You already have an active request or offer on this post.' });
    }

    const kind = post.post_type === 'resource' ? 'request' : 'offer';
    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 500) : '';

    let createdId;
    db.exec('BEGIN');
    try {
      const insertResult = db
        .prepare(
          `INSERT INTO requests (post_id, post_type, post_owner_id, requester_id, cycle, kind, note, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
        )
        .run(
          post.id,
          post.post_type,
          post.author_id,
          req.user.id,
          post.current_cycle,
          kind,
          cleanNote
        );
      createdId = Number(insertResult.lastInsertRowid);

      if (post.post_type === 'resource' && post.status === 'Available') {
        db.prepare(
          `UPDATE posts SET status = 'Requested', updated_at = datetime('now') WHERE id = ?`
        ).run(post.id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      const msg = err && err.message ? err.message : 'Unable to submit request.';
      return res.status(400).json({ error: msg });
    }

    const row = db
      .prepare(
        `SELECT r.*,
                p.title AS post_title, p.category AS post_category, p.general_area AS post_general_area,
                p.photo_url AS post_photo_url, p.sharing_type AS post_sharing_type,
                p.return_date AS post_return_date, p.status AS post_status, p.current_cycle AS post_current_cycle,
                owner.username AS owner_username, req_u.username AS requester_username,
                c.id AS chat_id
         FROM requests r
         JOIN posts p ON p.id = r.post_id
         JOIN users owner ON owner.id = r.post_owner_id
         JOIN users req_u ON req_u.id = r.requester_id
         LEFT JOIN chats c ON c.request_id = r.id
         WHERE r.id = ?`
      )
      .get(createdId);

    return res.status(201).json({ request: enrichRequestRow(row, req.user.id, db) });
  });

  // List sent & received requests for signed-in user
  router.get('/requests', requireAuth, (req, res) => {
    const baseQuery = `
      SELECT r.*,
             p.title AS post_title, p.category AS post_category, p.general_area AS post_general_area,
             p.photo_url AS post_photo_url, p.sharing_type AS post_sharing_type,
             p.return_date AS post_return_date, p.status AS post_status, p.current_cycle AS post_current_cycle,
             owner.username AS owner_username, req_u.username AS requester_username,
             c.id AS chat_id
      FROM requests r
      JOIN posts p ON p.id = r.post_id
      JOIN users owner ON owner.id = r.post_owner_id
      JOIN users req_u ON req_u.id = r.requester_id
      LEFT JOIN chats c ON c.request_id = r.id
    `;

    const sentRows = db
      .prepare(`${baseQuery} WHERE r.requester_id = ? ORDER BY r.id DESC`)
      .all(req.user.id);

    const receivedRows = db
      .prepare(`${baseQuery} WHERE r.post_owner_id = ? ORDER BY r.id DESC`)
      .all(req.user.id);

    return res.json({
      sent: sentRows.map((r) => enrichRequestRow(r, req.user.id, db)),
      received: receivedRows.map((r) => enrichRequestRow(r, req.user.id, db)),
    });
  });

  // Accept an incoming request or offer (post owner only)
  router.post('/requests/:id/accept', requireAuth, (req, res) => {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({ error: 'Invalid request ID.' });
    }

    const requestRow = db.prepare(`SELECT * FROM requests WHERE id = ?`).get(requestId);
    if (!requestRow) {
      return res.status(404).json({ error: 'Request not found.' });
    }
    if (requestRow.post_owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the post owner can accept this request.' });
    }
    if (requestRow.status !== 'pending') {
      return res.status(400).json({ error: `This request is already ${requestRow.status}.` });
    }
    if (isBlockedBetween(db, req.user.id, requestRow.requester_id)) {
      return res
        .status(403)
        .json({ error: 'Cannot accept this request because a block exists between you.' });
    }

    const post = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(requestRow.post_id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    if (post.post_type === 'resource' && !['Available', 'Requested'].includes(post.status)) {
      return res
        .status(409)
        .json({ error: 'Only one person can be accepted for each handover.' });
    }
    if (post.post_type === 'need' && post.status !== 'Open') {
      return res.status(409).json({ error: 'This need has already been fulfilled.' });
    }

    let chatId;
    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE requests SET status = 'accepted', updated_at = datetime('now') WHERE id = ?`
      ).run(requestId);

      if (post.post_type === 'resource') {
        // Reject any competing pending requests in the same handover cycle
        db.prepare(
          `UPDATE requests
           SET status = 'rejected', updated_at = datetime('now')
           WHERE post_id = ? AND cycle = ? AND id != ? AND status = 'pending'`
        ).run(post.id, requestRow.cycle, requestId);

        db.prepare(
          `UPDATE posts SET status = 'Accepted', updated_at = datetime('now') WHERE id = ?`
        ).run(post.id);
      }

      const chatInsert = db
        .prepare(
          `INSERT INTO chats (request_id, user_a_id, user_b_id) VALUES (?, ?, ?)`
        )
        .run(requestId, requestRow.post_owner_id, requestRow.requester_id);
      chatId = Number(chatInsert.lastInsertRowid);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      const msg = err && err.message ? err.message : 'Unable to accept request.';
      return res.status(409).json({ error: msg });
    }

    const updated = db
      .prepare(
        `SELECT r.*,
                p.title AS post_title, p.category AS post_category, p.general_area AS post_general_area,
                p.photo_url AS post_photo_url, p.sharing_type AS post_sharing_type,
                p.return_date AS post_return_date, p.status AS post_status, p.current_cycle AS post_current_cycle,
                owner.username AS owner_username, req_u.username AS requester_username,
                c.id AS chat_id
         FROM requests r
         JOIN posts p ON p.id = r.post_id
         JOIN users owner ON owner.id = r.post_owner_id
         JOIN users req_u ON req_u.id = r.requester_id
         LEFT JOIN chats c ON c.request_id = r.id
         WHERE r.id = ?`
      )
      .get(requestId);

    return res.json({ request: enrichRequestRow(updated, req.user.id, db), chat_id: chatId });
  });

  // Reject an incoming request or offer (post owner only)
  router.post('/requests/:id/reject', requireAuth, (req, res) => {
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({ error: 'Invalid request ID.' });
    }

    const requestRow = db.prepare(`SELECT * FROM requests WHERE id = ?`).get(requestId);
    if (!requestRow) {
      return res.status(404).json({ error: 'Request not found.' });
    }
    if (requestRow.post_owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the post owner can reject this request.' });
    }
    if (requestRow.status !== 'pending') {
      return res.status(400).json({ error: `This request is already ${requestRow.status}.` });
    }

    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE requests SET status = 'rejected', updated_at = datetime('now') WHERE id = ?`
      ).run(requestId);

      if (requestRow.post_type === 'resource') {
        const remaining = db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM requests
             WHERE post_id = ? AND cycle = ? AND status IN ('pending', 'accepted')`
          )
          .get(requestRow.post_id, requestRow.cycle);

        if (remaining && remaining.cnt === 0) {
          db.prepare(
            `UPDATE posts
             SET status = 'Available', updated_at = datetime('now')
             WHERE id = ? AND status = 'Requested'`
          ).run(requestRow.post_id);
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db
      .prepare(
        `SELECT r.*,
                p.title AS post_title, p.category AS post_category, p.general_area AS post_general_area,
                p.photo_url AS post_photo_url, p.sharing_type AS post_sharing_type,
                p.return_date AS post_return_date, p.status AS post_status, p.current_cycle AS post_current_cycle,
                owner.username AS owner_username, req_u.username AS requester_username,
                c.id AS chat_id
         FROM requests r
         JOIN posts p ON p.id = r.post_id
         JOIN users owner ON owner.id = r.post_owner_id
         JOIN users req_u ON req_u.id = r.requester_id
         LEFT JOIN chats c ON c.request_id = r.id
         WHERE r.id = ?`
      )
      .get(requestId);

    return res.json({ request: enrichRequestRow(updated, req.user.id, db) });
  });

  return router;
}
