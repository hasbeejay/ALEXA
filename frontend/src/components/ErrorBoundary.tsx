import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './ui/Button';
import { BrandMark } from './brand/BrandMark';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ALEXA UI error', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center p-6">
          <div className="glass-strong w-full max-w-md rounded-4xl p-8 text-center">
            <div className="mx-auto mb-5 flex items-center gap-3">
              <BrandMark size={46} />
              <div className="text-left">
                <p className="font-display text-lg font-semibold">ALEXA needs a refresh</p>
                <p className="text-xs text-ink-soft">The interface hit an unexpected error.</p>
              </div>
            </div>
            <div className="mb-5 flex items-start gap-2 rounded-2xl bg-[#b93a3a]/8 px-3.5 py-3 text-left text-xs leading-relaxed text-ink-soft">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#b93a3a] dark:text-[#ffb1b1]" />
              <span className="break-words">{this.state.message || 'Unknown rendering error.'}</span>
            </div>
            <Button onClick={() => window.location.reload()} className="w-full">
              <RefreshCw className="h-4 w-4" /> Reload ALEXA
            </Button>
            <p className="mt-4 text-xs text-ink-faint">
              Your conversations and documents are saved on the server.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
