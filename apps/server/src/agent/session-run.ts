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

interface Pending {
  request: PermissionRequest;
  input: Record<string, unknown>;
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
    // Keep the process (and any pending permission prompt) briefly so a reload can re-attach.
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
    this.idleTimer = setTimeout(() => this.close("Closed after inactivity"), IDLE_CLOSE_MS);
    this.idleTimer.unref();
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
      const sessionSuggestions = (options.suggestions ?? []).filter((s) => s.destination === "session");
      const request: PermissionRequest = {
        requestId,
        toolName,
        toolUseId: options.toolUseID,
        input,
        title: options.title,
        description: options.description,
        decisionReason: options.decisionReason,
        blockedPath: options.blockedPath,
        canRemember: sessionSuggestions.length > 0,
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
      this.pending.set(requestId, { request, input, sessionSuggestions, settle });
      this.broadcast({ type: "permission.request", sessionId: this.sessionId, ...request });
    });

  /** Returns false if the request is unknown (already settled or never existed). */
  respond(requestId: string, decision: "allow" | "deny", rememberForSession = false, message?: string): boolean {
    const p = this.pending.get(requestId);
    if (!p) return false;
    if (decision === "allow") {
      p.settle(
        {
          behavior: "allow",
          updatedInput: p.input,
          // Only session-scoped suggestions: never write the user's settings files from here.
          updatedPermissions: rememberForSession && p.sessionSuggestions.length ? p.sessionSuggestions : undefined,
        },
        "allowed",
      );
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
