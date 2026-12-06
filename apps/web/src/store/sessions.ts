"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ListSessionsResponse, SessionSummary } from "@claudix/shared";
import { api, errorMessage } from "@/lib/api";

interface RepoSessions {
  sessions: SessionSummary[];
  loading: boolean;
  error: string | null;
  loaded: boolean;
}

interface SessionsState {
  byRepo: Record<string, RepoSessions>;
  /** Which repositories are expanded in the sidebar. */
  expanded: Record<string, boolean>;
  load: (repoId: string) => Promise<void>;
  /** Reload soon, coalescing bursts (e.g. several turns finishing). */
  refreshSoon: (repoId: string) => void;
  setExpanded: (repoId: string, open: boolean) => void;
}

const inflight = new Map<string, Promise<void>>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Session list per repository, read from Claude Code's storage via the server. */
export const useSessions = create<SessionsState>()(
  persist(
    (set, get) => ({
      byRepo: {},
      expanded: {},

      load: (repoId) => {
        const existing = inflight.get(repoId);
        if (existing) return existing;
        set((s) => {
          const prev = s.byRepo[repoId] ?? { sessions: [], loaded: false, error: null, loading: false };
          return { byRepo: { ...s.byRepo, [repoId]: { ...prev, loading: true } } };
        });
        const p: Promise<void> = api<ListSessionsResponse>(`/repos/${encodeURIComponent(repoId)}/sessions`)
          .then(
            (res) =>
              set((s) => ({ byRepo: { ...s.byRepo, [repoId]: { sessions: res.sessions, loading: false, error: null, loaded: true } } })),
            (err: unknown) =>
              set((s) => ({
                byRepo: { ...s.byRepo, [repoId]: { sessions: s.byRepo[repoId]?.sessions ?? [], loading: false, loaded: true, error: errorMessage(err) } },
              })),
          )
          .then(() => undefined)
          .finally(() => inflight.delete(repoId));
        inflight.set(repoId, p);
        return p;
      },

      refreshSoon: (repoId) => {
        clearTimeout(timers.get(repoId));
        timers.set(
          repoId,
          setTimeout(() => {
            timers.delete(repoId);
            void get().load(repoId);
          }, 600),
        );
      },

      setExpanded: (repoId, open) => set((s) => ({ expanded: { ...s.expanded, [repoId]: open } })),
    }),
    { name: "claudix.sessions", partialize: (s) => ({ expanded: s.expanded }) },
  ),
);
