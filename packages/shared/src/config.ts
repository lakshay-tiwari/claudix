import { EFFORT_LEVELS, isModelId, type EffortLevel } from "./protocol";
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
  /** Base text size in px (12–18); 14 is the default. Scales the whole interface. */
  fontSize: number;
  showSidebar: boolean;
  showExplorer: boolean;
  /** Panel widths in px. */
  sidebarWidth: number;
  explorerWidth: number;
  /** Model for new conversations; null = Claude Code's default. */
  model: string | null;
  /** Effort for new conversations; null = the model's default. */
  effort: EffortLevel | null;
}

export const DEFAULT_UI: UiPreferences = {
  theme: "dark",
  fontSize: 14,
  showSidebar: true,
  showExplorer: true,
  sidebarWidth: 264,
  explorerWidth: 300,
  model: null,
  effort: null,
};

export const UI_LIMITS = {
  fontSize: [12, 18],
  sidebarWidth: [200, 480],
  explorerWidth: [220, 640],
} as const;

/** Coerce untrusted input into valid preferences, falling back field by field. */
export function sanitizeUi(input: unknown, base: UiPreferences = DEFAULT_UI): UiPreferences {
  const r = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const num = (k: keyof typeof UI_LIMITS) => {
    const v = r[k];
    const [lo, hi] = UI_LIMITS[k];
    return typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(Math.max(v, lo), hi)) : base[k];
  };
  const bool = (k: "showSidebar" | "showExplorer") => (typeof r[k] === "boolean" ? (r[k] as boolean) : base[k]);
  return {
    theme: r.theme === "light" || r.theme === "dark" ? r.theme : base.theme,
    fontSize: num("fontSize"),
    showSidebar: bool("showSidebar"),
    showExplorer: bool("showExplorer"),
    sidebarWidth: num("sidebarWidth"),
    explorerWidth: num("explorerWidth"),
    model: r.model === null ? null : isModelId(r.model) ? r.model : base.model,
    effort: r.effort === null ? null : typeof r.effort === "string" && (EFFORT_LEVELS as readonly string[]).includes(r.effort) ? (r.effort as EffortLevel) : base.effort,
  };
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
