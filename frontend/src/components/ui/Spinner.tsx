import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-sm text-ink-soft', className)} role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {label ? <span>{label}</span> : <span className="sr-only">Loading</span>}
    </span>
  );
}

export function FullPageSpinner({ label = 'Loading ALEXA…' }: { label?: string }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4">
      <div className="relative">
        <div className="absolute inset-0 animate-pulse-soft rounded-full bg-glacier/50 blur-xl" />
        <Loader2 className="relative h-8 w-8 animate-spin text-denim" aria-hidden />
      </div>
      <p className="text-sm text-ink-soft">{label}</p>
    </div>
  );
}
