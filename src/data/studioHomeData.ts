import type { StudioProjectSummary } from '../utils/projectStore';

export interface HomeProjectItem extends StudioProjectSummary {
  pinned?: boolean;
  shared?: boolean;
  isSample?: boolean;
  routeOverride?: string;
}

const PINNED_STORAGE_KEY = 'gleedwave_studio_pinned_v1';
const PINNED_CHANGED_EVENT = 'gleedwave:pinned-changed';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

export function getSampleRecentProjects(): HomeProjectItem[] {
  const now = Date.now();
  return [
    {
      id: 'sample-untitled-board',
      toolId: 'board',
      name: 'Untitled Board',
      summary: 'Whiteboard · Flow & Architecture',
      updatedAt: now - 2 * HOUR,
      pinned: true,
      shared: true,
      isSample: true,
      routeOverride: '/board',
    },
    {
      id: 'sample-podcast-thumb',
      toolId: 'canvas',
      name: 'Podcast Episode Thumbnail',
      summary: 'Design · 1280×720 Layout',
      updatedAt: now - 3 * HOUR,
      pinned: true,
      shared: false,
      isSample: true,
      routeOverride: '/design',
    },
    {
      id: 'sample-typography-design',
      toolId: 'photo',
      name: 'Typography Design',
      summary: 'Photo · Editorial Grade',
      updatedAt: now - 6 * HOUR,
      pinned: false,
      shared: true,
      isSample: true,
      routeOverride: '/photo',
    },
    {
      id: 'sample-studio-3d-scene',
      toolId: 'stage',
      name: 'Studio 3D Scene',
      summary: 'Stage · WebGL Studio Rig',
      updatedAt: now - 1 * DAY,
      pinned: true,
      shared: false,
      isSample: true,
      routeOverride: '/stage',
    },
    {
      id: 'sample-launch-cut',
      toolId: 'cut',
      name: 'Launch Reel Cut',
      summary: 'Cut · 16:9 Multi-Track',
      updatedAt: now - 2 * DAY,
      pinned: false,
      shared: true,
      isSample: true,
      routeOverride: '/cut',
    },
    {
      id: 'sample-ambient-loop',
      toolId: 'audio',
      name: 'Ambient Synth Loop',
      summary: 'Audio · 118 BPM · 4 Tracks',
      updatedAt: now - 3 * DAY,
      pinned: false,
      shared: false,
      isSample: true,
      routeOverride: '/audio',
    },
  ];
}

export function readPinnedIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(PINNED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function togglePinnedProject(id: string): Set<string> {
  const next = readPinnedIds();
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify([...next]));
      window.dispatchEvent(new CustomEvent(PINNED_CHANGED_EVENT));
    } catch {
      // Ignore storage quota errors.
    }
  }
  return next;
}

export function subscribePinnedProjects(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(PINNED_CHANGED_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(PINNED_CHANGED_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function mergeHomeProjects(
  realProjects: StudioProjectSummary[],
  pinnedOverride: Set<string>,
): HomeProjectItem[] {
  if (realProjects.length > 0) {
    return realProjects.map((project, idx) => ({
      ...project,
      pinned: pinnedOverride.size > 0 ? pinnedOverride.has(project.id) : idx < 2,
      shared: idx % 2 === 0,
      isSample: false,
    }));
  }
  return getSampleRecentProjects().map((item) => ({
    ...item,
    pinned: pinnedOverride.size > 0 ? pinnedOverride.has(item.id) : Boolean(item.pinned),
  }));
}

export function formatCompactRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
