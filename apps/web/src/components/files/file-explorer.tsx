"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronRight, ChevronsDownUp, File, Folder, FolderOpen, Link2Off, Loader2, PanelRightClose, RefreshCw, Search, Settings2, X } from "lucide-react";
import type { FsEntry } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { RECENT_MS, useFiles } from "@/store/files";
import { IgnoredDirsDialog } from "./ignored-dirs-dialog";

type Row =
  | { type: "entry"; entry: FsEntry; depth: number; expanded: boolean }
  | { type: "status"; key: string; depth: number; text: string; tone?: "error" | "muted" }
  | { type: "more"; key: string; depth: number; dir: string; remaining: number; loading: boolean };

const ROW_H = 26;

export function FileExplorer({ repoId, available, onHide }: { repoId: string; available: boolean; onHide: () => void }) {
  const { dirs, expanded, recent, open, search, setRepo, loadDir, toggleDir, collapseAll, refresh, openFile, setSearch } = useFiles();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRepo(available ? repoId : null);
  }, [repoId, available, setRepo]);
  useEffect(() => () => useFiles.getState().setRepo(null), []);

  const expandedSet = useMemo(() => new Set(expanded[repoId] ?? []), [expanded, repoId]);

  // Flatten the visible part of the tree into rows for the virtual list.
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const walk = (path: string, depth: number) => {
      const d = dirs[path];
      if (!d || (d.loading && d.entries.length === 0)) {
        out.push({ type: "status", key: `${path}:loading`, depth, text: "Loading…", tone: "muted" });
        return;
      }
      if (d.error && d.entries.length === 0) {
        out.push({ type: "status", key: `${path}:error`, depth, text: d.error, tone: "error" });
        return;
      }
      if (d.entries.length === 0) {
        out.push({ type: "status", key: `${path}:empty`, depth, text: d.hidden ? `Empty (${d.hidden} ignored)` : "Empty", tone: "muted" });
        return;
      }
      for (const entry of d.entries) {
        const isOpen = entry.kind === "dir" && expandedSet.has(entry.path);
        out.push({ type: "entry", entry, depth, expanded: isOpen });
        if (isOpen) walk(entry.path, depth + 1);
      }
      if (d.nextOffset !== null) out.push({ type: "more", key: `${path}:more`, depth, dir: path, remaining: d.total - d.entries.length, loading: d.loading });
    };
    walk("", 0);
    return out;
  }, [dirs, expandedSet]);

  const searching = search.query.trim().length > 0;
  const virtualizer = useVirtualizer({
    count: searching ? search.results.length : rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_H,
    overscan: 12,
  });

  const now = Date.now();
  const isRecent = (p: string) => (recent[p] ?? 0) > now - RECENT_MS;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-1 border-b pr-1.5 pl-3">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Files</span>
        <div className="ml-auto flex">
          <Button size="icon-xs" variant="ghost" aria-label="Refresh" title="Refresh" onClick={refresh} disabled={!available}>
            <RefreshCw />
          </Button>
          <Button size="icon-xs" variant="ghost" aria-label="Collapse all" title="Collapse all" onClick={collapseAll} disabled={!available}>
            <ChevronsDownUp />
          </Button>
          <Button size="icon-xs" variant="ghost" aria-label="Ignored folders" title="Ignored folders" onClick={() => setSettingsOpen(true)}>
            <Settings2 />
          </Button>
          <Button size="icon-xs" variant="ghost" aria-label="Hide files" title="Hide files" onClick={onHide}>
            <PanelRightClose />
          </Button>
        </div>
      </div>

      <div className="relative shrink-0 border-b px-2 py-1.5">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          value={search.query}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setSearch("")}
          placeholder="Search files by name"
          aria-label="Search files"
          disabled={!available}
          className="h-7 w-full rounded-md border bg-transparent pr-7 pl-7 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-ring"
        />
        {searching && (
          <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="absolute top-1/2 right-3.5 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            {search.loading ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}
          </button>
        )}
      </div>

      {!available ? (
        <p className="px-3 pt-3 text-xs text-muted-foreground">Repository folder is missing.</p>
      ) : (
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto py-1" role="tree" aria-label="Repository files">
          {searching && !search.loading && search.results.length === 0 && (
            <p className="px-3 py-2 text-xs text-muted-foreground">{search.error ?? "No matching files"}</p>
          )}
          <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
            {virtualizer.getVirtualItems().map((v) => {
              const style = { position: "absolute" as const, top: 0, left: 0, right: 0, height: v.size, transform: `translateY(${v.start}px)` };
              if (searching) {
                const r = search.results[v.index]!;
                return (
                  <SearchRow
                    key={r.path}
                    style={style}
                    entry={r}
                    active={open?.path === r.path}
                    onOpen={() => {
                      if (r.kind === "dir") {
                        // Reveal the directory in the tree.
                        const parts = r.path.split("/");
                        for (let i = 1; i <= parts.length; i++) {
                          const p = parts.slice(0, i).join("/");
                          if (!useFiles.getState().expanded[repoId]?.includes(p)) toggleDir(p);
                        }
                        setSearch("");
                      } else openFile(r.path);
                    }}
                  />
                );
              }
              const row = rows[v.index]!;
              if (row.type === "status") {
                return (
                  <div key={row.key} style={{ ...style, paddingLeft: 12 + row.depth * 14 + 18 }} className={`flex items-center text-xs ${row.tone === "error" ? "text-red-300" : "text-muted-foreground"}`}>
                    <span className="truncate">{row.text}</span>
                  </div>
                );
              }
              if (row.type === "more") {
                return (
                  <button key={row.key} type="button" style={{ ...style, paddingLeft: 12 + row.depth * 14 + 18 }} onClick={() => loadDir(row.dir, { more: true })} className="flex items-center gap-1 text-left text-xs text-muted-foreground hover:text-foreground">
                    {row.loading && <Loader2 className="size-3 animate-spin" />} Show {row.remaining.toLocaleString()} more…
                  </button>
                );
              }
              const { entry, depth } = row;
              return (
                <TreeRow
                  key={entry.path}
                  style={style}
                  entry={entry}
                  depth={depth}
                  expanded={row.expanded}
                  active={open?.path === entry.path}
                  recent={isRecent(entry.path)}
                  onClick={() => (entry.kind === "dir" ? toggleDir(entry.path) : entry.kind === "file" ? openFile(entry.path) : undefined)}
                />
              );
            })}
          </div>
          {searching && search.truncated && <p className="px-3 py-2 text-[11px] text-muted-foreground">Showing the first matches. Refine your search to see more.</p>}
        </div>
      )}
      <IgnoredDirsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}

