import { z } from "zod";
import { analyzeCsv } from "@/lib/tools/data-analysis.mjs";
import { chargeToolUsage, checkToolAllowance } from "@/lib/usage";
import { createToolRegistry, ToolExecutionError, type ToolLifecycleEvent } from "@/lib/tools/registry.mjs";

const webResearchInput = z.object({
  query: z.string().trim().min(1).max(300),
}).strict();

const webResearchOutput = z.object({
  answer: z.string(),
  sources: z.array(z.object({
    title: z.string().max(500),
    url: z.string().url().max(2_048),
  }).strict()),
}).strict();

const dataAnalysisInput = z.object({
  filename: z.string().trim().min(1).max(255),
  csv: z.string().min(1).max(30_000),
}).strict();

const dataAnalysisOutput = z.object({
  rowCount: z.number().int().positive(),
  columnCount: z.number().int().positive(),
  report: z.string().min(1).max(8_000),
}).strict();

type ToolContext = {
  userId: string;
  requestId: string;
  signal?: AbortSignal;
};

type WebResearchResult = z.infer<typeof webResearchOutput>;
type DataAnalysisResult = z.infer<typeof dataAnalysisOutput>;

function safeSourceUrl(value: string) {
  try {
    const url = new URL(value);
    if (
      (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password
    ) {
      return url.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

const registry = createToolRegistry<ToolContext>([
  {
    id: "web_research",
    name: "Pesquisa na web",
    description: "Consulta resumos públicos do DuckDuckGo para complementar uma resposta.",
    inputSchema: webResearchInput,
    outputSchema: webResearchOutput,
    authorize: async ({ userId }) => {
      const allowance = await checkToolAllowance(userId, "web_research");
      if (!allowance.allowed) {
        throw new ToolExecutionError(
          "TOOL_QUOTA_EXHAUSTED",
          allowance.reason || "Você atingiu a cota mensal de pesquisa.",
          429,
        );
      }
    },
    execute: async (input, { userId, requestId, signal }) => {
      const { query } = webResearchInput.parse(input);
      let response: Response;
      try {
        response = await fetch(
          `https://api.duckduckgo.com/?format=json&no_html=1&skip_disambig=1&q=${encodeURIComponent(query)}`,
          { cache: "no-store", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) },
        );
      } catch (error) {
        if (signal?.aborted) {
          throw new ToolExecutionError("TOOL_CANCELLED", "A pesquisa foi cancelada.", 499);
        }
        if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
          throw new ToolExecutionError("TOOL_TIMEOUT", "A pesquisa excedeu o tempo limite.", 504);
        }
        throw new ToolExecutionError("TOOL_PROVIDER_UNAVAILABLE", "A pesquisa está indisponível no momento.", 502);
      }
      if (!response.ok) {
        throw new ToolExecutionError("TOOL_PROVIDER_UNAVAILABLE", "A pesquisa está indisponível no momento.", 502);
      }

      const payloadSchema = z.object({
        AbstractText: z.string().optional(),
        AbstractURL: z.string().optional(),
        RelatedTopics: z.array(z.object({
          Text: z.string().optional(),
          FirstURL: z.string().optional(),
        }).passthrough()).optional(),
      }).passthrough();
      const payload = payloadSchema.safeParse(await response.json().catch(() => null));
      if (!payload.success) {
        throw new ToolExecutionError("TOOL_INVALID_OUTPUT", "A pesquisa retornou dados inválidos.", 502);
      }

      const sources: Array<{ title: string; url: string }> = [];
      const lines: string[] = [];
      if (payload.data.AbstractText) {
        lines.push(payload.data.AbstractText);
        if (payload.data.AbstractURL) {
          const url = safeSourceUrl(payload.data.AbstractURL);
          if (url) sources.push({ title: "Resumo", url });
        }
      }
      for (const topic of payload.data.RelatedTopics?.slice(0, 5) || []) {
        if (topic.Text) lines.push(topic.Text);
        if (topic.FirstURL) {
          const url = safeSourceUrl(topic.FirstURL);
          if (url) sources.push({ title: (topic.Text || "Resultado relacionado").slice(0, 500), url });
        }
      }

      try {
        const charge = await chargeToolUsage(userId, "web_research", requestId, 1);
        if (!charge.allowed) {
          throw new ToolExecutionError(
            "TOOL_QUOTA_EXHAUSTED",
            "A cota mensal de pesquisa foi consumida por outra solicitação.",
            429,
          );
        }
      } catch (error) {
        if (error instanceof ToolExecutionError) throw error;
        console.error("Kyorah web research usage accounting failed");
        throw new ToolExecutionError(
          "TOOL_ACCOUNTING_FAILED",
          "A pesquisa foi concluída, mas não foi possível registrar o uso.",
          503,
        );
      }
      return {
        answer: lines.length ? lines.join("\n") : "Nenhum resumo foi encontrado para esta consulta.",
        sources,
      };
    },
  },
  {
    id: "data_analysis",
    name: "Análise de dados",
    description: "Calcula estatísticas descritivas e uma amostra de um arquivo CSV anexado.",
    inputSchema: dataAnalysisInput,
    outputSchema: dataAnalysisOutput,
    authorize: async ({ userId }) => {
      const allowance = await checkToolAllowance(userId, "data_analysis");
      if (!allowance.allowed) {
        throw new ToolExecutionError(
          "TOOL_QUOTA_EXHAUSTED",
          allowance.reason || "Você atingiu a cota mensal de análise de dados.",
          429,
        );
      }
    },
    execute: async (input, { userId, requestId, signal }) => {
      const { csv } = dataAnalysisInput.parse(input);
      let analysis: ReturnType<typeof analyzeCsv>;
      try {
        analysis = analyzeCsv(csv);
      } catch (error) {
        if (error instanceof Error && error.name === "CsvAnalysisError") {
          throw new ToolExecutionError("TOOL_INVALID_DATA", error.message, 422);
        }
        throw error;
      }
      if (signal?.aborted) {
        throw new ToolExecutionError("TOOL_CANCELLED", "A análise foi cancelada.", 499);
      }

      try {
        const charge = await chargeToolUsage(userId, "data_analysis", requestId, 1);
        if (!charge.allowed) {
          throw new ToolExecutionError(
            "TOOL_QUOTA_EXHAUSTED",
            "A cota mensal de análise de dados foi consumida por outra solicitação.",
            429,
          );
        }
      } catch (error) {
        if (error instanceof ToolExecutionError) throw error;
        console.error("Kyorah data analysis usage accounting failed");
        throw new ToolExecutionError(
          "TOOL_ACCOUNTING_FAILED",
          "A análise terminou, mas não foi possível registrar o uso.",
          503,
        );
      }
      return analysis;
    },
  },
]);

export function listServerTools() {
  return registry.list();
}

export function executeServerTool(
  id: "web_research",
  input: unknown,
  context: ToolContext,
  onEvent?: (event: ToolLifecycleEvent) => void,
): Promise<WebResearchResult> {
  return registry.execute(id, input, context, onEvent).then((result) => webResearchOutput.parse(result));
}

export function executeDataAnalysisTool(
  input: unknown,
  context: ToolContext,
  onEvent?: (event: ToolLifecycleEvent) => void,
): Promise<DataAnalysisResult> {
  return registry.execute("data_analysis", input, context, onEvent)
    .then((result) => dataAnalysisOutput.parse(result));
}
