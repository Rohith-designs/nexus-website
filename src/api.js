import { supabase } from './lib/supabase.js';

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function friendlyError(err, fallback = 'Something went wrong.') {
  if (!err) return fallback;
  const msg = err.message || String(err);
  if (err.code === '23505') {
    if (msg.includes('idx_unique_active_request')) {
      return 'You already have an active request or offer on this post.';
    }
    if (msg.includes('idx_one_accepted_resource_handover')) {
      return 'Only one person can be accepted for each handover.';
    }
    if (msg.includes('username')) {
      return 'This username is already taken.';
    }
    return 'This action conflicts with an existing record.';
  }
  return msg || fallback;
}

async function requireSessionUser() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    throw new Error('Please log in to continue.');
  }
  return user;
}

async function fetchFullUser(authUser) {
  if (!authUser) return null;
  const [{ data: pub }, { data: priv }] = await Promise.all([
    supabase
      .from('public_profiles')
      .select('username')
      .eq('id', authUser.id)
      .maybeSingle(),
    supabase
      .from('private_contacts')
      .select('name, phone, full_address')
      .eq('user_id', authUser.id)
      .maybeSingle(),
  ]);

  return {
    id: authUser.id,
    email: authUser.email,
    username:
      pub?.username ||
      authUser.user_metadata?.username ||
      authUser.email?.split('@')[0] ||
      'Member',
    name: priv?.name || '',
    phone: priv?.phone || '',
    full_address: priv?.full_address || '',
  };
}

