import {
  Bookmark,
  ChevronLeft,
  FileText,
  History,
  Library,
  LogOut,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  Settings,
  Trash2,
  X,
  Pencil,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '../brand/BrandMark';
import { Menu } from '../ui/Menu';
import { PromptDialog } from '../ui/PromptDialog';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ApiError, api } from '../../services/api';
import { useChatStore } from '../../store/chatStore';
import { useUIStore } from '../../store/uiStore';
import { useSystemStore } from '../../store/systemStore';
import { cn, groupConversations, initials } from '../../lib/utils';

const navigation = [
  { to: '/history', label: 'History', icon: History },
  { to: '/documents', label: 'Documents', icon: FileText },
  { to: '/knowledge', label: 'Knowledge', icon: Library },
  { to: '/saved', label: 'Saved', icon: Bookmark },
];

export function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const collapsed = useUIStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUIStore((state) => state.toggleSidebar);
  const mobileOpen = useUIStore((state) => state.mobileNavOpen);
  const setMobileNav = useUIStore((state) => state.setMobileNav);

  const conversations = useChatStore((state) => state.conversations);
  const loading = useChatStore((state) => state.conversationsLoading);
  const currentId = useChatStore((state) => state.currentId);
  const loadConversations = useChatStore((state) => state.loadConversations);
  const newChat = useChatStore((state) => state.newChat);
  const renameConversation = useChatStore((state) => state.renameConversation);
  const togglePin = useChatStore((state) => state.togglePin);
  const deleteConversation = useChatStore((state) => state.deleteConversation);

  const user = useSystemStore((state) => state.user);
  const authenticated = useSystemStore((state) => state.authenticated);
  const pushToast = useUIStore((state) => state.pushToast);

  const [renameTarget, setRenameTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    setMobileNav(false);
  }, [location.pathname, setMobileNav]);

  const groups = groupConversations(conversations).slice(0, 8);
  const activePath = location.pathname;

  const startNewChat = () => {
    newChat();
    navigate('/');
    setMobileNav(false);
  };

  const signOut = async () => {
    setSigningOut(true);
    try {
      await api.logout();
      window.location.assign('/login');
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could not sign out',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
      setSigningOut(false);
    }
  };

  return (
    <aside
      className={cn(
        'fixed inset-y-0 left-0 z-50 flex w-[286px] flex-col border-r border-[color:var(--glass-line)] bg-[color:var(--sidebar-bg)] backdrop-blur-2xl transition-[transform,width] duration-300 ease-spring',
        'lg:static lg:z-auto lg:translate-x-0',
        mobileOpen ? 'translate-x-0 shadow-float' : '-translate-x-full',
        collapsed ? 'lg:w-[86px]' : 'lg:w-[286px]',
      )}
      aria-label="Primary navigation"
    >
      <div className={cn('flex items-center gap-3 px-4 pb-3 pt-5', collapsed && 'lg:justify-center lg:px-3')}>
        <NavLink to="/" onClick={startNewChat} className="flex min-w-0 items-center gap-3 rounded-2xl" aria-label="ALEXA home">
          <BrandMark size={40} />
          <span className={cn('min-w-0 leading-tight', collapsed && 'lg:hidden')}>
            <span className="font-display block text-[1.05rem] font-bold tracking-[0.12em]">ALEXA</span>
            <span className="block truncate text-[10px] font-medium uppercase tracking-[0.13em] text-ink-faint">
              Air University
            </span>
          </span>
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileNav(false)}
          className="btn btn-ghost btn-icon btn-sm ml-auto lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className={cn('px-3 pb-3', collapsed && 'lg:px-3')}>
        <button
          type="button"
          onClick={startNewChat}
          className={cn('btn btn-primary w-full justify-start gap-2.5', collapsed && 'lg:justify-center lg:px-0')}
          aria-label="Start a new conversation"
        >
          <MessageSquarePlus className="h-[18px] w-[18px] shrink-0" />
          <span className={cn(collapsed && 'lg:hidden')}>New conversation</span>
        </button>
      </div>

      <nav className={cn('space-y-1 px-3', collapsed && 'lg:px-3')} aria-label="Sections">
        {navigation.map((item) => {
          const active = activePath.startsWith(item.to);
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              title={collapsed ? item.label : undefined}
              className={cn(
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                collapsed && 'lg:justify-center lg:px-0',
                active
                  ? 'bg-denim/12 text-ink shadow-[inset_0_0_0_1px_rgba(83,117,164,0.14)] dark:bg-glacier/10'
                  : 'text-ink-soft hover:bg-denim/8 hover:text-ink dark:hover:bg-white/5',
              )}
            >
              <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-denim dark:text-glacier' : 'text-ink-faint')} />
              <span className={cn('truncate', collapsed && 'lg:hidden')}>{item.label}</span>
              {active ? (
                <span className={cn('ml-auto h-1.5 w-1.5 rounded-full bg-denim dark:bg-glacier', collapsed && 'lg:hidden')} />
              ) : null}
            </NavLink>
          );
        })}
      </nav>

      <div className={cn('mt-5 flex min-h-0 flex-1 flex-col', collapsed && 'lg:hidden')}>
        <div className="flex items-center justify-between px-5 pb-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">Recent chats</p>
          <span className="text-[10px] text-ink-faint">{conversations.length}</span>
        </div>
        <div className="scroll-slim min-h-0 flex-1 overflow-y-auto px-3 pb-2">
          {loading && conversations.length === 0 ? (
            <div className="space-y-2 px-2 pt-1">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="space-y-2 rounded-xl px-2 py-2">
                  <div className="skeleton h-3 w-3/4" />
                  <div className="skeleton h-2.5 w-1/2" />
                </div>
              ))}
            </div>
          ) : conversations.length === 0 ? (
            <div className="mx-2 mt-2 rounded-2xl border border-dashed border-[color:var(--glass-line)] px-3.5 py-4">
              <p className="text-xs font-medium text-ink-soft">No conversations yet.</p>
              <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                Ask about a course concept, upload a document, or explore your knowledge library.
              </p>
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.label} className="mb-3">
                <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-ink-faint/80">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((conversation) => {
                    const active = currentId === conversation.id || activePath === `/chat/${conversation.id}`;
                    return (
                      <div
                        key={conversation.id}
                        className={cn(
                          'group relative flex items-center rounded-xl transition-colors',
                          active
                            ? 'bg-white/55 shadow-[inset_0_0_0_1px_rgba(83,117,164,0.16)] dark:bg-white/[0.07]'
                            : 'hover:bg-denim/8 dark:hover:bg-white/[0.04]',
                        )}
                      >
                        <NavLink
                          to={`/chat/${conversation.id}`}
                          className="flex min-w-0 flex-1 items-center gap-2 py-2 pl-2.5 pr-1"
                          title={conversation.title}
                        >
                          {conversation.is_pinned ? (
                            <Pin className="h-3 w-3 shrink-0 text-denim dark:text-glacier" aria-label="Pinned" />
                          ) : (
                            <span
                              className={cn(
                                'h-1.5 w-1.5 shrink-0 rounded-full',
                                active ? 'bg-denim dark:bg-glacier' : 'bg-ink-faint/35',
                              )}
                              aria-hidden
                            />
                          )}
                          <span className="min-w-0">
                            <span
                              className={cn(
                                'block truncate text-[12.5px] font-medium leading-snug',
                                active ? 'text-ink' : 'text-ink-soft group-hover:text-ink',
                              )}
                            >
                              {conversation.title}
                            </span>
                            {conversation.last_message_preview ? (
                              <span className="mt-0.5 block truncate text-[10.5px] leading-snug text-ink-faint">
                                {conversation.last_message_preview}
                              </span>
                            ) : null}
                          </span>
                        </NavLink>
                        <div className="pr-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                          <Menu
                            size="sm"
                            label={`Actions for ${conversation.title}`}
                            items={[
                              {
                                label: conversation.is_pinned ? 'Unpin conversation' : 'Pin conversation',
                                icon: conversation.is_pinned ? PinOff : Pin,
                                onClick: () => void togglePin(conversation.id),
                              },
                              {
                                label: 'Rename',
                                icon: Pencil,
                                onClick: () => setRenameTarget(conversation),
                              },
                              {
                                label: 'Delete',
                                icon: Trash2,
                                danger: true,
                                separatorBefore: true,
                                onClick: () => setDeleteTarget(conversation),
                              },
                            ]}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="mt-auto border-t border-[color:var(--glass-line)] p-3">
        <NavLink
          to="/settings"
          className={cn(
            'mb-2 flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium text-ink-soft transition-colors hover:bg-denim/8 hover:text-ink dark:hover:bg-white/5',
            activePath.startsWith('/settings') && 'bg-denim/10 text-ink dark:bg-white/[0.06]',
            collapsed && 'lg:justify-center lg:px-0',
          )}
          title={collapsed ? 'Settings' : undefined}
        >
          <Settings className="h-[18px] w-[18px] shrink-0 text-ink-faint" />
          <span className={cn(collapsed && 'lg:hidden')}>Settings</span>
        </NavLink>
        <div className={cn('flex items-center gap-2.5 rounded-2xl px-1.5 py-1.5', collapsed && 'lg:justify-center lg:px-0')}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-denim to-navy text-[11px] font-semibold text-white shadow-soft">
            {initials(user?.display_name || 'Local Student') || 'LS'}
          </span>
          <div className={cn('min-w-0 flex-1', collapsed && 'lg:hidden')}>
            <p className="truncate text-xs font-semibold leading-tight">{user?.display_name || 'Local Student'}</p>
            <p className="truncate text-[10px] capitalize leading-tight text-ink-faint">
              {user?.role === 'administrator' ? 'Administrator' : user?.role || 'Local workspace'}
            </p>
          </div>
          <span
            className={cn(
              'h-2 w-2 shrink-0 rounded-full bg-[#65b995] ring-2 ring-white/60 dark:ring-[#16263f]',
              collapsed && 'lg:hidden',
            )}
            title="Workspace ready"
          />
        </div>
        {authenticated ? (
          <button
            type="button"
            onClick={() => void signOut()}
            disabled={signingOut}
            className={cn(
              'mt-2 flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium text-ink-soft transition-colors hover:bg-[#b93a3a]/8 hover:text-[#a43b3b] disabled:opacity-60 dark:hover:bg-[#b93a3a]/10 dark:hover:text-[#ffb1b1]',
              collapsed && 'lg:justify-center lg:px-0',
            )}
            title={collapsed ? 'Log out' : undefined}
            aria-label="Log out"
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" />
            <span className={cn(collapsed && 'lg:hidden')}>{signingOut ? 'Signing out…' : 'Log out'}</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={toggleSidebar}
          className="mt-2 hidden w-full items-center justify-center gap-2 rounded-xl px-2 py-1.5 text-[11px] font-medium text-ink-faint transition-colors hover:bg-denim/8 hover:text-ink lg:flex dark:hover:bg-white/5"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          {!collapsed ? <span>Collapse</span> : null}
        </button>
      </div>

      <PromptDialog
        open={renameTarget !== null}
        title="Rename conversation"
        description="Give this conversation a name that is easier to find later."
        label="Conversation title"
        initialValue={renameTarget?.title ?? ''}
        confirmLabel="Save title"
        busy={busy}
        onClose={() => setRenameTarget(null)}
        onSubmit={async (value) => {
          if (!renameTarget) return;
          setBusy(true);
          await renameConversation(renameTarget.id, value);
          setBusy(false);
          setRenameTarget(null);
        }}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this conversation?"
        description={`“${deleteTarget?.title ?? ''}” and all of its messages will be permanently removed.`}
        confirmLabel="Delete conversation"
        busy={busy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          await deleteConversation(deleteTarget.id);
          setBusy(false);
          setDeleteTarget(null);
          if (location.pathname === `/chat/${deleteTarget.id}`) navigate('/');
        }}
      />
    </aside>
  );
}
