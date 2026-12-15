export type AvatarId = 'female' | 'male';
export type ThemeMode = 'light' | 'dark' | 'system';
export type AnimationIntensity = 'full' | 'subtle' | 'off';
export type GlassTransparency = 'low' | 'medium' | 'high';
export type AssistantState = 'idle' | 'listening' | 'thinking' | 'responding' | 'error';
export type ChatStatus = 'idle' | 'loading' | 'streaming' | 'error';

export interface User {
  id: string;
  username: string;
  email: string;
  display_name: string;
  role: 'student' | 'administrator' | string;
  created_at: string;
}

export interface AuthSession {
  authenticated: boolean;
  auth_required: boolean;
  user: User | null;
}

export interface Preferences {
  id: string;
  selected_avatar: AvatarId;
  theme: ThemeMode;
  animation_intensity: AnimationIntensity;
  glass_transparency: GlassTransparency;
  assistant_name: string;
  greeting_style: 'auto' | 'friendly' | 'minimal';
  response_style: 'concise' | 'balanced' | 'detailed';
  show_sources: boolean;
  auto_title_conversations: boolean;
  text_scale: 'small' | 'default' | 'large';
  prompt_strategy: 'zero_shot' | 'few_shot' | 'instruction';
  answer_language: 'auto' | 'english' | 'urdu';
  updated_at: string;
}

export type PreferencesUpdate = Partial<
  Pick<
    Preferences,
    | 'selected_avatar'
    | 'theme'
    | 'animation_intensity'
    | 'glass_transparency'
    | 'assistant_name'
    | 'greeting_style'
    | 'response_style'
    | 'show_sources'
    | 'auto_title_conversations'
    | 'text_scale'
    | 'prompt_strategy'
    | 'answer_language'
  >
>;

export interface Conversation {
  id: string;
  title: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message_preview: string | null;
}

export interface Source {
  chunk_id: string;
  document_id: string;
  document_title: string;
  category: string;
  page_number: number | null;
  source_url: string | null;
  version: string | null;
  source_authority: string | null;
  excerpt: string;
  score: number;
}

export interface MessageMeta {
  sources?: Source[];
  mode?: 'demo' | 'live';
  provider?: string | null;
  model?: string | null;
  demo?: boolean;
  error?: string;
  partial?: boolean;
  stopped?: boolean;
  feedback?: 'helpful' | 'not_helpful';
  saved?: boolean;
  attachment_ids?: string[];
  attachment_names?: string[];
  category_filter?: string | null;
  regenerated?: boolean;
  [key: string]: unknown;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
  meta: MessageMeta;
}

export interface ChatStreamMeta {
  conversation: Conversation;
  user_message: Message;
  mode: 'demo' | 'live';
  provider: string;
  model: string | null;
  sources: Source[];
  regenerated?: boolean;
}

export interface ChatStreamDone {
  conversation: Conversation;
  message: Message;
}

export interface DocumentRecord {
  id: string;
  original_filename: string;
  file_type: 'pdf' | 'docx' | 'txt' | 'md' | string;
  file_size: number;
  document_category: string;
  folder: string | null;
  processing_status: 'pending' | 'processing' | 'ready' | 'failed' | string;
  processing_error: string | null;
  page_count: number;
  created_at: string;
  updated_at: string;
  file_url: string;
  download_url: string;
}

export interface DocumentPreview {
  id: string;
  kind: 'pdf' | 'text';
  file_type: string;
  file_url: string;
  page_count: number;
  content: string | null;
  truncated: boolean;
  metadata: Record<string, unknown>;
}

export interface KnowledgeCollection {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  is_seeded: boolean;
  document_count: number;
  indexed_count: number;
  chunk_count: number;
  last_indexed_at: string | null;
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  category: string;
  category_name: string;
  source_url: string | null;
  campus: string | null;
  version: string | null;
  source_authority: string;
  indexing_status: 'not_indexed' | 'indexing' | 'indexed' | 'failed' | string;
  indexing_error: string | null;
  file_type: string;
  file_size: number;
  page_count: number;
  chunk_count: number;
  created_at: string;
  updated_at: string;
  last_indexed_at: string | null;
}

export interface KnowledgeIngestResult {
  document: KnowledgeDocument;
  chunk_count: number;
  status: string;
  message: string;
}

export interface KnowledgeOverview {
  collections: number;
  documents: number;
  indexed_documents: number;
  chunks: number;
  pages_indexed: number;
  pages_required: number;
  meets_page_requirement: boolean;
  last_indexed_at: string | null;
  embedding_provider: string;
  embedding_model: string | null;
  vector_store: string;
  llm: ProviderStatus;
}

export interface KnowledgeSearchResponse {
  query: string;
  results: Source[];
  minimum_relevance: number;
  vector_store: string;
  embedding_provider: string;
  abstained: boolean;
}

export interface ProviderStatus {
  configured: boolean;
  provider: string;
  model: string | null;
  mode: 'connected' | 'unconfigured';
  message: string;
}

export interface Health {
  status: 'ok' | 'degraded' | string;
  app: string;
  version: string;
  environment: string;
  database: string;
  storage_writable: boolean;
  llm: ProviderStatus;
  embeddings: {
    provider: string;
    model: string | null;
    dimensions: number | null;
    configured: boolean;
    message: string;
  };
  vector_store: string;
  counts: Record<string, number>;
}

export interface Stats {
  conversations: number;
  messages: number;
  documents: number;
  knowledge_documents: number;
  knowledge_chunks: number;
  saved_items: number;
  storage_bytes: number;
}

export interface SavedItem {
  id: string;
  message_id: string;
  conversation_id: string;
  note: string | null;
  created_at: string;
  conversation_title: string;
  message: Message | null;
}

export interface Toast {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export interface KnowledgeUploadMetadata {
  category: string;
  title?: string;
  source_url?: string;
  campus?: string;
  version?: string;
  source_authority?: string;
  auto_index?: boolean;
}
