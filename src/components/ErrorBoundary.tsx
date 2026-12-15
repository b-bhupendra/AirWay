'use client';

import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      let displayDetail = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && typeof parsed.error === 'string') {
          displayDetail = `Cloud ranking service error (${parsed.operationType}): ${parsed.error}`;
        }
      } catch {
        // Keep original message
      }

      return (
        <div className="min-h-screen w-full bg-[#0B0F1A] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#111722] border border-white/12 rounded-2xl p-6 flex flex-col gap-4 shadow-2xl">
            <h1 className="font-display text-3xl font-bold text-amber-400">
              System Interrupt
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">{displayDetail}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#14191F] font-semibold text-sm transition-colors cursor-pointer"
            >
              Reload Sortie
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
