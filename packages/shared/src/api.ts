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
