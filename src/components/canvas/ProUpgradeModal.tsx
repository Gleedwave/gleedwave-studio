import { Crown, Check, X, Sparkles } from 'lucide-react';

interface ProUpgradeModalProps {
  open: boolean;
  templateTitle?: string;
  onClose: () => void;
}

export function ProUpgradeModal({ open, templateTitle, onClose }: ProUpgradeModalProps) {
  if (!open) return null;

  return (
    <div
      id="design-pro-upgrade-modal"
      className="cnv-pro-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="design-pro-modal-title"
      onClick={onClose}
    >
      <div className="cnv-pro-modal-card" onClick={(e) => e.stopPropagation()}>
        <button
          id="design-pro-modal-close"
          type="button"
          className="cnv-pro-modal-close"
          aria-label="Close upgrade modal"
          onClick={onClose}
        >
          <X size={16} />
        </button>

        <div className="cnv-pro-modal-badge">
          <Crown size={14} />
          <span>Gleedwave Pro</span>
        </div>

        <h3 id="design-pro-modal-title" className="cnv-pro-modal-title">
          Unlock Pro Templates &amp; Studio Tools
        </h3>

        <p className="cnv-pro-modal-desc">
          {templateTitle ? (
            <>
              <strong>&ldquo;{templateTitle}&rdquo;</strong> is part of the Gleedwave Pro template
              collection. Upgrade to unlock all 500+ Pro designs, motion templates, and priority
              exports.
            </>
          ) : (
            <>
              Upgrade to Gleedwave Pro to unlock the full library of 500+ curated templates,
              animated video layouts, and high-resolution exports.
            </>
          )}
        </p>

        <ul className="cnv-pro-modal-list">
          <li>
            <Check size={14} /> Full access to 500+ Free &amp; Pro templates
          </li>
          <li>
            <Check size={14} /> Motion video templates &amp; multi-page brand decks
          </li>
          <li>
            <Check size={14} /> 100% client-side privacy — zero server GPU wait times
          </li>
        </ul>

        <div className="cnv-pro-modal-actions">
          <a
            id="design-pro-upgrade-cta"
            href="/pricing"
            className="cnv-pro-modal-cta"
          >
            <Sparkles size={14} />
            <span>View Pro Plans</span>
          </a>
          <button
            type="button"
            className="cnv-pro-modal-cancel"
            onClick={onClose}
          >
            Continue on Free
          </button>
        </div>
      </div>
    </div>
  );
}
