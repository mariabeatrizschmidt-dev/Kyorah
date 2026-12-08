export type PlanId = "origin" | "ascend" | "elite" | "sommet";
export type EntitledModelId =
  | "teko-origin"
  | "hakar-exodum"
  | "jykre-insight"
  | "ijehegui-horyzon"
  | "maena-vision";

export type ToolId = "web_research" | "files" | "data_analysis" | "wimi" | "auvren";

export type PlanEntitlements = {
  id: PlanId;
  name: string;
  positioning: string;
  price: number;
  allowedModels: readonly EntitledModelId[];
  normalCredits: number;
  modelCeilings: Record<"teko-origin" | "hakar-exodum" | "jykre-insight" | "ijehegui-horyzon", number>;
  modelWeights: Record<"teko-origin" | "hakar-exodum" | "jykre-insight" | "ijehegui-horyzon", number>;
  tools: Record<ToolId, boolean>;
  maenaRequests: number;
  webResearch: number;
  files: number;
  fileSizeMb: number;
  dataAnalyses: number;
  wimiGenerations: number;
  auvrenMinutes: number;
  maxCompletionTokens: number;
  features: readonly string[];
};

const CORE_MODEL_ACCESS = ["teko-origin", "jykre-insight"] as const;
const ASCEND_MODEL_ADDITIONS = ["maena-vision"] as const;
const ELITE_MODEL_ADDITIONS = ["ijehegui-horyzon"] as const;
const SOMMET_MODEL_ADDITIONS = ["hakar-exodum"] as const;

export const PLAN_ENTITLEMENTS: Record<PlanId, PlanEntitlements> = {
  origin: {
    id: "origin",
    name: "ORIGIN",
    positioning: "Entrada gratuita para explorar o núcleo Kyorah.",
    price: 0,
    allowedModels: [...CORE_MODEL_ACCESS],
    normalCredits: 300,
    modelCeilings: { "teko-origin": 300, "hakar-exodum": 300, "jykre-insight": 180, "ijehegui-horyzon": 90 },
    modelWeights: { "teko-origin": 1, "hakar-exodum": 1, "jykre-insight": 3, "ijehegui-horyzon": 12 },
    tools: { web_research: true, files: true, data_analysis: false, wimi: true, auvren: false },
    maenaRequests: 0, webResearch: 10, files: 3, fileSizeMb: 20,
    dataAnalyses: 0, wimiGenerations: 2, auvrenMinutes: 0,
    maxCompletionTokens: 2048,
    features: ["Teko 1.2", "Jykre 1.4", "Pesquisa Web", "Arquivos de texto", "WIMI"],
  },
  ascend: {
    id: "ascend",
    name: "ASCEND",
    positioning: "Plano de uso regular para criadores e profissionais individuais.",
    price: 59.90,
    allowedModels: [...CORE_MODEL_ACCESS, ...ASCEND_MODEL_ADDITIONS],
    normalCredits: 1200,
    modelCeilings: { "teko-origin": 1200, "hakar-exodum": 1200, "jykre-insight": 720, "ijehegui-horyzon": 360 },
    modelWeights: { "teko-origin": 1, "hakar-exodum": 1, "jykre-insight": 3, "ijehegui-horyzon": 12 },
    tools: { web_research: true, files: true, data_analysis: true, wimi: true, auvren: true },
    maenaRequests: 100, webResearch: 100, files: 30, fileSizeMb: 20,
    dataAnalyses: 10, wimiGenerations: 10, auvrenMinutes: 30,
    maxCompletionTokens: 4096,
    features: ["Teko 1.2", "Jykre 1.4", "Maena Coder", "Todas as ferramentas"],
  },
  elite: {
    id: "elite",
    name: "ÉLITE",
    positioning: "Plano avançado para fluxos multimodais e trabalho frequente.",
    price: 179.90,
    allowedModels: [...CORE_MODEL_ACCESS, ...ELITE_MODEL_ADDITIONS, ...ASCEND_MODEL_ADDITIONS],
    normalCredits: 3000,
    modelCeilings: { "teko-origin": 3000, "hakar-exodum": 3000, "jykre-insight": 1800, "ijehegui-horyzon": 900 },
    modelWeights: { "teko-origin": 1, "hakar-exodum": 1, "jykre-insight": 3, "ijehegui-horyzon": 12 },
    tools: { web_research: true, files: true, data_analysis: true, wimi: true, auvren: true },
    maenaRequests: 300, webResearch: 400, files: 100, fileSizeMb: 50,
    dataAnalyses: 50, wimiGenerations: 30, auvrenMinutes: 120,
    maxCompletionTokens: 4096,
    features: ["Teko 1.2", "Jykre 1.4", "Ijehegui 1.6", "Maena Coder", "Ferramentas ampliadas"],
  },
  sommet: {
    id: "sommet",
    name: "SOMMET",
    positioning: "Maior capacidade mensal para uso profissional intensivo.",
    price: 399.90,
    allowedModels: [
      ...CORE_MODEL_ACCESS,
      ...ELITE_MODEL_ADDITIONS,
      ...SOMMET_MODEL_ADDITIONS,
      ...ASCEND_MODEL_ADDITIONS,
    ],
    normalCredits: 8000,
    modelCeilings: { "teko-origin": 8000, "hakar-exodum": 8000, "jykre-insight": 4800, "ijehegui-horyzon": 2400 },
    modelWeights: { "teko-origin": 1, "hakar-exodum": 1, "jykre-insight": 3, "ijehegui-horyzon": 12 },
    tools: { web_research: true, files: true, data_analysis: true, wimi: true, auvren: true },
    maenaRequests: 800, webResearch: 1200, files: 300, fileSizeMb: 50,
    dataAnalyses: 200, wimiGenerations: 80, auvrenMinutes: 300,
    maxCompletionTokens: 4096,
    features: ["Todos os modelos elegíveis", "Maior cota híbrida", "Maena independente", "Todas as ferramentas"],
  },
};

export const PLAN_IDS = Object.keys(PLAN_ENTITLEMENTS) as PlanId[];

export function getPlan(planId: string | null | undefined): PlanEntitlements {
  return PLAN_ENTITLEMENTS[planId as PlanId] ?? PLAN_ENTITLEMENTS.origin;
}

export function isModelAllowed(planId: string | null | undefined, modelId: string): boolean {
  return getPlan(planId).allowedModels.some((allowedModel) => allowedModel === modelId);
}
