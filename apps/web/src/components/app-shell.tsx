"use client";

import { FolderGit2, AlertTriangle } from "lucide-react";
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
        <div className="border-t">
          <ConnectionIndicator />
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        {repo ? (
          <>
            <header className="flex h-11 shrink-0 items-center gap-2 border-b px-4">
              <span className="text-sm font-medium">{repo.name}</span>
              <span className="truncate font-mono text-xs text-muted-foreground" title={repo.path}>
                {repo.path}
              </span>
            </header>
            <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
              {repo.available ? (
                "Conversations arrive in Phase 3."
              ) : (
                <span className="flex items-center gap-2 text-amber-500">
                  <AlertTriangle className="size-4" /> This folder is missing or unreadable.
                </span>
              )}
            </div>
          </>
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
