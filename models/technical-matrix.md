# Matriz técnica dos modelos

Esta matriz relaciona identidade institucional, provedor real e configuração técnica.
Ela não trata o nome comercial do modelo como identificador do provedor.

| Identidade Kyorah | Provedor efetivamente configurado | Identificador técnico / variável | Arquivo de execução |
|---|---|---|---|
| Teko 1.2 Origin | Groq, API compatível com chat completions | `MODEL_TEKO=ministral-8b-latest` | `src/lib/ai/provider.ts` / `src/lib/ai/provider-config.mjs` |
| Jykre 1.4 Insight | Groq, API compatível com chat completions | `MODEL_JYKRE=meta-llama/llama-4-scout-17b-16e-instruct` | `src/lib/ai/provider.ts` / `src/lib/ai/provider-config.mjs` |
| Ijehegui 1.6 Horyzon | Groq, API compatível com chat completions | `MODEL_IJEHEGUI=moonshotai/kimi-k2-instruct-0905` | `src/lib/ai/provider.ts` / `src/lib/ai/provider-config.mjs` |
| HáKar 2.0 Exodum | Groq, API compatível com chat completions | `MODEL_HAKAR=openai/gpt-oss-120b` | `src/lib/ai/provider.ts` / `src/lib/ai/provider-config.mjs` |
| Maena Coder 2.0 Syntax | Groq, API compatível com chat completions | `MODEL_MAENA=qwen/qwen3.8-27b` | `src/lib/ai/provider.ts` / `src/lib/ai/provider-config.mjs` |

## Integrações compartilhadas

- Chat: `src/app/api/chat/route.ts`
- Streaming: `src/lib/ai/stream.mjs`
- Cliente de inferência: `src/lib/ai/provider.ts`
- Registro central: `src/lib/models.ts`
- Permissões por plano: `src/lib/entitlements.ts`
- Créditos híbridos e cotas: `src/lib/usage.ts`
- Identidade aplicada no servidor: `src/lib/model-identities.ts`

## Endpoints e credenciais

- Groq: `GROQ_CHAT_ENDPOINT` ou `KYORAH_*_ENDPOINT`, com `GROQ_API_KEY` ou `KYORAH_API_KEY`.
- Auvren: Google Gemini Live via `@google/genai`, `GEMINI_API_KEY`, `src/app/api/auvren/token/route.ts` e `src/lib/auvren/live-config.ts`.
- WIMI: Cloudflare Workers AI via `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` e `MODEL_WIMI`, em `src/app/api/wimi/generate/route.ts`.

## Estado operacional

Os cinco modelos conceituais possuem configuração no adaptador Groq e identificadores técnicos configurados.
Maena usa a cota independente `maena` e não desconta créditos híbridos.
Teko e os demais modelos usam o endpoint e a credencial Groq compartilhados, a menos que uma variável `KYORAH_*_ENDPOINT` específica esteja definida.
