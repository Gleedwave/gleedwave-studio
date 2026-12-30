import { useEffect, useState } from 'react';
import {
  fetchLogoMarkSvg,
  getCachedLogoMarkSvg,
} from '../../utils/logoMarksLibrary';

interface LogoMarkPreviewProps {
  url: string;
  name: string;
}

/**
 * Renders an R2 normalized `currentColor` SVG logo mark inline (100% COEP-safe,
 * zero broken `<img>` states) so it inherits high-contrast light/dark ink color
 * cleanly inside the Swap Mark picker.
 */
export function LogoMarkPreview({ url, name }: LogoMarkPreviewProps) {
  const [svgMarkup, setSvgMarkup] = useState<string | null>(() =>
    getCachedLogoMarkSvg(url),
  );

  useEffect(() => {
    const cached = getCachedLogoMarkSvg(url);
    if (cached) {
      setSvgMarkup(cached);
      return;
    }
    let cancelled = false;
    void fetchLogoMarkSvg(url).then((svg) => {
      if (!cancelled && svg) {
        setSvgMarkup(svg);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!svgMarkup) {
    return (
      <span className="cnv-qf-mark-skeleton" aria-hidden="true" />
    );
  }

  return (
    <span
      className="cnv-qf-mark-svg"
      role="img"
      aria-label={name}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
