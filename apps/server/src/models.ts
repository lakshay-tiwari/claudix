/**
 * Models available to this machine's Claude Code login, as reported by the
 * Agent SDK (Query.supportedModels). Read once from a short-lived idle
 * session and cached; nothing is sent to the model.
 */
import os from "node:os";
import { query, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { EFFORT_LEVELS, isModelId, type EffortLevel, type ModelOption } from "@claudix/shared";

const TTL_MS = 10 * 60_000;
let cache: { at: number; models: ModelOption[] } | null = null;
let inflight: Promise<ModelOption[]> | null = null;

async function* idle(signal: AbortSignal): AsyncGenerator<SDKUserMessage> {
  // Keep the streaming-input session open (without sending anything) until we're done.
  await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
}

async function fetchModels(): Promise<ModelOption[]> {
  const done = new AbortController();
  // Home directory and no setting sources: list what the account offers, not a project's overrides.
  const q = query({ prompt: idle(done.signal), options: { cwd: os.homedir(), settingSources: [] } });
  try {
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Timed out listing models")), 20_000));
    const raw = await Promise.race([q.supportedModels(), timeout]);
    return raw
      .filter((m) => isModelId(m.value))
      .map((m) => ({
        value: m.value,
        resolvedModel: m.resolvedModel,
        displayName: m.displayName,
        description: m.description,
        efforts: (m.supportedEffortLevels ?? []).filter((e): e is EffortLevel => (EFFORT_LEVELS as readonly string[]).includes(e)),
      }));
  } finally {
    done.abort();
    q.close();
  }
}

export async function listModels(): Promise<ModelOption[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.models;
  inflight ??= fetchModels()
    .then((models) => {
      cache = { at: Date.now(), models };
      return models;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/**
 * Accept only models Claude Code lists for this account. If the list can't be
 * read right now, fall back to the format check rather than blocking chat.
 */
export async function isAllowedModel(model: string): Promise<boolean> {
  if (!isModelId(model)) return false;
  try {
    const models = await listModels();
    return models.some((m) => m.value === model || m.resolvedModel === model);
  } catch {
    return true;
  }
}
