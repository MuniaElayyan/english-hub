-- ═════════════════════════════════════════════════════════════
--  English Hub — cloud library (run in Supabase → SQL Editor)
--  Safe to run again on an existing project (it upgrades it).
--
--  >>> STEP 1: replace  muniaelayyan2024@gmail.com  below (line marked ★) with the
--  >>>         e-mail of the ONE account that may edit the site.
--
--  Result: everyone can READ · only that e-mail can add / edit / delete.
-- ═════════════════════════════════════════════════════════════

create table if not exists public.library (
  id          uuid primary key,
  kind        text not null,
  folder_key  text not null,
  data        jsonb not null default '{}'::jsonb,
  file_path   text,
  thumb_path  text,
  created_at  timestamptz not null default now()
);
create index if not exists library_folder_idx on public.library (folder_key);

-- kinds: item / folder / grade (what you add) · override (edits of built-in cards)
--        text (edited site texts) · setting (teacher info, hero video, photos)
alter table public.library drop constraint if exists library_kind_check;
alter table public.library add constraint library_kind_check
  check (kind in ('item', 'folder', 'grade', 'override', 'text', 'setting'));

-- ★ the only account allowed to change anything ★
create or replace function public.is_admin() returns boolean
language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = lower('muniaelayyan2024@gmail.com')
$$;

alter table public.library enable row level security;

drop policy if exists "library read"   on public.library;
drop policy if exists "library insert" on public.library;
drop policy if exists "library update" on public.library;
drop policy if exists "library delete" on public.library;
create policy "library read"   on public.library for select using (true);
create policy "library insert" on public.library for insert to authenticated with check (public.is_admin());
create policy "library update" on public.library for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "library delete" on public.library for delete to authenticated using (public.is_admin());

-- Storage bucket (public = students can open the files without an account)
insert into storage.buckets (id, name, public)
values ('materials', 'materials', true)
on conflict (id) do update set public = true;

drop policy if exists "materials read"   on storage.objects;
drop policy if exists "materials insert" on storage.objects;
drop policy if exists "materials update" on storage.objects;
drop policy if exists "materials delete" on storage.objects;
create policy "materials read"   on storage.objects for select using (bucket_id = 'materials');
create policy "materials insert" on storage.objects for insert to authenticated with check (bucket_id = 'materials' and public.is_admin());
create policy "materials update" on storage.objects for update to authenticated using (bucket_id = 'materials' and public.is_admin());
create policy "materials delete" on storage.objects for delete to authenticated using (bucket_id = 'materials' and public.is_admin());

-- ALSO (Supabase dashboard): Authentication → Sign In / Providers → turn OFF
-- "Allow new users to sign up", then add yourself in Authentication → Users → "Add user".
-- Even if someone did register, is_admin() above would still refuse every change.
