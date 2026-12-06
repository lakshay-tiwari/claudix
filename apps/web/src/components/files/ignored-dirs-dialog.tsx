"use client";

import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { DEFAULT_IGNORED_DIRS } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/api";
import { useFiles } from "@/store/files";

export function IgnoredDirsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { loadSettings, saveIgnoredDirs } = useFiles();
  const [draft, setDraft] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    loadSettings().then(
      () => {
        setDraft(useFiles.getState().ignoredDirs ?? []);
        setError(null);
        setInput("");
      },
      (err: unknown) => setError(errorMessage(err)),
    );
  }, [open, loadSettings]);

  const add = () => {
    const name = input.trim();
    if (!name) return;
    if (/[/\\]/.test(name) || name === "." || name === "..") {
      setError("Use a plain folder name such as node_modules, without slashes.");
      return;
    }
    setDraft((d) => (d.includes(name) ? d : [...d, name]));
    setInput("");
    setError(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ignored folders</DialogTitle>
          <DialogDescription>
            Folders with these names are hidden from the file explorer, its search and its live updates, in every repository. This doesn&apos;t limit what
            Claude can read or edit.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          {draft.map((d) => (
            <span key={d} className="flex items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-1 pl-2 font-mono text-xs">
              {d}
              <button type="button" aria-label={`Stop ignoring ${d}`} onClick={() => setDraft((x) => x.filter((y) => y !== d))} className="text-muted-foreground hover:text-foreground">
                <X className="size-3" />
              </button>
            </span>
          ))}
          {draft.length === 0 && <span className="text-xs text-muted-foreground">Nothing is ignored.</span>}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Folder name, e.g. target" aria-label="Folder name to ignore" />
          <Button type="submit" variant="secondary" disabled={!input.trim()}>
            <Plus /> Add
          </Button>
        </form>
        {error && <p className="text-xs text-red-300">{error}</p>}
        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={() => setDraft([...DEFAULT_IGNORED_DIRS])}>
            Reset to defaults
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await saveIgnoredDirs(draft);
                  onOpenChange(false);
                } catch (err) {
                  setError(errorMessage(err));
                } finally {
                  setSaving(false);
                }
              }}
            >
              Save
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
