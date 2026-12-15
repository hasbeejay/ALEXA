import { Menu as MenuIcon, Moon, Plus, Sun, WifiOff } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useChatStore } from '../../store/chatStore';
import { usePreferencesStore } from '../../store/preferencesStore';
import { useSystemStore } from '../../store/systemStore';
import { useUIStore } from '../../store/uiStore';
import { cn, initials, resolveTheme } from '../../lib/utils';

function pageLabel(pathname: string, conversationTitle?: string | null): string {
  if (pathname.startsWith('/chat/')) return conversationTitle || 'Conversation';
  if (pathname.startsWith('/history')) return 'History';
  if (pathname.startsWith('/documents/')) return 'Document viewer';
  if (pathname.startsWith('/documents')) return 'Documents';
  if (pathname.startsWith('/knowledge')) return 'Knowledge';
  if (pathname.startsWith('/saved')) return 'Saved items';
  if (pathname.startsWith('/settings')) return 'Settings';
  return 'Home';
}

export function Topbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const setMobileNav = useUIStore((state) => state.setMobileNav);
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);
  const conversation = useChatStore((state) => state.currentConversation);
  const newChat = useChatStore((state) => state.newChat);
  const health = useSystemStore((state) => state.health);
  const healthError = useSystemStore((state) => state.healthError);
  const user = useSystemStore((state) => state.user);
  const authenticated = useSystemStore((state) => state.authenticated);
  const preferences = usePreferencesStore((state) => state.preferences);

  const resolved = resolveTheme(theme);
  const label = pageLabel(location.pathname, conversation?.title);
  const modeConfigured = health?.llm.configured;
  const modeLabel = healthError
    ? 'Offline'
    : health
      ? modeConfigured
        ? 'AI connected'
        : 'Development mode'
      : 'Connecting…';

  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[color:var(--glass-line)] bg-[color:var(--sidebar-bg)] px-4 backdrop-blur-xl sm:px-6">
      <button
        type="button"
        onClick={() => setMobileNav(true)}
        className="btn btn-ghost btn-icon btn-sm lg:hidden"
        aria-label="Open navigation"
      >
        <MenuIcon className="h-[18px] w-[18px]" />
      </button>

      <div className="flex min-w-0 items-center gap-2.5">
        <span className="hidden h-2 w-2 shrink-0 rounded-full bg-denim/70 dark:bg-glacier/70 sm:block" aria-hidden />
        <h2 className="truncate text-sm font-semibold tracking-tight text-ink">{label}</h2>
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <span
          className={cn(
            'hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold sm:inline-flex',
            healthError
              ? 'border-[#b93a3a]/25 bg-[#b93a3a]/8 text-[#a43b3b] dark:text-[#ffb1b1]'
              : modeConfigured
                ? 'border-[#2f7a60]/25 bg-[#2f7a60]/8 text-[#2f7a60] dark:text-[#9fe0c5]'
                : 'border-peach/70 bg-peach/35 text-[#8a4a38] dark:border-peach/20 dark:bg-peach/10 dark:text-peach',
          )}
          title={health?.llm.message || 'Checking the ALEXA server'}
        >
          {healthError ? (
            <WifiOff className="h-3 w-3" />
          ) : (
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                modeConfigured ? 'bg-[#2f7a60] dark:bg-[#9fe0c5]' : 'bg-[#c98b55]',
              )}
            />
          )}
          {modeLabel}
        </span>

        <button
          type="button"
          onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark')}
          className="btn btn-ghost btn-icon btn-sm"
          aria-label={resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={resolved === 'dark' ? 'Light theme' : 'Dark theme'}
        >
          {resolved === 'dark' ? <Sun className="h-[17px] w-[17px]" /> : <Moon className="h-[17px] w-[17px]" />}
        </button>

        <button
          type="button"
          onClick={() => {
            newChat();
            navigate('/');
          }}
          className="btn btn-ghost btn-icon btn-sm sm:hidden"
          aria-label="New conversation"
        >
          <Plus className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={() => navigate('/settings')}
          className="ml-0.5 flex items-center gap-2 rounded-full border border-[color:var(--glass-line)] bg-white/35 py-1 pl-1 pr-1.5 transition-colors hover:bg-white/60 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] sm:pr-3"
          aria-label={authenticated ? `Signed in as @${user?.username}. Open account settings` : 'Demo profile. Open account settings'}
          title={authenticated ? `@${user?.username} · account settings` : 'Shared demo profile · create an account in settings'}
        >
          <span className="relative flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-denim to-navy text-[10px] font-semibold text-white">
            {initials(user?.display_name || preferences?.assistant_name || 'Local Student') || 'LS'}
            {authenticated ? (
              <span
                className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-white bg-[#3f946f] dark:border-navy"
                aria-hidden
              />
            ) : null}
          </span>
          <span className="hidden max-w-28 truncate text-xs font-semibold sm:block">
            {authenticated && user?.username
              ? `@${user.username}`
              : user?.display_name?.split(' ')[0] || 'Profile'}
          </span>
        </button>
      </div>
    </header>
  );
}
