"use client";

import { create } from "zustand";
import type { ListModelsResponse, ModelOption } from "@claudix/shared";
import { api, errorMessage } from "@/lib/api";

interface ModelsState {
  models: ModelOption[];
  loaded: boolean;
  error: string | null;
  load: () => Promise<void>;
}

let inflight: Promise<void> | null = null;

/** Models Claude Code offers this machine's login (read via the server). */
export const useModels = create<ModelsState>()((set, get) => ({
  models: [],
  loaded: false,
  error: null,
  load: () => {
    if (get().loaded && !get().error) return Promise.resolve();
    inflight ??= api<ListModelsResponse>("/models")
      .then(
        (res) => set({ models: res.models, loaded: true, error: null }),
        (err: unknown) => set({ loaded: true, error: errorMessage(err) }),
      )
      .finally(() => {
        inflight = null;
      });
    return inflight;
  },
}));

export const EFFORT_LABEL = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra", max: "Max" } as const;

/** Short name for the composer, e.g. "Opus 5.5". */
export function modelLabel(models: ModelOption[], value: string | null): string {
  if (!value) {
    const d = models.find((m) => m.value === "default");
    return d ? d.description.split("·")[0]!.trim() || "Default" : "Default";
  }
  const m = models.find((x) => x.value === value || x.resolvedModel === value);
  return m ? m.displayName.replace(/\s*\(.*\)$/, "") : value;
}
