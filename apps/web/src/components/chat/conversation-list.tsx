"use client";

import { useMemo } from "react";
import { Loader2, MessageSquare, Plus, ShieldQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useChat } from "@/store/chat";

/**
 * Conversations started from this browser for the active repository.
 * Phase 4 replaces this with the full history read from Claude Code's storage.
 */
export function ConversationList({ repoId }: { repoId: string }) {
  const conversations = useChat((s) => s.conversations);
  const activeId = useChat((s) => s.activeId);
  const select = useChat((s) => s.select);
  const list = useMemo(
    () => Object.values(conversations).filter((c) => c.repoId === repoId).sort((a, b) => b.createdAt - a.createdAt),
    [conversations, repoId],
  );

  return (
    <div className="flex min-h-0 flex-col border-t">
      <div className="flex items-center justify-between px-3 pt-3 pb-1.5">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Conversations</span>
        <Button size="icon-xs" variant="ghost" aria-label="New conversation" onClick={() => select(null)}>
          <Plus />
        </Button>
      </div>
      <div className="max-h-[40vh] overflow-y-auto px-1.5 pb-2">
        {list.length === 0 ? (
          <p className="px-2 py-1 text-xs text-muted-foreground">No conversations yet.</p>
        ) : (
          <ul className="space-y-px">
            {list.map((c) => {
              const active = c.sessionId === activeId;
              return (
                <li key={c.sessionId}>
                  <button
                    type="button"
                    onClick={() => select(c.sessionId)}
                    title={`${c.title}\n${c.sessionId}`}
                    aria-current={active ? "true" : undefined}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
                      active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    }`}
                  >
                    {c.pending.length > 0 ? (
                      <ShieldQuestion className="size-3.5 shrink-0 text-amber-500" aria-label="Needs approval" />
                    ) : c.state === "running" || c.state === "starting" ? (
                      <Loader2 className="size-3.5 shrink-0 animate-spin" aria-label="Working" />
                    ) : (
                      <MessageSquare className="size-3.5 shrink-0" />
                    )}
                    <span className="truncate">{c.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
