import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_IGNORED_DIRS, type AppConfig } from "@claudix/shared";
import { env } from "./env";

export const configPath = path.join(env.home, "config.json");

function defaults(): AppConfig {
  return {
    version: 1,
    repositories: [],
    ignoredDirs: [...DEFAULT_IGNORED_DIRS],
    ui: { theme: "dark", fontSize: 14, showExplorer: true },
  };
}

let cache: AppConfig | null = null;
let writeChain: Promise<void> = Promise.resolve();

/** Merge stored values over defaults so new fields get sane values. */
function normalize(raw: unknown): AppConfig {
  const base = defaults();
  if (typeof raw !== "object" || raw === null) return base;
  const r = raw as Partial<AppConfig>;
  return {
    version: 1,
    repositories: Array.isArray(r.repositories) ? r.repositories : base.repositories,
    ignoredDirs: Array.isArray(r.ignoredDirs) ? r.ignoredDirs.filter((d) => typeof d === "string") : base.ignoredDirs,
    ui: { ...base.ui, ...(typeof r.ui === "object" && r.ui ? r.ui : {}) },
  };
}

export async function loadConfig(): Promise<AppConfig> {
  if (cache) return cache;
  try {
    cache = normalize(JSON.parse(await readFile(configPath, "utf8")));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      // Corrupt file: keep a copy instead of silently overwriting the user's data.
      await rename(configPath, `${configPath}.corrupt-${Date.now()}`).catch(() => {});
    }
    cache = defaults();
    await saveConfig(cache);
  }
  return cache;
}

/** Atomic write (temp file + rename), serialized so concurrent updates never interleave. */
export function saveConfig(next: AppConfig): Promise<void> {
  cache = next;
  const data = JSON.stringify(next, null, 2) + "\n";
  writeChain = writeChain.then(async () => {
    await mkdir(env.home, { recursive: true, mode: 0o700 });
    const tmp = `${configPath}.${process.pid}.tmp`;
    await writeFile(tmp, data, { mode: 0o600 });
    await rename(tmp, configPath);
  });
  return writeChain;
}

let updateChain: Promise<unknown> = Promise.resolve();

/**
 * Read-modify-write, one at a time, so concurrent requests can't overwrite each
 * other's changes. If `mutate` throws, nothing is saved and the error propagates.
 */
export function updateConfig(mutate: (c: AppConfig) => AppConfig): Promise<AppConfig> {
  const run = updateChain.then(async () => {
    const next = mutate(structuredClone(await loadConfig()));
    await saveConfig(next);
    return next;
  });
  updateChain = run.catch(() => {});
  return run;
}
