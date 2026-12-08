export type AssistantSseActivity = {
  id?: string;
  executionId?: string;
  toolId: string;
  name: string;
  status: "requested" | "validating" | "running" | "completed" | "failed" | "cancelled";
  message?: string;
  type?: string;
};

export function createAssistantSseStream(options: {
  connect: (signal: AbortSignal) => Promise<Response>;
  requestSignal: AbortSignal;
  persist: (
    content: string,
    metadata: {
      modelId?: string;
      providerModel?: string;
      usage?: { inputTokens: number; outputTokens: number; totalTokens: number };
    },
  ) => Promise<void>;
  getErrorMessage: (error: unknown) => string;
  getErrorDetails?: (error: unknown) => Record<string, unknown>;
  getOutputSuffix?: () => string;
  prepare?: (emit: (event: AssistantSseActivity) => void) => Promise<void>;
  finish?: (result: {
    content: string;
    providerModel?: string;
    usage?: { inputTokens: number; outputTokens: number; totalTokens: number };
    completed: boolean;
    cancelled: boolean;
  }) => Promise<void>;
  modelId?: string;
}): ReadableStream<Uint8Array>;
