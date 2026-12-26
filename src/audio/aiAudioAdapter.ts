import {
  hasAiFeatureAccess,
  type AudioAiFeatureId,
  type AudioEntitlementConfig,
} from './audioEntitlements';
import type { MusicalKey } from './types';

export const AUDIO_AI_API_ENDPOINT =
  (import.meta.env.VITE_AUDIO_AI_API_URL as string | undefined)?.trim() ?? '';

export function isAiAudioBackendConfigured(): boolean {
  return AUDIO_AI_API_ENDPOINT.length > 0;
}

export type AiAdapterErrorCode =
  | 'TIER_LOCKED'
  | 'BACKEND_NOT_CONFIGURED'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR';

export interface AiActionResult<T = Record<string, unknown>> {
  ok: boolean;
  code?: AiAdapterErrorCode;
  actionLabel: string;
  message: string;
  payloadPreview?: Record<string, unknown>;
  data?: T;
}

export interface AiSongGenerationRequest {
  mode: 'vibe' | 'lyrics';
  prompt: string;
  lyrics: string;
  instrumentalOnly: boolean;
  durationSec: number;
  stylePresetLabel: string;
  styleTags: string;
  vocalStyle: string;
  variations: 2;
  bpm: number;
  musicalKey: MusicalKey;
}

export interface AiSectionActionRequest {
  action: 'replace' | 'extend';
  sectionId: string;
  sectionLabel: string;
  startSec: number;
  endSec: number;
  prompt: string;
  bpm: number;
  musicalKey: MusicalKey;
}

export interface AiTrackTransformRequest {
  action: 'split-stems' | 'add-vocals' | 'add-instrumental' | 'audio-to-cover';
  trackId: string;
  trackName: string;
  clipId?: string;
  prompt?: string;
  stems?: ('vocals' | 'drums' | 'bass' | 'other')[];
}

export interface AiAutoLyricSyncRequest {
  trackName: string;
  lyricsText: string;
  durationSec: number;
}

async function dispatchAiAction<T>(
  entitlements: AudioEntitlementConfig,
  feature: AudioAiFeatureId,
  actionLabel: string,
  endpointPath: string,
  payload: Record<string, unknown>,
): Promise<AiActionResult<T>> {
  if (!hasAiFeatureAccess(entitlements, feature)) {
    return {
      ok: false,
      code: 'TIER_LOCKED',
      actionLabel,
      message: `${actionLabel} requires a Paid tier (Starter / Pro). Switch to Free Studio to keep producing locally at $0, or upgrade to unlock AI.`,
      payloadPreview: payload,
    };
  }

  if (!isAiAudioBackendConfigured()) {
    return {
      ok: false,
      code: 'BACKEND_NOT_CONFIGURED',
      actionLabel,
      message: `Paid entitlement verified (${entitlements.tierLabel}), but no AI audio backend is configured yet (set VITE_AUDIO_AI_API_URL to enable live generation). No fake audio was generated.`,
      payloadPreview: payload,
    };
  }

  try {
    const base = AUDIO_AI_API_ENDPOINT.replace(/\/+$/, '');
    const res = await fetch(`${base}${endpointPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gleedwave-Tier': entitlements.tier,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      return {
        ok: false,
        code: 'HTTP_ERROR',
        actionLabel,
        message: `AI audio service returned HTTP ${res.status} for ${actionLabel}.`,
        payloadPreview: payload,
      };
    }

    const data = (await res.json()) as T;
    return {
      ok: true,
      actionLabel,
      message: `${actionLabel} completed via configured AI backend.`,
      data,
    };
  } catch (err) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      actionLabel,
      message:
        err instanceof Error
          ? `Could not reach AI audio backend: ${err.message}`
          : `Could not reach AI audio backend for ${actionLabel}.`,
      payloadPreview: payload,
    };
  }
}

export function requestAiSongGeneration(
  entitlements: AudioEntitlementConfig,
  req: AiSongGenerationRequest,
): Promise<AiActionResult> {
  return dispatchAiAction(
    entitlements,
    'song-generation',
    'Generate 2 Variations',
    '/v1/music/generate',
    { ...req },
  );
}

export function requestAiSectionAction(
  entitlements: AudioEntitlementConfig,
  req: AiSectionActionRequest,
): Promise<AiActionResult> {
  const feature: AudioAiFeatureId =
    req.action === 'replace' ? 'section-replace' : 'track-extend';
  const label =
    req.action === 'replace'
      ? `Replace / Inpaint "${req.sectionLabel}"`
      : `Extend from "${req.sectionLabel}"`;
  return dispatchAiAction(
    entitlements,
    feature,
    label,
    req.action === 'replace' ? '/v1/music/inpaint' : '/v1/music/extend',
    { ...req },
  );
}

export function requestAiTrackTransform(
  entitlements: AudioEntitlementConfig,
  req: AiTrackTransformRequest,
): Promise<AiActionResult> {
  const featureMap: Record<AiTrackTransformRequest['action'], AudioAiFeatureId> = {
    'split-stems': 'stem-separation',
    'add-vocals': 'add-vocals-instrumental',
    'add-instrumental': 'add-vocals-instrumental',
    'audio-to-cover': 'audio-to-cover',
  };
  const labelMap: Record<AiTrackTransformRequest['action'], string> = {
    'split-stems': 'Split Stems (Vocals / Drums / Bass / Other)',
    'add-vocals': 'Add AI Vocals',
    'add-instrumental': 'Add AI Instrumental',
    'audio-to-cover': 'Audio-to-Cover Transform',
  };
  return dispatchAiAction(
    entitlements,
    featureMap[req.action],
    labelMap[req.action],
    `/v1/music/${req.action}`,
    { ...req },
  );
}

export function requestAiAutoLyricSync(
  entitlements: AudioEntitlementConfig,
  req: AiAutoLyricSyncRequest,
): Promise<AiActionResult> {
  return dispatchAiAction(
    entitlements,
    'auto-lyric-sync',
    'AI Auto-Lyric Sync',
    '/v1/music/align-lyrics',
    { ...req },
  );
}
