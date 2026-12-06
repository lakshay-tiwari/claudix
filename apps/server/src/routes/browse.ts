import { opendir } from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { BrowseEntry, BrowseResponse } from "@claudix/shared";
import { HttpError } from "../errors";
import { browseRoots, hasGitEntry, isInside, resolveAllowedDirectory } from "../paths";

const MAX_ENTRIES = 2000;

/**
 * Folder picker backend: lists the subdirectories of one directory inside the
 * allowed roots. Never returns files or file contents.
 */
export async function browseRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Querystring: { path?: string; hidden?: string } }>("/fs/browse", async (req): Promise<BrowseResponse> => {
    const roots = await browseRoots();
    const dir = req.query.path ? await resolveAllowedDirectory(req.query.path) : roots[0]!;
    const showHidden = req.query.hidden === "1";

    const names: { name: string; full: string }[] = [];
    let truncated = false;
    try {
      for await (const d of await opendir(dir)) {
        if (!showHidden && d.name.startsWith(".")) continue;
        const full = path.join(dir, d.name);
        // Symlinks count only if they resolve to a directory inside the roots.
        if (d.isSymbolicLink()) {
          const ok = await resolveAllowedDirectory(full).then(() => true, () => false);
          if (!ok) continue;
        } else if (!d.isDirectory()) {
          continue;
        }
        if (names.length >= MAX_ENTRIES) {
          truncated = true;
          break;
        }
        names.push({ name: d.name, full });
      }
    } catch {
      throw new HttpError("not_accessible", "Directory is not readable");
    }

    names.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
    const entries: BrowseEntry[] = await Promise.all(
      names.map(async ({ name, full }) => ({ name, path: full, isGitRepo: await hasGitEntry(full) })),
    );

    const isRoot = roots.includes(dir);
    const parentDir = path.dirname(dir);
    const parent = !isRoot && roots.some((r) => isInside(r, parentDir)) ? parentDir : null;

    return { path: dir, parent, roots, entries, truncated, isGitRepo: await hasGitEntry(dir) };
  });
}
