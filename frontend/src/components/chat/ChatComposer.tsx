import {
  AlertCircle,
  BookOpen,
  Check,
  FileText,
  Loader2,
  Paperclip,
  SendHorizontal,
  Square,
  UploadCloud,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import type { DocumentRecord, KnowledgeCollection } from '../../types';
import { cn, formatBytes } from '../../lib/utils';
import { Button } from '../ui/Button';

const ACCEPTED_FILES = '.pdf,.docx,.txt,.md,.markdown';
const MAX_UPLOAD_MB = 25;
const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'txt', 'md', 'markdown'];
const MAX_ATTACHMENTS = 5;

export interface ComposerSendOptions {
  attachmentIds: string[];
  category: string | null;
}

interface ChatComposerProps {
  onSend: (text: string, options: ComposerSendOptions) => void | Promise<void>;
  onStop?: () => void;
  streaming?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  compact?: boolean;
  value?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
}

export function ChatComposer({
  onSend,
  onStop,
  streaming = false,
  placeholder = 'Ask ALEXA about your courses, documents or university life…',
  autoFocus = false,
  className,
  compact = false,
  value: controlledValue,
  onValueChange,
  disabled = false,
}: ChatComposerProps) {
  const [internalValue, setInternalValue] = useState('');
  const value = controlledValue ?? internalValue;
  const setValue = (next: string) => {
    if (controlledValue === undefined) setInternalValue(next);
    onValueChange?.(next);
  };

  const [contextOpen, setContextOpen] = useState(false);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [collections, setCollections] = useState<KnowledgeCollection[]>([]);
  const [loadingContext, setLoadingContext] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [category, setCategory] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const contextRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedRef = useRef<string[]>(selectedIds);

  useEffect(() => {
    selectedRef.current = selectedIds;
  }, [selectedIds]);

  const submit = () => {
    const text = value.trim();
    if (!text || streaming || disabled) return;
    const attachmentIds = selectedIds;
    setValue('');
    setSelectedIds([]);
    setCategory('');
    setContextOpen(false);
    void onSend(text, {
      attachmentIds,
      category: category || null,
    });
    window.setTimeout(() => textareaRef.current?.focus(), 30);
  };

  const selectedDocuments = documents.filter((item) => selectedIds.includes(item.id));
  const categoryName = collections.find((item) => item.slug === category)?.name;
  const atAttachmentLimit = selectedIds.length >= MAX_ATTACHMENTS;

  useEffect(() => {
    if (autoFocus) {
      window.setTimeout(() => textareaRef.current?.focus(), 120);
    }
  }, [autoFocus]);

  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.min(node.scrollHeight, compact ? 150 : 210)}px`;
  }, [value, compact]);

  useEffect(() => {
    if (!contextOpen) return;
    const onClick = (event: MouseEvent) => {
      if (contextRef.current?.contains(event.target as Node)) return;
      setContextOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextOpen(false);
    };
    window.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextOpen]);

  useEffect(() => {
    if (!contextOpen) return;
    let cancelled = false;
    setLoadingContext(true);
    setContextError(null);
    setUploadError(null);
    setUploadNotice(null);
    void Promise.all([
      api.listDocuments({ sort: 'newest' }),
      api.listCollections(),
    ])
      .then(([documentList, collectionList]) => {
        if (cancelled) return;
        const ready = documentList.filter((item) => item.processing_status === 'ready');
        setDocuments(ready);
        setCollections(collectionList);
        // Drop selections whose documents disappeared or are no longer ready.
        setSelectedIds((current) => current.filter((id) => ready.some((item) => item.id === id)));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setContextError(
          error instanceof Error ? error.message : 'Could not load your documents. Please try again.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingContext(false);
      });
    return () => {
      cancelled = true;
    };
  }, [contextOpen, reloadKey]);

  const toggleDocument = (id: string) => {
    setUploadNotice(null);
    setSelectedIds((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_ATTACHMENTS) return current;
      return [...current, id];
    });
  };

  const uploadFile = async (file: File | null) => {
    if (!file || uploading) return;
    setUploadError(null);
    setUploadNotice(null);

    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      setUploadError('That file type is not supported. Use PDF, DOCX, TXT or Markdown.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size === 0) {
      setUploadError('That file is empty. Choose a file with some content.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setUploadError(`That file is larger than the ${MAX_UPLOAD_MB} MB limit.`);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    try {
      const document = await api.uploadDocument(file, { onProgress: setUploadProgress });
      setDocuments((current) => [document, ...current.filter((item) => item.id !== document.id)]);
      if (document.processing_status === 'failed') {
        setUploadError(
          document.processing_error
            ? `The file uploaded but could not be read: ${document.processing_error}`
            : 'The file uploaded but could not be read. Try another format.',
        );
      } else if (document.processing_status !== 'ready') {
        setUploadNotice(
          `“${document.original_filename}” was saved to Documents and is still processing. Reopen this panel in a moment to attach it.`,
        );
        window.setTimeout(() => setReloadKey((key) => key + 1), 3000);
      } else if (selectedRef.current.length >= MAX_ATTACHMENTS) {
        setUploadNotice(
          `“${document.original_filename}” was saved to Documents. Remove an attachment to add it here.`,
        );
      } else {
        setSelectedIds((current) =>
          current.includes(document.id) || current.length >= MAX_ATTACHMENTS
            ? current
            : [...current, document.id],
        );
        setUploadNotice(`“${document.original_filename}” is ready and attached to your message.`);
      }
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'The upload failed. Please try again.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className={cn('w-full', className)}>
      <div
        className={cn(
          'glass-strong rounded-[1.6rem] p-2 transition-shadow focus-within:shadow-[0_24px_70px_-24px_rgba(36,58,100,0.42)]',
          compact && 'rounded-[1.35rem]',
        )}
      >
        {selectedDocuments.length || categoryName ? (
          <div className="flex flex-wrap items-center gap-1.5 px-2 pb-1.5 pt-1">
            {selectedDocuments.map((document) => (
              <span
                key={document.id}
                className="inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border border-denim/15 bg-denim/8 py-1 pl-2 pr-1 text-[11px] font-medium text-ink-soft dark:border-glacier/15 dark:bg-glacier/8"
              >
                <FileText className="h-3 w-3 shrink-0 text-denim dark:text-glacier" />
                <span className="truncate">{document.original_filename}</span>
                <button
                  type="button"
                  onClick={() => toggleDocument(document.id)}
                  className="rounded p-0.5 hover:bg-denim/15 dark:hover:bg-glacier/15"
                  aria-label={`Remove ${document.original_filename}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            {categoryName ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-peach/60 bg-peach/35 py-1 pl-2 pr-1 text-[11px] font-medium text-[#8a4a38] dark:border-peach/20 dark:bg-peach/10 dark:text-peach">
                <BookOpen className="h-3 w-3 shrink-0" />
                <span className="max-w-[180px] truncate">{categoryName}</span>
                <button
                  type="button"
                  onClick={() => setCategory('')}
                  className="rounded p-0.5 hover:bg-peach/30"
                  aria-label="Clear knowledge collection filter"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-end gap-1.5">
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            maxLength={12000}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={placeholder}
            disabled={disabled}
            aria-label="Message ALEXA"
            className="scroll-slim max-h-[210px] min-h-[44px] flex-1 resize-none bg-transparent px-2.5 py-2.5 text-[0.925rem] leading-relaxed text-ink outline-none placeholder:text-ink-faint disabled:opacity-60"
          />

          <div className="relative flex items-center gap-1 pb-0.5" ref={contextRef}>
            <button
              type="button"
              onClick={() => setContextOpen((open) => !open)}
              className={cn(
                'btn btn-ghost btn-icon btn-sm relative',
                (selectedDocuments.length || categoryName) &&
                  'bg-denim/12 text-denim dark:bg-glacier/12 dark:text-glacier',
              )}
              aria-label="Attach documents or filter the knowledge library"
              aria-expanded={contextOpen}
              aria-haspopup="dialog"
              title="Attach documents"
            >
              <Paperclip className="h-[17px] w-[17px]" />
              {selectedIds.length ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-denim px-0.5 text-[8.5px] font-bold leading-none text-white dark:bg-glacier dark:text-navy">
                  {selectedIds.length}
                </span>
              ) : null}
            </button>
            {contextOpen ? (
              <div
                role="dialog"
                aria-label="Attach documents"
                className="glass-strong animate-slide-up absolute bottom-full right-[-3rem] z-40 mb-2 flex max-h-[min(76vh,560px)] w-[min(92vw,370px)] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-2xl"
              >
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[color:var(--glass-line)] px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">Attach documents</p>
                    <p className="text-[10px] text-ink-faint">
                      {selectedIds.length}/{MAX_ATTACHMENTS} selected · PDF, DOCX, TXT or MD
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading}
                      className="btn btn-soft btn-sm gap-1.5 !px-2.5 !text-[10.5px]"
                      aria-label="Upload a new document"
                      title="Upload a new document"
                    >
                      {uploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UploadCloud className="h-3.5 w-3.5" />
                      )}
                      {uploading ? `${uploadProgress}%` : 'Upload'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setContextOpen(false)}
                      className="btn btn-ghost btn-icon btn-sm h-7 w-7"
                      aria-label="Close context picker"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_FILES}
                  tabIndex={-1}
                  className="sr-only"
                  onChange={(event) => void uploadFile(event.target.files?.[0] ?? null)}
                />

                {uploading ? (
                  <div className="shrink-0 border-b border-[color:var(--glass-line)] px-3.5 py-2" aria-live="polite">
                    <div className="flex items-center justify-between text-[10px] font-medium text-ink-soft">
                      <span>{uploadProgress >= 100 ? 'Processing document…' : 'Uploading document…'}</span>
                      <span className="tabular-nums">{uploadProgress >= 100 ? '…' : `${uploadProgress}%`}</span>
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-denim/10 dark:bg-glacier/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-denim to-glacier transition-[width] duration-200"
                        style={{ width: `${Math.max(4, uploadProgress)}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                {uploadNotice && !uploadError ? (
                  <div
                    className="flex shrink-0 items-start gap-2 border-b border-[color:var(--glass-line)] bg-[#3f8f6f]/[0.07] px-3.5 py-2 text-[10.5px] leading-relaxed text-[#2f6b52] dark:text-[#9fe0c2]"
                    role="status"
                    aria-live="polite"
                  >
                    <Check className="mt-0.5 h-3 w-3 shrink-0" />
                    <span className="min-w-0 flex-1">{uploadNotice}</span>
                    <button
                      type="button"
                      onClick={() => setUploadNotice(null)}
                      className="rounded p-0.5 hover:bg-[#3f8f6f]/10"
                      aria-label="Dismiss upload notice"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ) : null}

                {uploadError ? (
                  <div
                    className="flex shrink-0 items-start gap-2 border-b border-[color:var(--glass-line)] bg-[#b93a3a]/[0.05] px-3.5 py-2 text-[10.5px] leading-relaxed text-[#8f3a3a] dark:text-[#ffb1b1]"
                    role="alert"
                  >
                    <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span className="min-w-0 flex-1">{uploadError}</span>
                    <button
                      type="button"
                      onClick={() => setUploadError(null)}
                      className="rounded p-0.5 hover:bg-[#b93a3a]/10"
                      aria-label="Dismiss upload error"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ) : null}

                <div className="scroll-slim min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
                  {loadingContext ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-soft">
                      <Loader2 className="h-4 w-4 animate-spin" /> Loading your documents…
                    </div>
                  ) : contextError ? (
                    <div className="px-3 py-6 text-center">
                      <AlertCircle className="mx-auto mb-2 h-5 w-5 text-[#b05555] dark:text-[#ffb1b1]" />
                      <p className="text-xs font-medium text-ink-soft">Could not load documents</p>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-ink-faint">{contextError}</p>
                      <Button size="sm" variant="soft" className="mt-3" onClick={() => setReloadKey((key) => key + 1)}>
                        Try again
                      </Button>
                    </div>
                  ) : documents.length === 0 ? (
                    <div className="px-3 py-6 text-center">
                      <FileText className="mx-auto mb-2 h-5 w-5 text-ink-faint" />
                      <p className="text-xs font-medium text-ink-soft">No ready documents yet</p>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-ink-faint">
                        Upload a PDF, DOCX, TXT or Markdown file here and ALEXA can answer questions about it
                        in this conversation.
                      </p>
                      <Button
                        size="sm"
                        variant="soft"
                        className="mt-3"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                      >
                        <UploadCloud className="h-3.5 w-3.5" /> Upload a document
                      </Button>
                    </div>
                  ) : (
                    documents.map((document) => {
                      const selected = selectedIds.includes(document.id);
                      const blocked = atAttachmentLimit && !selected;
                      return (
                        <button
                          key={document.id}
                          type="button"
                          onClick={() => toggleDocument(document.id)}
                          disabled={blocked}
                          aria-pressed={selected}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors',
                            selected ? 'bg-denim/10' : 'hover:bg-denim/8 dark:hover:bg-white/5',
                            blocked && 'cursor-not-allowed opacity-45 hover:bg-transparent dark:hover:bg-transparent',
                          )}
                          title={blocked ? 'Remove one attachment to add another' : document.original_filename}
                        >
                          <span
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border',
                              selected
                                ? 'border-denim bg-denim text-white dark:border-glacier dark:bg-glacier dark:text-navy'
                                : 'border-[color:var(--glass-line)] bg-white/40 text-ink-faint dark:bg-white/5',
                            )}
                          >
                            {selected ? <Check className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[11.5px] font-medium">{document.original_filename}</span>
                            <span className="block text-[10px] uppercase tracking-wide text-ink-faint">
                              {document.file_type} · {formatBytes(document.file_size)}
                            </span>
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
                {collections.length ? (
                  <div className="shrink-0 border-t border-[color:var(--glass-line)] p-2.5">
                    <label className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-faint">
                      <BookOpen className="h-3 w-3" /> Restrict knowledge search
                    </label>
                    <div className="relative">
                      <select
                        value={category}
                        onChange={(event) => setCategory(event.target.value)}
                        className="field !py-2 !pl-2.5 !pr-8 !text-xs"
                        aria-label="Knowledge collection filter"
                      >
                        <option value="">All knowledge collections</option>
                        {collections.map((collection) => (
                          <option key={collection.slug} value={collection.slug}>
                            {collection.name} ({collection.indexed_count})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {streaming ? (
            <Button
              variant="soft"
              size="icon"
              onClick={onStop}
              aria-label="Stop generating"
              className="mb-0.5 h-10 w-10 rounded-xl"
              title="Stop generating"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </Button>
          ) : (
            <Button
              size="icon"
              onClick={submit}
              disabled={!value.trim() || disabled}
              aria-label="Send message"
              className="mb-0.5 h-10 w-10 rounded-xl"
              title="Send message (Enter)"
            >
              <SendHorizontal className="h-[18px] w-[18px]" />
            </Button>
          )}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 px-2 text-[10.5px] text-ink-faint">
        <span className="flex items-center gap-1.5">
          <span className="hidden sm:inline">Enter to send · Shift + Enter for a new line</span>
          <span className="sm:hidden">ALEXA can make mistakes</span>
        </span>
        <span className="flex items-center gap-1 truncate">
          <BookOpen className="h-3 w-3" />
          {categoryName ? `Searching: ${categoryName}` : 'Sources are cited when available'}
        </span>
      </div>
    </div>
  );
}
