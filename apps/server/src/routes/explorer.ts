import type { FastifyInstance } from "fastify";
import type { FsFileResponse, FsListResponse, FsSearchResponse, SettingsResponse, UpdateIgnoredDirsRequest } from "@claudix/shared";
import { loadConfig, updateConfig } from "../config";
import { HttpError } from "../errors";
import { listDir, readFile, searchFiles } from "../explorer/explorer";
import type { WatchHub } from "../explorer/watch-hub";
import { resolveRepository } from "../repos";

const idParams = { type: "object", required: ["id"], properties: { id: { type: "string", format: "uuid" } } } as const;

async function ignoredSet() {
  return new Set((await loadConfig()).ignoredDirs);
}

export function normalizeIgnoredDirs(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > 200) throw new HttpError("bad_request", "ignoredDirs must be a list of at most 200 names");
  const out = new Set<string>();
  for (const raw of input) {
    if (typeof raw !== "string") throw new HttpError("bad_request", "Directory names must be strings");
    const name = raw.trim();
    if (!name) continue;
    if (name.length > 255 || /[/\\\0]/.test(name) || name === "." || name === "..") {
      throw new HttpError("bad_request", `Invalid directory name: ${JSON.stringify(name)} (use a plain folder name, no slashes)`);
    }
    out.add(name);
  }
  return [...out];
}

export async function explorerRoutes(app: FastifyInstance, opts: { hub: WatchHub }): Promise<void> {
  app.get<{ Params: { id: string }; Querystring: { path?: string; offset?: number; limit?: number } }>(
    "/repos/:id/fs/list",
    {
      schema: {
        params: idParams,
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: {
            path: { type: "string", maxLength: 4096 },
            offset: { type: "integer", minimum: 0 },
            limit: { type: "integer", minimum: 1, maximum: 2000 },
          },
        },
      },
    },
    async (req): Promise<FsListResponse> => {
      const repo = await resolveRepository(req.params.id);
      return listDir(repo, req.query.path ?? "", await ignoredSet(), req.query);
    },
  );

  app.get<{ Params: { id: string }; Querystring: { q: string; limit?: number } }>(
    "/repos/:id/fs/search",
    {
      schema: {
        params: idParams,
        querystring: {
          type: "object",
          required: ["q"],
          additionalProperties: false,
          properties: { q: { type: "string", maxLength: 200 }, limit: { type: "integer", minimum: 1, maximum: 500 } },
        },
      },
    },
    async (req): Promise<FsSearchResponse> => {
      const repo = await resolveRepository(req.params.id);
      return searchFiles(repo, req.query.q, await ignoredSet(), { limit: req.query.limit });
    },
  );

  app.get<{ Params: { id: string }; Querystring: { path: string } }>(
    "/repos/:id/fs/file",
    {
      schema: {
        params: idParams,
        querystring: { type: "object", required: ["path"], additionalProperties: false, properties: { path: { type: "string", minLength: 1, maxLength: 4096 } } },
      },
    },
    async (req): Promise<FsFileResponse> => {
      const repo = await resolveRepository(req.params.id);
      return readFile(repo, req.query.path);
    },
  );

  app.get("/settings", async (): Promise<SettingsResponse> => ({ ignoredDirs: (await loadConfig()).ignoredDirs }));

  app.put<{ Body: UpdateIgnoredDirsRequest }>(
    "/settings/ignored-dirs",
    { schema: { body: { type: "object", required: ["ignoredDirs"], additionalProperties: false, properties: { ignoredDirs: { type: "array" } } } } },
    async (req): Promise<SettingsResponse> => {
      const ignoredDirs = normalizeIgnoredDirs(req.body.ignoredDirs);
      await updateConfig((c) => ({ ...c, ignoredDirs }));
      await opts.hub.reloadIgnored();
      return { ignoredDirs };
    },
  );
}
