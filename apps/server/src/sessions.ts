/**
 * Conversation history, read from Claude Code's own transcript storage through
 * the Agent SDK (listSessions / getSessionInfo / getSessionMessages). Nothing
 * is copied or cached on disk by Claudix.
 *
 * A session belongs to a repository only if its *recorded* working directory
 * resolves to the repository's real path; the storage folder name is never
 * trusted on its own (its encoding is lossy and can collide).
 */
import { realpath } from "node:fs/promises";
import { getSessionInfo, getSessionMessages, listSessions, type SDKSessionInfo, type SessionMessage } from "@anthropic-ai/claude-agent-sdk";
import type { AgentEvent, EarlierPrompt, Repository, SessionHistoryResponse, SessionSummary } from "@claudix/shared";
import { HttpError } from "./errors";
import { flattenToolContent } from "./agent/normalize";
import { messagesBeforeCompaction } from "./compacted-history";

const MAX_TOOL_RESULT_CHARS = 8_000;
const DEFAULT_PAGE = 400;
const MAX_OUTLINE_CHARS = 300;
const MAX_PAGE = 2_000;

/** Resolve a recorded cwd; fall back to the literal string if it no longer exists. */
async function realOrSelf(p: string): Promise<string> {
  return realpath(p).catch(() => p);
}

function titleOf(info: SDKSessionInfo): string {
  const t = (info.customTitle || info.summary || info.firstPrompt || "").trim();
  return t ? (t.length > 120 ? `${t.slice(0, 117)}…` : t) : "Untitled conversation";
}

export async function listRepoSessions(
  repo: Repository,
  liveState: (sessionId: string) => SessionSummary["live"],
): Promise<SessionSummary[]> {
  let infos: SDKSessionInfo[];
  try {
    // includeWorktrees: false: a worktree is a different directory, so its sessions belong elsewhere.
    infos = await listSessions({ dir: repo.path, includeWorktrees: false });
  } catch {
    throw new HttpError("internal", "Could not read Claude Code session storage");
  }
  const cwdCache = new Map<string, string>();
  const out: SessionSummary[] = [];
  for (const info of infos) {
    if (!info.cwd) continue; // no recorded directory: can't prove ownership
    let real = cwdCache.get(info.cwd);
    if (real === undefined) {
      real = await realOrSelf(info.cwd);
      cwdCache.set(info.cwd, real);
    }
    if (real !== repo.path) continue;
    out.push({
      sessionId: info.sessionId,
      title: titleOf(info),
      firstPrompt: info.firstPrompt,
      lastModified: info.lastModified,
      createdAt: info.createdAt,
      gitBranch: info.gitBranch,
      live: liveState(info.sessionId),
    });
  }
  return out.sort((a, b) => b.lastModified - a.lastModified);
}

/** Throws unless the session exists and was recorded in this repository's directory. */
export async function verifySessionRepo(sessionId: string, repo: Repository): Promise<SDKSessionInfo> {
  let info: SDKSessionInfo | undefined;
  try {
    info = await getSessionInfo(sessionId);
  } catch {
    info = undefined;
  }
  if (!info) throw new HttpError("not_found", "No Claude session with this ID was found.");
  if (!info.cwd || (await realOrSelf(info.cwd)) !== repo.path) {
    throw new HttpError("session_mismatch", "This session belongs to a different directory than the selected repository.");
  }
  return info;
}

export async function loadSessionHistory(
  repo: Repository,
  sessionId: string,
  page: { before?: number; limit?: number },
): Promise<SessionHistoryResponse> {
  await verifySessionRepo(sessionId, repo);
  let messages: SessionMessage[];
  try {
    messages = await getSessionMessages(sessionId, { dir: repo.path, includeSystemMessages: true });
  } catch {
    throw new HttpError("internal", "Could not read this session's transcript");
  }
  // After a compaction the SDK starts at the boundary; add what came before it.
  const first = messages[0];
  if (first?.type === "system") {
    const older = await messagesBeforeCompaction(repo.path, sessionId, first.uuid).catch(() => []);
    if (older.length) messages = [...older, ...messages];
  }
  const total = messages.length;
  const limit = Math.min(Math.max(page.limit ?? DEFAULT_PAGE, 1), MAX_PAGE);
  const end = Math.min(page.before ?? total, total);
  const start = Math.max(0, end - limit);
  const events: AgentEvent[] = [];
  for (const m of messages.slice(start, end)) {
    try {
      events.push(...historyEvents(m));
    } catch {
      // One unreadable entry shouldn't hide the rest of the conversation.
      events.push({ kind: "notice", level: "warning", text: "An entry in this transcript could not be displayed." });
    }
  }
  const earlierPrompts: EarlierPrompt[] = [];
  for (let i = 0; i < start; i++) {
    try {
      for (const e of historyEvents(messages[i]!)) {
        if (e.kind === "user_prompt") earlierPrompts.push({ index: i, text: e.text.slice(0, MAX_OUTLINE_CHARS) });
      }
    } catch {
      // Skip unreadable entries, as above.
    }
  }
  return { sessionId, events, total, before: start > 0 ? start : null, earlierPrompts };
}

