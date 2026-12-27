/**
 * Client for Gleedwave Studio's R2-hosted open-source CC0 sound library
 * (`https://templates.gleedwave.ai/audio/starter-library/`).
 *
 * Zero audio bytes are bundled in `dist/`; clips are fetched lazily on preview
 * or timeline add using CORS mode (COEP-safe under `require-corp`) and cached
 * as decoded `AudioBuffer`s in `audioAssetStore`.
 */

import rawSoundLibrary from './soundLibrary.json';
import {
  getCachedAudioBuffer,
  saveAudioAsset,
  setCachedAudioBuffer,
} from './audioAssetStore';

export type SoundLibraryCategory =
  | 'Drums & Beats'
  | 'Bass & Synths'
  | 'Guitar & Keys'
  | 'Vocals & Spoken'
  | 'Ambient & Nature'
  | 'Podcast & SFX';

export const SOUND_LIBRARY_CATEGORIES: SoundLibraryCategory[] = [
  'Drums & Beats',
  'Bass & Synths',
  'Guitar & Keys',
  'Vocals & Spoken',
  'Ambient & Nature',
  'Podcast & SFX',
];

export interface R2SoundClipMeta {
  id: string;
  slug: string;
  title: string;
  category: SoundLibraryCategory;
  bpm: number;
  key: string;
  durationSec: number;
  license: string;
  attribution: string;
  url: string;
  color: string;
  peaks: number[];
}

export const R2_SOUND_LIBRARY: R2SoundClipMeta[] = rawSoundLibrary as R2SoundClipMeta[];

const byIdMap = new Map<string, R2SoundClipMeta>(
  R2_SOUND_LIBRARY.map((item) => [item.id, item]),
);

export function getR2SoundClipById(assetId: string): R2SoundClipMeta | undefined {
  return byIdMap.get(assetId);
}

const inflightFetches = new Map<string, Promise<AudioBuffer | null>>();

/**
 * Fetches an R2 sound clip using CORS mode (`mode: 'cors'`), decodes it into an
 * `AudioBuffer`, and caches it in memory + IndexedDB so subsequent playback &
 * offline export are instantaneous.
 */
export async function fetchAndDecodeR2SoundClip(
  assetId: string,
  ctx: BaseAudioContext,
): Promise<AudioBuffer | null> {
  const cached = getCachedAudioBuffer(assetId);
  if (cached) return cached;

  const meta = byIdMap.get(assetId);
  if (!meta) return null;

  const existing = inflightFetches.get(assetId);
  if (existing) return existing;

  const task = (async () => {
    try {
      const res = await fetch(meta.url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const blob = new Blob([arr], { type: 'audio/mpeg' });
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      setCachedAudioBuffer(assetId, decoded);
      void saveAudioAsset(
        {
          id: assetId,
          name: `${meta.title}.mp3`,
          mime: 'audio/mpeg',
          blob,
          durationSec: decoded.duration,
          peaks: meta.peaks,
          updatedAt: Date.now(),
        },
        decoded,
      );
      return decoded;
    } catch {
      return null;
    } finally {
      inflightFetches.delete(assetId);
    }
  })();

  inflightFetches.set(assetId, task);
  return task;
}
