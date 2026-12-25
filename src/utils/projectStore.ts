import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

export interface StudioProjectSummary {
  id: string;
  toolId: string;
  name: string;
  updatedAt: number;
  summary?: string;
  schemaVersion?: number;
}

export interface StudioProjectRecord<T = unknown> extends StudioProjectSummary {
  data: T;
}

const INDEX_STORAGE_KEY = 'gleedwave_studio_projects_index_v1';
const FALLBACK_DATA_PREFIX = 'gleedwave_studio_project_data_v1:';
const DB_NAME = 'gleedwave-studio-db';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const PROJECTS_CHANGED_EVENT = 'gleedwave:projects-changed';
const MAX_RECENT_PROJECTS = 30;

function openProjectsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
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

function readIndex(): StudioProjectSummary[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(INDEX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is StudioProjectSummary =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as StudioProjectSummary).id === 'string' &&
          typeof (item as StudioProjectSummary).toolId === 'string' &&
          typeof (item as StudioProjectSummary).name === 'string',
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function writeIndex(list: StudioProjectSummary[]) {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = [...list]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_RECENT_PROJECTS);
    window.localStorage.setItem(INDEX_STORAGE_KEY, JSON.stringify(trimmed));
    window.dispatchEvent(new CustomEvent(PROJECTS_CHANGED_EVENT));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function listRecentProjects(): StudioProjectSummary[] {
  return readIndex();
}

export function subscribeRecentProjects(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(PROJECTS_CHANGED_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(PROJECTS_CHANGED_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export async function loadProject<T>(
  id: string,
): Promise<StudioProjectRecord<T> | null> {
  const db = await openProjectsDb();
  if (db) {
    const fromIdb = await new Promise<StudioProjectRecord<T> | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(id);
        req.onsuccess = () =>
          resolve((req.result as StudioProjectRecord<T> | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (fromIdb) return fromIdb;
  }

  try {
    const raw = window.localStorage.getItem(`${FALLBACK_DATA_PREFIX}${id}`);
    if (!raw) return null;
    return JSON.parse(raw) as StudioProjectRecord<T>;
  } catch {
    return null;
  }
}

export async function saveProject<T>(
  record: StudioProjectRecord<T>,
): Promise<void> {
  const db = await openProjectsDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } else {
    try {
      window.localStorage.setItem(
        `${FALLBACK_DATA_PREFIX}${record.id}`,
        JSON.stringify(record),
      );
    } catch {
      // Ignore quota errors on fallback storage.
    }
  }

  const current = readIndex().filter((item) => item.id !== record.id);
  current.unshift({
    id: record.id,
    toolId: record.toolId,
    name: record.name,
    updatedAt: record.updatedAt,
    summary: record.summary,
    schemaVersion: record.schemaVersion,
  });
  writeIndex(current);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openProjectsDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  try {
    window.localStorage.removeItem(`${FALLBACK_DATA_PREFIX}${id}`);
  } catch {
    // Ignore storage cleanup error.
  }
  writeIndex(readIndex().filter((item) => item.id !== id));
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function createProjectId(toolId: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${toolId}-${Date.now().toString(36)}-${rand}`;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Safely merges a raw persisted plain object over default values without ever
 * overwriting arrays with undefined/null/non-arrays or breaking nested defaults.
 */
export function mergeWithDefaults<T>(defaults: T, raw: unknown): T {
  if (!isPlainRecord(defaults) || !isPlainRecord(raw)) {
    return defaults;
  }
  const result: Record<string, unknown> = { ...defaults };
  for (const key of Object.keys(defaults)) {
    const defVal = defaults[key];
    const rawVal = raw[key];
    if (rawVal === undefined || rawVal === null) continue;
    if (Array.isArray(defVal)) {
      if (Array.isArray(rawVal)) {
        result[key] = rawVal;
      }
    } else if (isPlainRecord(defVal)) {
      if (isPlainRecord(rawVal)) {
        result[key] = mergeWithDefaults(defVal, rawVal);
      }
    } else if (typeof defVal === typeof rawVal) {
      result[key] = rawVal;
    }
  }
  return result as T;
}

export type SaveStatus = 'idle' | 'saving' | 'saved';

interface UseStudioProjectOptions<T> {
  toolId: string;
  defaultName: string;
  initialData: T;
  explicitProjectId?: string;
  schemaVersion?: number;
  normalize?: (raw: unknown) => T;
  getSummary?: (data: T) => string;
}

/**
 * Manages project identity, URL `?project=<id>` or route param loading,
 * editable project title, schema migration/normalization of legacy snapshots,
 * and debounced auto-save into IndexedDB + localStorage index.
 */
export function useStudioProject<T>({
  toolId,
  defaultName,
  initialData,
  explicitProjectId,
  schemaVersion = 1,
  normalize,
  getSummary,
}: UseStudioProjectOptions<T>) {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = explicitProjectId || searchParams.get('project');

  const [fallbackProjectId, setFallbackProjectId] = useState<string>(() => {
    const existingForTool = readIndex().find((p) => p.toolId === toolId);
    return existingForTool ? existingForTool.id : createProjectId(toolId);
  });
  const projectId = requestedId ?? fallbackProjectId;
  const [projectName, setProjectName] = useState(defaultName);
  const [data, setData] = useState<T>(initialData);
  const [hydratedId, setHydratedId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');

  const hydrated = hydratedId === projectId;
  const initialDataRef = useRef(initialData);
  const normalizeRef = useRef(normalize);
  const getSummaryRef = useRef(getSummary);

  useEffect(() => {
    normalizeRef.current = normalize;
  }, [normalize]);

  useEffect(() => {
    getSummaryRef.current = getSummary;
  }, [getSummary]);

  const userDirtyRef = useRef(false);

  // Hydrate & normalize stored state safely from IndexedDB / localStorage
  useEffect(() => {
    let active = true;
    void loadProject<unknown>(projectId).then((record) => {
      if (!active) return;
      if (isPlainRecord(record) && record.toolId === toolId) {
        let nextData: T = initialDataRef.current;
        try {
          if (normalizeRef.current) {
            nextData = normalizeRef.current(record.data);
          } else if (
            isPlainRecord(initialDataRef.current) &&
            isPlainRecord(record.data)
          ) {
            nextData = mergeWithDefaults(initialDataRef.current, record.data);
          } else if (
            (record.schemaVersion ?? 1) === schemaVersion &&
            record.data !== undefined &&
            record.data !== null
          ) {
            nextData = record.data as T;
          }
        } catch {
          nextData = initialDataRef.current;
        }

        setProjectName(
          typeof record.name === 'string' && record.name.trim()
            ? record.name
            : defaultName,
        );
        setData(nextData);
        setSaveStatus('saved');
      } else {
        setProjectName(defaultName);
        setData(initialDataRef.current);
        setSaveStatus('idle');
      }
      userDirtyRef.current = false;
      setHydratedId(projectId);
    });
    return () => {
      active = false;
    };
  }, [projectId, toolId, defaultName, schemaVersion]);

  const updateProjectName = useCallback((nextName: string) => {
    userDirtyRef.current = true;
    setProjectName(nextName);
    setSaveStatus('saving');
  }, []);

  const updateData = useCallback((updater: T | ((prev: T) => T)) => {
    userDirtyRef.current = true;
    setData(updater);
    setSaveStatus('saving');
  }, []);

  // Debounced auto-save
  useEffect(() => {
    if (!hydrated || !userDirtyRef.current) return;
    const timer = window.setTimeout(() => {
      const trimmedName = projectName.trim() || defaultName;
      let summary: string | undefined;
      try {
        summary = getSummaryRef.current ? getSummaryRef.current(data) : undefined;
      } catch {
        summary = undefined;
      }
      void saveProject<T>({
        id: projectId,
        toolId,
        name: trimmedName,
        updatedAt: Date.now(),
        schemaVersion,
        summary,
        data,
      }).then(() => {
        setSaveStatus('saved');
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [hydrated, projectId, toolId, projectName, defaultName, schemaVersion, data]);

  const createNewProject = useCallback(
    (freshData?: T, freshName?: string) => {
      const nextId = createProjectId(toolId);
      const nextName = freshName ?? defaultName;
      const nextData = freshData ?? initialDataRef.current;
      userDirtyRef.current = true;
      setFallbackProjectId(nextId);
      setHydratedId(nextId);
      setProjectName(nextName);
      setData(nextData);
      setSaveStatus('saving');
      setSearchParams({ project: nextId }, { replace: true });
    },
    [toolId, defaultName, setSearchParams],
  );

  return {
    projectId,
    projectName,
    setProjectName: updateProjectName,
    data,
    setData: updateData,
    hydrated,
    saveStatus,
    createNewProject,
  };
}
