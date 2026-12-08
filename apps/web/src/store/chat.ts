"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  AgentEvent,
  ChatPermissionMode,
  EffortLevel,
  PermissionRequest,
  EarlierPrompt,
  ServerMessage,
  SessionHistoryResponse,
  SessionState,
  SessionSummary,
} from "@claudix/shared";
import { api, errorMessage } from "@/lib/api";
import { onServerMessage, onSocketOpen, useConnection } from "./connection";
import { useRepos } from "./repos";
import { useSessions } from "./sessions";
import { useUi } from "./ui";

export type ToolStatus = "running" | "awaiting_permission" | "done" | "error" | "denied";

export type ChatItem =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "text"; key: string; text: string; streaming: boolean; parent: string | null }
  | {
      id: string;
      kind: "tool";
      toolUseId: string;
      name: string;
      input: unknown;
      status: ToolStatus;
      result?: string;
      truncated?: boolean;
      elapsed?: number;
      parent: string | null;
    }
  | { id: string; kind: "notice"; level: "info" | "warning" | "error"; text: string }
  | {
      id: string;
      kind: "result";
      subtype: string;
      isError: boolean;
      costUsd: number;
      durationMs: number;
      numTurns: number;
      errors?: string[];
      /** The user pressed Stop; the SDK reports this as error_during_execution. */
      stopped: boolean;
    };

export interface Conversation {
  sessionId: string;
  repoId: string;
  title: string;
  createdAt: number;
  items: ChatItem[];
  /** "unknown" until the server confirms the session is open (e.g. after a reload). */
  state: SessionState | "unknown";
  permissionMode: ChatPermissionMode;
  pending: PermissionRequest[];
  status: "requesting" | "compacting" | null;
  /** Concrete model Claude Code reported for the latest turn (from init). */
  model?: string;
  /** Model and effort chosen for this conversation; null = Claude Code's default. */
  modelChoice: string | null;
  effort: EffortLevel | null;
  /** Set by Stop; the next result is shown as "Stopped" rather than an error. */
  stopRequested?: boolean;
  /** Last activity (ms), from Claude's storage or local events. */
  lastModified?: number;
  history: {
    /** "done" once the transcript has been read (or the conversation began in this tab). */
    status: "idle" | "loading" | "done" | "error";
    error?: string;
    /** Transcript offset for "load earlier"; null when everything is loaded. */
    before: number | null;
    loadingEarlier?: boolean;
    /** The user's prompts in messages that aren't loaded yet, for the prompt navigator. */
    earlierPrompts?: EarlierPrompt[];
  };
}

interface PendingStart {
  requestId: string;
  repoId: string;
  prompt: string;
  permissionMode: ChatPermissionMode;
}

interface ChatState {
  conversations: Record<string, Conversation>;
  /** Selected conversation; null shows the "new conversation" composer for the active repo. */
  activeId: string | null;
  pendingStart: PendingStart | null;
  startError: string | null;
  newPermissionMode: ChatPermissionMode;
  /** The conversation that was open, remembered across page reloads. */
  lastActive: { repoId: string; sessionId: string } | null;

  startConversation: (repoId: string, prompt: string) => boolean;
  sendMessage: (sessionId: string, prompt: string) => boolean;
  cancel: (sessionId: string) => void;
  respond: (sessionId: string, requestId: string, decision: "allow" | "deny", opts?: { remember?: "session" | "always"; message?: string }) => void;
  setPermissionMode: (sessionId: string | null, mode: ChatPermissionMode) => void;
  /** Change model/effort: for new conversations (sessionId null, saved as a preference) or an existing one. */
  setModel: (sessionId: string | null, model: string | null, effort: EffortLevel | null) => void;
  select: (sessionId: string | null) => void;
  /** Open a stored session: shows it, reads its transcript, and attaches if it's live. */
  openSession: (repoId: string, summary: SessionSummary) => void;
  loadEarlier: (sessionId: string) => Promise<void>;
  /** Load earlier pages until the transcript message at `index` is shown. */
  loadUntil: (sessionId: string, index: number) => Promise<void>;
  /** Stop this session's Claude process on the server. History stays on disk. */
  closeSession: (sessionId: string) => void;
  /** After a reload, reopen the conversation that was open before. Runs once. */
  restoreLast: () => Promise<void>;
}

