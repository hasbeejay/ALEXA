import { create } from 'zustand';
import { api, ApiError, type StreamHandlers } from '../services/api';
import type {
  ChatStatus,
  ChatStreamDone,
  ChatStreamMeta,
  Conversation,
  Message,
  Source,
} from '../types';
import { titleFromMessage } from '../lib/utils';
import { useUIStore } from './uiStore';

interface RetryDraft {
  message: string;
  attachmentIds: string[];
  category: string | null;
}

interface ChatState {
  conversations: Conversation[];
  conversationsLoading: boolean;
  conversationsError: string | null;

  currentId: string | null;
  currentConversation: Conversation | null;
  messages: Message[];
  messagesLoading: boolean;
  messagesError: string | null;

  status: ChatStatus;
  streaming: Message | null;
  streamSources: Source[];
  error: string | null;
  retryTargetId: string | null;
  retryDraft: RetryDraft | null;

  loadConversations: (quiet?: boolean) => Promise<void>;
  openConversation: (id: string, force?: boolean) => Promise<void>;
  newChat: () => void;
  sendMessage: (payload: {
    message: string;
    attachmentIds?: string[];
    category?: string | null;
  }) => Promise<void>;
  regenerate: (messageId: string) => Promise<void>;
  retry: () => Promise<void>;
  stop: () => void;
  renameConversation: (id: string, title: string) => Promise<void>;
  togglePin: (id: string) => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  feedback: (messageId: string, rating: 'helpful' | 'not_helpful') => Promise<void>;
  saveMessage: (messageId: string) => Promise<void>;
  unsaveMessage: (messageId: string) => Promise<void>;
  clearError: () => void;
}

let activeController: AbortController | null = null;
let streamNonce = 0;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : error instanceof Error ? error.message : fallback;
}

function upsertConversation(list: Conversation[], conversation: Conversation): Conversation[] {
  const index = list.findIndex((item) => item.id === conversation.id);
  if (index === -1) return [conversation, ...list];
  const copy = [...list];
  copy[index] = conversation;
  return copy.sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
}

function replaceMessage(list: Message[], id: string, message: Message): Message[] {
  return list.map((item) => (item.id === id ? message : item));
}

