/**
 * Single client-side entitlement helper for Gleedwave Studio Pro tier gating.
 * Replace or hydrate from authenticated billing claims when server auth is attached.
 */

export type StudioTier = 'free' | 'pro';

const ENTITLEMENT_STORAGE_KEY = 'gleedwave_studio_tier_v1';

/**
 * Pre-launch switch: unlocks all Pro templates while `/pricing` and billing
 * are not yet live. Set to `false` (or set `VITE_UNLOCK_PRO_TEMPLATES=false`)
 * to re-enable Pro gating in one line.
 */
export const PRELAUNCH_UNLOCK_ALL_PRO =
  (import.meta.env.VITE_UNLOCK_PRO_TEMPLATES as string | undefined) !== 'false';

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
  if (PRELAUNCH_UNLOCK_ALL_PRO) return true;
  return getUserStudioTier() === 'pro';
}

export function canAccessTier(tier: StudioTier): boolean {
  if (tier === 'free') return true;
  return hasProEntitlement();
}
