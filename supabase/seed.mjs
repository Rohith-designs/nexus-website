import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';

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

if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY');
}

function makeClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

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

async function signInUser(email, password) {
  const client = makeClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Sign-in failed for ${email}: ${error.message}`);
  return { client, user: data.user };
}

async function uploadSamplePhoto(client, userId, filename, svgContent) {
  const objectPath = `${userId}/${filename}`;
  const { error } = await client.storage
    .from('item-photos')
    .upload(objectPath, Buffer.from(svgContent, 'utf8'), {
      contentType: 'image/svg+xml',
      upsert: true,
    });
  if (error) throw new Error(`Photo upload failed (${filename}): ${error.message}`);
  const { data } = client.storage.from('item-photos').getPublicUrl(objectPath);
  return data.publicUrl;
}

async function run() {
  const maya = await signInUser('maya@nexus.example.com', 'password123');
  const liam = await signInUser('liam@nexus.example.com', 'password123');
  const priya = await signInUser('priya@nexus.example.com', 'password123');
  const daniel = await signInUser('daniel@nexus.example.com', 'password123');

  // Check if posts & requests already seeded
  const { count: postCount } = await maya.client
    .from('posts')
    .select('*', { count: 'exact', head: true });
  const { count: reqCount } = await maya.client
    .from('requests')
    .select('*', { count: 'exact', head: true });

  if (postCount && postCount > 0 && reqCount && reqCount > 0) {
    console.log(`Supabase already has ${postCount} posts. Skipping duplicate seed.`);
    return;
  }

  if (postCount && postCount > 0 && (!reqCount || reqCount === 0)) {
    for (const u of [maya, liam, priya, daniel]) {
      await u.client.from('posts').delete().eq('author_id', u.user.id);
    }
  }

  // 1. Update private contact profiles
  await maya.client.from('private_contacts').upsert({
    user_id: maya.user.id,
    name: 'Maya Krishnan',
    phone: '+1-555-0142',
    full_address: '18 Cedar Lane, Apt 4A, Indiranagar',
  });
  await liam.client.from('private_contacts').upsert({
    user_id: liam.user.id,
    name: 'Liam Chen',
    phone: '+1-555-0188',
    full_address: '210 Oakridge Blvd, Northside',
  });
  await priya.client.from('private_contacts').upsert({
    user_id: priya.user.id,
    name: 'Priya Sharma',
    phone: '+1-555-0164',
    full_address: '55 Market Street, Unit 12, Downtown',
  });
  await daniel.client.from('private_contacts').upsert({
    user_id: daniel.user.id,
    name: 'Daniel Brooks',
    phone: '+1-555-0195',
    full_address: '904 Elm Court, South End',
  });

  // 2. Upload photos to Supabase Storage
  const photoBook = await uploadSamplePhoto(
    maya.client,
    maya.user.id,
    'sample-book-design.svg',
    createSampleSvg('Design of Everyday Things', 'Paperback • Great Condition', '#eef5f1', '#1b5e4a')
  );
  const photoLaptop = await uploadSamplePhoto(
    liam.client,
    liam.user.id,
    'sample-laptop-thinkpad.svg',
    createSampleSvg('ThinkPad T480 Laptop', '16GB RAM • Charger Included', '#fdf2e9', '#d97736')
  );
  const photoDrill = await uploadSamplePhoto(
    priya.client,
    priya.user.id,
    'sample-drill-kit.svg',
    createSampleSvg('Cordless Drill & Bit Set', '18V Battery • Carrying Case', '#f3efe6', '#8a5a18')
  );
  const photoCode = await uploadSamplePhoto(
    maya.client,
    maya.user.id,
    'sample-code-books.svg',
    createSampleSvg('Clean Code Book Bundle', '2 Software Engineering Classics', '#eef5f1', '#1b5e4a')
  );
  const photoLamp = await uploadSamplePhoto(
    daniel.client,
    daniel.user.id,
    'sample-desk-lamp.svg',
    createSampleSvg('Wooden Study Desk Lamp', 'Warm LED Bulb Included', '#fdf2e9', '#d97736')
  );
  const photoCalc = await uploadSamplePhoto(
    liam.client,
    liam.user.id,
    'sample-calculator.svg',
    createSampleSvg('Graphing Calculator TI-84', 'Working Batteries • Cover', '#eef3f8', '#2a5a8a')
  );

  // 3. Create sample Resources & Needs
  const must = (res, label) => {
    if (res.error) throw new Error(`${label}: ${res.error.message}`);
    return res.data;
  };

  const bookDesign = must(
    await maya.client
      .from('posts')
      .insert({
        post_type: 'resource',
        title: 'The Design of Everyday Things (Paperback)',
        category: 'Books',
        description: 'Clean copy with no highlights. Happy to lend to anyone studying design or product.',
        general_area: 'Indiranagar',
        photo_url: photoBook,
        sharing_type: 'Lend',
        return_date: '2026-12-28',
        status: 'Available',
      })
      .select()
      .single(),
    'bookDesign'
  );

  const laptop = must(
    await liam.client
      .from('posts')
      .insert({
        post_type: 'resource',
        title: 'ThinkPad T480 Laptop (16GB RAM)',
        category: 'Electronics & Laptops',
        description: 'Spare work laptop in great shape, freshly reset with charger. Ideal for classes or projects.',
        general_area: 'Northside',
        photo_url: photoLaptop,
        sharing_type: 'Lend',
        return_date: '2027-01-15',
        status: 'Available',
      })
      .select()
      .single(),
    'laptop'
  );

  const drill = must(
    await priya.client
      .from('posts')
      .insert({
        post_type: 'resource',
        title: 'Cordless Drill & Bit Set',
        category: 'Tools & Hardware',
        description: '18V cordless drill with charged battery and wood/masonry bits for weekend home repairs.',
        general_area: 'Downtown',
        photo_url: photoDrill,
        sharing_type: 'Lend',
        return_date: '2026-12-20',
        status: 'Available',
      })
      .select()
      .single(),
    'drill'
  );

  const codeBooks = must(
    await maya.client
      .from('posts')
      .insert({
        post_type: 'resource',
        title: 'Clean Code & Refactoring Book Bundle',
        category: 'Books',
        description: 'Two classic software engineering books I have finished reading and want to pass along.',
        general_area: 'Indiranagar',
        photo_url: photoCode,
        sharing_type: 'Donate',
        status: 'Available',
      })
      .select()
      .single(),
    'codeBooks'
  );

  const lamp = must(
    await daniel.client
      .from('posts')
      .insert({
        post_type: 'resource',
        title: 'Wooden Study Desk Lamp',
        category: 'Home & Kitchen',
        description: 'Adjustable wooden desk lamp with a warm LED bulb. Free to whoever can pick it up.',
        general_area: 'South End',
        photo_url: photoLamp,
        sharing_type: 'Donate',
        status: 'Available',
      })
      .select()
      .single(),
    'lamp'
  );

  const calc = must(
    await liam.client
      .from('posts')
      .insert({
        post_type: 'resource',
        title: 'Graphing Calculator (TI-84 Plus)',
        category: 'Education',
        description: 'Works great for calculus or statistics. Open to exchanging for fiction novels or board games.',
        general_area: 'Northside',
        photo_url: photoCalc,
        sharing_type: 'Exchange',
        status: 'Available',
      })
      .select()
      .single(),
    'calc'
  );

  const needLaptop = must(
    await priya.client
      .from('posts')
      .insert({
        post_type: 'need',
        title: 'Need a spare laptop for 2-week coding bootcamp',
        category: 'Electronics & Laptops',
        description: 'My personal laptop is in the repair shop. Looking to borrow a working laptop for two weeks.',
        general_area: 'Downtown',
        status: 'Open',
      })
      .select()
      .single(),
    'needLaptop'
  );

  const needPython = must(
    await daniel.client
      .from('posts')
      .insert({
        post_type: 'need',
        title: 'Looking for introductory Python & data science books',
        category: 'Books',
        description: 'Starting self-study this month and would love to borrow or receive beginner-friendly books.',
        general_area: 'South End',
        status: 'Open',
      })
      .select()
      .single(),
    'needPython'
  );

  const needPump = must(
    await maya.client
      .from('posts')
      .insert({
        post_type: 'need',
        title: 'Need a bike floor pump for the weekend',
        category: 'Tools & Hardware',
        description: 'Just need to top up two tires before a Sunday neighborhood ride.',
        general_area: 'Indiranagar',
        status: 'Open',
      })
      .select()
      .single(),
    'needPump'
  );

  const needChair = must(
    await liam.client
      .from('posts')
      .insert({
        post_type: 'need',
        title: 'Looking for a sturdy study chair for exam prep',
        category: 'Home & Kitchen',
        description: 'Studying for licensing exams this month and my current stool hurts my back.',
        general_area: 'Northside',
        status: 'Open',
      })
      .select()
      .single(),
    'needChair'
  );

  // 4. Requests, Acceptances, Handovers & Private Chat Messages
  // Pending request from Priya on Liam's ThinkPad
  must(
    await priya.client
      .from('requests')
      .insert({
        post_id: laptop.id,
        post_type: 'resource',
        post_owner_id: liam.user.id,
        note: 'Hi Liam! My laptop is in repair—could I borrow your ThinkPad for my bootcamp?',
      })
      .select()
      .single(),
    'laptopReq'
  );

  // Accepted & Given loan on Priya's Drill to Daniel + Chat
  const drillReq = must(
    await daniel.client
      .from('requests')
      .insert({
        post_id: drill.id,
        post_type: 'resource',
        post_owner_id: priya.user.id,
        note: 'Need to hang two shelves this afternoon—can return by Dec 20.',
      })
      .select()
      .single(),
    'drillReq'
  );
  must(
    await priya.client.from('requests').update({ status: 'accepted' }).eq('id', drillReq.id).select().single(),
    'drillAccept'
  );
  must(
    await priya.client.from('posts').update({ status: 'Given' }).eq('id', drill.id).select().single(),
    'drillGiven'
  );
  const drillChat = must(
    await priya.client.from('chats').select('id').eq('request_id', drillReq.id).single(),
    'drillChat'
  );
  await priya.client.from('messages').insert({
    chat_id: drillChat.id,
    body: 'Hi Daniel! Happy to lend the drill. Feel free to pick it up after 5 PM.',
  });
  await daniel.client.from('messages').insert({
    chat_id: drillChat.id,
    body: 'Thank you Priya! Picked it up—will have it back by Dec 20.',
  });

  // Accepted exchange on Liam's Calculator with Maya + Chat
  const calcReq = must(
    await maya.client
      .from('requests')
      .insert({
        post_id: calc.id,
        post_type: 'resource',
        post_owner_id: liam.user.id,
        note: 'I have two sci-fi hardcovers and Catan if you want to swap!',
      })
      .select()
      .single(),
    'calcReq'
  );
  must(
    await liam.client.from('requests').update({ status: 'accepted' }).eq('id', calcReq.id).select().single(),
    'calcAccept'
  );
  const calcChat = must(
    await liam.client.from('chats').select('id').eq('request_id', calcReq.id).single(),
    'calcChat'
  );
  await liam.client.from('messages').insert({
    chat_id: calcChat.id,
    body: 'Catan sounds awesome! When works for a meetup?',
  });

  // Pending "I can help" offer from Maya on Priya's laptop Need
  must(
    await maya.client
      .from('requests')
      .insert({
        post_id: needLaptop.id,
        post_type: 'need',
        post_owner_id: priya.user.id,
        note: 'I have an older MacBook Air you could borrow for two weeks if you still need one.',
      })
      .select()
      .single(),
    'needLaptopOffer'
  );

  // Accepted offer on Liam's Fulfilled chair Need + Chat
  const chairReq = must(
    await priya.client
      .from('requests')
      .insert({
        post_id: needChair.id,
        post_type: 'need',
        post_owner_id: liam.user.id,
        note: 'I have a spare ergonomic desk chair in storage you can use!',
      })
      .select()
      .single(),
    'chairOffer'
  );
  must(
    await liam.client.from('requests').update({ status: 'accepted' }).eq('id', chairReq.id).select().single(),
    'chairAccept'
  );
  must(
    await liam.client.from('posts').update({ status: 'Fulfilled' }).eq('id', needChair.id).select().single(),
    'chairFulfill'
  );
  const chairChat = must(
    await liam.client.from('chats').select('id').eq('request_id', chairReq.id).single(),
    'chairChat'
  );
  await priya.client.from('messages').insert({
    chat_id: chairChat.id,
    body: 'Glad the chair helped with your exam prep!',
  });

  // 5. Saved Posts
  await maya.client.from('saved_posts').insert([
    { user_id: maya.user.id, post_id: needPython.id },
    { user_id: maya.user.id, post_id: lamp.id },
  ]);
  await priya.client.from('saved_posts').insert([
    { user_id: priya.user.id, post_id: bookDesign.id },
    { user_id: priya.user.id, post_id: codeBooks.id },
  ]);
  await daniel.client.from('saved_posts').insert({ user_id: daniel.user.id, post_id: needPump.id });

  console.log('Seeded Supabase cleanly: 4 users, 6 photos, 10 posts, 5 requests, 3 chats, 4 messages, 5 saved posts!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
