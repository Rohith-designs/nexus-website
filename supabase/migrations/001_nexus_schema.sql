-- Nexus Community Exchange Schema for Supabase (PostgreSQL 17)
-- Enforces privacy, ownership, handover rules, and safety controls at the database level.

-- 1. Public Profiles (non-sensitive identity only: username)
CREATE TABLE IF NOT EXISTS public.public_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT username_length CHECK (length(btrim(username)) BETWEEN 2 AND 32)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_public_profiles_username_lower
  ON public.public_profiles (lower(username));

-- 2. Private Contact Details (strictly gated by RLS: self or accepted non-blocked exchange)
CREATE TABLE IF NOT EXISTS public.private_contacts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '' CHECK (length(name) <= 80),
  phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 32),
  full_address text NOT NULL DEFAULT '' CHECK (length(full_address) <= 240),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Posts (Needs & Resources)
CREATE TABLE IF NOT EXISTS public.posts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.public_profiles(id) ON DELETE CASCADE,
  post_type text NOT NULL CHECK (post_type IN ('need', 'resource')),
  title text NOT NULL CHECK (length(btrim(title)) > 0 AND length(title) <= 160),
  category text NOT NULL CHECK (length(btrim(category)) > 0 AND length(category) <= 80),
  description text NOT NULL CHECK (length(btrim(description)) > 0 AND length(description) <= 2000),
  general_area text NOT NULL CHECK (length(btrim(general_area)) > 0 AND length(general_area) <= 100),
  photo_url text,
  sharing_type text CHECK (
    (post_type = 'need' AND sharing_type IS NULL) OR
    (post_type = 'resource' AND sharing_type IN ('Donate', 'Lend', 'Exchange'))
  ),
  return_date date,
  status text NOT NULL CHECK (
    (post_type = 'need' AND status IN ('Open', 'Fulfilled')) OR
    (post_type = 'resource' AND status IN ('Available', 'Requested', 'Accepted', 'Given'))
  ),
  current_cycle integer NOT NULL DEFAULT 1 CHECK (current_cycle >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lend_requires_return_date CHECK (
    sharing_type IS DISTINCT FROM 'Lend' OR return_date IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_posts_author ON public.posts (author_id);
CREATE INDEX IF NOT EXISTS idx_posts_type_status ON public.posts (post_type, status);

-- 4. Saved Posts (Bookmarks)
CREATE TABLE IF NOT EXISTS public.saved_posts (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  post_id bigint NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_posts_post ON public.saved_posts (post_id);

-- 5. Blocks
CREATE TABLE IF NOT EXISTS public.blocks (
  blocker_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.public_profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.public_profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT blocks_not_self CHECK (blocker_id <> blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON public.blocks (blocked_id);

-- 6. Requests & Offers ("I can help")
CREATE TABLE IF NOT EXISTS public.requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id bigint NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  post_type text NOT NULL CHECK (post_type IN ('need', 'resource')),
  post_owner_id uuid NOT NULL REFERENCES public.public_profiles(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.public_profiles(id) ON DELETE CASCADE,
  cycle integer NOT NULL DEFAULT 1 CHECK (cycle >= 1),
  kind text NOT NULL CHECK (kind IN ('request', 'offer')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  handover_state text NOT NULL DEFAULT 'none' CHECK (handover_state IN ('none', 'given', 'returned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT requests_not_self CHECK (requester_id <> post_owner_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_request
  ON public.requests (post_id, requester_id, cycle)
  WHERE status IN ('pending', 'accepted');

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_accepted_resource_handover
  ON public.requests (post_id, cycle)
  WHERE post_type = 'resource' AND status = 'accepted';

CREATE INDEX IF NOT EXISTS idx_requests_owner ON public.requests (post_owner_id, status);
CREATE INDEX IF NOT EXISTS idx_requests_requester ON public.requests (requester_id, status);
CREATE INDEX IF NOT EXISTS idx_requests_post_cycle ON public.requests (post_id, cycle);

-- 7. Private Chats (auto-created on request/offer acceptance)
CREATE TABLE IF NOT EXISTS public.chats (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id bigint NOT NULL UNIQUE REFERENCES public.requests(id) ON DELETE CASCADE,
  user_a_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_b_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chats_users ON public.chats (user_a_id, user_b_id);
CREATE INDEX IF NOT EXISTS idx_chats_user_b ON public.chats (user_b_id);

-- 8. Private Messages
CREATE TABLE IF NOT EXISTS public.messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chat_id bigint NOT NULL REFERENCES public.chats(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.public_profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(btrim(body)) > 0 AND length(body) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_chat ON public.messages (chat_id, id);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON public.messages (sender_id);

-- 9. Private Safety Reports
CREATE TABLE IF NOT EXISTS public.reports (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.public_profiles(id) ON DELETE CASCADE,
  reported_user_id uuid NOT NULL REFERENCES public.public_profiles(id) ON DELETE CASCADE,
  post_id bigint REFERENCES public.posts(id) ON DELETE SET NULL,
  request_id bigint REFERENCES public.requests(id) ON DELETE SET NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) > 0 AND length(reason) <= 200),
  details text NOT NULL DEFAULT '' CHECK (length(details) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reports_not_self CHECK (reporter_id <> reported_user_id)
);

CREATE INDEX IF NOT EXISTS idx_reports_reporter ON public.reports (reporter_id);
CREATE INDEX IF NOT EXISTS idx_reports_reported ON public.reports (reported_user_id);
CREATE INDEX IF NOT EXISTS idx_reports_post ON public.reports (post_id);
CREATE INDEX IF NOT EXISTS idx_reports_request ON public.reports (request_id);

-- ============================================================
-- TRIGGERS FOR DATABASE-LEVEL EXCHANGE & SAFETY ENFORCEMENT
-- ============================================================

-- Auto-create public_profile and private_contacts on new auth user
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_username text;
BEGIN
  v_username := NULLIF(btrim(COALESCE(NEW.raw_user_meta_data->>'username', '')), '');
  IF v_username IS NULL THEN
    v_username := split_part(COALESCE(NEW.email, 'member'), '@', 1);
  END IF;

  INSERT INTO public.public_profiles (id, username)
  VALUES (NEW.id, left(v_username, 32))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.private_contacts (user_id, name)
  VALUES (NEW.id, left(v_username, 80))
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Validate username availability before signup
CREATE OR REPLACE FUNCTION public.is_username_available(p_username text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.public_profiles
    WHERE lower(username) = lower(btrim(p_username))
  );
$$;

-- Requests: validate insert invariants & populate canonical fields from post
CREATE OR REPLACE FUNCTION public.trg_requests_before_insert_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_post record;
BEGIN
  SELECT id, author_id, post_type, status, current_cycle
  INTO v_post
  FROM public.posts
  WHERE id = NEW.post_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Post not found';
  END IF;

  IF NEW.requester_id = v_post.author_id THEN
    RAISE EXCEPTION 'You cannot request or offer help on your own post';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE (b.blocker_id = NEW.requester_id AND b.blocked_id = v_post.author_id)
       OR (b.blocker_id = v_post.author_id AND b.blocked_id = NEW.requester_id)
  ) THEN
    RAISE EXCEPTION 'Action blocked between users';
  END IF;

  IF v_post.post_type = 'need' AND v_post.status <> 'Open' THEN
    RAISE EXCEPTION 'This need is already fulfilled';
  END IF;

  IF v_post.post_type = 'resource' AND v_post.status NOT IN ('Available', 'Requested') THEN
    RAISE EXCEPTION 'This resource is not available for new requests';
  END IF;

  NEW.post_type := v_post.post_type;
  NEW.post_owner_id := v_post.author_id;
  NEW.cycle := v_post.current_cycle;
  NEW.kind := CASE WHEN v_post.post_type = 'resource' THEN 'request' ELSE 'offer' END;
  NEW.status := 'pending';
  NEW.handover_state := 'none';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_requests_before_insert ON public.requests;
CREATE TRIGGER trg_requests_before_insert
  BEFORE INSERT ON public.requests
  FOR EACH ROW EXECUTE FUNCTION public.trg_requests_before_insert_fn();

-- Requests: after insert -> set Available resource to Requested
CREATE OR REPLACE FUNCTION public.trg_requests_after_insert_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.post_type = 'resource' THEN
    UPDATE public.posts
    SET status = 'Requested', updated_at = now()
    WHERE id = NEW.post_id AND status = 'Available';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_requests_after_insert ON public.requests;
CREATE TRIGGER trg_requests_after_insert
  AFTER INSERT ON public.requests
  FOR EACH ROW EXECUTE FUNCTION public.trg_requests_after_insert_fn();

-- Requests: before update -> enforce accept/reject invariants & blocks
CREATE OR REPLACE FUNCTION public.trg_requests_before_update_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_post record;
BEGIN
  IF OLD.status = 'accepted' AND NEW.status <> 'accepted' THEN
    RAISE EXCEPTION 'Accepted request status cannot be reverted';
  END IF;

  IF NEW.status = 'accepted' AND OLD.status = 'pending' THEN
    IF EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id = NEW.requester_id AND b.blocked_id = NEW.post_owner_id)
         OR (b.blocker_id = NEW.post_owner_id AND b.blocked_id = NEW.requester_id)
    ) THEN
      RAISE EXCEPTION 'Cannot accept request because a block exists between users';
    END IF;

    SELECT id, post_type, status INTO v_post FROM public.posts WHERE id = NEW.post_id;
    IF v_post.post_type = 'resource' AND v_post.status NOT IN ('Available', 'Requested') THEN
      RAISE EXCEPTION 'Only one person can be accepted for each handover';
    END IF;
    IF v_post.post_type = 'need' AND v_post.status <> 'Open' THEN
      RAISE EXCEPTION 'Need is already fulfilled';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_requests_before_update ON public.requests;
CREATE TRIGGER trg_requests_before_update
  BEFORE UPDATE ON public.requests
  FOR EACH ROW EXECUTE FUNCTION public.trg_requests_before_update_fn();

-- Requests: after update -> sync post status, auto-reject competing resource requests, open chat
CREATE OR REPLACE FUNCTION public.trg_requests_after_update_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_remaining integer;
BEGIN
  IF NEW.status = 'accepted' AND OLD.status = 'pending' THEN
    IF NEW.post_type = 'resource' THEN
      UPDATE public.requests
      SET status = 'rejected', updated_at = now()
      WHERE post_id = NEW.post_id
        AND cycle = NEW.cycle
        AND id <> NEW.id
        AND status = 'pending';

      UPDATE public.posts
      SET status = 'Accepted', updated_at = now()
      WHERE id = NEW.post_id;
    END IF;

    INSERT INTO public.chats (request_id, user_a_id, user_b_id)
    VALUES (NEW.id, NEW.post_owner_id, NEW.requester_id)
    ON CONFLICT (request_id) DO NOTHING;
  ELSIF NEW.status = 'rejected' AND OLD.status = 'pending' AND NEW.post_type = 'resource' THEN
    SELECT count(*) INTO v_remaining
    FROM public.requests
    WHERE post_id = NEW.post_id
      AND cycle = NEW.cycle
      AND status IN ('pending', 'accepted');

    IF v_remaining = 0 THEN
      UPDATE public.posts
      SET status = 'Available', updated_at = now()
      WHERE id = NEW.post_id AND status = 'Requested';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_requests_after_update ON public.requests;
CREATE TRIGGER trg_requests_after_update
  AFTER UPDATE OF status ON public.requests
  FOR EACH ROW EXECUTE FUNCTION public.trg_requests_after_update_fn();

-- Posts: guard status transitions & sync handover cycle on Given / Returned
CREATE OR REPLACE FUNCTION public.trg_posts_before_update_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.post_type = 'need' THEN
      IF NOT (OLD.status = 'Open' AND NEW.status = 'Fulfilled') THEN
        RAISE EXCEPTION 'Invalid status transition for need';
      END IF;
    ELSIF OLD.post_type = 'resource' THEN
      IF pg_trigger_depth() > 0 AND (
        (OLD.status = 'Available' AND NEW.status IN ('Requested', 'Accepted')) OR
        (OLD.status = 'Requested' AND NEW.status IN ('Available', 'Accepted'))
      ) THEN
        NULL;
      ELSIF OLD.status = 'Accepted' AND NEW.status = 'Given' THEN
        NULL;
      ELSIF OLD.status = 'Given' AND NEW.status = 'Available' AND OLD.sharing_type = 'Lend' THEN
        NEW.current_cycle := OLD.current_cycle + 1;
      ELSE
        RAISE EXCEPTION 'Invalid status transition for resource';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_posts_before_update ON public.posts;
CREATE TRIGGER trg_posts_before_update
  BEFORE UPDATE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.trg_posts_before_update_fn();

CREATE OR REPLACE FUNCTION public.trg_posts_after_update_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.post_type = 'resource' AND OLD.status = 'Accepted' AND NEW.status = 'Given' THEN
    UPDATE public.requests
    SET handover_state = 'given', updated_at = now()
    WHERE post_id = NEW.id AND cycle = OLD.current_cycle AND status = 'accepted';
  ELSIF OLD.post_type = 'resource' AND OLD.status = 'Given' AND NEW.status = 'Available' THEN
    UPDATE public.requests
    SET handover_state = 'returned', updated_at = now()
    WHERE post_id = NEW.id AND cycle = OLD.current_cycle AND status = 'accepted';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_posts_after_update ON public.posts;
CREATE TRIGGER trg_posts_after_update
  AFTER UPDATE OF status ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.trg_posts_after_update_fn();

-- Messages: enforce participant + accepted + non-blocked at trigger level
CREATE OR REPLACE FUNCTION public.trg_messages_before_insert_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_chat record;
BEGIN
  SELECT c.id, c.user_a_id, c.user_b_id, r.status AS req_status
  INTO v_chat
  FROM public.chats c
  JOIN public.requests r ON r.id = c.request_id
  WHERE c.id = NEW.chat_id;

  IF NOT FOUND OR v_chat.req_status <> 'accepted' THEN
    RAISE EXCEPTION 'Chat is not active';
  END IF;

  IF NEW.sender_id <> v_chat.user_a_id AND NEW.sender_id <> v_chat.user_b_id THEN
    RAISE EXCEPTION 'Only the two accepted participants can send messages';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE (b.blocker_id = v_chat.user_a_id AND b.blocked_id = v_chat.user_b_id)
       OR (b.blocker_id = v_chat.user_b_id AND b.blocked_id = v_chat.user_a_id)
  ) THEN
    RAISE EXCEPTION 'Messaging is disabled because one user blocked the other';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_before_insert ON public.messages;
CREATE TRIGGER trg_messages_before_insert
  BEFORE INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.trg_messages_before_insert_fn();

-- ============================================================
-- ROW LEVEL SECURITY (RLS) & EXPLICIT GRANTS
-- ============================================================

ALTER TABLE public.public_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

-- Explicit API role grants (required by Supabase Data API opt-in)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.public_profiles TO authenticated;
GRANT INSERT, UPDATE ON public.public_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.private_contacts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.posts TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.saved_posts TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.blocks TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.requests TO authenticated;
GRANT SELECT ON public.chats TO authenticated;
GRANT SELECT, INSERT ON public.messages TO authenticated;
GRANT SELECT, INSERT ON public.reports TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_username_available(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_requests_before_insert_fn() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_requests_after_insert_fn() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_requests_before_update_fn() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_requests_after_update_fn() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_posts_after_update_fn() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_messages_before_insert_fn() FROM PUBLIC, anon, authenticated;

-- public_profiles policies
CREATE POLICY "Authenticated users can read public usernames"
  ON public.public_profiles FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can insert own public profile"
  ON public.public_profiles FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY "Users can update own public profile"
  ON public.public_profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- private_contacts policies (strictly self or accepted & non-blocked peer)
CREATE POLICY "Users can read authorized private contacts"
  ON public.private_contacts FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR (
      EXISTS (
        SELECT 1 FROM public.requests r
        WHERE r.status = 'accepted'
          AND (
            (r.post_owner_id = (SELECT auth.uid()) AND r.requester_id = private_contacts.user_id) OR
            (r.requester_id = (SELECT auth.uid()) AND r.post_owner_id = private_contacts.user_id)
          )
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker_id = (SELECT auth.uid()) AND b.blocked_id = private_contacts.user_id)
           OR (b.blocker_id = private_contacts.user_id AND b.blocked_id = (SELECT auth.uid()))
      )
    )
  );

CREATE POLICY "Users can insert own private contact"
  ON public.private_contacts FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can update own private contact"
  ON public.private_contacts FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- posts policies
CREATE POLICY "Authenticated users can read non-blocked posts"
  ON public.posts FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = author_id
    OR EXISTS (
      SELECT 1 FROM public.requests r
      WHERE r.post_id = posts.id AND r.requester_id = (SELECT auth.uid())
    )
    OR NOT EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker_id = (SELECT auth.uid()) AND b.blocked_id = posts.author_id)
         OR (b.blocker_id = posts.author_id AND b.blocked_id = (SELECT auth.uid()))
    )
  );

CREATE POLICY "Users can create own posts"
  ON public.posts FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = author_id
    AND (
      (post_type = 'need' AND status = 'Open') OR
      (post_type = 'resource' AND status = 'Available')
    )
  );

CREATE POLICY "Authors can update own posts"
  ON public.posts FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = author_id)
  WITH CHECK ((SELECT auth.uid()) = author_id);

