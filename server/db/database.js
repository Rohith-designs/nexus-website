import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Initialize and migrate the SQLite database with schema, views, indexes,
 * and database-level triggers enforcing exchange & privacy permissions.
 */
export function createDatabase(dbPath) {
  const resolvedPath =
    dbPath || process.env.NEXUS_DB_PATH || path.join(__dirname, '../../data/nexus.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      full_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_type TEXT NOT NULL CHECK (post_type IN ('need', 'resource')),
      title TEXT NOT NULL CHECK (length(trim(title)) > 0),
      category TEXT NOT NULL CHECK (length(trim(category)) > 0),
      description TEXT NOT NULL CHECK (length(trim(description)) > 0),
      general_area TEXT NOT NULL CHECK (length(trim(general_area)) > 0),
      photo_url TEXT,
      sharing_type TEXT CHECK (
        (post_type = 'need' AND sharing_type IS NULL) OR
        (post_type = 'resource' AND sharing_type IN ('Donate', 'Lend', 'Exchange'))
      ),
      return_date TEXT,
      status TEXT NOT NULL CHECK (
        (post_type = 'need' AND status IN ('Open', 'Fulfilled')) OR
        (post_type = 'resource' AND status IN ('Available', 'Requested', 'Accepted', 'Given'))
      ),
      current_cycle INTEGER NOT NULL DEFAULT 1 CHECK (current_cycle >= 1),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (
        sharing_type IS NULL OR
        sharing_type != 'Lend' OR
        (return_date IS NOT NULL AND length(trim(return_date)) > 0)
      )
    );

    CREATE TABLE IF NOT EXISTS saved_posts (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, post_id)
    );

    CREATE TABLE IF NOT EXISTS blocks (
      blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (blocker_id, blocked_id),
      CHECK (blocker_id != blocked_id)
    );

    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      post_type TEXT NOT NULL CHECK (post_type IN ('need', 'resource')),
      post_owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      cycle INTEGER NOT NULL DEFAULT 1,
      kind TEXT NOT NULL CHECK (kind IN ('request', 'offer')),
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
      handover_state TEXT NOT NULL DEFAULT 'none' CHECK (handover_state IN ('none', 'given', 'returned')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (requester_id != post_owner_id)
    );

    CREATE TABLE IF NOT EXISTS chats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL UNIQUE REFERENCES requests(id) ON DELETE CASCADE,
      user_a_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_b_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL CHECK (length(trim(body)) > 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reported_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_id INTEGER REFERENCES posts(id) ON DELETE SET NULL,
      request_id INTEGER REFERENCES requests(id) ON DELETE SET NULL,
      reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (reporter_id != reported_user_id)
    );

    -- Prevent duplicate active (pending or accepted) requests/offers by the same user in a cycle
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_request
      ON requests(post_id, requester_id, cycle)
      WHERE status IN ('pending', 'accepted');

    -- Enforce at most one accepted person per resource handover cycle at the DB level
    CREATE UNIQUE INDEX IF NOT EXISTS idx_one_accepted_resource_handover
      ON requests(post_id, cycle)
      WHERE post_type = 'resource' AND status = 'accepted';

    CREATE INDEX IF NOT EXISTS idx_posts_type_status ON posts(post_type, status);
    CREATE INDEX IF NOT EXISTS idx_requests_owner ON requests(post_owner_id, status);
    CREATE INDEX IF NOT EXISTS idx_requests_requester ON requests(requester_id, status);
    CREATE INDEX IF NOT EXISTS idx_messages_chat ON messages(chat_id, id);

    -- Public view intentionally excludes email, phone, and full_address
    CREATE VIEW IF NOT EXISTS public_posts_view AS
    SELECT
      p.id,
      p.author_id,
      u.username AS author_username,
      p.post_type,
      p.title,
      p.category,
      p.description,
      p.general_area,
      p.photo_url,
      p.sharing_type,
      p.return_date,
      p.status,
      p.current_cycle,
      p.created_at,
      p.updated_at
    FROM posts p
    JOIN users u ON u.id = p.author_id;

    -- DB-level contact authorization: only self, or accepted request with no mutual block
    CREATE VIEW IF NOT EXISTS authorized_contact_pairs AS
    SELECT id AS viewer_id, id AS target_id FROM users
    UNION
    SELECT r.post_owner_id AS viewer_id, r.requester_id AS target_id
    FROM requests r
    WHERE r.status = 'accepted'
      AND NOT EXISTS (
        SELECT 1 FROM blocks b
        WHERE (b.blocker_id = r.post_owner_id AND b.blocked_id = r.requester_id)
           OR (b.blocker_id = r.requester_id AND b.blocked_id = r.post_owner_id)
      )
    UNION
    SELECT r.requester_id AS viewer_id, r.post_owner_id AS target_id
    FROM requests r
    WHERE r.status = 'accepted'
      AND NOT EXISTS (
        SELECT 1 FROM blocks b
        WHERE (b.blocker_id = r.post_owner_id AND b.blocked_id = r.requester_id)
           OR (b.blocker_id = r.requester_id AND b.blocked_id = r.post_owner_id)
      );

    CREATE VIEW IF NOT EXISTS authorized_contact_details AS
    SELECT
      acp.viewer_id,
      acp.target_id,
      u.username,
      u.name,
      u.phone,
      u.full_address
    FROM authorized_contact_pairs acp
    JOIN users u ON u.id = acp.target_id;

    -- Trigger: enforce request creation invariants in SQLite
    CREATE TRIGGER IF NOT EXISTS trg_requests_before_insert
    BEFORE INSERT ON requests
    BEGIN
      SELECT CASE
        WHEN NOT EXISTS (SELECT 1 FROM posts WHERE id = NEW.post_id)
          THEN RAISE(ABORT, 'Post not found')
        WHEN NEW.post_owner_id != (SELECT author_id FROM posts WHERE id = NEW.post_id)
          THEN RAISE(ABORT, 'Invalid post owner')
        WHEN NEW.post_type != (SELECT post_type FROM posts WHERE id = NEW.post_id)
          THEN RAISE(ABORT, 'Post type mismatch')
        WHEN NEW.requester_id = NEW.post_owner_id
          THEN RAISE(ABORT, 'Cannot request your own post')
        WHEN EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = NEW.requester_id AND b.blocked_id = NEW.post_owner_id)
             OR (b.blocker_id = NEW.post_owner_id AND b.blocked_id = NEW.requester_id)
        )
          THEN RAISE(ABORT, 'Action blocked between users')
        WHEN NEW.post_type = 'need' AND (SELECT status FROM posts WHERE id = NEW.post_id) != 'Open'
          THEN RAISE(ABORT, 'Need is not open')
        WHEN NEW.post_type = 'resource' AND (SELECT status FROM posts WHERE id = NEW.post_id) NOT IN ('Available', 'Requested')
          THEN RAISE(ABORT, 'Resource is not available for requests')
      END;
    END;

    -- Trigger: enforce request acceptance invariants in SQLite
    CREATE TRIGGER IF NOT EXISTS trg_requests_before_update
    BEFORE UPDATE ON requests
    BEGIN
      SELECT CASE
        WHEN OLD.status = 'accepted' AND NEW.status != 'accepted'
          THEN RAISE(ABORT, 'Accepted request status cannot be reverted')
        WHEN NEW.status = 'accepted' AND OLD.status = 'pending' AND EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = NEW.requester_id AND b.blocked_id = NEW.post_owner_id)
             OR (b.blocker_id = NEW.post_owner_id AND b.blocked_id = NEW.requester_id)
        )
          THEN RAISE(ABORT, 'Cannot accept request when a block exists')
        WHEN NEW.status = 'accepted' AND OLD.status = 'pending' AND NEW.post_type = 'resource'
          AND (SELECT status FROM posts WHERE id = NEW.post_id) NOT IN ('Available', 'Requested')
          THEN RAISE(ABORT, 'Resource is no longer available for acceptance')
        WHEN NEW.status = 'accepted' AND OLD.status = 'pending' AND NEW.post_type = 'need'
          AND (SELECT status FROM posts WHERE id = NEW.post_id) != 'Open'
          THEN RAISE(ABORT, 'Need is already fulfilled')
      END;
    END;

    -- Trigger: enforce private chat message permissions in SQLite
    CREATE TRIGGER IF NOT EXISTS trg_messages_before_insert
    BEFORE INSERT ON messages
    BEGIN
      SELECT CASE
        WHEN NOT EXISTS (
          SELECT 1 FROM chats c
          JOIN requests r ON r.id = c.request_id
          WHERE c.id = NEW.chat_id
            AND r.status = 'accepted'
            AND (c.user_a_id = NEW.sender_id OR c.user_b_id = NEW.sender_id)
        )
          THEN RAISE(ABORT, 'Only accepted chat participants can send messages')
        WHEN EXISTS (
          SELECT 1 FROM chats c
          JOIN blocks b ON (
            (b.blocker_id = c.user_a_id AND b.blocked_id = c.user_b_id) OR
            (b.blocker_id = c.user_b_id AND b.blocked_id = c.user_a_id)
          )
          WHERE c.id = NEW.chat_id
        )
          THEN RAISE(ABORT, 'Messaging is disabled because one user blocked the other')
      END;
    END;
  `);

  return db;
}

/**
 * Helper to check if a block exists in either direction between two users.
 */
export function isBlockedBetween(db, userA, userB) {
  if (!userA || !userB) return false;
  const row = db
    .prepare(
      `SELECT 1 AS blocked FROM blocks
       WHERE (blocker_id = ? AND blocked_id = ?)
          OR (blocker_id = ? AND blocked_id = ?)
       LIMIT 1`
    )
    .get(userA, userB, userB, userA);
  return Boolean(row);
}

/**
 * Helper to read authorized contact details exclusively through the DB view.
 */
export function getAuthorizedContact(db, viewerId, targetId) {
  if (!viewerId || !targetId) return null;
  const row = db
    .prepare(
      `SELECT target_id AS id, username, name, phone, full_address
       FROM authorized_contact_details
       WHERE viewer_id = ? AND target_id = ?`
    )
    .get(viewerId, targetId);
  return row || null;
}
