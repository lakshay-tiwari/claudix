"use client";

import { useMemo, useState } from "react";
import { Loader2, MessageSquare, ShieldQuestion } from "lucide-react";
import type { SessionSummary } from "@claudix/shared";
import { fullTimestamp, relativeTime } from "@/lib/time";
import { useChat } from "@/store/chat";
import { useRepos } from "@/store/repos";
import { useSessions } from "@/store/sessions";

const PAGE = 15;

interface Row {
  sessionId: string;
  title: string;
  lastModified: number;
  summary?: SessionSummary;
}

/** Sessions of one repository: Claude's stored sessions plus any just started here that aren't on disk yet. */
export function SessionList({ repoId }: { repoId: string }) {
  const entry = useSessions((s) => s.byRepo[repoId]);
  const conversations = useChat((s) => s.conversations);
  const activeId = useChat((s) => s.activeId);
  const activeRepoId = useRepos((s) => s.activeRepoId);
  const openSession = useChat((s) => s.openSession);
  const selectConversation = useChat((s) => s.select);
  const selectRepo = useRepos((s) => s.select);
  const [limit, setLimit] = useState(PAGE);

  const rows = useMemo<Row[]>(() => {
    const stored = entry?.sessions ?? [];
    const known = new Set(stored.map((s) => s.sessionId));
    const localOnly = Object.values(conversations)
      .filter((c) => c.repoId === repoId && !known.has(c.sessionId))
      .map((c) => ({ sessionId: c.sessionId, title: c.title, lastModified: c.lastModified ?? c.createdAt }));
    return [...localOnly, ...stored.map((s) => ({ sessionId: s.sessionId, title: s.title, lastModified: s.lastModified, summary: s }))].sort(
      (a, b) => b.lastModified - a.lastModified,
    );
  }, [entry?.sessions, conversations, repoId]);

  if (!entry || (entry.loading && !entry.loaded)) {
    return <div className="py-1 pl-8 text-xs text-muted-foreground">Loading…</div>;
  }
  if (entry.error) return <div className="py-1 pr-2 pl-8 text-xs text-red-300">{entry.error}</div>;
  if (rows.length === 0) return <div className="py-1 pl-8 text-xs text-muted-foreground">No conversations yet</div>;

  return (
    <ul className="space-y-px pb-1">
      {rows.slice(0, limit).map((row) => {
        const conv = conversations[row.sessionId];
        const active = row.sessionId === activeId && repoId === activeRepoId;
        const live = conv?.state && conv.state !== "unknown" && conv.state !== "closed" ? conv.state : (row.summary?.live ?? null);
        const needsApproval = (conv?.pending.length ?? 0) > 0;
        return (
          <li key={row.sessionId}>
            <button
              type="button"
              onClick={() => {
                selectRepo(repoId);
                if (row.summary) openSession(repoId, row.summary);
                else selectConversation(row.sessionId);
              }}
              title={`${row.title}\nSession ${row.sessionId}\n${fullTimestamp(row.lastModified)}`}
              aria-current={active ? "true" : undefined}
              className={`flex w-full items-center gap-2 rounded-md py-1 pr-2 pl-7 text-left text-[13px] transition-colors ${
                active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              {needsApproval ? (
                <ShieldQuestion className="size-3.5 shrink-0 text-amber-500" aria-label="Needs approval" />
              ) : live === "running" || live === "starting" ? (
                <Loader2 className="size-3.5 shrink-0 animate-spin" aria-label="Working" />
              ) : (
                <MessageSquare className={`size-3.5 shrink-0 ${live ? "text-emerald-500" : ""}`} aria-label={live ? "Open" : undefined} />
              )}
              <span className="min-w-0 flex-1 truncate">{row.title}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground/70 tabular-nums">{relativeTime(row.lastModified)}</span>
            </button>
          </li>
        );
      })}
      {rows.length > limit && (
        <li>
          <button type="button" onClick={() => setLimit((l) => l + PAGE * 2)} className="py-1 pl-7 text-xs text-muted-foreground hover:text-foreground">
            Show {Math.min(rows.length - limit, PAGE * 2)} more
          </button>
        </li>
      )}
    </ul>
  );
}
