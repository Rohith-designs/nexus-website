import express from 'express';
import { requireAuth } from '../middleware/auth.js';

export function createSafetyRouter(db) {
  const router = express.Router();

  // List users currently blocked by the signed-in user
  router.get('/safety/blocks', requireAuth, (req, res) => {
    const blocks = db
      .prepare(
        `SELECT b.blocked_id AS user_id, u.username, b.created_at
         FROM blocks b
         JOIN users u ON u.id = b.blocked_id
         WHERE b.blocker_id = ?
         ORDER BY b.created_at DESC`
      )
      .all(req.user.id);
    return res.json({ blocks });
  });

  // Block a user
  router.post('/safety/block', requireAuth, (req, res) => {
    const targetId = Number(req.body?.user_id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Valid user_id is required.' });
    }
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'You cannot block yourself.' });
    }

    const target = db.prepare(`SELECT id, username FROM users WHERE id = ?`).get(targetId);
    if (!target) {
      return res.status(404).json({ error: 'User not found.' });
    }

    db.prepare(`INSERT OR IGNORE INTO blocks (blocker_id, blocked_id) VALUES (?, ?)`).run(
      req.user.id,
      targetId
    );

    return res.status(201).json({
      blocked: true,
      user: { id: target.id, username: target.username },
    });
  });

  // Unblock a user
  router.delete('/safety/block/:userId', requireAuth, (req, res) => {
    const targetId = Number(req.params.userId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    db.prepare(`DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?`).run(
      req.user.id,
      targetId
    );
    return res.json({ blocked: false });
  });

  // Submit a private report with a reason
  router.post('/safety/report', requireAuth, (req, res) => {
    const { reported_user_id, reason, details, post_id, request_id } = req.body || {};
    const targetId = Number(reported_user_id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Valid reported_user_id is required.' });
    }
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'You cannot report yourself.' });
    }

    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    if (!cleanReason) {
      return res.status(400).json({ error: 'Please provide a reason for your report.' });
    }

    const target = db.prepare(`SELECT id FROM users WHERE id = ?`).get(targetId);
    if (!target) {
      return res.status(404).json({ error: 'Reported user not found.' });
    }

    const cleanDetails = typeof details === 'string' ? details.trim().slice(0, 1000) : '';
    const validPostId = Number.isInteger(Number(post_id)) && Number(post_id) > 0 ? Number(post_id) : null;
    const validReqId =
      Number.isInteger(Number(request_id)) && Number(request_id) > 0 ? Number(request_id) : null;

    const result = db
      .prepare(
        `INSERT INTO reports (reporter_id, reported_user_id, post_id, request_id, reason, details)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(req.user.id, targetId, validPostId, validReqId, cleanReason.slice(0, 200), cleanDetails);

    return res.status(201).json({
      report: {
        id: Number(result.lastInsertRowid),
        reported_user_id: targetId,
        reason: cleanReason.slice(0, 200),
        created_at: new Date().toISOString(),
      },
    });
  });

  // Strictly private: a user can ONLY view reports they submitted themselves
  router.get('/safety/reports/mine', requireAuth, (req, res) => {
    const reports = db
      .prepare(
        `SELECT r.id, r.reported_user_id, u.username AS reported_username,
                r.post_id, r.request_id, r.reason, r.details, r.created_at
         FROM reports r
         JOIN users u ON u.id = r.reported_user_id
         WHERE r.reporter_id = ?
         ORDER BY r.id DESC`
      )
      .all(req.user.id);
    return res.json({ reports });
  });

  return router;
}
