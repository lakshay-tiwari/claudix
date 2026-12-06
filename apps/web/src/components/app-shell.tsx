"use client";

import { FolderGit2 } from "lucide-react";
import { ChatPanel } from "@/components/chat/chat-panel";
import { ConversationList } from "@/components/chat/conversation-list";
import { ConnectionIndicator } from "@/components/connection-indicator";
import { RepoList } from "@/components/repos/repo-list";
import { useActiveRepo } from "@/store/repos";

export function AppShell() {
  const repo = useActiveRepo();

  return (
    <div className="flex h-full">
      <aside className="flex w-64 shrink-0 flex-col border-r bg-sidebar">
        <div className="px-3 pt-3 text-sm font-medium tracking-tight">Claudix</div>
        <RepoList />
        {repo && <ConversationList repoId={repo.id} />}
        <div className="border-t">
          <ConnectionIndicator />
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {repo ? (
          <ChatPanel key={repo.id} repo={repo} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <FolderGit2 className="size-6" />
            Add or select a repository to begin.
          </div>
        )}
      </main>

      <aside className="hidden w-72 shrink-0 border-l bg-sidebar lg:block">
        <div className="px-3 pt-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Files</div>
        <p className="px-3 pt-2 text-xs text-muted-foreground">File explorer arrives in Phase 5.</p>
      </aside>
    </div>
  );
}
