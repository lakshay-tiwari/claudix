/**
 * WebSocket protocol between apps/web and apps/server.
 * Every message is a JSON object with a `type` discriminator.
 *
 * The server translates Claude Agent SDK messages into the small `AgentEvent`
 * union below, so the browser never depends on SDK types.
 */

export const WS_PATH = "/ws";
export const PROTOCOL_VERSION = 4;

/** Permission modes the UI may choose. Bypass modes are intentionally not offered. */
export const ALLOWED_PERMISSION_MODES = ["default", "acceptEdits", "plan"] as const;
export type ChatPermissionMode = (typeof ALLOWED_PERMISSION_MODES)[number];

export const MAX_PROMPT_CHARS = 200_000;

// ── Browser → server ────────────────────────────────────────

export type ClientMessage =
  | { type: "ping"; id: string }
  /** Start a new conversation. The server picks the Claude session ID and replies with chat.started. */
  | { type: "chat.start"; requestId: string; repoId: string; prompt: string; permissionMode?: ChatPermissionMode; model?: string; effort?: EffortLevel }
  /** Follow-up message. If the session isn't open in this server, it is resumed from Claude's storage. */
  | {
      type: "chat.send";
      requestId: string;
      sessionId: string;
      repoId: string;
      prompt: string;
      permissionMode?: ChatPermissionMode;
      /** Used when the session has to be reopened; an open session keeps its current model. */
      model?: string;
      effort?: EffortLevel;
    }
  /** Stop the current turn. The session stays open for follow-ups. */
  | { type: "chat.cancel"; sessionId: string }
  /** Re-attach to an open session after a reconnect; re-sends pending permission requests. */
  | { type: "chat.attach"; sessionId: string }
  /** Close the session's Claude process. History stays on disk and can be resumed. */
  | { type: "chat.close"; sessionId: string }
  | { type: "chat.setPermissionMode"; sessionId: string; mode: ChatPermissionMode }
  /** Switch an open session's model (null = Claude Code's default) and/or effort for its next turns. */
  | { type: "chat.setModel"; sessionId: string; model?: string | null; effort?: EffortLevel | null }
  /** Watch these directories (repository-relative) for the file explorer; replaces the previous set. */
  | { type: "fs.watch"; repoId: string; dirs: string[] }
  | { type: "fs.unwatch"; repoId: string }
  | {
      type: "permission.respond";
      sessionId: string;
      requestId: string;
      decision: "allow" | "deny";
      /** Allow: also apply the SDK's session-scoped suggestions so similar calls aren't asked again. */
      rememberForSession?: boolean;
      /**
       * Allow and don't ask again: "session" for this conversation only, "always" to save
       * the rule where Claude Code suggests (the same choice the terminal offers).
       */
      remember?: "session" | "always";
      /** Deny: reason shown to Claude. */
      message?: string;
    };

// ── Server → browser ────────────────────────────────────────

export type SessionState = "starting" | "running" | "idle" | "closed";

export type ServerMessage =
  | { type: "hello"; protocolVersion: number; serverVersion: string }
  | { type: "pong"; id: string; serverTime: number }
  | { type: "error"; code: ErrorCode; message: string; requestId?: string; sessionId?: string }
  | { type: "chat.started"; requestId: string; sessionId: string; repoId: string }
  /** Acknowledges chat.send once the prompt is accepted. */
  | { type: "chat.accepted"; requestId: string; sessionId: string }
  | {
      type: "chat.state";
      sessionId: string;
      state: SessionState;
      reason?: string;
      permissionMode?: ChatPermissionMode;
      /** Model and effort chosen for this session (null = Claude Code's default). */
      model?: string | null;
      effort?: EffortLevel | null;
    }
  | { type: "chat.event"; sessionId: string; event: AgentEvent }
  | ({ type: "permission.request"; sessionId: string } & PermissionRequest)
  | { type: "permission.resolved"; sessionId: string; requestId: string; outcome: "allowed" | "denied" | "cancelled" }
  | { type: "fs.changed"; repoId: string; changes: FsChange[] };

export interface FsChange {
  event: "add" | "addDir" | "change" | "unlink" | "unlinkDir";
  /** Repository-relative path. */
  path: string;
}

export type ErrorCode =
  | "bad_request"
  | "unknown_type"
  | "internal"
  | "not_found"
  | "busy"
  | "repo_unavailable"
  | "session_mismatch"
  | "sdk_error";

