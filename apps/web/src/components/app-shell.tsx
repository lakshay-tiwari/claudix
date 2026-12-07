"use client";

import { useEffect, useRef, useState } from "react";
import { FolderGit2, FolderPlus, PanelLeft, PanelLeftOpen, PanelRightClose, PanelRightOpen, Plus, Search, Settings, X, type LucideIcon } from "lucide-react";
import { DEFAULT_UI } from "@claudix/shared";
import { ChatPanel } from "@/components/chat/chat-panel";
import { ConnectionIndicator } from "@/components/connection-indicator";
import { ChangesPanel } from "@/components/files/changes-panel";
import { FileExplorer } from "@/components/files/file-explorer";
import { FileViewer } from "@/components/files/file-viewer";
import { ResizeHandle } from "@/components/layout/resize-handle";
import { RepoList } from "@/components/repos/repo-list";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { Button } from "@/components/ui/button";
import { useChanges } from "@/store/changes";
import { useChat } from "@/store/chat";
import { useFiles } from "@/store/files";
import { useActiveRepo, useRepos } from "@/store/repos";
import { useConnection } from "@/store/connection";
import { useUi } from "@/store/ui";

export function AppShell() {
  const repo = useActiveRepo();
  const open = useFiles((s) => s.open);
  const { prefs, update, load, restoreCached } = useUi();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const viewing = repo && open && open.repoId === repo.id ? open : null;
  const connect = useConnection((s) => s.connect);
  const disconnect = useConnection((s) => s.disconnect);
  const reposLoaded = useRepos((s) => s.loaded);

  useEffect(() => {
    // The app's single WebSocket lives as long as the shell, whichever panels are visible.
    connect();
    return disconnect;
  }, [connect, disconnect]);
  const restoreLast = useChat((s) => s.restoreLast);

  useEffect(() => {
    // Reopen the conversation that was open before the page was reloaded.
    if (reposLoaded) void restoreLast();
  }, [reposLoaded, restoreLast]);

  useEffect(() => {
    // Saved preferences only after hydration, so the first render matches the server HTML.
    restoreCached();
    void load();
  }, [load, restoreCached]);

  return (
    <div className="flex h-full">
      {prefs.showSidebar && (
        <aside className="claudix-sidebar relative flex shrink-0 flex-col border-r bg-sidebar" style={{ width: "var(--sidebar-w, 264px)" }}>
          <Sidebar onSettings={() => setSettingsOpen(true)} onHide={() => update({ showSidebar: false })} />
          <ResizeHandle side="right" label="Resize sidebar" width={prefs.sidebarWidth} defaultWidth={DEFAULT_UI.sidebarWidth} onResize={(w) => update({ sidebarWidth: w })} />
        </aside>
      )}

      <main className="relative flex min-w-0 flex-1 flex-col">
        {!prefs.showSidebar && (
          <div className="absolute top-2 left-2 z-10 flex gap-0.5">
            <Button size="icon-xs" variant="ghost" aria-label="Show sidebar" title="Show sidebar" onClick={() => update({ showSidebar: true })}>
              <PanelLeftOpen />
            </Button>
            <Button size="icon-xs" variant="ghost" aria-label="Settings" title="Settings" onClick={() => setSettingsOpen(true)}>
              <Settings />
            </Button>
          </div>
        )}
        <div className={`flex min-h-0 flex-1 flex-col ${prefs.showSidebar ? "" : "pl-14"} ${repo && !prefs.showExplorer ? "pr-8" : ""}`}>
          {repo ? (
            <>
              {/* The chat stays mounted under the viewer so its state and draft survive. */}
              <div className={viewing ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
                <ChatPanel key={repo.id} repo={repo} />
              </div>
              {viewing && <FileViewer file={viewing} />}
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
              <FolderGit2 className="size-6 opacity-70" />
              Add or select a repository to begin.
            </div>
          )}
        </div>
        {repo && !prefs.showExplorer && (
          <Button size="icon-xs" variant="ghost" className="absolute top-2 right-2" aria-label="Show files" title="Show files" onClick={() => update({ showExplorer: true })}>
            <PanelRightOpen />
          </Button>
        )}
      </main>

      {repo && prefs.showExplorer && (
        <aside className="claudix-explorer relative flex shrink-0 flex-col border-l bg-sidebar" style={{ width: "var(--explorer-w, 300px)" }}>
          <ResizeHandle side="left" label="Resize files panel" width={prefs.explorerWidth} defaultWidth={DEFAULT_UI.explorerWidth} onResize={(w) => update({ explorerWidth: w })} />
          <RightPanel key={repo.id} repoId={repo.id} repoPath={repo.path} available={repo.available} onHide={() => update({ showExplorer: false })} />
        </aside>
      )}

      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}

function NavItem({ icon: Icon, label, onClick, active, disabled, title }: { icon: LucideIcon; label: string; onClick: () => void; active?: boolean; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-[14px] transition-colors disabled:opacity-50 ${
        active ? "bg-sidebar-accent text-foreground" : "text-foreground/85 hover:bg-sidebar-accent/70 hover:text-foreground"
      }`}
    >
      <Icon className="size-[18px] shrink-0" strokeWidth={1.75} />
      <span className="truncate">{label}</span>
    </button>
  );
}

function Sidebar({ onSettings, onHide }: { onSettings: () => void; onHide: () => void }) {
  const repo = useActiveRepo();
  const startNew = useChat((s) => s.select);
  const openPicker = useRepos((s) => s.setPickerOpen);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const status = useConnection((s) => s.status);
  const searchRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <div className="flex h-14 shrink-0 items-center gap-2 pr-2 pl-3">
        <Button size="icon-sm" variant="ghost" aria-label="Hide sidebar" title="Hide sidebar" onClick={onHide} className="text-muted-foreground">
          <PanelLeft />
        </Button>
        <span className="font-serif text-[1.35rem] leading-none font-medium tracking-tight">Claudix</span>
      </div>

      <nav className="space-y-0.5 px-2 pb-1">
        <NavItem
          icon={Plus}
          label="New chat"
          active
          disabled={!repo}
          title={repo ? `New chat in ${repo.name}` : "Select a repository first"}
          onClick={() => startNew(null)}
        />
        {searching ? (
          <div className="relative px-0.5 py-0.5">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={searchRef}
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setQuery("");
                  setSearching(false);
                }
              }}
              onBlur={() => !query && setSearching(false)}
              placeholder="Search chats"
              aria-label="Search conversations"
              className="h-9 w-full rounded-lg border bg-background/40 pr-8 pl-9 text-[14px] outline-none placeholder:text-muted-foreground focus-visible:border-ring"
            />
            <button
              type="button"
              aria-label="Clear conversation search"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery("");
                setSearching(false);
              }}
              className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ) : (
          <NavItem icon={Search} label="Search" onClick={() => setSearching(true)} />
        )}
        <NavItem icon={FolderPlus} label="Add repository" onClick={() => openPicker(true)} />
      </nav>

      <RepoList query={query} />

      <div className="flex items-center gap-2.5 border-t px-3 py-2.5">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-sidebar-accent font-serif text-sm">C</span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px]">Local workspace</div>
          <ConnectionIndicator compact />
        </div>
        <Button size="icon-sm" variant="ghost" aria-label="Settings" title="Settings" onClick={onSettings} className="text-muted-foreground">
          <Settings />
        </Button>
        <span className="sr-only">{status}</span>
      </div>
    </>
  );
}

function RightPanel({ repoId, repoPath, available, onHide }: { repoId: string; repoPath: string; available: boolean; onHide: () => void }) {
  const [tab, setTab] = useState<"files" | "changes">("files");
  const changed = useChanges((s) => (s.repoId === repoId && s.status?.git ? s.status.files.length : 0));
  // Keep git status current even while the Files tab is showing (for the badge).
  const setRepo = useChanges((s) => s.setRepo);
  useEffect(() => {
    setRepo(available ? repoId : null);
  }, [repoId, available, setRepo]);

  const tabClass = (t: string) =>
    `relative flex h-full items-center gap-1.5 px-1 text-xs font-medium transition-colors ${
      tab === t ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-foreground" : "text-muted-foreground hover:text-foreground"
    }`;

  return (
    <>
      <div className="flex h-11 shrink-0 items-center gap-4 border-b pr-1.5 pl-3.5" role="tablist" aria-label="Files panel">
        <button type="button" role="tab" aria-selected={tab === "files"} className={tabClass("files")} onClick={() => setTab("files")}>
          Files
        </button>
        <button type="button" role="tab" aria-selected={tab === "changes"} className={tabClass("changes")} onClick={() => setTab("changes")}>
          Changes
          {changed > 0 && <span className="rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground tabular-nums">{changed > 999 ? "999+" : changed}</span>}
        </button>
        <Button size="icon-xs" variant="ghost" className="ml-auto" aria-label="Hide files" title="Hide files" onClick={onHide}>
          <PanelRightClose />
        </Button>
      </div>
      {/* Explorer stays mounted (keeps its watchers and scroll position) while Changes is showing. */}
      <div className={tab === "files" ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
        <FileExplorer repoId={repoId} available={available} />
      </div>
      {tab === "changes" && <ChangesPanel repoId={repoId} repoPath={repoPath} available={available} />}
    </>
  );
}