CREATE POLICY "Authors can delete own posts"
  ON public.posts FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = author_id);

-- saved_posts policies
CREATE POLICY "Users manage own saved posts"
  ON public.saved_posts FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users save posts"
  ON public.saved_posts FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users unsave posts"
  ON public.saved_posts FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- blocks policies
CREATE POLICY "Users see blocks involving them"
  ON public.blocks FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = blocker_id OR (SELECT auth.uid()) = blocked_id
  );

CREATE POLICY "Users can block others"
  ON public.blocks FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = blocker_id AND blocker_id <> blocked_id);

CREATE POLICY "Users can unblock those they blocked"
  ON public.blocks FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = blocker_id);

-- requests policies
CREATE POLICY "Participants can read their requests"
  ON public.requests FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = requester_id OR (SELECT auth.uid()) = post_owner_id
  );

CREATE POLICY "Users can send requests for others posts"
  ON public.requests FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = requester_id AND requester_id <> post_owner_id
  );

CREATE POLICY "Post owners can accept or reject requests"
  ON public.requests FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = post_owner_id)
  WITH CHECK ((SELECT auth.uid()) = post_owner_id);

-- chats policies
CREATE POLICY "Chat participants can read their chats"
  ON public.chats FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_a_id OR (SELECT auth.uid()) = user_b_id
  );

