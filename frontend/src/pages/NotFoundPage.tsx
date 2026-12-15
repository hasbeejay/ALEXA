import { ArrowLeft, Compass, Home } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/brand/BrandMark';
import { Button } from '../components/ui/Button';

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="glass-strong w-full max-w-md rounded-4xl p-8 text-center">
        <div className="mx-auto mb-5 flex justify-center">
          <BrandMark size={58} rounded="rounded-2xl" />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-denim dark:text-glacier">404</p>
        <h1 className="mt-2 font-display text-2xl font-semibold">This page wandered off</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          The page you were looking for does not exist, or the conversation was deleted.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <Button variant="soft" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4" /> Go back
          </Button>
          <Button onClick={() => navigate('/')}>
            <Home className="h-4 w-4" /> Return home
          </Button>
        </div>
        <p className="mt-5 inline-flex items-center gap-1.5 text-[10.5px] text-ink-faint">
          <Compass className="h-3 w-3" /> Air University Learning & EXploration Assistant
        </p>
      </div>
    </div>
  );
}
