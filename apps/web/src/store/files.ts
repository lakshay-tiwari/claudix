"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { FsChange, FsEntry, FsFileResponse, FsListResponse, FsSearchResponse, SettingsResponse } from "@claudix/shared";
import { api, errorMessage } from "@/lib/api";
import { onServerMessage, onSocketOpen, useConnection } from "./connection";

export interface DirState {
  entries: FsEntry[];
  total: number;
  hidden: number;
  nextOffset: number | null;
  loading: boolean;
  error: string | null;
}

export interface OpenFile {
  repoId: string;
  path: string;
  loading: boolean;
  error: string | null;
  data: FsFileResponse | null;
  /** Deleted on disk while open. */
  deleted?: boolean;
}

interface SearchState {
  query: string;
  loading: boolean;
  error: string | null;
  results: FsEntry[];
  truncated: boolean;
}

interface FilesState {
  /** Directory cache for the active repository, keyed by repo-relative path ("" = root). */
  repoId: string | null;
  dirs: Record<string, DirState>;
  /** Expanded directories per repository (persisted). */
  expanded: Record<string, string[]>;
  /** Paths changed recently → time of change (ms). */
  recent: Record<string, number>;
  open: OpenFile | null;
  search: SearchState;
  ignoredDirs: string[] | null;
  panelWidth: number;
  panelOpen: boolean;

  setRepo: (repoId: string | null) => void;
  loadDir: (path: string, opts?: { more?: boolean }) => Promise<void>;
  toggleDir: (path: string) => void;
  collapseAll: () => void;
  refresh: () => void;
  openFile: (path: string) => void;
  closeFile: () => void;
  setSearch: (query: string) => void;
  loadSettings: () => Promise<void>;
  saveIgnoredDirs: (dirs: string[]) => Promise<void>;
  setPanelWidth: (w: number) => void;
  setPanelOpen: (open: boolean) => void;
}

export const RECENT_MS = 15_000;
const parentOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const enc = encodeURIComponent;

