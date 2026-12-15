import { create } from 'zustand';
import { ApiError, api } from '../services/api';
import type { Health, Stats, User } from '../types';

interface SystemState {
  health: Health | null;
  stats: Stats | null;
  user: User | null;
  healthLoading: boolean;
  healthError: string | null;
  lastChecked: number | null;
  /** True when this browser has a real signed-in account (not the demo profile). */
  authenticated: boolean;
  /** True when the API rejected an anonymous request in AUTH_REQUIRED mode. */
  authRequired: boolean;
  authChecked: boolean;
  refresh: () => Promise<void>;
  refreshStats: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

export const useSystemStore = create<SystemState>((set, get) => ({
  health: null,
  stats: null,
  user: null,
  healthLoading: false,
  healthError: null,
  lastChecked: null,
  authenticated: false,
  authRequired: false,
  authChecked: false,

  refresh: async () => {
    if (get().healthLoading) return;
    set({ healthLoading: true });
    try {
      const health = await api.health();
      set({ health, healthError: null, healthLoading: false, lastChecked: Date.now() });
    } catch (error) {
      set({
        healthLoading: false,
        healthError: error instanceof Error ? error.message : 'Backend unreachable.',
      });
    }

    let authRequired = false;
    try {
      const [user, session] = await Promise.all([api.me(), api.authSession()]);
      set({ user, authenticated: session.authenticated, authRequired: false });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) authRequired = true;
      set({ user: null, authenticated: false, authRequired });
    }

    if (!authRequired) {
      try {
        const stats = await api.stats();
        set({ stats });
      } catch {
        // Stats are non-critical; other views will retry.
      }
    }
    set({ authChecked: true });
  },

  refreshStats: async () => {
    try {
      const stats = await api.stats();
      set({ stats });
    } catch {
      // Stats are non-critical.
    }
  },

  refreshUser: async () => {
    try {
      const [user, session] = await Promise.all([api.me(), api.authSession()]);
      set({
        user,
        authenticated: session.authenticated,
        authRequired: false,
        authChecked: true,
      });
    } catch (error) {
      set({
        user: null,
        authenticated: false,
        authRequired: error instanceof ApiError && error.status === 401,
        authChecked: true,
      });
    }
  },
}));
