/**
 * IndexedDB auto-save (30s interval) + `.gleedwave-web.json` project bundle
 * export/import & drive.gleedwave.ai sync.
 */

import { saveBlobToGleedwaveDrive } from '../lib/studioHandoff';
import { normalizeWebProjectState, type WebProjectState } from './types';

const DB_NAME = 'gleedwave_web_sessions_v1';
const STORE_NAME = 'sessions';
const ACTIVE_KEY = 'active-web-session';

export interface PersistedWebSession {
  id: string;
  projectTitle: string;
  updatedAt: number;
  state: WebProjectState;
}

export interface GleedwaveWebBundle {
  format: 'gleedwave-web-project';
  version: 1;
  projectTitle: string;
  exportedAt: string;
  state: WebProjectState;
}

export function slugifyWebFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'gleedwave-site'
  );
}

export function triggerDownloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function openWebDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveActiveWebSessionToIdb(state: WebProjectState): Promise<boolean> {
  const db = await openWebDb();
  if (!db) return false;
  const record: PersistedWebSession = {
    id: ACTIVE_KEY,
    projectTitle: state.projectTitle,
    updatedAt: Date.now(),
    state,
  };
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadActiveWebSessionFromIdb(): Promise<PersistedWebSession | null> {
  const db = await openWebDb();
  if (!db) return null;
  return new Promise<PersistedWebSession | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
      req.onsuccess = () => {
        const raw = req.result as PersistedWebSession | undefined;
        if (!raw || !raw.state || !Array.isArray(raw.state.pages) || raw.state.pages.length === 0) {
          resolve(null);
          return;
        }
        resolve({
          id: raw.id,
          projectTitle: raw.projectTitle || raw.state.projectTitle || 'Untitled SaaS Template',
          updatedAt: raw.updatedAt || Date.now(),
          state: normalizeWebProjectState(raw.state),
        });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function serializeWebProjectBundle(state: WebProjectState): {
  blob: Blob;
  filename: string;
} {
  const payload: GleedwaveWebBundle = {
    format: 'gleedwave-web-project',
    version: 1,
    projectTitle: state.projectTitle || 'Untitled Website',
    exportedAt: new Date().toISOString(),
    state,
  };
  const filename = `${slugifyWebFilename(state.projectTitle)}.gleedwave-web.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  return { blob, filename };
}

export async function saveWebProjectToDrive(state: WebProjectState): Promise<{
  savedToDrive: boolean;
  filename: string;
}> {
  const { blob, filename } = serializeWebProjectBundle(state);
  const res = await saveBlobToGleedwaveDrive(blob, filename);
  if (!res.ok) {
    triggerDownloadBlob(blob, filename);
    return { savedToDrive: false, filename };
  }
  return { savedToDrive: true, filename };
}

export async function parseWebProjectFile(file: File): Promise<WebProjectState | null> {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as Partial<GleedwaveWebBundle> & Partial<WebProjectState>;
    const candidate = parsed.state ?? parsed;
    if (!candidate || !Array.isArray(candidate.pages) || candidate.pages.length === 0) {
      return null;
    }
    return normalizeWebProjectState(candidate);
  } catch {
    return null;
  }
}