export const useChatStore = create<ChatState>((set, get) => {
  const finish = (conversation: Conversation | undefined) => {
    set((state) => ({
      status: 'idle',
      streaming: null,
      streamSources: [],
      retryTargetId: null,
      retryDraft: null,
      currentConversation: conversation ?? state.currentConversation,
      conversations: conversation
        ? upsertConversation(state.conversations, conversation)
        : state.conversations,
    }));
    void get().loadConversations(true);
  };

  const handleStreamError = async (
    message: string,
    meta: ChatStreamMeta | null,
    extra?: { partial?: boolean; message_id?: string | null },
  ) => {
    const state = get();
    const retryId = meta?.user_message.id ?? state.retryTargetId;
    let reloaded = false;
    if (state.currentId) {
      try {
        const messages = await api.listMessages(state.currentId);
        set({ messages });
        reloaded = true;
      } catch {
        // Keep the optimistic thread if the reload fails.
      }
    }
    let streaming = get().streaming;
    if (extra?.partial && streaming && !reloaded) {
      streaming = {
        ...streaming,
        meta: { ...streaming.meta, error: message, partial: true },
      };
    }
    set({
      status: 'error',
      error: message,
      streaming: extra?.partial && !reloaded ? streaming : null,
      retryTargetId: retryId ?? null,
    });
  };

  const runStream = async (
    request: (handlers: StreamHandlers, signal: AbortSignal) => Promise<void>,
    options: { meta?: ChatStreamMeta | null; retryId?: string | null } = {},
  ) => {
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;
    const nonce = ++streamNonce;
    let meta = options.meta ?? null;
    let receivedDone = false;

    set({
      status: 'streaming',
      error: null,
      streaming: null,
      streamSources: [],
      retryTargetId: options.retryId ?? null,
    });

    const handlers: StreamHandlers = {
      onMeta: (streamMeta) => {
        if (nonce !== streamNonce) return;
        meta = streamMeta;
        const placeholder: Message = {
          id: `stream-${nonce}`,
          conversation_id: streamMeta.conversation.id,
          role: 'assistant',
          content: '',
          created_at: new Date().toISOString(),
          meta: {
            mode: streamMeta.mode,
            provider: streamMeta.provider,
            model: streamMeta.model,
            sources: streamMeta.sources,
            demo: streamMeta.mode === 'demo',
          },
        };
        set((state) => ({
          currentId: streamMeta.conversation.id,
          currentConversation: streamMeta.conversation,
          conversations: upsertConversation(state.conversations, streamMeta.conversation),
          messages: state.messages.some((item) => item.id === streamMeta.user_message.id)
            ? state.messages
            : [...state.messages, streamMeta.user_message],
          streaming: placeholder,
          streamSources: streamMeta.sources ?? [],
          retryTargetId: streamMeta.user_message.id,
        }));
      },
      onDelta: (text) => {
        if (nonce !== streamNonce) return;
        set((state) =>
          state.streaming
            ? { streaming: { ...state.streaming, content: state.streaming.content + text } }
            : {},
        );
      },
      onDone: (done: ChatStreamDone) => {
        if (nonce !== streamNonce) return;
        receivedDone = true;
        set((state) => ({
          messages: [
            ...state.messages.filter((item) => item.id !== done.message.id),
            done.message,
          ],
          currentConversation: done.conversation,
          conversations: upsertConversation(state.conversations, done.conversation),
          status: 'idle',
          streaming: null,
          streamSources: [],
          error: null,
          retryTargetId: null,
          retryDraft: null,
        }));
        void get().loadConversations(true);
      },
      onError: (message, extra) => {
        if (nonce !== streamNonce) return;
        receivedDone = true;
        void handleStreamError(message, meta, extra);
      },
    };

    try {
      await request(handlers, controller.signal);
      if (!receivedDone && nonce === streamNonce) {
        set({ status: 'idle', streaming: null, streamSources: [] });
      }
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        if (nonce === streamNonce) {
          const state = get();
          set({
            status: 'idle',
            streaming: state.streaming
              ? {
                  ...state.streaming,
                  meta: { ...state.streaming.meta, stopped: true },
                }
              : null,
            error: null,
          });
          window.setTimeout(() => {
            const conversationId = get().currentId;
            if (!conversationId || get().status === 'streaming') return;
            api
              .listMessages(conversationId)
              .then((messages) => set({ messages, streaming: null }))
              .catch(() => undefined);
          }, 700);
        }
        return;
      }
      if (nonce === streamNonce) {
        await handleStreamError(
          errorMessage(error, 'The reply could not be generated. Please try again.'),
          meta,
        );
      }
    } finally {
      if (nonce === streamNonce) activeController = null;
    }
  };

  return {
    conversations: [],
    conversationsLoading: false,
    conversationsError: null,
    currentId: null,
    currentConversation: null,
    messages: [],
    messagesLoading: false,
    messagesError: null,
    status: 'idle',
    streaming: null,
    streamSources: [],
    error: null,
    retryTargetId: null,
    retryDraft: null,

    loadConversations: async (quiet = false) => {
      if (!quiet) set({ conversationsLoading: true });
      try {
        const conversations = await api.listConversations();
        set({
          conversations,
          conversationsLoading: false,
          conversationsError: null,
          currentConversation:
            conversations.find((item) => item.id === get().currentId) ?? get().currentConversation,
        });
      } catch (error) {
        set({
          conversationsLoading: false,
          conversationsError: errorMessage(error, 'Could not load your conversations.'),
        });
      }
    },

    openConversation: async (id, force = false) => {
      const state = get();
      if (!force && state.currentId === id && (state.messages.length > 0 || state.status === 'streaming')) {
        return;
      }
      if (state.status === 'streaming') activeController?.abort();
      set({
        currentId: id,
        currentConversation: state.conversations.find((item) => item.id === id) ?? null,
        messages: [],
        messagesLoading: true,
        messagesError: null,
        error: null,
        streaming: null,
        streamSources: [],
        retryDraft: null,
        retryTargetId: null,
        status: 'loading',
      });
      try {
        const messages = await api.listMessages(id);
        let conversation = get().currentConversation;
        if (!conversation) {
          try {
            conversation = await api.getConversation(id);
          } catch {
            conversation = null;
          }
        }
        if (get().currentId === id) {
          set({
            messages,
            messagesLoading: false,
            currentConversation: conversation,
            status: 'idle',
          });
        }
      } catch (error) {
        if (get().currentId === id) {
          set({
            messagesLoading: false,
            status: 'error',
            messagesError: errorMessage(error, 'Could not load this conversation.'),
          });
        }
      }
    },

    newChat: () => {
      activeController?.abort();
      activeController = null;
      streamNonce += 1;
      set({
        currentId: null,
        currentConversation: null,
        messages: [],
        messagesLoading: false,
        messagesError: null,
        status: 'idle',
        streaming: null,
        streamSources: [],
        error: null,
        retryTargetId: null,
        retryDraft: null,
      });
    },

    sendMessage: async ({ message, attachmentIds = [], category = null }) => {
      const text = message.trim();
      if (!text || get().status === 'streaming') return;
      const state = get();
      const conversationId = state.currentId ?? undefined;
      const optimisticId = `pending-${Date.now()}`;
      const optimistic: Message = {
        id: optimisticId,
        conversation_id: conversationId ?? 'pending',
        role: 'user',
        content: text,
        created_at: new Date().toISOString(),
        meta: {
          attachment_ids: attachmentIds,
          category_filter: category,
        },
      };
      set({
        messages: [...state.messages, optimistic],
        status: 'streaming',
        streaming: null,
        streamSources: [],
        error: null,
        messagesError: null,
        retryDraft: null,
        retryTargetId: null,
      });

      const draft: RetryDraft = { message: text, attachmentIds, category };
      let meta: ChatStreamMeta | null = null;

      await runStream(
        (handlers, signal) =>
          api.streamChat(
            {
              message: text,
              conversation_id: conversationId,
              attachment_ids: attachmentIds.length ? attachmentIds : undefined,
              category: category || undefined,
            },
            {
              ...handlers,
              onMeta: (streamMeta) => {
                meta = streamMeta;
                set((current) => ({
                  messages: current.messages.map((item) =>
                    item.id === optimisticId ? streamMeta.user_message : item,
                  ),
                }));
                handlers.onMeta?.(streamMeta);
              },
              onDone: (done) => {
                handlers.onDone?.(done);
              },
            },
            signal,
          ),
        { retryId: null },
      );

      if (get().status === 'error' && !meta) {
        set((current) => ({
          messages: current.messages.filter((item) => item.id !== optimisticId),
          retryDraft: draft,
        }));
        if (conversationId) {
          api
            .listMessages(conversationId)
            .then((messages) => set({ messages }))
            .catch(() => undefined);
        }
      }
    },

    regenerate: async (messageId) => {
      if (get().status === 'streaming') return;
      const messages = get().messages;
      const index = messages.findIndex((item) => item.id === messageId);
      if (index === -1) return;
      const target = messages[index];
      const previousUser = [...messages.slice(0, index)]
        .reverse()
        .find((item) => item.role === 'user');
      const retryUser =
        target.role === 'user' ? target : previousUser;
      if (!retryUser) return;
      const trimmed = target.role === 'user' ? messages.slice(0, index + 1) : messages.slice(0, index);
      set({ messages: trimmed, error: null });

      await runStream(
        (handlers, signal) => api.regenerate(messageId, handlers, signal),
        { retryId: retryUser.id },
      );
    },

    retry: async () => {
      const state = get();
      if (state.status === 'streaming') return;
      if (state.retryDraft) {
        const draft = state.retryDraft;
        set({ retryDraft: null, error: null });
        await get().sendMessage({
          message: draft.message,
          attachmentIds: draft.attachmentIds,
          category: draft.category,
        });
        return;
      }
      if (state.retryTargetId) {
        await get().regenerate(state.retryTargetId);
      }
    },

    stop: () => {
      if (get().status !== 'streaming') return;
      activeController?.abort();
    },

    renameConversation: async (id, title) => {
      const clean = title.trim();
      if (!clean) return;
      const previous = get().conversations;
      set((state) => ({
        conversations: state.conversations.map((item) =>
          item.id === id ? { ...item, title: clean } : item,
        ),
        currentConversation:
          state.currentConversation?.id === id
            ? { ...state.currentConversation, title: clean }
            : state.currentConversation,
      }));
      try {
        const updated = await api.updateConversation(id, { title: clean });
        set((state) => ({
          conversations: upsertConversation(state.conversations, updated),
          currentConversation:
            state.currentConversation?.id === id ? updated : state.currentConversation,
        }));
      } catch (error) {
        set({ conversations: previous });
        useUIStore.getState().pushToast({
          type: 'error',
          title: 'Rename failed',
          message: errorMessage(error, 'The conversation could not be renamed.'),
        });
      }
    },

    togglePin: async (id) => {
      const conversation = get().conversations.find((item) => item.id === id);
      if (!conversation) return;
      const next = !conversation.is_pinned;
      set((state) => ({
        conversations: state.conversations.map((item) =>
          item.id === id ? { ...item, is_pinned: next } : item,
        ),
      }));
      try {
        const updated = await api.updateConversation(id, { is_pinned: next });
        set((state) => ({
          conversations: upsertConversation(state.conversations, updated),
          currentConversation:
            state.currentConversation?.id === id ? updated : state.currentConversation,
        }));
        useUIStore.getState().pushToast({
          type: 'success',
          title: next ? 'Pinned to the top' : 'Unpinned',
        });
      } catch (error) {
        set((state) => ({
          conversations: state.conversations.map((item) =>
            item.id === id ? { ...item, is_pinned: !next } : item,
          ),
        }));
        useUIStore.getState().pushToast({
          type: 'error',
          title: 'Could not update conversation',
          message: errorMessage(error, 'Please try again.'),
        });
      }
    },

    deleteConversation: async (id) => {
      const previous = get().conversations;
      set((state) => ({
        conversations: state.conversations.filter((item) => item.id !== id),
        ...(state.currentId === id
          ? {
              currentId: null,
              currentConversation: null,
              messages: [],
              status: 'idle' as ChatStatus,
              streaming: null,
            }
          : {}),
      }));
      try {
        await api.deleteConversation(id);
        useUIStore.getState().pushToast({ type: 'success', title: 'Conversation deleted' });
        void get().loadConversations(true);
      } catch (error) {
        set({ conversations: previous });
        useUIStore.getState().pushToast({
          type: 'error',
          title: 'Delete failed',
          message: errorMessage(error, 'The conversation could not be deleted.'),
        });
      }
    },

    feedback: async (messageId, rating) => {
      const previous = get().messages;
      set((state) => ({
        messages: state.messages.map((item) =>
          item.id === messageId
            ? { ...item, meta: { ...item.meta, feedback: rating } }
            : item,
        ),
      }));
      try {
        await api.feedback(messageId, rating);
        useUIStore.getState().pushToast({
          type: 'success',
          title: rating === 'helpful' ? 'Thanks for the feedback' : 'Feedback noted',
          message:
            rating === 'helpful'
              ? 'Glad this answer was useful.'
              : 'Your rating helps flag answers that need review.',
        });
      } catch (error) {
        set({ messages: previous });
        useUIStore.getState().pushToast({
          type: 'error',
          title: 'Feedback not saved',
          message: errorMessage(error, 'Please try again.'),
        });
      }
    },

    saveMessage: async (messageId) => {
      try {
        await api.saveMessage(messageId);
        set((state) => ({
          messages: state.messages.map((item) =>
            item.id === messageId ? { ...item, meta: { ...item.meta, saved: true } } : item,
          ),
        }));
        useUIStore.getState().pushToast({ type: 'success', title: 'Saved to your library' });
      } catch (error) {
        useUIStore.getState().pushToast({
          type: 'error',
          title: 'Could not save message',
          message: errorMessage(error, 'Please try again.'),
        });
      }
    },

    unsaveMessage: async (messageId) => {
      try {
        await api.unsaveMessage(messageId);
        set((state) => ({
          messages: state.messages.map((item) =>
            item.id === messageId ? { ...item, meta: { ...item.meta, saved: false } } : item,
          ),
        }));
        useUIStore.getState().pushToast({ type: 'success', title: 'Removed from saved items' });
      } catch (error) {
        useUIStore.getState().pushToast({
          type: 'error',
          title: 'Could not update saved item',
          message: errorMessage(error, 'Please try again.'),
        });
      }
    },

    clearError: () => set({ error: null, retryDraft: null }),
  };
});

export function currentChatTitle(): string {
  const state = useChatStore.getState();
  if (state.currentConversation?.title) return state.currentConversation.title;
  const firstUser = state.messages.find((item) => item.role === 'user');
  return firstUser ? titleFromMessage(firstUser.content) : 'New conversation';
}
