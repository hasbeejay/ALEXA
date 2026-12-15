import {
  Download,
  FileCode2,
  FileText,
  FileType2,
  FolderOpen,
  FolderPen,
  FolderX,
  Grid2X2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, api } from '../services/api';
import type { DocumentRecord } from '../types';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Menu } from '../components/ui/Menu';
import { PageHeader } from '../components/ui/PageHeader';
import { PromptDialog } from '../components/ui/PromptDialog';
import { UploadDocumentDialog } from '../components/documents/UploadDocumentDialog';
import { useSystemStore } from '../store/systemStore';
import { useUIStore } from '../store/uiStore';
import { cn, formatBytes, formatDate } from '../lib/utils';

const typeStyles: Record<string, { tile: string; label: string; icon: typeof FileText }> = {
  pdf: { tile: 'bg-peach/55 text-[#8a4a38] dark:bg-peach/15 dark:text-peach', label: 'PDF', icon: FileText },
  docx: { tile: 'bg-denim/15 text-denim dark:bg-glacier/10 dark:text-glacier', label: 'DOCX', icon: FileType2 },
  txt: { tile: 'bg-periwinkle/35 text-navy dark:bg-periwinkle/10 dark:text-periwinkle', label: 'TXT', icon: FileText },
  md: { tile: 'bg-glacier/50 text-navy dark:bg-glacier/10 dark:text-glacier', label: 'MD', icon: FileCode2 },
};

function fileMeta(type: string) {
  return typeStyles[type] ?? typeStyles.txt;
}

const statusStyles: Record<string, string> = {
  ready: 'chip-success',
  processing: 'chip',
  pending: 'chip',
  failed: 'chip-danger',
};

