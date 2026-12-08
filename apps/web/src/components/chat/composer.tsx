"use client";

import { forwardRef, useImperativeHandle, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, CircleAlert, FileText, ImageIcon, Loader2, Paperclip, Square, X } from "lucide-react";
import type { ChatPermissionMode, EffortLevel } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api";
import { droppedFiles, isFileDrag, pastedName, uploadFile } from "@/lib/upload";
import { ModelPicker } from "./model-picker";

interface Attachment {
  id: string;
  name: string;
  image: boolean;
  status: "uploading" | "done" | "error";
  /** Repository-relative path once saved. */
  path?: string;
  error?: string;
}

/** Message text plus a note telling Claude where the attached files were saved. */
function withAttachments(text: string, files: Attachment[]): string {
  if (files.length === 0) return text;
  const list = files.map((f) => `- \`${f.path}\``).join("\n");
  const note = `Attached file${files.length === 1 ? "" : "s"} (saved in the repository):\n${list}`;
  return text ? `${text}\n\n${note}` : note;
}

const MODES: { value: ChatPermissionMode; label: string; hint: string }[] = [
  { value: "default", label: "Ask", hint: "Claude asks before editing files or running commands" },
  { value: "acceptEdits", label: "Auto-edit", hint: "File edits are applied without asking; commands still ask" },
  { value: "plan", label: "Plan", hint: "Claude explores and proposes a plan without changing anything" },
];

export interface ComposerHandle {
  /** Replace the draft and focus the input (used by the suggestion chips). */
  fill: (text: string) => void;
}

