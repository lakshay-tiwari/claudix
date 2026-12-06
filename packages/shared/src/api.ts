import type { Repository } from "./config";

/** Error body returned by every failing HTTP endpoint. */
export interface ApiErrorBody {
  error: ApiErrorCode;
  message: string;
}

export type ApiErrorCode =
  | "bad_request"
  | "not_found"
  | "not_a_directory"
  | "not_accessible"
  | "outside_allowed_roots"
  | "already_registered"
  | "session_mismatch"
  | "forbidden_host"
  | "internal";

// ── Folder picker ───────────────────────────────────────────

export interface BrowseEntry {
  name: string;
  /** Absolute real path. */
  path: string;
  /** Contains a `.git` entry: shown as a likely project root. */
  isGitRepo: boolean;
}

export interface BrowseResponse {
  /** Absolute real path of the listed directory. */
  path: string;
  /** Parent directory, or null when `path` is an allowed root. */
  parent: string | null;
  /** Roots the picker may browse inside. */
  roots: string[];
  /** Subdirectories only, sorted by name. */
  entries: BrowseEntry[];
  /** True when the listing was cut at the server's entry limit. */
  truncated: boolean;
  /** `path` itself contains `.git`. */
  isGitRepo: boolean;
}

// ── Repositories ────────────────────────────────────────────

export interface RepositoryWithStatus extends Repository {
  /** False when the directory was moved, deleted or became unreadable. */
  available: boolean;
}

export interface ListRepositoriesResponse {
  repositories: RepositoryWithStatus[];
}

export interface AddRepositoryRequest {
  path: string;
  /** Display name; defaults to the folder name. */
  name?: string;
}

// ── Conversation history (read from Claude Code's own transcripts) ──

export interface SessionSummary {
  sessionId: string;
  /** Custom title, Claude's summary, or the first prompt. */
  title: string;
  firstPrompt?: string;
  /** Milliseconds since epoch. */
  lastModified: number;
  createdAt?: number;
  gitBranch?: string;
  /** State of the session's Claude process in this server, or null when not open. */
  live: "starting" | "running" | "idle" | null;
}

export interface ListSessionsResponse {
  repoId: string;
  sessions: SessionSummary[];
}

export interface SessionHistoryResponse {
  sessionId: string;
  /** Normalized events, oldest first; replayed by the client like live events. */
  events: import("./protocol").AgentEvent[];
  /** Number of transcript messages in the session. */
  total: number;
  /** Pass as `before` to load the previous page; null when this page starts at the beginning. */
  before: number | null;
}
