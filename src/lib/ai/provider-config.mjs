const modelEnvironmentKeys = {
  "teko-origin": "MODEL_TEKO",
  "hakar-exodum": "MODEL_HAKAR",
  "jykre-insight": "MODEL_JYKRE",
  "ijehegui-horyzon": "MODEL_IJEHEGUI",
  "maena-vision": "MODEL_MAENA",
};

const endpointEnvironmentKeys = {
  "teko-origin": "KYORAH_TEKO_ENDPOINT",
  "hakar-exodum": "KYORAH_HAKAR_ENDPOINT",
  "jykre-insight": "KYORAH_JYKRE_ENDPOINT",
  "ijehegui-horyzon": "KYORAH_IJEHEGUI_ENDPOINT",
  "maena-vision": "KYORAH_MAENA_ENDPOINT",
};

function configuredValue(value) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function resolveProviderModel(modelId, environment) {
  const modelKey = modelEnvironmentKeys[modelId];
  const configuredModel = modelKey ? configuredValue(environment[modelKey]) : undefined;
  if (configuredModel) return configuredModel;
  if (modelId === "hakar-exodum") {
    return configuredValue(environment.GROQ_MODEL) || "";
  }
  return "";
}

export function resolveModelEndpoint(modelId, environment) {
  const endpointKey = endpointEnvironmentKeys[modelId];
  const modelEndpoint = endpointKey ? configuredValue(environment[endpointKey]) : undefined;
  if (modelEndpoint) return modelEndpoint;

  const sharedEndpoint =
    configuredValue(environment.GROQ_CHAT_ENDPOINT) ||
    configuredValue(environment.KYORAH_CHAT_ENDPOINT);
  if (sharedEndpoint) return sharedEndpoint;

  const baseUrl = configuredValue(environment.GROQ_BASE_URL);
  return baseUrl ? `${baseUrl.replace(/\/$/, "")}/chat/completions` : undefined;
}

export function getModelConfigurationStatus(modelId, environment) {
  const providerModel = resolveProviderModel(modelId, environment);
  const endpoint = resolveModelEndpoint(modelId, environment);
  const apiKey = configuredValue(environment.GROQ_API_KEY) ||
    configuredValue(environment.KYORAH_API_KEY);
  if (!providerModel || !endpoint || !apiKey) return "disabled";

  try {
    const url = new URL(endpoint);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      return "invalid";
    }
  } catch {
    return "invalid";
  }
  return "available";
}
