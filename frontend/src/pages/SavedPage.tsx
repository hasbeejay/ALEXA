import {
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  MessageSquare,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, api } from '../services/api';
import type { SavedItem } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Markdown } from '../components/chat/Markdown';
import { useUIStore } from '../store/uiStore';
import { formatRelative } from '../lib/utils';
import { useSystemStore } from '../store/systemStore';

export function SavedPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [items, setItems] = useState<SavedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedItem | null>(null);
  const [busy, setBusy] = useState(false);
  const pushToast = useUIStore((state) => state.pushToast);
  const refreshStats = useSystemStore((state) => state.refreshStats);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      api
        .listSaved(query.trim() || undefined)
        .then((results) => {
          if (!cancelled) {
            setItems(results);
            setError(null);
          }
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not load saved items.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, query ? 250 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, reloadKey]);

  const remove = async (item: SavedItem) => {
    setBusy(true);
    try {
      await api.deleteSaved(item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      pushToast({ type: 'success', title: 'Saved item removed' });
      void refreshStats();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could not remove item',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusy(false);
      setDeleteTarget(null);
    }
  };

  const copy = async (item: SavedItem) => {
    if (!item.message) return;
    await navigator.clipboard.writeText(item.message.content);
    setCopiedId(item.id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="page-enter mx-auto w-full max-w-4xl px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Your library"
        title="Saved answers"
        description="Keep the explanations, plans and sources you want to come back to. Removing a saved item never deletes the original conversation."
        icon={Bookmark}
        actions={
          <Button variant="soft" onClick={() => navigate('/history')}>
            <MessageSquare className="h-4 w-4" /> Browse history
          </Button>
        }
      />

      <div className="relative mt-6">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search saved answers…"
          className="field !pl-10"
          aria-label="Search saved answers"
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

      <div className="mt-5 space-y-3">
        {loading && items.length === 0 ? (
          [0, 1, 2].map((item) => (
            <div key={item} className="glass-soft rounded-3xl p-5">
              <div className="skeleton mb-3 h-3 w-1/4" />
              <div className="space-y-2">
                <div className="skeleton h-3 w-full" />
                <div className="skeleton h-3 w-5/6" />
                <div className="skeleton h-3 w-2/3" />
              </div>
            </div>
          ))
        ) : error ? (
          <EmptyState
            icon={Bookmark}
            title="Saved items are unavailable"
            description={error}
            action={<Button onClick={() => setReloadKey((value) => value + 1)}>Try again</Button>}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Bookmark}
            title={query ? 'No saved answers match that search' : 'Nothing saved yet'}
            description={
              query
                ? 'Try another phrase, or clear the search to see all your saved answers.'
                : 'Use the bookmark action under any ALEXA reply to keep it here for later.'
            }
            action={
              query ? (
                <Button variant="soft" onClick={() => setQuery('')}>
                  Clear search
                </Button>
              ) : (
                <Button onClick={() => navigate('/')}>Ask ALEXA something</Button>
              )
            }
          />
        ) : (
          items.map((item) => (
            <article key={item.id} className="glass-soft rounded-3xl p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-faint">
                <span className="chip">
                  <Bookmark className="h-3 w-3" /> Saved {formatRelative(item.created_at)}
                </span>
                <span className="truncate font-medium text-ink-soft">{item.conversation_title}</span>
                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void copy(item)}
                    className="btn btn-ghost btn-icon btn-sm h-8 w-8"
                    aria-label="Copy saved answer"
                    title="Copy"
                  >
                    {copiedId === item.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/chat/${item.conversation_id}`)}
                    className="btn btn-ghost btn-icon btn-sm h-8 w-8"
                    aria-label="Open original conversation"
                    title="Open conversation"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="btn btn-ghost btn-icon btn-sm h-8 w-8 text-[#b93a3a] hover:bg-[#b93a3a]/10 dark:text-[#ffb1b1]"
                    aria-label="Remove saved answer"
                    title="Remove"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {item.note ? (
                <p className="mt-2 rounded-xl border border-peach/50 bg-peach/25 px-3 py-2 text-xs leading-relaxed text-[#7d4638] dark:border-peach/15 dark:bg-peach/10 dark:text-peach">
                  {item.note}
                </p>
              ) : null}

              <div className="scroll-slim mt-3 max-h-72 overflow-y-auto rounded-2xl border border-[color:var(--glass-line)] bg-white/28 p-3.5 dark:bg-white/[0.03]">
                {item.message ? (
                  <Markdown content={item.message.content} className="!text-[0.875rem]" />
                ) : (
                  <p className="text-xs text-ink-faint">The original message is no longer available.</p>
                )}
              </div>
            </article>
          ))
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove this saved answer?"
        description="The answer stays in its original conversation, but it will no longer appear in your saved library."
        confirmLabel="Remove saved item"
        busy={busy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => (deleteTarget ? void remove(deleteTarget) : undefined)}
      />
    </div>
  );
}
