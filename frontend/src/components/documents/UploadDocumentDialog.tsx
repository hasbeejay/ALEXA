import { FileText, FolderOpen, Loader2, UploadCloud, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../../services/api';
import type { DocumentRecord } from '../../types';
import { cn, formatBytes } from '../../lib/utils';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { useUIStore } from '../../store/uiStore';

const ACCEPTED = '.pdf,.docx,.txt,.md';
const MAX_SIZE = 25 * 1024 * 1024;

export function UploadDocumentDialog({
  open,
  onClose,
  onUploaded,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded: (document: DocumentRecord) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [folder, setFolder] = useState('');
  const [category, setCategory] = useState('Coursework');
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pushToast = useUIStore((state) => state.pushToast);

  useEffect(() => {
    if (open) {
      setFile(null);
      setFolder('');
      setCategory('Coursework');
      setProgress(0);
      setUploading(false);
      setError(null);
      setDragging(false);
    }
  }, [open]);

  const chooseFile = (next: File | null) => {
    if (!next) return;
    const extension = next.name.split('.').pop()?.toLowerCase();
    if (!extension || !['pdf', 'docx', 'txt', 'md'].includes(extension)) {
      setError('Choose a PDF, DOCX, TXT or Markdown file.');
      return;
    }
    if (next.size > MAX_SIZE) {
      setError(`“${next.name}” is larger than the 25 MB limit.`);
      return;
    }
    setError(null);
    setFile(next);
  };

  const upload = async () => {
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    setProgress(0);
    try {
      const document = await api.uploadDocument(file, {
        folder: folder.trim() || undefined,
        category,
        onProgress: setProgress,
      });
      onUploaded(document);
      pushToast({
        type: 'success',
        title: 'Document uploaded',
        message: `${document.original_filename} is ready to read and use as chat context.`,
      });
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
      title="Upload a document"
      description="Add course notes, papers or handouts. Files are processed locally so you can read them and use them as context in chat."
      icon={<UploadCloud className="h-5 w-5" />}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={uploading}>
            Cancel
          </Button>
          <Button onClick={() => void upload()} loading={uploading} disabled={!file}>
            {uploading ? `Uploading ${progress}%` : 'Upload document'}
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
            chooseFile(event.dataTransfer.files?.[0] ?? null);
          }}
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-5 py-8 text-center transition-colors',
            dragging
              ? 'border-denim bg-denim/10 dark:border-glacier dark:bg-glacier/10'
              : 'border-[color:var(--glass-line)] bg-white/25 hover:border-denim/40 hover:bg-denim/5 dark:bg-white/[0.03] dark:hover:border-glacier/40',
          )}
          aria-label="Choose or drop a document"
        >
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED}
            className="hidden"
            onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
          />
          <span className="icon-tile mb-3 h-12 w-12 rounded-2xl">
            {file ? <FileText className="h-5 w-5" /> : <UploadCloud className="h-5 w-5" />}
          </span>
          {file ? (
            <>
              <p className="max-w-full truncate text-sm font-semibold">{file.name}</p>
              <p className="mt-1 text-xs text-ink-faint">{formatBytes(file.size)} · ready to upload</p>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setFile(null);
                  setProgress(0);
                  if (inputRef.current) inputRef.current.value = '';
                }}
                className="btn btn-ghost btn-sm mt-2"
              >
                <X className="h-3.5 w-3.5" /> Choose another file
              </button>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold">Drop a file here, or click to browse</p>
              <p className="mt-1 text-xs text-ink-faint">PDF, DOCX, TXT or Markdown · up to 25 MB</p>
            </>
          )}
        </div>

        {uploading ? (
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" />
                Processing and extracting text…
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
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              <FolderOpen className="h-3 w-3" /> Folder
            </span>
            <input
              value={folder}
              onChange={(event) => setFolder(event.target.value)}
              className="field"
              placeholder="e.g. Semester 4 / CS-201"
              maxLength={120}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
              Category
            </span>
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="field"
            >
              {['Coursework', 'Personal', 'Notes', 'Research', 'Administration', 'Other'].map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>

        {error ? (
          <p className="rounded-xl border border-[#b93a3a]/20 bg-[#b93a3a]/[0.06] px-3 py-2 text-xs leading-relaxed text-[#8f3a3a] dark:text-[#ffb1b1]">
            {error}
          </p>
        ) : null}

        <p className="text-[10.5px] leading-relaxed text-ink-faint">
          Document text is stored in your ALEXA workspace and only used to support your own chat context.
          Large files may take a few seconds to process.
        </p>
      </div>
    </Modal>
  );
}
