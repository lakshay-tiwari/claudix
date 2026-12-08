import type { FastifyInstance } from "fastify";
import { MAX_UPLOAD_BYTES, sanitizeUi, type FsFileResponse, type FsUploadResponse, type FsListResponse, type FsSearchResponse, type GitStatusResponse, type ListModelsResponse, type SettingsResponse, type UiPreferences, type UpdateIgnoredDirsRequest } from "@claudix/shared";
import { gitStatus } from "../git";
import { isAllowedModel, listModels } from "../models";
import { loadConfig, updateConfig } from "../config";
import { HttpError } from "../errors";
import { listDir, readFile, searchFiles } from "../explorer/explorer";
import { saveUpload } from "../explorer/upload";
import { isAllowedOrigin } from "../security";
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

  // Raw file bytes for uploads; only these routes accept them.
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: MAX_UPLOAD_BYTES }, (_req, body, done) => done(null, body));

  app.post<{ Params: { id: string }; Querystring: { dir?: string; name: string }; Body: Buffer }>(
    "/repos/:id/fs/upload",
    {
      bodyLimit: MAX_UPLOAD_BYTES,
      schema: {
        params: idParams,
        querystring: {
          type: "object",
          required: ["name"],
          additionalProperties: false,
          properties: { dir: { type: "string", maxLength: 4096 }, name: { type: "string", minLength: 1, maxLength: 255 } },
        },
      },
    },
    async (req): Promise<FsUploadResponse> => {
      // Writes need a request from our own web app, not just a loopback Host.
      if (!isAllowedOrigin(req.headers.origin)) throw new HttpError("forbidden_host", "Uploads must come from the Claudix web app");
      if (!Buffer.isBuffer(req.body)) throw new HttpError("bad_request", "Send the file as application/octet-stream");
      const repo = await resolveRepository(req.params.id);
      return saveUpload(repo, req.query.dir ?? "", req.query.name, req.body);
    },
  );

  app.get<{ Params: { id: string } }>("/repos/:id/git/status", { schema: { params: idParams } }, async (req): Promise<GitStatusResponse> => {
    const repo = await resolveRepository(req.params.id);
    return gitStatus(repo);
  });

  app.get("/models", async (): Promise<ListModelsResponse> => {
    try {
      return { models: await listModels() };
    } catch {
      throw new HttpError("internal", "Could not read the model list from Claude Code");
    }
  });

  app.get("/settings", async (): Promise<SettingsResponse> => {
    const c = await loadConfig();
    return { ignoredDirs: c.ignoredDirs, ui: c.ui };
  });

  app.put<{ Body: Partial<UiPreferences> }>(
    "/settings/ui",
    { schema: { body: { type: "object", additionalProperties: false, maxProperties: 12, properties: {
      theme: { type: "string", enum: ["dark", "light"] },
      fontSize: { type: "number" },
      showSidebar: { type: "boolean" },
      showExplorer: { type: "boolean" },
      sidebarWidth: { type: "number" },
      explorerWidth: { type: "number" },
      model: { type: ["string", "null"], maxLength: 100 },
      effort: { type: ["string", "null"], enum: ["low", "medium", "high", "xhigh", "max", null] },
    } } } },
    async (req): Promise<SettingsResponse> => {
      if (req.body.model && !(await isAllowedModel(req.body.model))) throw new HttpError("bad_request", `Unknown model: ${req.body.model}`);
      // Partial update; out-of-range numbers are clamped.
      const next = await updateConfig((c) => ({ ...c, ui: sanitizeUi({ ...c.ui, ...req.body }, c.ui) }));
      return { ignoredDirs: next.ignoredDirs, ui: next.ui };
    },
  );

  app.put<{ Body: UpdateIgnoredDirsRequest }>(
    "/settings/ignored-dirs",
    { schema: { body: { type: "object", required: ["ignoredDirs"], additionalProperties: false, properties: { ignoredDirs: { type: "array" } } } } },
    async (req): Promise<SettingsResponse> => {
      const ignoredDirs = normalizeIgnoredDirs(req.body.ignoredDirs);
      const next = await updateConfig((c) => ({ ...c, ignoredDirs }));
      await opts.hub.reloadIgnored();
      return { ignoredDirs, ui: next.ui };
    },
  );
}
