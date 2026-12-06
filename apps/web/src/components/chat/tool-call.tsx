"use client";

import { memo, useState } from "react";
import { Ban, Check, ChevronRight, CircleAlert, Loader2, ShieldQuestion } from "lucide-react";
import type { ChatItem, ToolStatus } from "@/store/chat";
import { ToolInput } from "./tool-input";
import { toolSummary } from "./tool-summary";

const STATUS_ICON: Record<ToolStatus, React.ReactNode> = {
  running: <Loader2 className="size-3.5 animate-spin text-muted-foreground" />,
  awaiting_permission: <ShieldQuestion className="size-3.5 text-warn" />,
  done: <Check className="size-3.5 text-ok" />,
  error: <CircleAlert className="size-3.5 text-danger" />,
  denied: <Ban className="size-3.5 text-muted-foreground" />,
};
const STATUS_LABEL: Record<ToolStatus, string> = {
  running: "Running",
  awaiting_permission: "Waiting for approval",
  done: "Done",
  error: "Failed",
  denied: "Denied",
};

type ToolItem = Extract<ChatItem, { kind: "tool" }>;

export const ToolCall = memo(function ToolCall({ item, repoPath }: { item: ToolItem; repoPath?: string }) {
  const [open, setOpen] = useState(false);
  const summary = toolSummary(item.name, item.input, repoPath);

  return (
    <div className={`rounded-md border border-transparent bg-muted/40 text-[13px] transition-colors hover:border-border ${open ? "border-border" : ""} ${item.parent ? "ml-6" : ""}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left"
        title={STATUS_LABEL[item.status]}
      >
        <ChevronRight className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
        <span className="shrink-0 font-medium text-foreground/90">{item.name}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{summary}</span>
        {item.status === "running" && item.elapsed !== undefined && (
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{Math.round(item.elapsed)}s</span>
        )}
        <span className="shrink-0" aria-label={STATUS_LABEL[item.status]}>
          {STATUS_ICON[item.status]}
        </span>
      </button>
      {open && (
        <div className="space-y-2 border-t px-2.5 py-2 animate-in fade-in-0 duration-150">
          <ToolInput name={item.name} input={item.input} />
          {item.result !== undefined && (
            <div>
              <div className="mb-1 text-xs text-muted-foreground">{item.status === "error" ? "Error" : "Result"}</div>
              <pre className={`code-block ${item.status === "error" ? "text-danger" : ""}`}>
                {item.result || "(no output)"}
                {item.truncated && <span className="text-muted-foreground">{"\n"}… output truncated</span>}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
