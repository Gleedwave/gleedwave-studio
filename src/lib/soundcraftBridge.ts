/**
 * Typed Command Bridge: Gleedwave Studio (/audio) -> window.soundcraft
 *
 * Every command ID and parameter payload in this file is derived directly from
 * the live 745-command schema returned by `window.soundcraft.commands()`.
 */

import type { ProEqConfig, TrackKind } from '../audio/types';
import {
  executeSoundCraftCommand,
  inspectSoundCraftDocument,
  type SoundCraftControlResponse,
} from './soundcraftWasm';

/** Exact command IDs verified against live `window.soundcraft.commands()`. */
export const SOUNDCRAFT_COMMANDS = {
  // Transport
  TRANSPORT_PLAY: 'transport.play',
  TRANSPORT_PAUSE: 'transport.pause',
  TRANSPORT_STOP: 'transport.stop',
  TRANSPORT_TOGGLE: 'transport.toggle',
  TRANSPORT_LOCATE: 'transport.locate',
  TRANSPORT_RTZ: 'transport.rtz',
  TRANSPORT_STATUS: 'transport.status',
  LOOP_PLAYBACK: 'options.loop_playback',
  TEMPO_SET: 'event.tempo',

  // Track controls
  TRACK_NEW: 'track.new',
  TRACK_DELETE: 'track.delete',
  TRACK_RENAME: 'track.rename',
  TRACK_MUTE: 'mix.mute',
  TRACK_SOLO: 'mix.solo',
  TRACK_RECORD_ARM: 'mix.record_arm',

  // Mixer & EQ
  MIX_VOLUME: 'mix.volume',
  MIX_PAN: 'mix.pan',
  MIX_INSERT: 'mix.insert',
  MIX_INSERT_PARAM: 'mix.insert_param',
  MIX_INSERT_PARAMS: 'mix.insert_params',
  MIX_INSERT_BYPASS: 'mix.insert_bypass',

  // Session & History
  UNDO: 'edit.undo',
  REDO: 'edit.redo',
  SESSION_NEW: 'session.new',
  SESSION_OPEN: 'session.open',
  SESSION_SAVE: 'session.save',
  FILE_BOUNCE_MIX: 'file.bounce_mix',
} as const;

export interface SoundCraftDocInsert {
  slot: number;
  plugin: string;
  active: boolean;
  bypass: boolean;
  params?: Record<string, number> | null;
}

export interface SoundCraftDocTrack {
  id: number;
  name: string;
  kind: 'audio' | 'aux' | 'master' | 'midi' | 'instrument' | 'vca' | 'folder' | string;
  format?: string;
  mute: boolean;
  solo: boolean;
  record_arm?: boolean;
  volume_db: number;
  pan: number[];
  inserts?: SoundCraftDocInsert[];
}

