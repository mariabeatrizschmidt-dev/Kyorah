export type ToolLifecycleStatus =
  | "requested"
  | "validating"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

export type ToolLifecycleEvent = {
  type: "tool.lifecycle";
  executionId: string;
  toolId: string;
  name: string;
  status: ToolLifecycleStatus;
  message?: string;
};

export class ToolExecutionError extends Error {
  constructor(code: string, message: string, status?: number);
  code: string;
  status: number;
}

type ToolDefinition<Context = unknown> = {
  id: string;
  name: string;
  description: string;
  inputSchema: { safeParse(value: unknown): { success: boolean; data?: unknown } };
  outputSchema: { safeParse(value: unknown): { success: boolean; data?: unknown } };
  isAvailable?: () => boolean;
  authorize?: (context: Context, input: unknown) => void | Promise<void>;
  execute: (input: unknown, context: Context) => unknown | Promise<unknown>;
};

export function createToolRegistry<Context>(
  definitions: ToolDefinition<Context>[],
): {
  list(): Array<{ id: string; name: string; description: string; available: boolean }>;
  execute(
    id: string,
    input: unknown,
    context: Context & { requestId?: string; signal?: AbortSignal },
    onEvent?: (event: ToolLifecycleEvent) => void,
  ): Promise<unknown>;
};
