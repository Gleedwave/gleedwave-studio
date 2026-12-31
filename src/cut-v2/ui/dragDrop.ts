import { CUT_DND_MIME } from '../core/schema.ts';
import type { CutDragPayload } from '../core/schema.ts';

let activeDragFallback: CutDragPayload | null = null;

/**
 * Writes a standardized `application/x-gleedwave-cut` drag payload to the
 * DataTransfer object (with text/plain + in-memory fallback for browsers or
 * synthetic drag events that strip custom MIME types during dragover).
 */
export function writeCutDragPayload(
  dataTransfer: DataTransfer | null,
  payload: CutDragPayload
): void {
  activeDragFallback = payload;
  if (!dataTransfer) return;
  const serialized = JSON.stringify(payload);
  try {
    dataTransfer.setData(CUT_DND_MIME, serialized);
    dataTransfer.setData('text/plain', serialized);
    dataTransfer.effectAllowed = 'copy';
  } catch {
    // Ignore restricted DataTransfer in synthetic environments
  }
}

/**
 * Reads a `CutDragPayload` from a drop event's DataTransfer (or falls back to
 * the active in-memory drag payload if custom MIME data was stripped).
 */
export function readCutDragPayload(
  dataTransfer: DataTransfer | null
): CutDragPayload | null {
  if (dataTransfer) {
    const raw =
      dataTransfer.getData(CUT_DND_MIME) || dataTransfer.getData('text/plain');
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<CutDragPayload>;
        if (parsed && typeof parsed.kind === 'string' && typeof parsed.id === 'string') {
          return {
            kind: parsed.kind,
            id: parsed.id,
            payload: (parsed.payload && typeof parsed.payload === 'object'
              ? parsed.payload
              : {}) as Record<string, unknown>,
          };
        }
      } catch {
        // Fall through to in-memory payload
      }
    }
  }
  return activeDragFallback;
}

export function getActiveCutDragPayload(): CutDragPayload | null {
  return activeDragFallback;
}

export function clearActiveCutDragPayload(): void {
  activeDragFallback = null;
}
