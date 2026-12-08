import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { createToolRegistry, ToolExecutionError } from "../src/lib/tools/registry.mjs";

const tool = (overrides = {}) => ({
  id: "web_research",
  name: "Pesquisa na web",
  description: "Pesquisa resumos públicos.",
  inputSchema: z.object({ query: z.string().min(1) }).strict(),
  outputSchema: z.object({ answer: z.string() }).strict(),
  execute: async ({ query }) => ({ answer: `Resultado: ${query}` }),
  ...overrides,
});

test("executes a validated tool and emits every lifecycle transition", async () => {
  const registry = createToolRegistry([tool()]);
  const events = [];
  const result = await registry.execute(
    "web_research",
    { query: "Kyorah" },
    { requestId: "request-1" },
    (event) => events.push(event),
  );

  assert.deepEqual(result, { answer: "Resultado: Kyorah" });
  assert.deepEqual(events.map((event) => event.status), [
    "requested",
    "validating",
    "running",
    "completed",
  ]);
});

test("rejects invalid arguments before running the handler", async () => {
  let executed = false;
  const registry = createToolRegistry([tool({
    execute: async () => {
      executed = true;
      return { answer: "unexpected" };
    },
  })]);
  const events = [];

  await assert.rejects(
    registry.execute("web_research", { query: "" }, {}, (event) => events.push(event)),
    (error) => error instanceof ToolExecutionError && error.code === "TOOL_INVALID_INPUT",
  );
  assert.equal(executed, false);
  assert.deepEqual(events.map((event) => event.status), ["requested", "validating", "failed"]);
});

test("rejects unauthorized calls and reports a failed lifecycle", async () => {
  let executed = false;
  const registry = createToolRegistry([tool({
    authorize: async () => {
      throw new ToolExecutionError("TOOL_QUOTA_EXHAUSTED", "Cota atingida.", 429);
    },
    execute: async () => {
      executed = true;
      return { answer: "unexpected" };
    },
  })]);
  const events = [];

  await assert.rejects(
    registry.execute("web_research", { query: "test" }, {}, (event) => events.push(event)),
    (error) => error instanceof ToolExecutionError && error.status === 429,
  );
  assert.equal(executed, false);
  assert.deepEqual(events.map((event) => event.status), ["requested", "validating", "failed"]);
});

test("cancels before execution when the request signal is aborted", async () => {
  const registry = createToolRegistry([tool()]);
  const controller = new AbortController();
  controller.abort();
  const events = [];

  await assert.rejects(
    registry.execute("web_research", { query: "test" }, { signal: controller.signal }, (event) => events.push(event)),
    (error) => error instanceof ToolExecutionError && error.code === "TOOL_CANCELLED",
  );
  assert.deepEqual(events.map((event) => event.status), ["requested", "validating", "cancelled"]);
});
