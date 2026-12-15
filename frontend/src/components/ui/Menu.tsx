import { MoreHorizontal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
}

interface MenuProps {
  items: MenuItem[];
  label?: string;
  className?: string;
  trigger?: ReactNode;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
}

export function Menu({ items, label = 'More actions', className, trigger, align = 'right', size = 'md' }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = 208;
      const left =
        align === 'right'
          ? Math.min(window.innerWidth - width - 8, Math.max(8, rect.right - width))
          : Math.min(window.innerWidth - width - 8, Math.max(8, rect.left));
      const estimatedHeight = items.length * 38 + 16;
      const top =
        rect.bottom + estimatedHeight + 12 > window.innerHeight
          ? Math.max(8, rect.top - estimatedHeight - 6)
          : rect.bottom + 6;
      setPosition({ top, left });
    };
    place();
    const onClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, align, items.length]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={cn('btn btn-ghost btn-icon', size === 'sm' && 'btn-sm', className)}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        {trigger ?? <MoreHorizontal className="h-4 w-4" />}
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              className="glass-strong animate-slide-up fixed z-[100] w-52 overflow-hidden rounded-2xl p-1.5"
              style={{ top: position.top, left: position.left }}
            >
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label}>
                    {item.separatorBefore ? (
                      <div className="my-1 h-px bg-[color:var(--glass-line)]" />
                    ) : null}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setOpen(false);
                        item.onClick();
                      }}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-medium transition-colors disabled:opacity-40',
                        item.danger
                          ? 'text-[#b93a3a] hover:bg-[#b93a3a]/10 dark:text-[#ffb1b1]'
                          : 'text-ink-soft hover:bg-denim/10 hover:text-ink dark:hover:bg-glacier/10',
                      )}
                    >
                      {Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden /> : null}
                      <span className="truncate">{item.label}</span>
                    </button>
                  </div>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
