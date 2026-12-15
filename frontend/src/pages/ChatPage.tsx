import {
  ArrowDown,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChatComposer } from '../components/chat/ChatComposer';
import { ChatErrorBanner } from '../components/chat/ChatErrorBanner';
import { ChatMessage } from '../components/chat/ChatMessage';
import { AlexaAvatar } from '../components/avatar/AlexaAvatar';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Menu } from '../components/ui/Menu';
import { PromptDialog } from '../components/ui/PromptDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { useChatStore } from '../store/chatStore';
import { usePreferencesStore } from '../store/preferencesStore';
import { cn, formatDate } from '../lib/utils';
import type { Message } from '../types';

function skeletonRows() {
  return (
    <div className="space-y-8 py-4">
      <div className="flex justify-end">
        <div className="skeleton h-16 w-2/3 max-w-md rounded-3xl" />
      </div>
      <div className="flex gap-3">
        <div className="skeleton h-9 w-9 shrink-0 rounded-full" />
        <div className="w-full max-w-lg space-y-2">
          <div className="skeleton h-3 w-24" />
          <div className="skeleton h-28 w-full rounded-2xl" />
        </div>
      </div>
      <div className="flex justify-end">
        <div className="skeleton h-12 w-1/2 max-w-sm rounded-3xl" />
      </div>
    </div>
  );
}

