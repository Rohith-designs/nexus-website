import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-e2e-'));
const dbPath = path.join(tempDir, 'test.db');
const uploadsDir = path.join(tempDir, 'uploads');

const { app, db } = createApp({ dbPath, uploadsDir });
const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s));
});
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

async function apiCall(pathname, { method = 'GET', token, body, formData } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !formData) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: formData ? formData : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data };
}

try {
  console.log('1. Checking built frontend serving and health endpoint...');
  const landingHtml = await apiCall('/');
  assert.equal(landingHtml.status, 200);
  assert.match(landingHtml.data, /Nexus/i);
  const health = await apiCall('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);

  console.log('2. Registering 3 real accounts (Alice, Bob, Charlie) + updating profiles...');
  const regAlice = await apiCall('/api/auth/register', {
    method: 'POST',
    body: { username: 'alice', email: 'alice@example.com', password: 'password123' },
  });
  assert.equal(regAlice.status, 201);
  const aliceToken = regAlice.data.token;

  const regBob = await apiCall('/api/auth/register', {
    method: 'POST',
    body: { username: 'bob', email: 'bob@example.com', password: 'password123' },
  });
  assert.equal(regBob.status, 201);
  const bobToken = regBob.data.token;

  const regCharlie = await apiCall('/api/auth/register', {
    method: 'POST',
    body: { username: 'charlie', email: 'charlie@example.com', password: 'password123' },
  });
  assert.equal(regCharlie.status, 201);
  const charlieToken = regCharlie.data.token;

  // Duplicate email & validation checks
  const dupReg = await apiCall('/api/auth/register', {
    method: 'POST',
    body: { username: 'alice2', email: 'alice@example.com', password: 'password123' },
  });
  assert.equal(dupReg.status, 409);

  // Multi-device login (new session token for Alice)
  const loginAlice2 = await apiCall('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'password123' },
  });
  assert.equal(loginAlice2.status, 200);
  const aliceDevice2Token = loginAlice2.data.token;
  assert.notEqual(aliceDevice2Token, aliceToken);

  // Populate private profile fields
  await apiCall('/api/profile', {
    method: 'PUT',
    token: aliceToken,
    body: {
      name: 'Alice Neighbor',
      phone: '+1-555-0101',
      full_address: '42 Maple St, Apt 3B',
    },
  });
  await apiCall('/api/profile', {
    method: 'PUT',
    token: bobToken,
    body: {
      name: 'Bob Reader',
      phone: '+1-555-0202',
      full_address: '88 Oak Ave, Suite 5',
    },
  });
  await apiCall('/api/profile', {
    method: 'PUT',
    token: charlieToken,
    body: {
      name: 'Charlie Outsider',
      phone: '+1-555-0303',
      full_address: '99 Pine Rd',
    },
  });

  console.log('3. Testing photo upload & Lend return_date enforcement...');
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  const fd = new FormData();
  fd.append('photo', new Blob([tinyPng], { type: 'image/png' }), 'book.png');
  const uploadRes = await apiCall('/api/uploads', {
    method: 'POST',
    token: aliceToken,
    formData: fd,
  });
  assert.equal(uploadRes.status, 201);
  assert.match(uploadRes.data.photo_url, /^\/uploads\/.+\.png$/);

  // Lend without return_date must fail
  const badLend = await apiCall('/api/posts', {
    method: 'POST',
    token: aliceToken,
    body: {
      post_type: 'resource',
      title: 'Clean Code',
      category: 'Books',
      description: 'Paperback book in great shape',
      general_area: 'Northside',
      sharing_type: 'Lend',
      photo_url: uploadRes.data.photo_url,
    },
  });
  assert.equal(badLend.status, 400);

  // Direct DB constraint check for Lend without return_date
  assert.throws(() => {
    db.prepare(
      `INSERT INTO posts (author_id, post_type, title, category, description, general_area, sharing_type, status)
       VALUES (?, 'resource', 'Bypass Lend', 'Books', 'Desc', 'Northside', 'Lend', 'Available')`
    ).run(regAlice.data.user.id);
  });

  // Alice lists a book to lend (with return_date)
  const bookPostRes = await apiCall('/api/posts', {
    method: 'POST',
    token: aliceToken,
    body: {
      post_type: 'resource',
      title: 'The Pragmatic Programmer',
      category: 'Books',
      description: 'Classic engineering book available to borrow.',
      general_area: 'Northside',
      sharing_type: 'Lend',
      return_date: '2026-12-30',
      photo_url: uploadRes.data.photo_url,
    },
  });
  assert.equal(bookPostRes.status, 201);
  const bookId = bookPostRes.data.post.id;
  assert.equal(bookPostRes.data.post.status, 'Available');

  console.log('4. Verifying privacy before acceptance + saved posts + filters...');
  // Bob & Charlie see the post on another device, with NO private phone or full_address leaked
  const browseBob = await apiCall('/api/posts?type=resource&area=Northside&sharing_type=Lend', {
    token: bobToken,
  });
  assert.equal(browseBob.status, 200);
  assert.equal(browseBob.data.posts.length, 1);
  const listed = browseBob.data.posts[0];
  assert.equal(listed.general_area, 'Northside');
  assert.equal(listed.phone, undefined);
  assert.equal(listed.full_address, undefined);
  assert.equal(listed.email, undefined);

  // Saved posts toggle
  await apiCall(`/api/posts/${bookId}/save`, { method: 'POST', token: bobToken });
  const savedList = await apiCall('/api/posts?saved=1', { token: bobToken });
  assert.equal(savedList.data.posts.length, 1);

  // Contact details must stay 403 before acceptance
  const preContactBob = await apiCall(`/api/users/${regAlice.data.user.id}/contact`, {
    token: bobToken,
  });
  assert.equal(preContactBob.status, 403);

  console.log('5. Verifying ownership, self-request, reject-to-Available, and duplicate-request rules...');
  // Alice cannot request her own book
  const selfReq = await apiCall('/api/requests', {
    method: 'POST',
    token: aliceToken,
    body: { post_id: bookId, note: 'Myself' },
  });
  assert.equal(selfReq.status, 403);

  // Charlie cannot edit or delete Alice's book
  const charlieEdit = await apiCall(`/api/posts/${bookId}`, {
    method: 'PUT',
    token: charlieToken,
    body: { title: 'Hacked Title' },
  });
  assert.equal(charlieEdit.status, 403);
  const charlieDelete = await apiCall(`/api/posts/${bookId}`, {
    method: 'DELETE',
    token: charlieToken,
  });
  assert.equal(charlieDelete.status, 403);

  // Bob requests -> status becomes Requested -> Alice rejects -> becomes Available again!
  const bobReq1 = await apiCall('/api/requests', {
    method: 'POST',
    token: bobToken,
    body: { post_id: bookId, note: 'First request' },
  });
  assert.equal(bobReq1.status, 201);

  let postState = await apiCall(`/api/posts/${bookId}`, { token: aliceDevice2Token });
  assert.equal(postState.data.post.status, 'Requested');

  // Contact details STILL private while request is pending!
  const pendingReqList = await apiCall('/api/requests', { token: bobToken });
  assert.equal(pendingReqList.data.sent[0].status, 'pending');
  assert.equal(pendingReqList.data.sent[0].peer_contact, null);

  // Bob cannot accept his own request
  const bobSelfAccept = await apiCall(`/api/requests/${bobReq1.data.request.id}/accept`, {
    method: 'POST',
    token: bobToken,
  });
  assert.equal(bobSelfAccept.status, 403);

  // Alice rejects Bob's first request -> resource goes back to Available
  const rejectRes = await apiCall(`/api/requests/${bobReq1.data.request.id}/reject`, {
    method: 'POST',
    token: aliceToken,
  });
  assert.equal(rejectRes.status, 200);
  postState = await apiCall(`/api/posts/${bookId}`, { token: aliceToken });
  assert.equal(postState.data.post.status, 'Available');

  console.log('6. Completing 3-user Lend exchange: request -> accept -> chat/contact -> given -> returned -> re-available...');
  // Bob requests again; Charlie also requests; Alice accepts Bob (Charlie auto-rejected, only 1 handover accepted)
  const bobReq2 = await apiCall('/api/requests', {
    method: 'POST',
    token: bobToken,
    body: { post_id: bookId, note: 'Can pick up this evening' },
  });
  assert.equal(bobReq2.status, 201);

  // Duplicate active request by Bob must fail
  const bobDup = await apiCall('/api/requests', {
    method: 'POST',
    token: bobToken,
    body: { post_id: bookId, note: 'Duplicate' },
  });
  assert.equal(bobDup.status, 409);

  const charlieReq = await apiCall('/api/requests', {
    method: 'POST',
    token: charlieToken,
    body: { post_id: bookId, note: 'Me too' },
  });
  assert.equal(charlieReq.status, 201);

  const acceptBob = await apiCall(`/api/requests/${bobReq2.data.request.id}/accept`, {
    method: 'POST',
    token: aliceDevice2Token,
  });
  assert.equal(acceptBob.status, 200);
  const chatId = acceptBob.data.chat_id;
  assert.ok(chatId);

  // Charlie's competing request was rejected & cannot also be accepted
  const acceptCharlie = await apiCall(`/api/requests/${charlieReq.data.request.id}/accept`, {
    method: 'POST',
    token: aliceToken,
  });
  assert.equal(acceptCharlie.status, 400);

  // Verify ONLY Alice and Bob can access their chat and each other's contact details
  const aliceChat = await apiCall(`/api/chats/${chatId}`, { token: aliceToken });
  assert.equal(aliceChat.status, 200);
  assert.equal(aliceChat.data.chat.peer_contact.phone, '+1-555-0202');
  assert.equal(aliceChat.data.chat.peer_contact.full_address, '88 Oak Ave, Suite 5');

  const bobChat = await apiCall(`/api/chats/${chatId}`, { token: bobToken });
  assert.equal(bobChat.status, 200);
  assert.equal(bobChat.data.chat.peer_contact.phone, '+1-555-0101');
  assert.equal(bobChat.data.chat.peer_contact.full_address, '42 Maple St, Apt 3B');

  // Unrelated Charlie CANNOT read chat, send message, or read Alice/Bob contact details!
  const charlieChatRead = await apiCall(`/api/chats/${chatId}`, { token: charlieToken });
  assert.equal(charlieChatRead.status, 403);
  const charlieChatSend = await apiCall(`/api/chats/${chatId}/messages`, {
    method: 'POST',
    token: charlieToken,
    body: { body: 'Sneaky message' },
  });
  assert.equal(charlieChatSend.status, 403);
  const charlieContactAlice = await apiCall(`/api/users/${regAlice.data.user.id}/contact`, {
    token: charlieToken,
  });
  assert.equal(charlieContactAlice.status, 403);
  const charlieContactBob = await apiCall(`/api/users/${regBob.data.user.id}/contact`, {
    token: charlieToken,
  });
  assert.equal(charlieContactBob.status, 403);

  // Alice and Bob exchange messages
  const msg1 = await apiCall(`/api/chats/${chatId}/messages`, {
    method: 'POST',
    token: aliceToken,
    body: { body: 'Hi Bob, come by at 6pm!' },
  });
  assert.equal(msg1.status, 201);
  const msg2 = await apiCall(`/api/chats/${chatId}/messages`, {
    method: 'POST',
    token: bobToken,
    body: { body: 'See you at 6pm, thanks!' },
  });
  assert.equal(msg2.status, 201);

  // Non-owner Bob cannot mark Given; owner Alice marks Given then Returned
  const bobMarkGiven = await apiCall(`/api/posts/${bookId}/mark-given`, {
    method: 'POST',
    token: bobToken,
  });
  assert.equal(bobMarkGiven.status, 403);

  const markGiven = await apiCall(`/api/posts/${bookId}/mark-given`, {
    method: 'POST',
    token: aliceToken,
  });
  assert.equal(markGiven.status, 200);
  assert.equal(markGiven.data.post.status, 'Given');

  const markReturned = await apiCall(`/api/posts/${bookId}/mark-returned`, {
    method: 'POST',
    token: aliceToken,
  });
  assert.equal(markReturned.status, 200);
  assert.equal(markReturned.data.post.status, 'Available');
  assert.equal(markReturned.data.post.current_cycle, 2);

  // Now unrelated Charlie CAN request the returned book in cycle 2!
  const charlieCycle2Req = await apiCall('/api/requests', {
    method: 'POST',
    token: charlieToken,
    body: { post_id: bookId, note: 'Borrowing in cycle 2!' },
  });
  assert.equal(charlieCycle2Req.status, 201);

  console.log('7. Testing "I can help" Need flow...');
  const needRes = await apiCall('/api/posts', {
    method: 'POST',
    token: charlieToken,
    body: {
      post_type: 'need',
      title: 'Need a spare laptop for coding bootcamp',
      category: 'Electronics & Laptops',
      description: 'Looking to borrow a working laptop for 2 weeks.',
      general_area: 'South End',
    },
  });
  assert.equal(needRes.status, 201);
  const needId = needRes.data.post.id;
  assert.equal(needRes.data.post.status, 'Open');

  // Bob clicks "I can help"
  const offerRes = await apiCall('/api/requests', {
    method: 'POST',
    token: bobToken,
    body: { post_id: needId, note: 'I have an extra ThinkPad you can borrow!' },
  });
  assert.equal(offerRes.status, 201);
  assert.equal(offerRes.data.request.kind, 'offer');

  // Charlie accepts Bob's offer -> chat opens & contact shared
  const acceptOffer = await apiCall(`/api/requests/${offerRes.data.request.id}/accept`, {
    method: 'POST',
    token: charlieToken,
  });
  assert.equal(acceptOffer.status, 200);
  const needChatId = acceptOffer.data.chat_id;

  const needChatBob = await apiCall(`/api/chats/${needChatId}`, { token: bobToken });
  assert.equal(needChatBob.data.chat.peer_contact.phone, '+1-555-0303');

  // Charlie marks need Fulfilled
  const fulfillRes = await apiCall(`/api/posts/${needId}/mark-fulfilled`, {
    method: 'POST',
    token: charlieToken,
  });
  assert.equal(fulfillRes.status, 200);
  assert.equal(fulfillRes.data.post.status, 'Fulfilled');

  console.log('8. Testing Reporting (private) & Blocking (revokes contact, chat, pending accepts, new requests)...');
  // Bob reports Charlie privately
  const reportRes = await apiCall('/api/safety/report', {
    method: 'POST',
    token: bobToken,
    body: {
      reported_user_id: regCharlie.data.user.id,
      post_id: needId,
      reason: 'Communication issue',
      details: 'Private details for safety review',
    },
  });
  assert.equal(reportRes.status, 201);

  // Charlie cannot see Bob's report about Charlie
  const charlieReports = await apiCall('/api/safety/reports/mine', { token: charlieToken });
  assert.equal(charlieReports.data.reports.length, 0);

  // Alice blocks Bob!
  const blockRes = await apiCall('/api/safety/block', {
    method: 'POST',
    token: aliceToken,
    body: { user_id: regBob.data.user.id },
  });
  assert.equal(blockRes.status, 201);

  // Contact access between Alice & Bob is immediately revoked (both API and DB view!)
  const postBlockBobContact = await apiCall(`/api/users/${regAlice.data.user.id}/contact`, {
    token: bobToken,
  });
  assert.equal(postBlockBobContact.status, 403);
  const postBlockAliceContact = await apiCall(`/api/users/${regBob.data.user.id}/contact`, {
    token: aliceToken,
  });
  assert.equal(postBlockAliceContact.status, 403);

  // Chat endpoint hides contact & disables messaging
  const blockedChat = await apiCall(`/api/chats/${chatId}`, { token: bobToken });
  assert.equal(blockedChat.status, 200);
  assert.equal(blockedChat.data.chat.blocked, true);
  assert.equal(blockedChat.data.chat.can_message, false);
  assert.equal(blockedChat.data.chat.peer_contact, null);

  // Further messages blocked (API + DB trigger)
  const blockedSend = await apiCall(`/api/chats/${chatId}/messages`, {
    method: 'POST',
    token: bobToken,
    body: { body: 'Are you still there?' },
  });
  assert.equal(blockedSend.status, 403);
  assert.throws(() => {
    db.prepare(`INSERT INTO messages (chat_id, sender_id, body) VALUES (?, ?, 'DB bypass')`).run(
      chatId,
      regBob.data.user.id
    );
  });

  // New requests blocked between Alice & Bob
  const blockedReq = await apiCall('/api/requests', {
    method: 'POST',
    token: bobToken,
    body: { post_id: bookId, note: 'Trying to request after block' },
  });
  assert.equal(blockedReq.status, 403);

  // Pending request acceptance blocked if block happens after request is sent
  // Charlie has a pending request (charlieCycle2Req) on Alice's book; Alice blocks Charlie -> cannot accept!
  await apiCall('/api/safety/block', {
    method: 'POST',
    token: aliceToken,
    body: { user_id: regCharlie.data.user.id },
  });
  const blockedAccept = await apiCall(
    `/api/requests/${charlieCycle2Req.data.request.id}/accept`,
    { method: 'POST', token: aliceToken }
  );
  assert.equal(blockedAccept.status, 403);
  assert.throws(() => {
    db.prepare(`UPDATE requests SET status = 'accepted' WHERE id = ?`).run(
      charlieCycle2Req.data.request.id
    );
  });

  console.log('ALL E2E VERIFICATION CHECKS PASSED!');
} finally {
  server.close();
  db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
