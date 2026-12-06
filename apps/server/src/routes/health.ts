import type { FastifyInstance } from "fastify";
import type { HealthResponse } from "@claudix/shared";
import { configPath } from "../config";
import { SERVER_VERSION } from "../version";

let sdkInstalled: boolean | null = null;

function checkSdk(): boolean {
  if (sdkInstalled === null) {
    try {
      import.meta.resolve("@anthropic-ai/claude-agent-sdk");
      sdkInstalled = true;
    } catch {
      sdkInstalled = false;
    }
  }
  return sdkInstalled;
}

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async (): Promise<HealthResponse> => ({
    ok: true,
    name: "claudix-server",
    version: SERVER_VERSION,
    uptimeSec: Math.round(process.uptime()),
    configPath,
    agentSdk: { installed: checkSdk() },
  }));
}
