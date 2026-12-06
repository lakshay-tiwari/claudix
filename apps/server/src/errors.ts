import type { FastifyInstance } from "fastify";
import type { ApiErrorBody, ApiErrorCode } from "@claudix/shared";

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  not_found: 404,
  not_a_directory: 400,
  not_accessible: 403,
  outside_allowed_roots: 403,
  already_registered: 409,
  session_mismatch: 409,
  forbidden_host: 403,
  internal: 500,
};

export class HttpError extends Error {
  constructor(public code: ApiErrorCode, message: string) {
    super(message);
  }
  get status(): number {
    return STATUS[this.code];
  }
}

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.status).send({ error: err.code, message: err.message } satisfies ApiErrorBody);
    }
    const e = err as { validation?: unknown; statusCode?: number; message?: string };
    if (e.validation || (e.statusCode && e.statusCode < 500)) {
      return reply.code(e.statusCode ?? 400).send({ error: "bad_request", message: e.message ?? "Bad request" } satisfies ApiErrorBody);
    }
    req.log.error({ err }, "unhandled error");
    return reply.code(500).send({ error: "internal", message: "Internal server error" } satisfies ApiErrorBody);
  });
}
