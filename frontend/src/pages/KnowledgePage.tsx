import {
  Award,
  BookOpen,
  Building2,
  ClipboardCheck,
  Database,
  ExternalLink,
  FileText,
  GraduationCap,
  Info,
  Layers,
  Library,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  Trash2,
  UploadCloud,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, api } from '../services/api';
import type {
  KnowledgeCollection,
  KnowledgeDocument,
  KnowledgeOverview,
  KnowledgeSearchResponse,
} from '../types';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { Menu } from '../components/ui/Menu';
import { PageHeader } from '../components/ui/PageHeader';
import { CollectionDialog } from '../components/knowledge/CollectionDialog';
import { UploadKnowledgeDialog } from '../components/knowledge/UploadKnowledgeDialog';
import { SourceList } from '../components/chat/SourceList';
import { useSystemStore } from '../store/systemStore';
import { useUIStore } from '../store/uiStore';
import { cn, formatBytes, formatDate, formatRelative } from '../lib/utils';

const iconMap: Record<string, typeof Library> = {
  library: Library,
  'graduation-cap': GraduationCap,
  'book-open': BookOpen,
  'clipboard-check': ClipboardCheck,
  wallet: Wallet,
  'building-2': Building2,
  award: Award,
  scale: Scale,
  'map-pin': MapPin,
  info: Info,
};

const statusMeta: Record<string, { label: string; className: string }> = {
  indexed: { label: 'Indexed', className: 'chip-success' },
  not_indexed: { label: 'Not indexed', className: 'chip' },
  indexing: { label: 'Indexing', className: 'chip' },
  failed: { label: 'Failed', className: 'chip-danger' },
};

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  accent,
}: {
  icon: typeof Library;
  label: string;
  value: string;
  hint: string;
  accent?: boolean;
}) {
  return (
    <div className="glass-soft rounded-2xl p-4">
      <div className="flex items-start justify-between gap-2">
        <span className={cn('icon-tile h-9 w-9 rounded-xl', accent && 'icon-tile-peach')}>
          <Icon className="h-4 w-4" />
        </span>
        <span className="font-display text-2xl font-semibold tabular-nums">{value}</span>
      </div>
      <p className="mt-3 text-[11px] font-semibold text-ink">{label}</p>
      <p className="mt-0.5 text-[10px] leading-relaxed text-ink-faint">{hint}</p>
    </div>
  );
}

