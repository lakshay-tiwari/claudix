import type { FastifyInstance } from "fastify";
import type { AddRepositoryRequest, ListRepositoriesResponse, Repository } from "@claudix/shared";
import { addRepository, listRepositories, removeRepository } from "../repos";

export async function repoRoutes(app: FastifyInstance): Promise<void> {
  app.get("/repos", async (): Promise<ListRepositoriesResponse> => ({ repositories: await listRepositories() }));

  app.post<{ Body: AddRepositoryRequest }>(
    "/repos",
    {
      schema: {
        body: {
          type: "object",
          required: ["path"],
          additionalProperties: false,
          properties: { path: { type: "string", minLength: 1, maxLength: 4096 }, name: { type: "string", maxLength: 200 } },
        },
      },
    },
    async (req, reply): Promise<Repository> => {
      const repo = await addRepository(req.body.path, req.body.name);
      reply.code(201);
      return repo;
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/repos/:id",
    { schema: { params: { type: "object", properties: { id: { type: "string", format: "uuid" } }, required: ["id"] } } },
    async (req, reply) => {
      await removeRepository(req.params.id);
      return reply.code(204).send();
    },
  );
}
