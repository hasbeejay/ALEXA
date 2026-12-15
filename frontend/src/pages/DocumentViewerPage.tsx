import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ApiError, api } from '../services/api';
import type { DocumentPreview, DocumentRecord } from '../types';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { cn, formatBytes, formatDateTime } from '../lib/utils';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

function PdfReader({ fileUrl, initialPage = 1 }: { fileUrl: string; initialPage?: number }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(initialPage);
  const [zoom, setZoom] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 700 ? 0.72 : 1.15));
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderRef = useRef<RenderTask | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const task = pdfjsLib.getDocument({ url: fileUrl, withCredentials: true });
    task.promise
      .then((document) => {
        if (cancelled) {
          void document.destroy();
          return;
        }
        setPdf(document);
        setPage(Math.min(Math.max(initialPage, 1), document.numPages));
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(
          reason instanceof Error
            ? `The PDF could not be rendered: ${reason.message}`
            : 'The PDF could not be rendered in the browser.',
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
      void task.destroy();
    };
  }, [fileUrl, initialPage]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    setRendering(true);
    renderRef.current?.cancel();
    pdf
      .getPage(page)
      .then((pdfPage) => {
        if (cancelled) return;
        const baseViewport = pdfPage.getViewport({ scale: zoom });
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = pdfPage.getViewport({ scale: zoom * ratio });
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas is unavailable.');
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(baseViewport.width)}px`;
        canvas.style.height = `${Math.floor(baseViewport.height)}px`;
        const task = pdfPage.render({ canvasContext: context, viewport });
        renderRef.current = task;
        return task.promise;
      })
      .then(() => {
        if (!cancelled) setRendering(false);
      })
      .catch((reason: unknown) => {
        if (cancelled || (reason as { name?: string })?.name === 'RenderingCancelledException') return;
        setError(reason instanceof Error ? reason.message : 'This page could not be rendered.');
        setRendering(false);
      });

    return () => {
      cancelled = true;
      renderRef.current?.cancel();
    };
  }, [pdf, page, zoom]);

  if (loading) {
    return (
      <div className="flex min-h-[48vh] flex-col items-center justify-center gap-3">
        <Loader2 className="h-7 w-7 animate-spin text-denim dark:text-glacier" />
        <p className="text-sm text-ink-soft">Opening the PDF…</p>
      </div>
    );
  }

  if (error || !pdf) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <EmptyState
          icon={FileText}
          title="Unable to display this PDF"
          description={error || 'The PDF could not be loaded.'}
          action={
            <a href={fileUrl} target="_blank" rel="noreferrer noopener" className="btn btn-primary">
              <ExternalLink className="h-4 w-4" /> Open PDF in a new tab
            </a>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="glass-soft sticky top-0 z-10 flex flex-wrap items-center gap-1.5 rounded-2xl px-2.5 py-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setPage((value) => Math.max(1, value - 1))}
          disabled={page <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="px-1 text-xs font-medium tabular-nums text-ink-soft">
          Page {page} of {pdf.numPages}
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setPage((value) => Math.min(pdf.numPages, value + 1))}
          disabled={page >= pdf.numPages}
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
        <div className="mx-1 h-5 w-px bg-[color:var(--glass-line)]" />
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setZoom((value) => Math.max(0.5, Number((value - 0.15).toFixed(2))))}
          disabled={zoom <= 0.5}
          aria-label="Zoom out"
        >
          <ZoomOut className="h-4 w-4" />
        </Button>
        <span className="w-10 text-center text-[11px] font-medium tabular-nums text-ink-soft">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setZoom((value) => Math.min(2.5, Number((value + 0.15).toFixed(2))))}
          disabled={zoom >= 2.5}
          aria-label="Zoom in"
        >
          <ZoomIn className="h-4 w-4" />
        </Button>
        {rendering ? (
          <span className="ml-auto inline-flex items-center gap-1.5 pr-1 text-[10px] text-ink-faint">
            <Loader2 className="h-3 w-3 animate-spin" /> Rendering
          </span>
        ) : null}
      </div>
      <div className="pdf-canvas-wrap min-h-[50vh] overflow-x-auto">
        <canvas ref={canvasRef} aria-label={`PDF page ${page} of ${pdf.numPages}`} />
      </div>
    </div>
  );
}

export function DocumentViewerPage() {
  const { documentId = '' } = useParams();
  const navigate = useNavigate();
  const [document, setDocument] = useState<DocumentRecord | null>(null);
  const [preview, setPreview] = useState<DocumentPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPreviewError(null);
    Promise.all([
      api.getDocument(documentId),
      api
        .previewDocument(documentId)
        .then((result) => result)
        .catch((reason: unknown) => {
          if (!cancelled) {
            setPreviewError(
              reason instanceof ApiError ? reason.message : 'A text preview is not available for this file.',
            );
          }
          return null;
        }),
    ])
      .then(([documentRecord, previewResult]) => {
        if (cancelled) return;
        setDocument(documentRecord);
        setPreview(previewResult);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof ApiError ? reason.message : 'This document could not be opened.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [documentId]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-denim dark:text-glacier" />
          <p className="text-sm text-ink-soft">Opening your document…</p>
        </div>
      </div>
    );
  }

  if (error || !document) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <EmptyState
          icon={FileText}
          title="Document unavailable"
          description={error || 'The requested document could not be found in your library.'}
          action={
            <Button onClick={() => navigate('/documents')}>
              <ArrowLeft className="h-4 w-4" /> Back to documents
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-[color:var(--glass-line)] bg-white/18 px-3 py-2.5 backdrop-blur-md dark:bg-white/[0.015] sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center gap-2.5">
          <Button variant="ghost" size="icon" onClick={() => navigate('/documents')} aria-label="Back to documents">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <span className="icon-tile h-9 w-9 rounded-xl">
            <FileText className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-sm font-semibold">{document.original_filename}</h1>
            <p className="truncate text-[10.5px] text-ink-faint">
              {document.file_type.toUpperCase()} · {formatBytes(document.file_size)}
              {document.page_count ? ` · ${document.page_count} pages` : ''}
              {document.folder ? ` · ${document.folder}` : ''}
            </p>
          </div>
          <a
            href={document.download_url}
            className="btn btn-soft btn-sm"
            aria-label={`Download ${document.original_filename}`}
          >
            <Download className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Download</span>
          </a>
          <a
            href={document.file_url}
            target="_blank"
            rel="noreferrer noopener"
            className="btn btn-ghost btn-icon btn-sm"
            aria-label="Open file in a new tab"
            title="Open in new tab"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      <div className="scroll-slim min-h-0 flex-1 overflow-y-auto p-3 sm:p-6">
        <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
          <div className="min-w-0">
            {document.file_type === 'pdf' ? (
              <PdfReader fileUrl={document.file_url} />
            ) : (
              <div className="glass-soft rounded-3xl p-4 sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-denim dark:text-glacier">
                      Extracted text
                    </p>
                    <h2 className="mt-1 font-display text-base font-semibold">Document preview</h2>
                  </div>
                  <span className="chip">{preview?.kind === 'text' ? 'Readable' : 'Preview'}</span>
                </div>
                {previewError ? (
                  <div className="rounded-2xl border border-[#b93a3a]/20 bg-[#b93a3a]/[0.06] px-4 py-3 text-xs leading-relaxed text-[#8f3a3a] dark:text-[#ffb1b1]">
                    {previewError}
                  </div>
                ) : preview?.content ? (
                  <pre className="scroll-slim max-h-[70vh] overflow-auto whitespace-pre-wrap break-words font-sans text-[0.9rem] leading-relaxed text-ink">
                    {preview.content}
                  </pre>
                ) : (
                  <p className="rounded-2xl border border-dashed border-[color:var(--glass-line)] px-4 py-8 text-center text-sm text-ink-soft">
                    No readable text was extracted from this file.
                  </p>
                )}
                {preview?.truncated ? (
                  <p className="mt-4 rounded-xl bg-peach/25 px-3 py-2 text-[11px] text-[#8a4a38] dark:bg-peach/10 dark:text-peach">
                    This preview is truncated. Download the file to read the complete document.
                  </p>
                ) : null}
              </div>
            )}
          </div>

          <aside className="space-y-3">
            <div className="glass-soft rounded-3xl p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">Document details</p>
              <dl className="mt-3 space-y-2.5 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-faint">Type</dt>
                  <dd className="font-medium uppercase">{document.file_type}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-faint">Size</dt>
                  <dd className="font-medium">{formatBytes(document.file_size)}</dd>
                </div>
                {document.page_count ? (
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-faint">Pages</dt>
                    <dd className="font-medium">{document.page_count}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-faint">Category</dt>
                  <dd className="font-medium">{document.document_category}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-faint">Status</dt>
                  <dd className="font-medium capitalize">{document.processing_status}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-faint">Uploaded</dt>
                  <dd className="text-right font-medium">{formatDateTime(document.created_at)}</dd>
                </div>
              </dl>
              {document.folder ? (
                <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-[color:var(--glass-line)] px-2.5 py-2 text-[11px] text-ink-soft">
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{document.folder}</span>
                </div>
              ) : null}
            </div>

            <div className="glass-soft rounded-3xl p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">Use in chat</p>
              <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">
                Start a conversation and use the paperclip button to attach this document as context. ALEXA will
                use its extracted text when answering your question.
              </p>
              <Button
                variant="soft"
                size="sm"
                className="mt-3 w-full"
                onClick={() => navigate('/')}
              >
                <FileText className="h-3.5 w-3.5" /> Start a chat
              </Button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
