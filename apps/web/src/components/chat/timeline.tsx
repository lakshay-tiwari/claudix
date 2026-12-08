"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { CircleAlert, Info, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useChat, type Conversation } from "@/store/chat";
import { Markdown } from "./markdown";
import { PermissionCard } from "./permission-card";
import { PromptNavigator, type NavPrompt } from "./prompt-navigator";
import { ToolCall } from "./tool-call";

const NOTICE_ICON = {
  info: <Info className="size-3.5" />,
  warning: <TriangleAlert className="size-3.5 text-warn" />,
  error: <CircleAlert className="size-3.5 text-danger" />,
};

function formatDuration(ms: number) {
  return ms < 60_000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

export function Timeline({ conversation, repoPath }: { conversation: Conversation; repoPath?: string }) {
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const { items, pending, state, status, history } = conversation;
  const loadEarlier = useChat((s) => s.loadEarlier);
  const openSession = useChat((s) => s.openSession);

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
  // Prompts not loaded yet come first, so the navigator always lists the whole conversation.
  const earlier = history.earlierPrompts;
  const prompts = useMemo<NavPrompt[]>(
    () => [
      ...(earlier ?? []).map((p) => ({ id: `earlier:${p.index}`, text: p.text, loadIndex: p.index })),
      ...items.flatMap((i) => (i.kind === "user" ? [{ id: i.id, text: i.text }] : [])),
    ],
    [earlier, items],
  );
  const loadUntil = useChat((s) => s.loadUntil);
  const loadPrompt = async (index: number) => {
    pinned.current = false;
    await loadUntil(conversation.sessionId, index);
  };
  const lastIsStreamingText = items.at(-1)?.kind === "text" && (items.at(-1) as { streaming?: boolean }).streaming;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <PromptNavigator prompts={prompts} scroller={scroller} onLoad={loadPrompt} />
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-2.5 px-6 pt-6 pb-8">
          {history.before !== null && history.status === "done" && (
            <div className="flex justify-center">
              <Button
                size="xs"
                variant="ghost"
                disabled={history.loadingEarlier}
                onClick={() => {
                  // Keep the reader's position when older items are inserted above.
                  const el = scroller.current;
                  const fromBottom = el ? el.scrollHeight - el.scrollTop : 0;
                  pinned.current = false;
                  void loadEarlier(conversation.sessionId).then(() =>
                    requestAnimationFrame(() => el && (el.scrollTop = el.scrollHeight - fromBottom)),
                  );
                }}
              >
                {history.loadingEarlier && <Loader2 className="animate-spin" />} Load earlier messages
              </Button>
            </div>
          )}
          {history.status === "loading" && (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading conversation…
            </div>
          )}
          {history.status === "error" && (
            <div className="flex flex-col items-center gap-2 py-6 text-sm">
              <span className="text-danger">Couldn&apos;t load this conversation: {history.error}</span>
              <Button
                size="xs"
                variant="secondary"
                onClick={() =>
                  openSession(conversation.repoId, {
                    sessionId: conversation.sessionId,
                    title: conversation.title,
                    lastModified: conversation.lastModified ?? conversation.createdAt,
                    live: null,
                  })
                }
              >
                Retry
              </Button>
            </div>
          )}

          {items.map((item) => {
            switch (item.kind) {
              case "user":
                return (
                  <div key={item.id} data-prompt-id={item.id} className="ml-auto max-w-[85%] scroll-mt-4 rounded-2xl bg-user-bubble px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap animate-in fade-in-0 slide-in-from-bottom-1 duration-200">
                    {item.text}
                  </div>
                );
              case "text":
                return (
                  <div key={item.id} className={`text-sm leading-relaxed ${item.parent ? "ml-6 text-muted-foreground" : ""}`}>
                    <Markdown text={item.text} serif={!item.parent} />
                  </div>
                );
              case "tool":
                return <ToolCall key={item.id} item={item} repoPath={repoPath} />;
              case "notice":
                return (
                  <div key={item.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                    {NOTICE_ICON[item.level]}
                    <span className={item.level === "error" ? "text-danger" : ""}>{item.text}</span>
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
                      <span className="text-danger">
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
    </div>
  );
}