let dirSeq: Record<string, number> = {};
let searchSeq = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
const reloadTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const useFiles = create<FilesState>()(
  persist(
    (set, get) => {
      const expandedFor = (repoId: string | null) => (repoId ? (get().expanded[repoId] ?? []) : []);

      /** Tell the server which directories to watch: the root plus every expanded directory. */
      function syncWatch() {
        const { repoId } = get();
        const { send } = useConnection.getState();
        if (repoId) send({ type: "fs.watch", repoId, dirs: ["", ...expandedFor(repoId)] });
      }

      function patchDir(path: string, fn: (d: DirState) => DirState) {
        set((s) => {
          const d = s.dirs[path];
          return d ? { dirs: { ...s.dirs, [path]: fn(d) } } : {};
        });
      }

      async function fetchFile(repoId: string, path: string, quiet: boolean) {
        if (!quiet) set({ open: { repoId, path, loading: true, error: null, data: null } });
        try {
          const data = await api<FsFileResponse>(`/repos/${enc(repoId)}/fs/file?path=${enc(path)}`);
          if (get().open?.path === path && get().open?.repoId === repoId) set({ open: { repoId, path, loading: false, error: null, data } });
        } catch (err) {
          const cur = get().open;
          if (cur?.path !== path || cur.repoId !== repoId) return;
          // Keep the last content visible if it vanished while open.
          if (quiet && cur.data) set({ open: { ...cur, deleted: true } });
          else set({ open: { repoId, path, loading: false, error: errorMessage(err), data: null } });
        }
      }

      function scheduleReload(path: string) {
        clearTimeout(reloadTimers.get(path));
        reloadTimers.set(
          path,
          setTimeout(() => {
            reloadTimers.delete(path);
            if (get().dirs[path]) void get().loadDir(path);
          }, 200),
        );
      }

      function onChanges(repoId: string, changes: FsChange[]) {
        if (repoId !== get().repoId) return;
        const now = Date.now();
        const recent = { ...get().recent };
        const dirsToReload = new Set<string>();
        let openChanged: "changed" | "deleted" | null = null;
        const open = get().open;
        for (const c of changes) {
          dirsToReload.add(parentOf(c.path));
          if (c.event === "unlinkDir") {
            // Forget cached listings under a removed directory.
            set((s) => ({ dirs: Object.fromEntries(Object.entries(s.dirs).filter(([k]) => k !== c.path && !k.startsWith(c.path + "/"))) }));
          }
          if (c.event !== "unlink" && c.event !== "unlinkDir") {
            recent[c.path] = now;
            // Mark collapsed ancestors so the change is visible from above.
            for (let p = parentOf(c.path); p; p = parentOf(p)) recent[p] = now;
          } else delete recent[c.path];
          if (open && open.repoId === repoId && (c.path === open.path || open.path.startsWith(c.path + "/"))) {
            openChanged = c.event === "unlink" || c.event === "unlinkDir" ? "deleted" : "changed";
          }
        }
        set({ recent });
        dirsToReload.forEach(scheduleReload);
        if (openChanged === "changed" && open) void fetchFile(open.repoId, open.path, true);
        if (openChanged === "deleted" && open) set({ open: { ...open, deleted: true } });
      }

      onServerMessage((msg) => {
        if (msg.type === "fs.changed") onChanges(msg.repoId, msg.changes);
      });
      onSocketOpen(() => {
        syncWatch();
        // Changes may have happened while disconnected.
        if (get().repoId) get().refresh();
      });
      // Expire "recently changed" marks.
      if (typeof window !== "undefined") {
        setInterval(() => {
          const cutoff = Date.now() - RECENT_MS;
          const recent = get().recent;
          if (Object.values(recent).some((t) => t < cutoff)) set({ recent: Object.fromEntries(Object.entries(recent).filter(([, t]) => t >= cutoff)) });
        }, 3000);
      }

      return {
        repoId: null,
        dirs: {},
        expanded: {},
        recent: {},
        open: null,
        search: { query: "", loading: false, error: null, results: [], truncated: false },
        ignoredDirs: null,
        panelWidth: 300,
        panelOpen: true,

        setRepo: (repoId) => {
          const prev = get().repoId;
          if (prev === repoId) return;
          if (prev) useConnection.getState().send({ type: "fs.unwatch", repoId: prev });
          dirSeq = {};
          set({ repoId, dirs: {}, recent: {}, open: null, search: { query: "", loading: false, error: null, results: [], truncated: false } });
          if (!repoId) return;
          void get().loadDir("");
          for (const p of expandedFor(repoId)) void get().loadDir(p);
          syncWatch();
        },

        loadDir: async (path, opts) => {
          const repoId = get().repoId;
          if (!repoId) return;
          const more = opts?.more && get().dirs[path]?.nextOffset != null;
          const offset = more ? get().dirs[path]!.nextOffset! : 0;
          const seq = (dirSeq[path] = (dirSeq[path] ?? 0) + 1);
          set((s) => {
            const prev: DirState = s.dirs[path] ?? { entries: [], total: 0, hidden: 0, nextOffset: null, error: null, loading: false };
            return { dirs: { ...s.dirs, [path]: { ...prev, loading: true } } };
          });
          try {
            // A refresh re-reads as many entries as were showing, so "load more" pages aren't lost.
            const shown = get().dirs[path]?.entries.length ?? 0;
            const limit = more ? 500 : Math.min(Math.max(shown, 500), 2000);
            const res = await api<FsListResponse>(`/repos/${enc(repoId)}/fs/list?path=${enc(path)}&offset=${offset}&limit=${limit}`);
            if (seq !== dirSeq[path] || repoId !== get().repoId) return;
            patchDir(path, (d) => ({
              entries: more ? [...d.entries, ...res.entries] : res.entries,
              total: res.total,
              hidden: res.hidden,
              nextOffset: res.nextOffset,
              loading: false,
              error: null,
            }));
          } catch (err) {
            if (seq !== dirSeq[path] || repoId !== get().repoId) return;
            patchDir(path, (d) => ({ ...d, loading: false, error: errorMessage(err) }));
            // A vanished directory shouldn't stay expanded.
            if (path && /not found/i.test(errorMessage(err))) {
              set((s) => ({ expanded: { ...s.expanded, [repoId]: (s.expanded[repoId] ?? []).filter((p) => p !== path) } }));
              syncWatch();
            }
          }
        },

        toggleDir: (path) => {
          const repoId = get().repoId;
          if (!repoId) return;
          const cur = expandedFor(repoId);
          const open = cur.includes(path);
          // Collapsing also collapses descendants, keeping the watch set small.
          const next = open ? cur.filter((p) => p !== path && !p.startsWith(path + "/")) : [...cur, path];
          set((s) => ({ expanded: { ...s.expanded, [repoId]: next } }));
          if (!open && !get().dirs[path]) void get().loadDir(path);
          syncWatch();
        },

        collapseAll: () => {
          const repoId = get().repoId;
          if (!repoId) return;
          set((s) => ({ expanded: { ...s.expanded, [repoId]: [] } }));
          syncWatch();
        },

        refresh: () => {
          const repoId = get().repoId;
          if (!repoId) return;
          void get().loadDir("");
          for (const p of expandedFor(repoId)) void get().loadDir(p);
          const open = get().open;
          if (open) void fetchFile(open.repoId, open.path, true);
        },

        openFile: (path) => {
          const repoId = get().repoId;
          if (repoId) void fetchFile(repoId, path, false);
        },

        closeFile: () => set({ open: null }),

        setSearch: (query) => {
          const repoId = get().repoId;
          clearTimeout(searchTimer);
          const seq = ++searchSeq;
          if (!query.trim() || !repoId) {
            set({ search: { query, loading: false, error: null, results: [], truncated: false } });
            return;
          }
          set((s) => ({ search: { ...s.search, query, loading: true, error: null } }));
          searchTimer = setTimeout(async () => {
            try {
              const res = await api<FsSearchResponse>(`/repos/${enc(repoId)}/fs/search?q=${enc(query.trim())}`);
              if (seq === searchSeq) set({ search: { query, loading: false, error: null, results: res.results, truncated: res.truncated } });
            } catch (err) {
              if (seq === searchSeq) set((s) => ({ search: { ...s.search, loading: false, error: errorMessage(err) } }));
            }
          }, 200);
        },

        loadSettings: async () => {
          const res = await api<SettingsResponse>("/settings");
          set({ ignoredDirs: res.ignoredDirs });
        },

        saveIgnoredDirs: async (dirs) => {
          const res = await api<SettingsResponse>("/settings/ignored-dirs", { method: "PUT", json: { ignoredDirs: dirs } });
          set({ ignoredDirs: res.ignoredDirs });
          get().refresh();
          const q = get().search.query;
          if (q) get().setSearch(q);
        },

        setPanelWidth: (w) => set({ panelWidth: Math.round(Math.min(Math.max(w, 220), 640)) }),
        setPanelOpen: (open) => set({ panelOpen: open }),
      };
    },
    {
      name: "claudix.files",
      partialize: (s) => ({ expanded: s.expanded, panelWidth: s.panelWidth, panelOpen: s.panelOpen }),
    },
  ),
);
