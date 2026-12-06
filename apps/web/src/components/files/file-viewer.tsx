"use client";

import { useMemo } from "react";
import { AlertTriangle, FileWarning, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fullTimestamp } from "@/lib/time";
import { highlight, languageForPath, MAX_HIGHLIGHT_CHARS } from "@/lib/highlight";
import { useFiles, type OpenFile } from "@/store/files";

function formatSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function FileViewer({ file }: { file: OpenFile }) {
  const close = useFiles((s) => s.closeFile);
  const recent = useFiles((s) => (s.recent[file.path] ?? 0) > Date.now() - 15_000);
  const lines = useMemo(() => {
    const text = file.data?.content ?? "";
    const n = text.length === 0 ? 1 : text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
    return { text, gutter: Array.from({ length: n }, (_, i) => i + 1).join("\n") };
  }, [file.data?.content]);
  const lang = languageForPath(file.path);
  const body = useMemo(() => highlight(lines.text, lang), [lines.text, lang]);
  const parts = file.path.split("/");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b px-4">
        <span className="min-w-0 truncate font-mono text-[13px]" title={file.path}>
          {parts.length > 1 && <span className="text-muted-foreground">{parts.slice(0, -1).join("/")}/</span>}
          <span className="text-foreground">{parts.at(-1)}</span>
        </span>
        {file.data && (
          <span className="shrink-0 text-xs text-muted-foreground" title={`Modified ${fullTimestamp(file.data.mtimeMs)}`}>
            {formatSize(file.data.size)}
          </span>
        )}
        {file.data && !file.data.binary && (
          <span className="shrink-0 text-xs text-muted-foreground/70">
            {lang ? (lines.text.length > MAX_HIGHLIGHT_CHARS ? `${lang} · plain (large)` : lang) : "plain text"}
          </span>
        )}
        {recent && !file.deleted && <span className="shrink-0 rounded bg-warn/15 px-1.5 text-[11px] text-warn">updated</span>}
        {file.deleted && <span className="shrink-0 rounded bg-danger/15 px-1.5 text-[11px] text-danger">deleted on disk</span>}
        <Button size="xs" variant="ghost" className="ml-auto" onClick={close}>
          <X /> Close
        </Button>
      </header>

      {file.loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </div>
      ) : file.error ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-danger">
          <AlertTriangle className="size-5" /> {file.error}
        </div>
      ) : file.data?.binary ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
          <FileWarning className="size-5" /> Binary file ({formatSize(file.data.size)}). Not shown.
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          {file.data?.truncated && (
            <div className="sticky top-0 z-10 border-b bg-warn/10 px-4 py-1 text-xs text-warn">
              Large file: showing the first 1 MB of {formatSize(file.data.size)}.
            </div>
          )}
          <div className="flex min-w-max font-mono text-[12.5px] leading-5">
            <pre aria-hidden className="sticky left-0 shrink-0 bg-background py-3 pr-3 pl-4 text-right text-muted-foreground/50 select-none">
              {lines.gutter}
            </pre>
            <pre className="py-3 pr-6" style={{ color: "var(--code-fg)" }}>{body}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
