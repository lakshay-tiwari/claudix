"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUp, Eye, EyeOff, Folder, FolderGit2, HardDrive, Loader2 } from "lucide-react";
import type { BrowseResponse } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { api, errorMessage } from "@/lib/api";
import { useRepos } from "@/store/repos";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Server-backed directory picker. The browser can't reveal absolute paths, so
 * the server lists folders (inside its allowed roots only) and validates the pick.
 */
export function FolderPickerDialog({ open, onOpenChange }: Props) {
  const add = useRepos((s) => s.add);
  const [listing, setListing] = useState<BrowseResponse | null>(null);
  const [pathInput, setPathInput] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the most recent request may update the view; older responses are dropped.
  const seq = useRef(0);
  const currentPath = useRef<string | undefined>(undefined);
  // Set when the user types in the path box; a listing that arrives afterwards won't overwrite their text.
  const editedSinceRequest = useRef(false);

  const browse = useCallback(
    async (path?: string) => {
      const id = ++seq.current;
      editedSinceRequest.current = false;
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (path) qs.set("path", path);
        if (showHidden) qs.set("hidden", "1");
        const res = await api<BrowseResponse>(`/fs/browse?${qs}`);
        if (id !== seq.current) return;
        currentPath.current = res.path;
        setListing(res);
        if (!editedSinceRequest.current) setPathInput(res.path);
        setError(null);
      } catch (err) {
        if (id === seq.current) setError(errorMessage(err));
      } finally {
        if (id === seq.current) setLoading(false);
      }
    },
    [showHidden],
  );

  // (Re)load the current folder when the dialog opens or the hidden toggle changes.
  useEffect(() => {
    if (!open) return;
    void browse(currentPath.current);
    const counter = seq;
    return () => {
      counter.current++; // closing the dialog cancels any in-flight listing
    };
  }, [open, browse]);

  function onGo(e: FormEvent) {
    e.preventDefault();
    if (pathInput.trim()) void browse(pathInput.trim());
  }

  // What "Add" registers: the typed path if the user edited it, else the listed folder.
  const typed = pathInput.trim();
  const target = typed && typed !== listing?.path ? typed : listing?.path;

  async function onSelect() {
    if (!target) return;
    setAdding(true);
    try {
      await add({ path: target });
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAdding(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => onOpenChange(o)}>
      <DialogContent className="gap-3 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add repository</DialogTitle>
          <DialogDescription>Pick a project folder. Claudix only registers it; nothing in the folder is changed.</DialogDescription>
        </DialogHeader>

        <form onSubmit={onGo} className="flex gap-2">
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label="Parent folder"
            disabled={!listing?.parent || loading}
            onClick={() => listing?.parent && void browse(listing.parent)}
          >
            <ArrowUp />
          </Button>
          <Input
            value={pathInput}
            onChange={(e) => {
              editedSinceRequest.current = true;
              setPathInput(e.target.value);
            }}
            spellCheck={false}
            className="font-mono text-xs"
            aria-label="Folder path"
          />
          <Button type="submit" variant="outline" disabled={loading}>
            Go
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {listing?.roots.map((root) => (
            <Button key={root} size="xs" variant="ghost" className="font-mono text-muted-foreground" onClick={() => void browse(root)}>
              <HardDrive /> {root}
            </Button>
          ))}
          <Button
            size="xs"
            variant="ghost"
            className="ml-auto text-muted-foreground"
            onClick={() => setShowHidden((v) => !v)}
            aria-pressed={showHidden}
          >
            {showHidden ? <Eye /> : <EyeOff />} Hidden
          </Button>
        </div>

        <ScrollArea className="h-72 rounded-md border">
          {loading && !listing ? (
            <div className="flex h-72 items-center justify-center text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
            </div>
          ) : listing && listing.entries.length === 0 ? (
            <div className="p-4 text-sm text-muted-foreground">No subfolders.</div>
          ) : (
            <ul className="p-1">
              {listing?.entries.map((entry) => (
                <li key={entry.path}>
                  <button
                    type="button"
                    onClick={() => void browse(entry.path)}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                  >
                    {entry.isGitRepo ? (
                      <FolderGit2 className="size-4 shrink-0 text-foreground" />
                    ) : (
                      <Folder className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <span className="truncate">{entry.name}</span>
                  </button>
                </li>
              ))}
              {listing?.truncated && <li className="px-2 py-1.5 text-xs text-muted-foreground">Listing truncated — type a path to go deeper.</li>}
            </ul>
          )}
        </ScrollArea>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter className="items-center sm:justify-between">
          <p className="min-w-0 truncate font-mono text-xs text-muted-foreground" title={target}>
            {target === listing?.path && listing?.isGitRepo && <FolderGit2 className="mr-1 inline size-3.5 align-[-2px]" />}
            {target}
          </p>
          <Button onClick={() => void onSelect()} disabled={!target || adding}>
            {adding && <Loader2 className="animate-spin" />} Add this folder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
