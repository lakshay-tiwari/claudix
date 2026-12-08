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
  /** The user's prompts in the messages before this page (not loaded yet), oldest first. */
  earlierPrompts: EarlierPrompt[];
}

export interface EarlierPrompt {
  /** Transcript message index; load pages until `before` <= this to show it. */
  index: number;
  text: string;
}

// ── File explorer ───────────────────────────────────────────
// Paths are relative to the repository root, "/"-separated; "" is the root.

export type FsEntryKind = "dir" | "file" | "symlink" | "other";

export interface FsEntry {
  name: string;
  path: string;
  /** "symlink" only for links that point outside the repository or are broken (not openable). */
  kind: FsEntryKind;
  size?: number;
  mtimeMs?: number;
}

export interface FsListResponse {
  path: string;
  entries: FsEntry[];
  /** Entries in the directory after hiding ignored directories. */
  total: number;
  offset: number;
  /** Offset of the next page, or null when this page is the last. */
  nextOffset: number | null;
  /** Ignored directories hidden from this listing. */
  hidden: number;
}

export interface FsSearchResponse {
  query: string;
  results: FsEntry[];
  /** True when the search stopped at its result, time or size limit. */
  truncated: boolean;
  /** Directory entries examined. */
  scanned: number;
}

export interface FsFileResponse {
  path: string;
  size: number;
  mtimeMs: number;
  binary: boolean;
  /** True when only the first part of a large file is returned. */
  truncated: boolean;
  /** UTF-8 text, or null for binary files. */
  content: string | null;
}

/** Largest file the upload endpoint accepts. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export interface FsUploadResponse {
  /** Repository-relative path the file was saved to. */
  path: string;
  /** Final file name; differs from the requested one when that name was taken. */
  name: string;
  size: number;
}

export interface SettingsResponse {
  /** Directory names hidden from the explorer. Does not affect what Claude can access. */
  ignoredDirs: string[];
  ui: import("./config").UiPreferences;
}

export interface ModelOption {
  /** Value to pass as `model` ("default", "opus", "claude-sonnet-5", …). */
  value: string;
  /** Concrete model ID an alias resolves to. */
  resolvedModel?: string;
  displayName: string;
  description: string;
  /** Effort levels the model supports; empty when effort isn't configurable. */
  efforts: import("./protocol").EffortLevel[];
}

export interface ListModelsResponse {
  models: ModelOption[];
}

export interface GitFileStatus {
  /** Repository-relative path (the new path for renames). */
  path: string;
  /** Previous path, for renames and copies. */
  from?: string;
  /** Two-letter porcelain code, e.g. " M", "A ", "??". */
  code: string;
  kind: "modified" | "added" | "deleted" | "renamed" | "untracked" | "conflicted";
  staged: boolean;
}

export interface GitStatusResponse {
  /** False when the repository folder is not a git work tree (or git is unavailable). */
  git: boolean;
  branch: string | null;
  files: GitFileStatus[];
  /** True when the list was cut short. */
  truncated: boolean;
}

export interface UpdateIgnoredDirsRequest {
  ignoredDirs: string[];
}