function TreeRow(props: {
  entry: FsEntry;
  depth: number;
  expanded: boolean;
  active: boolean;
  recent: boolean;
  style: React.CSSProperties;
  onClick: () => void;
}) {
  const { entry, depth, expanded, active, recent, style, onClick } = props;
  const inert = entry.kind === "symlink" || entry.kind === "other";
  return (
    <button
      type="button"
      role="treeitem"
      aria-expanded={entry.kind === "dir" ? expanded : undefined}
      aria-selected={active}
      data-path={entry.path}
      title={inert ? `${entry.path} (${entry.kind === "symlink" ? "link outside the repository or broken" : "special file"})` : entry.path}
      disabled={inert}
      onClick={onClick}
      style={{ ...style, paddingLeft: 8 + depth * 14 }}
      className={`flex items-center gap-1 pr-2 text-left text-[13px] ${
        active ? "bg-muted text-foreground" : inert ? "text-muted-foreground/60" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
      }`}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">
        {entry.kind === "dir" && <ChevronRight className={`size-3.5 transition-transform ${expanded ? "rotate-90" : ""}`} />}
      </span>
      {entry.kind === "dir" ? (
        expanded ? <FolderOpen className="size-3.5 shrink-0 text-sky-400/80" /> : <Folder className="size-3.5 shrink-0 text-sky-400/80" />
      ) : entry.kind === "symlink" ? (
        <Link2Off className="size-3.5 shrink-0" />
      ) : (
        <File className="size-3.5 shrink-0 opacity-70" />
      )}
      <span className={`min-w-0 flex-1 truncate ${recent ? "text-amber-300" : ""}`}>{entry.name}</span>
      {recent && <span className="size-1.5 shrink-0 rounded-full bg-amber-400" aria-label="Recently changed" />}
    </button>
  );
}

function SearchRow({ entry, active, style, onOpen }: { entry: FsEntry; active: boolean; style: React.CSSProperties; onOpen: () => void }) {
  const dir = entry.path.includes("/") ? entry.path.slice(0, entry.path.lastIndexOf("/")) : "";
  return (
    <button
      type="button"
      title={entry.path}
      onClick={onOpen}
      style={style}
      className={`flex items-center gap-1.5 px-3 text-left text-[13px] ${active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"}`}
    >
      {entry.kind === "dir" ? <Folder className="size-3.5 shrink-0 text-sky-400/80" /> : <File className="size-3.5 shrink-0 opacity-70" />}
      <span className="shrink-0 text-foreground/90">{entry.name}</span>
      <span className="min-w-0 truncate text-xs text-muted-foreground/70">{dir}</span>
    </button>
  );
}
