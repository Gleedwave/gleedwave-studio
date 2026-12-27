import {
  CUT_SCHEMA_VERSION,
  type AudioClip,
  type CutPersistedState,
  type VideoClip,
} from './types';
import { DRIVE_API_ENDPOINT, saveBlobToGleedwaveDrive } from '../lib/studioHandoff';

export interface GleedwaveCutProjectBundle {
  format: 'gleedwave-cut-project';
  schemaVersion: number;
  projectName: string;
  savedAt: string;
  persisted: CutPersistedState;
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
}

export function serializeCutProjectBundle(input: {
  projectName: string;
  persisted: CutPersistedState;
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
}): { blob: Blob; fileName: string; bundle: GleedwaveCutProjectBundle } {
  const bundle: GleedwaveCutProjectBundle = {
    format: 'gleedwave-cut-project',
    schemaVersion: CUT_SCHEMA_VERSION,
    projectName: input.projectName || 'Untitled Video Project',
    savedAt: new Date().toISOString(),
    persisted: input.persisted,
    v1Clips: input.v1Clips,
    v2Clips: input.v2Clips,
    a1Clips: input.a1Clips,
    a2Clips: input.a2Clips,
  };
  const slug =
    (bundle.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
      'gleedwave-cut-project');
  const fileName = `${slug}.gleedwave-cut.json`;
  const blob = new Blob([JSON.stringify(bundle, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  return { blob, fileName, bundle };
}

export function downloadCutProjectBundle(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

/**
 * Attempts to save `.gleedwave-cut.json` to `drive.gleedwave.ai` when configured,
 * and ALWAYS provides instant local `.gleedwave-cut.json` download fallback when offline or unauthenticated.
 */
export async function saveCutProjectToDriveOrLocal(input: {
  projectName: string;
  persisted: CutPersistedState;
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
}): Promise<{ destination: 'drive' | 'local'; fileName: string; message: string }> {
  const { blob, fileName } = serializeCutProjectBundle(input);

  if (DRIVE_API_ENDPOINT) {
    const driveRes = await saveBlobToGleedwaveDrive(blob, fileName);
    if (driveRes.ok) {
      return {
        destination: 'drive',
        fileName,
        message: `Saved "${fileName}" to Gleedwave Drive (drive.gleedwave.ai).`,
      };
    }
  }

  downloadCutProjectBundle(blob, fileName);
  return {
    destination: 'local',
    fileName,
    message: `Downloaded "${fileName}" local backup (connect drive.gleedwave.ai for cloud sync).`,
  };
}

export async function parseCutProjectBundleFile(
  file: File,
): Promise<GleedwaveCutProjectBundle | null> {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as Partial<GleedwaveCutProjectBundle>;
    if (
      !parsed ||
      parsed.format !== 'gleedwave-cut-project' ||
      typeof parsed.persisted !== 'object' ||
      !parsed.persisted
    ) {
      return null;
    }
    return {
      format: 'gleedwave-cut-project',
      schemaVersion: parsed.schemaVersion ?? CUT_SCHEMA_VERSION,
      projectName: parsed.projectName || file.name.replace(/\.gleedwave-cut\.json$/i, ''),
      savedAt: parsed.savedAt || new Date().toISOString(),
      persisted: parsed.persisted as CutPersistedState,
      v1Clips: Array.isArray(parsed.v1Clips) ? parsed.v1Clips : [],
      v2Clips: Array.isArray(parsed.v2Clips) ? parsed.v2Clips : [],
      a1Clips: Array.isArray(parsed.a1Clips) ? parsed.a1Clips : [],
      a2Clips: Array.isArray(parsed.a2Clips) ? parsed.a2Clips : [],
    };
  } catch {
    return null;
  }
}
