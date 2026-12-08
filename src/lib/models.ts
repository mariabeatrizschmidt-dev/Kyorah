
import {
  getModelConfigurationStatus,
  resolveProviderModel,
} from "@/lib/ai/provider-config.mjs";

export const MODELS = [
  {
    id: "teko-origin",
    name: "Teko",
    version: "1.2",
    edition: "Origin",
    family: "Exodum",
    description: "Inteligência prática para respostas objetivas, explicações claras e tarefas cotidianas.",
    color: "#a7c9ef",
    identityFile: "models/teko.origin.md",
    provider: "groq",
    technicalModelEnv: "MODEL_TEKO",
  },
  {
    id: "ijehegui-horyzon",
    name: "Ijehegui",
    version: "1.6",
    edition: "Horyzon",
    family: "Xetá",
    description: "Apoio para pesquisa, síntese e exploração de informações.",
    color: "#83c8ed",
    identityFile: "models/ijehegui.horyzon.md",
    provider: "groq",
    technicalModelEnv: "MODEL_IJEHEGUI",
  },
  {
    id: "jykre-insight",
    name: "Jykre",
    version: "1.4",
    edition: "Insight",
    family: "Kaingang",
    description: "Assistência para análise, organização de ideias e tarefas gerais.",
    color: "#e7b77a",
    identityFile: "models/jykre.insight.md",
    provider: "groq",
    technicalModelEnv: "MODEL_JYKRE",
  },
  {
    id: "hakar-exodum",
    name: "HáKar",
    version: "2.0",
    edition: "Exodum",
    family: "Xokleng",
    description: "Modelo principal para conversação e raciocínio de uso geral.",
    color: "#bd91ef",
    identityFile: "models/hakar.exodum.md",
    provider: "groq",
    technicalModelEnv: "MODEL_HAKAR",
  },
  {
    id: "maena-vision",
    name: "Maena",
    version: "2.0",
    edition: "Syntax",
    family: "Mbyá",
    description: "Assistência especializada em programação e desenvolvimento de software.",
    color: "#79dfb3",
    identityFile: "models/maena.syntax.md",
    provider: "groq",
    technicalModelEnv: "MODEL_MAENA",
  },
] as const;

export type ModelId = (typeof MODELS)[number]["id"];
export type ModelAvailability =
  | "available"
  | "temporarily_unavailable"
  | "disabled"
  | "invalid";

type ModelDefinition = (typeof MODELS)[number];
export type ModelCatalogItem = Pick<
  ModelDefinition,
  "id" | "name" | "version" | "edition" | "family" | "description" | "color"
> & {
  available: boolean;
  availability: ModelAvailability;
  planAvailable: boolean;
};

export function createModelCatalogItem(
  model: ModelDefinition,
  planAvailable: boolean,
): ModelCatalogItem {
  const availability = getModelAvailability(model.id);
  return {
    id: model.id,
    name: model.name,
    version: model.version,
    edition: model.edition,
    family: model.family,
    description: model.description,
    color: model.color,
    availability,
    planAvailable,
    available: planAvailable && availability === "available",
  };
}

export function getModel(id: string) {
  return MODELS.find((model) => model.id === id);
}

export function getGroqModel(id: ModelId): string {
  return resolveProviderModel(id, process.env);
}

export function isModelConfigured(id: ModelId) {
  return getModelAvailability(id) === "available";
}

export function getModelAvailability(id: ModelId): ModelAvailability {
  return getModelConfigurationStatus(id, process.env);
}

export function getPrimaryModel(): ModelId {
  const configured = process.env.GROQ_PRIMARY_MODEL;
  if (configured && MODELS.some((model) => model.id === configured)) {
    return configured as ModelId;
  }
  return "teko-origin";
}

export function getPublicModels(): readonly ModelId[] {
  const configured = process.env.GROQ_PUBLIC_MODELS?.split(",")
    .map((value) => value.trim())
    .filter((value): value is ModelId =>
      MODELS.some((model) => model.id === value)
    );

  if (!configured?.length) {
    return [getPrimaryModel()];
  }

  return [...new Set(configured)];
}
