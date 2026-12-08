export class ToolExecutionError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "ToolExecutionError";
    this.code = code;
    this.status = status;
  }
}

export function createToolRegistry(definitions) {
  const tools = new Map();
  for (const definition of definitions) {
    if (tools.has(definition.id)) {
      throw new Error(`Duplicate tool id: ${definition.id}`);
    }
    if (
      !definition.id ||
      !definition.name ||
      !definition.inputSchema?.safeParse ||
      !definition.outputSchema?.safeParse ||
      typeof definition.execute !== "function"
    ) {
      throw new Error(`Invalid tool definition: ${definition.id || "unknown"}`);
    }
    tools.set(definition.id, definition);
  }

  return {
    list() {
      return [...tools.values()].map(({ id, name, description, isAvailable }) => ({
        id,
        name,
        description,
        available: isAvailable ? Boolean(isAvailable()) : true,
      }));
    },

    async execute(id, input, context, onEvent = () => {}) {
      const definition = tools.get(id);
      if (!definition) {
        throw new ToolExecutionError("TOOL_NOT_FOUND", "Esta ferramenta não está disponível.", 404);
      }

      const executionId = context.requestId || crypto.randomUUID();
      const emit = (status, message) => {
        onEvent({
          type: "tool.lifecycle",
          executionId,
          toolId: definition.id,
          name: definition.name,
          status,
          ...(message ? { message } : {}),
        });
      };

      emit("requested");
      emit("validating");
      try {
        if (context.signal?.aborted) {
          throw new ToolExecutionError("TOOL_CANCELLED", "A operação foi cancelada.", 499);
        }
        if (definition.isAvailable && !definition.isAvailable()) {
          throw new ToolExecutionError("TOOL_UNAVAILABLE", "Esta ferramenta não está configurada.", 503);
        }

        const parsed = definition.inputSchema.safeParse(input);
        if (!parsed.success) {
          throw new ToolExecutionError("TOOL_INVALID_INPUT", "Os parâmetros da ferramenta são inválidos.", 400);
        }
        await definition.authorize?.(context, parsed.data);
        if (context.signal?.aborted) {
          throw new ToolExecutionError("TOOL_CANCELLED", "A operação foi cancelada.", 499);
        }

        emit("running");
        const result = await definition.execute(parsed.data, context);
        if (context.signal?.aborted) {
          throw new ToolExecutionError("TOOL_CANCELLED", "A operação foi cancelada.", 499);
        }
        const output = definition.outputSchema.safeParse(result);
        if (!output.success) {
          throw new ToolExecutionError("TOOL_INVALID_OUTPUT", "A ferramenta retornou um resultado inválido.", 502);
        }
        emit("completed");
        return output.data;
      } catch (error) {
        if (!(error instanceof ToolExecutionError)) {
          console.error(
            "Kyorah tool handler failed",
            error instanceof Error ? error.name : "UNKNOWN_ERROR",
          );
        }
        const cancelled =
          context.signal?.aborted ||
          (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError"));
        const normalized = error instanceof ToolExecutionError
          ? error
          : new ToolExecutionError(
              cancelled ? "TOOL_CANCELLED" : "TOOL_EXECUTION_FAILED",
              cancelled ? "A operação foi cancelada." : "A ferramenta não conseguiu concluir a solicitação.",
              cancelled ? 499 : 502,
            );
        emit(cancelled ? "cancelled" : "failed", normalized.message);
        throw normalized;
      }
    },
  };
}