export interface SoundCraftDocSnapshot {
  name: string;
  dirty: boolean;
  sampleRate: number;
  bpm: number;
  playing: boolean;
  recording: boolean;
  positionSamples: number;
  positionSec: number;
  lengthSamples: number;
  lengthSec: number;
  tracks: SoundCraftDocTrack[];
  masterTrackId: number | null;
  canUndo: boolean;
  canRedo: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function isReady(): boolean {
  return (
    typeof window !== 'undefined' &&
    !!window.soundcraft &&
    typeof window.soundcraft.execute === 'function'
  );
}

let cachedSnapshot: SoundCraftDocSnapshot | null = null;
const throttleTimers = new Map<string, number>();
const pendingThrottledCalls = new Map<string, () => void>();

function scheduleThrottled(key: string, fn: () => void, intervalMs = 36): void {
  pendingThrottledCalls.set(key, fn);
  if (throttleTimers.has(key)) return;
  const id = window.setTimeout(() => {
    throttleTimers.delete(key);
    const next = pendingThrottledCalls.get(key);
    pendingThrottledCalls.delete(key);
    if (next) next();
  }, intervalMs);
  throttleTimers.set(key, id);
}

export function clearBridgeThrottleTimers(): void {
  for (const id of throttleTimers.values()) {
    window.clearTimeout(id);
  }
  throttleTimers.clear();
  pendingThrottledCalls.clear();
}

export function parseSoundCraftDoc(raw: SoundCraftControlResponse | null): SoundCraftDocSnapshot | null {
  if (!raw || raw.ok === false) return null;
  const sampleRate = typeof raw.sample_rate === 'number' && raw.sample_rate > 0 ? raw.sample_rate : 48000;
  const transport = (raw.transport as { playing?: boolean; recording?: boolean; position?: number } | undefined) ?? {};
  const positionSamples = typeof transport.position === 'number' ? transport.position : 0;
  const lengthSamples = typeof raw.length_samples === 'number' ? raw.length_samples : 0;
  const tempoArr = Array.isArray(raw.tempo) ? (raw.tempo as Array<{ bpm?: number }>) : [];
  const bpm = typeof tempoArr[0]?.bpm === 'number' ? tempoArr[0].bpm : 120;
  const rawTracks = Array.isArray(raw.tracks) ? (raw.tracks as SoundCraftDocTrack[]) : [];
  const master = rawTracks.find((t) => t.kind === 'master') ?? null;

  const snap: SoundCraftDocSnapshot = {
    name: typeof raw.name === 'string' ? raw.name : 'SoundCraft Session',
    dirty: Boolean(raw.dirty),
    sampleRate,
    bpm,
    playing: Boolean(transport.playing),
    recording: Boolean(transport.recording),
    positionSamples,
    positionSec: positionSamples / sampleRate,
    lengthSamples,
    lengthSec: lengthSamples / sampleRate,
    tracks: rawTracks,
    masterTrackId: master ? master.id : null,
    canUndo: raw.undo !== null && raw.undo !== undefined,
    canRedo: raw.redo !== null && raw.redo !== undefined,
  };
  cachedSnapshot = snap;
  return snap;
}

export function getCachedSoundCraftSnapshot(): SoundCraftDocSnapshot | null {
  return cachedSnapshot;
}

export async function refreshSoundCraftSnapshot(): Promise<SoundCraftDocSnapshot | null> {
  if (!isReady()) return null;
  const raw = await inspectSoundCraftDocument();
  return parseSoundCraftDoc(raw);
}

/**
 * Resolves a React UI track index (0-based) to a live SoundCraft numeric track ID.
 * Prefers non-master/non-aux tracks in order, falling back to the first available track.
 */
export function resolveSoundCraftTrack(trackIndex: number): SoundCraftDocTrack | null {
  const snap = cachedSnapshot;
  if (!snap || snap.tracks.length === 0) return null;
  const playable = snap.tracks.filter((t) => t.kind !== 'master' && t.kind !== 'aux');
  if (playable.length > 0) {
    return playable[clamp(trackIndex, 0, playable.length - 1)] ?? playable[0] ?? null;
  }
  return snap.tracks[clamp(trackIndex, 0, snap.tracks.length - 1)] ?? null;
}

async function ensureSoundCraftTrack(trackIndex: number): Promise<SoundCraftDocTrack | null> {
  if (!cachedSnapshot) {
    await refreshSoundCraftSnapshot();
  }
  return resolveSoundCraftTrack(trackIndex);
}

function resolveMasterTrack(): SoundCraftDocTrack | null {
  const snap = cachedSnapshot;
  if (!snap) return null;
  return snap.tracks.find((t) => t.kind === 'master') ?? null;
}

async function ensureMasterTrack(): Promise<SoundCraftDocTrack | null> {
  if (!cachedSnapshot) {
    await refreshSoundCraftSnapshot();
  }
  return resolveMasterTrack();
}

async function exec(
  command: string,
  params?: Record<string, unknown>,
): Promise<SoundCraftControlResponse> {
  if (!isReady()) {
    return { ok: false, error: 'SoundCraft WASM engine is not ready' };
  }
  return executeSoundCraftCommand(command, params);
}

// ---------------------------------------------------------------------------
// 1. Transport Commands
// ---------------------------------------------------------------------------

export function scPlay(fromSec?: number): Promise<SoundCraftControlResponse> {
  if (typeof fromSec === 'number' && Number.isFinite(fromSec) && fromSec >= 0) {
    const sr = cachedSnapshot?.sampleRate ?? 48000;
    return exec(SOUNDCRAFT_COMMANDS.TRANSPORT_PLAY, { from: Math.round(fromSec * sr) });
  }
  return exec(SOUNDCRAFT_COMMANDS.TRANSPORT_PLAY, {});
}

export function scPause(): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.TRANSPORT_PAUSE, {});
}

