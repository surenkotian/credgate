import { createOpenAI } from "@ai-sdk/openai";

export const PRUNE_BASE_URL = "https://api.withprune.com/v1";

export type PruneCapture = {
  metadata: Record<string, unknown> | null;
  headers: {
    cacheHit: string | null;
    provider: string | null;
    originalModel: string | null;
    routedModel: string | null;
    routeApplied: string | null;
    costSaved: string | null;
    shieldCode: string | null;
  };
};

/** OpenAI-compatible client pointed at Prune. Capture is per-request (not shared). */
export function createPruneClient(capture: PruneCapture) {
  const apiKey = process.env.PRUNE_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Missing PRUNE_API_KEY. Create a prune_ key at https://app.withprune.com and vault your provider key there.",
    );
  }

  return createOpenAI({
    name: "prune",
    baseURL: PRUNE_BASE_URL,
    apiKey,
    headers: {
      "X-Prune-Feature-Id": "credgate-decide",
    },
    fetch: async (url, init) => {
      const res = await globalThis.fetch(url, init);
      capture.headers = {
        cacheHit: res.headers.get("X-Prune-Cache-Hit"),
        provider: res.headers.get("X-Prune-Provider"),
        originalModel: res.headers.get("X-Prune-Original-Model"),
        routedModel: res.headers.get("X-Prune-Routed-Model"),
        routeApplied: res.headers.get("X-Prune-Route-Applied"),
        costSaved: res.headers.get("X-Prune-Cost-Saved"),
        shieldCode: res.headers.get("X-Prune-Shield-Code"),
      };

      try {
        const clone = res.clone();
        const json = (await clone.json()) as { prune_metadata?: Record<string, unknown> };
        capture.metadata = json.prune_metadata ?? null;
      } catch {
        capture.metadata = null;
      }

      return res;
    },
  });
}

export function emptyPruneCapture(): PruneCapture {
  return {
    metadata: null,
    headers: {
      cacheHit: null,
      provider: null,
      originalModel: null,
      routedModel: null,
      routeApplied: null,
      costSaved: null,
      shieldCode: null,
    },
  };
}