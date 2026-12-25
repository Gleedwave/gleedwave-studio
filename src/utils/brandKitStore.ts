import { useCallback, useEffect, useState } from 'react';
import { ensureFontLoaded } from './fontLibrary';

export type WatermarkPosition =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'center';

export interface SharedBrandKit {
  id: string;
  userId: string;
  name: string;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    neutrals: string[];
  };
  fonts: {
    heading: string;
    body: string;
    mono: string;
  };
  assets: {
    logoLight: string | null;
    logoDark: string | null;
    watermark: string | null;
  };
  watermarkDefaults: {
    position: WatermarkPosition;
    opacity: number; // 0.1..1
    scale: number; // 0.06..0.45 (fraction of output width)
  };
  updatedAt: number;
}

export interface BrandKitCollectionState {
  userId: string;
  activeBrandId: string;
  kits: SharedBrandKit[];
  remoteStatus: 'local' | 'syncing' | 'synced' | 'error';
  lastSyncedAt: number | null;
}

const STORAGE_KEY = 'gleedwave_shared_brand_kits_v1';
const CHANGED_EVENT = 'gleedwave:shared-brand-kit-changed';

export const STUDIO_API_URL =
  (
    (import.meta.env.VITE_STUDIO_API_URL as string | undefined) ||
    (import.meta.env.VITE_DRIVE_API_URL as string | undefined) ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');

export const DEFAULT_SHARED_BRAND_KIT: SharedBrandKit = {
  id: 'brand-gleedwave-core',
  userId: 'dingnoei',
  name: 'Gleedwave Core',
  colors: {
    primary: '#2563eb',
    secondary: '#0f172a',
    accent: '#38bdf8',
    neutrals: ['#f8fafc', '#e2e8f0', '#475569', '#0b1120'],
  },
  fonts: {
    heading: '"Syne", "Avenir Next", "Arial Black", sans-serif',
    body: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    mono: '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace',
  },
  assets: {
    logoLight: null,
    logoDark: null,
    watermark: null,
  },
  watermarkDefaults: {
    position: 'bottom-right',
    opacity: 0.72,
    scale: 0.14,
  },
  updatedAt: Date.now(),
};

const DEFAULT_COLLECTION: BrandKitCollectionState = {
  userId: 'dingnoei',
  activeBrandId: DEFAULT_SHARED_BRAND_KIT.id,
  kits: [
    DEFAULT_SHARED_BRAND_KIT,
    {
      id: 'brand-editorial-sand',
      userId: 'dingnoei',
      name: 'Editorial Sand',
      colors: {
        primary: '#1c1917',
        secondary: '#57534e',
        accent: '#d97706',
        neutrals: ['#faf7f2', '#e7e0d3', '#44403c', '#18181b'],
      },
      fonts: {
        heading: '"Playfair Display", Georgia, "Times New Roman", serif',
        body: '"DM Sans", "Helvetica Neue", Arial, sans-serif',
        mono: '"IBM Plex Mono", ui-monospace, Menlo, monospace',
      },
      assets: {
        logoLight: null,
        logoDark: null,
        watermark: null,
      },
      watermarkDefaults: {
        position: 'bottom-left',
        opacity: 0.65,
        scale: 0.12,
      },
      updatedAt: Date.now() - 3600_000,
    },
  ],
  remoteStatus: 'local',
  lastSyncedAt: null,
};

function readCollection(): BrandKitCollectionState {
  if (typeof window === 'undefined') return DEFAULT_COLLECTION;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_COLLECTION;
    const parsed = JSON.parse(raw) as Partial<BrandKitCollectionState>;
    const kits =
      Array.isArray(parsed.kits) && parsed.kits.length > 0
        ? parsed.kits.map((k) => ({
            ...DEFAULT_SHARED_BRAND_KIT,
            ...k,
            colors: {
              ...DEFAULT_SHARED_BRAND_KIT.colors,
              ...(k.colors ?? {}),
              neutrals:
                Array.isArray(k.colors?.neutrals) && k.colors.neutrals.length > 0
                  ? k.colors.neutrals
                  : DEFAULT_SHARED_BRAND_KIT.colors.neutrals,
            },
            fonts: { ...DEFAULT_SHARED_BRAND_KIT.fonts, ...(k.fonts ?? {}) },
            assets: { ...DEFAULT_SHARED_BRAND_KIT.assets, ...(k.assets ?? {}) },
            watermarkDefaults: {
              ...DEFAULT_SHARED_BRAND_KIT.watermarkDefaults,
              ...(k.watermarkDefaults ?? {}),
            },
          }))
        : DEFAULT_COLLECTION.kits;

    const activeBrandId = kits.some((k) => k.id === parsed.activeBrandId)
      ? (parsed.activeBrandId as string)
      : kits[0].id;

    return {
      userId:
        typeof parsed.userId === 'string' && parsed.userId.trim()
          ? parsed.userId.trim()
          : DEFAULT_COLLECTION.userId,
      activeBrandId,
      kits,
      remoteStatus: parsed.remoteStatus ?? 'local',
      lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return DEFAULT_COLLECTION;
  }
}

function writeCollection(next: BrandKitCollectionState) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(CHANGED_EVENT));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getActiveSharedBrandKit(): SharedBrandKit {
  const col = readCollection();
  return col.kits.find((k) => k.id === col.activeBrandId) ?? col.kits[0];
}

