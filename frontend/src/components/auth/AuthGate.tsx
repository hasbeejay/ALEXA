import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError, api } from '../../services/api';
import { BrandMark } from '../brand/BrandMark';
import { Button } from '../ui/Button';
import { cn } from '../../lib/utils';

type Mode = 'login' | 'register';

/**
 * Username + password account screen. Shown automatically when the API is
 * deployed with AUTH_REQUIRED=true, and also reachable at /login and /register
 * in local mode so anyone can create a real account.
 */
export function AuthGate({
  initialMode = 'login',
  allowBack = false,
}: {
  initialMode?: Mode;
  allowBack?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);

    const cleanUsername = username.trim();
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(cleanUsername)) {
      setError('Choose a username of 3–40 characters using letters, numbers, dots, dashes or underscores.');
      return;
    }
    if (mode === 'register') {
      if (password.length < 8) {
        setError('Your password needs at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('The two passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await api.login(cleanUsername, password);
      } else {
        await api.register({
          username: cleanUsername,
          password,
          display_name: displayName.trim() || undefined,
        });
      }
      // A full load re-bootstraps every store against the new session.
      window.location.assign('/');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'The server could not complete that request. Please try again.',
      );
      setBusy(false);
    }
  };

  const inputClass = 'field !py-2.5';
  const passwordHint =
    mode === 'register'
      ? password.length === 0
        ? 'Use at least 8 characters.'
        : password.length < 8
          ? `${8 - password.length} more character${8 - password.length === 1 ? '' : 's'} needed.`
          : 'Good — this password is long enough.'
      : null;

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-page px-4 py-10">
      <div className="app-backdrop" aria-hidden>
        <div className="app-grid" />
        <div className="app-orb app-orb--one" />
        <div className="app-orb app-orb--two" />
        <div className="app-orb app-orb--three" />
      </div>

      <main className="glass-strong relative z-10 w-full max-w-md rounded-[2rem] p-5 sm:p-7">
        {allowBack ? (
          <a
            href="/"
            className="mb-4 inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-faint transition-colors hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to the workspace
          </a>
        ) : null}

        <div className="flex items-center gap-3">
          <BrandMark size={48} rounded="rounded-2xl" />
          <div className="min-w-0">
            <p className="font-display text-lg font-bold tracking-[0.12em]">ALEXA</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              Air University Learning &amp; EXploration Assistant
            </p>
          </div>
        </div>

        <div className="mt-6">
          <span className="chip">
            <LockKeyhole className="h-3 w-3" /> Private workspace
          </span>
          <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight">
            {mode === 'login' ? 'Welcome back.' : 'Create your account.'}
          </h1>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
            {mode === 'login'
              ? 'Sign in with your username and password to reach your conversations, documents and saved answers.'
              : 'Pick a username and password. Your workspace, conversations and uploads stay private to this account.'}
          </p>
        </div>

        <div className="mt-5 flex gap-1 rounded-xl border border-[color:var(--glass-line)] bg-white/25 p-1 dark:bg-white/[0.03]">
          {(['login', 'register'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => switchMode(option)}
              aria-pressed={mode === option}
              className={cn(
                'flex-1 rounded-lg px-3 py-1.5 text-[11.5px] font-semibold transition-all',
                mode === option
                  ? 'bg-white/85 text-ink shadow-[0_2px_8px_-3px_rgba(36,58,100,0.25)] dark:bg-white/10'
                  : 'text-ink-faint hover:text-ink',
              )}
            >
              {option === 'login' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>

        <form className="mt-4 space-y-3" onSubmit={(event) => void submit(event)}>
          {mode === 'register' ? (
            <label className="block">
              <span className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-wider text-ink-faint">
                Display name <span className="font-normal normal-case tracking-normal text-ink-faint">(optional)</span>
              </span>
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                className={inputClass}
                autoComplete="name"
                maxLength={80}
                placeholder="Ayesha Khan"
              />
            </label>
          ) : null}

          <label className="block">
            <span className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-wider text-ink-faint">
              Username
            </span>
            <div className="relative">
              <UserRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className={cn(inputClass, '!pl-9')}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                minLength={3}
                maxLength={40}
                pattern="[a-zA-Z0-9_.-]+"
                autoFocus
                required
                placeholder="ayesha.k"
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-wider text-ink-faint">
              Password
            </span>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={cn(inputClass, '!pl-9 !pr-10')}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                minLength={mode === 'register' ? 8 : 1}
                maxLength={128}
                required
                placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-white/50 hover:text-ink dark:hover:bg-white/10"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            {passwordHint ? (
              <span
                className={cn(
                  'mt-1 block text-[10px]',
                  password.length >= 8 ? 'text-[#2f7a60] dark:text-[#9fe0c5]' : 'text-ink-faint',
                )}
              >
                {password.length >= 8 ? <CheckCircle2 className="mr-1 inline h-3 w-3" /> : null}
                {passwordHint}
              </span>
            ) : null}
          </label>

          {mode === 'register' ? (
            <label className="block">
              <span className="mb-1.5 block text-[10.5px] font-semibold uppercase tracking-wider text-ink-faint">
                Confirm password
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className={inputClass}
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                required
                placeholder="Repeat your password"
              />
              {confirmPassword ? (
                <span
                  className={cn(
                    'mt-1 block text-[10px]',
                    confirmPassword === password
                      ? 'text-[#2f7a60] dark:text-[#9fe0c5]'
                      : 'text-[#a43b3b] dark:text-[#ffb1b1]',
                  )}
                >
                  {confirmPassword === password ? 'Passwords match.' : 'Passwords do not match yet.'}
                </span>
              ) : null}
            </label>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-[#b93a3a]/20 bg-[#b93a3a]/[0.06] px-3 py-2 text-[11.5px] leading-relaxed text-[#8f3a3a] dark:text-[#ffb1b1]"
            >
              {error}
            </p>
          ) : null}

          <Button type="submit" className="w-full justify-center" loading={busy}>
            {mode === 'login' ? 'Sign in' : 'Create account'}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <p className="mt-4 flex items-start gap-2 text-[10.5px] leading-relaxed text-ink-faint">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-denim dark:text-glacier" />
          Passwords are hashed with PBKDF2-SHA256. Sessions use an opaque, HTTP-only cookie; your password is never
          stored in the browser or sent back by the API.
        </p>
      </main>
    </div>
  );
}
