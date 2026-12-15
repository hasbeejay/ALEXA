import { RefreshCw, TriangleAlert, X } from 'lucide-react';
import { Button } from '../ui/Button';

export function ChatErrorBanner({
  message,
  onRetry,
  onDismiss,
  retryLabel = 'Try again',
}: {
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      className="animate-slide-up mb-2 flex flex-col gap-2 rounded-2xl border border-[#b93a3a]/25 bg-[#fff5f4]/90 px-3.5 py-3 shadow-soft backdrop-blur-md dark:bg-[#3a2029]/85 sm:flex-row sm:items-center"
      role="alert"
    >
      <TriangleAlert className="hidden h-4 w-4 shrink-0 text-[#b93a3a] dark:text-[#ffb1b1] sm:block" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-[#8f3a3a] dark:text-[#ffb1b1]">ALEXA could not finish that reply</p>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#8f3a3a]/85 dark:text-[#ffb1b1]/85">{message}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {onRetry ? (
          <Button size="sm" variant="soft" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" /> {retryLabel}
          </Button>
        ) : null}
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            className="btn btn-ghost btn-icon btn-sm h-8 w-8"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