export function scStop(): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.TRANSPORT_STOP, {});
}

export function scTogglePlay(): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.TRANSPORT_TOGGLE, {});
}

export function scReturnToZero(): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.TRANSPORT_RTZ, {});
}

export function scRecord(): Promise<SoundCraftControlResponse> {
  return exec('transport.record', {});
}

export function scSeek(seconds: number): Promise<SoundCraftControlResponse> {
  const sr = cachedSnapshot?.sampleRate ?? 48000;
  const samples = Math.max(0, Math.round(seconds * sr));
  return exec(SOUNDCRAFT_COMMANDS.TRANSPORT_LOCATE, { at: samples });
}

export function scSetLoop(enabled: boolean): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.LOOP_PLAYBACK, { value: enabled });
}

export function scSetTempo(bpm: number): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.TEMPO_SET, { bpm: clamp(Math.round(bpm * 100) / 100, 20, 300) });
}

export function scAddMarker(name: string, seconds?: number): Promise<SoundCraftControlResponse> {
  const sr = cachedSnapshot?.sampleRate ?? 48000;
  const params: Record<string, unknown> = { name };
  if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0) {
    params.at = Math.round(seconds * sr);
  }
  return exec('marker.add', params);
}

// ---------------------------------------------------------------------------
// 2. Track Control Commands
// ---------------------------------------------------------------------------

function mapTrackKind(kind: TrackKind): 'audio' | 'instrument' | 'aux' | 'master' {
  if (kind === 'instrument' || kind === 'synth' || kind === 'keys') return 'instrument';
  return 'audio';
}

export function scAddTrack(name: string, kind: TrackKind = 'audio'): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.TRACK_NEW, {
    count: 1,
    kind: mapTrackKind(kind),
    format: 'stereo',
    name,
  });
}

export async function scDeleteTrack(trackIndex: number): Promise<SoundCraftControlResponse> {
  const t = await ensureSoundCraftTrack(trackIndex);
  if (!t) return { ok: false, error: 'No matching SoundCraft track' };
  return exec(SOUNDCRAFT_COMMANDS.TRACK_DELETE, { tracks: [t.id] });
}

export async function scRenameTrack(trackIndex: number, name: string): Promise<SoundCraftControlResponse> {
  const t = await ensureSoundCraftTrack(trackIndex);
  if (!t) return { ok: false, error: 'No matching SoundCraft track' };
  return exec(SOUNDCRAFT_COMMANDS.TRACK_RENAME, { track: t.id, name });
}

export async function scSetTrackMute(trackIndex: number, muted: boolean): Promise<SoundCraftControlResponse> {
  const t = await ensureSoundCraftTrack(trackIndex);
  if (!t) return { ok: false, error: 'No matching SoundCraft track' };
  return exec(SOUNDCRAFT_COMMANDS.TRACK_MUTE, { tracks: [t.id], value: muted });
}

export async function scSetTrackSolo(trackIndex: number, solo: boolean): Promise<SoundCraftControlResponse> {
  const t = await ensureSoundCraftTrack(trackIndex);
  if (!t) return { ok: false, error: 'No matching SoundCraft track' };
  return exec(SOUNDCRAFT_COMMANDS.TRACK_SOLO, { tracks: [t.id], value: solo });
}

export async function scSetTrackRecordArm(trackIndex: number, armed: boolean): Promise<SoundCraftControlResponse> {
  const t = await ensureSoundCraftTrack(trackIndex);
  if (!t) return { ok: false, error: 'No matching SoundCraft track' };
  return exec(SOUNDCRAFT_COMMANDS.TRACK_RECORD_ARM, { tracks: [t.id], value: armed });
}

// ---------------------------------------------------------------------------
// 3. Mixer & EQ Commands (with 60 FPS drag throttling)
// ---------------------------------------------------------------------------

