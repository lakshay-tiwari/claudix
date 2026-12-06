"use client";

import { useRef } from "react";
import { FolderGit2, PanelRightOpen } from "lucide-react";
import { ChatPanel } from "@/components/chat/chat-panel";
import { ConnectionIndicator } from "@/components/connection-indicator";
import { FileExplorer } from "@/components/files/file-explorer";
import { FileViewer } from "@/components/files/file-viewer";
import { RepoList } from "@/components/repos/repo-list";
import { Button } from "@/components/ui/button";
import { useFiles } from "@/store/files";
import { useActiveRepo } from "@/store/repos";

export function AppShell() {
  const repo = useActiveRepo();
  const { open, panelOpen, panelWidth, setPanelOpen, setPanelWidth } = useFiles();
  const viewing = repo && open && open.repoId === repo.id ? open : null;

  return (
    <div className="flex h-full">
      <aside className="flex w-64 shrink-0 flex-col border-r bg-sidebar">
        <div className="px-3 pt-3 text-sm font-medium tracking-tight">Claudix</div>
        <RepoList />
        <div className="border-t">
          <ConnectionIndicator />
        </div>
      </aside>

      <main className="relative flex min-w-0 flex-1 flex-col">
        {repo ? (
          <>
            {/* The chat stays mounted under the viewer so its state and draft survive. */}
            <div className={viewing ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
              <ChatPanel key={repo.id} repo={repo} />
            </div>
            {viewing && <FileViewer file={viewing} />}
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <FolderGit2 className="size-6" />
            Add or select a repository to begin.
          </div>
        )}
        {repo && !panelOpen && (
          <Button size="icon-xs" variant="ghost" className="absolute top-2.5 right-2" aria-label="Show files" title="Show files" onClick={() => setPanelOpen(true)}>
            <PanelRightOpen />
          </Button>
        )}
      </main>

      {repo && panelOpen && (
        <aside className="relative hidden shrink-0 border-l bg-sidebar md:block" style={{ width: panelWidth }}>
          <ResizeHandle width={panelWidth} onResize={setPanelWidth} />
          <FileExplorer key={repo.id} repoId={repo.id} available={repo.available} onHide={() => setPanelOpen(false)} />
        </aside>
      )}
    </div>
  );
}

function ResizeHandle({ width, onResize }: { width: number; onResize: (w: number) => void }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize file panel"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") onResize(width + 16);
        if (e.key === "ArrowRight") onResize(width - 16);
      }}
      onPointerDown={(e) => {
        start.current = { x: e.clientX, w: width };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => start.current && onResize(start.current.w + (start.current.x - e.clientX))}
      onPointerUp={() => (start.current = null)}
      onDoubleClick={() => onResize(300)}
      className="absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize hover:bg-ring/30 focus-visible:bg-ring/40 focus-visible:outline-none"
    />
  );
}
