import type { FastifyInstance } from "fastify";
import { env } from "./env";

export function isAllowedOrigin(origin: string | undefined): boolean {
  return origin !== undefined && env.allowedOrigins.includes(origin);
}

export function isAllowedHost(host: string | undefined): boolean {
  return host !== undefined && env.allowedHosts.has(host);
}

/**
 * Reject requests whose Host header is not our loopback address. This blocks
 * DNS-rebinding attacks where a remote page resolves its own domain to 127.0.0.1.
 */
export function registerHostGuard(app: FastifyInstance): void {
  app.addHook("onRequest", async (req, reply) => {
    if (!isAllowedHost(req.headers.host)) {
      return reply.code(403).send({ error: "forbidden_host", message: "Requests must target the loopback address" });
    }
  });
}
