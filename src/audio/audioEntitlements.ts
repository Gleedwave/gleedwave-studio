import { useCallback, useEffect, useState } from 'react';

export type AudioSubscriptionTier = 'free' | 'starter' | 'pro' | 'studio';

export type AudioAiFeatureId =
  | 'song-generation'
  | 'two-variations'
  | 'style-consistency'
  | 'section-replace'
  | 'track-extend'
  | 'stem-separation'
  | 'add-vocals-instrumental'
  | 'audio-to-cover'
  | 'auto-lyric-sync';

export interface AudioEntitlementConfig {
  tier: AudioSubscriptionTier;
  tierLabel: string;
  badgeLabel: string;
  isPaid: boolean;
  isPreviewOverride: boolean;
  monthlyPriceLabel: string;
  features: {
    multiTrackDaw: boolean;
    liveSynthAndDrums: boolean;
    micRecording: boolean;
    webAudioFxRack: boolean;
    lyricsTapSync: boolean;
    localExports: boolean;
    cutHandoff: boolean;
    aiSongGeneration: boolean;
    twoTrackVariations: boolean;
    styleConsistencyPresets: boolean;
    sectionReplaceInpaint: boolean;
    trackExtendCoverMashup: boolean;
    stemSeparation: boolean;
    aiAutoLyricSync: boolean;
  };
}

const TIER_PREVIEW_STORAGE_KEY = 'gleedwave_audio_tier_preview_v1';
const TIER_CHANGED_EVENT = 'gleedwave:audio-tier-changed';

const TIER_META: Record<
  AudioSubscriptionTier,
  { tierLabel: string; badgeLabel: string; isPaid: boolean; monthlyPriceLabel: string }
> = {
  free: {
    tierLabel: 'Free Studio',
    badgeLabel: 'Free DAW',
    isPaid: false,
    monthlyPriceLabel: '$0 · Client-Side',
  },
  starter: {
    tierLabel: 'Starter AI',
    badgeLabel: 'AI Unlocked',
    isPaid: true,
    monthlyPriceLabel: 'Starter Tier',
  },
  pro: {
    tierLabel: 'Pro AI Studio',
    badgeLabel: 'AI Unlocked',
    isPaid: true,
    monthlyPriceLabel: 'Pro Tier',
  },
  studio: {
    tierLabel: 'Studio Max',
    badgeLabel: 'AI Unlocked',
    isPaid: true,
    monthlyPriceLabel: 'Studio Tier',
  },
};

function parseTier(raw: string | undefined | null): AudioSubscriptionTier | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === 'free' ||
    normalized === 'starter' ||
    normalized === 'pro' ||
    normalized === 'studio'
  ) {
    return normalized;
  }
  return null;
}

export function resolveActiveAudioTier(): {
  tier: AudioSubscriptionTier;
  isPreviewOverride: boolean;
} {
  if (typeof window !== 'undefined') {
    try {
      const preview = parseTier(window.localStorage.getItem(TIER_PREVIEW_STORAGE_KEY));
      if (preview) {
        return { tier: preview, isPreviewOverride: true };
      }
    } catch {
      // Ignore storage access errors
    }

    const winUserTier = (
      window as unknown as { __GLEEDWAVE_USER_TIER__?: string }
    ).__GLEEDWAVE_USER_TIER__;
    const fromWindow = parseTier(winUserTier);
    if (fromWindow) {
      return { tier: fromWindow, isPreviewOverride: false };
    }
  }

  const fromEnv = parseTier(
    import.meta.env.VITE_AUDIO_DEFAULT_TIER as string | undefined,
  );
  if (fromEnv) {
    return { tier: fromEnv, isPreviewOverride: false };
  }

  return { tier: 'free', isPreviewOverride: false };
}

export function getAudioEntitlements(
  tier: AudioSubscriptionTier,
  isPreviewOverride = false,
): AudioEntitlementConfig {
  const meta = TIER_META[tier];
  const paid = meta.isPaid;

  return {
    tier,
    tierLabel: meta.tierLabel,
    badgeLabel: meta.badgeLabel,
    isPaid: paid,
    isPreviewOverride,
    monthlyPriceLabel: meta.monthlyPriceLabel,
    features: {
      // 100% Free Client-Side DAW features (zero AI, zero server GPU)
      multiTrackDaw: true,
      liveSynthAndDrums: true,
      micRecording: true,
      webAudioFxRack: true,
      lyricsTapSync: true,
      localExports: true,
      cutHandoff: true,
      // Paid Tier AI Music features
      aiSongGeneration: paid,
      twoTrackVariations: paid,
      styleConsistencyPresets: paid,
      sectionReplaceInpaint: paid,
      trackExtendCoverMashup: paid,
      stemSeparation: paid,
      aiAutoLyricSync: paid,
    },
  };
}

export function hasAiFeatureAccess(
  entitlements: AudioEntitlementConfig,
  feature: AudioAiFeatureId,
): boolean {
  switch (feature) {
    case 'song-generation':
      return entitlements.features.aiSongGeneration;
    case 'two-variations':
      return entitlements.features.twoTrackVariations;
    case 'style-consistency':
      return entitlements.features.styleConsistencyPresets;
    case 'section-replace':
      return entitlements.features.sectionReplaceInpaint;
    case 'track-extend':
    case 'add-vocals-instrumental':
    case 'audio-to-cover':
      return entitlements.features.trackExtendCoverMashup;
    case 'stem-separation':
      return entitlements.features.stemSeparation;
    case 'auto-lyric-sync':
      return entitlements.features.aiAutoLyricSync;
  }
}

export function setAudioPreviewTier(tier: AudioSubscriptionTier | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (tier === null) {
      window.localStorage.removeItem(TIER_PREVIEW_STORAGE_KEY);
    } else {
      window.localStorage.setItem(TIER_PREVIEW_STORAGE_KEY, tier);
    }
    window.dispatchEvent(new CustomEvent(TIER_CHANGED_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function useAudioEntitlements() {
  const [state, setState] = useState(() => resolveActiveAudioTier());

  useEffect(() => {
    const sync = () => setState(resolveActiveAudioTier());
    window.addEventListener(TIER_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(TIER_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const entitlements = getAudioEntitlements(state.tier, state.isPreviewOverride);

  const setTierPreview = useCallback((nextTier: AudioSubscriptionTier) => {
    setAudioPreviewTier(nextTier);
  }, []);

  const toggleFreePaidPreview = useCallback(() => {
    const current = resolveActiveAudioTier();
    setAudioPreviewTier(current.tier === 'free' ? 'pro' : 'free');
  }, []);

  return {
    entitlements,
    setTierPreview,
    toggleFreePaidPreview,
  };
}
