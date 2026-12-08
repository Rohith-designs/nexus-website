import express from 'express';
import {
  clearSessionCookie,
  createSession,
  hashPassword,
  isValidEmail,
  setSessionCookie,
  validatePassword,
  validateUsername,
  verifyPassword,
} from '../middleware/auth.js';

export function createAuthRouter(db) {
  const router = express.Router();

  router.post('/register', (req, res) => {
    const { username, email, password } = req.body || {};
    const cleanUsername = typeof username === 'string' ? username.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!validateUsername(cleanUsername)) {
      return res.status(400).json({
        error: 'Username must be 2–32 characters (letters, numbers, spaces, dots, hyphens, or underscores).',
      });
    }
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!validatePassword(password)) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const existingEmail = db
      .prepare(`SELECT id FROM users WHERE email = ?`)
      .get(cleanEmail);
    if (existingEmail) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const existingUsername = db
      .prepare(`SELECT id FROM users WHERE username = ?`)
      .get(cleanUsername);
    if (existingUsername) {
      return res.status(409).json({ error: 'This username is already taken.' });
    }

    const passwordHash = hashPassword(password);
    const result = db
      .prepare(
        `INSERT INTO users (username, email, password_hash, name) VALUES (?, ?, ?, ?)`
      )
      .run(cleanUsername, cleanEmail, passwordHash, cleanUsername);

    const userId = Number(result.lastInsertRowid);
    const { token } = createSession(db, userId);
    setSessionCookie(res, token);

    const user = db
      .prepare(`SELECT id, username, email, name, phone, full_address FROM users WHERE id = ?`)
      .get(userId);

    return res.status(201).json({ user, token });
  });

  router.post('/login', (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({ error: 'Please enter your password.' });
    }

    const row = db
      .prepare(
        `SELECT id, username, email, password_hash, name, phone, full_address
         FROM users WHERE email = ?`
      )
      .get(cleanEmail);

    if (!row || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }

    const { token } = createSession(db, row.id);
    setSessionCookie(res, token);

    return res.json({
      user: {
        id: row.id,
        username: row.username,
        email: row.email,
        name: row.name,
        phone: row.phone,
        full_address: row.full_address,
      },
      token,
    });
  });

  router.post('/logout', (req, res) => {
    if (req.sessionToken) {
      db.prepare(`DELETE FROM sessions WHERE token = ?`).run(req.sessionToken);
    }
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    return res.json({ user: req.user || null });
  });

  return router;
}
