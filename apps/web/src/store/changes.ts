"use client";

import { create } from "zustand";
import type { GitStatusResponse } from "@claudix/shared";
import { api, errorMessage } from "@/lib/api";
import { onServerMessage } from "./connection";

interface ChangesState {
  repoId: string | null;
  status: GitStatusResponse | null;
  loading: boolean;
  error: string | null;
  setRepo: (repoId: string | null) => void;
  refresh: () => Promise<void>;
  refreshSoon: () => void;
}

let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** `git status` of the active repository, refreshed when files change or a Claude turn ends. */
export const useChanges = create<ChangesState>()((set, get) => {
  onServerMessage((msg) => {
    const repoId = get().repoId;
    if (!repoId) return;
    if (msg.type === "fs.changed" && msg.repoId === repoId) get().refreshSoon();
    if (msg.type === "chat.event" && msg.event.kind === "result") get().refreshSoon();
  });

  return {
    repoId: null,
    status: null,
    loading: false,
    error: null,

    setRepo: (repoId) => {
      if (repoId === get().repoId) return;
      seq++;
      set({ repoId, status: null, error: null, loading: false });
      if (repoId) void get().refresh();
    },

    refresh: async () => {
      const repoId = get().repoId;
      if (!repoId) return;
      const my = ++seq;
      set({ loading: true });
      try {
        const status = await api<GitStatusResponse>(`/repos/${encodeURIComponent(repoId)}/git/status`);
        if (my === seq) set({ status, loading: false, error: null });
      } catch (err) {
        if (my === seq) set({ loading: false, error: errorMessage(err) });
      }
    },

    refreshSoon: () => {
      clearTimeout(timer);
      timer = setTimeout(() => void get().refresh(), 700);
    },
  };
});
