import { create } from 'zustand';
import { api, ApiError } from '../services/api';
import type { Preferences, PreferencesUpdate } from '../types';
import { useUIStore } from './uiStore';

interface PreferencesState {
  preferences: Preferences | null;
  loading: boolean;
  loaded: boolean;
  saving: boolean;
  error: string | null;
  load: () => Promise<void>;
  update: (patch: PreferencesUpdate) => Promise<Preferences | null>;
  apply: (preferences: Preferences) => void;
}

function applyToUI(preferences: Preferences) {
  const ui = useUIStore.getState();
  ui.setTheme(preferences.theme);
  ui.setAnimationIntensity(preferences.animation_intensity);
  ui.setGlassTransparency(preferences.glass_transparency);
  ui.setTextScale(preferences.text_scale);
}

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  preferences: null,
  loading: false,
  loaded: false,
  saving: false,
  error: null,

  apply: (preferences) => {
    set({ preferences });
    applyToUI(preferences);
  },

  load: async () => {
    if (get().loading) return;
    set({ loading: true, error: null });
    try {
      const preferences = await api.getPreferences();
      get().apply(preferences);
      set({ loaded: true, loading: false });
    } catch (error) {
      set({
        loading: false,
        error: error instanceof Error ? error.message : 'Could not load preferences.',
      });
    }
  },

  update: async (patch) => {
    const previous = get().preferences;
    if (previous) {
      const optimistic = { ...previous, ...patch } as Preferences;
      get().apply(optimistic);
    }
    set({ saving: true });
    try {
      const updated = await api.updatePreferences(patch);
      get().apply(updated);
      set({ saving: false, error: null });
      return updated;
    } catch (error) {
      if (previous) get().apply(previous);
      const message = error instanceof ApiError ? error.message : 'Could not save that preference.';
      set({ saving: false, error: message });
      useUIStore.getState().pushToast({ type: 'error', title: 'Preference not saved', message });
      return null;
    }
  },
}));
