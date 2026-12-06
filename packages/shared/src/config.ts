/** Shape of ~/.claudix/config.json. Owned by the server; the web app reads it over HTTP. */
export interface Repository {
  /** Application-generated UUID. */
  id: string;
  name: string;
  /** Absolute, real (symlink-resolved) path. */
  path: string;
  addedAt: string;
}

export interface UiPreferences {
  theme: "dark" | "light";
  fontSize: number;
  showExplorer: boolean;
}

export interface AppConfig {
  version: 1;
  repositories: Repository[];
  /** Directories hidden from the file explorer only. Never affects Claude's own permissions. */
  ignoredDirs: string[];
  ui: UiPreferences;
}

export const DEFAULT_IGNORED_DIRS = [
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  "coverage",
  "__pycache__",
  ".venv",
  "vendor",
] as const;

export interface HealthResponse {
  ok: true;
  name: "claudix-server";
  version: string;
  uptimeSec: number;
  configPath: string;
  agentSdk: { installed: boolean };
}
