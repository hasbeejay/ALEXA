import {
  History,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Menu } from '../components/ui/Menu';
import { PageHeader } from '../components/ui/PageHeader';
import { PromptDialog } from '../components/ui/PromptDialog';
import { useChatStore } from '../store/chatStore';
import { cn, formatRelative, groupConversations } from '../lib/utils';

export function HistoryPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [renameTarget, setRenameTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const conversations = useChatStore((state) => state.conversations);
  const loading = useChatStore((state) => state.conversationsLoading);
  const error = useChatStore((state) => state.conversationsError);
  const loadConversations = useChatStore((state) => state.loadConversations);
  const renameConversation = useChatStore((state) => state.renameConversation);
  const togglePin = useChatStore((state) => state.togglePin);
  const deleteConversation = useChatStore((state) => state.deleteConversation);
  const newChat = useChatStore((state) => state.newChat);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return conversations;
    return conversations.filter(
      (conversation) =>
        conversation.title.toLowerCase().includes(term) ||
        (conversation.last_message_preview ?? '').toLowerCase().includes(term),
    );
  }, [conversations, query]);

  const groups = groupConversations(filtered);
  const pinned = conversations.filter((conversation) => conversation.is_pinned).length;

  const startNew = () => {
    newChat();
    navigate('/');
  };

  return (
    <div className="page-enter mx-auto w-full max-w-5xl px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Your workspace"
        title="Conversation history"
        description="Every chat is saved automatically. Reopen a thread, pin the ones you revisit, or tidy up your workspace."
        icon={History}
        actions={
          <Button onClick={startNew}>
            <Plus className="h-4 w-4" /> New conversation
          </Button>
        }
      />

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search titles and message previews…"
            className="field !pl-10"
            aria-label="Search conversations"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-faint hover:bg-denim/10 hover:text-ink"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-faint">
          <span className="chip">{conversations.length} total</span>
          {pinned ? <span className="chip chip-peach">{pinned} pinned</span> : null}
        </div>
      </div>

      <div className="mt-5">
        {loading && conversations.length === 0 ? (
          <div className="space-y-3">
            {[0, 1, 2, 3, 4].map((item) => (
              <div key={item} className="glass-soft rounded-3xl p-4">
                <div className="flex items-center gap-3">
                  <div className="skeleton h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-3 w-1/3" />
                    <div className="skeleton h-2.5 w-2/3" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={History}
            title="History is unavailable"
            description={error}
            action={<Button onClick={() => void loadConversations()}>Try again</Button>}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={History}
            title={conversations.length ? 'No conversations match that search' : 'No conversations yet'}
            description={
              conversations.length
                ? 'Try a different title or keyword, or clear the search to see everything again.'
                : 'Start a conversation with ALEXA and it will appear here automatically.'
            }
            action={
              conversations.length ? (
                <Button variant="soft" onClick={() => setQuery('')}>
                  Clear search
                </Button>
              ) : (
                <Button onClick={startNew}>
                  <Plus className="h-4 w-4" /> Start chatting
                </Button>
              )
            }
          />
        ) : (
          <div className="space-y-6">
            {groups.map((group) => (
              <section key={group.label}>
                <div className="mb-2 flex items-center gap-3">
                  <h2 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                    {group.label}
                  </h2>
                  <span className="h-px flex-1 bg-[color:var(--glass-line)]" />
                  <span className="text-[10px] text-ink-faint">{group.items.length}</span>
                </div>
                <div className="space-y-2">
                  {group.items.map((conversation) => (
                    <div
                      key={conversation.id}
                      className="glass-soft glass-hover group flex items-center gap-3 rounded-2xl px-3 py-3 sm:px-4"
                    >
                      <button
                        type="button"
                        onClick={() => navigate(`/chat/${conversation.id}`)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={cn(
                            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                            conversation.is_pinned
                              ? 'bg-peach/45 text-[#8a4a38] dark:bg-peach/15 dark:text-peach'
                              : 'bg-denim/10 text-denim dark:bg-glacier/10 dark:text-glacier',
                          )}
                        >
                          <MessageSquare className="h-4.5 w-4.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-ink">{conversation.title}</span>
                            {conversation.is_pinned ? (
                              <Pin className="h-3 w-3 shrink-0 text-denim dark:text-glacier" />
                            ) : null}
                          </span>
                          <span className="mt-0.5 block truncate text-[11.5px] text-ink-soft">
                            {conversation.last_message_preview || 'No messages yet'}
                          </span>
                          <span className="mt-1 flex items-center gap-2 text-[10px] text-ink-faint">
                            <span>
                              {conversation.message_count}{' '}
                              {conversation.message_count === 1 ? 'message' : 'messages'}
                            </span>
                            <span aria-hidden>·</span>
                            <span>{formatRelative(conversation.updated_at)}</span>
                          </span>
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => void togglePin(conversation.id)}
                          className={cn(
                            'btn btn-ghost btn-icon btn-sm',
                            conversation.is_pinned && 'text-denim dark:text-glacier',
                          )}
                          aria-label={conversation.is_pinned ? 'Unpin conversation' : 'Pin conversation'}
                          title={conversation.is_pinned ? 'Unpin' : 'Pin'}
                        >
                          {conversation.is_pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        </button>
                        <Menu
                          label={`Actions for ${conversation.title}`}
                          items={[
                            {
                              label: 'Open conversation',
                              icon: MessageSquare,
                              onClick: () => navigate(`/chat/${conversation.id}`),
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
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <PromptDialog
        open={renameTarget !== null}
        title="Rename conversation"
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
        }}
      />
    </div>
  );
}
