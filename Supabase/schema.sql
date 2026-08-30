-- =============================================================================
-- Trading Journal — Supabase Schema
-- Run this in Supabase SQL Editor (Project > SQL Editor > New query)
-- =============================================================================

-- 1. Profiles (extends Supabase auth.users)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text default 'Trader',
  role text default 'user',
  onboarding_completed_at timestamptz,
  created_at timestamptz default now()
);

-- 2. Accounts (e.g. "Personal", "Prop Firm 1")
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Personal',
  starting_balance numeric default 0,
  created_at timestamptz default now()
);

-- 3. Playbooks (strategy definitions)
create table public.playbooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  market text,
  session text,
  setup_rules text[] default '{}',
  entry_checklist text[] default '{}',
  invalidation_rules text[] default '{}',
  management_rules text[] default '{}',
  mistake_warnings text[] default '{}',
  example_notes text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 4. Trades
create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id uuid references public.accounts(id) on delete set null,
  playbook_id uuid references public.playbooks(id) on delete set null,

  -- Core ticket fields
  title text,
  asset text,
  direction text check (direction in ('Long', 'Short', 'No Trade')),
  outcome text check (outcome in ('Win', 'Loss', 'BE', 'Missed', 'No Trade')),
  pnl numeric,
  pnl_raw text,
  rr numeric,
  rr_raw text,
  rating text,
  strategy text,
  session text,
  emotion text,
  trade_date date default current_date,
  entry_time text,
  exit_time text,

  -- Tags
  setup_tags text[] default '{}',
  mistake_tags text[] default '{}',
  tags text[] default '{}',

  -- Extended trade details
  setup_name text,
  entry_reason text,
  exit_reason text,
  planned_target text,
  planned_stop text,
  actual_exit text,
  followed_plan_score numeric,
  lesson text,

  -- Professional Trade Entry Expansion
  entry_price numeric,
  exit_price numeric,
  position_size numeric,
  commission numeric,
  fees numeric,
  slippage numeric,
  planned_risk_usd numeric,
  planned_risk_pct numeric,
  planned_rr numeric,
  pnl_pct numeric,
  hold_duration text,
  timeframe text,
  market_condition text,
  confidence_before text,
  confidence_after text,
  emotion_before text,
  emotion_after text,
  trade_thesis text,

  -- Notes and review
  notes text,
  review_status text default 'needs_review',
  sections jsonb default '{}',
  answers jsonb default '{}',

  -- Playbook denormalization
  playbook_name text,

  -- Screenshot reference
  primary_screenshot_id uuid,

  -- Notion import tracking
  notion_page_id text,
  notion_url text,
  imported_from text,

  -- Timestamps
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 5. Screenshots (files live in Storage bucket, this table stores metadata)
create table public.screenshots (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references public.trades(id) on delete cascade,
  storage_path text not null,
  kind text default 'execution',
  sort_order int default 0,
  name text,
  mime_type text default 'image/png',
  size int default 0,
  created_at timestamptz default now()
);

-- 6. Records (daily entries + weekly analyses — generic collection store)
create table public.records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  collection text not null check (collection in ('entries', 'analyses')),
  data jsonb not null default '{}',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 7. Settings (one row per user)
create table public.settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  app_name text default 'My Trading Journal',
  trading_rules jsonb default '[]',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);


-- =============================================================================
-- Row Level Security — every table is private to its owner
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.playbooks enable row level security;
alter table public.trades enable row level security;
alter table public.screenshots enable row level security;
alter table public.records enable row level security;
alter table public.settings enable row level security;

-- Profiles
create policy "profiles_select" on public.profiles for select using (auth.uid() = id);
create policy "profiles_insert" on public.profiles for insert with check (auth.uid() = id);
create policy "profiles_update" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "profiles_delete" on public.profiles for delete using (auth.uid() = id);

-- Accounts
create policy "accounts_select" on public.accounts for select using (auth.uid() = user_id);
create policy "accounts_insert" on public.accounts for insert with check (auth.uid() = user_id);
create policy "accounts_update" on public.accounts for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "accounts_delete" on public.accounts for delete using (auth.uid() = user_id);

-- Playbooks
create policy "playbooks_select" on public.playbooks for select using (auth.uid() = user_id);
create policy "playbooks_insert" on public.playbooks for insert with check (auth.uid() = user_id);
create policy "playbooks_update" on public.playbooks for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "playbooks_delete" on public.playbooks for delete using (auth.uid() = user_id);

-- Trades
create policy "trades_select" on public.trades for select using (auth.uid() = user_id);
create policy "trades_insert" on public.trades for insert with check (auth.uid() = user_id);
create policy "trades_update" on public.trades for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "trades_delete" on public.trades for delete using (auth.uid() = user_id);

-- Screenshots (scoped via parent trade owner)
create policy "screenshots_select" on public.screenshots for select
  using (exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()));
create policy "screenshots_insert" on public.screenshots for insert
  with check (exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()));
create policy "screenshots_update" on public.screenshots for update
  using (exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()));
create policy "screenshots_delete" on public.screenshots for delete
  using (exists (select 1 from public.trades t where t.id = trade_id and t.user_id = auth.uid()));

-- Records
create policy "records_select" on public.records for select using (auth.uid() = user_id);
create policy "records_insert" on public.records for insert with check (auth.uid() = user_id);
create policy "records_update" on public.records for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "records_delete" on public.records for delete using (auth.uid() = user_id);

-- Settings
create policy "settings_select" on public.settings for select using (auth.uid() = user_id);
create policy "settings_insert" on public.settings for insert with check (auth.uid() = user_id);
create policy "settings_update" on public.settings for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "settings_delete" on public.settings for delete using (auth.uid() = user_id);


-- =============================================================================
-- Indexes for common query patterns
-- =============================================================================

create index idx_trades_user_id on public.trades(user_id);
create index idx_trades_trade_date on public.trades(user_id, trade_date desc);
create index idx_screenshots_trade_id on public.screenshots(trade_id);
create index idx_records_user_collection on public.records(user_id, collection);
create index idx_accounts_user_id on public.accounts(user_id);
create index idx_playbooks_user_id on public.playbooks(user_id);


-- =============================================================================
-- Auto-create profile + default account + settings row on signup
-- =============================================================================

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, display_name) values (new.id, coalesce(new.raw_user_meta_data->>'display_name', 'Trader'));
  insert into public.accounts (user_id, name) values (new.id, 'Personal');
  insert into public.settings (user_id) values (new.id);
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();


-- =============================================================================
-- Supabase Storage — screenshots bucket
-- =============================================================================
-- NOTE: Create the bucket via Supabase Dashboard or CLI:
--   Bucket name: screenshots
--   Public: false
--   File size limit: 20 MB (20971520 bytes)
--   Allowed MIME types: image/png, image/jpeg, image/webp, image/gif
--
-- Then run these Storage policies:

-- Users can upload to their own folder
create policy "screenshots_storage_insert"
on storage.objects for insert
with check (
  bucket_id = 'screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- Users can read their own screenshots
create policy "screenshots_storage_select"
on storage.objects for select
using (
  bucket_id = 'screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- Users can update their own screenshots
create policy "screenshots_storage_update"
on storage.objects for update
using (
  bucket_id = 'screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- Users can delete their own screenshots
create policy "screenshots_storage_delete"
on storage.objects for delete
using (
  bucket_id = 'screenshots'
  and (storage.foldername(name))[1] = auth.uid()::text
);
