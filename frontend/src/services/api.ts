import type {
  AuthSession,
  ChatStreamDone,
  ChatStreamMeta,
  Conversation,
  DocumentPreview,
  DocumentRecord,
  Health,
  KnowledgeCollection,
  KnowledgeDocument,
  KnowledgeIngestResult,
  KnowledgeOverview,
  KnowledgeSearchResponse,
  KnowledgeUploadMetadata,
  Message,
  Preferences,
  PreferencesUpdate,
  SavedItem,
  Source,
  Stats,
  User,
} from '../types';
import { downloadBlob } from '../lib/utils';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '/api';

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = message;
  }
}

function extractDetail(payload: unknown): string {
  if (!payload) return '';
  if (typeof payload === 'string') return payload;
  if (typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const detail = record.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      return detail
        .map((item) => {
          if (item && typeof item === 'object') {
            const msg = (item as Record<string, unknown>).msg;
            return typeof msg === 'string' ? msg : JSON.stringify(item);
          }
          return String(item);
        })
        .join(' · ');
    }
    if (typeof record.message === 'string') return record.message;
  }
  return '';
}

async function toApiError(response: Response): Promise<ApiError> {
  let message = '';
  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      message = extractDetail(await response.json());
    } else {
      message = (await response.text()).slice(0, 500);
    }
  } catch {
    // Ignore body parse failures and fall back to the status text.
  }
  if (!message) {
    if (response.status === 401) message = 'Authentication is required. Please sign in.';
    else if (response.status === 403) message = 'You do not have permission to do that.';
    else if (response.status === 404) message = 'The requested item could not be found.';
    else if (response.status === 413) message = 'That file is too large.';
    else if (response.status >= 500) message = 'The server ran into a problem. Please try again.';
    else message = response.statusText || 'Request failed.';
  }
  return new ApiError(message, response.status);
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      ...options,
      headers,
      body,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError('Could not reach the ALEXA server. Is the backend running?', 0);
  }
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return (await response.text()) as unknown as T;
  }
  return (await response.json()) as T;
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  const result = query.toString();
  return result ? `?${result}` : '';
}