export function getBrandKitR2Path(kit: SharedBrandKit): string {
  return `/brands/${kit.userId}/${kit.id}/kit.json`;
}

/**
 * Syncs a Brand Kit JSON object to R2 via Worker endpoint:
 *   PUT ${STUDIO_API_URL}/api/brands/{user_id}/{brand_id}/kit.json
 */
export async function syncBrandKitToR2(kit: SharedBrandKit): Promise<boolean> {
  if (!STUDIO_API_URL) return false;
  try {
    const res = await fetch(
      `${STUDIO_API_URL}/api/brands/${encodeURIComponent(kit.userId)}/${encodeURIComponent(kit.id)}/kit.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(kit),
      },
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Uploads a logo or watermark asset to R2 when STUDIO_API_URL is configured,
 * falling back cleanly to a local Data URL when offline/unconfigured.
 */
export async function uploadBrandAssetFile(
  kit: SharedBrandKit,
  slot: 'logoLight' | 'logoDark' | 'watermark',
  file: File,
): Promise<string> {
  if (STUDIO_API_URL) {
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      form.append('slot', slot);
      const res = await fetch(
        `${STUDIO_API_URL}/api/brands/${encodeURIComponent(kit.userId)}/${encodeURIComponent(kit.id)}/assets`,
        { method: 'POST', body: form },
      );
      if (res.ok) {
        const data = (await res.json()) as { url?: string };
        if (data.url) return data.url;
      }
    } catch {
      // Fall back to local Data URL
    }
  }

  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

// ============================================================
// WCAG 2.1 Contrast & Client-Side Canvas Color Extraction
// ============================================================

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (full.length !== 6) return [15, 23, 42];
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getWcagContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function getWcagGrade(ratio: number): {
  label: 'AAA' | 'AA' | 'AA Large' | 'Fail';
  pass: boolean;
} {
  if (ratio >= 7) return { label: 'AAA', pass: true };
  if (ratio >= 4.5) return { label: 'AA', pass: true };
  if (ratio >= 3) return { label: 'AA Large', pass: true };
  return { label: 'Fail', pass: false };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Pure client-side HTML <canvas> image color palette extractor (zero server/GPU).
 * Quantizes pixels into color buckets, picks up to `count` perceptually distinct
 * colors, and sorts by chroma & luminance.
 */
export async function extractPaletteFromImageFile(
  file: File,
  count = 5,
): Promise<string[]> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image'));
    el.src = dataUrl;
  });

  const sampleSize = 72;
  const canvas = document.createElement('canvas');
  canvas.width = sampleSize;
  canvas.height = sampleSize;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return ['#2563eb', '#0f172a', '#38bdf8', '#f8fafc', '#64748b'];

  ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
  const pixels = ctx.getImageData(0, 0, sampleSize, sampleSize).data;

  const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < pixels.length; i += 4) {
    const a = pixels[i + 3];
    if (a < 140) continue;
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const key = `${Math.floor(r / 24)}-${Math.floor(g / 24)}-${Math.floor(b / 24)}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.n += 1;
    } else {
      buckets.set(key, { r, g, b, n: 1 });
    }
  }

  const candidates = Array.from(buckets.values())
    .map((b) => ({
      r: b.r / b.n,
      g: b.g / b.n,
      b: b.b / b.n,
      n: b.n,
    }))
    .sort((a, b) => b.n - a.n);

  const selected: typeof candidates = [];
  const minDistSq = 46 * 46;
  for (const c of candidates) {
    if (selected.length >= count) break;
    const tooClose = selected.some((s) => {
      const dr = s.r - c.r;
      const dg = s.g - c.g;
      const db = s.b - c.b;
      return dr * dr + dg * dg + db * db < minDistSq;
    });
    if (!tooClose) selected.push(c);
  }

  if (selected.length === 0) {
    return ['#2563eb', '#0f172a', '#38bdf8', '#f8fafc', '#64748b'];
  }
  return selected.map((c) => rgbToHex(c.r, c.g, c.b));
}