let restored = false;

let seq = 0;
const uid = () => `i${++seq}`;
const titleFrom = (prompt: string) => {
  const line = prompt.trim().split("\n")[0] ?? "";
  return line.length > 60 ? `${line.slice(0, 57)}…` : line || "New conversation";
};
const send = (msg: Parameters<ReturnType<typeof useConnection.getState>["send"]>[0]) => useConnection.getState().send(msg);

function emptyConversation(sessionId: string, repoId: string, title: string, mode: ChatPermissionMode): Conversation {
  return {
    sessionId,
    repoId,
    title,
    createdAt: Date.now(),
    lastModified: Date.now(),
    items: [],
    state: "starting",
    permissionMode: mode,
    pending: [],
    status: null,
    modelChoice: null,
    effort: null,
    // Started here: there is no earlier transcript to load.
    history: { status: "done", before: null },
  };
}

/** Replay transcript events into timeline items (same reducer as live events). */
function itemsFromEvents(events: AgentEvent[]): ChatItem[] {
  let c = emptyConversation("history", "", "", "default");
  for (const e of events) c = applyEvent(c, e);
  return c.items;
}

/** Apply one normalized agent event to a conversation's timeline. */
function applyEvent(c: Conversation, e: AgentEvent): Conversation {
  const items = c.items;
  const findLast = (pred: (i: ChatItem) => boolean) => {
    for (let n = items.length - 1; n >= 0; n--) if (pred(items[n]!)) return n;
    return -1;
  };
  const replaceAt = (n: number, item: ChatItem) => {
    const next = items.slice();
    next[n] = item;
    return next;
  };
  const updateTool = (toolUseId: string, patch: (t: Extract<ChatItem, { kind: "tool" }>) => Partial<Extract<ChatItem, { kind: "tool" }>>) => {
    const n = findLast((i) => i.kind === "tool" && i.toolUseId === toolUseId);
    if (n < 0) return items;
    const t = items[n] as Extract<ChatItem, { kind: "tool" }>;
    return replaceAt(n, { ...t, ...patch(t) });
  };

  switch (e.kind) {
    case "init":
      return { ...c, model: e.model };
    case "user_prompt":
      return { ...c, items: [...items, { id: uid(), kind: "user", text: e.text }] };
    case "text_delta": {
      const n = findLast((i) => i.kind === "text" && i.key === e.key);
      if (n < 0) return { ...c, items: [...items, { id: uid(), kind: "text", key: e.key, text: e.text, streaming: true, parent: e.parentToolUseId }] };
      const t = items[n] as Extract<ChatItem, { kind: "text" }>;
      return { ...c, items: replaceAt(n, { ...t, text: t.text + e.text }) };
    }
    case "text": {
      const n = findLast((i) => i.kind === "text" && i.key === e.key);
      if (n < 0) return { ...c, items: [...items, { id: uid(), kind: "text", key: e.key, text: e.text, streaming: false, parent: e.parentToolUseId }] };
      const t = items[n] as Extract<ChatItem, { kind: "text" }>;
      return { ...c, items: replaceAt(n, { ...t, text: e.text, streaming: false }) };
    }
    case "tool_use":
      return {
        ...c,
        items: [...items, { id: uid(), kind: "tool", toolUseId: e.toolUseId, name: e.name, input: e.input, status: "running", parent: e.parentToolUseId }],
      };
    case "tool_result":
      return {
        ...c,
        items: updateTool(e.toolUseId, (t) => ({
          status: t.status === "denied" ? "denied" : e.isError ? "error" : "done",
          result: e.content,
          truncated: e.truncated,
        })),
      };
    case "tool_progress":
      return { ...c, items: updateTool(e.toolUseId, () => ({ elapsed: e.elapsedSeconds })) };
    case "permission_denied":
      return { ...c, items: updateTool(e.toolUseId, () => ({ status: "denied" })) };
    case "status":
      return { ...c, status: e.status };
    case "api_retry":
      return {
        ...c,
        items: [...items, { id: uid(), kind: "notice", level: "warning", text: `API error (${e.error}); retrying ${e.attempt}/${e.maxRetries}…` }],
      };
    case "notice":
      return { ...c, items: [...items, { id: uid(), kind: "notice", level: e.level, text: e.text }] };
    case "result":
      return {
        ...c,
        status: null,
        stopRequested: false,
        // Close any text still marked streaming (e.g. after an interrupt).
        items: [
          ...items.map((i) => (i.kind === "text" && i.streaming ? { ...i, streaming: false } : i.kind === "tool" && i.status === "running" ? { ...i, status: "error" as const } : i)),
          {
            id: uid(),
            kind: "result",
            subtype: e.subtype,
            isError: e.isError,
            costUsd: e.costUsd,
            durationMs: e.durationMs,
            numTurns: e.numTurns,
            errors: e.errors,
            stopped: !!c.stopRequested && e.subtype === "error_during_execution",
          },
        ],
      };
  }
}