export const api = {
  async getMe() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { user: null };
    return { user: await fetchFullUser(user) };
  },

  async register({ username, email, password }) {
    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    const { data: available, error: checkErr } = await supabase.rpc('is_username_available', {
      p_username: cleanUsername,
    });
    if (checkErr) {
      throw new Error(friendlyError(checkErr, 'Could not verify username availability.'));
    }
    if (!available) {
      throw new Error('This username is already taken.');
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { username: cleanUsername },
      },
    });

    if (error) {
      const lowerMsg = (error.message || '').toLowerCase();
      if (lowerMsg.includes('already registered')) {
        throw new Error('An account with this email already exists.');
      }
      if (
        error.code === 'over_email_send_rate_limit' ||
        lowerMsg.includes('email rate limit exceeded')
      ) {
        throw new Error(
          'Supabase Auth email rate limit exceeded. Disable "Confirm email" in Supabase Authentication -> Providers -> Email for instant signup, or configure Custom SMTP.'
        );
      }
      if (error.code === 'email_address_not_authorized') {
        throw new Error(
          'Supabase built-in email only sends to team members unless Custom SMTP is configured or "Confirm email" is turned off.'
        );
      }
      throw new Error(friendlyError(error, 'Registration failed.'));
    }

    // Supabase returns an empty identities array when email already exists and confirmations are on
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('An account with this email already exists.');
    }

    if (!data.session) {
      return { user: null, needsEmailConfirmation: true, email: cleanEmail };
    }

    return { user: await fetchFullUser(data.user), needsEmailConfirmation: false };
  },

  async login({ email, password }) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (error) {
      if (error.message?.toLowerCase().includes('email not confirmed')) {
        throw new Error('Please confirm your email address before logging in.');
      }
      if (error.message?.toLowerCase().includes('invalid login credentials')) {
        throw new Error('Incorrect email or password.');
      }
      throw new Error(friendlyError(error, 'Login failed.'));
    }

    return { user: await fetchFullUser(data.user) };
  },

  async logout() {
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(friendlyError(error, 'Logout failed.'));
    return { ok: true };
  },

  async updateProfile({ name, phone, full_address }) {
    const user = await requireSessionUser();
    const { error } = await supabase.from('private_contacts').upsert(
      {
        user_id: user.id,
        name: name.trim(),
        phone: phone.trim(),
        full_address: full_address.trim(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    if (error) throw new Error(friendlyError(error, 'Could not update profile.'));
    return { user: await fetchFullUser(user) };
  },

  async uploadPhoto(file) {
    const user = await requireSessionUser();
    if (!ALLOWED_IMAGE_MIME.has(file.type)) {
      throw new Error('Only JPG, PNG, WebP, or GIF images are allowed.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('Photo must be 5 MB or smaller.');
    }

    const ext = file.name?.split('.').pop()?.toLowerCase() || 'jpg';
    const randomPart = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2);
    const objectPath = `${user.id}/${Date.now()}-${randomPart}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('item-photos')
      .upload(objectPath, file, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(friendlyError(uploadError, 'Image upload failed.'));
    }

    const { data } = supabase.storage.from('item-photos').getPublicUrl(objectPath);
    return { photo_url: data.publicUrl };
  },

  async getPosts(params = {}) {
    const user = await requireSessionUser();
    const { type, q, category, area, sharing_type, saved, mine, status } = params;

    let query = supabase
      .from('posts')
      .select('*, author:public_profiles!posts_author_id_fkey(username)')
      .order('id', { ascending: false });

    if (type === 'need' || type === 'resource') {
      query = query.eq('post_type', type);
    }
    if (mine === '1' || mine === 'true') {
      query = query.eq('author_id', user.id);
    }

    const [postsRes, savedRes, myReqsRes, blocksRes] = await Promise.all([
      query,
      supabase.from('saved_posts').select('post_id').eq('user_id', user.id),
      supabase.from('requests').select('id, post_id, cycle, status, kind, handover_state').eq('requester_id', user.id),
      supabase
        .from('blocks')
        .select('blocker_id, blocked_id')
        .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`),
    ]);

    if (postsRes.error) {
      throw new Error(friendlyError(postsRes.error, 'Could not load posts.'));
    }

    const savedSet = new Set((savedRes.data || []).map((s) => s.post_id));
    const blockedUsers = new Set();
    for (const b of blocksRes.data || []) {
      blockedUsers.add(b.blocker_id === user.id ? b.blocked_id : b.blocker_id);
    }

    const myReqsByPostCycle = new Map();
    for (const r of myReqsRes.data || []) {
      const key = `${r.post_id}:${r.cycle}`;
      if (!myReqsByPostCycle.has(key)) {
        myReqsByPostCycle.set(key, r);
      }
    }

    const visibleRows = (postsRes.data || []).filter((p) => {
      if (mine === '1' || mine === 'true') return true;
      return !blockedUsers.has(p.author_id);
    });

    const categoriesSet = new Set();
    const areasSet = new Set();
    for (const p of visibleRows) {
      categoriesSet.add(p.category);
      areasSet.add(p.general_area);
    }

    const qLower = typeof q === 'string' ? q.trim().toLowerCase() : '';
    const filtered = visibleRows.filter((p) => {
      if ((saved === '1' || saved === 'true') && !savedSet.has(p.id)) return false;
      if (category && category !== 'All' && p.category.toLowerCase() !== category.toLowerCase()) {
        return false;
      }
      if (area && area !== 'All' && p.general_area.toLowerCase() !== area.toLowerCase()) {
        return false;
      }
      if (sharing_type && sharing_type !== 'All' && p.sharing_type !== sharing_type) {
        return false;
      }
      if (status && status !== 'All' && p.status !== status) {
        return false;
      }
      if (qLower) {
        const hay = `${p.title} ${p.description} ${p.category} ${p.general_area}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    const posts = filtered.map((p) => ({
      id: p.id,
      author_id: p.author_id,
      author_username: p.author?.username || 'Member',
      post_type: p.post_type,
      title: p.title,
      category: p.category,
      description: p.description,
      general_area: p.general_area,
      photo_url: p.photo_url,
      sharing_type: p.sharing_type,
      return_date: p.return_date,
      status: p.status,
      current_cycle: p.current_cycle,
      created_at: p.created_at,
      updated_at: p.updated_at,
      is_owner: p.author_id === user.id,
      is_saved: savedSet.has(p.id),
      my_request: myReqsByPostCycle.get(`${p.id}:${p.current_cycle}`) || null,
    }));

    return {
      posts,
      facets: {
        categories: Array.from(categoriesSet).sort(),
        areas: Array.from(areasSet).sort(),
      },
    };
  },

  async createPost(payload) {
    const user = await requireSessionUser();
    const isResource = payload.post_type === 'resource';

    const insertRow = {
      author_id: user.id,
      post_type: payload.post_type,
      title: payload.title,
      category: payload.category,
      description: payload.description,
      general_area: payload.general_area,
      photo_url: isResource ? payload.photo_url || null : null,
      sharing_type: isResource ? payload.sharing_type : null,
      return_date: isResource && payload.sharing_type === 'Lend' ? payload.return_date : null,
      status: isResource ? 'Available' : 'Open',
    };

    const { data, error } = await supabase
      .from('posts')
      .insert(insertRow)
      .select('*, author:public_profiles!posts_author_id_fkey(username)')
      .single();

    if (error) throw new Error(friendlyError(error, 'Could not publish post.'));
    return { post: { ...data, author_username: data.author?.username, is_owner: true } };
  },

  async updatePost(id, payload) {
    const user = await requireSessionUser();
    const isResource = payload.post_type === 'resource';

    const updates = {
      title: payload.title,
      category: payload.category,
      description: payload.description,
      general_area: payload.general_area,
      ...(isResource
        ? {
            sharing_type: payload.sharing_type,
            return_date: payload.sharing_type === 'Lend' ? payload.return_date : null,
            photo_url: payload.photo_url !== undefined ? payload.photo_url : undefined,
          }
        : {}),
    };

    const { data, error } = await supabase
      .from('posts')
      .update(updates)
      .eq('id', id)
      .eq('author_id', user.id)
      .select('*, author:public_profiles!posts_author_id_fkey(username)')
      .single();

    if (error) throw new Error(friendlyError(error, 'Could not update post.'));
    return { post: { ...data, author_username: data.author?.username, is_owner: true } };
  },

  async deletePost(id) {
    const user = await requireSessionUser();
    const { error } = await supabase
      .from('posts')
      .delete()
      .eq('id', id)
      .eq('author_id', user.id);
    if (error) throw new Error(friendlyError(error, 'Could not delete post.'));
    return { ok: true };
  },

  async savePost(id) {
    const user = await requireSessionUser();
    const { error } = await supabase
      .from('saved_posts')
      .upsert({ user_id: user.id, post_id: id }, { onConflict: 'user_id,post_id' });
    if (error) throw new Error(friendlyError(error, 'Could not save post.'));
    return { saved: true };
  },

  async unsavePost(id) {
    const user = await requireSessionUser();
    const { error } = await supabase
      .from('saved_posts')
      .delete()
      .eq('user_id', user.id)
      .eq('post_id', id);
    if (error) throw new Error(friendlyError(error, 'Could not remove saved post.'));
    return { saved: false };
  },

  async markGiven(id) {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('posts')
      .update({ status: 'Given' })
      .eq('id', id)
      .eq('author_id', user.id)
      .select()
      .single();
    if (error) throw new Error(friendlyError(error, 'Could not mark item as given.'));
    return { post: data };
  },

  async markReturned(id) {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('posts')
      .update({ status: 'Available' })
      .eq('id', id)
      .eq('author_id', user.id)
      .select()
      .single();
    if (error) throw new Error(friendlyError(error, 'Could not mark item as returned.'));
    return { post: data };
  },

  async markFulfilled(id) {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('posts')
      .update({ status: 'Fulfilled' })
      .eq('id', id)
      .eq('author_id', user.id)
      .select()
      .single();
    if (error) throw new Error(friendlyError(error, 'Could not mark need as fulfilled.'));
    return { post: data };
  },

  async createRequest({ post_id, note }) {
    const user = await requireSessionUser();
    const { data: postRow, error: postErr } = await supabase
      .from('posts')
      .select('id, author_id, post_type, current_cycle')
      .eq('id', post_id)
      .single();

    if (postErr || !postRow) {
      throw new Error('Post not found.');
    }

    const { data, error } = await supabase
      .from('requests')
      .insert({
        post_id: postRow.id,
        post_type: postRow.post_type,
        post_owner_id: postRow.author_id,
        requester_id: user.id,
        cycle: postRow.current_cycle,
        kind: postRow.post_type === 'resource' ? 'request' : 'offer',
        note: (note || '').trim(),
      })
      .select()
      .single();

    if (error) throw new Error(friendlyError(error, 'Unable to send request.'));
    return { request: data };
  },

  async getRequests() {
    const user = await requireSessionUser();

    const [reqRes, blocksRes] = await Promise.all([
      supabase
        .from('requests')
        .select(
          `*,
           post:posts(title, category, general_area, photo_url, sharing_type, return_date, status, current_cycle),
           owner:public_profiles!requests_post_owner_id_fkey(username),
           requester:public_profiles!requests_requester_id_fkey(username),
           chats(id)`
        )
        .or(`requester_id.eq.${user.id},post_owner_id.eq.${user.id}`)
        .order('id', { ascending: false }),
      supabase
        .from('blocks')
        .select('blocker_id, blocked_id')
        .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`),
    ]);

    if (reqRes.error) {
      throw new Error(friendlyError(reqRes.error, 'Could not load requests.'));
    }

    const blockedUsers = new Set();
    for (const b of blocksRes.data || []) {
      blockedUsers.add(b.blocker_id === user.id ? b.blocked_id : b.blocker_id);
    }

    const rows = reqRes.data || [];
    const acceptedPeerIds = Array.from(
      new Set(
        rows
          .filter((r) => r.status === 'accepted')
          .map((r) => (r.post_owner_id === user.id ? r.requester_id : r.post_owner_id))
          .filter((peerId) => !blockedUsers.has(peerId))
      )
    );

    const contactsByUserId = new Map();
    if (acceptedPeerIds.length > 0) {
      const { data: contacts } = await supabase
        .from('private_contacts')
        .select('user_id, name, phone, full_address')
        .in('user_id', acceptedPeerIds);

      for (const c of contacts || []) {
        contactsByUserId.set(c.user_id, c);
      }
    }

    const formatRow = (r) => {
      const peerId = r.post_owner_id === user.id ? r.requester_id : r.post_owner_id;
      const isBlocked = blockedUsers.has(peerId);
      const chatRecord = Array.isArray(r.chats) ? r.chats[0] : r.chats;
      return {
        id: r.id,
        post_id: r.post_id,
        post_type: r.post_type,
        post_title: r.post?.title || 'Post',
        post_category: r.post?.category || '',
        post_general_area: r.post?.general_area || '',
        post_photo_url: r.post?.photo_url || null,
        post_sharing_type: r.post?.sharing_type || null,
        post_return_date: r.post?.return_date || null,
        post_status: r.post?.status || '',
        post_current_cycle: r.post?.current_cycle || r.cycle,
        post_owner_id: r.post_owner_id,
        owner_username: r.owner?.username || 'Owner',
        requester_id: r.requester_id,
        requester_username: r.requester?.username || 'Member',
        cycle: r.cycle,
        kind: r.kind,
        note: r.note,
        status: r.status,
        handover_state: r.handover_state,
        chat_id: chatRecord?.id || null,
        is_blocked: isBlocked,
        peer_id: peerId,
        peer_contact:
          r.status === 'accepted' && !isBlocked ? contactsByUserId.get(peerId) || null : null,
        created_at: r.created_at,
        updated_at: r.updated_at,
      };
    };

    const sent = rows.filter((r) => r.requester_id === user.id).map(formatRow);
    const received = rows.filter((r) => r.post_owner_id === user.id).map(formatRow);

    return { sent, received };
  },

  async acceptRequest(id) {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('requests')
      .update({ status: 'accepted' })
      .eq('id', id)
      .eq('post_owner_id', user.id)
      .select()
      .single();

    if (error) throw new Error(friendlyError(error, 'Could not accept request.'));

    const { data: chat } = await supabase
      .from('chats')
      .select('id')
      .eq('request_id', id)
      .maybeSingle();

    return { request: data, chat_id: chat?.id || null };
  },

  async rejectRequest(id) {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('requests')
      .update({ status: 'rejected' })
      .eq('id', id)
      .eq('post_owner_id', user.id)
      .select()
      .single();

    if (error) throw new Error(friendlyError(error, 'Could not reject request.'));
    return { request: data };
  },

  async getChat(chatId) {
    const user = await requireSessionUser();

    const { data: chat, error: chatErr } = await supabase
      .from('chats')
      .select(
        `*,
         request:requests(id, post_id, status, kind, handover_state,
           post:posts(title, post_type, status, sharing_type, return_date, general_area)
         )`
      )
      .eq('id', chatId)
      .single();

    if (chatErr || !chat) {
      throw new Error('Chat not found or you do not have access.');
    }

    const peerId = chat.user_a_id === user.id ? chat.user_b_id : chat.user_a_id;

    const [{ data: profiles }, { data: blocks }, { data: peerContact }, { data: messages }] =
      await Promise.all([
        supabase
          .from('public_profiles')
          .select('id, username')
          .in('id', [chat.user_a_id, chat.user_b_id]),
        supabase
          .from('blocks')
          .select('blocker_id, blocked_id')
          .or(
            `and(blocker_id.eq.${user.id},blocked_id.eq.${peerId}),and(blocker_id.eq.${peerId},blocked_id.eq.${user.id})`
          ),
        supabase
          .from('private_contacts')
          .select('user_id, name, phone, full_address')
          .eq('user_id', peerId)
          .maybeSingle(),
        supabase
          .from('messages')
          .select('id, chat_id, sender_id, body, created_at, sender:public_profiles!messages_sender_id_fkey(username)')
          .eq('chat_id', chatId)
          .order('id', { ascending: true }),
      ]);

    const usernameMap = new Map((profiles || []).map((p) => [p.id, p.username]));
    const blockedByMe = (blocks || []).some(
      (b) => b.blocker_id === user.id && b.blocked_id === peerId
    );
    const blockedByPeer = (blocks || []).some(
      (b) => b.blocker_id === peerId && b.blocked_id === user.id
    );
    const blocked = blockedByMe || blockedByPeer;

    return {
      chat: {
        id: chat.id,
        request_id: chat.request_id,
        post_id: chat.request?.post_id,
        post_title: chat.request?.post?.title || 'Exchange',
        post_type: chat.request?.post?.post_type,
        post_status: chat.request?.post?.status,
        sharing_type: chat.request?.post?.sharing_type,
        return_date: chat.request?.post?.return_date,
        general_area: chat.request?.post?.general_area || '',
        kind: chat.request?.kind,
        handover_state: chat.request?.handover_state,
        peer_id: peerId,
        peer_username: usernameMap.get(peerId) || 'Member',
        peer_contact: blocked ? null : peerContact || null,
        blocked,
        blocked_by_me: blockedByMe,
        blocked_by_peer: blockedByPeer,
        can_message: !blocked && chat.request?.status === 'accepted',
      },
      messages: (messages || []).map((m) => ({
        id: m.id,
        chat_id: m.chat_id,
        sender_id: m.sender_id,
        sender_username: m.sender?.username || usernameMap.get(m.sender_id) || 'Member',
        body: m.body,
        created_at: m.created_at,
      })),
    };
  },

  async sendMessage(chatId, body) {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('messages')
      .insert({
        chat_id: chatId,
        sender_id: user.id,
        body: body.trim(),
      })
      .select('id, chat_id, sender_id, body, created_at, sender:public_profiles!messages_sender_id_fkey(username)')
      .single();

    if (error) {
      throw new Error(friendlyError(error, 'Could not send message.'));
    }

    return {
      message: {
        id: data.id,
        chat_id: data.chat_id,
        sender_id: data.sender_id,
        sender_username: data.sender?.username || 'You',
        body: data.body,
        created_at: data.created_at,
      },
    };
  },

  subscribeToChatMessages(chatId, onInsert) {
    const channel = supabase
      .channel(`nexus-chat-${chatId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `chat_id=eq.${chatId}`,
        },
        (payload) => {
          onInsert(payload.new);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  },

  async getBlocks() {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('blocks')
      .select('blocked_id, created_at, blocked:public_profiles!blocks_blocked_id_fkey(username)')
      .eq('blocker_id', user.id)
      .order('created_at', { ascending: false });

    if (error) throw new Error(friendlyError(error, 'Could not load blocked users.'));
    return {
      blocks: (data || []).map((b) => ({
        user_id: b.blocked_id,
        username: b.blocked?.username || 'Member',
        created_at: b.created_at,
      })),
    };
  },

  async blockUser(userId) {
    const user = await requireSessionUser();
    const { error } = await supabase
      .from('blocks')
      .upsert({ blocker_id: user.id, blocked_id: userId }, { onConflict: 'blocker_id,blocked_id' });
    if (error) throw new Error(friendlyError(error, 'Could not block user.'));
    return { blocked: true };
  },

  async unblockUser(userId) {
    const user = await requireSessionUser();
    const { error } = await supabase
      .from('blocks')
      .delete()
      .eq('blocker_id', user.id)
      .eq('blocked_id', userId);
    if (error) throw new Error(friendlyError(error, 'Could not unblock user.'));
    return { blocked: false };
  },

  async reportUser(payload) {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('reports')
      .insert({
        reporter_id: user.id,
        reported_user_id: payload.reported_user_id,
        post_id: payload.post_id || null,
        request_id: payload.request_id || null,
        reason: payload.reason,
        details: payload.details || '',
      })
      .select()
      .single();

    if (error) throw new Error(friendlyError(error, 'Could not submit report.'));
    return { report: data };
  },

  async getMyReports() {
    const user = await requireSessionUser();
    const { data, error } = await supabase
      .from('reports')
      .select('*, reported:public_profiles!reports_reported_user_id_fkey(username)')
      .eq('reporter_id', user.id)
      .order('id', { ascending: false });

    if (error) throw new Error(friendlyError(error, 'Could not load reports.'));
    return {
      reports: (data || []).map((r) => ({
        ...r,
        reported_username: r.reported?.username || 'Member',
      })),
    };
  },
};