export interface PermissionRequest {
  requestId: string;
  toolName: string;
  toolUseId: string;
  input: Record<string, unknown>;
  /** Short human-readable label from the SDK, when provided. */
  title?: string;
  description?: string;
  decisionReason?: string;
  blockedPath?: string;
  /** True when "allow for this session" is available. */
  canRemember: boolean;
  /**
   * What "don't ask again" would allow, as Claude Code offers it in the terminal
   * (e.g. "Bash(npm test:*)"). Empty when nothing can be remembered.
   */
  rememberRules?: string[];
  /** Where "Always allow" is saved, when Claude Code suggests saving it (e.g. "this project"). */
  alwaysAllowWhere?: string;
  /** Set when a subagent asked. */
  agentId?: string;
}

// ── Normalized agent events ─────────────────────────────────

export type AgentEvent =
  | {
      kind: "init";
      model: string;
      cwd: string;
      tools: string[];
      permissionMode: string;
      claudeCodeVersion: string;
    }
  /** Incremental assistant text. `key` identifies one text block: `${messageId}:${index}`. */
  | { kind: "text_delta"; key: string; text: string; parentToolUseId: string | null }
  /** Complete text of a block (ends streaming for `key`). */
  | { kind: "text"; key: string; text: string; parentToolUseId: string | null }
  | { kind: "tool_use"; toolUseId: string; name: string; input: unknown; parentToolUseId: string | null }
  | { kind: "tool_result"; toolUseId: string; isError: boolean; content: string; truncated: boolean }
  | { kind: "tool_progress"; toolUseId: string; toolName: string; elapsedSeconds: number }
  | { kind: "status"; status: "requesting" | "compacting" | null }
  | { kind: "api_retry"; attempt: number; maxRetries: number; retryDelayMs: number; error: string }
  | { kind: "permission_denied"; toolUseId: string; toolName: string }
  | {
      kind: "result";
      subtype: string;
      isError: boolean;
      text?: string;
      errors?: string[];
      durationMs: number;
      costUsd: number;
      numTurns: number;
    }
  | { kind: "notice"; level: "info" | "warning" | "error"; text: string }
  /** A user prompt, echoed so every attached client renders the same timeline. */
  | { kind: "user_prompt"; text: string };

// ── Validation ──────────────────────────────────────────────

const isStr = (v: unknown): v is string => typeof v === "string";
const isMode = (v: unknown): v is ChatPermissionMode =>
  v === undefined || (ALLOWED_PERMISSION_MODES as readonly unknown[]).includes(v);
const isPrompt = (v: unknown): v is string => isStr(v) && v.trim().length > 0 && v.length <= MAX_PROMPT_CHARS;

export const CLIENT_MESSAGE_TYPES: readonly ClientMessage["type"][] = [
  "ping",
  "chat.start",
  "chat.send",
  "chat.cancel",
  "chat.attach",
  "chat.close",
  "chat.setPermissionMode",
  "chat.setModel",
  "permission.respond",
  "fs.watch",
  "fs.unwatch",
];

export const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];

/** Model identifiers look like "opus", "claude-sonnet-5-5" or "claude-opus-4-8[1m]". */
export function isModelId(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._:\-\[\]]{0,99}$/.test(v);
}
const isModelOpt = (v: unknown) => v === undefined || isModelId(v);
const isEffortOpt = (v: unknown) => v === undefined || (typeof v === "string" && (EFFORT_LEVELS as readonly string[]).includes(v));

export function isClientMessage(value: unknown): value is ClientMessage {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  switch (v.type) {
    case "ping":
      return isStr(v.id);
    case "chat.start":
      return isStr(v.requestId) && isStr(v.repoId) && isPrompt(v.prompt) && isMode(v.permissionMode) && isModelOpt(v.model) && isEffortOpt(v.effort);
    case "chat.send":
      return (
        isStr(v.requestId) && isStr(v.sessionId) && isStr(v.repoId) && isPrompt(v.prompt) && isMode(v.permissionMode) && isModelOpt(v.model) && isEffortOpt(v.effort)
      );
    case "chat.cancel":
    case "chat.attach":
    case "chat.close":
      return isStr(v.sessionId);
    case "chat.setPermissionMode":
      return isStr(v.sessionId) && v.mode !== undefined && isMode(v.mode);
    case "chat.setModel":
      return isStr(v.sessionId) && (v.model === null || isModelOpt(v.model)) && (v.effort === null || isEffortOpt(v.effort)) && (v.model !== undefined || v.effort !== undefined);
    case "fs.watch":
      return isStr(v.repoId) && Array.isArray(v.dirs) && v.dirs.length <= 1000 && v.dirs.every(isStr);
    case "fs.unwatch":
      return isStr(v.repoId);
    case "permission.respond":
      return (
        isStr(v.sessionId) &&
        isStr(v.requestId) &&
        (v.decision === "allow" || v.decision === "deny") &&
        (v.rememberForSession === undefined || typeof v.rememberForSession === "boolean") &&
        (v.remember === undefined || v.remember === "session" || v.remember === "always") &&
        (v.message === undefined || isStr(v.message))
      );
    default:
      return false;
  }
}
