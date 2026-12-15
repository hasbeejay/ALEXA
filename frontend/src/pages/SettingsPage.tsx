import {
  BookOpen,
  Check,
  ChevronRight,
  Cpu,
  Database,
  Download,
  HardDrive,
  Info,
  Languages,
  Laptop,
  LockKeyhole,
  LogOut,
  Moon,
  Palette,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  UserRound,
  Wand2,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, api } from '../services/api';
import { useChatStore } from '../store/chatStore';
import { usePreferencesStore } from '../store/preferencesStore';
import { useSystemStore } from '../store/systemStore';
import { useUIStore } from '../store/uiStore';
import { AvatarPicker } from '../components/avatar/AlexaAvatar';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { PageHeader } from '../components/ui/PageHeader';
import { Spinner } from '../components/ui/Spinner';
import { cn, formatBytes, initials } from '../lib/utils';
import type { PreferencesUpdate } from '../types';

function Section({
  icon: Icon,
  title,
  description,
  children,
  action,
}: {
  icon: typeof Settings;
  title: string;
  description: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="glass-soft rounded-3xl p-4 sm:p-5">
      <div className="mb-4 flex items-start gap-3">
        <span className="icon-tile h-9 w-9 rounded-xl">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-semibold">{title}</h2>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-soft">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T;
  options: Array<{ value: T; label: string; icon?: typeof Sun }>;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-[color:var(--glass-line)] bg-white/25 p-1 dark:bg-white/[0.03]">
      {options.map((option) => {
        const Icon = option.icon;
        const active = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-all',
              active
                ? 'bg-white/85 text-ink shadow-[0_2px_8px_-2px_rgba(36,58,100,0.2)] dark:bg-white/10'
                : 'text-ink-faint hover:text-ink',
              disabled && 'cursor-not-allowed opacity-60',
            )}
            aria-pressed={active}
          >
            {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        'group flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-[color:var(--glass-line)] bg-white/22 px-3.5 py-3 transition-colors hover:bg-white/35 dark:bg-white/[0.025] dark:hover:bg-white/[0.05]',
        disabled && 'cursor-not-allowed opacity-60 hover:bg-white/22 dark:hover:bg-white/[0.025]',
      )}
    >
      <span className="min-w-0">
        <span className="block text-xs font-semibold">{title}</span>
        <span className="mt-0.5 block text-[10.5px] leading-relaxed text-ink-faint">{description}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden
        className={cn(
          'relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors duration-200',
          'peer-focus-visible:ring-2 peer-focus-visible:ring-denim/50 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-transparent dark:peer-focus-visible:ring-glacier/50',
          checked
            ? 'border-denim/50 bg-denim dark:border-glacier/60 dark:bg-glacier'
            : 'border-[color:var(--glass-line)] bg-denim/15 group-hover:bg-denim/20 dark:bg-white/10 dark:group-hover:bg-white/15',
        )}
      >
        <span
          className={cn(
            'absolute left-0 top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_4px_rgba(36,58,100,0.35)] transition-transform duration-200 ease-out',
            checked ? 'translate-x-[22px]' : 'translate-x-[2px]',
          )}
        />
      </span>
    </label>
  );
}

