import { supabase, isLiveSupabase } from './supabase';
import type { PaperTheme, SharedNote } from '../types';

const LOCAL_SHARES_KEY = 'hissclub_shared_notes_v1';

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomKey(len = 24): string {
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => (b % 36).toString(36)).join('');
}

function loadLocalShares(): Record<string, SharedNote & { edit_key_hash: string }> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_SHARES_KEY) || '{}');
  } catch {
    return {};
  }
}

export const isShareLive = isLiveSupabase;

export async function publishQuietNote(params: {
  title: string;
  content: string;
  theme: PaperTheme;
}): Promise<{ slug: string; url: string; editKey: string }> {
  const editKey = randomKey(24);
  const editKeyHash = await sha256Hex(editKey);

  if (supabase) {
    const { data, error } = await supabase.rpc('publish_shared_note', {
      p_title: params.title,
      p_content: params.content,
      p_theme: params.theme,
      p_edit_key_hash: editKeyHash,
    });
    if (error) throw new Error(error.message);
    const slug = (data as { slug: string }).slug;
    return { slug, url: `${window.location.origin}/p/${slug}`, editKey };
  }

  // Local instant preview fallback (works with zero backend setup!)
  const slug = randomKey(8);
  const db = loadLocalShares();
  const now = new Date().toISOString();
  db[slug] = {
    slug,
    title: params.title.trim(),
    content: params.content,
    theme: params.theme,
    created_at: now,
    updated_at: now,
    edit_key_hash: editKeyHash,
  };
  localStorage.setItem(LOCAL_SHARES_KEY, JSON.stringify(db));
  return { slug, url: `${window.location.origin}/p/${slug}`, editKey };
}

export async function fetchSharedNote(slug: string): Promise<SharedNote | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (supabase) {
    const { data, error } = await supabase.rpc('get_shared_note', { p_slug: cleanSlug });
    if (error || !data) return null;
    return data as SharedNote;
  }
  const db = loadLocalShares();
  const found = db[cleanSlug];
  if (!found) return null;
  return {
    slug: found.slug,
    title: found.title,
    content: found.content,
    theme: found.theme,
    created_at: found.created_at,
    updated_at: found.updated_at,
  };
}
