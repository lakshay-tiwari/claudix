import Fastify from "fastify";
import cors from "@fastify/cors";
import { env } from "./env";
import { configPath, loadConfig } from "./config";
import { registerHostGuard, isAllowedOrigin } from "./security";
import { healthRoutes } from "./routes/health";
import { repoRoutes } from "./routes/repos";
import { browseRoutes } from "./routes/browse";
import { sessionRoutes } from "./routes/sessions";
import { explorerRoutes } from "./routes/explorer";
import { createWatchHub } from "./explorer/watch-hub";
import { registerErrorHandler } from "./errors";
import { createWsServer } from "./ws";
import { createRegistry } from "./agent/registry";

const app = Fastify({
  logger: {
    level: env.logLevel,
    transport: undefined,
  },
  bodyLimit: 1024 * 1024,
});

registerHostGuard(app);
registerErrorHandler(app);
const registry = createRegistry(app.log);
const hub = createWatchHub(app.log);
await app.register(cors, {
  origin: (origin, cb) => cb(null, origin === undefined || isAllowedOrigin(origin)),
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
});
await app.register(healthRoutes);
await app.register(repoRoutes);
await app.register(browseRoutes);
await app.register(sessionRoutes, { registry });
await app.register(explorerRoutes, { hub });

const ws = createWsServer(app.log, registry, hub);
app.server.on("upgrade", ws.handleUpgrade);

if (process.env.ANTHROPIC_API_KEY) {
  app.log.warn(
    "ANTHROPIC_API_KEY is set: the Agent SDK will bill this key instead of your Claude Code login. Unset it to use your existing login.",
  );
}

await loadConfig();
app.log.info({ configPath }, "config loaded");

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, "shutting down");
  const force = setTimeout(() => process.exit(1), 5_000);
  force.unref();
  try {
    registry.closeAll("Server shutting down"); // terminates every Claude subprocess
    await hub.closeAll();
    await ws.close();
    await app.close();
  } finally {
    process.exit(0);
  }
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await app.listen({ host: env.host, port: env.port });
} catch (err) {
  app.log.error({ err }, "failed to start");
  process.exit(1);
}
