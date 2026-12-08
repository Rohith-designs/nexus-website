import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

function loadEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const idx = line.indexOf('=');
      if (idx > 0 && !line.trim().startsWith('#')) {
        const k = line.slice(0, idx).trim();
        const v = line.slice(idx + 1).trim();
        if (!process.env[k]) process.env[k] = v;
      }
    }
  }
}

loadEnv();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
assert.ok(SUPABASE_URL && SUPABASE_KEY, 'Missing Supabase env vars');

async function signIn(email, password = 'password123') {
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  assert.ifError(error);
  return { client, user: data.user };
}

const createdPostIds = [];
let uploadedPhotoPath = null;
let danielRef = null;
let mayaRef = null;
let liamRef = null;

try {
  console.log('1. Signing in 3 users + multi-device session check...');
  const maya = await signIn('maya@nexus.example.com');
  const mayaDevice2 = await signIn('maya@nexus.example.com');
  const liam = await signIn('liam@nexus.example.com');
  const daniel = await signIn('daniel@nexus.example.com');
  mayaRef = maya;
  liamRef = liam;
  danielRef = daniel;
  assert.equal(maya.user.id, mayaDevice2.user.id);

  console.log('2. Verifying Storage photo upload & Lend return_date constraint...');
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  uploadedPhotoPath = `${daniel.user.id}/e2e-test-${Date.now()}.png`;
  const upRes = await daniel.client.storage
    .from('item-photos')
    .upload(uploadedPhotoPath, tinyPng, { contentType: 'image/png' });
  assert.ifError(upRes.error);
  const {
    data: { publicUrl: photoUrl },
  } = daniel.client.storage.from('item-photos').getPublicUrl(uploadedPhotoPath);

  // Lend without return_date must fail at DB constraint level
  const badLend = await daniel.client.from('posts').insert({
    post_type: 'resource',
    title: 'Invalid Lend Book',
    category: 'Books',
    description: 'Missing return date',
    general_area: 'South End',
    sharing_type: 'Lend',
    status: 'Available',
  });
  assert.ok(badLend.error, 'Lend without return_date must fail');

  // Daniel lists a book to lend
  const bookInsert = await daniel.client
    .from('posts')
    .insert({
      post_type: 'resource',
      title: 'E2E Test Book to Lend',
      category: 'Books',
      description: 'Verification book for 3-account exchange test.',
      general_area: 'South End',
      photo_url: photoUrl,
      sharing_type: 'Lend',
      return_date: '2026-12-31',
      status: 'Available',
    })
    .select()
    .single();
  assert.ifError(bookInsert.error);
  const bookId = bookInsert.data.id;
  createdPostIds.push(bookId);

  console.log('3. Verifying RLS contact privacy before acceptance...');
  // Maya and Daniel have NO accepted exchange yet -> RLS must hide Daniel's contact
  const preMayaContact = await maya.client
    .from('private_contacts')
    .select('*')
    .eq('user_id', daniel.user.id)
    .maybeSingle();
  assert.equal(preMayaContact.data, null);

  // Unrelated Liam also cannot see Daniel's contact
  const preLiamContact = await liam.client
    .from('private_contacts')
    .select('*')
    .eq('user_id', daniel.user.id)
    .maybeSingle();
  assert.equal(preLiamContact.data, null);

  console.log('4. Verifying ownership restrictions, self-request prevention, and reject -> Available...');
  // Daniel cannot request his own post
  const selfReq = await daniel.client.from('requests').insert({
    post_id: bookId,
    post_type: 'resource',
    post_owner_id: daniel.user.id,
    note: 'Self request',
  });
  assert.ok(selfReq.error);

  // Non-owner Maya cannot edit or delete Daniel's post (RLS yields 0 rows)
  const mayaEdit = await maya.client
    .from('posts')
    .update({ title: 'Tampered' })
    .eq('id', bookId)
    .select();
  assert.equal(mayaEdit.data.length, 0);

  // Maya requests -> status becomes Requested -> Daniel rejects -> status returns to Available
  const mayaReq1 = await maya.client
    .from('requests')
    .insert({
      post_id: bookId,
      post_type: 'resource',
      post_owner_id: daniel.user.id,
      note: 'Attempt 1',
    })
    .select()
    .single();
  assert.ifError(mayaReq1.error);

  let bookCheck = await mayaDevice2.client.from('posts').select('status').eq('id', bookId).single();
  assert.equal(bookCheck.data.status, 'Requested');

  // Contact still private while pending
  const pendingContact = await maya.client
    .from('private_contacts')
    .select('*')
    .eq('user_id', daniel.user.id)
    .maybeSingle();
  assert.equal(pendingContact.data, null);

  // Reject -> returns to Available
  const rejectRes = await daniel.client
    .from('requests')
    .update({ status: 'rejected' })
    .eq('id', mayaReq1.data.id);
  assert.ifError(rejectRes.error);
  bookCheck = await daniel.client.from('posts').select('status').eq('id', bookId).single();
  assert.equal(bookCheck.data.status, 'Available');

  console.log('5. Verifying 3-user Lend exchange: single accept, private chat, contact reveal, Given, Returned...');
  const mayaReq2 = await maya.client
    .from('requests')
    .insert({
      post_id: bookId,
      post_type: 'resource',
      post_owner_id: daniel.user.id,
      note: 'Attempt 2',
    })
    .select()
    .single();
  assert.ifError(mayaReq2.error);

  // Duplicate active request by Maya must fail
  const dupReq = await maya.client.from('requests').insert({
    post_id: bookId,
    post_type: 'resource',
    post_owner_id: daniel.user.id,
    note: 'Duplicate',
  });
  assert.ok(dupReq.error);

  // Liam also requests
  const liamReq1 = await liam.client
    .from('requests')
    .insert({
      post_id: bookId,
      post_type: 'resource',
      post_owner_id: daniel.user.id,
      note: 'Liam wants it too',
    })
    .select()
    .single();
  assert.ifError(liamReq1.error);

  // Daniel accepts Maya -> Liam's competing request is auto-rejected, chat opens
  const acceptMaya = await daniel.client
    .from('requests')
    .update({ status: 'accepted' })
    .eq('id', mayaReq2.data.id)
    .select()
    .single();
  assert.ifError(acceptMaya.error);

  const liamReqAfter = await liam.client
    .from('requests')
    .select('status')
    .eq('id', liamReq1.data.id)
    .single();
  assert.equal(liamReqAfter.data.status, 'rejected');

  const chatRow = await daniel.client
    .from('chats')
    .select('id')
    .eq('request_id', mayaReq2.data.id)
    .single();
  assert.ifError(chatRow.error);
  const chatId = chatRow.data.id;

  // Maya and Daniel can read each other's contact details now
  const mayaSeesDaniel = await maya.client
    .from('private_contacts')
    .select('*')
    .eq('user_id', daniel.user.id)
    .single();
  assert.equal(mayaSeesDaniel.data.phone, '+1-555-0195');

  const danielSeesMaya = await daniel.client
    .from('private_contacts')
    .select('*')
    .eq('user_id', maya.user.id)
    .single();
  assert.equal(danielSeesMaya.data.phone, '+1-555-0142');

  // Unrelated Liam CANNOT read chat, send message, or see Daniel's contact details
  const liamChatRead = await liam.client
    .from('chats')
    .select('*')
    .eq('id', chatId)
    .maybeSingle();
  assert.equal(liamChatRead.data, null);

  const liamMsgSend = await liam.client.from('messages').insert({
    chat_id: chatId,
    body: 'Unauthorized',
  });
  assert.ok(liamMsgSend.error);

  const liamSeesDaniel = await liam.client
    .from('private_contacts')
    .select('*')
    .eq('user_id', daniel.user.id)
    .maybeSingle();
  assert.equal(liamSeesDaniel.data, null);

  // Maya & Daniel send chat messages
  const msgA = await daniel.client
    .from('messages')
    .insert({ chat_id: chatId, body: 'Book is ready for pickup!' })
    .select()
    .single();
  assert.ifError(msgA.error);
  const msgB = await maya.client
    .from('messages')
    .insert({ chat_id: chatId, body: 'Picking it up at 5 PM!' })
    .select()
    .single();
  assert.ifError(msgB.error);

  // Daniel marks Given, then Returned -> Available in cycle 2
  const markGiven = await daniel.client
    .from('posts')
    .update({ status: 'Given' })
    .eq('id', bookId)
    .select()
    .single();
  assert.ifError(markGiven.error);
  assert.equal(markGiven.data.status, 'Given');

  const markReturned = await daniel.client
    .from('posts')
    .update({ status: 'Available' })
    .eq('id', bookId)
    .select()
    .single();
  assert.ifError(markReturned.error);
  assert.equal(markReturned.data.status, 'Available');
  assert.equal(markReturned.data.current_cycle, 2);

  // Now Liam can request in cycle 2
  const liamReq2 = await liam.client
    .from('requests')
    .insert({
      post_id: bookId,
      post_type: 'resource',
      post_owner_id: daniel.user.id,
      note: 'Borrowing in cycle 2!',
    })
    .select()
    .single();
  assert.ifError(liamReq2.error);

  console.log('6. Verifying "I can help" Need flow...');
  const needInsert = await daniel.client
    .from('posts')
    .insert({
      post_type: 'need',
      title: 'E2E Need Test',
      category: 'Education',
      description: 'Need a calculator for one exam.',
      general_area: 'South End',
      status: 'Open',
    })
    .select()
    .single();
  assert.ifError(needInsert.error);
  createdPostIds.push(needInsert.data.id);

  const offerInsert = await liam.client
    .from('requests')
    .insert({
      post_id: needInsert.data.id,
      post_type: 'need',
      post_owner_id: daniel.user.id,
      note: 'I can lend mine!',
    })
    .select()
    .single();
  assert.ifError(offerInsert.error);
  assert.equal(offerInsert.data.kind, 'offer');

  const acceptOffer = await daniel.client
    .from('requests')
    .update({ status: 'accepted' })
    .eq('id', offerInsert.data.id);
  assert.ifError(acceptOffer.error);

  const fulfillNeed = await daniel.client
    .from('posts')
    .update({ status: 'Fulfilled' })
    .eq('id', needInsert.data.id)
    .select()
    .single();
  assert.ifError(fulfillNeed.error);
  assert.equal(fulfillNeed.data.status, 'Fulfilled');

  console.log('7. Verifying Private Reporting & Mutual Blocking...');
  const repRes = await maya.client
    .from('reports')
    .insert({
      reported_user_id: daniel.user.id,
      post_id: bookId,
      reason: 'E2E test report',
      details: 'Must remain private',
    })
    .select()
    .single();
  assert.ifError(repRes.error);

  // Daniel cannot see Maya's report
  const danielReports = await daniel.client
    .from('reports')
    .select('*')
    .eq('id', repRes.data.id);
  assert.equal(danielReports.data.length, 0);

  // Daniel blocks Maya -> revokes contact, disables chat, prevents new requests
  const blockMaya = await daniel.client.from('blocks').insert({
    blocker_id: daniel.user.id,
    blocked_id: maya.user.id,
  });
  assert.ifError(blockMaya.error);

  const postBlockContact = await maya.client
    .from('private_contacts')
    .select('*')
    .eq('user_id', daniel.user.id)
    .maybeSingle();
  assert.equal(postBlockContact.data, null);

  const postBlockMsg = await maya.client.from('messages').insert({
    chat_id: chatId,
    body: 'Blocked message test',
  });
  assert.ok(postBlockMsg.error);

  const postBlockReq = await maya.client.from('requests').insert({
    post_id: bookId,
    post_type: 'resource',
    post_owner_id: daniel.user.id,
    note: 'Blocked request test',
  });
  assert.ok(postBlockReq.error);

  // Daniel blocks Liam -> cannot accept Liam's pending cycle-2 request
  await daniel.client.from('blocks').insert({
    blocker_id: daniel.user.id,
    blocked_id: liam.user.id,
  });
  const blockedAccept = await daniel.client
    .from('requests')
    .update({ status: 'accepted' })
    .eq('id', liamReq2.data.id);
  assert.ok(blockedAccept.error);

  console.log('ALL LIVE SUPABASE E2E CHECKS PASSED!');
} finally {
  if (danielRef && mayaRef) {
    await danielRef.client
      .from('blocks')
      .delete()
      .eq('blocker_id', danielRef.user.id)
      .eq('blocked_id', mayaRef.user.id);
  }
  if (danielRef && liamRef) {
    await danielRef.client
      .from('blocks')
      .delete()
      .eq('blocker_id', danielRef.user.id)
      .eq('blocked_id', liamRef.user.id);
  }
  if (danielRef && createdPostIds.length > 0) {
    await danielRef.client.from('posts').delete().in('id', createdPostIds);
  }
  if (danielRef && uploadedPhotoPath) {
    await danielRef.client.storage.from('item-photos').remove([uploadedPhotoPath]);
  }
}