export function ChatPage() {
  const { conversationId = '' } = useParams();
  const navigate = useNavigate();
  const [draft, setDraft] = useState('');
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [showJump, setShowJump] = useState(false);

  const currentId = useChatStore((state) => state.currentId);
  const currentConversation = useChatStore((state) => state.currentConversation);
  const messages = useChatStore((state) => state.messages);
  const messagesLoading = useChatStore((state) => state.messagesLoading);
  const messagesError = useChatStore((state) => state.messagesError);
  const status = useChatStore((state) => state.status);
  const streaming = useChatStore((state) => state.streaming);
  const error = useChatStore((state) => state.error);
  const retry = useChatStore((state) => state.retry);
  const clearError = useChatStore((state) => state.clearError);
  const openConversation = useChatStore((state) => state.openConversation);
  const sendMessage = useChatStore((state) => state.sendMessage);
  const regenerate = useChatStore((state) => state.regenerate);
  const stop = useChatStore((state) => state.stop);
  const feedback = useChatStore((state) => state.feedback);
  const saveMessage = useChatStore((state) => state.saveMessage);
  const unsaveMessage = useChatStore((state) => state.unsaveMessage);
  const renameConversation = useChatStore((state) => state.renameConversation);
  const togglePin = useChatStore((state) => state.togglePin);
  const deleteConversation = useChatStore((state) => state.deleteConversation);
  const newChat = useChatStore((state) => state.newChat);
  const assistantName = usePreferencesStore((state) => state.preferences?.assistant_name || 'ALEXA');

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (conversationId) void openConversation(conversationId);
  }, [conversationId, openConversation]);

  useEffect(() => {
    if (conversationId && currentId && conversationId !== currentId && status !== 'streaming') {
      void openConversation(conversationId, true);
    }
  }, [conversationId, currentId, status, openConversation]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 180;
    if (nearBottom || status === 'streaming' || messages.length <= 2) {
      node.scrollTo({ top: node.scrollHeight, behavior: status === 'streaming' ? 'auto' : 'smooth' });
    }
  }, [messages.length, streaming?.content, status]);

  const onScroll = () => {
    const node = scrollRef.current;
    if (!node) return;
    setShowJump(node.scrollHeight - node.scrollTop - node.clientHeight > 320);
  };

  const jumpToBottom = () => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  };

  const streamingMessage: Message | null =
    status === 'streaming'
      ? streaming ?? {
          id: 'pending-assistant',
          conversation_id: conversationId,
          role: 'assistant',
          content: '',
          created_at: new Date().toISOString(),
          meta: { mode: 'demo', demo: false },
        }
      : null;

  const lastAssistantId = [...messages].reverse().find((message) => message.role === 'assistant')?.id;
  const conversation = currentConversation;
  const isPinned = conversation?.is_pinned ?? false;

  const startNew = () => {
    newChat();
    navigate('/');
  };

  if (messagesLoading && messages.length === 0) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="border-b border-[color:var(--glass-line)] px-4 py-3 sm:px-8">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <div className="skeleton h-9 w-9 rounded-xl" />
            <div className="space-y-1.5">
              <div className="skeleton h-3 w-44" />
              <div className="skeleton h-2 w-24" />
            </div>
          </div>
        </div>
        <div className="scroll-slim flex-1 overflow-y-auto px-4 sm:px-8">
          <div className="mx-auto max-w-3xl">{skeletonRows()}</div>
        </div>
      </div>
    );
  }

  if (messagesError && messages.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <EmptyState
          icon={MessageSquare}
          title="This conversation could not be opened"
          description={messagesError}
          action={
            <>
              <Button variant="soft" onClick={() => void openConversation(conversationId, true)}>
                Try again
              </Button>
              <Button onClick={startNew}>Start a new chat</Button>
            </>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-[color:var(--glass-line)] bg-white/18 px-3 py-2.5 backdrop-blur-md dark:bg-white/[0.015] sm:px-6">
        <div className="mx-auto flex max-w-4xl items-center gap-3">
          <span className="icon-tile hidden h-9 w-9 rounded-xl sm:inline-flex">
            <MessageSquare className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-display text-sm font-semibold tracking-tight sm:text-base">
                {conversation?.title || 'Conversation'}
              </h1>
              {isPinned ? <Pin className="h-3 w-3 shrink-0 text-denim dark:text-glacier" /> : null}
            </div>
            <p className="truncate text-[10.5px] text-ink-faint">
              {messages.length} {messages.length === 1 ? 'message' : 'messages'}
              {conversation?.updated_at ? ` · ${formatDate(conversation.updated_at)}` : ''}
              {status === 'streaming' ? ' · generating…' : ''}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="soft" size="sm" onClick={startNew} className="hidden sm:inline-flex">
              <Plus className="h-3.5 w-3.5" /> New chat
            </Button>
            <Menu
              label="Conversation actions"
              items={[
                {
                  label: isPinned ? 'Unpin conversation' : 'Pin conversation',
                  icon: isPinned ? PinOff : Pin,
                  onClick: () => void togglePin(conversationId),
                },
                { label: 'Rename', icon: Pencil, onClick: () => setRenameOpen(true) },
                {
                  label: 'Delete conversation',
                  icon: Trash2,
                  danger: true,
                  separatorBefore: true,
                  onClick: () => setDeleteOpen(true),
                },
              ]}
            />
          </div>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="scroll-slim h-full overflow-y-auto px-3 pb-8 pt-3 sm:px-6 sm:pt-5"
        >
          <div className="mx-auto w-full max-w-3xl">
            {messages.map((message) => (
              <ChatMessage
                key={message.id}
                message={message}
                canRegenerate={message.role === 'assistant' && message.id === lastAssistantId}
                onRegenerate={(id) => void regenerate(id)}
                onFeedback={(id, rating) => void feedback(id, rating)}
                onSave={(id, saved) => (saved ? void unsaveMessage(id) : void saveMessage(id))}
              />
            ))}
            {streamingMessage ? (
              <ChatMessage message={streamingMessage} streaming canRegenerate={false} />
            ) : null}
            {messages.length === 0 && !streamingMessage ? (
              <div className="py-10">
                <EmptyState
                  compact
                  icon={MessageSquare}
                  title="A fresh conversation"
                  description={`Ask ${assistantName} anything about your courses, your uploaded documents, or the university knowledge available in this workspace.`}
                />
              </div>
            ) : null}
            <div className="h-4" />
          </div>
        </div>

        {showJump ? (
          <button
            type="button"
            onClick={jumpToBottom}
            className="glass-strong absolute bottom-3 left-1/2 z-10 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full text-ink-soft shadow-float transition-transform hover:scale-105"
            aria-label="Jump to the latest message"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className="shrink-0 px-3 pb-3 pt-1.5 sm:px-6 sm:pb-5">
        <div className="mx-auto w-full max-w-3xl">
          {error ? (
            <ChatErrorBanner
              message={error}
              onRetry={() => void retry()}
              onDismiss={clearError}
              retryLabel={useChatStore.getState().retryDraft ? 'Resend' : 'Regenerate'}
            />
          ) : null}
          <ChatComposer
            onSend={(text, options) =>
              void sendMessage({
                message: text,
                attachmentIds: options.attachmentIds,
                category: options.category,
              })
            }
            streaming={status === 'streaming'}
            onStop={stop}
            value={draft}
            onValueChange={setDraft}
            compact
            autoFocus
            disabled={messagesLoading}
            placeholder={`Message ${assistantName}…`}
          />
        </div>
      </div>

      <PromptDialog
        open={renameOpen}
        title="Rename conversation"
        label="Conversation title"
        initialValue={conversation?.title ?? ''}
        confirmLabel="Save title"
        busy={busy}
        onClose={() => setRenameOpen(false)}
        onSubmit={async (value) => {
          setBusy(true);
          await renameConversation(conversationId, value);
          setBusy(false);
          setRenameOpen(false);
        }}
      />
      <ConfirmDialog
        open={deleteOpen}
        title="Delete this conversation?"
        description="Every message in this conversation will be permanently removed from your workspace."
        confirmLabel="Delete conversation"
        busy={busy}
        onClose={() => setDeleteOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          await deleteConversation(conversationId);
          setBusy(false);
          setDeleteOpen(false);
          navigate('/');
        }}
      />

      <div
        className={cn(
          'pointer-events-none absolute',
          status === 'streaming' ? 'h-24' : 'h-0',
        )}
        aria-hidden
      />
    </div>
  );
}
