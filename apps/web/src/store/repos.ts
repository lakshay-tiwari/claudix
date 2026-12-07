"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AddRepositoryRequest, ListRepositoriesResponse, Repository, RepositoryWithStatus } from "@claudix/shared";
import { api } from "@/lib/api";
import { useSessions } from "./sessions";

interface ReposState {
  repositories: RepositoryWithStatus[];
  loaded: boolean;
  loadError: string | null;
  /** Selected repository. Its ID (never its path) is what gets sent to the server. */
  activeRepoId: string | null;
  load: () => Promise<void>;
  add: (req: AddRepositoryRequest) => Promise<Repository>;
  remove: (id: string) => Promise<void>;
  select: (id: string | null) => void;
  /** The "add repository" folder picker (opened from the sidebar nav or the section header). */
  pickerOpen: boolean;
  setPickerOpen: (open: boolean) => void;
}

export const useRepos = create<ReposState>()(
  persist(
    (set, get) => ({
      repositories: [],
      loaded: false,
      loadError: null,
      activeRepoId: null,

      load: async () => {
        try {
          const { repositories } = await api<ListRepositoriesResponse>("/repos");
          const active = get().activeRepoId;
          set({
            repositories,
            loaded: true,
            loadError: null,
            // Drop a remembered selection that no longer exists.
            activeRepoId: repositories.some((r) => r.id === active) ? active : (repositories[0]?.id ?? null),
          });
        } catch (err) {
          set({ loaded: true, loadError: err instanceof Error ? err.message : String(err) });
        }
      },

      add: async (req) => {
        const repo = await api<Repository>("/repos", { method: "POST", json: req });
        set((s) => ({ repositories: [...s.repositories, { ...repo, available: true }], activeRepoId: repo.id }));
        useSessions.getState().setExpanded(repo.id, true);
        return repo;
      },

      remove: async (id) => {
        await api<void>(`/repos/${encodeURIComponent(id)}`, { method: "DELETE" });
        set((s) => {
          const repositories = s.repositories.filter((r) => r.id !== id);
          return {
            repositories,
            activeRepoId: s.activeRepoId === id ? (repositories[0]?.id ?? null) : s.activeRepoId,
          };
        });
      },

      select: (id) => set({ activeRepoId: id }),
      pickerOpen: false,
      setPickerOpen: (open) => set({ pickerOpen: open }),
    }),
    { name: "claudix.repos", partialize: (s) => ({ activeRepoId: s.activeRepoId }) },
  ),
);

export function useActiveRepo(): RepositoryWithStatus | null {
  return useRepos((s) => s.repositories.find((r) => r.id === s.activeRepoId) ?? null);
}
