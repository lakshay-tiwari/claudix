"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, FolderGit2, Plus, SquarePen, X } from "lucide-react";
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
import { useChat } from "@/store/chat";
import { useSessions } from "@/store/sessions";
import { FolderPickerDialog } from "./folder-picker-dialog";
import { matchesQuery, SessionList } from "./session-list";

export function RepoList({ query = "" }: { query?: string }) {
  const { repositories, loaded, loadError, activeRepoId, load, select, remove } = useRepos();
  const { expanded, setExpanded, load: loadSessions } = useSessions();
  const startNew = useChat((s) => s.select);
  const pickerOpen = useRepos((s) => s.pickerOpen);
  const setPickerOpen = useRepos((s) => s.setPickerOpen);
  const [sectionOpen, setSectionOpen] = useState(true);
  const [pendingRemove, setPendingRemove] = useState<RepositoryWithStatus | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  const searching = query.trim().length > 0;
  const byRepo = useSessions((s) => s.byRepo);
  // Fetch sessions for expanded repositories, or for all of them while searching.
  const visible = repositories.filter((r) => searching || expanded[r.id]).map((r) => r.id).join(",");
  useEffect(() => {
    for (const id of visible.split(",").filter(Boolean)) void loadSessions(id);
  }, [visible, loadSessions]);

  // Refresh when the window regains focus: sessions may have been created in the terminal.
  useEffect(() => {
    const onFocus = () => {
      for (const id of visible.split(",").filter(Boolean)) useSessions.getState().refreshSoon(id);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [visible]);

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
      <div className="flex items-center justify-between pt-3 pr-2 pb-1 pl-3.5">
        <button
          type="button"
          onClick={() => setSectionOpen((o) => !o)}
          aria-expanded={sectionOpen}
          className="flex items-center gap-1 text-[13px] font-medium text-foreground/85 hover:text-foreground"
        >
          Repositories <ChevronDown className={`size-3.5 transition-transform ${sectionOpen ? "" : "-rotate-90"}`} />
        </button>
        <Button size="icon-xs" variant="ghost" aria-label="Add repository" onClick={() => setPickerOpen(true)}>
          <Plus />
        </Button>
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto px-2 pb-2 ${sectionOpen ? "" : "hidden"}`}>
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
            {searching && repositories.every((r) => byRepo[r.id]?.loaded && !byRepo[r.id]!.sessions.some((x) => matchesQuery(query, x))) && (
              <li className="px-2 py-2 text-xs text-muted-foreground">No conversations match “{query.trim()}”.</li>
            )}
            {repositories.map((repo) => {
              const active = repo.id === activeRepoId;
              const entry = byRepo[repo.id];
              // While searching, show only repositories with matches, expanded.
              if (searching && entry?.loaded && !entry.sessions.some((x) => matchesQuery(query, x))) return null;
              const open = searching || !!expanded[repo.id];
              return (
                <li key={repo.id}>
                  <div className="group relative">
                    <button
                      type="button"
                      onClick={() => {
                        if (active) {
                          setExpanded(repo.id, !open);
                        } else {
                          select(repo.id);
                          setExpanded(repo.id, true);
                        }
                      }}
                      aria-expanded={open}
                      title={repo.path}
                      className={`flex w-full items-center gap-2 rounded-lg py-1.5 pr-14 pl-1.5 text-left text-[14px] transition-colors ${
                        active ? "text-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
                      }`}
                    >
                      <span
                        aria-hidden
                        onClick={(e) => {
                          // The chevron only toggles; it doesn't switch repositories.
                          e.stopPropagation();
                          setExpanded(repo.id, !open);
                        }}
                        className="flex size-4 shrink-0 items-center justify-center"
                      >
                        <ChevronRight className={`size-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
                      </span>
                      {repo.available ? (
                        <FolderGit2 className="size-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="size-4 shrink-0 text-warn" aria-label="Folder missing" />
                      )}
                      <span className={`truncate ${active ? "font-medium" : ""}`}>{repo.name}</span>
                    </button>
                    <div className="absolute top-1/2 right-1 flex -translate-y-1/2 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`New conversation in ${repo.name}`}
                        onClick={() => {
                          select(repo.id);
                          startNew(null);
                        }}
                      >
                        <SquarePen />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`Remove ${repo.name}`}
                        onClick={() => {
                          setRemoveError(null);
                          setPendingRemove(repo);
                        }}
                      >
                        <X />
                      </Button>
                    </div>
                  </div>
                  {open && <SessionList repoId={repo.id} query={query} />}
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
