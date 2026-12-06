"use client";

import { useEffect, useState } from "react";
import { FolderGit2, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Search, Settings, SquarePen, X } from "lucide-react";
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
import { useActiveRepo } from "@/store/repos";
import { useUi } from "@/store/ui";

export function AppShell() {
  const repo = useActiveRepo();
  const open = useFiles((s) => s.open);
  const { prefs, update, load } = useUi();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const viewing = repo && open && open.repoId === repo.id ? open : null;

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="flex h-full">
      {prefs.showSidebar && (
        <aside className="relative flex shrink-0 flex-col border-r bg-sidebar" style={{ width: prefs.sidebarWidth }}>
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
        <aside className="relative flex shrink-0 flex-col border-l bg-sidebar" style={{ width: prefs.explorerWidth }}>
          <ResizeHandle side="left" label="Resize files panel" width={prefs.explorerWidth} defaultWidth={DEFAULT_UI.explorerWidth} onResize={(w) => update({ explorerWidth: w })} />
          <RightPanel key={repo.id} repoId={repo.id} repoPath={repo.path} available={repo.available} onHide={() => update({ showExplorer: false })} />
        </aside>
      )}

      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}

function Sidebar({ onSettings, onHide }: { onSettings: () => void; onHide: () => void }) {
  const repo = useActiveRepo();
  const startNew = useChat((s) => s.select);
  const [query, setQuery] = useState("");

  return (
    <>
      <div className="flex h-11 shrink-0 items-center gap-2 pr-1.5 pl-3.5">
        <span className="flex size-5 items-center justify-center rounded-[5px] bg-foreground font-mono text-[11px] font-bold text-background">C</span>
        <span className="text-sm font-semibold tracking-tight">Claudix</span>
        <Button size="icon-xs" variant="ghost" className="ml-auto" aria-label="Hide sidebar" title="Hide sidebar" onClick={onHide}>
          <PanelLeftClose />
        </Button>
      </div>
      <div className="space-y-2 px-2.5 pb-2">
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start gap-2 bg-transparent font-normal"
          disabled={!repo}
          title={repo ? `New conversation in ${repo.name}` : "Select a repository first"}
          onClick={() => startNew(null)}
        >
          <SquarePen /> New conversation
          {repo && <span className="ml-auto max-w-[45%] truncate text-xs text-muted-foreground">{repo.name}</span>}
        </Button>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="h-8 w-full rounded-md border bg-transparent pr-7 pl-8 text-[13px] transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring"
          />
          {query && (
            <button type="button" aria-label="Clear conversation search" onClick={() => setQuery("")} className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>
      <RepoList query={query} />
      <div className="flex items-center border-t pr-1.5">
        <ConnectionIndicator />
        <Button size="icon-xs" variant="ghost" className="ml-auto" aria-label="Settings" title="Settings" onClick={onSettings}>
          <Settings />
        </Button>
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