export const useChat = create<ChatState>()(
  persist(
    (set, get) => {
      const patch = (sessionId: string, fn: (c: Conversation) => Conversation) =>
        set((s) => {
          const c = s.conversations[sessionId];
          return c ? { conversations: { ...s.conversations, [sessionId]: fn(c) } } : {};
        });
      const addNotice = (sessionId: string, level: "info" | "warning" | "error", text: string) =>
        patch(sessionId, (c) => ({ ...c, items: [...c.items, { id: uid(), kind: "notice", level, text }] }));

      function handle(msg: ServerMessage) {
        switch (msg.type) {
          case "chat.started": {
            const ps = get().pendingStart;
            if (!ps || ps.requestId !== msg.requestId) return;
            set((s) => ({
              pendingStart: null,
              activeId: msg.sessionId,
              lastActive: { repoId: msg.repoId, sessionId: msg.sessionId },
              conversations: { ...s.conversations, [msg.sessionId]: emptyConversation(msg.sessionId, msg.repoId, titleFrom(ps.prompt), ps.permissionMode) },
            }));
            return;
          }
          case "chat.state":
            patch(msg.sessionId, (c) => ({
              ...c,
              state: msg.state,
              permissionMode: msg.permissionMode ?? c.permissionMode,
              modelChoice: msg.model !== undefined ? msg.model : c.modelChoice,
              effort: msg.effort !== undefined ? msg.effort : c.effort,
              status: msg.state === "running" ? c.status : null,
              pending: msg.state === "closed" ? [] : c.pending,
            }));
            if (msg.state === "closed" && msg.reason && msg.reason !== "Closed by user") {
              addNotice(msg.sessionId, msg.reason.startsWith("Claude process ended:") ? "error" : "info", msg.reason);
            }
            return;
          case "chat.event":
            patch(msg.sessionId, (c) => ({ ...applyEvent(c, msg.event), lastModified: Date.now() }));
            if (msg.event.kind === "result") {
              const repoId = get().conversations[msg.sessionId]?.repoId;
              if (repoId) useSessions.getState().refreshSoon(repoId);
            }
            return;
          case "permission.request":
            patch(msg.sessionId, (c) => {
              const req: PermissionRequest = {
                requestId: msg.requestId,
                toolName: msg.toolName,
                toolUseId: msg.toolUseId,
                input: msg.input,
                title: msg.title,
                description: msg.description,
                decisionReason: msg.decisionReason,
                blockedPath: msg.blockedPath,
                canRemember: msg.canRemember,
                rememberRules: msg.rememberRules,
                alwaysAllowWhere: msg.alwaysAllowWhere,
                agentId: msg.agentId,
              };
              if (c.pending.some((p) => p.requestId === req.requestId)) return c;
              return {
                ...c,
                pending: [...c.pending, req],
                items: c.items.map((i) => (i.kind === "tool" && i.toolUseId === req.toolUseId ? { ...i, status: "awaiting_permission" as const } : i)),
              };
            });
            return;
          case "permission.resolved":
            patch(msg.sessionId, (c) => {
              const req = c.pending.find((p) => p.requestId === msg.requestId);
              return {
                ...c,
                pending: c.pending.filter((p) => p.requestId !== msg.requestId),
                items: c.items.map((i) =>
                  req && i.kind === "tool" && i.toolUseId === req.toolUseId
                    ? { ...i, status: msg.outcome === "allowed" ? ("running" as const) : ("denied" as const) }
                    : i,
                ),
              };
            });
            return;
          case "error": {
            const ps = get().pendingStart;
            if (ps && msg.requestId === ps.requestId) {
              set({ pendingStart: null, startError: msg.message });
              return;
            }
            if (!msg.sessionId || !get().conversations[msg.sessionId]) return;
            // A failed re-attach just means the server no longer has the session open.
            if (msg.code === "not_found" && !msg.requestId) {
              patch(msg.sessionId, (c) => ({ ...c, state: "closed", pending: [] }));
              return;
            }
            addNotice(msg.sessionId, "error", msg.message);
            return;
          }
        }
      }

      onServerMessage(handle);
      onSocketOpen(() => {
        // Re-attach to sessions that may still be open on the server (reload or reconnect).
        for (const c of Object.values(get().conversations)) {
          if (c.state === "starting" || c.state === "running" || c.state === "idle") send({ type: "chat.attach", sessionId: c.sessionId });
        }
      });

      return {
        conversations: {},
        activeId: null,
        pendingStart: null,
        startError: null,
        newPermissionMode: "default",
        lastActive: null,

        startConversation: (repoId, prompt) => {
          const requestId = crypto.randomUUID();
          const permissionMode = get().newPermissionMode;
          const { model, effort } = useUi.getState().prefs;
          if (!send({ type: "chat.start", requestId, repoId, prompt, permissionMode, model: model ?? undefined, effort: effort ?? undefined })) return false;
          set({ pendingStart: { requestId, repoId, prompt, permissionMode }, startError: null });
          return true;
        },

        sendMessage: (sessionId, prompt) => {
          const c = get().conversations[sessionId];
          if (!c) return false;
          return send({
            type: "chat.send",
            requestId: crypto.randomUUID(),
            sessionId,
            repoId: c.repoId,
            prompt,
            permissionMode: c.permissionMode,
            // Only used if the session has to be reopened; an open session keeps its live model.
            model: c.modelChoice ?? undefined,
            effort: c.effort ?? undefined,
          });
        },

        cancel: (sessionId) => {
          if (send({ type: "chat.cancel", sessionId })) patch(sessionId, (c) => ({ ...c, stopRequested: true }));
        },

        respond: (sessionId, requestId, decision, opts) =>
          void send({ type: "permission.respond", sessionId, requestId, decision, remember: opts?.remember, message: opts?.message }),

        setPermissionMode: (sessionId, mode) => {
          if (!sessionId) return set({ newPermissionMode: mode });
          const c = get().conversations[sessionId];
          if (!c) return;
          patch(sessionId, (x) => ({ ...x, permissionMode: mode }));
          // Applies now if the session is open; otherwise it's used when the session resumes.
          if (c.state === "running" || c.state === "idle" || c.state === "starting") send({ type: "chat.setPermissionMode", sessionId, mode });
        },

        setModel: (sessionId, model, effort) => {
          if (!sessionId) return useUi.getState().update({ model, effort });
          const c = get().conversations[sessionId];
          if (!c) return;
          patch(sessionId, (x) => ({ ...x, modelChoice: model, effort }));
          if (c.state === "running" || c.state === "idle" || c.state === "starting") send({ type: "chat.setModel", sessionId, model, effort });
        },

        select: (sessionId) => {
          const c = sessionId ? get().conversations[sessionId] : undefined;
          set({ activeId: sessionId, startError: null, lastActive: c ? { repoId: c.repoId, sessionId: c.sessionId } : null });
        },

        openSession: (repoId, summary) => {
          const { sessionId } = summary;
          const existing = get().conversations[sessionId];
          if (!existing) {
            set((s) => ({
              conversations: {
                ...s.conversations,
                [sessionId]: {
                  ...emptyConversation(sessionId, repoId, summary.title, s.newPermissionMode),
                  createdAt: summary.createdAt ?? summary.lastModified,
                  lastModified: summary.lastModified,
                  state: summary.live ?? "unknown",
                  history: { status: "idle", before: null },
                },
              },
            }));
          }
          set({ activeId: sessionId, startError: null, lastActive: { repoId, sessionId } });

          const c = get().conversations[sessionId]!;
          if (c.history.status === "idle" || c.history.status === "error") {
            patch(sessionId, (x) => ({ ...x, history: { ...x.history, status: "loading", error: undefined } }));
            api<SessionHistoryResponse>(`/repos/${encodeURIComponent(repoId)}/sessions/${encodeURIComponent(sessionId)}/messages`).then(
              (res) =>
                patch(sessionId, (x) => ({
                  ...x,
                  // Anything that streamed in while the transcript was loading stays after it.
                  items: [...itemsFromEvents(res.events), ...x.items],
                  history: { status: "done", before: res.before, earlierPrompts: res.earlierPrompts },
                })),
              (err: unknown) => patch(sessionId, (x) => ({ ...x, history: { ...x.history, status: "error", error: errorMessage(err) } })),
            );
          }
          // If the server still has this session open, re-attach for live events and pending approvals.
          if (summary.live) send({ type: "chat.attach", sessionId });
        },

        closeSession: (sessionId) => {
          send({ type: "chat.close", sessionId });
        },

        restoreLast: async () => {
          if (restored) return;
          restored = true;
          const last = get().lastActive;
          if (!last || get().activeId) return;
          if (!useRepos.getState().repositories.some((r) => r.id === last.repoId)) {
            set({ lastActive: null });
            return;
          }
          await useSessions.getState().load(last.repoId);
          // The user may have picked something else while the list was loading.
          if (get().activeId) return;
          const summary = useSessions.getState().byRepo[last.repoId]?.sessions.find((x) => x.sessionId === last.sessionId);
          if (!summary) {
            set({ lastActive: null });
            return;
          }
          useRepos.getState().select(last.repoId);
          useSessions.getState().setExpanded(last.repoId, true);
          get().openSession(last.repoId, summary);
        },

        loadEarlier: async (sessionId) => {
          const c = get().conversations[sessionId];
          if (!c || c.history.before === null || c.history.loadingEarlier) return;
          patch(sessionId, (x) => ({ ...x, history: { ...x.history, loadingEarlier: true } }));
          try {
            const res = await api<SessionHistoryResponse>(
              `/repos/${encodeURIComponent(c.repoId)}/sessions/${encodeURIComponent(sessionId)}/messages?before=${c.history.before}`,
            );
            patch(sessionId, (x) => ({
              ...x,
              items: [...itemsFromEvents(res.events), ...x.items],
              history: { status: "done", before: res.before, earlierPrompts: res.earlierPrompts },
            }));
          } catch (err) {
            patch(sessionId, (x) => ({ ...x, history: { ...x.history, loadingEarlier: false, error: errorMessage(err) } }));
          }
        },

        loadUntil: async (sessionId, index) => {
          for (;;) {
            const before = get().conversations[sessionId]?.history.before;
            if (before == null || before <= index) return;
            await get().loadEarlier(sessionId);
            // Stop if nothing loaded (an error, or another load already running).
            if (get().conversations[sessionId]?.history.before === before) return;
          }
        },
      };
    },
    {
      name: "claudix.chat",
      version: 2,
      // History lives in Claude Code's transcripts; only UI choices are kept here.
      partialize: (s) => ({ newPermissionMode: s.newPermissionMode, lastActive: s.lastActive }),
      migrate: (persisted) => ({ newPermissionMode: (persisted as Partial<ChatState> | null)?.newPermissionMode ?? "default" }),
    },
  ),
);
