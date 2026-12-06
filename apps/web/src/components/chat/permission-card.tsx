"use client";

import { useState } from "react";
import { ShieldQuestion } from "lucide-react";
import type { PermissionRequest } from "@claudix/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useChat } from "@/store/chat";
import { ToolInput } from "./tool-input";
import { toolSummary } from "./tool-summary";

export function PermissionCard({ sessionId, request, repoPath }: { sessionId: string; request: PermissionRequest; repoPath?: string }) {
  const respond = useChat((s) => s.respond);
  const [denying, setDenying] = useState(false);
  const [reason, setReason] = useState("");
  const summary = toolSummary(request.toolName, request.input, repoPath);

  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm" role="alertdialog" aria-label={`Allow ${request.toolName}?`}>
      <div className="mb-2 flex items-start gap-2">
        <ShieldQuestion className="mt-0.5 size-4 shrink-0 text-amber-500" />
        <div className="min-w-0">
          <div className="font-medium">
            {request.title ?? (
              <>
                Allow <span className="font-mono">{request.toolName}</span>
                {summary && <span className="font-normal text-muted-foreground"> · {summary}</span>}
              </>
            )}
          </div>
          {(request.description || request.decisionReason) && (
            <p className="mt-0.5 text-xs text-muted-foreground">{request.description ?? request.decisionReason}</p>
          )}
          {request.blockedPath && <p className="mt-0.5 font-mono text-xs text-muted-foreground">Path: {request.blockedPath}</p>}
        </div>
      </div>

      <div className="mb-3 max-h-64 overflow-auto">
        <ToolInput name={request.toolName} input={request.input} />
      </div>

      {denying ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            respond(sessionId, request.requestId, "deny", { message: reason });
          }}
        >
          <Input autoFocus placeholder="Tell Claude why (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button type="submit" variant="destructive" size="sm">
            Deny
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDenying(false)}>
            Back
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => respond(sessionId, request.requestId, "allow")}>
            Allow
          </Button>
          {request.canRemember && (
            <Button size="sm" variant="secondary" onClick={() => respond(sessionId, request.requestId, "allow", { remember: true })}>
              Allow for this session
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setDenying(true)}>
            Deny…
          </Button>
        </div>
      )}
    </div>
  );
}
