/**
 * Read-only filesystem access for the file explorer. Lists one directory level
 * at a time; never walks the whole repository. Search is a bounded walk.
 *
 * Ignored directories only hide entries here. They are not passed to Claude
 * and do not change what the agent may read or edit.
 */
import { lstat, open, opendir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import type { FsEntry, FsFileResponse, FsListResponse, FsSearchResponse, Repository } from "@claudix/shared";
import { HttpError } from "../errors";
import { isInside } from "../paths";
import { resolveInRepo, toRel } from "./resolve";

const DEFAULT_PAGE = 500;
const MAX_PAGE = 2000;
const MAX_FILE_BYTES = 1024 * 1024;
const BINARY_SNIFF_BYTES = 8000;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

async function describe(repo: Repository, dir: string, name: string, isDir: boolean, isLink: boolean): Promise<FsEntry> {
  const abs = path.join(dir, name);
  const rel = toRel(repo, abs);
  try {
    if (isLink) {
      // A link is shown as its target if the target stays inside the repo; otherwise it's inert.
      const target = await realpath(abs).catch(() => null);
      if (!target || !isInside(repo.path, target)) return { name, path: rel, kind: "symlink" };
      const st = await stat(target);
      return { name, path: rel, kind: st.isDirectory() ? "dir" : st.isFile() ? "file" : "other", size: st.isFile() ? st.size : undefined, mtimeMs: st.mtimeMs };
    }
    const st = await lstat(abs);
    return { name, path: rel, kind: isDir ? "dir" : st.isFile() ? "file" : "other", size: st.isFile() ? st.size : undefined, mtimeMs: st.mtimeMs };
  } catch {
    // Vanished between readdir and stat, or unreadable: still list it.
    return { name, path: rel, kind: isDir ? "dir" : "other" };
  }
}

export async function listDir(
  repo: Repository,
  rel: unknown,
  ignored: Set<string>,
  page: { offset?: number; limit?: number },
): Promise<FsListResponse> {
  const { abs, rel: cleanRel } = await resolveInRepo(repo, rel);
  const info = await stat(abs);
  if (!info.isDirectory()) throw new HttpError("not_a_directory", "Not a directory");

  // Names and types only (cheap); stat just the requested page.
  const dirs: { name: string; link: boolean }[] = [];
  const others: { name: string; link: boolean }[] = [];
  let hidden = 0;
  try {
    for await (const d of await opendir(abs, { bufferSize: 256 })) {
      if (d.isDirectory()) {
        if (ignored.has(d.name)) {
          hidden++;
          continue;
        }
        dirs.push({ name: d.name, link: false });
      } else {
        others.push({ name: d.name, link: d.isSymbolicLink() });
      }
    }
  } catch {
    throw new HttpError("not_accessible", "Directory is not readable");
  }
  dirs.sort((a, b) => collator.compare(a.name, b.name));
  others.sort((a, b) => collator.compare(a.name, b.name));
  const all = [...dirs.map((d) => ({ ...d, dir: true })), ...others.map((d) => ({ ...d, dir: false }))];

  const offset = Math.max(0, page.offset ?? 0);
  const limit = Math.min(Math.max(page.limit ?? DEFAULT_PAGE, 1), MAX_PAGE);
  const slice = all.slice(offset, offset + limit);
  const entries = await Promise.all(slice.map((e) => describe(repo, abs, e.name, e.dir, e.link)));
  const next = offset + slice.length;
  return { path: cleanRel, entries, total: all.length, offset, nextOffset: next < all.length ? next : null, hidden };
}

/**
 * Filename search: breadth-first walk from the repository root that skips
 * ignored directories and never follows symlinks. Stops at `limit` results,
 * `budgetMs` or `maxScanned` entries, whichever comes first.
 */
export async function searchFiles(
  repo: Repository,
  query: string,
  ignored: Set<string>,
  opts: { limit?: number; budgetMs?: number; maxScanned?: number } = {},
): Promise<FsSearchResponse> {
  const q = query.trim().toLowerCase();
  if (!q) return { query, results: [], truncated: false, scanned: 0 };
  const limit = Math.min(opts.limit ?? 100, 500);
  const deadline = Date.now() + (opts.budgetMs ?? 1500);
  const maxScanned = opts.maxScanned ?? 300_000;
  const matchPath = q.includes("/");

  const hits: { entry: { name: string; abs: string; dir: boolean }; score: number }[] = [];
  const queue: string[] = [repo.path];
  let scanned = 0;
  let truncated = false;

  outer: while (queue.length) {
    const dir = queue.shift()!;
    let handle;
    try {
      handle = await opendir(dir, { bufferSize: 256 });
    } catch {
      continue; // unreadable directory: skip
    }
    for await (const d of handle) {
      scanned++;
      const isDir = d.isDirectory();
      if (isDir && ignored.has(d.name)) continue;
      const abs = path.join(dir, d.name);
      if (isDir) queue.push(abs);

      const name = d.name.toLowerCase();
      const hay = matchPath ? toRel(repo, abs).toLowerCase() : name;
      const at = hay.indexOf(q);
      if (at >= 0) {
        const score = name === q ? 0 : name.startsWith(q) ? 1 : at >= 0 && !matchPath ? 2 : 3;
        hits.push({ entry: { name: d.name, abs, dir: isDir }, score });
        if (hits.length >= limit * 3) {
          truncated = true;
          break outer;
        }
      }
      if (scanned >= maxScanned || (scanned % 512 === 0 && Date.now() > deadline)) {
        truncated = true;
        break outer;
      }
    }
  }

  hits.sort((a, b) => a.score - b.score || a.entry.abs.length - b.entry.abs.length || collator.compare(a.entry.name, b.entry.name));
  const top = hits.slice(0, limit);
  if (hits.length > limit) truncated = true;
  const results = top.map(({ entry }) => ({ name: entry.name, path: toRel(repo, entry.abs), kind: entry.dir ? ("dir" as const) : ("file" as const) }));
  return { query, results, truncated, scanned };
}

export async function readFile(repo: Repository, rel: unknown): Promise<FsFileResponse> {
  const { abs, rel: cleanRel } = await resolveInRepo(repo, rel);
  const st = await stat(abs);
  if (st.isDirectory()) throw new HttpError("bad_request", "Path is a directory");
  if (!st.isFile()) throw new HttpError("bad_request", "Not a regular file");

  const fh = await open(abs, "r").catch(() => {
    throw new HttpError("not_accessible", "File is not readable");
  });
  try {
    const len = Math.min(st.size, MAX_FILE_BYTES);
    const buf = Buffer.alloc(len);
    const { bytesRead } = await fh.read(buf, 0, len, 0);
    const data = buf.subarray(0, bytesRead);
    const binary = data.subarray(0, BINARY_SNIFF_BYTES).includes(0);
    return {
      path: cleanRel,
      size: st.size,
      mtimeMs: st.mtimeMs,
      binary,
      truncated: st.size > MAX_FILE_BYTES,
      content: binary ? null : data.toString("utf8"),
    };
  } finally {
    await fh.close();
  }
}
