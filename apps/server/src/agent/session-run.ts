/**
 * One open Claude conversation: a single Agent SDK `query()` in streaming-input
 * mode, so follow-up prompts reuse the same Claude process. The SDK runs the
 * agent loop and every tool; this class only forwards events, bridges
 * permission prompts to the browser, and manages lifetime.
 */
import { randomUUID } from "node:crypto";
import {
  query,
  type CanUseTool,
  type PermissionResult,
  type PermissionUpdate,
  type Query,
  type SDKMessage,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import type { FastifyBaseLogger } from "fastify";
import type { AgentEvent, ChatPermissionMode, PermissionRequest, Repository, ServerMessage, SessionState, EffortLevel } from "@claudix/shared";
import { InputQueue } from "./input-queue";
import { Normalizer } from "./normalize";

export interface Client {
  id: string;
  send(msg: ServerMessage): void;
}

/** Close the Claude process after this long with no browser attached. */
const DETACHED_GRACE_MS = 60_000;
/** Close the Claude process after this long idle (history stays on disk). */
const IDLE_CLOSE_MS = 15 * 60_000;
/** If an interrupt produces no result in time, stop waiting and close. */
const INTERRUPT_TIMEOUT_MS = 15_000;

/** Readable form of a "don't ask again" suggestion, e.g. "Bash(npm test:*)". */
function describeUpdate(u: PermissionUpdate): string[] {
  switch (u.type) {
    case "addRules":
    case "replaceRules":
      return u.behavior === "allow" ? u.rules.map((r) => (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName)) : [];
    case "addDirectories":
      return u.directories.map((d) => `access to ${d}`);
    case "setMode":
      return [u.mode === "acceptEdits" ? "auto-accept edits" : `${u.mode} mode`];
    default:
      return [];
  }
}

const WHERE: Partial<Record<PermissionUpdate["destination"], string>> = {
  localSettings: "this project, on this computer (.claude/settings.local.json)",
  projectSettings: "this project (.claude/settings.json)",
  userSettings: "all your projects (~/.claude/settings.json)",
};

interface Pending {
  request: PermissionRequest;
  input: Record<string, unknown>;
  /** Claude Code's suggestions, unchanged: what "Always allow" applies (it saves them, as in the terminal). */
  suggestions: PermissionUpdate[];
  /** The same rules limited to this conversation. */
  sessionSuggestions: PermissionUpdate[];
  settle: (result: PermissionResult, outcome: "allowed" | "denied" | "cancelled") => void;
}

export class BusyError extends Error {
  constructor() {
    super("Claude is still working on the previous message. Wait for it to finish or stop it.");
  }
}

export class SessionRun {
  readonly sessionId: string;
  readonly repo: Repository;
  state: SessionState = "starting";
  permissionMode: ChatPermissionMode;
  /** Chosen model and effort; null = Claude Code's default. */
  model: string | null;
  effort: EffortLevel | null;

  private q: Query | null = null;
  private readonly input = new InputQueue<SDKUserMessage>();
  private readonly normalizer = new Normalizer();
  private readonly clients = new Set<Client>();
  private readonly pending = new Map<string, Pending>();
  private turnActive = false;
  /** Background work Claude Code started (shell commands, subagents) that hasn't finished yet. */
  private readonly backgroundTasks = new Set<string>();
  private graceTimer: NodeJS.Timeout | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private interruptTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly opts: {
      sessionId: string;
      repo: Repository;
      resume: boolean;
      permissionMode: ChatPermissionMode;
      model?: string;
      effort?: EffortLevel;
      log: FastifyBaseLogger;
      onClosed: (run: SessionRun) => void;
    },
  ) {
    this.sessionId = opts.sessionId;
    this.repo = opts.repo;
    this.permissionMode = opts.permissionMode;
    this.model = opts.model ?? null;
    this.effort = opts.effort ?? null;
  }

  get busy(): boolean {
    return this.turnActive;
  }

  start(): void {
    this.q = query({
      prompt: this.input,
      options: {
        cwd: this.repo.path,
        // New conversations get an ID we choose, so the browser knows it immediately.
        ...(this.opts.resume ? { resume: this.sessionId } : { sessionId: this.sessionId }),
        includePartialMessages: true,
        systemPrompt: { type: "preset", preset: "claude_code" },
        // settingSources omitted: loads user/project/local settings (incl. CLAUDE.md and
        // the user's own allow/deny rules), matching the Claude Code CLI.
        permissionMode: this.permissionMode,
        ...(this.model ? { model: this.model } : {}),
        ...(this.effort ? { effort: this.effort } : {}),
        canUseTool: this.canUseTool,
        stderr: (data) => this.opts.log.debug({ sessionId: this.sessionId, stderr: data.trimEnd() }, "claude stderr"),
      },
    });
    void this.consume(this.q);
  }

  // ── Clients ───────────────────────────────────────────────

  attach(client: Client): void {
    this.clients.add(client);
    if (this.graceTimer) {
      clearTimeout(this.graceTimer);
      this.graceTimer = null;
    }
    client.send(this.stateMessage());
    for (const p of this.pending.values()) client.send({ type: "permission.request", sessionId: this.sessionId, ...p.request });
  }

  detach(client: Client): void {
    if (!this.clients.delete(client) || this.clients.size > 0 || this.state === "closed") return;
    // Work in progress keeps going without a browser (like the terminal): Claude finishes the turn
    // and its background tasks, and a prompt waiting for approval stays open until someone returns.
    if (this.working) return;
    this.scheduleDetachedClose();
  }

  /** A turn is running or background work Claude started is still going. */
  private get working(): boolean {
    return this.turnActive || this.backgroundTasks.size > 0;
  }

  /** Track background tasks, and turns Claude Code starts by itself (e.g. when a background task finishes). */
  private track(message: SDKMessage): void {
    if (message.type === "system") {
      if (message.subtype === "task_started" && !message.ambient) this.backgroundTasks.add(message.task_id);
      else if (message.subtype === "task_notification") this.backgroundTasks.delete(message.task_id);
      else if (message.subtype === "task_updated" && ["completed", "failed", "killed"].includes(message.patch.status ?? "")) {
        this.backgroundTasks.delete(message.task_id);
      } else return;
      if (!this.working) this.whenIdle();
      return;
    }
    // Main-thread output while no turn is open: Claude Code continued on its own.
    if (!this.turnActive && (message.type === "assistant" || message.type === "stream_event") && !message.parent_tool_use_id) {
      this.turnActive = true;
      this.clearIdle();
      if (this.graceTimer) {
        clearTimeout(this.graceTimer);
        this.graceTimer = null;
      }
      this.setState("running");
    }
  }

  /** With nobody watching and nothing running, close the process after a short grace period (history stays on disk). */
  private scheduleDetachedClose(): void {
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = setTimeout(() => this.close("No browser attached"), DETACHED_GRACE_MS);
    this.graceTimer.unref();
  }

  hasClient(client: Client): boolean {
    return this.clients.has(client);
  }

  private broadcast(msg: ServerMessage): void {
    for (const c of this.clients) c.send(msg);
  }

  private emit(event: AgentEvent): void {
    this.broadcast({ type: "chat.event", sessionId: this.sessionId, event });
  }

  private stateMessage(reason?: string): ServerMessage {
    return {
      type: "chat.state",
      sessionId: this.sessionId,
      state: this.state,
      reason,
      permissionMode: this.permissionMode,
      model: this.model,
      effort: this.effort,
    };
  }

  private setState(state: SessionState, reason?: string): void {
    this.state = state;
    this.broadcast(this.stateMessage(reason));
  }

  // ── Turns ─────────────────────────────────────────────────

  /** Queue a user prompt. Throws BusyError while a turn is running: one query per session at a time. */
  send(prompt: string): void {
    if (this.state === "closed") throw new Error("Session is closed");
    if (this.turnActive) throw new BusyError();
    this.clearIdle();
    this.turnActive = true;
    this.emit({ kind: "user_prompt", text: prompt });
    this.setState("running");
    this.input.push({ type: "user", message: { role: "user", content: prompt }, parent_tool_use_id: null });
  }

  async cancel(): Promise<void> {
    if (!this.turnActive || !this.q) return;
    // Settle open permission prompts first so the SDK isn't blocked on them.
    for (const p of [...this.pending.values()]) {
      p.settle({ behavior: "deny", message: "The user stopped this turn.", interrupt: true }, "cancelled");
    }
    try {
      await this.q.interrupt();
    } catch (err) {
      this.opts.log.warn({ err, sessionId: this.sessionId }, "interrupt failed");
    }
    // A result normally follows an interrupt. If none does, don't leave the session stuck.
    this.interruptTimer = setTimeout(() => {
      if (this.turnActive) this.close("Claude did not respond to the stop request");
    }, INTERRUPT_TIMEOUT_MS);
    this.interruptTimer.unref();
  }

  async setPermissionMode(mode: ChatPermissionMode): Promise<void> {
    if (!this.q) return;
    const res = await this.q.setPermissionMode(mode);
    const effective = (res as { mode?: string } | undefined)?.mode;
    this.permissionMode = (effective as ChatPermissionMode | undefined) ?? mode;
    this.broadcast(this.stateMessage());
  }

  /** Change model and/or effort for the following turns (undefined = leave as is, null = default). */
  async setModel(model: string | null | undefined, effort: EffortLevel | null | undefined): Promise<void> {
    if (!this.q || this.state === "closed") return;
    if (model !== undefined) {
      await this.q.setModel(model ?? undefined);
      this.model = model;
    }
    if (effort !== undefined) {
      // Session-scoped flag layer only: doesn't touch the user's settings files.
      await this.q.applyFlagSettings({ effortLevel: effort });
      this.effort = effort;
    }
    this.broadcast(this.stateMessage());
  }

  private async consume(q: Query): Promise<void> {
    let failure: string | undefined;
    try {
      for await (const message of q) {
        this.track(message);
        for (const event of this.normalizer.normalize(message)) this.emit(event);
        if (message.type === "result") this.endTurn();
      }
    } catch (err) {
      if (this.state !== "closed") {
        failure = err instanceof Error ? err.message : String(err);
        this.opts.log.error({ err, sessionId: this.sessionId }, "agent query failed");
        this.broadcast({ type: "error", code: "sdk_error", message: failure, sessionId: this.sessionId });
      }
    } finally {
      this.close(failure ? `Claude process ended: ${failure}` : "Claude process ended");
    }
  }

  private endTurn(): void {
    this.turnActive = false;
    if (this.interruptTimer) {
      clearTimeout(this.interruptTimer);
      this.interruptTimer = null;
    }
    // Any prompt still open belongs to the finished turn.
    for (const p of [...this.pending.values()]) p.settle({ behavior: "deny", message: "Turn ended." }, "cancelled");
    this.setState("idle");
    if (!this.working) this.whenIdle();
  }

  /** Nothing is running: close after a long idle period, or soon if nobody is watching. History stays on disk. */
  private whenIdle(): void {
    if (this.state === "closed") return;
    this.clearIdle();
    this.idleTimer = setTimeout(() => this.close("Closed after inactivity"), IDLE_CLOSE_MS);
    this.idleTimer.unref();
    if (this.clients.size === 0) this.scheduleDetachedClose();
  }

  private clearIdle(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  // ── Permissions ───────────────────────────────────────────

  private canUseTool: CanUseTool = (toolName, input, options) =>
    new Promise<PermissionResult>((resolve) => {
      const requestId = randomUUID();
      const suggestions = (options.suggestions ?? []).filter((s) => s.type !== "removeRules" && s.type !== "removeDirectories");
      const sessionSuggestions = suggestions.map((s) => ({ ...s, destination: "session" as const }));
      const rememberRules = [...new Set(suggestions.flatMap(describeUpdate))];
      const savedTo = suggestions.map((s) => WHERE[s.destination]).find(Boolean);
      const request: PermissionRequest = {
        requestId,
        toolName,
        toolUseId: options.toolUseID,
        input,
        title: options.title,
        description: options.description,
        decisionReason: options.decisionReason,
        blockedPath: options.blockedPath,
        canRemember: rememberRules.length > 0,
        rememberRules,
        alwaysAllowWhere: rememberRules.length > 0 ? savedTo : undefined,
        agentId: options.agentID,
      };

      const onAbort = () => settle({ behavior: "deny", message: "Cancelled." }, "cancelled");
      const settle: Pending["settle"] = (result, outcome) => {
        if (!this.pending.delete(requestId)) return;
        options.signal.removeEventListener("abort", onAbort);
        this.broadcast({ type: "permission.resolved", sessionId: this.sessionId, requestId, outcome });
        resolve(result);
      };

      if (options.signal.aborted) return resolve({ behavior: "deny", message: "Cancelled." });
      options.signal.addEventListener("abort", onAbort, { once: true });
      this.pending.set(requestId, { request, input, suggestions, sessionSuggestions, settle });
      this.broadcast({ type: "permission.request", sessionId: this.sessionId, ...request });
    });

  /** Returns false if the request is unknown (already settled or never existed). */
  respond(requestId: string, decision: "allow" | "deny", remember?: "session" | "always", message?: string): boolean {
    const p = this.pending.get(requestId);
    if (!p) return false;
    if (decision === "allow") {
      // "always" hands Claude Code its own suggestions back unchanged, so Claude Code saves the
      // rule exactly as the terminal's "don't ask again" does. We never edit settings files ourselves.
      const updates = remember === "always" && p.request.alwaysAllowWhere ? p.suggestions : remember ? p.sessionSuggestions : [];
      p.settle({ behavior: "allow", updatedInput: p.input, updatedPermissions: updates.length ? updates : undefined }, "allowed");
    } else {
      p.settle({ behavior: "deny", message: message?.trim() || "The user denied this action." }, "denied");
    }
    return true;
  }

  // ── Lifetime ──────────────────────────────────────────────

  close(reason: string): void {
    if (this.state === "closed") return;
    for (const p of [...this.pending.values()]) p.settle({ behavior: "deny", message: "Session closed.", interrupt: true }, "cancelled");
    this.turnActive = false;
    this.state = "closed";
    for (const t of [this.graceTimer, this.idleTimer, this.interruptTimer]) if (t) clearTimeout(t);
    this.input.end();
    try {
      this.q?.close();
    } catch (err) {
      this.opts.log.warn({ err, sessionId: this.sessionId }, "query close failed");
    }
    this.broadcast(this.stateMessage(reason));
    this.clients.clear();
    this.opts.log.info({ sessionId: this.sessionId, reason }, "session closed");
    this.opts.onClosed(this);
  }
}
