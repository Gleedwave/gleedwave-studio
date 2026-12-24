import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCw, AlertTriangle } from 'lucide-react';

interface RouteErrorBoundaryProps {
  children: ReactNode;
}

interface RouteErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): RouteErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected error while loading workspace.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error is rendered in the fallback UI for the user.
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="route-loading">
          <div
            className="glass-panel"
            style={{
              maxWidth: 440,
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              alignItems: 'flex-start',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
              <AlertTriangle size={18} color="#b45309" />
              Workspace failed to load
            </div>
            <div style={{ fontSize: '0.84rem', color: '#475569', lineHeight: 1.5 }}>
              {this.state.message}
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => window.location.reload()}
            >
              <RotateCw size={14} /> Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
