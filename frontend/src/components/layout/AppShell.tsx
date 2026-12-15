import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { Toaster } from '../ui/Toaster';
import { FullPageSpinner } from '../ui/Spinner';
import { AuthGate } from '../auth/AuthGate';
import { usePreferencesStore } from '../../store/preferencesStore';
import { useSystemStore } from '../../store/systemStore';
import { useUIStore, initAppearance } from '../../store/uiStore';
import { cn } from '../../lib/utils';

export function AppShell() {
  const loadPreferences = usePreferencesStore((state) => state.load);
  const refreshSystem = useSystemStore((state) => state.refresh);
  const authRequired = useSystemStore((state) => state.authRequired);
  const authChecked = useSystemStore((state) => state.authChecked);
  const user = useSystemStore((state) => state.user);
  const mobileOpen = useUIStore((state) => state.mobileNavOpen);
  const setMobileNav = useUIStore((state) => state.setMobileNav);

  useEffect(() => {
    const cleanup = initAppearance();
    void loadPreferences();
    void refreshSystem();
    const onFocus = () => {
      void refreshSystem();
    };
    window.addEventListener('focus', onFocus);
    return () => {
      cleanup();
      window.removeEventListener('focus', onFocus);
    };
  }, [loadPreferences, refreshSystem]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNav(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setMobileNav]);

  if (!authChecked) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-page">
        <FullPageSpinner label="Preparing your workspace…" />
      </div>
    );
  }

  if (authRequired && !user) {
    return <AuthGate />;
  }

  return (
    <div className="relative flex h-[100dvh] w-full overflow-hidden">
      <div className="app-backdrop" aria-hidden>
        <div className="app-grid" />
        <div className="app-orb app-orb--one" />
        <div className="app-orb app-orb--two" />
        <div className="app-orb app-orb--three" />
      </div>

      <Sidebar />

      <button
        type="button"
        aria-label="Close navigation"
        onClick={() => setMobileNav(false)}
        className={cn(
          'fixed inset-0 z-40 bg-navy/40 backdrop-blur-sm transition-opacity duration-300 lg:hidden',
          mobileOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        )}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar />
        <main className="scroll-slim min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      <Toaster />
    </div>
  );
}
