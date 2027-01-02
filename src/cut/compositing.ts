import type {
  AudioClip,
  ExtraTrack,
  ExtraTrackKind,
  LaneId,
  OverlayClip,
  TextClip,
  VideoClip,
} from './types';
import { DEFAULT_TRACK_ORDER } from './types';

/** What a lane renders. 'audio' covers both Audio and SFX lanes. */
export type LaneKind = 'video' | 'text' | 'overlay' | 'audio';

export interface LaneInfo {
  id: LaneId;
  kind: LaneKind;
  core: boolean;
  /** Clip array the lane's clips are stored in. */
  storage: 'V1' | 'V2' | 'T1' | 'O1' | 'A1' | 'A2';
  /** Index in the (top-first) track order. 0 = topmost on screen. */
  index: number;
  /**
   * Compositing rank among *visual* lanes: 0 = bottom of the picture,
   * higher = drawn later (on top). Audio lanes have rank -1.
   */
  rank: number;
}

const CORE_KIND: Record<string, LaneKind> = {
  V1: 'video',
  V2: 'video',
  T1: 'text',
  O1: 'overlay',
  A1: 'audio',
  A2: 'audio',
};

export function extraKindToLaneKind(kind: ExtraTrackKind): LaneKind {
  if (kind === 'video') return 'video';
  if (kind === 'text') return 'text';
  if (kind === 'overlay') return 'overlay';
  return 'audio';
}

/** Which of the six core clip arrays an extra lane of `kind` stores its clips in. */
export function extraKindStorage(kind: ExtraTrackKind): LaneInfo['storage'] {
  if (kind === 'video') return 'V2';
  if (kind === 'text') return 'T1';
  if (kind === 'overlay') return 'O1';
  if (kind === 'audio') return 'A1';
  return 'A2';
}

/** Normalizes a persisted track order against the known lanes (top-first). */
export function normalizeLaneOrder(
  trackOrder: LaneId[] | undefined,
  extraTracks: ExtraTrack[] | undefined,
): LaneId[] {
  const extras = extraTracks ?? [];
  const known = new Set<string>([...DEFAULT_TRACK_ORDER, ...extras.map((x) => x.id)]);
  const out: LaneId[] = [];
  for (const id of trackOrder && trackOrder.length > 0 ? trackOrder : DEFAULT_TRACK_ORDER) {
    if (known.has(id) && !out.includes(id)) out.push(id);
  }
  for (const id of DEFAULT_TRACK_ORDER) if (!out.includes(id)) out.push(id);
  for (const x of extras) if (!out.includes(x.id)) out.unshift(x.id);
  return out;
}

/**
 * Resolves every lane with its compositing rank. The top row of the timeline
 * (index 0) is the topmost layer on screen, so rank grows towards index 0.
 */
export function resolveLanes(
  trackOrder: LaneId[] | undefined,
  extraTracks: ExtraTrack[] | undefined,
): LaneInfo[] {
  const order = normalizeLaneOrder(trackOrder, extraTracks);
  const extraById = new Map((extraTracks ?? []).map((x) => [x.id, x] as const));
  const lanes: LaneInfo[] = order.map((id, index) => {
    const extra = extraById.get(id);
    const kind = extra ? extraKindToLaneKind(extra.kind) : (CORE_KIND[id] ?? 'video');
    const storage = extra ? extraKindStorage(extra.kind) : (id as LaneInfo['storage']);
    return { id, kind, core: !extra, storage, index, rank: -1 };
  });
  const visual = lanes.filter((l) => l.kind !== 'audio');
  const n = visual.length;
  for (const l of visual) l.rank = n - 1 - visual.indexOf(l);
  return lanes;
}

/** Visual lanes ordered bottom → top (the order they are composited in). */
export function compositingStack(lanes: LaneInfo[]): LaneInfo[] {
  return lanes.filter((l) => l.kind !== 'audio').sort((a, b) => a.rank - b.rank);
}

/** True when `clip` belongs to `lane` (core lanes own untagged clips). */
export function clipInLane(clip: { lane?: LaneId }, lane: LaneInfo): boolean {
  return lane.core ? !clip.lane || clip.lane === lane.id : clip.lane === lane.id;
}

export interface LaneClipSets {
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  t1Clips: TextClip[];
  o1Clips: OverlayClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
}

export function laneClips(lane: LaneInfo, sets: LaneClipSets): Array<
  VideoClip | TextClip | OverlayClip | AudioClip
> {
  const src: Array<VideoClip | TextClip | OverlayClip | AudioClip> =
    lane.storage === 'V1'
      ? sets.v1Clips
      : lane.storage === 'V2'
        ? sets.v2Clips
        : lane.storage === 'T1'
          ? sets.t1Clips
          : lane.storage === 'O1'
            ? sets.o1Clips
            : lane.storage === 'A1'
              ? sets.a1Clips
              : sets.a2Clips;
  return src.filter((c) => clipInLane(c, lane));
}

/** One composited layer at a given instant. */
export interface CompositeLayer {
  lane: LaneInfo;
  /** True when the lane is below the V1 base in the stack. */
  belowV1: boolean;
  video?: VideoClip[];
  text?: TextClip[];
  overlay?: OverlayClip[];
}

export interface LayerVisibility {
  v2Visible?: boolean;
  t1Visible?: boolean;
  o1Visible?: boolean;
  hiddenTracks?: Partial<Record<LaneId, boolean>>;
}

export function isLaneVisible(lane: LaneInfo, vis: LayerVisibility): boolean {
  if (lane.id === 'V2') return vis.v2Visible !== false;
  if (lane.id === 'T1') return vis.t1Visible !== false;
  if (lane.id === 'O1') return vis.o1Visible !== false;
  if (lane.id === 'V1') return true;
  return !vis.hiddenTracks?.[lane.id];
}

/**
 * Builds the bottom → top list of non-V1 layers active at `time`
 * (preview) or, with `time = null`, all clips regardless of time (export).
 */
export function buildLayers(
  lanes: LaneInfo[],
  sets: LaneClipSets,
  vis: LayerVisibility,
  time: number | null,
): CompositeLayer[] {
  const stack = compositingStack(lanes);
  const v1 = stack.find((l) => l.id === 'V1');
  const v1Rank = v1 ? v1.rank : -1;
  const active = <T extends { start: number; duration: number; disabled?: boolean }>(c: T) =>
    !c.disabled && (time === null || (time >= c.start && time <= c.start + c.duration));
  const out: CompositeLayer[] = [];
  for (const lane of stack) {
    if (lane.id === 'V1' || !isLaneVisible(lane, vis)) continue;
    const clips = laneClips(lane, sets).filter(active);
    const layer: CompositeLayer = { lane, belowV1: lane.rank < v1Rank };
    if (lane.kind === 'video') layer.video = clips as VideoClip[];
    else if (lane.kind === 'text') layer.text = clips as TextClip[];
    else layer.overlay = clips as OverlayClip[];
    out.push(layer);
  }
  return out;
}

/** Video clips are only "active" at `time` when time ∈ [start, start+duration) and not disabled. */
export function activeVideo(clips: VideoClip[], time: number): VideoClip | null {
  return clips.find((c) => !c.disabled && time >= c.start && time < c.start + c.duration) ?? null;
}
