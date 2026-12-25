import { STUDIO_API_URL } from './brandKitStore';

export const SHOWCASE_MAX_BYTES = 50 * 1024 * 1024; // 50 MB
export const SHOWCASE_MAX_DURATION_SEC = 60; // 60 seconds
export const SHOWCASE_DAILY_LIMIT = 5;

export interface ShowcasePost {
  id: string;
  userId: string;
  title: string;
  tags: string[];
  aspectRatio: '9:16' | '16:9' | '1:1' | '4:5';
  creator: string;
  createdAt: number;
  likes: number;
  reported: boolean;
  videoUrl: string;
  thumbUrl: string;
  projectJson?: string | null;
  projectUrl?: string | null;
  durationSec: number;
  sizeBytes: number;
  r2Prefix: string;
}

const META_STORAGE_KEY = 'gleedwave_showcase_posts_v1';
const RATE_STORAGE_KEY = 'gleedwave_showcase_rate_v1';
const VIDEO_DB_NAME = 'gleedwave-showcase-media-db';
const VIDEO_STORE = 'blobs';

const SEED_POSTS: ShowcasePost[] = [
  {
    id: 'showcase-seed-launch-reel',
    userId: 'gleedwave',
    title: 'Product Launch Motion Reel (9:16)',
    tags: ['motion', 'launch', 'canvas', 'reel'],
    aspectRatio: '9:16',
    creator: 'Dingnoei',
    createdAt: Date.now() - 1000 * 60 * 42,
    likes: 28,
    reported: false,
    videoUrl: '',
    thumbUrl: '/dist-templates/thumbs/studio-video-launch-reel.webp',
    projectUrl: '/dist-templates/templates/studio-video-launch-reel.json',
    durationSec: 6,
    sizeBytes: 2_480_000,
    r2Prefix: '/showcase/gleedwave/showcase-seed-launch-reel/',
  },
  {
    id: 'showcase-seed-yt-bumper',
    userId: 'gleedwave',
    title: 'YouTube Episode Opener Bumper',
    tags: ['youtube', 'intro', 'cut', '16:9'],
    aspectRatio: '16:9',
    creator: 'Gleedwave Studio',
    createdAt: Date.now() - 1000 * 60 * 60 * 3,
    likes: 41,
    reported: false,
    videoUrl: '',
    thumbUrl: '/dist-templates/thumbs/studio-video-yt-intro-16x9.webp',
    projectUrl: '/dist-templates/templates/studio-video-yt-intro-16x9.json',
    durationSec: 5,
    sizeBytes: 3_120_000,
    r2Prefix: '/showcase/gleedwave/showcase-seed-yt-bumper/',
  },
  {
    id: 'showcase-seed-kinetic-quote',
    userId: 'gleedwave',
    title: 'Editorial Kinetic Quote Loop',
    tags: ['editorial', 'typewriter', 'canvas', 'quote'],
    aspectRatio: '1:1',
    creator: 'Maya Chen',
    createdAt: Date.now() - 1000 * 60 * 60 * 9,
    likes: 19,
    reported: false,
    videoUrl: '',
    thumbUrl: '/dist-templates/thumbs/studio-video-kinetic-quote.webp',
    projectUrl: '/dist-templates/templates/studio-video-kinetic-quote.json',
    durationSec: 5,
    sizeBytes: 1_890_000,
    r2Prefix: '/showcase/gleedwave/showcase-seed-kinetic-quote/',
  },
  {
    id: 'showcase-seed-promo-4x5',
    userId: 'gleedwave',
    title: 'Winter Drop 4:5 Social Promo',
    tags: ['promo', 'social', 'brand-kit', '4:5'],
    aspectRatio: '4:5',
    creator: 'Alex Rivera',
    createdAt: Date.now() - 1000 * 60 * 60 * 18,
    likes: 34,
    reported: false,
    videoUrl: '',
    thumbUrl: '/dist-templates/thumbs/studio-video-promo-portrait.webp',
    projectUrl: '/dist-templates/templates/studio-video-promo-portrait.json',
    durationSec: 5,
    sizeBytes: 2_210_000,
    r2Prefix: '/showcase/gleedwave/showcase-seed-promo-4x5/',
  },
];

function openBlobDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VIDEO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VIDEO_STORE)) {
          db.createObjectStore(VIDEO_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveLocalBlob(key: string, blob: Blob): Promise<void> {
  const db = await openBlobDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(VIDEO_STORE, 'readwrite');
      tx.objectStore(VIDEO_STORE).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadLocalBlobUrl(key: string): Promise<string | null> {
  const db = await openBlobDb();
  if (!db) return null;
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(VIDEO_STORE, 'readonly');
      const req = tx.objectStore(VIDEO_STORE).get(key);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return blob ? URL.createObjectURL(blob) : null;
}

function readLocalPosts(): ShowcasePost[] {
  if (typeof window === 'undefined') return SEED_POSTS;
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return SEED_POSTS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return SEED_POSTS;
    return parsed as ShowcasePost[];
  } catch {
    return SEED_POSTS;
  }
}

function writeLocalPosts(posts: ShowcasePost[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(posts));
  } catch {
    // Ignore storage quota errors
  }
}

export function getDailyPostCountRemaining(): number {
  if (typeof window === 'undefined') return SHOWCASE_DAILY_LIMIT;
  try {
    const raw = window.localStorage.getItem(RATE_STORAGE_KEY);
    const stamps: number[] = raw ? (JSON.parse(raw) as number[]) : [];
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const recent = stamps.filter((t) => typeof t === 'number' && t > cutoff);
    return Math.max(0, SHOWCASE_DAILY_LIMIT - recent.length);
  } catch {
    return SHOWCASE_DAILY_LIMIT;
  }
}

function recordLocalPostTimestamp() {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(RATE_STORAGE_KEY);
    const stamps: number[] = raw ? (JSON.parse(raw) as number[]) : [];
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const recent = stamps.filter((t) => typeof t === 'number' && t > cutoff);
    recent.push(Date.now());
    window.localStorage.setItem(RATE_STORAGE_KEY, JSON.stringify(recent));
  } catch {
    // Ignore
  }
}

export interface VideoInspectionResult {
  durationSec: number;
  width: number;
  height: number;
  aspectRatio: ShowcasePost['aspectRatio'];
  thumbBlob: Blob | null;
  thumbDataUrl: string;
}

/**
 * Inspects an uploaded MP4/WebM file client-side, validates duration/dimensions,
 * and captures a WebP cover thumbnail (`thumb.webp`) via HTML <canvas>.
 */
export async function inspectVideoAndCaptureWebp(
  file: File,
): Promise<VideoInspectionResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Could not decode video metadata.'));
    });

    const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;

    const r = width / Math.max(1, height);
    const aspectRatio: ShowcasePost['aspectRatio'] =
      r < 0.7 ? '9:16' : r < 0.9 ? '4:5' : r <= 1.15 ? '1:1' : '16:9';

    // Seek slightly forward for a clean cover frame
    const seekTarget = Math.min(Math.max(0.1, durationSec * 0.15), 1.0);
    await new Promise<void>((resolve) => {
      const done = () => {
        video.removeEventListener('seeked', done);
        resolve();
      };
      video.addEventListener('seeked', done);
      video.currentTime = seekTarget;
      window.setTimeout(done, 700);
    });

    const targetW = Math.min(540, width);
    const targetH = Math.max(120, Math.round((targetW * height) / Math.max(1, width)));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, targetW, targetH);
    }

    const thumbBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.84),
    );
    const thumbDataUrl = canvas.toDataURL('image/webp', 0.84);

    return {
      durationSec: Number(durationSec.toFixed(1)),
      width,
      height,
      aspectRatio,
      thumbBlob,
      thumbDataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function fetchShowcasePosts(): Promise<ShowcasePost[]> {
  if (STUDIO_API_URL) {
    try {
      const res = await fetch(`${STUDIO_API_URL}/api/showcase`);
      if (res.ok) {
        const json = (await res.json()) as {
          posts?: Array<Record<string, unknown>>;
        };
        if (Array.isArray(json.posts) && json.posts.length > 0) {
          return json.posts.map((p) => ({
            id: String(p.id),
            userId: String(p.user_id || 'creator'),
            title: String(p.title || 'Untitled'),
            tags: String(p.tags || '')
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean),
            aspectRatio: (p.aspect_ratio as ShowcasePost['aspectRatio']) || '16:9',
            creator: String(p.creator || 'Creator'),
            createdAt: Number(p.created_at) || Date.now(),
            likes: Number(p.likes) || 0,
            reported: Boolean(p.reported),
            videoUrl: String(p.video_url || ''),
            thumbUrl: String(p.thumb_url || ''),
            projectUrl: p.project_url ? String(p.project_url) : null,
            durationSec: Number(p.duration_sec) || 0,
            sizeBytes: Number(p.size_bytes) || 0,
            r2Prefix: `/showcase/${String(p.user_id || 'creator')}/${String(p.id)}/`,
          }));
        }
      }
    } catch {
      // Fallback to local feed
    }
  }
  return readLocalPosts();
}

