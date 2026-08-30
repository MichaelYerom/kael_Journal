-- =============================================================================
-- Safe Schema Completion Script
-- This script applies all RLS policies, indexes, triggers, and storage policies 
-- safely without attempting to recreate existing tables.
-- Run this in Supabase SQL Editor (Project > SQL Editor > New query)
-- =============================================================================

-- Enable RLS (Idempotent)
alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.playbooks enable row level security;
alter table public.trades enable row level security;
alter table public.screenshots enable row level security;
alter table public.records enable row level security;
alter table public.settings enable row level security;

-- Drop existing policies if any, then recreate (Idempotent)
DO $$
BEGIN
    -- Profiles
    DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
    DROP POLICY IF EXISTS "profiles_insert" ON public.profiles;
    DROP POLICY IF EXISTS "profiles_update" ON public.profiles;
    DROP POLICY IF EXISTS "profiles_delete" ON public.profiles;
    
    -- Accounts
    DROP POLICY IF EXISTS "accounts_select" ON public.accounts;
    DROP POLICY IF EXISTS "accounts_insert" ON public.accounts;
    DROP POLICY IF EXISTS "accounts_update" ON public.accounts;
    DROP POLICY IF EXISTS "accounts_delete" ON public.accounts;
    
    -- Playbooks
    DROP POLICY IF EXISTS "playbooks_select" ON public.playbooks;
    DROP POLICY IF EXISTS "playbooks_insert" ON public.playbooks;
    DROP POLICY IF EXISTS "playbooks_update" ON public.playbooks;
    DROP POLICY IF EXISTS "playbooks_delete" ON public.playbooks;
    
    -- Trades
    DROP POLICY IF EXISTS "trades_select" ON public.trades;
    DROP POLICY IF EXISTS "trades_insert" ON public.trades;
    DROP POLICY IF EXISTS "trades_update" ON public.trades;
    DROP POLICY IF EXISTS "trades_delete" ON public.trades;
    
    -- Screenshots
    DROP POLICY IF EXISTS "screenshots_select" ON public.screenshots;
    DROP POLICY IF EXISTS "screenshots_insert" ON public.screenshots;
    DROP POLICY IF EXISTS "screenshots_update" ON public.screenshots;
    DROP POLICY IF EXISTS "screenshots_delete" ON public.screenshots;
    
    -- Records
    DROP POLICY IF EXISTS "records_select" ON public.records;
    DROP POLICY IF EXISTS "records_insert" ON public.records;
    DROP POLICY IF EXISTS "records_update" ON public.records;
    DROP POLICY IF EXISTS "records_delete" ON public.records;
    
    -- Settings
    DROP POLICY IF EXISTS "settings_select" ON public.settings;
    DROP POLICY IF EXISTS "settings_insert" ON public.settings;
    DROP POLICY IF EXISTS "settings_update" ON public.settings;
    DROP POLICY IF EXISTS "settings_delete" ON public.settings;
END
$$;

-- Create Policies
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

-- Storage Policies (Need to drop them first via DO block, but storage.objects might not be supported in DO block easily if schema is missing, so we just recreate safely using SQL)
DO $$
BEGIN
    DROP POLICY IF EXISTS "screenshots_storage_insert" ON storage.objects;
    DROP POLICY IF EXISTS "screenshots_storage_select" ON storage.objects;
    DROP POLICY IF EXISTS "screenshots_storage_update" ON storage.objects;
    DROP POLICY IF EXISTS "screenshots_storage_delete" ON storage.objects;
EXCEPTION
    WHEN undefined_table THEN
        -- Ignore if storage schema doesn't exist
        NULL;
END
$$;

create policy "screenshots_storage_insert" on storage.objects for insert with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "screenshots_storage_select" on storage.objects for select using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "screenshots_storage_update" on storage.objects for update using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "screenshots_storage_delete" on storage.objects for delete using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- Create Indexes (IF NOT EXISTS is safe in Postgres)
create index if not exists idx_trades_user_id on public.trades(user_id);
create index if not exists idx_trades_trade_date on public.trades(user_id, trade_date desc);
create index if not exists idx_screenshots_trade_id on public.screenshots(trade_id);
create index if not exists idx_records_user_collection on public.records(user_id, collection);
create index if not exists idx_accounts_user_id on public.accounts(user_id);
create index if not exists idx_playbooks_user_id on public.playbooks(user_id);

-- Trigger Function (OR REPLACE is safe)
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, display_name) values (new.id, coalesce(new.raw_user_meta_data->>'display_name', 'Trader'));
  insert into public.accounts (user_id, name) values (new.id, 'Personal');
  insert into public.settings (user_id) values (new.id);
  return new;
end;
$$ language plpgsql security definer;

-- Trigger (Drop and create is safe)
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
