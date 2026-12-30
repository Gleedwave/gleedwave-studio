/**
 * Single client-side entitlement helper for Gleedwave Studio Pro tier gating.
 * Replace or hydrate from authenticated billing claims when server auth is attached.
 */

export type StudioTier = 'free' | 'pro';

const ENTITLEMENT_STORAGE_KEY = 'gleedwave_studio_tier_v1';

export function getUserStudioTier(): StudioTier {
  if (typeof window === 'undefined') return 'free';
  try {
    const stored = window.localStorage.getItem(ENTITLEMENT_STORAGE_KEY);
    if (stored === 'pro') return 'pro';
  } catch {
    // Ignore storage restrictions
  }
  return 'free';
}

export function hasProEntitlement(): boolean {
  return getUserStudioTier() === 'pro';
}

export function canAccessTier(tier: StudioTier): boolean {
  if (tier === 'free') return true;
  return hasProEntitlement();
}
