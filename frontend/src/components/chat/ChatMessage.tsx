import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  FileText,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';
import type { Message } from '../../types';
import { usePreferencesStore } from '../../store/preferencesStore';
import { cn } from '../../lib/utils';
import { AlexaAvatar } from '../avatar/AlexaAvatar';
import { Markdown } from './Markdown';
import { SourceList } from './SourceList';

interface ChatMessageProps {
  message: Message;
  streaming?: boolean;
  canRegenerate?: boolean;
  onRegenerate?: (id: string) => void;
  onFeedback?: (id: string, rating: 'helpful' | 'not_helpful') => void;
  onSave?: (id: string, saved: boolean) => void;
}

function shortTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function ChatMessage({
  message,
  streaming = false,
  canRegenerate = false,
  onRegenerate,
  onFeedback,
  onSave,
}: ChatMessageProps) {
  const preferences = usePreferencesStore((state) => state.preferences);
  const assistantName = preferences?.assistant_name || 'ALEXA';
  const showSources = preferences?.show_sources ?? true;
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';
  const sources = message.meta.sources ?? [];
  const attachments = message.meta.attachment_names ?? [];
  const hasError = Boolean(message.meta.error);
  const saved = Boolean(message.meta.saved);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  if (isUser) {
    return (
      <div className="flex justify-end gap-3 py-2.5">
        <div className="max-w-[min(88%,680px)]">
          {attachments.length ? (
            <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
              {attachments.map((name) => (
                <span
                  key={name}
                  className="inline-flex max-w-[240px] items-center gap-1 rounded-lg border border-white/20 bg-navy/10 px-2 py-1 text-[10.5px] font-medium text-ink-soft dark:bg-white/5"
                >
                  <FileText className="h-3 w-3 shrink-0" />
                  <span className="truncate">{name}</span>
                </span>
              ))}
            </div>
          ) : null}
          <div className="rounded-[1.35rem] rounded-br-md bg-gradient-to-br from-navy to-denim px-4 py-3 text-[0.925rem] leading-relaxed text-white shadow-[0_14px_34px_-18px_rgba(36,58,100,0.7)] dark:from-[#2c4b7e] dark:to-[#3f6498]">
            <p className="whitespace-pre-wrap break-words">{message.content}</p>
          </div>
          <div className="mt-1 flex items-center justify-end gap-2 pr-1">
            <span className="text-[10px] text-ink-faint">{shortTime(message.created_at)}</span>
            <button
              type="button"
              onClick={() => void copy()}
              className="rounded p-0.5 text-ink-faint transition-colors hover:text-ink"
              aria-label="Copy your message"
              title="Copy message"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="group/msg flex gap-3 py-2.5">
      <AlexaAvatar
        size={36}
        state={streaming ? 'responding' : hasError ? 'error' : 'idle'}
        showStatus
        className="mt-0.5"
      />
      <div className="min-w-0 max-w-[min(100%,760px)] flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-xs font-semibold text-ink">{assistantName}</span>
          <span className="text-[10px] text-ink-faint">{shortTime(message.created_at)}</span>
          {message.meta.demo ? (
            <span className="chip-peach chip !py-0.5 !text-[9.5px]" title="No language model is configured; this reply is generated locally.">
              Development mode
            </span>
          ) : null}
          {message.meta.stopped ? (
            <span className="chip !py-0.5 !text-[9.5px]">Stopped</span>
          ) : null}
        </div>

        <div
          className={cn(
            'rounded-[1.35rem] rounded-tl-md border px-4 py-3 shadow-[0_10px_30px_-24px_rgba(36,58,100,0.5)]',
            hasError
              ? 'border-[#b93a3a]/25 bg-[#b93a3a]/[0.055] dark:bg-[#b93a3a]/10'
              : 'border-[color:var(--glass-line)] bg-[var(--glass-bg-strong)] backdrop-blur-md',
          )}
        >
          {streaming && !message.content ? (
            <div className="flex items-center gap-3 py-1">
              <span className="typing-dots" aria-label="ALEXA is thinking">
                <span />
                <span />
                <span />
              </span>
              <span className="text-xs text-ink-faint">Thinking through your question…</span>
            </div>
          ) : (
            <Markdown content={message.content} className={cn(streaming && 'stream-caret')} />
          )}

          {hasError ? (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#b93a3a]/15 bg-[#b93a3a]/[0.06] px-3 py-2 text-[11.5px] leading-relaxed text-[#8f3a3a] dark:text-[#ffb1b1]">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{message.meta.error}</span>
            </div>
          ) : null}

          {showSources && sources.length ? <SourceList sources={sources} /> : null}
        </div>

        {!streaming ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-0.5 pl-0.5">
            <button
              type="button"
              onClick={() => void copy()}
              className="btn btn-ghost btn-icon btn-sm h-7 w-7"
              aria-label="Copy response"
              title="Copy response"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
            {!hasError ? (
              <>
                <button
                  type="button"
                  onClick={() => onFeedback?.(message.id, 'helpful')}
                  className={cn(
                    'btn btn-ghost btn-icon btn-sm h-7 w-7',
                    message.meta.feedback === 'helpful' && 'bg-[#2f7a60]/10 text-[#2f7a60] dark:text-[#9fe0c5]',
                  )}
                  aria-label="Mark response as helpful"
                  aria-pressed={message.meta.feedback === 'helpful'}
                  title="Helpful"
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onFeedback?.(message.id, 'not_helpful')}
                  className={cn(
                    'btn btn-ghost btn-icon btn-sm h-7 w-7',
                    message.meta.feedback === 'not_helpful' &&
                      'bg-[#b93a3a]/10 text-[#b93a3a] dark:text-[#ffb1b1]',
                  )}
                  aria-label="Mark response as not helpful"
                  aria-pressed={message.meta.feedback === 'not_helpful'}
                  title="Not helpful"
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => onSave?.(message.id, saved)}
              className={cn(
                'btn btn-ghost btn-icon btn-sm h-7 w-7',
                saved && 'text-denim dark:text-glacier',
              )}
              aria-label={saved ? 'Remove from saved items' : 'Save response'}
              aria-pressed={saved}
              title={saved ? 'Saved' : 'Save response'}
            >
              {saved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
            </button>
            {canRegenerate && onRegenerate ? (
              <button
                type="button"
                onClick={() => onRegenerate(message.id)}
                className="btn btn-ghost btn-icon btn-sm h-7 w-7"
                aria-label="Regenerate response"
                title="Regenerate"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            ) : null}
            <span className="ml-1 hidden items-center gap-1 text-[10px] text-ink-faint sm:inline-flex">
              {message.meta.mode === 'live'
                ? `${message.meta.model || 'AI model'}${sources.length ? ' · cited sources' : ''}`
                : 'No language model configured'}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