export async function scSetTrackVolume(trackIndex: number, db: number): Promise<SoundCraftControlResponse> {
  const t = await ensureSoundCraftTrack(trackIndex);
  if (!t) return { ok: false, error: 'No matching SoundCraft track' };
  return exec(SOUNDCRAFT_COMMANDS.MIX_VOLUME, {
    tracks: [t.id],
    db: clamp(db, -144, 12),
  });
}

export function scSetTrackVolumeThrottled(trackIndex: number, db: number): void {
  scheduleThrottled(`vol:${trackIndex}`, () => {
    void scSetTrackVolume(trackIndex, db);
  });
}

export async function scSetTrackPan(trackIndex: number, pan: number): Promise<SoundCraftControlResponse> {
  const t = await ensureSoundCraftTrack(trackIndex);
  if (!t) return { ok: false, error: 'No matching SoundCraft track' };
  const clamped = clamp(pan, -1, 1);
  // Stereo tracks in SoundCraft take index: 0 | 1; mono tracks omit index.
  const isStereo = (t.pan?.length ?? 1) >= 2 || t.format?.toLowerCase() === 'stereo';
  if (isStereo) {
    return exec(SOUNDCRAFT_COMMANDS.MIX_PAN, { tracks: [t.id], pan: clamped, index: 0 });
  }
  return exec(SOUNDCRAFT_COMMANDS.MIX_PAN, { tracks: [t.id], pan: clamped });
}

export function scSetTrackPanThrottled(trackIndex: number, pan: number): void {
  scheduleThrottled(`pan:${trackIndex}`, () => {
    void scSetTrackPan(trackIndex, pan);
  });
}

export async function scSetMasterVolume(db: number): Promise<SoundCraftControlResponse> {
  const master = await ensureMasterTrack();
  if (!master) return { ok: false, error: 'No SoundCraft master track found' };
  return exec(SOUNDCRAFT_COMMANDS.MIX_VOLUME, {
    tracks: [master.id],
    db: clamp(db, -144, 12),
  });
}

export function scSetMasterVolumeThrottled(db: number): void {
  scheduleThrottled('vol:master', () => {
    void scSetMasterVolume(db);
  });
}

/**
 * Converts Gleedwave's 6-band ProEqConfig into SoundCraft's built-in `eq_7band` parameter map.
 */
export function proEqToSoundCraftParams(eq: ProEqConfig): Record<string, number> {
  const params: Record<string, number> = {};

  // Band 0 -> low_shelf / hpf, Band 1 -> low_mid, Band 2 -> mid, Band 3 -> high_mid, Band 4/5 -> high_shelf / lpf
  const slotMap = [
    { prefix: 'low_shelf', minFreq: 20, maxFreq: 1000 },
    { prefix: 'low_mid', minFreq: 20, maxFreq: 2000 },
    { prefix: 'mid', minFreq: 100, maxFreq: 8000 },
    { prefix: 'high_mid', minFreq: 200, maxFreq: 20000 },
    { prefix: 'high_shelf', minFreq: 1000, maxFreq: 20000 },
  ] as const;

  const band0 = eq.bands[0];
  if (band0 && band0.type === 'lowcut') {
    params.hpf_on = band0.enabled ? 1 : 0;
    params.hpf_freq = clamp(band0.freq, 10, 8000);
  }

  for (let i = 0; i < Math.min(eq.bands.length, slotMap.length); i += 1) {
    const band = eq.bands[i];
    const spec = slotMap[i];
    params[`${spec.prefix}_on`] = band.enabled ? 1 : 0;
    params[`${spec.prefix}_freq`] = clamp(band.freq, spec.minFreq, spec.maxFreq);
    params[`${spec.prefix}_gain`] = clamp(band.gainDb, -24, 24);
    params[`${spec.prefix}_q`] = clamp(band.q, 0.1, 10);
  }

  const band5 = eq.bands[5];
  if (band5) {
    params.lpf_on = band5.type === 'highcut' && band5.enabled ? 1 : 0;
    params.lpf_freq = clamp(band5.freq, 120, 20000);
  }

  return params;
}