export interface PublishShowcaseInput {
  title: string;
  tags: string[];
  creator: string;
  userId: string;
  file: File;
  projectJson?: string | null;
}

export async function publishShowcaseVideo(
  input: PublishShowcaseInput,
): Promise<ShowcasePost> {
  if (input.file.size > SHOWCASE_MAX_BYTES) {
    throw new Error('Video exceeds the 50 MB Showcase limit.');
  }
  if (getDailyPostCountRemaining() <= 0) {
    throw new Error(
      `Daily limit reached (${SHOWCASE_DAILY_LIMIT} Showcase posts per 24 hours).`,
    );
  }

  const info = await inspectVideoAndCaptureWebp(input.file);
  if (info.durationSec > SHOWCASE_MAX_DURATION_SEC) {
    throw new Error(
      `Video is ${info.durationSec}s — Showcase videos must be ${SHOWCASE_MAX_DURATION_SEC}s or shorter.`,
    );
  }

  // Try remote Worker API (R2 + D1) first if configured
  if (STUDIO_API_URL) {
    try {
      const form = new FormData();
      form.append('userId', input.userId);
      form.append('creator', input.creator);
      form.append('title', input.title);
      form.append('tags', input.tags.join(','));
      form.append('aspectRatio', info.aspectRatio);
      form.append('durationSec', String(info.durationSec));
      form.append('video', input.file, 'video.mp4');
      if (info.thumbBlob) {
        form.append('thumb', info.thumbBlob, 'thumb.webp');
      }
      if (input.projectJson) {
        form.append('projectJson', input.projectJson);
      }
      const res = await fetch(`${STUDIO_API_URL}/api/showcase`, {
        method: 'POST',
        body: form,
      });
      if (res.ok) {
        const created = (await res.json()) as Record<string, unknown>;
        recordLocalPostTimestamp();
        return {
          id: String(created.id),
          userId: input.userId,
          title: input.title,
          tags: input.tags,
          aspectRatio: info.aspectRatio,
          creator: input.creator,
          createdAt: Number(created.created_at) || Date.now(),
          likes: 0,
          reported: false,
          videoUrl: String(created.video_url || ''),
          thumbUrl: String(created.thumb_url || info.thumbDataUrl),
          projectUrl: created.project_url ? String(created.project_url) : null,
          projectJson: input.projectJson ?? null,
          durationSec: info.durationSec,
          sizeBytes: input.file.size,
          r2Prefix: `/showcase/${input.userId}/${String(created.id)}/`,
        };
      }
    } catch {
      // Fall back cleanly to local IndexedDB persistence
    }
  }

  const postId = `post-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const blobKey = `showcase:${postId}:video`;
  await saveLocalBlob(blobKey, input.file);

  const localPost: ShowcasePost = {
    id: postId,
    userId: input.userId,
    title: input.title.trim() || 'Untitled Studio Video',
    tags: input.tags.length > 0 ? input.tags : ['studio', 'video'],
    aspectRatio: info.aspectRatio,
    creator: input.creator || 'Dingnoei',
    createdAt: Date.now(),
    likes: 0,
    reported: false,
    videoUrl: `idb://${blobKey}`,
    thumbUrl: info.thumbDataUrl,
    projectJson: input.projectJson ?? null,
    projectUrl: null,
    durationSec: info.durationSec,
    sizeBytes: input.file.size,
    r2Prefix: `/showcase/${input.userId}/${postId}/`,
  };

  const current = readLocalPosts();
  writeLocalPosts([localPost, ...current]);
  recordLocalPostTimestamp();
  return localPost;
}

export async function likeShowcasePost(postId: string): Promise<void> {
  if (STUDIO_API_URL) {
    void fetch(`${STUDIO_API_URL}/api/showcase/${encodeURIComponent(postId)}/like`, {
      method: 'POST',
    }).catch(() => {});
  }
  const posts = readLocalPosts().map((p) =>
    p.id === postId ? { ...p, likes: p.likes + 1 } : p,
  );
  writeLocalPosts(posts);
}

export async function reportShowcasePost(postId: string): Promise<void> {
  if (STUDIO_API_URL) {
    void fetch(`${STUDIO_API_URL}/api/showcase/${encodeURIComponent(postId)}/report`, {
      method: 'POST',
    }).catch(() => {});
  }
  const posts = readLocalPosts().map((p) =>
    p.id === postId ? { ...p, reported: true } : p,
  );
  writeLocalPosts(posts);
}
