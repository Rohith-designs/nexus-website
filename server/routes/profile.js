import express from 'express';
import { getAuthorizedContact } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

export function createProfileRouter(db) {
  const router = express.Router();

  router.get('/profile', requireAuth, (req, res) => {
    return res.json({ user: req.user });
  });

  router.put('/profile', requireAuth, (req, res) => {
    const { name, phone, full_address } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
    const cleanAddress = typeof full_address === 'string' ? full_address.trim() : '';

    if (cleanName.length > 80) {
      return res.status(400).json({ error: 'Name must be 80 characters or fewer.' });
    }
    if (cleanPhone.length > 32) {
      return res.status(400).json({ error: 'Phone number must be 32 characters or fewer.' });
    }
    if (cleanAddress.length > 240) {
      return res.status(400).json({ error: 'Full address must be 240 characters or fewer.' });
    }

    db.prepare(
      `UPDATE users SET name = ?, phone = ?, full_address = ? WHERE id = ?`
    ).run(cleanName, cleanPhone, cleanAddress, req.user.id);

    const updated = db
      .prepare(`SELECT id, username, email, name, phone, full_address FROM users WHERE id = ?`)
      .get(req.user.id);

    return res.json({ user: updated });
  });

  // DB-gated contact endpoint: queries authorized_contact_details view directly
  router.get('/users/:id/contact', requireAuth, (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }

    const contact = getAuthorizedContact(db, req.user.id, targetId);
    if (!contact) {
      return res.status(403).json({
        error:
          'Contact details remain private until a request or offer is accepted and neither person has blocked the other.',
      });
    }

    return res.json({ contact });
  });

  return router;
}
