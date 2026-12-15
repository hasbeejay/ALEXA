import { FileText, Loader2, ShieldCheck, UploadCloud, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../../services/api';
import type { KnowledgeCollection, KnowledgeIngestResult } from '../../types';
import { cn, formatBytes } from '../../lib/utils';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { useUIStore } from '../../store/uiStore';

const ACCEPTED = ['.pdf', '.docx', '.xlsx', '.txt', '.md', '.html'];
const ALLOWED = ['pdf', 'docx', 'xlsx', 'txt', 'md', 'html'];

export function UploadKnowledgeDialog({
  open,
  collections,
  defaultCategory,
  onClose,
  onUploaded,
}: {
  open: boolean;
  collections: KnowledgeCollection[];
  defaultCategory?: string;
  onClose: () => void;
  onUploaded: (results: KnowledgeIngestResult[]) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [category, setCategory] = useState(defaultCategory || collections[0]?.slug || '');
  const [title, setTitle] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [campus, setCampus] = useState('');
  const [version, setVersion] = useState('');
  const [authority, setAuthority] = useState('');
  const [autoIndex, setAutoIndex] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pushToast = useUIStore((state) => state.pushToast);

  useEffect(() => {
    if (open) {
      setFiles([]);
      setCategory(defaultCategory || collections[0]?.slug || '');
      setTitle('');
      setSourceUrl('');
      setCampus('');
      setVersion('');
      setAuthority('');
      setAutoIndex(true);
      setProgress(0);
      setUploading(false);
      setError(null);
      setDragging(false);
    }
  }, [open, defaultCategory, collections]);

  const addFiles = (incoming: FileList | File[] | null) => {
    if (!incoming) return;
    const next: File[] = [];
    for (const file of Array.from(incoming)) {
      const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!ALLOWED.includes(extension)) {
        setError(`“${file.name}” is not a supported type. Use PDF, DOCX, XLSX, TXT, Markdown or HTML.`);
        continue;
      }
      if (file.size > 25 * 1024 * 1024) {
        setError(`“${file.name}” is larger than the 25 MB limit.`);
        continue;
      }
      next.push(file);
    }
    if (!next.length) return;
    setError(null);
    setFiles((current) => [...current, ...next].slice(0, 10));
  };

  const submit = async () => {
    if (!files.length || !category || uploading) return;
    setUploading(true);
    setError(null);
    setProgress(0);
    try {
      const results = await api.uploadKnowledgeDocuments(
        files,
        {
          category,
          title: files.length === 1 ? title.trim() || undefined : undefined,
          source_url: sourceUrl.trim() || undefined,
          campus: campus.trim() || undefined,
          version: version.trim() || undefined,
          source_authority: authority.trim() || undefined,
          auto_index: autoIndex,
        },
        setProgress,
      );
      const indexed = results.filter((item) => item.status === 'indexed').length;
      pushToast({
        type: indexed === results.length ? 'success' : 'info',
        title: indexed ? `${indexed} document${indexed === 1 ? '' : 's'} indexed` : 'Documents uploaded',
        message:
          indexed === results.length
            ? 'The knowledge library is now searchable.'
            : 'Some documents need indexing before they can be searched.',
      });
      onUploaded(results);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add to the knowledge library"
      description="Upload official or authorised source material. ALEXA only answers from documents that have been added here."
      icon={<ShieldCheck className="h-5 w-5" />}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={uploading}>
            Cancel
          </Button>
          <Button
            onClick={() => void submit()}
            loading={uploading}
            disabled={!files.length || !category}
          >
            {uploading ? `Uploading ${progress}%` : autoIndex ? 'Upload & index' : 'Upload files'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click();
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            addFiles(event.dataTransfer.files);
          }}
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-5 py-7 text-center transition-colors',
            dragging
              ? 'border-denim bg-denim/10 dark:border-glacier dark:bg-glacier/10'
              : 'border-[color:var(--glass-line)] bg-white/25 hover:border-denim/40 hover:bg-denim/5 dark:bg-white/[0.03] dark:hover:border-glacier/40',
          )}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPTED.join(',')}
            className="hidden"
            onChange={(event) => addFiles(event.target.files)}
          />
          <span className="icon-tile mb-3 h-11 w-11 rounded-2xl">
            <UploadCloud className="h-5 w-5" />
          </span>
          <p className="text-sm font-semibold">Drop source files here, or browse</p>
          <p className="mt-1 text-xs text-ink-faint">
            PDF, DOCX, XLSX, TXT, Markdown or HTML · up to 10 files · 25 MB each
          </p>
        </div>

        {files.length ? (
          <div className="space-y-1.5">
            {files.map((file, index) => (
              <div
                key={`${file.name}-${index}`}
                className="flex items-center gap-2.5 rounded-xl border border-[color:var(--glass-line)] bg-white/30 px-3 py-2 dark:bg-white/[0.03]"
              >
                <FileText className="h-4 w-4 shrink-0 text-denim dark:text-glacier" />
                <span className="min-w-0 flex-1 truncate text-xs font-medium">{file.name}</span>
                <span className="shrink-0 text-[10px] text-ink-faint">{formatBytes(file.size)}</span>
                <button
                  type="button"
                  onClick={() => setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  className="rounded p-0.5 text-ink-faint hover:text-ink"
                  aria-label={`Remove ${file.name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {uploading ? (
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" />
                Uploading and indexing…
              </span>
              <span>{progress}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-denim/10 dark:bg-glacier/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-denim to-glacier transition-[width] duration-300"
                style={{ width: `${Math.max(progress, 6)}%` }}
              />
            </div>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              Collection <span className="text-[#b93a3a]">*</span>
            </span>
            <select value={category} onChange={(event) => setCategory(event.target.value)} className="field">
              <option value="">Choose a collection…</option>
              {collections.map((collection) => (
                <option key={collection.slug} value={collection.slug}>
                  {collection.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              Document title {files.length !== 1 ? '(optional, used only for single files)' : ''}
            </span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="field"
              placeholder="e.g. Undergraduate Handbook 2025–26"
              maxLength={255}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              Issuing authority
            </span>
            <input
              value={authority}
              onChange={(event) => setAuthority(event.target.value)}
              className="field"
              placeholder="e.g. Office of the Registrar"
              maxLength={160}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              Version / year
            </span>
            <input
              value={version}
              onChange={(event) => setVersion(event.target.value)}
              className="field"
              placeholder="e.g. 2025-26"
              maxLength={40}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              Campus
            </span>
            <input
              value={campus}
              onChange={(event) => setCampus(event.target.value)}
              className="field"
              placeholder="Optional"
              maxLength={120}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              Official source URL
            </span>
            <input
              value={sourceUrl}
              onChange={(event) => setSourceUrl(event.target.value)}
              className="field"
              placeholder="https://…"
              maxLength={1000}
            />
          </label>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[color:var(--glass-line)] bg-white/25 px-3 py-2.5 dark:bg-white/[0.03]">
          <input
            type="checkbox"
            checked={autoIndex}
            onChange={(event) => setAutoIndex(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#5375A4]"
          />
          <span>
            <span className="block text-xs font-semibold">Index immediately for search and chat</span>
            <span className="mt-0.5 block text-[10.5px] leading-relaxed text-ink-faint">
              Extracts text, splits it into chunks and creates embeddings. You can also index later.
            </span>
          </span>
        </label>

        {error ? (
          <p className="rounded-xl border border-[#b93a3a]/20 bg-[#b93a3a]/[0.06] px-3 py-2 text-xs leading-relaxed text-[#8f3a3a] dark:text-[#ffb1b1]">
            {error}
          </p>
        ) : null}

        <p className="rounded-xl border border-peach/60 bg-peach/20 px-3 py-2 text-[10.5px] leading-relaxed text-[#7d4638] dark:border-peach/15 dark:bg-peach/[0.07] dark:text-peach">
          Only upload documents the university has authorised for this workspace. Adding a file does not make it
          official policy; ALEXA will cite the source and abstain when the library does not contain an answer.
        </p>
      </div>
    </Modal>
  );
}
