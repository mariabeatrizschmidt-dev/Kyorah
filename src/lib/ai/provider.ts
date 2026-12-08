
import { getGroqModel, MODELS, type ModelId } from "@/lib/models";
import { resolveModelEndpoint } from "@/lib/ai/provider-config.mjs";

type Message = {
  role: "system" | "user" | "assistant";
  content: string;
};

type ProviderUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

function normalizeProviderUsage(value: unknown): ProviderUsage | undefined {
  if (!value || typeof value !== "object") return undefined;
  const usage = value as Record<string, unknown>;
  const inputTokens = usage.prompt_tokens ?? usage.input_tokens;
  const outputTokens = usage.completion_tokens ?? usage.output_tokens;
  const totalTokens = usage.total_tokens;
  if (
    typeof inputTokens !== "number" ||
    typeof outputTokens !== "number" ||
    typeof totalTokens !== "number" ||
    !Number.isSafeInteger(inputTokens) ||
    !Number.isSafeInteger(outputTokens) ||
    !Number.isSafeInteger(totalTokens) ||
    inputTokens < 0 ||
    outputTokens < 0 ||
    totalTokens < 0
  ) {
    return undefined;
  }
  return {
    inputTokens,
    outputTokens,
    totalTokens,
  };
}

export class ModelProviderError extends Error {
  constructor(
    readonly status: number,
    readonly providerCode: string | undefined,
    readonly retryAfter: string | null
  ) {
    super(`MODEL_PROVIDER_HTTP_${status}`);
  }
}

async function providerError(response: Response): Promise<ModelProviderError> {
  const body: unknown = await response.clone().json().catch(() => null);
  let code: string | undefined;
  if (body && typeof body === "object" && "error" in body) {
    const error = body.error;
    if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
      code = error.code;
    } else if (error && typeof error === "object" && "type" in error && typeof error.type === "string") {
      code = error.type;
    }
  }
  return new ModelProviderError(response.status, code, response.headers.get("retry-after"));
}

function getTimeoutMs() {
  const configured = Number(
    process.env.KYORAH_API_TIMEOUT_MS ?? 60_000
  );

  if (!Number.isFinite(configured) || configured <= 0) {
    return 60_000;
  }

  return Math.min(Math.max(configured, 1_000), 180_000);
}

export async function generateWithKyorah(
  model: ModelId,
  messages: Message[],
  maxCompletionTokens?: number,
) {
  const endpoint = resolveModelEndpoint(model, process.env);
  const apiKey = process.env.GROQ_API_KEY || process.env.KYORAH_API_KEY;
  const groqModel = getGroqModel(model);

  if (!endpoint || !apiKey || !groqModel) {
    throw new Error("MODEL_ENDPOINT_NOT_CONFIGURED");
  }

  let response: Response;

  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: groqModel,
        messages,
        stream: false,
        ...(maxCompletionTokens ? { max_completion_tokens: maxCompletionTokens } : {}),
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(getTimeoutMs()),
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new Error("MODEL_PROVIDER_TIMEOUT");
    }

    throw new Error("MODEL_PROVIDER_UNAVAILABLE");
  }

  if (!response.ok) {
    throw await providerError(response);
  }

  const data: unknown = await response.json().catch(() => null);
  if (!data || typeof data !== "object") {
    throw new Error("MODEL_PROVIDER_INVALID_RESPONSE");
  }
  const payload = data as {
    choices?: Array<{ message?: { content?: unknown } }>;
    content?: unknown;
    model?: unknown;
    usage?: unknown;
  };
  const content =
    payload.choices?.[0]?.message?.content ??
    payload.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("MODEL_PROVIDER_INVALID_RESPONSE");
  }
  return {
    content,
    providerModel: typeof payload.model === "string" ? payload.model : undefined,
    usage: normalizeProviderUsage(payload.usage),
  };
}

export async function streamWithKyorah(
  model: ModelId,
  messages: Message[],
  signal?: AbortSignal,
  maxCompletionTokens?: number,
): Promise<Response> {
  const endpoint = resolveModelEndpoint(model, process.env);
  const apiKey = process.env.GROQ_API_KEY || process.env.KYORAH_API_KEY;
  const groqModel = getGroqModel(model);

  if (!endpoint || !apiKey || !groqModel) {
    throw new Error("MODEL_ENDPOINT_NOT_CONFIGURED");
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: groqModel,
        messages,
        stream: true,
        ...(maxCompletionTokens ? { max_completion_tokens: maxCompletionTokens } : {}),
      }),
      cache: "no-store",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(getTimeoutMs())])
        : AbortSignal.timeout(getTimeoutMs()),
    });
  } catch (error) {
    if (signal?.aborted) {
      throw new Error("MODEL_REQUEST_CANCELLED");
    }
    if (
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      throw new Error("MODEL_PROVIDER_TIMEOUT");
    }
    throw new Error("MODEL_PROVIDER_UNAVAILABLE");
  }

  if (!response.ok) {
    throw await providerError(response);
  }
  if (!response.body) {
    throw new Error("MODEL_PROVIDER_EMPTY_STREAM");
  }

  return response;
}

export function isModelId(value: string): value is ModelId {
  return MODELS.some((model) => model.id === value);
}
