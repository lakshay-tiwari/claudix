import type { FastifyInstance } from "fastify";
import type { ListSessionsResponse, SessionHistoryResponse } from "@claudix/shared";
import type { Registry } from "../agent/registry";
import { getRepository } from "../repos";
import { listRepoSessions, loadSessionHistory } from "../sessions";

const uuidParam = { type: "string", format: "uuid" } as const;

export async function sessionRoutes(app: FastifyInstance, opts: { registry: Registry }): Promise<void> {
  app.get<{ Params: { id: string } }>(
    "/repos/:id/sessions",
    { schema: { params: { type: "object", required: ["id"], properties: { id: uuidParam } } } },
    async (req): Promise<ListSessionsResponse> => {
      const repo = await getRepository(req.params.id);
      return { repoId: repo.id, sessions: await listRepoSessions(repo, opts.registry.liveState) };
    },
  );

  app.get<{ Params: { id: string; sessionId: string }; Querystring: { before?: number; limit?: number } }>(
    "/repos/:id/sessions/:sessionId/messages",
    {
      schema: {
        params: { type: "object", required: ["id", "sessionId"], properties: { id: uuidParam, sessionId: uuidParam } },
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: { before: { type: "integer", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 2000 } },
        },
      },
    },
    async (req): Promise<SessionHistoryResponse> => {
      const repo = await getRepository(req.params.id);
      return loadSessionHistory(repo, req.params.sessionId, req.query);
    },
  );
}
