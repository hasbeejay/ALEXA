import { BookOpen, ChevronDown, ExternalLink, FileText } from 'lucide-react';
import type { Source } from '../../types';
import { sourceLocationLabel } from '../../lib/utils';

export function SourceList({ sources, compact = false }: { sources: Source[]; compact?: boolean }) {
  if (!sources.length) return null;
  return (
    <details className="group mt-3 rounded-2xl border border-[color:var(--glass-line)] bg-white/28 dark:bg-white/[0.03]">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-ink-soft transition-colors hover:text-ink">
        <BookOpen className="h-3.5 w-3.5 text-denim dark:text-glacier" />
        <span>
          {sources.length} {sources.length === 1 ? 'source' : 'sources'} retrieved
        </span>
        <ChevronDown className="ml-auto h-3.5 w-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-2 px-2.5 pb-2.5">
        {sources.map((source) => (
          <div
            key={source.chunk_id}
            className="rounded-xl border border-[color:var(--glass-line)] bg-white/35 p-3 dark:bg-white/[0.03]"
          >
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-denim/10 text-denim dark:bg-glacier/10 dark:text-glacier">
                <FileText className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="truncate text-xs font-semibold">{source.document_title}</p>
                  <span className="chip !py-0.5 !text-[10px]">{Math.round(source.score * 100)}%</span>
                  {source.version ? (
                    <span className="text-[10px] text-ink-faint">v{source.version}</span>
                  ) : null}
                </div>
                <p className="mt-0.5 text-[10.5px] text-ink-faint">
                  {sourceLocationLabel(source)}
                  {source.source_authority ? ` · ${source.source_authority}` : ''}
                </p>
                {!compact ? (
                  <p className="mt-1.5 line-clamp-3 text-[11.5px] leading-relaxed text-ink-soft">
                    {source.excerpt}
                  </p>
                ) : null}
                {source.source_url ? (
                  <a
                    href={source.source_url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-semibold text-denim hover:underline dark:text-glacier"
                  >
                    Open original <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                ) : null}
              </div>
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
