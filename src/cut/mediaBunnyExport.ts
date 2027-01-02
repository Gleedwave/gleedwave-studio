/**
 * Backwards-compatible MediaBunny export facade delegating to `src/cut/mediaEngine.ts`.
 */

import {
  canUseWebCodecsForSettings,
  exportTimelineWithWebCodecs,
  type TimelineExportArgs,
  type TimelineExportResult,
} from './mediaEngine';

export type MediaBunnyExportArgs = TimelineExportArgs;
export type MediaBunnyExportResult = TimelineExportResult;

export const canUseMediaBunnyExport = canUseWebCodecsForSettings;
export const exportTimelineWithMediaBunny = exportTimelineWithWebCodecs;
