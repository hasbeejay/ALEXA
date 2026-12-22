import { Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { AssistantState, AvatarId } from '../../types';
import { usePreferencesStore } from '../../store/preferencesStore';
import { cn } from '../../lib/utils';

interface AlexaAvatarProps {
  size?: number;
  avatar?: AvatarId;
  state?: AssistantState;
  showStatus?: boolean;
  className?: string;
  ring?: boolean;
  glow?: boolean;
  animated?: boolean;
  halo?: boolean;
}

const statusColor: Record<AssistantState, string> = {
  idle: 'bg-[#65b995]',
  listening: 'bg-[#5375A4]',
  thinking: 'bg-[#d9a06d]',
  responding: 'bg-[#65b995]',
  error: 'bg-[#d95757]',
};

const avatarNames: Record<AvatarId, string> = {
  female: 'Ayesha',
  male: 'Taimur',
};

function avatarSources(chosen: AvatarId) {
  return [
    `/avatars/alexa-${chosen}/avatar.webp`,
    `/avatars/alexa-${chosen}/avatar.png`,
    `/avatars/alexa-${chosen}/avatar.svg`,
  ];
}

export function AlexaAvatar({
  size = 48,
  avatar,
  state = 'idle',
  showStatus = false,
  className,
  ring = true,
  glow = false,
  animated = true,
  halo,
}: AlexaAvatarProps) {
  const selected = usePreferencesStore((store) => store.preferences?.selected_avatar ?? 'female');
  const chosen = avatar ?? selected;
  const [failed, setFailed] = useState(false);
  const [sourceIndex, setSourceIndex] = useState(0);
  const sceneRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    setFailed(false);
    setSourceIndex(0);
  }, [chosen]);

  // Keep the 3D rig for the hero/picker and while ALEXA is actively working.
  // Small idle avatars in long conversations stay still to avoid wasted work.
  const shouldAnimate = animated && (size >= 64 || state === 'thinking' || state === 'responding');
  const showHalo = shouldAnimate && (halo ?? size >= 64);

  const handlePointerMove = useCallback(
    (event: PointerEvent<HTMLSpanElement>) => {
      if (!shouldAnimate || event.pointerType === 'touch') return;
      const node = sceneRef.current;
      if (!node) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      node.style.setProperty('--avatar-tilt-y', `${(x * 16).toFixed(2)}deg`);
      node.style.setProperty('--avatar-tilt-x', `${(-y * 14).toFixed(2)}deg`);
      node.style.setProperty('--avatar-shift-x', `${(x * 6).toFixed(2)}px`);
      node.style.setProperty('--avatar-shift-y', `${(y * 6).toFixed(2)}px`);
    },
    [shouldAnimate],
  );

  const resetTilt = useCallback(() => {
    const node = sceneRef.current;
    if (!node) return;
    node.style.setProperty('--avatar-tilt-y', '0deg');
    node.style.setProperty('--avatar-tilt-x', '0deg');
    node.style.setProperty('--avatar-shift-x', '0px');
    node.style.setProperty('--avatar-shift-y', '0px');
  }, []);

  const borderRadius = '999px';
  const sources = avatarSources(chosen);
  const src = sources[Math.min(sourceIndex, sources.length - 1)];

  return (
    <span
      className={cn('avatar-glow relative inline-flex shrink-0', shouldAnimate && 'avatar-3d', className)}
      style={
        {
          width: size,
          height: size,
          '--avatar-float': `${Math.max(1, Math.round(size * 0.035))}px`,
        } as CSSProperties
      }
      data-assistant-state={shouldAnimate ? state : undefined}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
    >
      {glow ? (
        <span className="pointer-events-none absolute inset-0 z-0 animate-pulse-soft rounded-full bg-peach/50 blur-xl dark:bg-peach/20" />
      ) : null}
      {showHalo ? <span className="avatar-3d__halo" aria-hidden /> : null}

      <span
        ref={sceneRef}
        className={cn(
          'relative z-10 flex h-full w-full items-center justify-center overflow-hidden',
          shouldAnimate && 'avatar-3d__scene',
          ring &&
            'bg-gradient-to-br from-glacier/90 via-white/70 to-peach/75 p-[2px] shadow-[0_14px_34px_-14px_rgba(36,58,100,0.6)] dark:from-glacier/40 dark:via-white/12 dark:to-peach/30',
        )}
        style={{ borderRadius }}
      >
        <span
          className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#eaf2fb] to-[#f7e4dc] dark:from-[#1a2b49] dark:to-[#2b2b42]"
          style={{ borderRadius }}
        >
          {failed ? (
            <span className="font-display text-sm font-semibold text-navy dark:text-glacier">
              {avatarNames[chosen].slice(0, 1)}
            </span>
          ) : (
            <img
              src={src}
              alt={`${avatarNames[chosen]}, ALEXA's ${chosen} avatar`}
              className="avatar-3d__image h-full w-full object-cover"
              draggable={false}
              decoding="async"
              onError={() => {
                if (sourceIndex < sources.length - 1) setSourceIndex(sourceIndex + 1);
                else setFailed(true);
              }}
            />
          )}
          <span className="avatar-3d__ring" aria-hidden />
          {shouldAnimate ? <span className="avatar-3d__sheen" aria-hidden /> : null}
        </span>
      </span>

      {showStatus ? (
        <span
          className={cn(
            'absolute bottom-0 right-0 z-20 flex items-center justify-center rounded-full border-2 border-[color:var(--glass-border)] bg-white dark:border-[#16263f] dark:bg-[#16263f]',
            size >= 80 ? 'h-5 w-5' : size >= 48 ? 'h-3.5 w-3.5' : 'h-3 w-3',
          )}
          aria-hidden
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              statusColor[state],
              (state === 'thinking' || state === 'responding') && 'animate-pulse',
            )}
          />
        </span>
      ) : null}
    </span>
  );
}