export function useSharedBrandKit() {
  const [collection, setCollection] = useState<BrandKitCollectionState>(() => readCollection());

  useEffect(() => {
    const sync = () => setCollection(readCollection());
    window.addEventListener(CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const activeKit =
    collection.kits.find((k) => k.id === collection.activeBrandId) ?? collection.kits[0];

  // Lazy-load active Brand Kit fonts
  useEffect(() => {
    if (!activeKit) return;
    void ensureFontLoaded(activeKit.fonts.heading, 700);
    void ensureFontLoaded(activeKit.fonts.body, 400);
    void ensureFontLoaded(activeKit.fonts.mono, 600);
  }, [activeKit]);

  const selectKit = useCallback((id: string) => {
    const cur = readCollection();
    if (!cur.kits.some((k) => k.id === id)) return;
    writeCollection({ ...cur, activeBrandId: id });
  }, []);

  const createKit = useCallback((name: string) => {
    const cur = readCollection();
    const id = `brand-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const nextKit: SharedBrandKit = {
      ...DEFAULT_SHARED_BRAND_KIT,
      id,
      userId: cur.userId,
      name: name.trim() || 'New Brand Kit',
      updatedAt: Date.now(),
    };
    writeCollection({
      ...cur,
      activeBrandId: id,
      kits: [...cur.kits, nextKit],
    });
    void syncBrandKitToR2(nextKit);
    return nextKit;
  }, []);

  const updateActiveKit = useCallback(
    (updater: (prev: SharedBrandKit) => SharedBrandKit) => {
      const cur = readCollection();
      let updatedKit: SharedBrandKit | null = null;
      const nextKits = cur.kits.map((kit) => {
        if (kit.id !== cur.activeBrandId) return kit;
        updatedKit = { ...updater(kit), updatedAt: Date.now() };
        return updatedKit;
      });
      writeCollection({ ...cur, kits: nextKits });
      if (updatedKit) {
        void syncBrandKitToR2(updatedKit);
      }
    },
    [],
  );

  const deleteKit = useCallback((id: string) => {
    const cur = readCollection();
    if (cur.kits.length <= 1) return;
    const nextKits = cur.kits.filter((k) => k.id !== id);
    writeCollection({
      ...cur,
      kits: nextKits,
      activeBrandId: cur.activeBrandId === id ? nextKits[0].id : cur.activeBrandId,
    });
  }, []);

  const syncNow = useCallback(async () => {
    const cur = readCollection();
    const kit = cur.kits.find((k) => k.id === cur.activeBrandId) ?? cur.kits[0];
    if (!kit) return false;
    writeCollection({ ...cur, remoteStatus: 'syncing' });
    const ok = await syncBrandKitToR2(kit);
    writeCollection({
      ...readCollection(),
      remoteStatus: ok ? 'synced' : STUDIO_API_URL ? 'error' : 'local',
      lastSyncedAt: Date.now(),
    });
    return ok;
  }, []);

  return {
    collection,
    activeKit,
    selectKit,
    createKit,
    updateActiveKit,
    deleteKit,
    syncNow,
  };
}
