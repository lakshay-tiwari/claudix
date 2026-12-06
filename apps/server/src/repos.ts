import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Repository, RepositoryWithStatus } from "@claudix/shared";
import { loadConfig, updateConfig } from "./config";
import { HttpError } from "./errors";
import { isReadableDirectory, resolveAllowedDirectory } from "./paths";

const MAX_NAME = 120;

export async function listRepositories(): Promise<RepositoryWithStatus[]> {
  const { repositories } = await loadConfig();
  return Promise.all(repositories.map(async (r) => ({ ...r, available: await isReadableDirectory(r.path) })));
}

export async function addRepository(inputPath: unknown, inputName?: unknown): Promise<Repository> {
  const realPath = await resolveAllowedDirectory(inputPath);

  let name = path.basename(realPath) || realPath;
  if (inputName !== undefined) {
    if (typeof inputName !== "string" || !inputName.trim()) throw new HttpError("bad_request", "Name must be a non-empty string");
    name = inputName.trim().slice(0, MAX_NAME);
  }

  let created: Repository | undefined;
  await updateConfig((config) => {
    const existing = config.repositories.find((r) => r.path === realPath);
    if (existing) throw new HttpError("already_registered", `Already registered as "${existing.name}"`);
    created = { id: randomUUID(), name, path: realPath, addedAt: new Date().toISOString() };
    config.repositories.push(created);
    return config;
  });
  return created!;
}

/** Unregisters a repository. Never touches the directory itself. */
export async function removeRepository(id: string): Promise<void> {
  await updateConfig((config) => {
    const next = config.repositories.filter((r) => r.id !== id);
    if (next.length === config.repositories.length) throw new HttpError("not_found", "Repository not found");
    config.repositories = next;
    return config;
  });
}

/**
 * Look up a registered repository by its application ID and confirm the
 * directory is still usable. This is the only way other server modules
 * (the session manager, file explorer) should obtain a repository path:
 * the browser sends IDs, never paths.
 */
export async function resolveRepository(id: string): Promise<Repository> {
  const { repositories } = await loadConfig();
  const repo = repositories.find((r) => r.id === id);
  if (!repo) throw new HttpError("not_found", "Repository not found");
  if (!(await isReadableDirectory(repo.path))) {
    throw new HttpError("not_accessible", `Repository folder is missing or unreadable: ${repo.path}`);
  }
  return repo;
}

/** Look up a registered repository without checking that its folder still exists (for read-only history). */
export async function getRepository(id: string): Promise<Repository> {
  const { repositories } = await loadConfig();
  const repo = repositories.find((r) => r.id === id);
  if (!repo) throw new HttpError("not_found", "Repository not found");
  return repo;
}
