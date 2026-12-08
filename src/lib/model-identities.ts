import { getModel, type ModelId } from "@/lib/models";
import { readModelIdentityFile } from "@/lib/model-identity-loader.mjs";

const promptCache = new Map<ModelId, string>();

export async function getModelSystemPrompt(modelId: ModelId): Promise<string> {
  const cached = promptCache.get(modelId);
  if (cached) return cached;

  const model = getModel(modelId);
  if (!model) throw new Error(`MODEL_IDENTITY_UNKNOWN:${modelId}`);
  const identity = await readModelIdentityFile(model.identityFile);
  promptCache.set(modelId, identity);
  return identity;
}
