import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import type { BoardBackgroundMode } from './boardTypes';

export interface SharedBoardSnapshot {
  v: 1;
  title: string;
  backgroundMode: BoardBackgroundMode;
  elements: readonly Record<string, unknown>[];
}

const HASH_PREFIX = 'board=';
const MAX_HASH_CHARS = 120_000;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded =
    b64url.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (b64url.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Compresses a board snapshot into a URL-safe hash string using zlib (fflate).
 * Returns `{ url, byteLength, truncated }` so the caller can show helpful feedback.
 */
export function buildBoardShareUrl(
  snapshot: Omit<SharedBoardSnapshot, 'v'>,
  options: { readOnly: boolean; origin?: string; pathname?: string },
): { url: string; encodedLength: number; tooLarge: boolean } {
  const visibleElements = snapshot.elements.filter((el) => !el.isDeleted);
  const payload: SharedBoardSnapshot = {
    v: 1,
    title: snapshot.title || 'Untitled Board',
    backgroundMode: snapshot.backgroundMode || 'blank',
    elements: visibleElements,
  };

  const jsonBytes = strToU8(JSON.stringify(payload));
  const compressed = zlibSync(jsonBytes, { level: 6 });
  const encoded = bytesToBase64Url(compressed);

  const origin =
    options.origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const pathname = options.pathname ?? '/board';
  const query = options.readOnly ? '?mode=view' : '';

  if (encoded.length > MAX_HASH_CHARS) {
    return {
      url: `${origin}${pathname}${query}`,
      encodedLength: encoded.length,
      tooLarge: true,
    };
  }

  return {
    url: `${origin}${pathname}${query}#${HASH_PREFIX}${encoded}`,
    encodedLength: encoded.length,
    tooLarge: false,
  };
}

/**
 * Extracts and decompresses a shared board snapshot from `window.location.hash`
 * if present (`#board=<base64url-zlib>`). Returns `null` when absent or invalid.
 */
export function parseSharedBoardFromHash(hash: string): SharedBoardSnapshot | null {
  const clean = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!clean.startsWith(HASH_PREFIX)) return null;
  const encoded = clean.slice(HASH_PREFIX.length).trim();
  if (!encoded) return null;

  try {
    const compressed = base64UrlToBytes(encoded);
    const jsonStr = strFromU8(unzlibSync(compressed));
    const parsed = JSON.parse(jsonStr) as Partial<SharedBoardSnapshot>;
    if (!parsed || !Array.isArray(parsed.elements)) return null;
    const bg: BoardBackgroundMode =
      parsed.backgroundMode === 'dots' || parsed.backgroundMode === 'grid'
        ? parsed.backgroundMode
        : 'blank';
    return {
      v: 1,
      title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : 'Shared Board',
      backgroundMode: bg,
      elements: parsed.elements,
    };
  } catch {
    return null;
  }
}
