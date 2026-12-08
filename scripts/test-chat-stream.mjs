import assert from "node:assert/strict";
import test from "node:test";
import { createAssistantSseStream } from "../src/lib/ai/stream.mjs";
import { getSseEventData, SseDecoder } from "../src/lib/ai/sse.mjs";
import { getRetryAfterSeconds } from "../src/lib/ai/retry-after.mjs";
import {
  getModelConfigurationStatus,
  resolveModelEndpoint,
  resolveProviderModel,
} from "../src/lib/ai/provider-config.mjs";

const encoder = new TextEncoder();

test("decodes complete SSE events across chunks in order", () => {
  const decoder = new SseDecoder();

  assert.deepEqual(decoder.push('data: {"content":"first"}\r\n'), []);
  assert.deepEqual(
    decoder.push('\r\ndata: {"content":"second"}\n\n'),
    ['data: {"content":"first"}', 'data: {"content":"second"}']
  );
  assert.deepEqual(decoder.finish(), []);
});

test("flushes a final unterminated SSE event", () => {
  const decoder = new SseDecoder();
  assert.deepEqual(decoder.push("data: [DONE]"), []);
  assert.deepEqual(decoder.finish(), ["data: [DONE]"]);
});

test("joins multi-line SSE data and ignores non-data fields", () => {
  assert.equal(
    getSseEventData("event: message\rdata: first\rdata: second\rid: 4"),
    "first\nsecond"
  );
  assert.equal(getSseEventData("event: ping\nid: 4"), undefined);
});

test("parses Retry-After seconds and HTTP dates for user-facing rate-limit feedback", () => {
  assert.equal(getRetryAfterSeconds("12"), 12);
  assert.equal(getRetryAfterSeconds("Thu, 01 Jan 1970 00:00:10 GMT", 1_000), 9);
  assert.equal(getRetryAfterSeconds("invalid"), null);
  assert.equal(getRetryAfterSeconds(null), null);
});

test("resolves model-specific endpoints before shared gateways", () => {
  assert.equal(
    resolveModelEndpoint("jykre-insight", {
      KYORAH_JYKRE_ENDPOINT: "https://jykre.example.test/chat",
      GROQ_CHAT_ENDPOINT: "https://shared.example.test/chat",
    }),
    "https://jykre.example.test/chat",
  );
  assert.equal(
    resolveModelEndpoint("ijehegui-horyzon", {
      GROQ_CHAT_ENDPOINT: "https://shared.example.test/chat",
      GROQ_BASE_URL: "https://fallback.example.test/v1",
    }),
    "https://shared.example.test/chat",
  );
  assert.equal(
    resolveModelEndpoint("hakar-exodum", { GROQ_BASE_URL: "https://groq.example.test/v1/" }),
    "https://groq.example.test/v1/chat/completions",
  );
});

test("does not silently use the primary model mapping for other models", () => {
  assert.equal(
    resolveProviderModel("jykre-insight", { GROQ_MODEL: "generic-model" }),
    "",
  );
  assert.equal(
    resolveProviderModel("maena-vision", { GROQ_MODEL: "generic-model" }),
    "",
  );
  assert.equal(
    resolveProviderModel("hakar-exodum", { GROQ_MODEL: "primary-model" }),
    "primary-model",
  );
});

test("reports disabled and invalid model configuration without exposing credentials", () => {
  assert.equal(getModelConfigurationStatus("hakar-exodum", {}), "disabled");
  assert.equal(
    getModelConfigurationStatus("hakar-exodum", {
      MODEL_HAKAR: "provider-model",
      GROQ_API_KEY: "server-secret",
      KYORAH_HAKAR_ENDPOINT: "file:///etc/passwd",
    }),
    "invalid",
  );
  assert.equal(
    getModelConfigurationStatus("hakar-exodum", {
      MODEL_HAKAR: "provider-model",
      GROQ_API_KEY: "server-secret",
      KYORAH_HAKAR_ENDPOINT: "https://provider.example.test/chat",
    }),
    "available",
  );
});

