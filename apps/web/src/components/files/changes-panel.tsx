"use client";

import { useEffect, useMemo } from "react";
import { GitBranch, Loader2, RefreshCw, Sparkles } from "lucide-react";
import type { GitFileStatus } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { useChanges } from "@/store/changes";
import { useChat } from "@/store/chat";
import { useFiles } from "@/store/files";

const BADGE: Record<GitFileStatus["kind"], { letter: string; className: string; label: string }> = {
  modified: { letter: "M", className: "text-warn", label: "Modified" },
  added: { letter: "A", className: "text-ok", label: "Added" },
  untracked: { letter: "U", className: "text-ok", label: "Untracked" },
  deleted: { letter: "D", className: "text-danger", label: "Deleted" },
  renamed: { letter: "R", className: "text-folder", label: "Renamed" },
  conflicted: { letter: "!", className: "text-danger", label: "Conflict" },
};

const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"]);

/** Files Claude edited in the active conversation, as repository-relative paths. */
function useClaudeTouched(repoId: string, repoPath: string): string[] {
  const conv = useChat((s) => (s.activeId ? s.conversations[s.activeId] : undefined));
  return useMemo(() => {
    if (!conv || conv.repoId !== repoId) return [];
    const out = new Set<string>();
    for (const item of conv.items) {
      if (item.kind !== "tool" || !EDIT_TOOLS.has(item.name) || item.status !== "done") continue;
      const input = item.input as { file_path?: unknown; notebook_path?: unknown } | null;
      const p = typeof input?.file_path === "string" ? input.file_path : typeof input?.notebook_path === "string" ? input.notebook_path : null;
      if (!p) continue;
      const rel = p.startsWith(repoPath + "/") ? p.slice(repoPath.length + 1) : p.startsWith("/") ? null : p;
      if (rel) out.add(rel);
    }
    return [...out];
  }, [conv, repoId, repoPath]);
}

function FileRow({ path, from, badge, onOpen, openable }: { path: string; from?: string; badge?: (typeof BADGE)[keyof typeof BADGE]; onOpen: () => void; openable: boolean }) {
  const name = path.split("/").pop();
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!openable}
      title={from ? `${from} → ${path}` : path}
      className="flex w-full items-center gap-2 px-3 py-1 text-left text-[13px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground disabled:opacity-60 disabled:hover:bg-transparent"
    >
      <span className="shrink-0 text-foreground/90">{name}</span>
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground/70">{dir}</span>
      {badge && (
        <span className={`w-3 shrink-0 text-center font-mono text-[11px] font-semibold ${badge.className}`} title={badge.label}>
          {badge.letter}
        </span>
      )}
    </button>
  );
}

export function ChangesPanel({ repoId, repoPath, available }: { repoId: string; repoPath: string; available: boolean }) {
  const { status, loading, error, setRepo, refresh } = useChanges();
  const openFile = useFiles((s) => s.openFile);
  const touched = useClaudeTouched(repoId, repoPath);

  useEffect(() => {
    setRepo(available ? repoId : null);
  }, [repoId, available, setRepo]);
  useEffect(() => {
    const onFocus = () => useChanges.getState().refreshSoon();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const byPath = useMemo(() => new Map((status?.files ?? []).map((f) => [f.path, f])), [status]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1.5 border-b pr-1.5 pl-3 text-xs text-muted-foreground">
        {status?.git ? (
          <>
            <GitBranch className="size-3.5" />
            <span className="truncate font-mono">{status.branch ?? "detached"}</span>
            <span className="shrink-0">· {status.files.length === 0 ? "clean" : `${status.files.length}${status.truncated ? "+" : ""} changed`}</span>
          </>
        ) : status ? (
          <span>Not a git repository</span>
        ) : null}
        <Button size="icon-xs" variant="ghost" className="ml-auto" aria-label="Refresh changes" title="Refresh" onClick={() => void refresh()} disabled={!available}>
          {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {!available && <p className="px-3 py-2 text-xs text-muted-foreground">Repository folder is missing.</p>}
        {error && <p className="px-3 py-2 text-xs text-danger">{error}</p>}

        {touched.length > 0 && (
          <section className="pb-2">
            <h3 className="flex items-center gap-1.5 px-3 pt-1 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              <Sparkles className="size-3 text-brand" /> Edited in this conversation
            </h3>
            {touched.map((p) => {
              const g = byPath.get(p);
              return <FileRow key={p} path={p} badge={g ? BADGE[g.kind] : undefined} openable={g?.kind !== "deleted"} onOpen={() => openFile(p)} />;
            })}
          </section>
        )}

        {status?.git && (
          <section>
            <h3 className="px-3 pt-1 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Working tree</h3>
            {status.files.length === 0 ? (
              <p className="px-3 py-1 text-xs text-muted-foreground">No uncommitted changes.</p>
            ) : (
              status.files.map((f) => (
                <FileRow key={f.path} path={f.path} from={f.from} badge={BADGE[f.kind]} openable={f.kind !== "deleted" && !f.path.endsWith("/")} onOpen={() => openFile(f.path)} />
              ))
            )}
            {status.truncated && <p className="px-3 py-1 text-[11px] text-muted-foreground">Showing the first 1,000 changes.</p>}
          </section>
        )}
      </div>
    </div>
  );
}
