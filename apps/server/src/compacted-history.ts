/**
 * History from before a compaction.
 *
 * When Claude Code compacts a long conversation it writes a `compact_boundary`
 * entry whose `parentUuid` is null, and the SDK's getSessionMessages() starts
 * the conversation there. The earlier messages are still in the same JSONL
 * file: the boundary's `logicalParentUuid` points at the last message before
 * it. This walks that chain backwards — through any earlier boundaries too —
 * so the web view can show the whole conversation, like terminal scrollback.
 *
 * Read-only: the transcript is never modified.
 */
import { readFile, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { SessionMessage } from "@anthropic-ai/claude-agent-sdk";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Entry = {
  type?: string;
  subtype?: string;
  uuid?: string;
  parentUuid?: string | null;
  logicalParentUuid?: string | null;
  isSidechain?: boolean;
  isMeta?: boolean;
  message?: unknown;
};

function projectsDir(): string {
  return join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "projects");
}

async function isFile(p: string): Promise<boolean> {
  return stat(p).then((s) => s.isFile(), () => false);
}

/** Claude Code's storage folder for a directory; falls back to searching every project folder. */
async function transcriptPath(repoPath: string, sessionId: string): Promise<string | null> {
  if (!UUID_RE.test(sessionId)) return null;
  const root = projectsDir();
  const name = `${sessionId}.jsonl`;
  const direct = join(root, repoPath.replace(/[^a-zA-Z0-9]/g, "-"), name);
  if (await isFile(direct)) return direct;
  const dirs = await readdir(root).catch(() => [] as string[]);
  for (const d of dirs) {
    const p = join(root, d, name);
    if (await isFile(p)) return p;
  }
  return null;
}

// Older history never changes once compacted, so cache it per boundary.
const cache = new Map<string, SessionMessage[]>();
const CACHE_MAX = 8;

/**
 * Messages that come before `boundaryUuid`, oldest first, shaped like the
 * SDK's SessionMessage. Returns [] if the boundary isn't a compaction.
 */
export async function messagesBeforeCompaction(repoPath: string, sessionId: string, boundaryUuid: string): Promise<SessionMessage[]> {
  const file = await transcriptPath(repoPath, sessionId);
  if (!file) return [];
  const key = `${file}\0${boundaryUuid}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const byUuid = new Map<string, Entry>();
  for (const line of (await readFile(file, "utf8")).split("\n")) {
    if (!line) continue;
    try {
      const e = JSON.parse(line) as Entry;
      if (typeof e.uuid === "string") byUuid.set(e.uuid, e);
    } catch {
      // A partially written last line: skip it.
    }
  }

  const boundary = byUuid.get(boundaryUuid);
  if (!boundary || boundary.subtype !== "compact_boundary" || !boundary.logicalParentUuid) return [];

  const out: SessionMessage[] = [];
  const seen = new Set<string>([boundaryUuid]);
  let cur: string | null | undefined = boundary.logicalParentUuid;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const e = byUuid.get(cur);
    if (!e) break;
    // Each compaction is followed by its summary message, which the timeline already marks.
    if (!e.isSidechain && !e.isMeta && (e.type === "user" || e.type === "assistant")) {
      out.push({ type: e.type, uuid: cur, session_id: sessionId, message: e.message, parent_tool_use_id: null, parent_agent_id: null });
    }
    // A compaction boundary has no parent, only a logical one: keep going through it.
    cur = e.parentUuid ?? e.logicalParentUuid;
  }
  out.reverse();

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, out);
  return out;
}
