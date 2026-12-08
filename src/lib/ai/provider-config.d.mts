import type { ModelId } from "../models";

export function resolveProviderModel(
  modelId: ModelId,
  environment: Record<string, string | undefined>,
): string;

export function resolveModelEndpoint(
  modelId: ModelId,
  environment: Record<string, string | undefined>,
): string | undefined;

export function getModelConfigurationStatus(
  modelId: ModelId,
  environment: Record<string, string | undefined>,
): "available" | "disabled" | "invalid";
