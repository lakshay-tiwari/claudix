/**
 * Translates Claude Agent SDK messages into the app's AgentEvent protocol.
 * Not every SDK message carries assistant text, and many message types are
 * irrelevant to the UI: unknown types are dropped, never assumed.
 *
 * Observed SDK behaviour this relies on (SDK 0.3.x, includePartialMessages):
 * a full `assistant` message for an API message arrives while its stream is
 * still open. So text comes from stream deltas (keyed by message id + block
 * index), and tool_use blocks come from `assistant` messages (keyed by id).
 */
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { AgentEvent } from "@claudix/shared";

const MAX_TOOL_RESULT_CHARS = 8_000;

type Block = { type: string; [k: string]: unknown };

export class Normalizer {
  /** Current API message id per stream (main thread or subagent). */
  private currentMessage = new Map<string, string>();
  /** Text accumulated for open text blocks, keyed `${messageId}:${index}`. */
  private openText = new Map<string, { text: string; parent: string | null }>();
  /** Message ids whose text arrives through stream events. */
  private streamed = new Set<string>();
  private seenToolUse = new Set<string>();

  normalize(m: SDKMessage): AgentEvent[] {
    switch (m.type) {
      case "stream_event":
        return this.stream(m.event as unknown as Record<string, unknown>, m.parent_tool_use_id);
      case "assistant":
        return this.assistant(m.message.id, m.message.content as unknown as Block[], m.parent_tool_use_id, m.error);
      case "user":
        if ("isReplay" in m && m.isReplay) return [];
        return this.toolResults(m.message.content as unknown);
      case "tool_progress":
        return [{ kind: "tool_progress", toolUseId: m.tool_use_id, toolName: m.tool_name, elapsedSeconds: m.elapsed_time_seconds }];
      case "result":
        return [
          {
            kind: "result",
            subtype: m.subtype,
            isError: m.is_error,
            text: m.subtype === "success" ? m.result : undefined,
            errors: m.subtype !== "success" ? m.errors : undefined,
            durationMs: m.duration_ms,
            costUsd: m.total_cost_usd,
            numTurns: m.num_turns,
          },
        ];
      case "system":
        return this.system(m as unknown as Record<string, unknown>);
      default:
        return [];
    }
  }

  private stream(e: Record<string, unknown>, parent: string | null): AgentEvent[] {
    const lane = parent ?? "main";
    switch (e.type) {
      case "message_start": {
        const id = (e.message as { id?: string } | undefined)?.id;
        if (id) {
          this.currentMessage.set(lane, id);
          this.streamed.add(id);
        }
        return [];
      }
      case "content_block_start": {
        const block = e.content_block as Block;
        const id = this.currentMessage.get(lane);
        if (id && block.type === "text") {
          this.openText.set(`${id}:${e.index as number}`, { text: typeof block.text === "string" ? block.text : "", parent });
        }
        return [];
      }
      case "content_block_delta": {
        const delta = e.delta as Block;
        const id = this.currentMessage.get(lane);
        if (!id || delta.type !== "text_delta" || typeof delta.text !== "string") return [];
        const key = `${id}:${e.index as number}`;
        const open = this.openText.get(key);
        if (!open) return [];
        open.text += delta.text;
        return [{ kind: "text_delta", key, text: delta.text, parentToolUseId: parent }];
      }
      case "content_block_stop": {
        const id = this.currentMessage.get(lane);
        const key = `${id}:${e.index as number}`;
        const open = this.openText.get(key);
        if (!open) return [];
        this.openText.delete(key);
        return [{ kind: "text", key, text: open.text, parentToolUseId: open.parent }];
      }
      default:
        return [];
    }
  }

  private assistant(messageId: string, content: Block[], parent: string | null, error?: string): AgentEvent[] {
    const out: AgentEvent[] = [];
    content.forEach((block, i) => {
      if (block.type === "tool_use" && typeof block.id === "string") {
        if (this.seenToolUse.has(block.id)) return;
        this.seenToolUse.add(block.id);
        out.push({ kind: "tool_use", toolUseId: block.id, name: String(block.name), input: block.input, parentToolUseId: parent });
      } else if (block.type === "text" && !this.streamed.has(messageId) && typeof block.text === "string" && block.text) {
        // No stream for this message (e.g. partial messages unavailable): use the full text.
        out.push({ kind: "text", key: `${messageId}:a${i}`, text: block.text, parentToolUseId: parent });
      }
    });
    if (error) out.push({ kind: "notice", level: "error", text: `API error: ${error}` });
    return out;
  }

  private toolResults(content: unknown): AgentEvent[] {
    if (!Array.isArray(content)) return [];
    const out: AgentEvent[] = [];
    for (const block of content as Block[]) {
      if (block.type !== "tool_result" || typeof block.tool_use_id !== "string") continue;
      const text = flattenToolContent(block.content);
      out.push({
        kind: "tool_result",
        toolUseId: block.tool_use_id,
        isError: block.is_error === true,
        content: text.length > MAX_TOOL_RESULT_CHARS ? text.slice(0, MAX_TOOL_RESULT_CHARS) : text,
        truncated: text.length > MAX_TOOL_RESULT_CHARS,
      });
    }
    return out;
  }

  private system(m: Record<string, unknown>): AgentEvent[] {
    switch (m.subtype) {
      case "init":
        return [
          {
            kind: "init",
            model: String(m.model),
            cwd: String(m.cwd),
            tools: Array.isArray(m.tools) ? (m.tools as string[]) : [],
            permissionMode: String(m.permissionMode),
            claudeCodeVersion: String(m.claude_code_version),
          },
        ];
      case "status":
        return [{ kind: "status", status: (m.status as "requesting" | "compacting" | null) ?? null }];
      case "api_retry":
        return [
          {
            kind: "api_retry",
            attempt: Number(m.attempt),
            maxRetries: Number(m.max_retries),
            retryDelayMs: Number(m.retry_delay_ms),
            error: String(m.error),
          },
        ];
      case "permission_denied":
        return [{ kind: "permission_denied", toolUseId: String(m.tool_use_id), toolName: String(m.tool_name) }];
      case "compact_boundary":
        return [{ kind: "notice", level: "info", text: "Conversation compacted to save context." }];
      default:
        return [];
    }
  }
}

export function flattenToolContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return (content as Block[])
    .map((b) => (b.type === "text" && typeof b.text === "string" ? b.text : b.type === "image" ? "[image]" : ""))
    .filter(Boolean)
    .join("\n");
}
