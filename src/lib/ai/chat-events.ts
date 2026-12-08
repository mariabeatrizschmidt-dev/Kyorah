import type { ToolLifecycleEvent } from "@/lib/tools/registry.mjs";

export type ModelActivityEvent = {
  id: string;
  toolId: "model";
  name: string;
  status: ToolLifecycleEvent["status"];
  message?: string;
};

export type ChatStreamEvent =
  | { type: "activity"; activity: ToolLifecycleEvent | ModelActivityEvent }
  | { type: "content.delta"; content: string }
  | {
      type: "generation.completed";
      usage?: { inputTokens: number; outputTokens: number; totalTokens: number };
    }
  | {
      type: "error";
      error: string;
      category?: "provider_rate_limit" | "temporary_provider" | "invalid_model";
      retryAfter?: string;
    };

/**
 * Each event is one SSE `data:` JSON frame. Text deltas are incremental.
 * The legacy `[DONE]` data frame remains the terminal sentinel.
 */
export const CHAT_STREAM_DONE = "[DONE]" as const;