function uploadWithProgress<T>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}${path}`);
    xhr.withCredentials = true;
    xhr.responseType = 'text';
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onerror = () => reject(new ApiError('The upload failed. Check your connection and try again.', 0));
    xhr.onabort = () => reject(new ApiError('Upload cancelled.', 0));
    xhr.onload = () => {
      let payload: unknown = null;
      try {
        payload = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        payload = xhr.responseText;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(payload as T);
      } else {
        reject(new ApiError(extractDetail(payload) || `Upload failed with status ${xhr.status}.`, xhr.status));
      }
    };
    xhr.send(formData);
  });
}

// ----------------------------------------------------------------- SSE parsing
export interface StreamHandlers {
  onMeta?: (meta: ChatStreamMeta) => void;
  onDelta?: (text: string) => void;
  onDone?: (done: ChatStreamDone) => void;
  onError?: (message: string, extra?: { partial?: boolean; message_id?: string | null }) => void;
}

async function streamChatRequest(
  path: string,
  payload: unknown,
  handlers: StreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      credentials: 'include',
      signal,
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError('Could not reach the ALEXA server. Is the backend running?', 0);
  }
  if (!response.ok) throw await toApiError(response);
  if (!response.body) throw new ApiError('The server did not return a response stream.', 0);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let settled = false;

  const dispatch = (block: string) => {
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    let data: unknown;
    try {
      data = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }
    if (event === 'meta') {
      handlers.onMeta?.(data as ChatStreamMeta);
    } else if (event === 'delta') {
      const text = (data as { text?: string }).text;
      if (text) handlers.onDelta?.(text);
    } else if (event === 'done') {
      settled = true;
      handlers.onDone?.(data as ChatStreamDone);
    } else if (event === 'error') {
      settled = true;
      const info = data as { message?: string; partial?: boolean; message_id?: string | null };
      handlers.onError?.(info.message || 'The response could not be generated.', {
        partial: info.partial,
        message_id: info.message_id,
      });
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      if (block.trim() && !block.trim().startsWith(':')) dispatch(block);
      boundary = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim() && !buffer.trim().startsWith(':')) dispatch(buffer);
  if (!settled && !signal?.aborted) {
    handlers.onError?.('The response stream ended before the answer was complete.');
  }
}

// ----------------------------------------------------------------------- API
export const api = {
  health: () => request<Health>('/health'),
  stats: () => request<Stats>('/stats'),

  getPreferences: () => request<Preferences>('/preferences'),
  updatePreferences: (payload: PreferencesUpdate) =>
    request<Preferences>('/preferences', { method: 'PATCH', body: payload }),

  listConversations: (params: { q?: string; pinned?: boolean } = {}) =>
    request<Conversation[]>(`/conversations${buildQuery(params)}`),
  createConversation: (title?: string) =>
    request<Conversation>('/conversations', { method: 'POST', body: { title } }),
  getConversation: (id: string) => request<Conversation>(`/conversations/${id}`),
  updateConversation: (id: string, payload: { title?: string; is_pinned?: boolean }) =>
    request<Conversation>(`/conversations/${id}`, { method: 'PATCH', body: payload }),
  deleteConversation: (id: string) => request<void>(`/conversations/${id}`, { method: 'DELETE' }),
  clearConversations: () => request<{ deleted: number }>('/conversations', { method: 'DELETE' }),
  listMessages: (conversationId: string) =>
    request<Message[]>(`/conversations/${conversationId}/messages`),
  feedback: (messageId: string, rating: 'helpful' | 'not_helpful', comment?: string) =>
    request<{ rating: string }>(`/messages/${messageId}/feedback`, {
      method: 'POST',
      body: { rating, comment },
    }),
  saveMessage: (messageId: string, note?: string) =>
    request<SavedItem>(`/messages/${messageId}/save`, { method: 'POST', body: { note } }),
  unsaveMessage: (messageId: string) =>
    request<void>(`/messages/${messageId}/save`, { method: 'DELETE' }),
  listSaved: (q?: string) => request<SavedItem[]>(`/saved${buildQuery({ q })}`),
  deleteSaved: (id: string) => request<void>(`/saved/${id}`, { method: 'DELETE' }),

  streamChat: (
    payload: { message: string; conversation_id?: string; attachment_ids?: string[]; category?: string },
    handlers: StreamHandlers,
    signal?: AbortSignal,
  ) => streamChatRequest('/chat', payload, handlers, signal),
  regenerate: (messageId: string, handlers: StreamHandlers, signal?: AbortSignal) =>
    streamChatRequest(`/messages/${messageId}/regenerate`, undefined, handlers, signal),

  listDocuments: (params: { q?: string; file_type?: string; folder?: string; sort?: string } = {}) =>
    request<DocumentRecord[]>(`/documents${buildQuery(params)}`),
  listFolders: () => request<string[]>('/documents/folders'),
  getDocument: (id: string) => request<DocumentRecord>(`/documents/${id}`),
  previewDocument: (id: string) => request<DocumentPreview>(`/documents/${id}/preview`),
  updateDocument: (
    id: string,
    payload: { original_filename?: string; folder?: string | null; document_category?: string },
  ) => request<DocumentRecord>(`/documents/${id}`, { method: 'PATCH', body: payload }),
  deleteDocument: (id: string) => request<void>(`/documents/${id}`, { method: 'DELETE' }),
  uploadDocument: (
    file: File,
    opts: { folder?: string; category?: string; onProgress?: (percent: number) => void } = {},
  ) => {
    const form = new FormData();
    form.append('file', file);
    if (opts.folder) form.append('folder', opts.folder);
    if (opts.category) form.append('document_category', opts.category);
    return uploadWithProgress<DocumentRecord>('/documents/upload', form, opts.onProgress);
  },

  listCollections: () => request<KnowledgeCollection[]>('/knowledge/collections'),
  createCollection: (payload: { name: string; description?: string; icon?: string }) =>
    request<KnowledgeCollection>('/knowledge/collections', { method: 'POST', body: payload }),
  updateCollection: (id: string, payload: { name?: string; description?: string; icon?: string }) =>
    request<KnowledgeCollection>(`/knowledge/collections/${id}`, { method: 'PATCH', body: payload }),
  deleteCollection: (id: string) =>
    request<void>(`/knowledge/collections/${id}`, { method: 'DELETE' }),
  knowledgeOverview: () => request<KnowledgeOverview>('/knowledge/overview'),
  listKnowledgeDocuments: (
    params: { q?: string; category?: string; status?: string } = {},
  ) => request<KnowledgeDocument[]>(`/knowledge/documents${buildQuery(params)}`),
  uploadKnowledgeDocuments: (
    files: File[],
    metadata: KnowledgeUploadMetadata,
    onProgress?: (percent: number) => void,
  ) => {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    form.append('category', metadata.category);
    if (metadata.title) form.append('title', metadata.title);
    if (metadata.source_url) form.append('source_url', metadata.source_url);
    if (metadata.campus) form.append('campus', metadata.campus);
    if (metadata.version) form.append('version', metadata.version);
    if (metadata.source_authority) form.append('source_authority', metadata.source_authority);
    form.append('auto_index', String(metadata.auto_index ?? true));
    return uploadWithProgress<KnowledgeIngestResult[]>('/knowledge/documents', form, onProgress);
  },
  indexKnowledgeDocument: (id: string) =>
    request<KnowledgeIngestResult>(`/knowledge/documents/${id}/index`, { method: 'POST' }),
  deleteKnowledgeDocument: (id: string) =>
    request<void>(`/knowledge/documents/${id}`, { method: 'DELETE' }),
  searchKnowledge: (payload: { query: string; category?: string; top_k?: number }) =>
    request<KnowledgeSearchResponse>('/knowledge/search', { method: 'POST', body: payload }),

  me: () => request<User>('/auth/me'),
  authSession: () => request<AuthSession>('/auth/session'),
  login: (username: string, password: string) =>
    request<User>('/auth/login', { method: 'POST', body: { username, password } }),
  register: (payload: {
    username: string;
    password: string;
    display_name?: string;
  }) => request<User>('/auth/register', { method: 'POST', body: payload }),
  logout: () => request<{ detail: string }>('/auth/logout', { method: 'POST' }),
  userSummary: () =>
    request<{
      user: Pick<User, 'id' | 'display_name' | 'username' | 'email' | 'role'>;
      conversations: number;
      documents: number;
      auth_required: boolean;
      local_mode: boolean;
    }>('/me/summary'),

  clearUserData: () =>
    request<{ detail: string; deleted: Record<string, number> }>('/account/data', {
      method: 'DELETE',
    }),

  downloadExport: async (format: 'json' | 'markdown' = 'json') => {
    const response = await fetch(`${API_BASE}/export/conversations?format=${format}`, {
      credentials: 'include',
    });
    if (!response.ok) throw await toApiError(response);
    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition') || '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    const filename = match?.[1] || `alexa-conversations.${format === 'json' ? 'json' : 'md'}`;
    downloadBlob(blob, filename);
  },
};

export function documentFileUrl(document: Pick<DocumentRecord, 'file_url'>): string {
  return document.file_url;
}

export function sourceLink(source: Source): string | null {
  return source.source_url || null;
}
