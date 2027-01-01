import { supabase, isLiveSupabase } from './supabase';
import type { PaperTheme, SharedNote } from '../types';

const LOCAL_SHARES_KEY = 'hissclub_shared_notes_v1';
const SLUG_RE = /^[a-z0-9]{4,32}$/;
const ALLOWED_THEMES = new Set<PaperTheme>([
  'cream',
  'sepia',
  'sage',
  'sky',
  'blush',
  'paper',
  'night',
  'slate',
]);

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomKey(len = 24): string {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  const out: string[] = [];
  const buf = new Uint8Array(len * 2);
  while (out.length < len) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && out.length < len; i++) {
      // Rejection sampling below 252 (36 * 7) eliminates modulo bias.
      if (buf[i] < 252) out.push(alphabet[buf[i] % 36]);
    }
  }
  return out.join('');
}

function sanitizeTheme(theme: unknown): PaperTheme {
  return typeof theme === 'string' && ALLOWED_THEMES.has(theme as PaperTheme)
    ? (theme as PaperTheme)
    : 'cream';
}

function loadLocalShares(): Record<string, SharedNote & { edit_key_hash: string }> {
  const safeDb: Record<string, SharedNote & { edit_key_hash: string }> = Object.create(null);
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LOCAL_SHARES_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return safeDb;
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!SLUG_RE.test(key) || !val || typeof val !== 'object' || Array.isArray(val)) continue;
      const entry = val as Record<string, unknown>;
      if (
        typeof entry.title !== 'string' ||
        typeof entry.content !== 'string' ||
        typeof entry.created_at !== 'string' ||
        typeof entry.updated_at !== 'string' ||
        typeof entry.edit_key_hash !== 'string'
      ) {
        continue;
      }
      safeDb[key] = {
        slug: key,
        title: entry.title,
        content: entry.content,
        theme: sanitizeTheme(entry.theme),
        created_at: entry.created_at,
        updated_at: entry.updated_at,
        edit_key_hash: entry.edit_key_hash,
      };
    }
    return safeDb;
  } catch {
    return safeDb;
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
  const theme = sanitizeTheme(params.theme);

  if (supabase) {
    const { data, error } = await supabase.rpc('publish_shared_note', {
      p_title: params.title,
      p_content: params.content,
      p_theme: theme,
      p_edit_key_hash: editKeyHash,
    });
    if (error) throw new Error(error.message);
    const slug = String((data as { slug?: unknown })?.slug || '');
    if (!SLUG_RE.test(slug)) throw new Error('Invalid share slug');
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
    theme,
    created_at: now,
    updated_at: now,
    edit_key_hash: editKeyHash,
  };
  localStorage.setItem(LOCAL_SHARES_KEY, JSON.stringify(db));
  return { slug, url: `${window.location.origin}/p/${slug}`, editKey };
}

export async function fetchSharedNote(slug: string): Promise<SharedNote | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!SLUG_RE.test(cleanSlug)) return null;
  if (supabase) {
    const { data, error } = await supabase.rpc('get_shared_note', { p_slug: cleanSlug });
    if (error || !data || typeof data !== 'object') return null;
    const raw = data as Record<string, unknown>;
    if (
      typeof raw.title !== 'string' ||
      typeof raw.content !== 'string' ||
      typeof raw.created_at !== 'string' ||
      typeof raw.updated_at !== 'string'
    ) {
      return null;
    }
    return {
      slug: cleanSlug,
      title: raw.title,
      content: raw.content,
      theme: sanitizeTheme(raw.theme),
      created_at: raw.created_at,
      updated_at: raw.updated_at,
    };
  }
  const db = loadLocalShares();
  if (!Object.hasOwn(db, cleanSlug)) return null;
  const found = db[cleanSlug];
  if (!found) return null;
  return {
    slug: found.slug,
    title: found.title,
    content: found.content,
    theme: sanitizeTheme(found.theme),
    created_at: found.created_at,
    updated_at: found.updated_at,
  };
}
