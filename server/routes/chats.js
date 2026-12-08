import express from 'express';
import { getAuthorizedContact, isBlockedBetween } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

export function createChatsRouter(db) {
  const router = express.Router();

  // Read private chat + messages + DB-gated peer contact details
  router.get('/chats/:id', requireAuth, (req, res) => {
    const chatId = Number(req.params.id);
    if (!Number.isInteger(chatId) || chatId <= 0) {
      return res.status(400).json({ error: 'Invalid chat ID.' });
    }

    const chat = db
      .prepare(
        `SELECT c.*, r.post_id, r.status AS request_status, r.kind, r.handover_state,
                p.title AS post_title, p.post_type, p.status AS post_status,
                p.sharing_type, p.return_date, p.general_area,
                ua.username AS user_a_username, ub.username AS user_b_username
         FROM chats c
         JOIN requests r ON r.id = c.request_id
         JOIN posts p ON p.id = r.post_id
         JOIN users ua ON ua.id = c.user_a_id
         JOIN users ub ON ub.id = c.user_b_id
         WHERE c.id = ?`
      )
      .get(chatId);

    if (!chat) {
      return res.status(404).json({ error: 'Chat not found.' });
    }

    if (chat.user_a_id !== req.user.id && chat.user_b_id !== req.user.id) {
      return res
        .status(403)
        .json({ error: 'Only the two accepted participants can view this private chat.' });
    }

    const peerId = chat.user_a_id === req.user.id ? chat.user_b_id : chat.user_a_id;
    const peerUsername =
      chat.user_a_id === req.user.id ? chat.user_b_username : chat.user_a_username;

    const blockedByMe = Boolean(
      db
        .prepare(`SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?`)
        .get(req.user.id, peerId)
    );
    const blockedByPeer = Boolean(
      db
        .prepare(`SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?`)
        .get(peerId, req.user.id)
    );
    const blocked = blockedByMe || blockedByPeer;

    // Contact details strictly fetched via DB view; null if blocked
    const peerContact = blocked ? null : getAuthorizedContact(db, req.user.id, peerId);

    const messages = db
      .prepare(
        `SELECT m.id, m.chat_id, m.sender_id, u.username AS sender_username, m.body, m.created_at
         FROM messages m
         JOIN users u ON u.id = m.sender_id
         WHERE m.chat_id = ?
         ORDER BY m.id ASC`
      )
      .all(chatId);

    return res.json({
      chat: {
        id: chat.id,
        request_id: chat.request_id,
        post_id: chat.post_id,
        post_title: chat.post_title,
        post_type: chat.post_type,
        post_status: chat.post_status,
        sharing_type: chat.sharing_type,
        return_date: chat.return_date,
        general_area: chat.general_area,
        kind: chat.kind,
        handover_state: chat.handover_state,
        peer_id: peerId,
        peer_username: peerUsername,
        peer_contact: peerContact,
        blocked,
        blocked_by_me: blockedByMe,
        blocked_by_peer: blockedByPeer,
        can_message: !blocked && chat.request_status === 'accepted',
      },
      messages,
    });
  });

  // Send a message in a private chat
  router.post('/chats/:id/messages', requireAuth, (req, res) => {
    const chatId = Number(req.params.id);
    if (!Number.isInteger(chatId) || chatId <= 0) {
      return res.status(400).json({ error: 'Invalid chat ID.' });
    }

    const chat = db
      .prepare(
        `SELECT c.*, r.status AS request_status
         FROM chats c
         JOIN requests r ON r.id = c.request_id
         WHERE c.id = ?`
      )
      .get(chatId);

    if (!chat) {
      return res.status(404).json({ error: 'Chat not found.' });
    }

    if (chat.user_a_id !== req.user.id && chat.user_b_id !== req.user.id) {
      return res
        .status(403)
        .json({ error: 'Only the two accepted participants can send messages here.' });
    }

    if (isBlockedBetween(db, chat.user_a_id, chat.user_b_id)) {
      return res
        .status(403)
        .json({ error: 'Messaging is disabled because one of you has blocked the other.' });
    }

    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (!body) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }
    if (body.length > 1000) {
      return res.status(400).json({ error: 'Message must be 1000 characters or fewer.' });
    }

    let msgId;
    try {
      const result = db
        .prepare(`INSERT INTO messages (chat_id, sender_id, body) VALUES (?, ?, ?)`)
        .run(chatId, req.user.id, body);
      msgId = Number(result.lastInsertRowid);
    } catch (err) {
      return res.status(403).json({ error: err.message || 'Unable to send message.' });
    }

    const message = db
      .prepare(
        `SELECT m.id, m.chat_id, m.sender_id, u.username AS sender_username, m.body, m.created_at
         FROM messages m
         JOIN users u ON u.id = m.sender_id
         WHERE m.id = ?`
      )
      .get(msgId);

    return res.status(201).json({ message });
  });

  return router;
}
