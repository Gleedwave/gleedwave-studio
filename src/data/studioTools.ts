export type ToolStatus = 'live' | 'shell';

export interface StudioTool {
  id: string;
  path: string;
  name: string;
  shortName: string;
  category: string;
  tagline: string;
  description: string;
  engine: string;
  status: ToolStatus;
  accent: string;
  coiBenefit: string;
}

export interface EcosystemLink {
  label: string;
  href: string;
  domain: string;
}

export const STUDIO_TOOLS: StudioTool[] = [
  {
    id: 'cut',
    path: '/cut',
    name: 'Gleedwave Cut',
    shortName: 'Cut',
    category: 'Video',
    tagline: 'Client-side ffmpeg.wasm video trimmer',
    description:
      'Trim and export real video clips right in your browser using self-hosted ffmpeg.wasm with stream-copy MP4 or WebM encoding.',
    engine: 'ffmpeg.wasm · Self-hosted',
    status: 'live',
    accent: '#0284c7',
    coiBenefit: 'Self-hosted chunked WASM under COOP/COEP',
  },
  {
    id: 'stage',
    path: '/stage',
    name: 'Gleedwave Stage',
    shortName: 'Stage',
    category: '3D',
    tagline: 'Interactive WebGL viewport & lighting',
    description:
      'Real-time Three.js WebGL scene viewport with interactive orbit framing, studio lighting presets, material controls, and auto-saved presets.',
    engine: 'Three.js · WebGL',
    status: 'live',
    accent: '#2563eb',
    coiBenefit: 'Supports off-thread geometry & physics workers',
  },
  {
    id: 'canvas',
    path: '/design',
    name: 'Gleedwave Design',
    shortName: 'Design',
    category: 'Layout',
    tagline: 'Drag-and-drop layers & starter templates',
    description:
      'Interactive poster and thumbnail studio with drag-and-drop layers, resize handles, color/gradient backdrops, starter templates, and PNG/SVG/MP4 export.',
    engine: 'Interactive Layers · PNG/SVG',
    status: 'live',
    accent: '#0f766e',
    coiBenefit: '100% local vector & raster rendering',
  },
  {
    id: 'board',
    path: '/board',
    name: 'Gleedwave Board',
    shortName: 'Board',
    category: 'Whiteboard',
    tagline: 'Infinite diagramming & sketching canvas',
    description:
      'Self-hosted infinite whiteboard powered by Excalidraw with zero third-party CDN dependencies, local auto-save, and full COEP compatibility.',
    engine: 'Excalidraw · Local Assets',
    status: 'live',
    accent: '#4f46e5',
    coiBenefit: '100% self-hosted fonts & scene export under COEP',
  },
  {
    id: 'photo',
    path: '/photo',
    name: 'Gleedwave Photo',
    shortName: 'Photo',
    category: 'Image',
    tagline: 'Undo/redo filters, overlays & quality export',
    description:
      'Self-hosted Canvas 2D photo studio with undo/redo history, draggable text & shape overlays, aspect cropping, and PNG/JPEG/WebP quality export.',
    engine: 'Canvas 2D · COEP-Safe',
    status: 'live',
    accent: '#0369a1',
    coiBenefit: 'Self-hosted to stay 100% COEP-isolated',
  },
  {
    id: 'audio',
    path: '/audio',
    name: 'Gleedwave Audio',
    shortName: 'Audio',
    category: 'Sound',
    tagline: 'Waveform player, trimmer & WAV export',
    description:
      'Interactive audio waveform studio powered by WaveSurfer.js and Web Audio API. Load local audio files, select trim regions, and export WAV slices.',
    engine: 'WaveSurfer.js · Web Audio',
    status: 'live',
    accent: '#0d9488',
    coiBenefit: 'Ready for AudioWorklet & WASM DSP processors',
  },
  {
    id: 'web',
    path: '/web',
    name: 'Gleedwave Web',
    shortName: 'Web',
    category: 'Website',
    tagline: 'Website templates & AI visual builder',
    description:
      'Figma + Lovable hybrid website builder with 24 R2 starter templates, responsive breakpoints, 1,960 Google Fonts, AI section generation, and clean HTML/ZIP export.',
    engine: 'Visual DOM · 24 R2 Templates',
    status: 'live',
    accent: '#7c3aed',
    coiBenefit: '100% COEP-isolated live canvas & local ZIP export',
  },
  {
    id: 'code',
    path: '/code',
    name: 'Gleedwave Code',
    shortName: 'Code',
    category: 'Sandbox',
    tagline: 'Live HTML/CSS/JS split-screen sandbox',
    description:
      'Instant client-side web sandbox with sandboxed iframe preview, console capture, auto-saved projects, and architecture ready for Pyodide Python.',
    engine: 'Sandboxed iframe · Pyodide Ready',
    status: 'live',
    accent: '#1d4ed8',
    coiBenefit: 'Ready for SharedArrayBuffer-backed Pyodide workers',
  },
];

export const ECOSYSTEM_LINKS: EcosystemLink[] = [
  { label: 'Main Site', href: 'https://gleedwave.ai', domain: 'gleedwave.ai' },
  { label: 'Drive', href: 'https://drive.gleedwave.ai', domain: 'drive.gleedwave.ai' },
  { label: 'Dev', href: 'https://dev.gleedwave.ai', domain: 'dev.gleedwave.ai' },
  { label: 'Chat', href: 'https://chat.gleedwave.ai', domain: 'chat.gleedwave.ai' },
];
