/**
 * IndexedDB auto-save (30s interval) + `.gleedwave-audio.json` project bundle
 * export/import & drive.gleedwave.ai (R2) sync.
 */

import { saveBlobToGleedwaveDrive } from '../lib/studioHandoff';
import { slugifyFilename, triggerDownloadBlob } from './audioExporter';
import {
  normalizeAudioProjectState,
  type AudioStudioProjectState,
} from './types';

const SESSION_DB_NAME = 'gleedwave_audio_sessions_v1';
const SESSION_STORE = 'sessions';
const ACTIVE_SESSION_KEY = 'active-session';

export interface AudioStudioPreferences {
  visualizerPreset?: string;
  engineMode?: 'wasm' | 'react';
}

export interface PersistedAudioSession {
  id: string;
  projectName: string;
  updatedAt: number;
  state: AudioStudioProjectState;
  preferences?: AudioStudioPreferences;
}

export interface GleedwaveAudioBundle {
  format: 'gleedwave-audio-project';
  version: 4;
  projectName: string;
  exportedAt: string;
  state: AudioStudioProjectState;
}

function openSessionDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(SESSION_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SESSION_STORE)) {
          db.createObjectStore(SESSION_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveActiveSessionToIdb(
  projectName: string,
  state: AudioStudioProjectState,
  preferences?: AudioStudioPreferences,
): Promise<boolean> {
  const db = await openSessionDb();
  if (!db) return false;
  const record: PersistedAudioSession = {
    id: ACTIVE_SESSION_KEY,
    projectName,
    updatedAt: Date.now(),
    state,
    preferences,
  };
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(SESSION_STORE, 'readwrite');
      tx.objectStore(SESSION_STORE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadActiveSessionFromIdb(): Promise<PersistedAudioSession | null> {
  const db = await openSessionDb();
  if (!db) return null;
  return new Promise<PersistedAudioSession | null>((resolve) => {
    try {
      const tx = db.transaction(SESSION_STORE, 'readonly');
      const req = tx.objectStore(SESSION_STORE).get(ACTIVE_SESSION_KEY);
      req.onsuccess = () => {
        const raw = req.result as PersistedAudioSession | undefined;
        if (!raw || !raw.state) {
          resolve(null);
          return;
        }
        resolve({
          id: raw.id,
          projectName: raw.projectName || 'Midnight Session',
          updatedAt: raw.updatedAt || Date.now(),
          state: normalizeAudioProjectState(raw.state),
          preferences: raw.preferences,
        });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function serializeAudioProjectBundle(
  projectName: string,
  state: AudioStudioProjectState,
): { blob: Blob; filename: string; json: string } {
  const payload: GleedwaveAudioBundle = {
    format: 'gleedwave-audio-project',
    version: 4,
    projectName: projectName || 'Untitled Session',
    exportedAt: new Date().toISOString(),
    state,
  };
  const json = JSON.stringify(payload, null, 2);
  const filename = `${slugifyFilename(projectName)}.gleedwave-audio.json`;
  const blob = new Blob([json], { type: 'application/json' });
  return { blob, filename, json };
}

export function parseAudioProjectBundle(rawJson: string): {
  projectName: string;
  state: AudioStudioProjectState;
} {
  const parsed = JSON.parse(rawJson) as Partial<GleedwaveAudioBundle> & Partial<AudioStudioProjectState>;
  if (parsed && parsed.format === 'gleedwave-audio-project' && parsed.state) {
    return {
      projectName: typeof parsed.projectName === 'string' && parsed.projectName.trim()
        ? parsed.projectName.trim()
        : 'Imported Session',
      state: normalizeAudioProjectState(parsed.state),
    };
  }
  // Fallback if raw state JSON was imported directly
  return {
    projectName: 'Imported Session',
    state: normalizeAudioProjectState(parsed),
  };
}

/**
 * Saves `.gleedwave-audio.json` to IndexedDB, attempts Drive (R2) sync via
 * `drive.gleedwave.ai`, and triggers instant local `.gleedwave-audio.json` download
 * fallback when offline or unauthenticated.
 */
export async function saveAudioProjectWithDriveFallback(
  projectName: string,
  state: AudioStudioProjectState,
  alwaysDownloadLocal = true,
): Promise<{ ok: boolean; syncedToDrive: boolean; filename: string; message: string }> {
  await saveActiveSessionToIdb(projectName, state);
  const { blob, filename } = serializeAudioProjectBundle(projectName, state);

  const driveRes = await saveBlobToGleedwaveDrive(blob, filename);
  if (driveRes.ok) {
    return {
      ok: true,
      syncedToDrive: true,
      filename,
      message: `Synced "${filename}" to drive.gleedwave.ai`,
    };
  }

  if (alwaysDownloadLocal) {
    triggerDownloadBlob(blob, filename);
  }
  return {
    ok: true,
    syncedToDrive: false,
    filename,
    message: `Saved "${filename}" locally & IndexedDB (Drive offline fallback)`,
  };
}
