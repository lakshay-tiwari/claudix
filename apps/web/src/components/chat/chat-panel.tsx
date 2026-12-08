"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Bug,
  Check,
  Copy,
  FlaskConical,
  FolderGit2,
  GitBranch,
  GitCompare,
  Lightbulb,
  Plus,
  Sparkle,
  type LucideIcon,
} from "lucide-react";
import type { RepositoryWithStatus } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { useChat } from "@/store/chat";
import { useConnection } from "@/store/connection";
import { fullTimestamp, relativeTime } from "@/lib/time";
import { useChanges } from "@/store/changes";
import { useUi } from "@/store/ui";
import { Composer, type ComposerHandle } from "./composer";
import { ContinueInTerminal } from "./continue-in-terminal";
import { Timeline } from "./timeline";

const SUGGESTIONS: { icon: LucideIcon; label: string; prompt: string }[] = [
  { icon: BookOpen, label: "Explain", prompt: "Explain how this repository is organised and what its main parts do." },
  { icon: Bug, label: "Find bugs", prompt: "Look through this repository for likely bugs or risky code and list the most important ones first." },
  { icon: FlaskConical, label: "Write tests", prompt: "Find important code that isn't tested yet and write tests for it." },
  { icon: GitCompare, label: "Review changes", prompt: "Review my uncommitted changes (git diff) and point out problems or improvements." },
  { icon: Lightbulb, label: "Plan a feature", prompt: "Help me plan a new feature: " },
];

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function ChatPanel({ repo }: { repo: RepositoryWithStatus }) {
  const conversation = useChat((s) => (s.activeId ? s.conversations[s.activeId] : undefined));
  const activeForRepo = conversation && conversation.repoId === repo.id ? conversation : undefined;
  const { pendingStart, startError, newPermissionMode, startConversation, sendMessage, cancel, setPermissionMode, setModel, select } = useChat();
  const prefs = useUi((s) => s.prefs);
  const branch = useChanges((s) => (s.repoId === repo.id && s.status?.git ? s.status.branch : null));
  const connected = useConnection((s) => s.status === "open");
  const composer = useRef<ComposerHandle>(null);

  const disabledReason = !connected ? "Not connected to the Claudix server" : !repo.available ? "Repository folder is missing" : undefined;

  if (!activeForRepo) {
    // Start screen: greeting, composer and suggestions, centred.
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex justify-center pt-5">
          <span className="flex max-w-[80%] items-center gap-1.5 rounded-lg bg-muted/60 px-3 py-1 text-[13px] text-muted-foreground" title={repo.path}>
            <FolderGit2 className="size-3.5 shrink-0" />
            <span className="truncate text-foreground/90">{repo.name}</span>
            {branch && (
              <>
                <span aria-hidden>·</span>
                <GitBranch className="size-3.5 shrink-0" />
                <span className="truncate font-mono text-xs">{branch}</span>
              </>
            )}
          </span>
        </div>
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-6 pb-[12vh]">
          <h1 className="mb-7 flex items-center justify-center gap-3 text-center font-serif text-[2.4rem] leading-tight font-normal tracking-tight">
            <Sparkle className="size-8 shrink-0 fill-brand text-brand" aria-hidden />
            <span>{greeting()}</span>
          </h1>
          {!repo.available && (
            <p className="mb-3 flex items-center justify-center gap-2 text-sm text-warn">
              <AlertTriangle className="size-4" /> This folder is missing or unreadable.
            </p>
          )}
          <Composer
            ref={composer}
            hero
            repoId={repo.id}
            placeholder={`How can I help with ${repo.name} today?`}
            running={!!pendingStart}
            disabled={!!disabledReason}
            disabledReason={disabledReason}
            mode={newPermissionMode}
            onModeChange={(m) => setPermissionMode(null, m)}
            model={prefs.model}
            effort={prefs.effort}
            onModelChange={(m, e) => setModel(null, m, e)}
            onSubmit={(t) => startConversation(repo.id, t)}
          />
          {startError && <p className="mt-3 text-center text-sm text-danger">{startError}</p>}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {SUGGESTIONS.map(({ icon: Icon, label, prompt }) => (
              <button
                key={label}
                type="button"
                disabled={!!disabledReason}
                onClick={() => composer.current?.fill(prompt)}
                className="flex items-center gap-1.5 rounded-lg border bg-chip px-3 py-1.5 text-[13px] text-foreground/85 transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <Icon className="size-3.5 text-muted-foreground" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 px-4 whitespace-nowrap">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="max-w-48 shrink-0 truncate text-sm text-muted-foreground" title={repo.path}>
            {repo.name}
          </span>
          <span className="text-muted-foreground/50">/</span>
          <span className="min-w-0 truncate text-sm font-medium" title={activeForRepo.title}>
            {activeForRepo.title}
          </span>
          <SessionIdBadge sessionId={activeForRepo.sessionId} />
          {activeForRepo.lastModified && (
            <span className="hidden shrink-0 text-xs text-muted-foreground lg:inline" title={fullTimestamp(activeForRepo.lastModified)}>
              {relativeTime(activeForRepo.lastModified)}
            </span>
          )}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <ContinueInTerminal conversation={activeForRepo} repoPath={repo.path} />
          <Button size="xs" variant="ghost" onClick={() => select(null)}>
            <Plus /> <span className="hidden lg:inline">New chat</span>
          </Button>
        </div>
      </header>

      <Timeline conversation={activeForRepo} repoPath={repo.path} />
      <Composer
        placeholder="Reply to Claude…"
        repoId={repo.id}
        running={activeForRepo.state === "running" || activeForRepo.state === "starting"}
        disabled={!!disabledReason}
        disabledReason={disabledReason}
        mode={activeForRepo.permissionMode}
        onModeChange={(m) => setPermissionMode(activeForRepo.sessionId, m)}
        model={activeForRepo.modelChoice}
        effort={activeForRepo.effort}
        onModelChange={(m, e) => setModel(activeForRepo.sessionId, m, e)}
        onSubmit={(t) => sendMessage(activeForRepo.sessionId, t)}
        onStop={() => cancel(activeForRepo.sessionId)}
      />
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