export function AvatarPicker({
  value,
  onChange,
  disabled,
}: {
  value: AvatarId;
  onChange: (avatar: AvatarId) => void;
  disabled?: boolean;
}) {
  const options: Array<{ id: AvatarId; name: string; description: string }> = [
    { id: 'female', name: 'Ayesha', description: 'Warm, poised and encouraging' },
    { id: 'male', name: 'Taimur', description: 'Confident, direct and practical' },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {options.map((option) => {
        const active = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(option.id)}
            className={cn(
              'group relative flex items-center gap-4 overflow-hidden rounded-3xl border p-4 text-left transition-all',
              active
                ? 'border-denim/50 bg-denim/10 shadow-[0_12px_30px_-18px_rgba(36,58,100,0.55)] dark:border-glacier/40 dark:bg-glacier/10'
                : 'border-[color:var(--glass-line)] bg-white/30 hover:-translate-y-0.5 hover:bg-white/55 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]',
              disabled && 'cursor-not-allowed opacity-60',
            )}
            aria-pressed={active}
          >
            <span className="pointer-events-none absolute -left-8 -top-10 h-32 w-32 rounded-full bg-glacier/25 blur-2xl dark:bg-glacier/10" aria-hidden />
            <span className="relative">
              <AlexaAvatar avatar={option.id} size={86} state={active ? 'responding' : 'idle'} />
              <span
                className={cn(
                  'absolute -bottom-2 left-1/2 h-2.5 -translate-x-1/2 rounded-full blur-[4px] transition-all',
                  active ? 'w-12 bg-navy/30 dark:bg-black/50' : 'w-9 bg-navy/20 dark:bg-black/40',
                )}
                aria-hidden
              />
            </span>
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-display text-base font-semibold">{option.name}</span>
                {active ? <span className="chip">Selected</span> : null}
                <span className="chip !py-0.5 !text-[9px]">
                  <Sparkles className="h-2.5 w-2.5" /> 3D
                </span>
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-ink-soft">{option.description}</span>
              <span className="mt-1 block text-[10px] text-ink-faint">Animated portrait · reacts to ALEXA</span>
            </span>
            <span
              className={cn(
                'ml-auto flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2',
                active
                  ? 'border-denim bg-denim dark:border-glacier dark:bg-glacier'
                  : 'border-ink-faint/40',
              )}
              aria-hidden
            >
              {active ? <span className="h-1.5 w-1.5 rounded-full bg-white dark:bg-navy" /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
