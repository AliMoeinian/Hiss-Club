-- ============================================================================
-- HissClub (هیس‌کلاب) — Ultra-Light Backend for "لینک انتشار ساکت"
-- ============================================================================
-- ONLY ONE TABLE. No user accounts, no passwords, no heavy database.
-- Users write completely locally in their browser (local-first).
-- This table is used ONLY when a user clicks "انتشار لینک ساکت" to share a
-- clean, ad-free, read-only Persian sheet (`hissclub.ir/p/:slug`).
-- ============================================================================

create table if not exists public.shared_notes (
  slug text primary key check (slug ~ '^[a-z0-9]{6,16}$'),
  title text not null default '' check (char_length(title) <= 160),
  content text not null check (char_length(content) between 1 and 80000),
  theme text not null default 'cream' check (theme in ('cream', 'sage', 'paper', 'night')),
  edit_key_hash text not null, -- SHA-256 hash so only original author can update/delete
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_shared_notes_created on public.shared_notes (created_at desc);

alter table public.shared_notes enable row level security;

-- Anyone with the exact slug can read a published quiet note (never expose edit_key_hash!)
revoke select, insert, update, delete on public.shared_notes from anon, authenticated;

create or replace function public.get_shared_note(p_slug text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'slug', slug,
    'title', title,
    'content', content,
    'theme', theme,
    'created_at', created_at,
    'updated_at', updated_at
  )
  from public.shared_notes
  where slug = lower(btrim(p_slug))
  limit 1;
$$;

create or replace function public.publish_shared_note(
  p_title text,
  p_content text,
  p_theme text default 'cream',
  p_edit_key_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_clean_title text := left(btrim(coalesce(p_title, '')), 160);
  v_clean_theme text := case when p_theme in ('cream','sage','paper','night') then p_theme else 'cream' end;
begin
  if char_length(btrim(coalesce(p_content, ''))) < 1 then
    raise exception 'متن خالی قابل انتشار نیست.';
  end if;
  if char_length(p_content) > 80000 then
    raise exception 'طول متن بیش از حد مجاز است.';
  end if;
  if p_edit_key_hash is null or char_length(p_edit_key_hash) < 32 then
    raise exception 'کلید امنیتی نامعتبر است.';
  end if;

  -- Generate unguessable short slug
  v_slug := lower(substring(encode(gen_random_bytes(6), 'hex') from 1 for 10));

  insert into public.shared_notes (slug, title, content, theme, edit_key_hash)
  values (v_slug, v_clean_title, p_content, v_clean_theme, p_edit_key_hash);

  return jsonb_build_object('slug', v_slug);
end;
$$;

create or replace function public.delete_shared_note(p_slug text, p_edit_key_hash text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int;
begin
  delete from public.shared_notes
  where slug = lower(btrim(p_slug)) and edit_key_hash = p_edit_key_hash;
  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

grant execute on function public.get_shared_note(text) to anon, authenticated;
grant execute on function public.publish_shared_note(text, text, text, text) to anon, authenticated;
grant execute on function public.delete_shared_note(text, text) to anon, authenticated;