export function KnowledgePage() {
  const user = useSystemStore((state) => state.user);
  const isAdmin = user?.role === 'administrator';
  const pushToast = useUIStore((state) => state.pushToast);

  const [overview, setOverview] = useState<KnowledgeOverview | null>(null);
  const [collections, setCollections] = useState<KnowledgeCollection[]>([]);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [docsLoading, setDocsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchCategory, setSearchCategory] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<KnowledgeSearchResponse | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [collectionDialogOpen, setCollectionDialogOpen] = useState(false);
  const [editingCollection, setEditingCollection] = useState<KnowledgeCollection | null>(null);
  const [deleteCollection, setDeleteCollection] = useState<KnowledgeCollection | null>(null);
  const [deleteDocument, setDeleteDocument] = useState<KnowledgeDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [indexingId, setIndexingId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [overviewData, collectionList] = await Promise.all([
        api.knowledgeOverview(),
        api.listCollections(),
      ]);
      setOverview(overviewData);
      setCollections(collectionList);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the knowledge library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, refreshKey]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setDocsLoading(true);
      api
        .listKnowledgeDocuments({
          q: query.trim() || undefined,
          category: category || undefined,
          status: status !== 'all' ? status : undefined,
        })
        .then((list) => {
          if (cancelled) return;
          setDocuments(list);
          setDocsError(null);
        })
        .catch((err) => {
          if (!cancelled) {
            setDocsError(err instanceof ApiError ? err.message : 'Could not load knowledge documents.');
          }
        })
        .finally(() => {
          if (!cancelled) setDocsLoading(false);
        });
    }, query ? 250 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, category, status, refreshKey]);

  const refresh = () => {
    setRefreshKey((value) => value + 1);
    void useSystemStore.getState().refreshStats();
  };

  const selectedCollection = useMemo(
    () => collections.find((item) => item.slug === category) ?? null,
    [collections, category],
  );

  const runSearch = async () => {
    const clean = searchQuery.trim();
    if (clean.length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const result = await api.searchKnowledge({
        query: clean,
        category: searchCategory || undefined,
        top_k: 6,
      });
      setSearchResult(result);
    } catch (err) {
      setSearchError(err instanceof ApiError ? err.message : 'The knowledge search failed.');
    } finally {
      setSearching(false);
    }
  };

  const indexDocument = async (document: KnowledgeDocument) => {
    setIndexingId(document.id);
    try {
      const result = await api.indexKnowledgeDocument(document.id);
      pushToast({
        type: result.status === 'indexed' ? 'success' : 'error',
        title: result.status === 'indexed' ? 'Document indexed' : 'Indexing failed',
        message: result.message,
      });
      refresh();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could not index document',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setIndexingId(null);
    }
  };

  const removeDocument = async () => {
    if (!deleteDocument) return;
    setBusy(true);
    try {
      await api.deleteKnowledgeDocument(deleteDocument.id);
      setDocuments((current) => current.filter((item) => item.id !== deleteDocument.id));
      pushToast({ type: 'success', title: 'Knowledge document deleted' });
      refresh();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Delete failed',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusy(false);
      setDeleteDocument(null);
    }
  };

  const removeCollection = async () => {
    if (!deleteCollection) return;
    setBusy(true);
    try {
      await api.deleteCollection(deleteCollection.id);
      setCollections((current) => current.filter((item) => item.id !== deleteCollection.id));
      if (category === deleteCollection.slug) setCategory('');
      pushToast({ type: 'success', title: 'Collection deleted' });
      refresh();
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could not delete collection',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setBusy(false);
      setDeleteCollection(null);
    }
  };

  const emptyLibrary = (overview?.documents ?? 0) === 0;

  return (
    <div className="page-enter mx-auto w-full max-w-6xl px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Grounded knowledge"
        title="Knowledge library"
        description="Curated source material that ALEXA can search and cite. If an answer is not in these documents, she will say so instead of inventing one."
        icon={Library}
        actions={
          <>
            <Button variant="soft" onClick={refresh} loading={loading}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            {isAdmin ? (
              <>
                <Button
                  variant="soft"
                  onClick={() => {
                    setEditingCollection(null);
                    setCollectionDialogOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" /> Collection
                </Button>
                <Button onClick={() => setUploadOpen(true)} disabled={collections.length === 0}>
                  <UploadCloud className="h-4 w-4" /> Upload source
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {!isAdmin ? (
        <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-peach/60 bg-peach/20 px-4 py-3 text-xs leading-relaxed text-[#7d4638] dark:border-peach/15 dark:bg-peach/[0.07] dark:text-peach">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            You have view and search access. Only administrators can add, index or remove knowledge sources.
          </span>
        </div>
      ) : null}

      <div className="mt-6 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <StatCard
          icon={FileText}
          label="Indexed documents"
          value={String(overview?.indexed_documents ?? 0)}
          hint={`${overview?.documents ?? 0} source documents in total`}
        />
        <StatCard
          icon={Layers}
          label="Searchable chunks"
          value={String(overview?.chunks ?? 0)}
          hint="Passages prepared for retrieval"
          accent
        />
        <StatCard
          icon={Library}
          label="Collections"
          value={String(overview?.collections ?? 0)}
          hint="Subject areas in the library"
        />
        <StatCard
          icon={Database}
          label="Pages indexed"
          value={`${overview?.pages_indexed ?? 0}/${overview?.pages_required ?? 30}`}
          hint={
            overview?.meets_page_requirement
              ? 'Meets the 30-page course target'
              : 'Course target: at least 30 public pages'
          }
          accent={!overview?.meets_page_requirement}
        />
      </div>

      <div className="glass-soft mt-2.5 rounded-2xl px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-ink-soft">Course document coverage</span>
          <span className={cn('font-semibold tabular-nums', overview?.meets_page_requirement ? 'text-[#2f7a60] dark:text-[#9fe0c5]' : 'text-ink-faint')}>
            {overview?.pages_indexed ?? 0} of {overview?.pages_required ?? 30} pages
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-denim/10 dark:bg-glacier/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-denim to-glacier transition-[width] duration-500"
            style={{
              width: `${Math.min(
                100,
                Math.round(
                  ((overview?.pages_indexed ?? 0) / Math.max(1, overview?.pages_required ?? 30)) * 100,
                ),
              )}%`,
            }}
          />
        </div>
        <p className="mt-1.5 text-[10px] leading-relaxed text-ink-faint">
          {overview?.meets_page_requirement
            ? 'The indexed library meets the project minimum of 30 public document pages.'
            : 'The project brief requires at least 30 pages of public Air University documents to be indexed. Page counts come from indexed PDFs and documents.'}
          {overview?.last_indexed_at ? (
            <span className="ml-1 text-ink-soft">Last indexed {formatRelative(overview.last_indexed_at)}.</span>
          ) : null}
        </p>
      </div>

      {emptyLibrary && !loading ? (
        <div className="glass-soft mt-4 flex flex-col items-start gap-3 rounded-3xl p-4 sm:flex-row sm:items-center">
          <span className="icon-tile icon-tile-peach h-10 w-10 rounded-xl">
            <ShieldCheck className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">The library is ready, but it has no sources yet.</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">
              ALEXA will not fabricate Air University policies, deadlines or fees. Upload authorised documents
              {isAdmin ? ' to make grounded answers possible.' : ' as an administrator to enable search.'}
            </p>
          </div>
          {isAdmin ? (
            <Button size="sm" onClick={() => setUploadOpen(true)}>
              <UploadCloud className="h-3.5 w-3.5" /> Add the first source
            </Button>
          ) : null}
        </div>
      ) : null}

      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="font-display text-base font-semibold">Search the library</h2>
          <span className="chip">
            {overview?.embedding_provider ?? 'embeddings'} · {overview?.vector_store ?? 'store'}
          </span>
        </div>
        <div className="glass-soft rounded-3xl p-3.5 sm:p-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
              <input
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void runSearch();
                }}
                className="field !pl-10"
                placeholder="Try: What does the handbook say about attendance?"
                aria-label="Search the knowledge library"
              />
            </div>
            <select
              value={searchCategory}
              onChange={(event) => setSearchCategory(event.target.value)}
              className="field sm:!w-60"
              aria-label="Limit search to a collection"
            >
              <option value="">All collections</option>
              {collections.map((collection) => (
                <option key={collection.slug} value={collection.slug}>
                  {collection.name}
                </option>
              ))}
            </select>
            <Button onClick={() => void runSearch()} loading={searching} disabled={searchQuery.trim().length < 2}>
              <Search className="h-4 w-4" /> Search
            </Button>
          </div>

          {searchError ? (
            <p className="mt-3 rounded-xl border border-[#b93a3a]/20 bg-[#b93a3a]/[0.06] px-3 py-2 text-xs text-[#8f3a3a] dark:text-[#ffb1b1]">
              {searchError}
            </p>
          ) : null}

          {searchResult ? (
            <div className="mt-3 border-t border-[color:var(--glass-line)] pt-3">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-faint">
                <span className="font-medium text-ink-soft">
                  {searchResult.results.length} result{searchResult.results.length === 1 ? '' : 's'} for
                  “{searchResult.query}”
                </span>
                <span className="chip">threshold {Math.round(searchResult.minimum_relevance * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setSearchResult(null)}
                  className="ml-auto text-[10px] font-medium text-denim hover:underline dark:text-glacier"
                >
                  Clear results
                </button>
              </div>
              {searchResult.abstained ? (
                <div className="mt-3 rounded-2xl border border-dashed border-[color:var(--glass-line)] px-4 py-5 text-center">
                  <ShieldCheck className="mx-auto mb-2 h-5 w-5 text-denim dark:text-glacier" />
                  <p className="text-xs font-semibold">No sufficiently relevant passage was found.</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-faint">
                    This is the honest answer rather than an invented one. Try different wording, another
                    collection, or add an authorised source.
                  </p>
                </div>
              ) : (
                <div className="mt-2">
                  <SourceList sources={searchResult.results} />
                </div>
              )}
            </div>
          ) : null}
        </div>
      </section>

      <section className="mt-8">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold">Collections</h2>
            <p className="mt-0.5 text-[11px] text-ink-faint">
              {selectedCollection ? `Showing sources in ${selectedCollection.name}` : 'All subject areas in this workspace'}
            </p>
          </div>
          {category ? (
            <button
              type="button"
              onClick={() => setCategory('')}
              className="text-[11px] font-medium text-denim hover:underline dark:text-glacier"
            >
              Show all collections
            </button>
          ) : null}
        </div>

        {loading && collections.length === 0 ? (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((item) => (
              <div key={item} className="glass-soft rounded-2xl p-4">
                <div className="skeleton mb-3 h-9 w-9 rounded-xl" />
                <div className="skeleton mb-2 h-3 w-2/3" />
                <div className="skeleton h-2.5 w-full" />
              </div>
            ))}
          </div>
        ) : collections.length === 0 ? (
          <EmptyState
            icon={Library}
            title="No collections yet"
            description="Create a collection to group source documents by topic, such as Admissions, Academics or Campus Information."
            action={
              isAdmin ? (
                <Button onClick={() => setCollectionDialogOpen(true)}>
                  <Plus className="h-4 w-4" /> Create collection
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {collections.map((collection) => {
              const Icon = iconMap[collection.icon] ?? Library;
              const active = category === collection.slug;
              const ratio = collection.document_count
                ? Math.round((collection.indexed_count / collection.document_count) * 100)
                : 0;
              return (
                <div
                  key={collection.id}
                  className={cn(
                    'glass-soft group relative rounded-2xl p-4 transition-all',
                    active && 'ring-2 ring-denim/40 dark:ring-glacier/40',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setCategory(active ? '' : collection.slug)}
                    className="w-full text-left"
                    aria-pressed={active}
                  >
                    <div className="flex items-start gap-3">
                      <span className="icon-tile h-9 w-9 rounded-xl">
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1 pr-8">
                        <p className="truncate text-[12.5px] font-semibold">{collection.name}</p>
                        <p className="mt-1 line-clamp-2 text-[10.5px] leading-relaxed text-ink-soft">
                          {collection.description || 'No description yet.'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-2 text-[10px] text-ink-faint">
                      <span>
                        {collection.indexed_count}/{collection.document_count} indexed
                      </span>
                      <span aria-hidden>·</span>
                      <span>{collection.chunk_count} chunks</span>
                      {collection.is_seeded ? <span className="chip !py-0 !text-[9px]">Default</span> : null}
                    </div>
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-denim/10 dark:bg-glacier/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-denim to-glacier"
                        style={{ width: `${ratio}%` }}
                      />
                    </div>
                  </button>
                  {isAdmin ? (
                    <div className="absolute right-2 top-2">
                      <Menu
                        size="sm"
                        label={`Actions for ${collection.name}`}
                        items={[
                          {
                            label: 'Edit collection',
                            icon: Pencil,
                            onClick: () => {
                              setEditingCollection(collection);
                              setCollectionDialogOpen(true);
                            },
                          },
                          {
                            label: 'Delete collection',
                            icon: Trash2,
                            danger: true,
                            separatorBefore: true,
                            onClick: () => setDeleteCollection(collection),
                          },
                        ]}
                      />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-8">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="mr-auto">
            <h2 className="font-display text-base font-semibold">Knowledge documents</h2>
            <p className="mt-0.5 text-[11px] text-ink-faint">
              {selectedCollection ? selectedCollection.name : 'All collections'} · {documents.length} shown
            </p>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="field !w-52 !py-1.5 !pl-8 !text-xs sm:!w-60"
              placeholder="Filter documents…"
              aria-label="Filter knowledge documents"
            />
          </div>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="field !w-auto !py-1.5 !text-xs"
            aria-label="Filter by indexing status"
          >
            <option value="all">All statuses</option>
            <option value="indexed">Indexed</option>
            <option value="not_indexed">Not indexed</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        {docsLoading && documents.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2].map((item) => (
              <div key={item} className="glass-soft rounded-2xl p-4">
                <div className="skeleton mb-2 h-3 w-1/3" />
                <div className="skeleton h-2.5 w-2/3" />
              </div>
            ))}
          </div>
        ) : docsError ? (
          <EmptyState
            icon={Database}
            title="Knowledge documents could not be loaded"
            description={docsError}
            action={<Button onClick={refresh}>Try again</Button>}
          />
        ) : documents.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={query || status !== 'all' || category ? 'No documents match those filters' : 'No knowledge sources yet'}
            description={
              query || status !== 'all' || category
                ? 'Clear the filters to see the rest of the library.'
                : isAdmin
                  ? 'Upload an authorised source to make it searchable in chat and in the library search above.'
                  : 'An administrator has not added source material to this collection yet.'
            }
            action={
              query || status !== 'all' || category ? (
                <Button
                  variant="soft"
                  onClick={() => {
                    setQuery('');
                    setStatus('all');
                    setCategory('');
                  }}
                >
                  Clear filters
                </Button>
              ) : isAdmin ? (
                <Button onClick={() => setUploadOpen(true)}>
                  <UploadCloud className="h-4 w-4" /> Upload source
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-2">
            {documents.map((document) => {
              const statusInfo = statusMeta[document.indexing_status] ?? statusMeta.not_indexed;
              return (
                <article key={document.id} className="glass-soft group rounded-2xl p-3.5 sm:p-4">
                  <div className="flex items-start gap-3">
                    <span className="icon-tile h-9 w-9 rounded-xl">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="truncate text-[12.5px] font-semibold">{document.title}</p>
                        <span className={cn('chip !py-0.5 !text-[9.5px]', statusInfo.className)}>
                          {statusInfo.label}
                        </span>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-ink-faint">
                        <span>{document.category_name}</span>
                        <span aria-hidden>·</span>
                        <span>{document.source_authority || 'Authority not specified'}</span>
                        {document.version ? (
                          <>
                            <span aria-hidden>·</span>
                            <span>v{document.version}</span>
                          </>
                        ) : null}
                        <span aria-hidden>·</span>
                        <span>{formatBytes(document.file_size)}</span>
                        <span aria-hidden>·</span>
                        <span>
                          {document.indexing_status === 'indexed'
                            ? `${document.chunk_count} chunks · ${formatRelative(document.last_indexed_at)}`
                            : `Added ${formatDate(document.created_at)}`}
                        </span>
                      </p>
                      {document.indexing_status === 'failed' && document.indexing_error ? (
                        <p className="mt-1.5 line-clamp-2 text-[10.5px] leading-relaxed text-[#a43b3b] dark:text-[#ffb1b1]">
                          {document.indexing_error}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {isAdmin ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void indexDocument(document)}
                          loading={indexingId === document.id}
                          disabled={indexingId !== null}
                          title={document.indexing_status === 'indexed' ? 'Re-index document' : 'Index document'}
                        >
                          <RefreshCw className={cn('h-3.5 w-3.5', indexingId === document.id && 'hidden')} />
                          <span className="hidden sm:inline">
                            {document.indexing_status === 'indexed' ? 'Re-index' : 'Index'}
                          </span>
                        </Button>
                      ) : null}
                      {isAdmin ? (
                        <Menu
                          label={`Actions for ${document.title}`}
                          items={[
                            {
                              label: 'Open source file',
                              icon: ExternalLink,
                              onClick: () => {
                                window.open(`/api/knowledge/documents/${document.id}/file`, '_blank', 'noopener');
                              },
                            },
                            {
                              label: document.indexing_status === 'indexed' ? 'Re-index' : 'Index now',
                              icon: RefreshCw,
                              onClick: () => void indexDocument(document),
                            },
                            {
                              label: 'Delete document',
                              icon: Trash2,
                              danger: true,
                              separatorBefore: true,
                              onClick: () => setDeleteDocument(document),
                            },
                          ]}
                        />
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <UploadKnowledgeDialog
        open={uploadOpen}
        collections={collections}
        defaultCategory={category}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => refresh()}
      />
      <CollectionDialog
        open={collectionDialogOpen}
        collection={editingCollection}
        onClose={() => {
          setCollectionDialogOpen(false);
          setEditingCollection(null);
        }}
        onSaved={() => refresh()}
      />
      <ConfirmDialog
        open={deleteCollection !== null}
        title="Delete this collection?"
        description={`“${deleteCollection?.name ?? ''}” and all of its documents will be removed from the knowledge library. This cannot be undone.`}
        confirmLabel="Delete collection"
        busy={busy}
        onClose={() => setDeleteCollection(null)}
        onConfirm={() => void removeCollection()}
      />
      <ConfirmDialog
        open={deleteDocument !== null}
        title="Delete this knowledge document?"
        description={`“${deleteDocument?.title ?? ''}” will be removed and its chunks will no longer be searchable by ALEXA.`}
        confirmLabel="Delete document"
        busy={busy}
        onClose={() => setDeleteDocument(null)}
        onConfirm={() => void removeDocument()}
      />
    </div>
  );
}
