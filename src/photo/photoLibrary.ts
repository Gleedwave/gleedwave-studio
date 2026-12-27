import rawLibrary from './photoLibrary.json';

export type PhotoLibraryCategory =
  | 'Portrait'
  | 'Landscape'
  | 'Street & City'
  | 'Food & Drink'
  | 'Nature & Wildlife'
  | 'Architecture'
  | 'Product & Studio'
  | 'Abstract & Texture';

export type PhotoOrientation = 'landscape' | 'portrait' | 'square';

export interface PhotoLibraryItem {
  id: string;
  title: string;
  category: PhotoLibraryCategory;
  orientation: PhotoOrientation;
  width: number;
  height: number;
  tags: string[];
  fullUrl: string;
  thumbUrl: string;
  license: string;
  author: string;
  sourceUrl: string;
}

export const PHOTO_LIBRARY_CATEGORIES: readonly PhotoLibraryCategory[] = [
  'Portrait',
  'Landscape',
  'Street & City',
  'Food & Drink',
  'Nature & Wildlife',
  'Architecture',
  'Product & Studio',
  'Abstract & Texture',
] as const;

export const PHOTO_STARTER_LIBRARY: PhotoLibraryItem[] =
  rawLibrary as PhotoLibraryItem[];
