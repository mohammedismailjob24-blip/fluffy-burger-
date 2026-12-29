import { Component, type ErrorInfo, type ReactNode } from 'react';
import { getQuotaUpgradeUrl } from '../lib/firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  isQuota: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
    isQuota: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    const raw = error.message || 'An unexpected error occurred.';
    const isQuota = raw.toLowerCase().includes('quota exceeded');
    let friendly = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed.error) {
        friendly = `${parsed.error} (${parsed.operationType ?? 'operation'} on ${parsed.path ?? 'database'})`;
      }
    } catch {
      // keep raw message
    }
    return {
      hasError: true,
      message: friendly,
      isQuota,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Unhandled application error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f9faf9] text-[#161d21] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#e2e7e5] rounded-xl p-8">
            <h1 className="text-xl font-semibold mb-2">Something interrupted the menu view</h1>
            <p className="text-sm text-[#4e5b61] leading-relaxed mb-4 break-words">
              {this.state.isQuota
                ? 'The daily Firestore free-tier quota was reached. Quota resets at midnight Pacific.'
                : this.state.message}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-[#2d6a5c] text-white hover:bg-[#215046] transition-colors"
              >
                Reload page
              </button>
              {this.state.isQuota && (
                <a
                  href={getQuotaUpgradeUrl()}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-[#cfd7d4] text-[#161d21] hover:bg-[#f2f5f4] transition-colors"
                >
                  Open database quota
                </a>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