async function ensureEqInsertSlot(track: SoundCraftDocTrack): Promise<number> {
  const existing = track.inserts?.find((ins) => ins.plugin === 'eq_7band');
  if (existing) return existing.slot;

  const usedSlots = new Set((track.inserts ?? []).map((ins) => ins.slot));
  let freeSlot = 0;
  while (usedSlots.has(freeSlot) && freeSlot < 9) freeSlot += 1;

  await exec(SOUNDCRAFT_COMMANDS.MIX_INSERT, {
    track: track.id,
    slot: freeSlot,
    plugin: 'eq_7band',
  });
  return freeSlot;
}

export async function scApplyEq(
  targetMode: 'track' | 'master',
  trackIndex: number,
  eq: ProEqConfig,
): Promise<SoundCraftControlResponse> {
  const target =
    targetMode === 'master' ? await ensureMasterTrack() : await ensureSoundCraftTrack(trackIndex);
  if (!target) return { ok: false, error: 'No matching SoundCraft EQ target track' };

  const slot = await ensureEqInsertSlot(target);
  await exec(SOUNDCRAFT_COMMANDS.MIX_INSERT_BYPASS, {
    track: target.id,
    slot,
    value: !eq.enabled,
  });
  return exec(SOUNDCRAFT_COMMANDS.MIX_INSERT_PARAMS, {
    track: target.id,
    slot,
    params: proEqToSoundCraftParams(eq),
  });
}

export function scApplyEqThrottled(
  targetMode: 'track' | 'master',
  trackIndex: number,
  eq: ProEqConfig,
): void {
  const key = targetMode === 'master' ? 'eq:master' : `eq:${trackIndex}`;
  scheduleThrottled(
    key,
    () => {
      void scApplyEq(targetMode, trackIndex, eq);
    },
    48,
  );
}

// ---------------------------------------------------------------------------
// 4. Session & History Commands
// ---------------------------------------------------------------------------

export function scUndo(): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.UNDO, {});
}

export function scRedo(): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.REDO, {});
}

export function scNewSession(
  template: 'blank' | 'demo' = 'blank',
  name = 'Untitled',
): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.SESSION_NEW, {
    name,
    template,
    replace: true,
  });
}

export function scOpenSession(): Promise<SoundCraftControlResponse> {
  return exec(SOUNDCRAFT_COMMANDS.SESSION_OPEN, {});
}

export function scSaveSession(filename = 'gleedwave-session.scraftz'): Promise<SoundCraftControlResponse> {
  const safeName = filename.endsWith('.scraftz') ? filename : `${filename}.scraftz`;
  return exec('session.save_as', { path: safeName, replace: true });
}

export function scBounceMixWav(options?: {
  filename?: string;
  bitDepth?: 16 | 24;
  sampleRate?: 44100 | 48000;
}): Promise<SoundCraftControlResponse> {
  const filename = options?.filename || 'gleedwave-mixdown.wav';
  return exec(SOUNDCRAFT_COMMANDS.FILE_BOUNCE_MIX, {
    path: filename,
    format: 'wav',
    bit_depth: options?.bitDepth ?? 24,
    sample_rate: options?.sampleRate ?? 48000,
    replace: true,
  });
}

// ---------------------------------------------------------------------------
// 5. Throttled docInspect() Sync Loop (stops immediately on unmount)
// ---------------------------------------------------------------------------

export function startSoundCraftSyncLoop(
  onSnapshot: (snap: SoundCraftDocSnapshot) => void,
  intervalMs = 180,
): () => void {
  let stopped = false;
  let rafId = 0;
  let inFlight = false;
  let lastPollMs = 0;

  const tick = (now: number) => {
    if (stopped) return;
    if (!inFlight && now - lastPollMs >= intervalMs && isReady()) {
      inFlight = true;
      lastPollMs = now;
      void refreshSoundCraftSnapshot()
        .then((snap) => {
          if (!stopped && snap) onSnapshot(snap);
        })
        .catch(() => {
          // Ignore transient poll errors during unmount
        })
        .finally(() => {
          inFlight = false;
        });
    }
    rafId = window.requestAnimationFrame(tick);
  };

  rafId = window.requestAnimationFrame(tick);

  return () => {
    stopped = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    clearBridgeThrottleTimers();
  };
}