test("proxies provider fragments before completion and persists the completed response once", async () => {
  const persisted = [];
  let releaseSecondChunk;
  const secondChunkReady = new Promise((resolve) => {
    releaseSecondChunk = resolve;
  });
  const stream = createAssistantSseStream({
    connect: async () => new Response(new ReadableStream({
      async start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"first"}}]}\n\n'));
        await secondChunkReady;
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":" second"}}]}\n\ndata: [DONE]\n\n'));
        controller.close();
      },
    })),
    requestSignal: new AbortController().signal,
    persist: async (content) => {
      persisted.push(content);
    },
    getErrorMessage: () => "stream error",
  });
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let firstText = "";
  while (!firstText.includes('"content":"first"')) {
    const first = await reader.read();
    assert.equal(first.done, false);
    firstText += decoder.decode(first.value);
  }
  assert.match(firstText, /"content":"first"/);
  assert.doesNotMatch(firstText, /"content":" second"/);
  releaseSecondChunk();

  let received = firstText;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += decoder.decode(value);
  }

  assert.match(received, /"content":"first"/);
  assert.match(received, /"content":" second"/);
  assert.match(received, /data: \[DONE\]/);
  assert.deepEqual(persisted, ["first second"]);
});

test("streams tool lifecycle, text deltas, and model metadata in one event protocol", async () => {
  const persisted = [];
  const stream = createAssistantSseStream({
    connect: async () => new Response(
      'data: {"model":"provider-hakar","choices":[{"delta":{"content":"answer"}}]}\n\n' +
      'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":4,"total_tokens":16}}\n\n' +
      'data: [DONE]\n\n',
      { headers: { "Content-Type": "text/event-stream" } },
    ),
    requestSignal: new AbortController().signal,
    modelId: "hakar-exodum",
    prepare: async (emit) => emit({
      type: "tool.lifecycle",
      executionId: "search-1",
      toolId: "web_research",
      name: "Pesquisa na web",
      status: "completed",
    }),
    persist: async (content) => persisted.push(content),
    getErrorMessage: () => "stream error",
  });

  const body = await new Response(stream).text();
  const decoder = new SseDecoder();
  const events = decoder.push(body).concat(decoder.finish())
    .map(getSseEventData)
    .filter((data) => data && data !== "[DONE]")
    .map((data) => JSON.parse(data));

  assert.equal(events[0].type, "activity");
  assert.equal(events[0].activity.toolId, "web_research");
  assert.ok(events.some((event) => event.type === "content.delta" && event.content === "answer"));
  assert.ok(events.some((event) =>
    event.type === "generation.completed" &&
    !("modelId" in event) &&
    !("providerModel" in event) &&
    event.usage.totalTokens === 16
  ));
  assert.deepEqual(persisted, ["answer"]);
});

test("appends verified source links to streamed and persisted output without billing them as model text", async () => {
  const persisted = [];
  const finalized = [];
  const stream = createAssistantSseStream({
    connect: async () => new Response(
      'data: {"choices":[{"delta":{"content":"Answer."}}]}\n\n' +
      'data: [DONE]\n\n',
      { headers: { "Content-Type": "text/event-stream" } },
    ),
    requestSignal: new AbortController().signal,
    getOutputSuffix: () => "\n\n**Fontes consultadas**\n- [Fonte](https://example.test/article)",
    persist: async (content) => persisted.push(content),
    finish: async (result) => finalized.push(result.content),
    getErrorMessage: () => "stream error",
  });

  const body = await new Response(stream).text();
  assert.match(body, /"content":"\\n\\n\*\*Fontes consultadas/);
  assert.deepEqual(persisted, ["Answer.\n\n**Fontes consultadas**\n- [Fonte](https://example.test/article)"]);
  assert.deepEqual(finalized, ["Answer."]);
});

test("cancelling the downstream stream stops the provider and persists partial text once", async () => {
  const persisted = [];
  let providerCancelled = false;
  const stream = createAssistantSseStream({
    connect: async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'));
      },
      cancel() {
        providerCancelled = true;
      },
    })),
    requestSignal: new AbortController().signal,
    persist: async (content) => {
      persisted.push(content);
    },
    getErrorMessage: () => "stream error",
  });
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let firstText = "";
  while (!firstText.includes('"content":"partial"')) {
    const first = await reader.read();
    assert.equal(first.done, false);
    firstText += decoder.decode(first.value);
  }
  assert.match(firstText, /"content":"partial"/);

  await reader.cancel();

  assert.equal(providerCancelled, true);
  assert.deepEqual(persisted, ["partial"]);
});
