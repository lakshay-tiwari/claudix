"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronRight, ChevronsDownUp, File, Folder, FolderOpen, Link2Off, Loader2, RefreshCw, Search, Settings2, Upload, X } from "lucide-react";
import type { FsEntry } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api";
import { droppedFiles, isFileDrag, uploadFile } from "@/lib/upload";
import { RECENT_MS, useFiles } from "@/store/files";
import { IgnoredDirsDialog } from "./ignored-dirs-dialog";

type Row =
  | { type: "entry"; entry: FsEntry; depth: number; expanded: boolean }
  | { type: "status"; key: string; depth: number; text: string; tone?: "error" | "muted" }
  | { type: "more"; key: string; depth: number; dir: string; remaining: number; loading: boolean };

const ROW_H = 26;

export function FileExplorer({ repoId, available }: { repoId: string; available: boolean }) {
  const { dirs, expanded, recent, open, search, setRepo, loadDir, toggleDir, collapseAll, refresh, openFile, setSearch } = useFiles();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** Folder files would be dropped into ("" = repository root), while dragging files over the tree. */
  const [dropDir, setDropDir] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<{ text: string; tone: "muted" | "error" } | null>(null);

  /** Folder under the pointer: a folder row itself, a file row's parent folder, or the root. */
  const dirAt = (target: EventTarget | null): string => {
    const row = (target as HTMLElement | null)?.closest?.<HTMLElement>("[data-path]");
    if (!row) return "";
    const p = row.dataset.path ?? "";
    if (row.dataset.kind === "dir") return p;
    return p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
  };

  async function upload(dir: string, files: File[], skippedFolders = 0) {
    if (files.length === 0) {
      if (skippedFolders) setUploadStatus({ text: "Folders can't be uploaded. Drop the files inside them instead.", tone: "error" });
      return;
    }
    const where = dir || "the repository root";
    setUploadStatus({ text: `Saving ${files.length} file${files.length === 1 ? "" : "s"} to ${where}…`, tone: "muted" });
    const results = await Promise.allSettled(files.map((f) => uploadFile(repoId, dir, f, f.name)));
    const failed = results.flatMap((r, i) => (r.status === "rejected" ? [`${files[i]!.name}: ${errorMessage(r.reason)}`] : []));
    const saved = results.length - failed.length;
    const renamed = results.flatMap((r, i) => (r.status === "fulfilled" && r.value.name !== files[i]!.name ? [r.value.name] : []));
    // Show the folder that received the files.
    const st = useFiles.getState();
    if (dir && !(st.expanded[repoId] ?? []).includes(dir)) st.toggleDir(dir);
    else void st.loadDir(dir);
    setUploadStatus(
      failed.length
        ? { text: `${saved ? `Saved ${saved}. ` : ""}Failed: ${failed.join("; ")}`, tone: "error" }
        : {
            text: `Saved ${saved} file${saved === 1 ? "" : "s"} to ${where}${renamed.length ? ` (renamed to avoid overwriting: ${renamed.join(", ")})` : ""}${skippedFolders ? ". Folders were skipped." : ""}`,
            tone: "muted",
          },
    );
  }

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
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-0.5 border-b py-1.5 pr-1.5 pl-2">
        <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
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
          <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            {search.loading ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}
          </button>
        )}
        </div>
        <Button size="icon-xs" variant="ghost" aria-label="Upload files" title="Upload files to the repository root (or drop files onto a folder)" onClick={() => fileInput.current?.click()} disabled={!available}>
          <Upload />
        </Button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            void upload("", [...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <Button size="icon-xs" variant="ghost" aria-label="Refresh" title="Refresh" onClick={refresh} disabled={!available}>
          <RefreshCw />
        </Button>
        <Button size="icon-xs" variant="ghost" aria-label="Collapse all" title="Collapse all" onClick={collapseAll} disabled={!available}>
          <ChevronsDownUp />
        </Button>
        <Button size="icon-xs" variant="ghost" aria-label="Ignored folders" title="Ignored folders" onClick={() => setSettingsOpen(true)}>
          <Settings2 />
        </Button>
      </div>

      {!available ? (
        <p className="px-3 pt-3 text-xs text-muted-foreground">Repository folder is missing.</p>
      ) : (
        <div
          ref={scroller}
          className={`min-h-0 flex-1 overflow-auto py-1 ${dropDir === "" ? "bg-brand/5 outline-2 -outline-offset-2 outline-brand/60 outline-dashed" : ""}`}
          role="tree"
          aria-label="Repository files"
          onDragOver={(e) => {
            if (!isFileDrag(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            const dir = searching ? "" : dirAt(e.target);
            if (dir !== dropDir) setDropDir(dir);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropDir(null);
          }}
          onDrop={(e) => {
            if (!isFileDrag(e)) return;
            e.preventDefault();
            const dir = searching ? "" : dirAt(e.target);
            setDropDir(null);
            const { files, skippedFolders } = droppedFiles(e.dataTransfer);
            void upload(dir, files, skippedFolders);
          }}
        >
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
                  <div key={row.key} style={{ ...style, paddingLeft: 12 + row.depth * 14 + 18 }} className={`flex items-center text-xs ${row.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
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
                  dropTarget={!!dropDir && dropDir === entry.path}
                  onClick={() => (entry.kind === "dir" ? toggleDir(entry.path) : entry.kind === "file" ? openFile(entry.path) : undefined)}
                />
              );
            })}
          </div>
          {searching && search.truncated && <p className="px-3 py-2 text-[11px] text-muted-foreground">Showing the first matches. Refine your search to see more.</p>}
        </div>
      )}
      {uploadStatus && (
        <div className={`flex shrink-0 items-start gap-1.5 border-t px-3 py-1.5 text-[11px] ${uploadStatus.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
          <span className="min-w-0 flex-1 break-words">{uploadStatus.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setUploadStatus(null)} className="shrink-0 hover:text-foreground">
            <X className="size-3" />
          </button>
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
  /** Files being dragged over the tree would land in this folder. */
  dropTarget?: boolean;
  style: React.CSSProperties;
  onClick: () => void;
}) {
  const { entry, depth, expanded, active, recent, dropTarget, style, onClick } = props;
  const inert = entry.kind === "symlink" || entry.kind === "other";
  return (
    <button
      type="button"
      role="treeitem"
      aria-expanded={entry.kind === "dir" ? expanded : undefined}
      aria-selected={active}
      data-path={entry.path}
      data-kind={entry.kind}
      title={inert ? `${entry.path} (${entry.kind === "symlink" ? "link outside the repository or broken" : "special file"})` : entry.path}
      disabled={inert}
      onClick={onClick}
      style={{ ...style, paddingLeft: 8 + depth * 14 }}
      className={`flex items-center gap-1 pr-2 text-left text-[13px] ${
        dropTarget ? "bg-brand/15 text-foreground ring-1 ring-brand/60 ring-inset" : active ? "bg-sidebar-accent text-foreground" : inert ? "text-muted-foreground/60" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
      }`}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">
        {entry.kind === "dir" && <ChevronRight className={`size-3.5 transition-transform ${expanded ? "rotate-90" : ""}`} />}
      </span>
      {entry.kind === "dir" ? (
        expanded ? <FolderOpen className="size-3.5 shrink-0 text-folder" /> : <Folder className="size-3.5 shrink-0 text-folder" />
      ) : entry.kind === "symlink" ? (
        <Link2Off className="size-3.5 shrink-0" />
      ) : (
        <File className="size-3.5 shrink-0 opacity-70" />
      )}
      <span className={`min-w-0 flex-1 truncate ${recent ? "text-warn" : ""}`}>{entry.name}</span>
      {recent && <span className="size-1.5 shrink-0 rounded-full bg-warn" aria-label="Recently changed" />}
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
      {entry.kind === "dir" ? <Folder className="size-3.5 shrink-0 text-folder" /> : <File className="size-3.5 shrink-0 opacity-70" />}
      <span className="shrink-0 text-foreground/90">{entry.name}</span>
      <span className="min-w-0 truncate text-xs text-muted-foreground/70">{dir}</span>
    </button>
  );
}
