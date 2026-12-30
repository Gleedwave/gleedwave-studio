import { useEffect, useId, useMemo, useState } from 'react';
import {
  fetchLogoMarkSvg,
  getCachedLogoMarkSvg,
  renderEditableLetterMarkSvg,
} from '../../utils/logoMarksLibrary';

interface LogoMarkPreviewProps {
  url: string;
  name: string;
  previewLetter?: string;
  previewFontFamily?: string;
}

/**
 * Renders an R2 normalized `currentColor` SVG logo mark inline (100% COEP-safe,
 * zero broken `<img>` states) so it inherits high-contrast light/dark ink color
 * cleanly inside the Swap Mark picker.
 */
export function LogoMarkPreview({
  url,
  name,
  previewLetter = 'A',
  previewFontFamily = '"Playfair Display", Georgia, serif',
}: LogoMarkPreviewProps) {
  const uid = useId();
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

  const renderedSvg = useMemo(() => {
    if (!svgMarkup) return null;
    if (svgMarkup.includes('{{LETTER}}') || svgMarkup.includes('{{FONT_FAMILY}}')) {
      return renderEditableLetterMarkSvg(
        {
          templateSvg: svgMarkup,
          letter: previewLetter,
          fontFamily: previewFontFamily,
        },
        `prev-${uid}`,
      );
    }
    return svgMarkup;
  }, [svgMarkup, previewLetter, previewFontFamily, uid]);

  if (!renderedSvg) {
    return (
      <span className="cnv-qf-mark-skeleton" aria-hidden="true" />
    );
  }

  return (
    <span
      className="cnv-qf-mark-svg"
      role="img"
      aria-label={name}
      dangerouslySetInnerHTML={{ __html: renderedSvg }}
    />
  );
}