export function DocumentsPage() {
  const navigate = useNavigate();
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [folder, setFolder] = useState('all');
  const [sort, setSort] = useState('newest');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<DocumentRecord | null>(null);
  const [folderTarget, setFolderTarget] = useState<DocumentRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const requestId = useRef(0);
  const pushToast = useUIStore((state) => state.pushToast);
  const refreshStats = useSystemStore((state) => state.refreshStats);

  const load = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    try {
      const [list, folderList] = await Promise.all([
        api.listDocuments({
          q: query.trim() || undefined,
          file_type: type !== 'all' ? type : undefined,
          folder: folder !== 'all' ? folder : undefined,
          sort,
        }),
        api.listFolders(),
      ]);
      if (current === requestId.current) {
        setDocuments(list);
        setFolders(folderList);
        setError(null);
      }
    } catch (err) {
      if (current === requestId.current) {
        setError(err instanceof ApiError ? err.message : 'Could not load your documents.');
      }
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [query, type, folder, sort]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, query, refreshKey]);

  const refresh = () => {
    setRefreshKey((value) => value + 1);
    void refreshStats();
  };

  const updateDocument = async (
    document: DocumentRecord,
    payload: { original_filename?: string; folder?: string | null },
  ) => {
    const updated = await api.updateDocument(document.id, payload);
    setDocuments((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    setFolders((current) => Array.from(new Set([...current, ...(updated.folder ? [updated.folder] : [])])).sort());
    pushToast({ type: 'success', title: 'Document updated' });
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteDocument(deleteTarget.id);
      setDocuments((current) => current.filter((item) => item.id !== deleteTarget.id));
      pushToast({ type: 'success', title: 'Document deleted' });
      void refreshStats();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Delete failed',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusy(false);
      setDeleteTarget(null);
    }
  };

  const hasFilters = Boolean(query || type !== 'all' || folder !== 'all');
  const totalBytes = documents.reduce((sum, document) => sum + document.file_size, 0);

  return (
    <div className="page-enter mx-auto w-full max-w-6xl px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Personal library"
        title="Documents"
        description="Upload and read your course material. Any ready document can be attached as context in a conversation."
        icon={FileText}
        actions={
          <Button onClick={() => setUploadOpen(true)}>
            <UploadCloud className="h-4 w-4" /> Upload document
          </Button>
        }
      />

      <div className="glass-soft mt-6 rounded-2xl p-2.5">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search your documents…"
              className="field !border-transparent !bg-white/35 !py-2 !pl-9 dark:!bg-white/[0.04]"
              aria-label="Search documents"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-faint hover:text-ink"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={type}
              onChange={(event) => setType(event.target.value)}
              className="field !w-auto !py-2 !text-xs"
              aria-label="Filter by file type"
            >
              <option value="all">All types</option>
              <option value="pdf">PDF</option>
              <option value="docx">DOCX</option>
              <option value="txt">TXT</option>
              <option value="md">Markdown</option>
            </select>
            <select
              value={folder}
              onChange={(event) => setFolder(event.target.value)}
              className="field !w-auto !py-2 !text-xs"
              aria-label="Filter by folder"
            >
              <option value="all">All folders</option>
              <option value="__none__">No folder</option>
              {folders.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="field !w-auto !py-2 !text-xs"
              aria-label="Sort documents"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Name A–Z</option>
              <option value="size">Largest first</option>
            </select>
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between px-1 text-[11px] text-ink-faint">
        <span>
          {loading ? 'Loading…' : `${documents.length} ${documents.length === 1 ? 'document' : 'documents'}`}
          {documents.length ? ` · ${formatBytes(totalBytes)}` : ''}
        </span>
        {hasFilters ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setType('all');
              setFolder('all');
            }}
            className="font-medium text-denim hover:underline dark:text-glacier"
          >
            Clear filters
          </button>
        ) : null}
      </div>

      <div className="mt-3">
        {loading && documents.length === 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <div key={item} className="glass-soft rounded-3xl p-4">
                <div className="skeleton mb-3 h-11 w-11 rounded-xl" />
                <div className="skeleton mb-2 h-3 w-3/4" />
                <div className="skeleton h-2.5 w-1/2" />
                <div className="mt-5 flex gap-2">
                  <div className="skeleton h-8 flex-1 rounded-xl" />
                  <div className="skeleton h-8 w-8 rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={FileText}
            title="Your documents could not be loaded"
            description={error}
            action={<Button onClick={() => void load()}>Try again</Button>}
          />
        ) : documents.length === 0 ? (
          <EmptyState
            icon={UploadCloud}
            title={hasFilters ? 'No documents match those filters' : 'Your personal library is empty'}
            description={
              hasFilters
                ? 'Try a different search phrase, file type or folder to find what you need.'
                : 'Upload lecture notes, past papers or reading material. ALEXA can extract the text, let you read it in-app, and use it as context when you chat.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="soft"
                  onClick={() => {
                    setQuery('');
                    setType('all');
                    setFolder('all');
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <Button onClick={() => setUploadOpen(true)}>
                  <Plus className="h-4 w-4" /> Upload your first document
                </Button>
              )
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {documents.map((document) => {
              const meta = fileMeta(document.file_type);
              const Icon = meta.icon;
              return (
                <article
                  key={document.id}
                  className="glass-soft glass-hover group flex flex-col rounded-3xl p-4"
                >
                  <div className="flex items-start gap-3">
                    <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', meta.tile)}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => navigate(`/documents/${document.id}`)}
                        className="block max-w-full truncate text-left text-[13px] font-semibold leading-snug text-ink hover:underline"
                        title={document.original_filename}
                      >
                        {document.original_filename}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-ink-faint">
                        <span className="uppercase tracking-wide">{meta.label}</span>
                        <span aria-hidden>·</span>
                        <span>{formatBytes(document.file_size)}</span>
                        {document.page_count ? (
                          <>
                            <span aria-hidden>·</span>
                            <span>{document.page_count} pages</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <Menu
                      size="sm"
                      label={`Actions for ${document.original_filename}`}
                      trigger={<MoreHorizontal className="h-4 w-4" />}
                      items={[
                        {
                          label: 'Open in reader',
                          icon: FileText,
                          onClick: () => navigate(`/documents/${document.id}`),
                        },
                        {
                          label: 'Rename',
                          icon: Pencil,
                          onClick: () => setRenameTarget(document),
                        },
                        {
                          label: 'Move to folder',
                          icon: FolderPen,
                          onClick: () => setFolderTarget(document),
                        },
                        ...(document.folder
                          ? [
                              {
                                label: 'Remove from folder',
                                icon: FolderX,
                                onClick: () => {
                                  void updateDocument(document, { folder: null }).catch((err) =>
                                    pushToast({
                                      type: 'error',
                                      title: 'Could not move document',
                                      message: err instanceof ApiError ? err.message : 'Please try again.',
                                    }),
                                  );
                                },
                              },
                            ]
                          : []),
                        {
                          label: 'Download',
                          icon: Download,
                          onClick: () => {
                            window.location.href = document.download_url;
                          },
                        },
                        {
                          label: 'Delete',
                          icon: Trash2,
                          danger: true,
                          separatorBefore: true,
                          onClick: () => setDeleteTarget(document),
                        },
                      ]}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className={cn('chip capitalize', statusStyles[document.processing_status] ?? 'chip')}>
                      {document.processing_status}
                    </span>
                    <span className="chip">{document.document_category}</span>
                    {document.folder ? (
                      <span className="inline-flex min-w-0 items-center gap-1 rounded-full border border-[color:var(--glass-line)] px-2 py-0.5 text-[10px] text-ink-faint">
                        <FolderOpen className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">{document.folder}</span>
                      </span>
                    ) : null}
                  </div>

                  {document.processing_status === 'failed' && document.processing_error ? (
                    <p className="mt-2 line-clamp-2 text-[10.5px] leading-relaxed text-[#a43b3b] dark:text-[#ffb1b1]">
                      {document.processing_error}
                    </p>
                  ) : null}

                  <div className="mt-auto flex items-center gap-1.5 pt-4">
                    <Button
                      size="sm"
                      variant="soft"
                      className="flex-1"
                      onClick={() => navigate(`/documents/${document.id}`)}
                    >
                      <Grid2X2 className="h-3.5 w-3.5" /> Read
                    </Button>
                    <a
                      href={document.download_url}
                      className="btn btn-ghost btn-icon btn-sm"
                      aria-label={`Download ${document.original_filename}`}
                      title="Download"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                    <span className="ml-auto text-[9.5px] text-ink-faint">{formatDate(document.created_at)}</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <UploadDocumentDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => refresh()}
      />

      <PromptDialog
        open={renameTarget !== null}
        title="Rename document"
        label="Display name"
        initialValue={renameTarget?.original_filename ?? ''}
        confirmLabel="Save name"
        maxLength={180}
        busy={busy}
        onClose={() => setRenameTarget(null)}
        onSubmit={async (value) => {
          if (!renameTarget) return;
          setBusy(true);
          try {
            await updateDocument(renameTarget, { original_filename: value });
            setRenameTarget(null);
          } catch (err) {
            pushToast({
              type: 'error',
              title: 'Rename failed',
              message: err instanceof ApiError ? err.message : 'Please try again.',
            });
          } finally {
            setBusy(false);
          }
        }}
      />
      <PromptDialog
        open={folderTarget !== null}
        title="Move to folder"
        description="Folders are just a simple way to keep your personal library organised."
        label="Folder name"
        initialValue={folderTarget?.folder ?? ''}
        placeholder="e.g. Semester 4 / CS-201"
        confirmLabel="Move document"
        maxLength={120}
        busy={busy}
        onClose={() => setFolderTarget(null)}
        onSubmit={async (value) => {
          if (!folderTarget) return;
          setBusy(true);
          try {
            await updateDocument(folderTarget, { folder: value });
            setFolderTarget(null);
          } catch (err) {
            pushToast({
              type: 'error',
              title: 'Could not move document',
              message: err instanceof ApiError ? err.message : 'Please try again.',
            });
          } finally {
            setBusy(false);
          }
        }}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this document?"
        description={`“${deleteTarget?.original_filename ?? ''}” will be removed from your library and any future chats will no longer be able to use it as context.`}
        confirmLabel="Delete document"
        busy={busy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
