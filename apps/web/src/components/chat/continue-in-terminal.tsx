"use client";

import { useState } from "react";
import { Check, Copy, SquareTerminal, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useChat, type Conversation } from "@/store/chat";

/** POSIX single-quote a path for a shell command. */
function shellQuote(s: string): string {
  return /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}

export function resumeCommand(repoPath: string, sessionId: string): string {
  return `cd ${shellQuote(repoPath)} && claude --resume ${sessionId}`;
}

/**
 * Hand a conversation over to the terminal. Sessions created through the Agent
 * SDK are hidden from Claude Code's interactive `claude --resume` picker (it
 * skips SDK/headless entrypoints), but resuming by ID works and keeps the full
 * context, in the same directory and with the same session ID.
 */
export function ContinueInTerminal({ conversation, repoPath }: { conversation: Conversation; repoPath: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const closeSession = useChat((s) => s.closeSession);
  const command = resumeCommand(repoPath, conversation.sessionId);
  const live = conversation.state === "starting" || conversation.state === "running" || conversation.state === "idle";
  const busy = conversation.state === "starting" || conversation.state === "running";

  return (
    <>
      <Button size="xs" variant="ghost" onClick={() => setOpen(true)} title="Continue this conversation in a terminal">
        <SquareTerminal /> <span className="hidden lg:inline">Terminal</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Continue in terminal</DialogTitle>
            <DialogDescription>
              Run this in a terminal to pick up this conversation with its full context, in the same folder and with the same session ID.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-start gap-2 rounded-md border bg-code p-2.5">
            <code className="min-w-0 flex-1 font-mono text-xs leading-relaxed break-all" style={{ color: "var(--code-fg)" }} aria-label="Resume command">
              {command}
            </code>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Copy command"
              onClick={() =>
                navigator.clipboard?.writeText(command).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                })
              }
            >
              {copied ? <Check /> : <Copy />}
            </Button>
          </div>

          {live && (
            <div className="flex items-start gap-2 rounded-md border border-warn/30 bg-warn/5 p-2.5 text-xs">
              <TriangleAlert className="mt-px size-3.5 shrink-0 text-warn" />
              <div className="min-w-0 flex-1 space-y-2">
                <p>
                  This conversation is still open here{busy ? " and Claude is working" : ""}. Close it in Claudix before resuming in the terminal, so two Claude
                  processes don&apos;t write to the same session.
                </p>
                <Button size="xs" variant="outline" onClick={() => closeSession(conversation.sessionId)}>
                  {busy ? "Stop and close here" : "Close here"}
                </Button>
              </div>
            </div>
          )}

          <p className="text-xs leading-relaxed text-muted-foreground">
            Conversations started in Claudix won&apos;t be listed in the interactive <code className="font-mono">claude --resume</code> picker: Claude Code
            hides sessions created through its SDK there. Resuming by ID, as above, works normally. You can come back to it here afterwards. Send a message in
            Claudix and it continues from wherever the terminal left off.
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