-- messages policies
CREATE POLICY "Chat participants can read messages"
  ON public.messages FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chats c
      WHERE c.id = messages.chat_id
        AND (c.user_a_id = (SELECT auth.uid()) OR c.user_b_id = (SELECT auth.uid()))
    )
  );

CREATE POLICY "Accepted non-blocked participants can send messages"
  ON public.messages FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = sender_id
    AND EXISTS (
      SELECT 1 FROM public.chats c
      JOIN public.requests r ON r.id = c.request_id
      WHERE c.id = messages.chat_id
        AND r.status = 'accepted'
        AND (c.user_a_id = (SELECT auth.uid()) OR c.user_b_id = (SELECT auth.uid()))
        AND NOT EXISTS (
          SELECT 1 FROM public.blocks b
          WHERE (b.blocker_id = c.user_a_id AND b.blocked_id = c.user_b_id)
             OR (b.blocker_id = c.user_b_id AND b.blocked_id = c.user_a_id)
        )
    )
  );

-- reports policies (strictly private to reporter)
CREATE POLICY "Reporters can read only their own reports"
  ON public.reports FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = reporter_id);

CREATE POLICY "Users can submit reports"
  ON public.reports FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = reporter_id AND reporter_id <> reported_user_id);

-- Enable Realtime on messages for live chat across devices
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;

-- ============================================================
-- STORAGE BUCKET & POLICIES FOR ITEM PHOTOS
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'item-photos',
  'item-photos',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Anyone can view item photos"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'item-photos');

CREATE POLICY "Authenticated users can upload own item photos"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'item-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

CREATE POLICY "Users can update own item photos"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'item-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  )
  WITH CHECK (
    bucket_id = 'item-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

CREATE POLICY "Users can delete own item photos"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'item-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );
