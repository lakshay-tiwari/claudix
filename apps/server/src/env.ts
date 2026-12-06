import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Load apps/server/.env if present (Node >= 22 built-in; no dotenv dependency).
const envFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

function parsePort(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`Invalid CLAUDIX_PORT: ${raw}`);
  return n;
}

const host = process.env.CLAUDIX_HOST ?? "127.0.0.1";
if (!LOOPBACK.has(host)) {
  throw new Error(`CLAUDIX_HOST must be a loopback address (got "${host}"). This server is local-only.`);
}

const port = parsePort(process.env.CLAUDIX_PORT, 4317);

export const env = {
  host,
  port,
  allowedOrigins: (process.env.CLAUDIX_ALLOWED_ORIGINS ?? "http://localhost:3000,http://127.0.0.1:3000")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  /** Host header values accepted (DNS-rebinding protection). */
  allowedHosts: new Set([`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`]),
  home: path.resolve(process.env.CLAUDIX_HOME ?? path.join(homedir(), ".claudix")),
  logLevel: process.env.CLAUDIX_LOG_LEVEL ?? "info",
} as const;
