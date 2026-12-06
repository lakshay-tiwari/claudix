"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, FolderGit2, Plus, X } from "lucide-react";
import type { RepositoryWithStatus } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { errorMessage } from "@/lib/api";
import { useRepos } from "@/store/repos";
import { FolderPickerDialog } from "./folder-picker-dialog";

export function RepoList() {
  const { repositories, loaded, loadError, activeRepoId, load, select, remove } = useRepos();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<RepositoryWithStatus | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  async function confirmRemove() {
    if (!pendingRemove) return;
    try {
      await remove(pendingRemove.id);
      setPendingRemove(null);
    } catch (err) {
      setRemoveError(errorMessage(err));
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-3 pt-3 pb-1.5">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Repositories</span>
        <Button size="icon-xs" variant="ghost" aria-label="Add repository" onClick={() => setPickerOpen(true)}>
          <Plus />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        {!loaded ? null : loadError ? (
          <p className="px-2 py-1 text-xs text-destructive">{loadError}</p>
        ) : repositories.length === 0 ? (
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="mx-1.5 mt-1 w-[calc(100%-0.75rem)] rounded-md border border-dashed px-3 py-4 text-xs text-muted-foreground hover:bg-muted/50"
          >
            Add your first repository
          </button>
        ) : (
          <ul className="space-y-px">
            {repositories.map((repo) => {
              const active = repo.id === activeRepoId;
              return (
                <li key={repo.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => select(repo.id)}
                    title={repo.path}
                    aria-current={active ? "true" : undefined}
                    className={`flex w-full items-center gap-2 rounded-md py-1.5 pr-7 pl-2 text-left text-sm transition-colors ${
                      active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    }`}
                  >
                    {repo.available ? (
                      <FolderGit2 className="size-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="size-4 shrink-0 text-amber-500" aria-label="Folder missing" />
                    )}
                    <span className="truncate">{repo.name}</span>
                  </button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Remove ${repo.name}`}
                    className="absolute top-1/2 right-1 -translate-y-1/2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => {
                      setRemoveError(null);
                      setPendingRemove(repo);
                    }}
                  >
                    <X />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <FolderPickerDialog open={pickerOpen} onOpenChange={setPickerOpen} />

      <AlertDialog open={pendingRemove !== null} onOpenChange={(o) => !o && setPendingRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {pendingRemove?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This only removes it from Claudix. The folder and its files stay untouched at{" "}
              <span className="font-mono break-all">{pendingRemove?.path}</span>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {removeError && <p className="text-sm text-destructive">{removeError}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmRemove()}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
