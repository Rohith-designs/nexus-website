# Nexus — Community Resource & Need Exchange

**Share what's idle, find what you need.**

Nexus is a mobile-first community platform backed by **Supabase** (PostgreSQL with Row-Level Security, Supabase Auth, Supabase Storage, and Realtime) where neighbors post what they need, share items they no longer use (`Donate`, `Lend`, or `Exchange`), browse by general area, and keep phone numbers and full addresses private until both sides agree to connect.

## Architecture & Database-Level Security

- **Authentication**: Supabase Auth (`email` + `password`, `public.public_profiles` + `public.private_contacts` created via `on_auth_user_created` trigger).
- **Privacy & Safety**:
  - `public.public_profiles` exposes only `id` and `username`; private `name`, `phone`, and `full_address` live in `public.private_contacts`, whose Postgres RLS policy restricts `SELECT` exclusively to self or an accepted, non-blocked exchange partner.
  - Partial unique indexes enforce one active request per user per handover cycle (`idx_unique_active_request`) and at most one accepted person per resource handover (`idx_one_accepted_resource_handover`).
  - `CHECK` constraints enforce required `return_date` for `Lend` listings.
  - Postgres triggers enforce self-request prevention, block enforcement across requests/acceptances/messages, handover status transitions (`Available` -> `Requested` -> `Accepted` -> `Given` -> `Available` on return), and automatic private chat creation.
  - `public.reports` RLS restricts `SELECT` strictly to `reporter_id = auth.uid()`.
- **Photo Storage**: Supabase Storage bucket `item-photos` with folder-scoped RLS policies (`auth.uid()::text`) and 5 MB image limits.
- **Realtime Chat**: `public.messages` published to `supabase_realtime` for live cross-device messaging.

## Setup & Running Locally

### 1. Environment Variables
Copy `.env.example` to `.env` and fill in your Supabase Project URL and Publishable Key:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

### 2. Install, Build & Run
```bash
npm install
npm run build
npm start
```
Then open `http://localhost:3000` (or `npm run dev` for Vite HMR dev server).

### Sample Community Accounts (password: `password123`)
- `maya@nexus.example.com` (`maya_k`, Indiranagar)
- `liam@nexus.example.com` (`liam_chen`, Northside)
- `priya@nexus.example.com` (`priya_s`, Downtown)
- `daniel@nexus.example.com` (`daniel_r`, South End)

### Run Live Supabase End-to-End Verification
```bash
npm test
```

## Deploy to Vercel

Import this repository into Vercel using the project root. Vercel detects Vite automatically; use `npm run build` as the build command and `dist` as the output directory.

Set these environment variables for the Production environment:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

In Supabase Authentication URL Configuration, set the deployed site URL and add the deployed URL to the redirect allow list. Keep the Supabase service-role key out of Vercel's client-side environment variables.
