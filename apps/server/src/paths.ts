/**
 * Filesystem path validation. Every path that arrives from the browser goes
 * through here: it must be absolute, is resolved with realpath (so `..` and
 * symlinks can't escape), and must sit inside an allowed root.
 */
import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { env } from "./env";
import { HttpError } from "./errors";

let rootsCache: string[] | null = null;

/** Real paths of the folder-picker roots, deduplicated. */
export async function browseRoots(): Promise<string[]> {
  if (!rootsCache) {
    const real = await Promise.all(env.browseRoots.map((r) => realpath(r).catch(() => null)));
    rootsCache = [...new Set(real.filter((r): r is string => r !== null))];
  }
  return rootsCache;
}

/** True if `child` equals `parent` or is inside it. Both must be real, absolute paths. */
export function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function assertAbsoluteInput(input: unknown): string {
  if (typeof input !== "string" || input.length === 0 || input.length > 4096) {
    throw new HttpError("bad_request", "A path is required");
  }
  if (input.includes("\0")) throw new HttpError("bad_request", "Invalid path");
  if (!path.isAbsolute(input)) throw new HttpError("bad_request", "Path must be absolute");
  return input;
}

/**
 * Resolve a user-supplied absolute path to a real, readable directory inside
 * the allowed roots. Throws HttpError otherwise.
 */
export async function resolveAllowedDirectory(input: unknown): Promise<string> {
  const raw = assertAbsoluteInput(input);
  let real: string;
  try {
    real = await realpath(path.normalize(raw));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EACCES") throw new HttpError("not_accessible", "Permission denied");
    throw new HttpError("not_found", "Directory does not exist");
  }

  const roots = await browseRoots();
  if (!roots.some((root) => isInside(root, real))) {
    throw new HttpError("outside_allowed_roots", "Path is outside the allowed folders");
  }

  const info = await stat(real).catch(() => null);
  if (!info) throw new HttpError("not_found", "Directory does not exist");
  if (!info.isDirectory()) throw new HttpError("not_a_directory", "Path is not a directory");

  try {
    await access(real, constants.R_OK | constants.X_OK);
  } catch {
    throw new HttpError("not_accessible", "Directory is not readable");
  }
  return real;
}

/** Quiet check used for status flags: is `dir` still a readable directory? */
export async function isReadableDirectory(dir: string): Promise<boolean> {
  try {
    const info = await stat(dir);
    if (!info.isDirectory()) return false;
    await access(dir, constants.R_OK | constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function hasGitEntry(dir: string): Promise<boolean> {
  try {
    await stat(path.join(dir, ".git"));
    return true;
  } catch {
    return false;
  }
}
