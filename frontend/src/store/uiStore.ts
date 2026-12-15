import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AnimationIntensity, GlassTransparency, ThemeMode, Toast } from '../types';
import { resolveTheme } from '../lib/utils';

interface UIState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  theme: ThemeMode;
  animationIntensity: AnimationIntensity;
  glassTransparency: GlassTransparency;
  textScale: 'small' | 'default' | 'large';
  toasts: Toast[];
  toggleSidebar: () => void;
  setMobileNav: (open: boolean) => void;
  setTheme: (theme: ThemeMode) => void;
  setAnimationIntensity: (intensity: AnimationIntensity) => void;
  setGlassTransparency: (transparency: GlassTransparency) => void;
  setTextScale: (scale: 'small' | 'default' | 'large') => void;
  applyAppearance: () => void;
  pushToast: (toast: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      sidebarCollapsed: false,
      mobileNavOpen: false,
      theme: 'system',
      animationIntensity: 'full',
      glassTransparency: 'medium',
      textScale: 'default',
      toasts: [],

      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setMobileNav: (open) => set({ mobileNavOpen: open }),
      setTheme: (theme) => {
        set({ theme });
        get().applyAppearance();
      },
      setAnimationIntensity: (animationIntensity) => {
        set({ animationIntensity });
        get().applyAppearance();
      },
      setGlassTransparency: (glassTransparency) => {
        set({ glassTransparency });
        get().applyAppearance();
      },
      setTextScale: (textScale) => {
        set({ textScale });
        get().applyAppearance();
      },
      applyAppearance: () => {
        if (typeof document === 'undefined') return;
        const state = get();
        const root = document.documentElement;
        root.dataset.theme = resolveTheme(state.theme);
        root.dataset.motion = state.animationIntensity;
        root.dataset.glass = state.glassTransparency;
        root.dataset.textScale = state.textScale;
        root.style.colorScheme = resolveTheme(state.theme);
      },
      pushToast: (toast) => {
        const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
        set((state) => ({ toasts: [...state.toasts.slice(-3), { ...toast, id }] }));
        const ttl = toast.type === 'error' ? 7000 : 4500;
        window.setTimeout(() => {
          set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
        }, ttl);
      },
      dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })),
    }),
    {
      name: 'alexa-ui',
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        theme: state.theme,
        animationIntensity: state.animationIntensity,
        glassTransparency: state.glassTransparency,
        textScale: state.textScale,
      }),
    },
  ),
);

/** Keep the DOM in sync with the OS colour scheme when theme is "system". */
export function initAppearance(): () => void {
  useUIStore.getState().applyAppearance();
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (useUIStore.getState().theme === 'system') useUIStore.getState().applyAppearance();
  };
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}
