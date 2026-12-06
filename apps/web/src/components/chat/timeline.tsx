"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { CircleAlert, Info, Loader2, TriangleAlert } from "lucide-react";
import type { Conversation } from "@/store/chat";
import { Markdown } from "./markdown";
import { PermissionCard } from "./permission-card";
import { ToolCall } from "./tool-call";

const NOTICE_ICON = {
  info: <Info className="size-3.5" />,
  warning: <TriangleAlert className="size-3.5 text-amber-500" />,
  error: <CircleAlert className="size-3.5 text-red-400" />,
};

function formatDuration(ms: number) {
  return ms < 60_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

export function Timeline({ conversation, repoPath }: { conversation: Conversation; repoPath?: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const { items, pending, state, status } = conversation;

  // Follow new output only while the user is at the bottom.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => {
      pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [items, pending]);

  const working = state === "running" && pending.length === 0;
  const lastIsStreamingText = items.at(-1)?.kind === "text" && (items.at(-1) as { streaming?: boolean }).streaming;

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-3 px-6 py-6">
        {items.length === 0 && state === "unknown" && (
          <p className="text-center text-sm text-muted-foreground">
            Earlier messages aren&apos;t loaded yet. Send a message to resume this conversation.
          </p>
        )}

        {items.map((item) => {
          switch (item.kind) {
            case "user":
              return (
                <div key={item.id} className="ml-auto max-w-[85%] rounded-lg bg-muted px-3.5 py-2 text-sm whitespace-pre-wrap">
                  {item.text}
                </div>
              );
            case "text":
              return (
                <div key={item.id} className={`text-sm ${item.parent ? "ml-6 text-muted-foreground" : ""}`}>
                  <Markdown text={item.text} />
                </div>
              );
            case "tool":
              return <ToolCall key={item.id} item={item} repoPath={repoPath} />;
            case "notice":
              return (
                <div key={item.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                  {NOTICE_ICON[item.level]}
                  <span className={item.level === "error" ? "text-red-300" : ""}>{item.text}</span>
                </div>
              );
            case "result":
              return (
                <div key={item.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  {item.subtype === "success" ? (
                    <span>
                      {formatDuration(item.durationMs)} · {item.numTurns} turn{item.numTurns === 1 ? "" : "s"} · ${item.costUsd.toFixed(4)}
                    </span>
                  ) : item.stopped ? (
                    <span title={item.errors?.join("\n")}>Stopped</span>
                  ) : (
                    <span className="text-red-300">
                      {item.subtype.replace(/^error_/, "").replaceAll("_", " ")}
                      {item.errors?.length ? `: ${item.errors.join("; ")}` : ""}
                    </span>
                  )}
                  <span className="h-px flex-1 bg-border" />
                </div>
              );
          }
        })}

        {pending.map((req) => (
          <PermissionCard key={req.requestId} sessionId={conversation.sessionId} request={req} repoPath={repoPath} />
        ))}

        {working && !lastIsStreamingText && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            {status === "compacting" ? "Compacting conversation…" : "Working…"}
          </div>
        )}
      </div>
    </div>
  );
}