// ── Transcript entry → AgentEvents ───────────────────────────

type Block = { type?: string; [k: string]: unknown };

/** Text the CLI injects into the transcript as user messages. Shown as notices, not as prompts. */
const INJECTED: { tag: RegExp; label: (inner: string) => string | null }[] = [
  { tag: /^<command-name>([\s\S]*?)<\/command-name>/, label: (cmd) => `Ran ${cmd.trim()}` },
  { tag: /^<local-command-stdout>([\s\S]*?)<\/local-command-stdout>/, label: () => null },
  { tag: /^<local-command-caveat>/, label: () => null },
  { tag: /^<command-message>/, label: () => null },
  { tag: /^<task-notification>/, label: () => "Background task notification" },
  // A subagent's final report handed back to the main conversation.
  { tag: /^<agent-message\b/, label: () => "Subagent reported back" },
  { tag: /^<system-reminder>/, label: () => null },
  { tag: /^<bash-(?:input|stdout|stderr)>/, label: () => null },
];

function userText(text: string): AgentEvent[] {
  const t = text.trim();
  if (!t) return [];
  if (/^\[Request interrupted by user/.test(t)) return [{ kind: "notice", level: "info", text: "Interrupted by user" }];
  // Written by Claude Code when it compacts a long conversation; not something the user typed.
  if (/^This session is being continued from a previous conversation/.test(t)) {
    return [{ kind: "notice", level: "info", text: "Continued from a summary of the earlier conversation" }];
  }
  for (const rule of INJECTED) {
    const m = rule.tag.exec(t);
    if (m) {
      const label = rule.label(m[1] ?? "");
      return label ? [{ kind: "notice", level: "info", text: label }] : [];
    }
  }
  return [{ kind: "user_prompt", text: t }];
}

function historyEvents(m: SessionMessage): AgentEvent[] {
  const msg = (m.message ?? {}) as { content?: unknown; subtype?: unknown };
  const parent = m.parent_tool_use_id ?? null;

  if (m.type === "system") {
    return msg.subtype === "compact_boundary" ? [{ kind: "notice", level: "info", text: "Conversation compacted to save context." }] : [];
  }

  if (m.type === "user") {
    if (typeof msg.content === "string") return parent ? [] : userText(msg.content);
    if (!Array.isArray(msg.content)) return [];
    const out: AgentEvent[] = [];
    const texts: string[] = [];
    for (const b of msg.content as Block[]) {
      if (b.type === "tool_result" && typeof b.tool_use_id === "string") {
        const text = flattenToolContent(b.content);
        out.push({
          kind: "tool_result",
          toolUseId: b.tool_use_id,
          isError: b.is_error === true,
          content: text.slice(0, MAX_TOOL_RESULT_CHARS),
          truncated: text.length > MAX_TOOL_RESULT_CHARS,
        });
      } else if (b.type === "text" && typeof b.text === "string") {
        texts.push(b.text);
      } else if (b.type === "image") {
        texts.push("[image]");
      }
    }
    // Text in a subagent's user turn is the prompt the main agent gave it: not a user message.
    if (texts.length && !parent) out.unshift(...userText(texts.join("\n")));
    return out;
  }

  if (m.type === "assistant") {
    if (!Array.isArray(msg.content)) return [];
    const out: AgentEvent[] = [];
    (msg.content as Block[]).forEach((b, i) => {
      if (b.type === "text" && typeof b.text === "string" && b.text.trim()) {
        out.push({ kind: "text", key: `h:${m.uuid}:${i}`, text: b.text, parentToolUseId: parent });
      } else if (b.type === "tool_use" && typeof b.id === "string") {
        out.push({ kind: "tool_use", toolUseId: b.id, name: String(b.name ?? "tool"), input: b.input, parentToolUseId: parent });
      }
      // thinking / redacted_thinking: not shown
    });
    return out;
  }
  return [];
}
