import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createDatabase } from './database.js';
import { hashPassword } from '../middleware/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

function createSampleSvg(title, subtitle, bg, accent) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
  <rect width="640" height="400" fill="${bg}" />
  <rect x="36" y="36" width="568" height="328" rx="22" fill="#ffffff" stroke="${accent}" stroke-width="4" />
  <circle cx="120" cy="140" r="46" fill="${accent}" opacity="0.18" />
  <circle cx="120" cy="140" r="24" fill="${accent}" />
  <text x="190" y="132" font-family="Segoe UI, Arial, sans-serif" font-size="30" font-weight="700" fill="#1b221e">${title}</text>
  <text x="190" y="172" font-family="Segoe UI, Arial, sans-serif" font-size="20" fill="#55615a">${subtitle}</text>
  <rect x="74" y="238" width="492" height="72" rx="14" fill="${bg}" />
  <text x="98" y="282" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="600" fill="${accent}">Nexus Community Exchange • Sample Photo</text>
</svg>`;
}

export function seedDatabase(db, uploadsDir = path.join(rootDir, 'uploads'), options = {}) {
  const { forceWhenPostsEmpty = false } = options;
  const existingUsers = db.prepare(`SELECT COUNT(*) AS count FROM users`).get();
  const existingPosts = db.prepare(`SELECT COUNT(*) AS count FROM posts`).get();
  if (existingPosts.count > 0 || (!forceWhenPostsEmpty && existingUsers.count > 0)) {
    return { seeded: false, reason: 'Database already contains data.' };
  }

  fs.mkdirSync(uploadsDir, { recursive: true });

  const photos = [
    {
      filename: 'sample-book-design.svg',
      svg: createSampleSvg('Design of Everyday Things', 'Paperback • Great Condition', '#eef5f1', '#1b5e4a'),
    },
    {
      filename: 'sample-laptop-thinkpad.svg',
      svg: createSampleSvg('ThinkPad T480 Laptop', '16GB RAM • Charger Included', '#fdf2e9', '#d97736'),
    },
    {
      filename: 'sample-drill-kit.svg',
      svg: createSampleSvg('Cordless Drill & Bit Set', '18V Battery • Carrying Case', '#f3efe6', '#8a5a18'),
    },
    {
      filename: 'sample-code-books.svg',
      svg: createSampleSvg('Clean Code Book Bundle', '2 Software Engineering Classics', '#eef5f1', '#1b5e4a'),
    },
    {
      filename: 'sample-desk-lamp.svg',
      svg: createSampleSvg('Wooden Study Desk Lamp', 'Warm LED Bulb Included', '#fdf2e9', '#d97736'),
    },
    {
      filename: 'sample-calculator.svg',
      svg: createSampleSvg('Graphing Calculator TI-84', 'Working Batteries • Cover', '#eef3f8', '#2a5a8a'),
    },
  ];

  for (const p of photos) {
    fs.writeFileSync(path.join(uploadsDir, p.filename), p.svg, 'utf8');
  }

  db.exec('BEGIN');
  try {
    const passwordHash = hashPassword('password123');

  const insertUser = db.prepare(
    `INSERT OR IGNORE INTO users (username, email, password_hash, name, phone, full_address)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const findUserIdByEmail = db.prepare(`SELECT id FROM users WHERE email = ?`);

  function ensureUser(username, email, name, phone, fullAddress) {
    insertUser.run(username, email, passwordHash, name, phone, fullAddress);
    return Number(findUserIdByEmail.get(email).id);
  }

  const mayaId = ensureUser(
    'maya_k',
    'maya@nexus.local',
    'Maya Krishnan',
    '+1-555-0142',
    '18 Cedar Lane, Apt 4A, Indiranagar'
  );
  const liamId = ensureUser(
    'liam_chen',
    'liam@nexus.local',
    'Liam Chen',
    '+1-555-0188',
    '210 Oakridge Blvd, Northside'
  );
  const priyaId = ensureUser(
    'priya_s',
    'priya@nexus.local',
    'Priya Sharma',
    '+1-555-0164',
    '55 Market Street, Unit 12, Downtown'
  );
  const danielId = ensureUser(
    'daniel_r',
    'daniel@nexus.local',
    'Daniel Brooks',
    '+1-555-0195',
    '904 Elm Court, South End'
  );

  const insertPost = db.prepare(
    `INSERT INTO posts
     (author_id, post_type, title, category, description, general_area, photo_url, sharing_type, return_date, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  // Resources (all start Available; lifecycle transitions applied below)
  const bookDesignId = Number(
    insertPost.run(
      mayaId,
      'resource',
      'The Design of Everyday Things (Paperback)',
      'Books',
      'Clean copy with no highlights. Happy to lend to anyone studying design or product.',
      'Indiranagar',
      '/uploads/sample-book-design.svg',
      'Lend',
      '2026-12-28',
      'Available'
    ).lastInsertRowid
  );

  const laptopId = Number(
    insertPost.run(
      liamId,
      'resource',
      'ThinkPad T480 Laptop (16GB RAM)',
      'Electronics & Laptops',
      'Spare work laptop in great shape, freshly reset with charger. Ideal for classes or projects.',
      'Northside',
      '/uploads/sample-laptop-thinkpad.svg',
      'Lend',
      '2027-01-15',
      'Available'
    ).lastInsertRowid
  );

  const drillId = Number(
    insertPost.run(
      priyaId,
      'resource',
      'Cordless Drill & Bit Set',
      'Tools & Hardware',
      '18V cordless drill with charged battery and wood/masonry bits for weekend home repairs.',
      'Downtown',
      '/uploads/sample-drill-kit.svg',
      'Lend',
      '2026-12-20',
      'Available'
    ).lastInsertRowid
  );

  const codeBooksId = Number(
    insertPost.run(
      mayaId,
      'resource',
      'Clean Code & Refactoring Book Bundle',
      'Books',
      'Two classic software engineering books I have finished reading and want to pass along.',
      'Indiranagar',
      '/uploads/sample-code-books.svg',
      'Donate',
      null,
      'Available'
    ).lastInsertRowid
  );

  const lampId = Number(
    insertPost.run(
      danielId,
      'resource',
      'Wooden Study Desk Lamp',
      'Home & Kitchen',
      'Adjustable wooden desk lamp with a warm LED bulb. Free to whoever can pick it up.',
      'South End',
      '/uploads/sample-desk-lamp.svg',
      'Donate',
      null,
      'Available'
    ).lastInsertRowid
  );

  const calcId = Number(
    insertPost.run(
      liamId,
      'resource',
      'Graphing Calculator (TI-84 Plus)',
      'Education',
      'Works great for calculus or statistics. Open to exchanging for fiction novels or board games.',
      'Northside',
      '/uploads/sample-calculator.svg',
      'Exchange',
      null,
      'Available'
    ).lastInsertRowid
  );

  // Needs (all start Open; Fulfilled applied after offer acceptance)
  const needLaptopId = Number(
    insertPost.run(
      priyaId,
      'need',
      'Need a spare laptop for 2-week coding bootcamp',
      'Electronics & Laptops',
      'My personal laptop is in the repair shop. Looking to borrow a working laptop for two weeks.',
      'Downtown',
      null,
      null,
      null,
      'Open'
    ).lastInsertRowid
  );

  const needPythonId = Number(
    insertPost.run(
      danielId,
      'need',
      'Looking for introductory Python & data science books',
      'Books',
      'Starting self-study this month and would love to borrow or receive beginner-friendly books.',
      'South End',
      null,
      null,
      null,
      'Open'
    ).lastInsertRowid
  );

  const needPumpId = Number(
    insertPost.run(
      mayaId,
      'need',
      'Need a bike floor pump for the weekend',
      'Tools & Hardware',
      'Just need to top up two tires before a Sunday neighborhood ride.',
      'Indiranagar',
      null,
      null,
      null,
      'Open'
    ).lastInsertRowid
  );

  const needChairId = Number(
    insertPost.run(
      liamId,
      'need',
      'Looking for a sturdy study chair for exam prep',
      'Home & Kitchen',
      'Studying for licensing exams this month and my current stool hurts my back.',
      'Northside',
      null,
      null,
      null,
      'Open'
    ).lastInsertRowid
  );

  // Requests & Offers (follow real lifecycle transitions enforced by DB triggers)
  const insertPendingReq = db.prepare(
    `INSERT INTO requests
     (post_id, post_type, post_owner_id, requester_id, cycle, kind, note, status, handover_state)
     VALUES (?, ?, ?, ?, 1, ?, ?, 'pending', 'none')`
  );

  // 1. Pending request from Priya on Liam's ThinkPad -> status becomes Requested
  insertPendingReq.run(
    laptopId,
    'resource',
    liamId,
    priyaId,
    'request',
    'Hi Liam! My laptop is in repair—could I borrow your ThinkPad for my bootcamp?'
  );
  db.prepare(`UPDATE posts SET status = 'Requested' WHERE id = ?`).run(laptopId);

  // 2. Accepted & Given loan on Priya's Drill to Daniel + Chat
  const drillReqId = Number(
    insertPendingReq.run(
      drillId,
      'resource',
      priyaId,
      danielId,
      'request',
      'Need to hang two shelves this afternoon—can return by Dec 20.'
    ).lastInsertRowid
  );
  db.prepare(`UPDATE requests SET status = 'accepted', handover_state = 'given' WHERE id = ?`).run(
    drillReqId
  );
  db.prepare(`UPDATE posts SET status = 'Given' WHERE id = ?`).run(drillId);
  const drillChatId = Number(
    db
      .prepare(`INSERT INTO chats (request_id, user_a_id, user_b_id) VALUES (?, ?, ?)`)
      .run(drillReqId, priyaId, danielId).lastInsertRowid
  );
  db.prepare(`INSERT INTO messages (chat_id, sender_id, body) VALUES (?, ?, ?)`).run(
    drillChatId,
    priyaId,
    'Hi Daniel! Happy to lend the drill. Feel free to pick it up after 5 PM.'
  );
  db.prepare(`INSERT INTO messages (chat_id, sender_id, body) VALUES (?, ?, ?)`).run(
    drillChatId,
    danielId,
    'Thank you Priya! Picked it up—will have it back by Dec 20.'
  );

  // 3. Accepted exchange on Liam's Calculator with Maya + Chat
  const calcReqId = Number(
    insertPendingReq.run(
      calcId,
      'resource',
      liamId,
      mayaId,
      'request',
      'I have two sci-fi hardcovers and Catan if you want to swap!'
    ).lastInsertRowid
  );
  db.prepare(`UPDATE requests SET status = 'accepted' WHERE id = ?`).run(calcReqId);
  db.prepare(`UPDATE posts SET status = 'Accepted' WHERE id = ?`).run(calcId);
  const calcChatId = Number(
    db
      .prepare(`INSERT INTO chats (request_id, user_a_id, user_b_id) VALUES (?, ?, ?)`)
      .run(calcReqId, liamId, mayaId).lastInsertRowid
  );
  db.prepare(`INSERT INTO messages (chat_id, sender_id, body) VALUES (?, ?, ?)`).run(
    calcChatId,
    liamId,
    'Catan sounds awesome! When works for a meetup?'
  );

  // 4. Pending "I can help" offer from Maya on Priya's laptop Need
  insertPendingReq.run(
    needLaptopId,
    'need',
    priyaId,
    mayaId,
    'offer',
    'I have an older MacBook Air you could borrow for two weeks if you still need one.'
  );

  // 5. Accepted "I can help" offer on Liam's Fulfilled chair Need + Chat
  const chairReqId = Number(
    insertPendingReq.run(
      needChairId,
      'need',
      liamId,
      priyaId,
      'offer',
      'I have a spare ergonomic desk chair in storage you can use!'
    ).lastInsertRowid
  );
  db.prepare(`UPDATE requests SET status = 'accepted' WHERE id = ?`).run(chairReqId);
  db.prepare(`UPDATE posts SET status = 'Fulfilled' WHERE id = ?`).run(needChairId);
  const chairChatId = Number(
    db
      .prepare(`INSERT INTO chats (request_id, user_a_id, user_b_id) VALUES (?, ?, ?)`)
      .run(chairReqId, liamId, priyaId).lastInsertRowid
  );
  db.prepare(`INSERT INTO messages (chat_id, sender_id, body) VALUES (?, ?, ?)`).run(
    chairChatId,
    priyaId,
    'Glad the chair helped with your exam prep!'
  );

  // Saved Posts
  const saveStmt = db.prepare(`INSERT OR IGNORE INTO saved_posts (user_id, post_id) VALUES (?, ?)`);
  saveStmt.run(mayaId, needPythonId);
  saveStmt.run(mayaId, lampId);
  saveStmt.run(priyaId, bookDesignId);
  saveStmt.run(priyaId, codeBooksId);
  saveStmt.run(danielId, needPumpId);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { seeded: true, users: 4, posts: 10 };
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const db = createDatabase();
  const result = seedDatabase(db, undefined, { forceWhenPostsEmpty: true });
  console.log('Seed result:', result);
  db.close();
}
