export type BoardToolId =
  | 'hand'
  | 'selection'
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'brush'
  | 'freedraw'
  | 'text'
  | 'image'
  | 'eraser'
  | 'frame';

export type BoardBackgroundMode = 'blank' | 'dots' | 'grid';

export type BoardFillStyle = 'hachure' | 'cross-hatch' | 'solid';
export type BoardStrokeStyle = 'solid' | 'dashed' | 'dotted';
export type BoardRoundness = 'sharp' | 'round';

export interface BoardStyleState {
  strokeColor: string;
  backgroundColor: string;
  fillStyle: BoardFillStyle;
  strokeWidth: number;
  strokeStyle: BoardStrokeStyle;
  roughness: number;
  roundness: BoardRoundness;
  opacity: number;
  fontFamily: number;
  fontFamilyName?: string;
  fontSize: number;
}

export const DEFAULT_STYLE_STATE: BoardStyleState = {
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'hachure',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  roundness: 'round',
  opacity: 100,
  fontFamily: 5, // Excalifont (hand-drawn)
  fontFamilyName: 'Excalifont',
  fontSize: 20,
};

export const STROKE_SWATCHES = [
  '#1e1e1e',
  '#e03131',
  '#2f9e44',
  '#1971c2',
  '#f08c00',
  '#6741d9',
];

export const BACKGROUND_SWATCHES = [
  'transparent',
  '#ffc9c9',
  '#b2f2bb',
  '#a5d8ff',
  '#ffec99',
  '#eebefa',
];

export interface BoardLibraryBlock {
  id: string;
  name: string;
  category: 'diagrams' | 'blocks' | 'custom';
  description: string;
  /** Either Excalidraw element skeletons (for built-in blocks) or raw elements (for custom saved blocks) */
  kind: 'skeleton' | 'elements';
  items: readonly Record<string, unknown>[];
}
