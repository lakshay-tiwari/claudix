import { stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FsUploadResponse, Repository } from "@claudix/shared";
import { HttpError } from "../errors";
import { resolveInRepo, toRel } from "./resolve";

/** A plain file name from the browser: no folders, no control characters, not "." or "..". */
export function validFileName(input: unknown): string {
  if (typeof input !== "string") throw new HttpError("bad_request", "A file name is required");
  const name = input.trim();
  // eslint-disable-next-line no-control-regex
  if (!name || name.length > 255 || name === "." || name === ".." || /[/\\\x00-\x1f\x7f]/.test(name)) {
    throw new HttpError("bad_request", `Invalid file name: ${JSON.stringify(input)}`);
  }
  return name;
}

/** "photo.png" → "photo (1).png", "photo (2).png", … */
function candidate(name: string, n: number): string {
  if (n === 0) return name;
  const ext = path.extname(name);
  const base = ext && ext !== name ? name.slice(0, -ext.length) : name;
  return `${base} (${n})${ext && ext !== name ? ext : ""}`;
}

/**
 * Save an uploaded file into a folder of the repository. The folder is resolved
 * like every other browser path (realpath, must stay inside the repo). Existing
 * files are never overwritten: a free name is chosen instead.
 */
export async function saveUpload(repo: Repository, dirRel: unknown, rawName: unknown, data: Buffer): Promise<FsUploadResponse> {
  const name = validFileName(rawName);
  const dir = await resolveInRepo(repo, dirRel);
  const info = await stat(dir.abs).catch(() => null);
  if (!info?.isDirectory()) throw new HttpError("not_a_directory", "Uploads must go into a folder");
  if (dir.rel === ".git" || dir.rel.startsWith(".git/")) throw new HttpError("bad_request", "Files can't be added inside .git");

  for (let n = 0; n < 1000; n++) {
    const finalName = candidate(name, n);
    const target = path.join(dir.abs, finalName);
    try {
      // "wx" fails if anything (including a symlink) already exists at this name.
      await writeFile(target, data, { flag: "wx" });
      return { path: toRel(repo, target), name: finalName, size: data.length };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EEXIST") continue;
      if (code === "EACCES" || code === "EPERM") throw new HttpError("not_accessible", "No permission to write in this folder");
      if (code === "ENAMETOOLONG") throw new HttpError("bad_request", "File name is too long");
      throw err;
    }
  }
  throw new HttpError("bad_request", "Too many files with this name already exist");
}