interface Props {
  placeholder: string;
  running: boolean;
  disabled?: boolean;
  disabledReason?: string;
  mode: ChatPermissionMode;
  onModeChange: (mode: ChatPermissionMode) => void;
  model: string | null;
  effort: EffortLevel | null;
  onModelChange: (model: string | null, effort: EffortLevel | null) => void;
  onSubmit: (text: string) => boolean;
  onStop?: () => void;
  /** Larger, centred variant for the start screen. */
  hero?: boolean;
  /** Repository that attached files are saved into (its root folder). Attachments are off without it. */
  repoId?: string;
}

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  { placeholder, running, disabled, disabledReason, mode, onModeChange, model, effort, onModelChange, onSubmit, onStop, hero, repoId },
  handle,
) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const uploading = attachments.some((a) => a.status === "uploading");
  const ready = attachments.filter((a) => a.status === "done");
  const canAttach = !!repoId && !disabled;
  const canSend = !disabled && !running && !uploading && (text.trim().length > 0 || ready.length > 0);

  function addFiles(files: File[], pasted = false) {
    if (!repoId || files.length === 0) return;
    setNotice(null);
    for (const file of files) {
      const id = crypto.randomUUID();
      const name = pasted ? pastedName(file) : file.name;
      setAttachments((list) => [...list, { id, name, image: file.type.startsWith("image/"), status: "uploading" }]);
      uploadFile(repoId, "", file, name).then(
        (res) => setAttachments((list) => list.map((a) => (a.id === id ? { ...a, status: "done", path: res.path, name: res.name } : a))),
        (err: unknown) => setAttachments((list) => list.map((a) => (a.id === id ? { ...a, status: "error", error: errorMessage(err) } : a))),
      );
    }
  }

  const resize = (el: HTMLTextAreaElement) => {
    el.style.height = "";
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  };

  useImperativeHandle(handle, () => ({
    fill: (t) => {
      setText(t);
      requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        resize(el);
        el.focus();
        el.setSelectionRange(t.length, t.length);
      });
    },
  }));

  function submit() {
    if (!canSend) return;
    if (onSubmit(withAttachments(text.trim(), ready))) {
      setText("");
      setAttachments([]);
      setNotice(null);
      requestAnimationFrame(() => ref.current && (ref.current.style.height = ""));
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div className={hero ? "w-full" : "mx-auto w-full max-w-3xl px-6 pb-4"}>
      <div
        onDragOver={(e) => {
          if (!canAttach || !isFileDrag(e)) return;
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          if (!canAttach || !isFileDrag(e)) return;
          e.preventDefault();
          setDragging(false);
          const { files, skippedFolders } = droppedFiles(e.dataTransfer);
          if (skippedFolders) setNotice("Folders can't be attached. Drop the files inside them instead.");
          addFiles(files);
        }}
        className={`relative rounded-2xl border bg-composer shadow-[0_1px_2px_rgb(0_0_0/0.04),0_4px_16px_rgb(0_0_0/0.06)] transition-[border-color,box-shadow] focus-within:border-ring/60 dark:shadow-[0_4px_20px_rgb(0_0_0/0.25)] ${dragging ? "border-brand ring-2 ring-brand/30" : ""}`}
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-composer/90 text-sm text-foreground">
            Drop to save into the repository
          </div>
        )}
        {(attachments.length > 0 || notice) && (
          <div className="flex flex-wrap gap-1.5 px-3 pt-3">
            {attachments.map((a) => (
              <span
                key={a.id}
                title={a.status === "error" ? a.error : a.path ? `Saved as ${a.path}. Removing it here keeps the file on disk.` : "Uploading…"}
                className={`flex max-w-60 items-center gap-1.5 rounded-lg border bg-chip py-1 pr-1 pl-2 text-xs ${a.status === "error" ? "border-danger/50 text-danger" : "text-foreground/90"}`}
              >
                {a.status === "uploading" ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin" />
                ) : a.status === "error" ? (
                  <CircleAlert className="size-3.5 shrink-0" />
                ) : a.image ? (
                  <ImageIcon className="size-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="truncate">{a.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${a.name}`}
                  onClick={() => setAttachments((list) => list.filter((x) => x.id !== a.id))}
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
            {notice && <span className="py-1 text-xs text-warn">{notice}</span>}
          </div>
        )}
        <textarea
          ref={ref}
          value={text}
          rows={hero ? 2 : 1}
          placeholder={disabled && disabledReason ? disabledReason : placeholder}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            resize(e.target);
          }}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            // Pasted screenshots and copied files become attachments; plain text pastes as usual.
            const files = [...e.clipboardData.files];
            if (!canAttach || files.length === 0) return;
            e.preventDefault();
            addFiles(files, true);
          }}
          aria-label="Message"
          className={`block max-h-80 w-full resize-none bg-transparent px-4 pt-3.5 pb-1 outline-none placeholder:text-muted-foreground disabled:opacity-60 ${hero ? "min-h-14 text-[15px]" : "text-[15px]"}`}
        />
        <div className="flex items-center gap-2 px-2.5 pt-1 pb-2.5">
          <div role="radiogroup" aria-label="Permission mode" className="flex items-center rounded-lg border p-0.5">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={mode === m.value}
                title={m.hint}
                onClick={() => onModeChange(m.value)}
                className={`rounded-md px-2.5 py-1 text-[13px] transition-colors ${
                  mode === m.value ? "bg-muted text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {repoId && (
            <>
              <Button
                size="icon-sm"
                variant="ghost"
                className="size-8 rounded-lg text-muted-foreground"
                disabled={!canAttach}
                onClick={() => fileInput.current?.click()}
                aria-label="Attach files"
                title="Attach files: saved into the repository folder (you can also paste or drop them)"
              >
                <Paperclip />
              </Button>
              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  addFiles([...(e.target.files ?? [])]);
                  e.target.value = "";
                }}
              />
            </>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            <ModelPicker model={model} effort={effort} onChange={onModelChange} />
            {running ? (
              <Button size="icon-sm" variant="secondary" className="size-8 rounded-lg" onClick={onStop} aria-label="Stop">
                <Square className="fill-current" />
              </Button>
            ) : (
              <Button
                size="icon-sm"
                onClick={submit}
                disabled={!canSend}
                aria-label="Send"
                className="size-8 rounded-lg bg-brand text-white hover:bg-brand/90 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
              >
                <ArrowUp />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
