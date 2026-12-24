import { Loader2 } from 'lucide-react';

export function RouteLoading() {
  return (
    <div className="route-loading" role="status" aria-live="polite">
      <div className="glass-panel route-loading-pill">
        <Loader2 size={17} className="spin" color="#2563eb" />
        <span>Loading studio module…</span>
      </div>
    </div>
  );
}
