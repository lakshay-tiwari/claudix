import { realpath } from "node:fs/promises";
import path from "node:path";
import type { Repository } from "@claudix/shared";
import { HttpError } from "../errors";
import { isInside } from "../paths";

/** Repository-relative, "/"-separated form of an absolute path inside the repo. */
export function toRel(repo: Repository, abs: string): string {
  return path.relative(repo.path, abs).split(path.sep).join("/");
}

/**
 * Resolve a browser-supplied repository-relative path. Rejects absolute paths,
 * `..` escapes and symlinks that lead outside the repository.
 */
export async function resolveInRepo(repo: Repository, rel: unknown): Promise<{ abs: string; rel: string }> {
  const input = rel === undefined || rel === null ? "" : rel;
  if (typeof input !== "string" || input.length > 4096 || input.includes("\0")) throw new HttpError("bad_request", "Invalid path");
  if (path.isAbsolute(input) || /^[a-zA-Z]:[\\/]/.test(input)) throw new HttpError("bad_request", "Path must be relative to the repository");

  const lexical = path.resolve(repo.path, input);
  if (!isInside(repo.path, lexical)) throw new HttpError("outside_allowed_roots", "Path is outside the repository");

  let real: string;
  try {
    real = await realpath(lexical);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EACCES") throw new HttpError("not_accessible", "Permission denied");
    throw new HttpError("not_found", "Not found");
  }
  if (!isInside(repo.path, real)) throw new HttpError("outside_allowed_roots", "Path leads outside the repository");
  return { abs: real, rel: toRel(repo, real) };
}
