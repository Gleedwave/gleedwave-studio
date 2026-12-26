import { lazy, Suspense } from 'react';
import type { StockPhotoPickerProps } from './StockPhotoPicker';

const StockPhotoPickerChunk = lazy(() => import('./StockPhotoPicker'));

/**
 * Lazy-loaded wrapper around <StockPhotoPicker /> so the picker chunk is only
 * downloaded when the user opens the modal/drawer or activates the Photos tab.
 */
export function LazyStockPhotoPicker(props: StockPhotoPickerProps) {
  const shouldRender = props.variant === 'embedded' ? true : Boolean(props.open);
  if (!shouldRender) return null;

  return (
    <Suspense fallback={null}>
      <StockPhotoPickerChunk {...props} />
    </Suspense>
  );
}
