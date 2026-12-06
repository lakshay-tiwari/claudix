/** Read-only `git status` for the Changes panel. Never modifies the repository. */
import { execFile } from "node:child_process";
import type { GitFileStatus, GitStatusResponse, Repository } from "@claudix/shared";

const MAX_FILES = 1000;

function run(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      args,
      {
        cwd,
        timeout: 8_000,
        maxBuffer: 16 * 1024 * 1024,
        // Don't take locks or prompt; ignore the user's pager/editor setup.
        env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
      },
      (err, stdout) => (err ? reject(err) : resolve(stdout)),
    );
  });
}

function kindOf(x: string, y: string): GitFileStatus["kind"] {
  if (x === "?" && y === "?") return "untracked";
  if (x === "U" || y === "U" || (x === "A" && y === "A") || (x === "D" && y === "D")) return "conflicted";
  if (x === "R" || x === "C") return "renamed";
  if (x === "A") return "added";
  if (x === "D" || y === "D") return "deleted";
  return "modified";
}

export async function gitStatus(repo: Repository): Promise<GitStatusResponse> {
  let out: string;
  try {
    out = await run(repo.path, ["status", "--porcelain=v1", "-z", "--branch", "--untracked-files=normal"]);
  } catch {
    return { git: false, branch: null, files: [], truncated: false };
  }
  const parts = out.split("\0");
  let branch: string | null = null;
  const files: GitFileStatus[] = [];
  let truncated = false;
  for (let i = 0; i < parts.length; i++) {
    const rec = parts[i];
    if (!rec) continue;
    if (rec.startsWith("## ")) {
      const b = rec.slice(3).split("...")[0]!;
      branch = b.startsWith("No commits yet on ") ? b.slice("No commits yet on ".length) : b === "HEAD (no branch)" ? null : b;
      continue;
    }
    const x = rec[0]!;
    const y = rec[1]!;
    const path = rec.slice(3);
    let from: string | undefined;
    // In -z mode a rename/copy is followed by its source path as the next record.
    if (x === "R" || x === "C") from = parts[++i];
    if (files.length >= MAX_FILES) {
      truncated = true;
      continue;
    }
    const kind = kindOf(x, y);
    files.push({ path, from, code: x + y, kind, staged: x !== " " && x !== "?" });
  }
  return { git: true, branch, files, truncated };
}
