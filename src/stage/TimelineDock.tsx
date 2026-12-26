import {
  ChevronDown,
  ChevronUp,
  Diamond,
  Film,
  Pause,
  Play,
  Repeat,
  SkipBack,
  Trash2,
} from 'lucide-react';
import type {
  AnimationConfig,
  AnimationPresetMode,
  EasingType,
  StageKeyframe,
  StageNode,
} from './types';

interface TimelineDockProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  animation: AnimationConfig;
  selectedNode: StageNode | null;
  currentTime: number;
  isPlaying: boolean;
  defaultEasing: EasingType;
  onChangeDefaultEasing: (easing: EasingType) => void;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onUpdateAnimation: (partial: Partial<AnimationConfig>) => void;
  onAddKeyframe: () => void;
  onDeleteKeyframe: (id: string) => void;
}

const ANIMATION_MODES: { id: AnimationPresetMode; label: string }[] = [
  { id: 'turntable-360', label: 'Turntable 360°' },
  { id: 'camera-orbit', label: 'Camera Orbit' },
  { id: 'camera-push-in', label: 'Camera Push-In' },
  { id: 'object-float-spin', label: 'Object Float / Spin' },
  { id: 'keyframes', label: 'Manual Keyframes' },
];

export function TimelineDock({
  collapsed,
  onToggleCollapsed,
  animation,
  selectedNode,
  currentTime,
  isPlaying,
  defaultEasing,
  onChangeDefaultEasing,
  onSeek,
  onTogglePlay,
  onUpdateAnimation,
  onAddKeyframe,
  onDeleteKeyframe,
}: TimelineDockProps) {
  const duration = Math.max(1, Math.min(10, animation.duration || 6));
  const selectedKeyframes: StageKeyframe[] = selectedNode
    ? animation.keyframes
        .filter((k) => k.nodeId === selectedNode.id)
        .sort((a, b) => a.time - b.time)
    : animation.keyframes.slice().sort((a, b) => a.time - b.time);

  const ticks = Array.from({ length: Math.ceil(duration) + 1 }, (_, i) => i);

  return (
    <section
      className={`stage-timeline-dock ${collapsed ? 'collapsed' : ''}`}
      aria-label="Animation and Turntable Timeline"
    >
      <div className="stage-timeline-bar">
        <div className="stage-tl-left">
          <button
            id="stage-timeline-toggle-btn"
            type="button"
            className="stage-tl-collapse-btn"
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <Film size={13} />
            <span>Animation &amp; Turntable</span>
          </button>

          <button
            id="stage-tl-rewind-btn"
            type="button"
            className="stage-mini-icon-btn"
            title="Rewind to 0s"
            onClick={() => onSeek(0)}
          >
            <SkipBack size={13} />
          </button>

          <button
            id="stage-tl-play-btn"
            type="button"
            className={`btn btn-sm ${isPlaying ? 'btn-accent' : ''}`}
            onClick={onTogglePlay}
            title="Play / Pause (Space)"
          >
            {isPlaying ? <Pause size={12} /> : <Play size={12} />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>

          <button
            id="stage-tl-loop-btn"
            type="button"
            className={`stage-mini-icon-btn ${animation.loop ? 'active-accent' : ''}`}
            title="Toggle Loop"
            aria-pressed={animation.loop}
            onClick={() => onUpdateAnimation({ loop: !animation.loop })}
          >
            <Repeat size={13} />
          </button>

          <span className="stage-tl-timecode mono">
            {currentTime.toFixed(2)}s / {duration.toFixed(1)}s
          </span>
        </div>

        <div className="stage-tl-right">
          <select
            id="stage-anim-mode-select"
            className="stage-tl-select"
            value={animation.mode}
            aria-label="Animation mode"
            onChange={(e) =>
              onUpdateAnimation({ mode: e.target.value as AnimationPresetMode })
            }
          >
            {ANIMATION_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            className="stage-tl-select mono"
            value={animation.fps}
            aria-label="Animation FPS"
            onChange={(e) =>
              onUpdateAnimation({ fps: Number(e.target.value) as 24 | 30 | 60 })
            }
          >
            <option value={24}>24 fps</option>
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
          </select>

          <select
            className="stage-tl-select mono"
            value={duration}
            aria-label="Timeline duration"
            onChange={(e) => onUpdateAnimation({ duration: Number(e.target.value) })}
          >
            {[2, 4, 6, 8, 10].map((sec) => (
              <option key={sec} value={sec}>
                {sec}s
              </option>
            ))}
          </select>

          {!collapsed && (
            <>
              <select
                className="stage-tl-select"
                value={defaultEasing}
                aria-label="Keyframe easing"
                onChange={(e) => onChangeDefaultEasing(e.target.value as EasingType)}
              >
                <option value="ease-in-out">Ease In/Out</option>
                <option value="linear">Linear</option>
              </select>

              <button
                id="stage-add-keyframe-btn"
                type="button"
                className="btn btn-sm"
                disabled={!selectedNode}
                onClick={onAddKeyframe}
                title="Record Position/Rotation/Scale keyframe at current playhead"
              >
                <Diamond size={11} /> + Keyframe
              </button>
            </>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="stage-timeline-body">
          <div className="stage-tl-ruler">
            {ticks.map((sec) => (
              <span
                key={sec}
                className="stage-tl-tick mono"
                style={{ left: `${(sec / duration) * 100}%` }}
              >
                {sec}s
              </span>
            ))}
          </div>

          <div
            className="stage-tl-track"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              onSeek(Number((ratio * duration).toFixed(2)));
            }}
          >
            <div className="stage-tl-track-label">
              {selectedNode ? `${selectedNode.name} (Pos / Rot / Scale)` : 'All Keyframes'}
            </div>

            {/* Keyframe diamonds */}
            {selectedKeyframes.map((kf) => {
              const pct = Math.max(0, Math.min(100, (kf.time / duration) * 100));
              const isNear = Math.abs(kf.time - currentTime) < 0.08;
              return (
                <button
                  key={kf.id}
                  type="button"
                  className={`stage-kf-diamond ${isNear ? 'active' : ''}`}
                  style={{ left: `${pct}%` }}
                  title={`${kf.time.toFixed(2)}s (${kf.easing}) — Click to jump`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSeek(kf.time);
                  }}
                />
              );
            })}

            {/* Playhead */}
            <div
              className="stage-tl-playhead"
              style={{ left: `${Math.max(0, Math.min(100, (currentTime / duration) * 100))}%` }}
            />
          </div>

          <div className="stage-tl-scrubber-row">
            <input
              type="range"
              min={0}
              max={duration}
              step={0.02}
              value={currentTime}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="range-input stage-tl-range"
              aria-label="Timeline playhead"
            />
            {selectedKeyframes.length > 0 && (
              <div className="stage-kf-chips">
                {selectedKeyframes.slice(0, 8).map((kf) => (
                  <span key={kf.id} className="stage-kf-chip mono">
                    <button type="button" onClick={() => onSeek(kf.time)}>
                      {kf.time.toFixed(1)}s
                    </button>
                    <button
                      type="button"
                      className="del"
                      title="Delete keyframe"
                      onClick={() => onDeleteKeyframe(kf.id)}
                    >
                      <Trash2 size={10} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
