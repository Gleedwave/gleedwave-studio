import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Info, X } from 'lucide-react';
import {
  formatAttributionText,
  getLicenseBadgeLabel,
  subscribeStockPhotoAttribution,
  type StockPhoto,
} from '../lib/stockPhotos';
import './stockPhotoPicker.css';

/**
 * Lightweight global toast shown whenever a user inserts a CC BY or CC BY-SA photo.
 * CC0 and Public Domain Mark (PDM) photos require no credit prompt and never trigger this.
 */
export function StockPhotoAttributionToast() {
  const [photo, setPhoto] = useState<StockPhoto | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let timer: number | null = null;
    const unsubscribe = subscribeStockPhotoAttribution((nextPhoto) => {
      setPhoto(nextPhoto);
      setCopied(false);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setPhoto((cur) => (cur?.id === nextPhoto.id ? null : cur));
      }, 9000);
    });
    return () => {
      unsubscribe();
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (!photo) return null;

  const creditText = formatAttributionText(photo);
  const badge = getLicenseBadgeLabel(photo.license);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(creditText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback for non-clipboard contexts
      setCopied(false);
    }
  };

  return (
    <div
      id="stock-photo-attribution-toast"
      className="spp-attr-toast"
      role="status"
      aria-live="polite"
    >
      <Info size={16} style={{ flexShrink: 0, marginTop: 2, color: 'var(--accent, #2563eb)' }} />
      <div className="spp-attr-copy-col">
        <div className="spp-attr-head">
          <span>Attribution Required</span>
          <span className="chip mono" style={{ fontSize: '0.64rem', padding: '1px 6px' }}>
            {badge}
          </span>
        </div>
        <div className="spp-attr-text" title={creditText}>
          {creditText}
        </div>
        <div className="spp-attr-actions">
          <button
            id="stock-photo-copy-attribution-btn"
            type="button"
            className="btn btn-sm btn-accent"
            onClick={() => void handleCopy()}
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? 'Copied' : 'Copy Attribution'}
          </button>
          {photo.sourceUrl && (
            <a
              href={photo.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm"
              title="Open original photo source"
            >
              <ExternalLink size={12} /> Source
            </a>
          )}
        </div>
      </div>
      <button
        type="button"
        className="spp-close-btn"
        style={{ width: 24, height: 24 }}
        onClick={() => setPhoto(null)}
        aria-label="Dismiss attribution notice"
      >
        <X size={13} />
      </button>
    </div>
  );
}
