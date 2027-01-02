import {
  Download,
  FileAudio,
  Layers,
  Mic,
  Radio,
  Sliders,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { AudioRailTab } from '../types';

export type HybridDrawerTab = 'library' | 'eq' | 'spatial' | 'session';

interface AudioIconRailProps {
  activeTab: AudioRailTab;
  trackCount: number;
  isRecording: boolean;
  onSelectTab: (tab: AudioRailTab) => void;
  hybridMode?: boolean;
  activeHybridDrawer?: HybridDrawerTab | null;
  onSelectHybridDrawer?: (tab: HybridDrawerTab) => void;
}

const RAIL_ITEMS: {
  id: AudioRailTab;
  label: string;
  title: string;
  Icon: typeof Layers;
}[] = [
  { id: 'tracks', label: 'Tracks', title: 'Multi-Track Timeline', Icon: Layers },
  { id: 'library', label: 'Library', title: 'Imports, Samples & Loops', Icon: FileAudio },
  { id: 'record', label: 'Record', title: 'Mic & Voiceover Recording', Icon: Mic },
  { id: 'eq', label: 'EQ', title: 'Pro EQ Editor', Icon: Sliders },
  { id: 'effects', label: 'Effects', title: 'Track Effects Rack', Icon: Sparkles },
  { id: 'mixer', label: 'Mixer', title: 'Channel Strip Mixer', Icon: SlidersHorizontal },
];

const HYBRID_RAIL_ITEMS: {
  id: HybridDrawerTab;
  label: string;
  title: string;
  Icon: typeof Layers;
}[] = [
  { id: 'library', label: 'Library', title: 'Sound Library & Imports', Icon: FileAudio },
  { id: 'eq', label: 'Pro EQ', title: 'Pro EQ Drawer', Icon: Sliders },
  { id: 'spatial', label: 'Spatial', title: '7.1.4 Spatial Renderer', Icon: Radio },
  { id: 'session', label: 'Session', title: 'Session Info & Export', Icon: Download },
];

export function AudioIconRail({
  activeTab,
  trackCount,
  isRecording,
  onSelectTab,
  hybridMode = false,
  activeHybridDrawer = null,
  onSelectHybridDrawer,
}: AudioIconRailProps) {
  if (hybridMode) {
    return (
      <nav
        id="audio-icon-rail"
        className="audio-icon-rail audio-icon-rail-hybrid"
        aria-label="Hybrid Studio companion drawers"
      >
        {HYBRID_RAIL_ITEMS.map(({ id, label, title, Icon }) => {
          const active = activeHybridDrawer === id;
          return (
            <button
              key={id}
              id={`audio-hybrid-tab-${id}`}
              type="button"
              className={`audio-rail-btn ${active ? 'active' : ''}`}
              onClick={() => onSelectHybridDrawer?.(id)}
              aria-pressed={active}
              title={title}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    );
  }

  return (
    <nav id="audio-icon-rail" className="audio-icon-rail" aria-label="Audio editor navigation">
      {RAIL_ITEMS.map(({ id, label, title, Icon }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            id={`audio-rail-tab-${id}`}
            type="button"
            className={`audio-rail-btn ${active ? 'active' : ''} ${
              id === 'record' && isRecording ? 'recording' : ''
            }`}
            onClick={() => onSelectTab(id)}
            aria-pressed={active}
            title={title}
          >
            <Icon size={17} />
            <span>{label}</span>
            {id === 'tracks' && trackCount > 0 && (
              <em className="audio-rail-count">{trackCount}</em>
            )}
          </button>
        );
      })}
    </nav>
  );
}
