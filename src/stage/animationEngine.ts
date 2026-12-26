import type {
  AnimationConfig,
  EasingType,
  StageKeyframe,
  StageNode,
  Vec3,
} from './types';

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function applyEasing(t: number, easing: EasingType): number {
  return easing === 'ease-in-out' ? easeInOutCubic(t) : Math.max(0, Math.min(1, t));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export interface EvaluatedNodeTransform {
  position: Vec3;
  rotation: Vec3; // degrees
  scale: Vec3;
}

export interface EvaluatedFrame {
  /** Turntable root Y rotation in radians */
  turntableAngleRad: number;
  /** Optional camera override for Camera Orbit / Push-In modes */
  cameraOverride?: {
    orbitAngleDeltaRad?: number;
    distanceScale?: number;
  };
  /** Per-node transform overrides (from keyframes or object float/spin) */
  nodeTransforms: Map<string, EvaluatedNodeTransform>;
}

/**
 * Evaluates all keyframes and procedural animation modes at a given time (seconds).
 */
export function evaluateStageAnimation(
  nodes: StageNode[],
  animation: AnimationConfig,
  timeSec: number,
): EvaluatedFrame {
  const duration = Math.max(0.5, animation.duration || 6);
  const clampedTime = animation.loop
    ? ((timeSec % duration) + duration) % duration
    : Math.max(0, Math.min(duration, timeSec));
  const progress = clampedTime / duration;

  const nodeTransforms = new Map<string, EvaluatedNodeTransform>();

  // 1. Evaluate manual keyframes per node
  const byNode = new Map<string, StageKeyframe[]>();
  for (const kf of animation.keyframes) {
    const arr = byNode.get(kf.nodeId) ?? [];
    arr.push(kf);
    byNode.set(kf.nodeId, arr);
  }

  for (const [nodeId, list] of byNode.entries()) {
    const sorted = [...list].sort((a, b) => a.time - b.time);
    if (sorted.length === 0) continue;

    if (clampedTime <= sorted[0].time) {
      nodeTransforms.set(nodeId, {
        position: [...sorted[0].position],
        rotation: [...sorted[0].rotation],
        scale: [...sorted[0].scale],
      });
      continue;
    }

    const last = sorted[sorted.length - 1];
    if (clampedTime >= last.time) {
      nodeTransforms.set(nodeId, {
        position: [...last.position],
        rotation: [...last.rotation],
        scale: [...last.scale],
      });
      continue;
    }

    for (let i = 0; i < sorted.length - 1; i += 1) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (clampedTime >= a.time && clampedTime <= b.time) {
        const span = Math.max(0.0001, b.time - a.time);
        const rawT = (clampedTime - a.time) / span;
        const easedT = applyEasing(rawT, b.easing);
        nodeTransforms.set(nodeId, {
          position: lerpVec3(a.position, b.position, easedT),
          rotation: lerpVec3(a.rotation, b.rotation, easedT),
          scale: lerpVec3(a.scale, b.scale, easedT),
        });
        break;
      }
    }
  }

  // 2. Evaluate procedural studio animation modes
  let turntableAngleRad = 0;
  let cameraOverride: EvaluatedFrame['cameraOverride'];

  if (animation.mode === 'turntable-360') {
    turntableAngleRad = progress * Math.PI * 2;
  } else if (animation.mode === 'camera-orbit') {
    cameraOverride = {
      orbitAngleDeltaRad: progress * Math.PI * 2,
      distanceScale: 1,
    };
  } else if (animation.mode === 'camera-push-in') {
    const eased = easeInOutCubic(progress);
    cameraOverride = {
      orbitAngleDeltaRad: eased * 0.22,
      distanceScale: 1.18 - eased * 0.38,
    };
  } else if (animation.mode === 'object-float-spin') {
    for (const node of nodes) {
      if (
        (node.kind === 'primitive' && node.primitive !== 'cyclorama' && node.primitive !== 'plane' && node.id !== 'hero-pedestal') ||
        node.kind === 'imported'
      ) {
        const base = nodeTransforms.get(node.id) ?? {
          position: [...node.position] as Vec3,
          rotation: [...node.rotation] as Vec3,
          scale: [...node.scale] as Vec3,
        };
        const bob = Math.sin(progress * Math.PI * 2) * 0.16;
        nodeTransforms.set(node.id, {
          position: [base.position[0], base.position[1] + bob, base.position[2]],
          rotation: [base.rotation[0], base.rotation[1] + progress * 360, base.rotation[2]],
          scale: base.scale,
        });
      }
    }
  }

  return {
    turntableAngleRad,
    cameraOverride,
    nodeTransforms,
  };
}
