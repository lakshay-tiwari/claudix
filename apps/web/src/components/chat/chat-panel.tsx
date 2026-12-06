"use client";

import { useState } from "react";
import { AlertTriangle, Check, Copy, MessageSquarePlus } from "lucide-react";
import type { RepositoryWithStatus } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { useChat } from "@/store/chat";
import { useConnection } from "@/store/connection";
import { fullTimestamp, relativeTime } from "@/lib/time";
import { Composer } from "./composer";
import { Timeline } from "./timeline";

export function ChatPanel({ repo }: { repo: RepositoryWithStatus }) {
  const conversation = useChat((s) => (s.activeId ? s.conversations[s.activeId] : undefined));
  const activeForRepo = conversation && conversation.repoId === repo.id ? conversation : undefined;
  const { pendingStart, startError, newPermissionMode, startConversation, sendMessage, cancel, setPermissionMode, select } = useChat();
  const connected = useConnection((s) => s.status === "open");

  const disabledReason = !connected ? "Not connected to the Claudix server" : !repo.available ? "Repository folder is missing" : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b px-4 whitespace-nowrap">
        <span className="max-w-[30%] shrink-0 truncate text-sm font-medium" title={repo.name}>
          {repo.name}
        </span>
        {activeForRepo ? (
          <>
            <span className="min-w-0 truncate text-sm text-muted-foreground">/ {activeForRepo.title}</span>
            <SessionIdBadge sessionId={activeForRepo.sessionId} />
            {activeForRepo.lastModified && (
              <span className="shrink-0 text-xs text-muted-foreground" title={fullTimestamp(activeForRepo.lastModified)}>
                {relativeTime(activeForRepo.lastModified)}
              </span>
            )}
          </>
        ) : (
          <span className="truncate font-mono text-xs text-muted-foreground" title={repo.path}>
            {repo.path}
          </span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {activeForRepo?.model && <span className="hidden text-xs text-muted-foreground xl:inline">{activeForRepo.model}</span>}
          {activeForRepo && (
            <Button size="xs" variant="ghost" onClick={() => select(null)}>
              <MessageSquarePlus /> New
            </Button>
          )}
        </div>
      </header>

      {activeForRepo ? (
        <>
          <Timeline conversation={activeForRepo} repoPath={repo.path} />
          <Composer
            placeholder="Reply to Claude…"
            running={activeForRepo.state === "running" || activeForRepo.state === "starting"}
            disabled={!!disabledReason}
            disabledReason={disabledReason}
            mode={activeForRepo.permissionMode}
            onModeChange={(m) => setPermissionMode(activeForRepo.sessionId, m)}
            onSubmit={(t) => sendMessage(activeForRepo.sessionId, t)}
            onStop={() => cancel(activeForRepo.sessionId)}
          />
        </>
      ) : (
        <>
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            {repo.available ? (
              <>
                <p className="text-sm">New conversation in <span className="font-medium">{repo.name}</span></p>
                <p className="text-xs text-muted-foreground">Claude works in {repo.path}</p>
              </>
            ) : (
              <span className="flex items-center gap-2 text-sm text-warn">
                <AlertTriangle className="size-4" /> This folder is missing or unreadable.
              </span>
            )}
            {startError && <p className="text-sm text-danger">{startError}</p>}
          </div>
          <Composer
            placeholder={`Ask Claude to work on ${repo.name}…`}
            running={!!pendingStart}
            disabled={!!disabledReason}
            disabledReason={disabledReason}
            mode={newPermissionMode}
            onModeChange={(m) => setPermissionMode(null, m)}
            onSubmit={(t) => startConversation(repo.id, t)}
          />
        </>
      )}
    </div>
  );
}

function SessionIdBadge({ sessionId }: { sessionId: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={`Session ${sessionId} (click to copy)`}
      onClick={() => {
        void navigator.clipboard?.writeText(sessionId).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        });
      }}
      className="flex shrink-0 items-center gap-1 rounded px-1 font-mono text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {sessionId.slice(0, 8)}
      {copied ? <Check className="size-3" /> : <Copy className="size-3 opacity-60" />}
    </button>
  );
}
