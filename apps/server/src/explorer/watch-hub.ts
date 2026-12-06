/**
 * Filesystem watching for the explorer. Each browser connection watches only
 * the directories it has expanded, one level deep (chokidar depth 0), and
 * never inside ignored directories. Events are batched and sent over the
 * WebSocket as fs.changed.
 */
import path from "node:path";
import { watch, type FSWatcher } from "chokidar";
import type { FastifyBaseLogger } from "fastify";
import type { FsChange, Repository } from "@claudix/shared";
import type { Client } from "../agent/session-run";
import { loadConfig } from "../config";
import { getRepository } from "../repos";
import { resolveInRepo, toRel } from "./resolve";

const MAX_DIRS = 500;
const BATCH_MS = 150;

interface RepoWatch {
  repo: Repository;
  watcher: FSWatcher;
  dirs: Set<string>; // absolute
  pending: FsChange[];
  timer: NodeJS.Timeout | null;
}

export function createWatchHub(log: FastifyBaseLogger) {
  const byClient = new Map<Client, Map<string, RepoWatch>>();

  async function ignoredSet(): Promise<Set<string>> {
    return new Set((await loadConfig()).ignoredDirs);
  }

  function createWatcher(client: Client, repo: Repository, ignored: Set<string>): RepoWatch {
    const rw: RepoWatch = { repo, dirs: new Set(), pending: [], timer: null, watcher: null as unknown as FSWatcher };
    rw.watcher = watch([], {
      depth: 0,
      ignoreInitial: true,
      followSymlinks: false,
      ignorePermissionErrors: true,
      // Never descend into or report ignored directories.
      ignored: (p, stats) => (stats ? stats.isDirectory() : true) && ignored.has(path.basename(p)),
    });
    const flush = () => {
      rw.timer = null;
      if (!rw.pending.length) return;
      const changes = rw.pending.splice(0);
      client.send({ type: "fs.changed", repoId: repo.id, changes });
    };
    rw.watcher.on("all", (event, abs) => {
      if (!["add", "addDir", "change", "unlink", "unlinkDir"].includes(event)) return;
      const rel = toRel(repo, abs);
      if (rel.startsWith("..")) return;
      rw.pending.push({ event: event as FsChange["event"], path: rel });
      if (rw.pending.length > 2000) rw.pending.splice(0, rw.pending.length - 2000);
      rw.timer ??= setTimeout(flush, BATCH_MS);
    });
    rw.watcher.on("error", (err) => log.warn({ err, repo: repo.id }, "watcher error"));
    return rw;
  }

  /** Replace the set of watched directories for (client, repo). */
  async function setDirs(client: Client, repoId: string, relDirs: string[]): Promise<void> {
    const repo = await getRepository(repoId);
    let perRepo = byClient.get(client);
    if (!perRepo) byClient.set(client, (perRepo = new Map()));
    let rw = perRepo.get(repoId);
    if (!rw) {
      rw = createWatcher(client, repo, await ignoredSet());
      perRepo.set(repoId, rw);
    }

    const wanted = new Set<string>();
    for (const rel of relDirs.slice(0, MAX_DIRS)) {
      try {
        wanted.add((await resolveInRepo(repo, rel)).abs);
      } catch {
        // Gone or outside the repo: just don't watch it.
      }
    }
    const add = [...wanted].filter((d) => !rw.dirs.has(d));
    const remove = [...rw.dirs].filter((d) => !wanted.has(d));
    if (remove.length) rw.watcher.unwatch(remove);
    if (add.length) rw.watcher.add(add);
    rw.dirs = wanted;
  }

  async function closeOne(rw: RepoWatch) {
    if (rw.timer) clearTimeout(rw.timer);
    await rw.watcher.close().catch(() => {});
  }

  async function unwatch(client: Client, repoId: string): Promise<void> {
    const rw = byClient.get(client)?.get(repoId);
    if (!rw) return;
    byClient.get(client)!.delete(repoId);
    await closeOne(rw);
  }

  async function dropClient(client: Client): Promise<void> {
    const perRepo = byClient.get(client);
    if (!perRepo) return;
    byClient.delete(client);
    await Promise.all([...perRepo.values()].map(closeOne));
  }

  /** Ignored directories changed: rebuild every watcher with the new list. */
  async function reloadIgnored(): Promise<void> {
    const ignored = await ignoredSet();
    for (const [client, perRepo] of byClient) {
      for (const [repoId, old] of perRepo) {
        await closeOne(old);
        const rw = createWatcher(client, old.repo, ignored);
        perRepo.set(repoId, rw);
        rw.dirs = new Set(old.dirs);
        if (old.dirs.size) rw.watcher.add([...old.dirs]);
      }
    }
  }

  async function closeAll(): Promise<void> {
    await Promise.all([...byClient.keys()].map(dropClient));
  }

  function stats() {
    let dirs = 0;
    for (const perRepo of byClient.values()) for (const rw of perRepo.values()) dirs += rw.dirs.size;
    return { clients: byClient.size, dirs };
  }

  return { setDirs, unwatch, dropClient, reloadIgnored, closeAll, stats };
}

export type WatchHub = ReturnType<typeof createWatchHub>;
