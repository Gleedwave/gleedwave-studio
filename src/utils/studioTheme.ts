import { useCallback, useEffect, useState } from 'react';

export type StudioTheme = 'dark' | 'light';

export interface StudioPrefs {
  theme: StudioTheme;
  displayName: string;
  sidebarCollapsed: boolean;
}

const PREFS_STORAGE_KEY = 'gleedwave_studio_prefs_v1';
const PREFS_CHANGED_EVENT = 'gleedwave:prefs-changed';

const DEFAULT_PREFS: StudioPrefs = {
  theme: 'light',
  displayName: 'Dingnoei',
  sidebarCollapsed: false,
};

function readPrefs(): StudioPrefs {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<StudioPrefs>;
    return {
      theme: parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : DEFAULT_PREFS.theme,
      displayName:
        typeof parsed.displayName === 'string' && parsed.displayName.trim()
          ? parsed.displayName.trim().slice(0, 48)
          : DEFAULT_PREFS.displayName,
      sidebarCollapsed:
        typeof parsed.sidebarCollapsed === 'boolean'
          ? parsed.sidebarCollapsed
          : DEFAULT_PREFS.sidebarCollapsed,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function applyThemeToDocument(theme: StudioTheme) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

function writePrefs(next: StudioPrefs) {
  applyThemeToDocument(next.theme);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(PREFS_CHANGED_EVENT));
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function initStudioTheme() {
  const prefs = readPrefs();
  applyThemeToDocument(prefs.theme);
}

export function getStudioPrefs(): StudioPrefs {
  return readPrefs();
}

export function updateStudioPrefs(patch: Partial<StudioPrefs>): StudioPrefs {
  const current = readPrefs();
  const next: StudioPrefs = {
    theme: patch.theme ?? current.theme,
    displayName:
      patch.displayName !== undefined
        ? patch.displayName.trim().slice(0, 48) || DEFAULT_PREFS.displayName
        : current.displayName,
    sidebarCollapsed: patch.sidebarCollapsed ?? current.sidebarCollapsed,
  };
  writePrefs(next);
  return next;
}

export function useStudioPrefs() {
  const [prefs, setPrefs] = useState<StudioPrefs>(() => {
    const initial = readPrefs();
    applyThemeToDocument(initial.theme);
    return initial;
  });

  useEffect(() => {
    const sync = () => {
      const next = readPrefs();
      applyThemeToDocument(next.theme);
      setPrefs(next);
    };
    window.addEventListener(PREFS_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PREFS_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const setTheme = useCallback((theme: StudioTheme) => {
    updateStudioPrefs({ theme });
  }, []);

  const toggleTheme = useCallback(() => {
    const current = readPrefs();
    updateStudioPrefs({ theme: current.theme === 'dark' ? 'light' : 'dark' });
  }, []);

  const setDisplayName = useCallback((displayName: string) => {
    updateStudioPrefs({ displayName });
  }, []);

  const setSidebarCollapsed = useCallback((sidebarCollapsed: boolean) => {
    updateStudioPrefs({ sidebarCollapsed });
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    const current = readPrefs();
    updateStudioPrefs({ sidebarCollapsed: !current.sidebarCollapsed });
  }, []);

  return {
    prefs,
    setTheme,
    toggleTheme,
    setDisplayName,
    setSidebarCollapsed,
    toggleSidebarCollapsed,
  };
}
