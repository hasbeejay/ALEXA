import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  FileSearch,
  GraduationCap,
  LockKeyhole,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlexaAvatar } from '../components/avatar/AlexaAvatar';
import { ChatComposer } from '../components/chat/ChatComposer';
import { ChatErrorBanner } from '../components/chat/ChatErrorBanner';
import { useChatStore } from '../store/chatStore';
import { usePreferencesStore } from '../store/preferencesStore';
import { useSystemStore } from '../store/systemStore';
import { greetingForNow } from '../lib/utils';

const suggestions = [
  {
    icon: GraduationCap,
    title: 'Explain a course concept',
    prompt: 'Explain the difference between supervised and unsupervised learning with a simple example.',
  },
  {
    icon: FileSearch,
    title: 'Work through a document',
    prompt: 'Help me summarise a document I have uploaded and pull out its key points.',
  },
  {
    icon: CalendarDays,
    title: 'Plan your study week',
    prompt: 'Help me build a realistic study plan for my final exams across four courses.',
  },
  {
    icon: BookOpen,
    title: 'Explore the library',
    prompt: 'What kind of university knowledge can you search in the knowledge library?',
  },
];

export function HomePage() {
  const navigate = useNavigate();
  const [draft, setDraft] = useState('');
  const user = useSystemStore((state) => state.user);
  const preferences = usePreferencesStore((state) => state.preferences);
  const currentId = useChatStore((state) => state.currentId);
  const status = useChatStore((state) => state.status);
  const error = useChatStore((state) => state.error);
  const sendMessage = useChatStore((state) => state.sendMessage);
  const newChat = useChatStore((state) => state.newChat);
  const retry = useChatStore((state) => state.retry);
  const clearError = useChatStore((state) => state.clearError);

  useEffect(() => {
    if (status !== 'streaming') newChat();
    // Only reset when the landing page is first entered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (currentId) navigate(`/chat/${currentId}`, { replace: true });
  }, [currentId, navigate]);

  const firstName = (user?.display_name || 'there').split(' ')[0];
  const assistant = preferences?.assistant_name || 'ALEXA';
  const greeting = greetingForNow();

  return (
    <div className="page-enter mx-auto flex min-h-full w-full max-w-6xl flex-col px-4 pb-8 pt-8 sm:px-8 sm:pt-12 lg:pt-16">
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center">
        <div className="relative mb-6">
          <AlexaAvatar size={96} glow state="idle" showStatus />
          <span className="glass absolute -right-14 top-1 hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold text-ink-soft sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-[#65b995]" />
            Ready
          </span>
        </div>

        <div className="mb-2 flex items-center gap-2 rounded-full border border-[color:var(--glass-line)] bg-white/35 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-denim backdrop-blur-md dark:bg-white/[0.04] dark:text-glacier">
          <Sparkles className="h-3 w-3" />
          Air University learning companion
        </div>

        <h1 className="text-balance text-center font-display text-[2rem] font-semibold leading-[1.15] tracking-tight sm:text-[2.65rem]">
          {greeting}, {firstName}.
          <span className="gradient-text mt-1 block">What will we explore today?</span>
        </h1>
        <p className="mt-4 max-w-xl text-balance text-center text-sm leading-relaxed text-ink-soft text-pretty sm:text-[0.95rem]">
          I’m {assistant}. Ask me about your courses, study smarter with your own documents, or search
          university knowledge — with sources whenever they are available.
        </p>

        <div className="mt-8 w-full">
          {error ? (
            <ChatErrorBanner
              message={error}
              onRetry={() => void retry()}
              onDismiss={clearError}
            />
          ) : null}
          <ChatComposer
            onSend={(text, options) =>
              void sendMessage({
                message: text,
                attachmentIds: options.attachmentIds,
                category: options.category,
              })
            }
            streaming={status === 'streaming'}
            onStop={useChatStore.getState().stop}
            placeholder="Message ALEXA — ask about a concept, a deadline, or your documents…"
            autoFocus
            value={draft}
            onValueChange={setDraft}
          />
        </div>

        <div className="mt-7 grid w-full gap-2.5 sm:grid-cols-2">
          {suggestions.map((suggestion, index) => {
            const Icon = suggestion.icon;
            return (
              <button
                key={suggestion.title}
                type="button"
                onClick={() => setDraft(suggestion.prompt)}
                className="glass-soft glass-hover group flex items-start gap-3 rounded-2xl p-3.5 text-left"
                style={{ animationDelay: `${index * 60}ms` }}
              >
                <span className="icon-tile h-9 w-9 rounded-xl">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1 text-[12.5px] font-semibold text-ink">
                    {suggestion.title}
                    <ArrowUpRight className="h-3 w-3 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100" />
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-ink-soft">
                    {suggestion.prompt}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[10.5px] font-medium text-ink-faint">
          <span className="inline-flex items-center gap-1.5">
            <BookOpen className="h-3 w-3" /> Grounded in your knowledge library
          </span>
          <span className="inline-flex items-center gap-1.5">
            <UploadCloud className="h-3 w-3" /> Your documents stay in your workspace
          </span>
          <span className="inline-flex items-center gap-1.5">
            <LockKeyhole className="h-3 w-3" /> No fabricated university policy
          </span>
        </div>
      </div>
    </div>
  );
}