export function SettingsPage() {
  const preferences = usePreferencesStore((state) => state.preferences);
  const saving = usePreferencesStore((state) => state.saving);
  const loading = usePreferencesStore((state) => state.loading);
  const loaded = usePreferencesStore((state) => state.loaded);
  const update = usePreferencesStore((state) => state.update);
  const load = usePreferencesStore((state) => state.load);

  const user = useSystemStore((state) => state.user);
  const health = useSystemStore((state) => state.health);
  const healthError = useSystemStore((state) => state.healthError);
  const stats = useSystemStore((state) => state.stats);
  const refreshSystem = useSystemStore((state) => state.refresh);
  const refreshStats = useSystemStore((state) => state.refreshStats);
  const authRequired = useSystemStore((state) => state.authRequired);
  const authenticated = useSystemStore((state) => state.authenticated);
  const navigate = useNavigate();
  const loadConversations = useChatStore((state) => state.loadConversations);
  const newChat = useChatStore((state) => state.newChat);
  const pushToast = useUIStore((state) => state.pushToast);

  const [assistantName, setAssistantName] = useState('ALEXA');
  const [exportBusy, setExportBusy] = useState<'json' | 'markdown' | null>(null);
  const [clearConversationsOpen, setClearConversationsOpen] = useState(false);
  const [clearAllOpen, setClearAllOpen] = useState(false);
  const [dangerBusy, setDangerBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (preferences?.assistant_name) setAssistantName(preferences.assistant_name);
  }, [preferences?.assistant_name]);

  useEffect(() => {
    if (!loaded && !loading) void load();
  }, [loaded, loading, load]);

  const save = (patch: PreferencesUpdate) => {
    void update(patch);
  };

  const saveName = () => {
    const clean = assistantName.trim();
    if (!clean || clean === preferences?.assistant_name) {
      setAssistantName(preferences?.assistant_name || 'ALEXA');
      return;
    }
    save({ assistant_name: clean });
  };

  const exportConversations = async (format: 'json' | 'markdown') => {
    setExportBusy(format);
    try {
      await api.downloadExport(format);
      pushToast({ type: 'success', title: 'Export ready', message: 'Your download should begin automatically.' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Export failed',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setExportBusy(null);
    }
  };

  const clearConversations = async () => {
    setDangerBusy(true);
    try {
      await api.clearConversations();
      newChat();
      await loadConversations(true);
      void refreshStats();
      pushToast({ type: 'success', title: 'Conversation history cleared' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could not clear history',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setDangerBusy(false);
      setClearConversationsOpen(false);
    }
  };

  const clearAllData = async () => {
    setDangerBusy(true);
    try {
      await api.clearUserData();
      newChat();
      await loadConversations(true);
      void refreshStats();
      pushToast({ type: 'success', title: 'Workspace data cleared' });
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could not clear workspace data',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setDangerBusy(false);
      setClearAllOpen(false);
    }
  };

  const signOut = async () => {
    setSigningOut(true);
    try {
      await api.logout();
      window.location.assign('/');
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Could not sign out',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
      setSigningOut(false);
    }
  };

  const theme = preferences?.theme ?? 'system';

  return (
    <div className="page-enter mx-auto w-full max-w-4xl px-4 py-7 sm:px-8 sm:py-9">
      <PageHeader
        eyebrow="Make it yours"
        title="Settings"
        description="Tune how ALEXA looks, speaks and handles your workspace. Appearance changes are saved to your profile."
        icon={Settings}
        actions={
          <span className="chip">
            {saving ? (
              <>
                <Spinner className="!text-[10px]" /> Saving
              </>
            ) : (
              <>
                <Check className="h-3 w-3" /> Saved
              </>
            )}
          </span>
        }
      />

      <div className="mt-6 space-y-4">
        <Section
          icon={Palette}
          title="Appearance"
          description="The five-colour Air University palette stays consistent across themes."
        >
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Theme</p>
              <Segmented
                value={theme}
                onChange={(value) => save({ theme: value })}
                disabled={saving}
                options={[
                  { value: 'light', label: 'Light', icon: Sun },
                  { value: 'dark', label: 'Dark', icon: Moon },
                  { value: 'system', label: 'System', icon: Laptop },
                ]}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                  Glass transparency
                </p>
                <Segmented
                  value={preferences?.glass_transparency ?? 'medium'}
                  onChange={(value) => save({ glass_transparency: value })}
                  disabled={saving}
                  options={[
                    { value: 'low', label: 'Solid' },
                    { value: 'medium', label: 'Balanced' },
                    { value: 'high', label: 'Airy' },
                  ]}
                />
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Animation</p>
                <Segmented
                  value={preferences?.animation_intensity ?? 'full'}
                  onChange={(value) => save({ animation_intensity: value })}
                  disabled={saving}
                  options={[
                    { value: 'full', label: 'Full' },
                    { value: 'subtle', label: 'Subtle' },
                    { value: 'off', label: 'Off' },
                  ]}
                />
              </div>
            </div>
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Text size</p>
              <Segmented
                value={preferences?.text_scale ?? 'default'}
                onChange={(value) => save({ text_scale: value })}
                disabled={saving}
                options={[
                  { value: 'small', label: 'Small' },
                  { value: 'default', label: 'Default' },
                  { value: 'large', label: 'Large' },
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[color:var(--glass-line)] bg-white/20 px-3 py-2.5 dark:bg-white/[0.02]">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Palette</span>
              {[
                ['#243A64', 'Navy'],
                ['#5375A4', 'Denim'],
                ['#B3C1DF', 'Periwinkle'],
                ['#BCD4EB', 'Glacier'],
                ['#FADAD0', 'Peach'],
              ].map(([hex, name]) => (
                <span key={hex} className="inline-flex items-center gap-1 text-[10px] text-ink-faint" title={`${name} ${hex}`}>
                  <span className="h-3.5 w-3.5 rounded-full border border-white/60" style={{ backgroundColor: hex }} />
                  {name}
                </span>
              ))}
            </div>
          </div>
        </Section>

        <Section
          icon={Wand2}
          title="Companion"
          description="Choose the companion you study with and how much detail her answers should carry."
        >
          <div className="space-y-4">
            <AvatarPicker
              value={preferences?.selected_avatar ?? 'female'}
              onChange={(value) => save({ selected_avatar: value })}
              disabled={saving}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                  Assistant name
                </span>
                <div className="flex gap-2">
                  <input
                    value={assistantName}
                    onChange={(event) => setAssistantName(event.target.value)}
                    onBlur={saveName}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.currentTarget.blur();
                      }
                    }}
                    className="field"
                    maxLength={40}
                  />
                  <Button
                    variant="soft"
                    size="icon"
                    onClick={saveName}
                    disabled={saving || assistantName.trim() === (preferences?.assistant_name ?? '')}
                    aria-label="Save assistant name"
                    title="Save name"
                  >
                    <Save className="h-4 w-4" />
                  </Button>
                </div>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                  Greeting style
                </span>
                <select
                  className="field"
                  value={preferences?.greeting_style ?? 'auto'}
                  onChange={(event) => save({ greeting_style: event.target.value as PreferencesUpdate['greeting_style'] })}
                  disabled={saving}
                >
                  <option value="auto">Automatic — time of day</option>
                  <option value="friendly">Warm and friendly</option>
                  <option value="minimal">Minimal</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                  Response style
                </span>
                <select
                  className="field"
                  value={preferences?.response_style ?? 'balanced'}
                  onChange={(event) => save({ response_style: event.target.value as PreferencesUpdate['response_style'] })}
                  disabled={saving}
                >
                  <option value="concise">Concise — short and direct</option>
                  <option value="balanced">Balanced — clear explanations</option>
                  <option value="detailed">Detailed — step by step</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                  Prompting strategy
                </span>
                <select
                  className="field"
                  value={preferences?.prompt_strategy ?? 'instruction'}
                  onChange={(event) =>
                    save({ prompt_strategy: event.target.value as PreferencesUpdate['prompt_strategy'] })
                  }
                  disabled={saving}
                >
                  <option value="instruction">Instruction — step-by-step grounding</option>
                  <option value="few_shot">Few-shot — example-led answers</option>
                  <option value="zero_shot">Zero-shot — direct answers</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
                  <Languages className="mr-1 inline h-3 w-3" /> Answer language
                </span>
                <select
                  className="field"
                  value={preferences?.answer_language ?? 'auto'}
                  onChange={(event) =>
                    save({ answer_language: event.target.value as PreferencesUpdate['answer_language'] })
                  }
                  disabled={saving}
                >
                  <option value="auto">Automatic — match the question</option>
                  <option value="english">English</option>
                  <option value="urdu">Urdu (اردو)</option>
                </select>
              </label>
            </div>
            <p className="text-[10px] leading-relaxed text-ink-faint">
              Prompting strategy changes how the model is guided; it does not change the documents or the
              grounding rules. Use it to compare zero-shot, few-shot and instruction prompts in evaluation.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <ToggleRow
                title="Show cited sources"
                description="Display retrieved passages and page references under answers."
                checked={preferences?.show_sources ?? true}
                onChange={(value) => save({ show_sources: value })}
                disabled={saving}
              />
              <ToggleRow
                title="Auto-title conversations"
                description="Use your first message to name each new conversation."
                checked={preferences?.auto_title_conversations ?? true}
                onChange={(value) => save({ auto_title_conversations: value })}
                disabled={saving}
              />
            </div>
          </div>
        </Section>

        <Section
          icon={Cpu}
          title="System & AI status"
          description="Exactly what is configured in this installation — no hidden capabilities."
          action={
            <Button variant="ghost" size="icon" onClick={() => void refreshSystem()} aria-label="Refresh system status">
              <RefreshCw className="h-4 w-4" />
            </Button>
          }
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-2xl border border-[color:var(--glass-line)] bg-white/22 p-3.5 dark:bg-white/[0.025]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Language model</span>
                <span className={cn('chip !py-0.5 !text-[9.5px]', health?.llm.configured ? 'chip-success' : 'chip-peach')}>
                  {health?.llm.configured ? 'Connected' : 'Development mode'}
                </span>
              </div>
              <p className="mt-1.5 text-xs font-semibold">{health?.llm.provider || '—'}</p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-ink-faint">
                {health?.llm.model || health?.llm.message || 'Checking…'}
              </p>
            </div>
            <div className="rounded-2xl border border-[color:var(--glass-line)] bg-white/22 p-3.5 dark:bg-white/[0.025]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Embeddings</span>
                <span className="chip !py-0.5 !text-[9.5px]">{health?.embeddings.provider || '—'}</span>
              </div>
              <p className="mt-1.5 text-xs font-semibold">{health?.embeddings.model || 'Local hash embeddings'}</p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-ink-faint">
                {health?.embeddings.dimensions ? `${health.embeddings.dimensions} dimensions · ` : ''}
                {health?.vector_store || 'vector store'} retrieval
              </p>
            </div>
            <div className="rounded-2xl border border-[color:var(--glass-line)] bg-white/22 p-3.5 dark:bg-white/[0.025]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Database</span>
                <Database className="h-3.5 w-3.5 text-ink-faint" />
              </div>
              <p className="mt-1.5 text-xs font-semibold capitalize">{health?.database || '—'}</p>
              <p className="mt-0.5 text-[10px] text-ink-faint">
                {health?.environment || 'development'} · storage {health?.storage_writable ? 'writable' : 'unavailable'}
              </p>
            </div>
            <div className="rounded-2xl border border-[color:var(--glass-line)] bg-white/22 p-3.5 dark:bg-white/[0.025]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Knowledge</span>
                <BookOpen className="h-3.5 w-3.5 text-ink-faint" />
              </div>
              <p className="mt-1.5 text-xs font-semibold">
                {stats?.knowledge_documents ?? 0} documents · {stats?.knowledge_chunks ?? 0} chunks
              </p>
              <p className="mt-0.5 text-[10px] text-ink-faint">
                {healthError ? `Health check failed: ${healthError}` : 'Grounded answers with source citations'}
              </p>
            </div>
          </div>
        </Section>

        <Section
          icon={UserRound}
          title="Account & security"
          description="Sign up with a username and password, or use the shared local demo profile when authentication is optional."
        >
          <div className="flex flex-col gap-3 rounded-2xl border border-[color:var(--glass-line)] bg-white/22 p-3.5 dark:bg-white/[0.025] sm:flex-row sm:items-center">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-denim to-navy text-sm font-semibold text-white">
              {initials(user?.display_name || 'Local Student') || 'LS'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{user?.display_name || 'Local Student'}</p>
              <p className="truncate text-[11px] text-ink-faint">
                @{user?.username || 'student'}
                {authenticated ? ' · your private account' : ' · shared demo profile'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="chip capitalize">{user?.role || 'student'}</span>
              <span className="chip">
                <LockKeyhole className="h-3 w-3" />
                {authenticated ? 'Signed in' : authRequired ? 'Sign-in required' : 'Demo profile'}
              </span>
            </div>
          </div>
          <p className="mt-2 text-[10.5px] leading-relaxed text-ink-faint">
            {authenticated
              ? `Your conversations, uploads and saved answers are scoped to @${user?.username || 'this account'}. Sessions use an opaque, HTTP-only cookie.`
              : authRequired
                ? 'This deployment requires a verified session. Sign in or create an account to continue.'
                : 'You are using the shared local demo profile. Create your own username and password to keep a private workspace, or enable AUTH_REQUIRED=true to require sign-in for everyone.'}
          </p>

          {!authenticated && !authRequired ? (
            <div className="mt-2 flex flex-col gap-2 rounded-2xl border border-denim/15 bg-denim/[0.04] p-3 dark:border-glacier/15 dark:bg-glacier/[0.05] sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">Create your own account</p>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-faint">
                  A username and password are all you need. No email address is requested.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="soft" onClick={() => navigate('/login')}>
                  Sign in
                </Button>
                <Button size="sm" onClick={() => navigate('/register')}>
                  Create account
                </Button>
              </div>
            </div>
          ) : null}

          {authenticated ? (
            <div className="mt-2 flex flex-col gap-2 rounded-2xl border border-[color:var(--glass-line)] bg-white/22 p-3 dark:bg-white/[0.025] sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">Session</p>
                <p className="mt-0.5 text-[10.5px] text-ink-faint">
                  Signed in with an HTTP-only session cookie. Signing out ends this session on this device.
                </p>
              </div>
              <Button size="sm" variant="soft" onClick={() => void signOut()} loading={signingOut}>
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </Button>
            </div>
          ) : null}
        </Section>

        <Section
          icon={Download}
          title="Your data"
          description="Export or permanently remove the content in your ALEXA workspace."
        >
          <div className="space-y-2.5">
            <div className="flex flex-col gap-2 rounded-2xl border border-[color:var(--glass-line)] bg-white/22 p-3.5 dark:bg-white/[0.025] sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">Export conversations</p>
                <p className="mt-0.5 text-[10.5px] text-ink-faint">
                  Download every conversation as structured JSON or readable Markdown.
                </p>
              </div>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => void exportConversations('json')}
                  loading={exportBusy === 'json'}
                >
                  <Download className="h-3.5 w-3.5" /> JSON
                </Button>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => void exportConversations('markdown')}
                  loading={exportBusy === 'markdown'}
                >
                  <Download className="h-3.5 w-3.5" /> Markdown
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-2 rounded-2xl border border-[#b93a3a]/15 bg-[#b93a3a]/[0.035] p-3.5 dark:bg-[#b93a3a]/[0.07] sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">Clear conversation history</p>
                <p className="mt-0.5 text-[10.5px] text-ink-faint">
                  Removes all conversations and messages. Documents, saved items and settings stay.
                </p>
              </div>
              <Button size="sm" variant="outline-danger" onClick={() => setClearConversationsOpen(true)}>
                <Trash2 className="h-3.5 w-3.5" /> Clear history
              </Button>
            </div>

            <div className="flex flex-col gap-2 rounded-2xl border border-[#b93a3a]/15 bg-[#b93a3a]/[0.035] p-3.5 dark:bg-[#b93a3a]/[0.07] sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">Delete all workspace content</p>
                <p className="mt-0.5 text-[10.5px] text-ink-faint">
                  Deletes conversations, uploaded documents, saved answers and feedback. Your profile and
                  appearance settings are kept.
                </p>
              </div>
              <Button size="sm" variant="danger" onClick={() => setClearAllOpen(true)}>
                <Trash2 className="h-3.5 w-3.5" /> Delete content
              </Button>
            </div>
          </div>
          {stats ? (
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[10px] text-ink-faint">
              <span>{stats.conversations} conversations</span>
              <span>{stats.messages} messages</span>
              <span>{stats.documents} documents</span>
              <span>{stats.saved_items} saved</span>
              <span>{formatBytes(stats.storage_bytes)} stored</span>
            </p>
          ) : null}
        </Section>

        <Section
          icon={Info}
          title="About ALEXA"
          description="Air University Learning & EXploration Assistant."
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#243A64] ring-1 ring-white/20">
              <img src="/logo/au-logo.jpeg" alt="Air University crest" className="h-full w-full object-contain" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">
                ALEXA <span className="font-normal text-ink-faint">v{health?.version || '0.1.0'}</span>
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-ink-soft">
                React + FastAPI · PostgreSQL/SQLite · retrieval-augmented generation with honest abstention.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="chip">
                <ShieldCheck className="h-3 w-3" /> Privacy-first
              </span>
              <a href="/docs" target="_blank" rel="noreferrer noopener" className="btn btn-ghost btn-icon btn-sm" title="API documentation">
                <ChevronRight className="h-4 w-4" />
              </a>
            </div>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <div className="flex items-start gap-2.5 rounded-xl border border-[color:var(--glass-line)] bg-white/20 px-3 py-2.5 dark:bg-white/[0.02]">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-denim dark:text-glacier" />
              <p className="text-[10.5px] leading-relaxed text-ink-faint">
                No AU policy, deadline or fee is invented. Without configured AI, replies stay in an honest
                development mode.
              </p>
            </div>
            <div className="flex items-start gap-2.5 rounded-xl border border-[color:var(--glass-line)] bg-white/20 px-3 py-2.5 dark:bg-white/[0.02]">
              <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-denim dark:text-glacier" />
              <p className="text-[10.5px] leading-relaxed text-ink-faint">
                Uploaded files, extracted text and conversation history live in your workspace storage.
              </p>
            </div>
          </div>
        </Section>
      </div>

      <ConfirmDialog
        open={clearConversationsOpen}
        title="Clear all conversations?"
        description={`This permanently deletes ${stats?.conversations ?? 0} conversations and ${stats?.messages ?? 0} messages. Your documents and saved items are not affected.`}
        confirmLabel="Clear history"
        busy={dangerBusy}
        onClose={() => setClearConversationsOpen(false)}
        onConfirm={() => void clearConversations()}
      />
      <ConfirmDialog
        open={clearAllOpen}
        title="Delete all workspace content?"
        description="Conversations, uploaded documents, saved answers and feedback will be permanently deleted. Your account and appearance preferences remain."
        confirmLabel="Delete everything"
        busy={dangerBusy}
        onClose={() => setClearAllOpen(false)}
        onConfirm={() => void clearAllData()}
      />
    </div>
  );
}
