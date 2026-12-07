"use client";

import { create } from "zustand";
import { DEFAULT_UI, sanitizeUi, type SettingsResponse, type UiPreferences } from "@claudix/shared";
import { api } from "@/lib/api";

/** localStorage copy of the preferences, read before first paint (see app/layout.tsx). */
export const UI_CACHE_KEY = "claudix.ui";

interface UiState {
  prefs: UiPreferences;
  /** Server preferences have been loaded (they win over the local copy). */
  synced: boolean;
  saveError: string | null;
  /** Apply the browser's saved copy. Call after hydration, never during render. */
  restoreCached: () => void;
  load: () => Promise<void>;
  update: (patch: Partial<UiPreferences>) => void;
}

function readCache(): UiPreferences {
  if (typeof window === "undefined") return DEFAULT_UI;
  try {
    return sanitizeUi(JSON.parse(localStorage.getItem(UI_CACHE_KEY) ?? "null"));
  } catch {
    return DEFAULT_UI;
  }
}

function apply(p: UiPreferences) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", p.theme === "dark");
  root.style.setProperty("--ui-font-size", String(p.fontSize));
  // Panel layout is applied through CSS so server and client render identical markup.
  root.style.setProperty("--sidebar-w", `${p.sidebarWidth}px`);
  root.style.setProperty("--explorer-w", `${p.explorerWidth}px`);
  root.dataset.sidebar = p.showSidebar ? "shown" : "hidden";
  root.dataset.explorer = p.showExplorer ? "shown" : "hidden";
  try {
    localStorage.setItem(UI_CACHE_KEY, JSON.stringify(p));
  } catch {
    // storage full or disabled: the server copy still persists
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let pendingPatch: Partial<UiPreferences> = {};

export const useUi = create<UiState>()((set, get) => ({
  prefs: DEFAULT_UI,
  synced: false,
  saveError: null,

  restoreCached: () => {
    if (get().synced) return;
    const prefs = sanitizeUi({ ...readCache(), ...pendingPatch });
    set({ prefs });
    apply(prefs);
  },

  load: async () => {
    try {
      const res = await api<SettingsResponse>("/settings");
      // Keep any change made before the response arrived.
      const prefs = sanitizeUi({ ...res.ui, ...pendingPatch });
      set({ prefs, synced: true });
      apply(prefs);
    } catch {
      // Server unreachable: keep using the local copy.
      apply(get().prefs);
    }
  },

  update: (patch) => {
    const prefs = sanitizeUi({ ...get().prefs, ...patch });
    set({ prefs });
    apply(prefs);
    pendingPatch = { ...pendingPatch, ...patch };
    clearTimeout(saveTimer);
    // Debounced: dragging a panel edge shouldn't write the config file on every frame.
    saveTimer = setTimeout(async () => {
      const body = pendingPatch;
      pendingPatch = {};
      try {
        await api<SettingsResponse>("/settings/ui", { method: "PUT", json: body });
        set({ saveError: null });
      } catch {
        set({ saveError: "Preferences couldn't be saved to the server; they're kept in this browser." });
      }
    }, 500);
  },
}));
