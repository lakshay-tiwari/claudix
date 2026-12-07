/**
 * Owns every open SessionRun. Guarantees at most one Claude process per
 * session ID, and that a session only ever runs in the repository it was
 * recorded in.
 */
import { randomUUID } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import type { ChatPermissionMode, ErrorCode, Repository, EffortLevel } from "@claudix/shared";
import { HttpError } from "../errors";
import { resolveRepository } from "../repos";
import { verifySessionRepo as verifyRecordedRepo } from "../sessions";
import { isAllowedModel } from "../models";

type ModelChoice = { model?: string; effort?: EffortLevel };
import { BusyError, SessionRun, type Client } from "./session-run";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ChatError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function createRegistry(log: FastifyBaseLogger) {
  const runs = new Map<string, SessionRun>();
  /** Resumes in progress, so concurrent sends for one session share a single process. */
  const opening = new Map<string, Promise<SessionRun>>();

  function newRun(sessionId: string, repo: Repository, resume: boolean, permissionMode: ChatPermissionMode, choice: ModelChoice): SessionRun {
    const run = new SessionRun({
      sessionId,
      repo,
      resume,
      permissionMode,
      model: choice.model,
      effort: choice.effort,
      log,
      onClosed: (r) => {
        if (runs.get(r.sessionId) === r) runs.delete(r.sessionId);
      },
    });
    runs.set(sessionId, run);
    return run;
  }

  async function repoOrThrow(repoId: string): Promise<Repository> {
    try {
      return await resolveRepository(repoId);
    } catch (err) {
      if (err instanceof HttpError) throw new ChatError("repo_unavailable", err.message);
      throw err;
    }
  }

  /** Confirm that a stored session was recorded in this repository before resuming it there. */
  async function verifySessionRepo(sessionId: string, repo: Repository): Promise<void> {
    try {
      await verifyRecordedRepo(sessionId, repo);
    } catch (err) {
      if (err instanceof HttpError && (err.code === "not_found" || err.code === "session_mismatch")) throw new ChatError(err.code, err.message);
      throw err;
    }
  }

  async function checkModel(choice: ModelChoice): Promise<void> {
    if (choice.model && !(await isAllowedModel(choice.model))) throw new ChatError("bad_request", `Unknown model: ${choice.model}`);
  }

  async function start(client: Client, requestId: string, repoId: string, prompt: string, mode: ChatPermissionMode = "default", choice: ModelChoice = {}) {
    const repo = await repoOrThrow(repoId);
    await checkModel(choice);
    const run = newRun(randomUUID(), repo, false, mode, choice);
    // Announce the session before any of its events, so the browser can file them.
    client.send({ type: "chat.started", requestId, sessionId: run.sessionId, repoId });
    run.attach(client);
    run.start();
    run.send(prompt);
    return run;
  }

  async function send(
    client: Client,
    sessionId: string,
    repoId: string,
    prompt: string,
    mode: ChatPermissionMode = "default",
    choice: ModelChoice = {},
  ) {
    if (!UUID_RE.test(sessionId)) throw new ChatError("bad_request", "Invalid session ID");
    await checkModel(choice);
    let run = runs.get(sessionId);
    if (!run) {
      let pending = opening.get(sessionId);
      if (!pending) {
        pending = (async () => {
          const repo = await repoOrThrow(repoId);
          await verifySessionRepo(sessionId, repo);
          const existing = runs.get(sessionId);
          if (existing) return existing;
          const r = newRun(sessionId, repo, true, mode, choice);
          r.start();
          return r;
        })().finally(() => opening.delete(sessionId));
        opening.set(sessionId, pending);
      }
      run = await pending;
    }
    if (run.repo.id !== repoId) throw new ChatError("session_mismatch", "This session is open under a different repository.");
    run.attach(client);
    try {
      run.send(prompt);
    } catch (err) {
      if (err instanceof BusyError) throw new ChatError("busy", err.message);
      throw err;
    }
    return run;
  }

  function get(sessionId: string): SessionRun {
    const run = runs.get(sessionId);
    if (!run) throw new ChatError("not_found", "This session is not open.");
    return run;
  }

  /** Called when a WebSocket closes. */
  function detachClient(client: Client): void {
    for (const run of runs.values()) run.detach(client);
  }

  function closeAll(reason: string): void {
    for (const run of [...runs.values()]) run.close(reason);
  }

  /** Live state for the session list; null when no Claude process is open for it. */
  function liveState(sessionId: string): "starting" | "running" | "idle" | null {
    const state = runs.get(sessionId)?.state;
    return state && state !== "closed" ? state : null;
  }

  async function setModel(sessionId: string, model: string | null | undefined, effort: EffortLevel | null | undefined) {
    if (model) await checkModel({ model });
    await get(sessionId).setModel(model, effort);
  }

  return { start, send, setModel, get, detachClient, closeAll, liveState, size: () => runs.size };
}

export type Registry = ReturnType<typeof createRegistry>;
