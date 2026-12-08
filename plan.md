# Kyorah Exodum — aceleração técnica no repositório

## Estado atual consolidado — Prompt 6/6

> **Estado geral: NÃO PRONTA para Open Beta.** Os testes locais e sintéticos passaram, mas o modelo principal Groq não foi validado contra o provedor real, o domínio/callbacks e o ambiente de produção não foram configurados ou verificados nesta auditoria, e permanecem riscos operacionais de Auvren e armazenamento. O usuário reporta que consegue criar conta e entrar no ambiente atual; isso é evidência prática do fluxo nesse ambiente, não uma auditoria independente de OAuth nem validação para `kyorah.evoriancore.me`.
>
> O Prompt 6 foi concluído sem deploy, push, alterações DNS, acesso a produção, chamadas externas, consumo de cotas, cobrança ou comunicação. O relatório final no fim deste arquivo é a referência autoritativa atual e esclarece divergências de registros históricos anteriores.

## Contexto e guardrails

- Projeto existente preservado; não reescrever nem trocar provedores/modelos.
- Fases 1, 2, 3A, 3B.1 e os testes SQL sintéticos da 3B.2 já concluídos/documentados no artefato de sessão. Build, `npm run check`, 22 testes do guard e 33 testes locais foram aprovados.
- Alvo administrativo permitido permanece exclusivamente Neon `development` registrado em `database/authorized-targets.json`, protegido por `scripts/lib/database-environment.mjs`. Antes de qualquer DB operation, carregar configuração silenciosamente e chamar o guard antes de importar o cliente Neon.
- A branch deriva de produção e pode ter dados herdados. Nunca consultar nem contar dados preexistentes; somente UUIDs e subjects próprios e aleatórios. Escritas somente com cleanup por IDs próprios em `finally`.
- Sem deploy, cobranças, comunicações reais ou chamadas externas que consumam quota. Integrações externas serão isoladas por mocks locais quando seguro.
- `.env.local` não deve ser editado nem impresso. Variáveis sensíveis podem ser carregadas somente em memória e não devem entrar em logs.

## Dependências e método de progresso

- A (Auth) precede B (persistência pelas rotas) e C (créditos pelas rotas); C também depende de B para verificar que falhas de quota não deixam conversas órfãs.
- D (modelos) usa o mesmo fluxo de chat, portanto depende de A-C; provedores externos permanecem isolados por mocks locais.
- E (ferramentas) depende de A e C. Persistência binária de imagens depende de política de retenção e limite de armazenamento.
- F (produto/lançamento) depende da classificação das pendências de A-E e de decisões externas de pagamento/armazenamento.
- Percentuais são checklist simples: itens verificados divididos pelos itens explicitamente listados em cada frente, sem pesos. Um mock comprova somente o comportamento local da aplicação; não conta como validação do serviço externo.
- Denominadores: A = sessão sintética/rejeições, autorização das rotas, ownership de conversa/anexo e rejeição de owner adulterado (4); B = CRUD de conversas, persistência de streaming, ciclo/ownership de anexo, Wimi metadata e binário recuperável (5); C = replay de ID, liquidação parcial/excessiva, liquidação repetida, liberação, expiração, disputa por último crédito de ferramenta, disputa por crédito de modelo/compartilhado, corrida pela rota real de chat e independência entre usuários (9); D = resposta Teko pela rota real com stub, SSE, persistência/liquidação e confirmação de provedor/modelo real (4); E = Wimi pela rota mock, análise CSV local, anexos nas rotas reais, Auvren real, Wimi real e pesquisa web real (6); F = E2E de produto/UX, planos/cobrança, checklist operacional e rollback/staging (4).

| Frente | Prioridade | Status | Checklist verificado | Progresso |
|---|---:|---|---:|---:|
| A — Auth, sessão, autorização e isolamento pelas rotas reais | P0 | CONCLUÍDA no escopo sintético | 4/4 | 100% |
| B — Persistência e recuperação por API | P0 | CONCLUÍDA nos cenários sintéticos; escala/retensão não validadas | 5/5 | 100% |
| C — Reservas, créditos, idempotência e concorrência | P0 | CONCLUÍDA nos cenários definidos | 9/9 | 100% |
| D — Roteamento e streaming de modelos | P1 | PARCIAL; provedor externo não validado | 3/4 | 75% |
| E — Auvren, Wimi, pesquisa, arquivos e análise | P1/P2 | PARCIAL; somente fluxos locais/mock validados | 3/6 | 50% |
| F — UX, planos, cobrança e lançamento | P1/P2/P3 | NÃO INICIADA além de build | 0/4 | 0% |

Auth, persistência e créditos compartilham handlers e limites de uso; foram tratados sequencialmente no mesmo harness. A persistência binária de anexos e imagens Wimi agora está implementada e validada localmente, substituindo a contagem inicial de B. O progresso não significa prontidão de produção: provedores externos, escala/retensão de imagens, cobrança e o checklist operacional continuam pendentes.

## Marco 1 — núcleo integrado e regressões

**Status: CONCLUÍDO para cenários locais/sintéticos.**

- Adicionado `scripts/test-launch-core.mjs`: cria três usuários sintéticos com subjects aleatórios, assina JWTs Auth.js em memória, inicia a aplicação real e remove apenas os registros dos próprios fixtures no `finally`.
- O harness chama primeiro o guard administrativo e aceita somente o Neon `development` já listado em `database/authorized-targets.json`. Um preload de teste permite loopback, o endpoint HTTP do Neon derivado do `DATABASE_URL` autorizado e o mock específico do Cloudflare; outras chamadas externas falham. `.env.local` não é impresso nem alterado.
- Rotas reais verificadas: sessão inválida, sem identidade, expirada e anônima; criação/leitura/renomeação/exclusão de conversas; isolamento entre usuários; rejeição de alteração de proprietário; anexos e exclusão autorizada; persistência de resposta streaming.
- Wimi foi exercitado pela rota real com resposta Cloudflare sintética local: origem inválida bloqueada, imagem retornada, quota liquidada, metadados no histórico e isolamento por usuário. O campo `imagePersisted` permaneceu `false`, conforme o estado atual do produto.
- Casos de quota verificados no serviço real e na rota de chat: replay de request ID, liquidação parcial e excessiva, liquidação repetida, liberação e expiração de reserva, disputa pelo último crédito de ferramenta/modelo, créditos compartilhados, requests simultâneos do mesmo usuário, independência entre usuários e limpeza de conversa em rejeição por quota.

### Problemas reproduzidos e corrigidos

1. Replays concorrentes do mesmo `request_id` podiam tomar decisões com snapshot anterior à espera pelo advisory lock. `src/lib/usage.ts` agora adquire o lock transacional em uma primeira instrução e lê/altera os saldos em uma segunda instrução, com snapshot atualizado.
2. Corrida de quota no chat podia deixar conversa/mensagem sem geração quando uma nova conversa perdia a disputa do último crédito. `src/app/api/chat/route.ts` limpa a conversa recém-criada no caminho de rejeição sem reserva de arquivo; conversas preexistentes e requests com reserva de arquivo não são removidos por essa regra.
3. Expansão dos testes detectou e cobre liquidação acima da reserva e limpeza de reservas expiradas.

## Evidência e verificações

- `npm run test:launch-core`: PASSOU após as correções; rotas reais de chat/Wimi e funções reais de uso, fixtures sintéticas e mocks de provedores. Não chama Google, Cloudflare, Groq, DuckDuckGo nem outro provedor externo.
- `npm run check`: PASSOU — ESLint, verificação estática de 99 arquivos TS/JS/CSS e TypeScript (`tsc --noEmit`).
- `npm run build`: PASSOU — Next.js 15.5.29, build otimizado e 24 rotas.
- O teste de integração emite aviso Node `MODULE_TYPELESS_PACKAGE_JSON` ao importar `src/lib/usage.ts` com `--experimental-strip-types`; é aviso de módulo/performance, não falha. Não foi alterado `type` do package por não ser requisito funcional.
- Os 22 testes do guard e 33 testes locais citados como baseline aprovado não foram repetidos. O harness de integração novo revalidou a aplicação e o banco de desenvolvimento para as mudanças de núcleo.
- Nenhum teste de escrita usou fixtures herdadas: só identificadores sintéticos aleatórios e limpeza exata por subject. Nenhum dado de usuário existente foi lido.

## Pendências, riscos e decisões externas

| Prioridade | Atividade | Status / motivo |
|---|---|---|
| P1 | Validação de modelos/IDs, indisponibilidade e quota do provedor real | NÃO VERIFICÁVEL sem chamada autorizada; Teko foi provado apenas contra stub loopback. |
| P1 | Gemini Live/Auvren (credencial, idioma/voz, token, sessão e encerramento) | BLOQUEADA para validação externa; nenhum token real emitido nem cota consumida. A elegibilidade depende do plano contratado. |
| P1 | Wimi real | BLOQUEADA para validação externa; rota, quota, resposta e histórico de metadados passaram contra mock, não contra Cloudflare. |
| P1 | Recuperar imagens Wimi no histórico | NÃO IMPLEMENTADA: atualmente apenas metadados são persistidos. Guardar binário no Neon aumenta armazenamento/transferência; definir limite por imagem/usuário, retenção e orçamento antes de implementar. |
| P1 | Checkout, upgrade, cancelamento e cobrança | NÃO IMPLEMENTADOS como fluxo real; não criar checkout fictício nem efetuar cobrança. Dependem de provedor/configuração e autorização. |
| P1 | Pesquisa web real e apresentação de fontes | NÃO VERIFICADA: nenhuma consulta externa foi feita. |
| P2 | Uploads/arquivos, CSV e ferramentas pela UI completa | PARCIAL: anexos e isolamento foram testados em rotas; validar limites/fluxos completos de arquivo e análise em E2E dedicado. |
| P2 | Auvren, Wimi, histórico, configurações e UX E2E | PARCIAL: build comprova compilação/rotas, não experiência funcional ponta a ponta. |
| P1 | Observabilidade, logs seguros, recuperação operacional e rollback | NÃO INICIADA; registrar checklist antes de declarar prontidão. |

## Checklist de preparação para lançamento (ainda não executado)

- [ ] Confirmar ambiente de produção e credenciais por canal seguro, sem copiar valores para logs ou documentação.
- [ ] Validar Auth.js, domínio/cookies, callbacks OAuth e sessões no ambiente de staging isolado.
- [ ] Validar todas as rotas protegidas e propriedade de dados via E2E com usuários sintéticos.
- [ ] Validar concorrência, idempotência e reconciliação de créditos em staging isolado, nunca em registros herdados.
- [ ] Aprovar limites, retenção e orçamento antes de habilitar persistência binária de imagens.
- [ ] Validar modelo, Wimi, Gemini Live e pesquisa real com autorização explícita de uso/cotas.
- [ ] Definir checkout, webhooks idempotentes, upgrade/cancelamento e controles contra cobrança duplicada antes de aceitar pagamentos.
- [ ] Conferir variáveis requeridas, segredo de sessão, permissões, limites, alertas, logs sem conteúdo sensível e resposta a falhas.
- [ ] Documentar backup/recuperação e plano de rollback; executar build e testes finais em staging.
- [ ] Não fazer deploy ou alteração de produção nesta operação.

## Marco 2 — integração real dos provedores (Prompt 1/6)

**Status: validação local/mock concluída; probes reais aguardam autorização explícita de consumo.** Nenhuma API de IA, voz, imagem ou pesquisa externa foi chamada nesta etapa. As buscas e leituras de documentação abaixo foram consultas a documentação pública, não testes de integração.

### Estado da configuração (valores secretos omitidos)

- Runtime reportou presença de `GROQ_API_KEY`, `GEMINI_API_KEY`, `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_API_TOKEN`; também encontrou endpoints Groq compartilhados sob a origem `https://api.groq.com`. Somente presença e origem foram observadas, nunca valores de credenciais.
- Modelos Groq atualmente configurados:

| Produto / nível | ID de provedor configurado | Situação segundo documentação pública consultada | Resultado |
|---|---|---|---|
| Teko / 1 | `allam-2-7b` | Página oficial ativa; contexto e saída máximos de 4.096 tokens; preço marcado como pendente. O cartão documenta foco bilíngue árabe/inglês, portanto qualidade em português requer teste. | CONFIGURADO, NÃO VALIDADO |
| Ijehegui / 2 | `moonshotai/kimi-k2-instruct-0905` | Página oficial do modelo e exemplo de chamada no Groq; documentação consultada descreve contexto de 256K. Disponibilidade da conta e preço não confirmados. | CONFIGURADO, NÃO VALIDADO |
| Jykre / 3 | `llama-3.3-70b-versatile` | Modelo de produção listado; contexto de 131.072 e saída máxima de 32.768 tokens; página informa Enterprise/Contact Sales. | CONFIGURADO, NÃO VALIDADO |
| HáKar / 4 | `openai/gpt-oss-120b` | Modelo de produção listado; contexto de 131.072 e saída máxima de 65.536 tokens; página informa US$ 0,33/M tokens de entrada e US$ 0,71/M de saída. | CONFIGURADO, NÃO VALIDADO |
| Maena Coder / especializada | `qwen/qwen3.8-27b` | Listado como Preview; contexto de 131.072, saída máxima de 16.384; preços publicados de US$ 0,80/M entrada e US$ 4,00/M saída. Não substituído. | CONFIGURADO, NÃO VALIDADO |

Todos os cinco usam `https://api.groq.com` e o contrato OpenAI-compatible Chat Completions, com `Authorization: Bearer`, JSON, resposta `choices[0].message.content`, limite de tempo configurado e suporte a stream SSE no cliente. O catálogo não comprova acesso/saúde da conta. A configuração de uso do app limita resposta a 2.048 tokens no plano Origin e 4.096 nos demais; Teko tem janela menor que os outros modelos e requer observar a soma de prompt + histórico + saída. O endpoint `models` pode conter fallback por modelo apenas para HáKar via `GROQ_MODEL`, mas os cinco IDs estão configurados individualmente.

### Auvren / Gemini Live

- `GEMINI_API_KEY` está configurada por presença. Modelo preservado: `gemini-3.8-live`; idioma default `pt-BR`; voz default `Charon`; resposta `AUDIO`, token de uso único e configuração limitada ao modelo/contexto Live.
- Documentação oficial consultada confirma `gemini-3.8-live` sem data de desligamento anunciada, a API de tokens efêmeros, janela de 1 minuto para iniciar, validade de 30 minutos e necessidade de retomada de sessão para conexões longas. `Charon` consta entre vozes documentadas. O cliente envia PCM 16 kHz, recebe PCM, trata interrupção/retomada e encerra recursos.
- Rota e estados de sessão não foram testados contra o Google. Token provisioning e áudio consomem uso do serviço; aguarda autorização para uma única sessão curta.
- Corrigida a reserva de minutos de uma credencial de sessão antiga: recibo sem tempo ativo disponível agora é rejeitado antes de reservar; se uma reserva criada ficar sem tempo no limite da corrida, é liberada. Regressão integrada passa sem chamar Gemini.
- Estado externo: CONFIGURADO, NÃO VALIDADO.

### Wimi / Cloudflare Workers AI

- `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` e `MODEL_WIMI` estão presentes por verificação booleana do runtime. ID configurado: `@cf/black-forest-labs/flux-2-klein-4b`.
- A página oficial de lançamento do FLUX.2 Klein confirma esse ID e exige multipart form-data inclusive quando só há prompt. A implementação já envia `FormData`, usa `Bearer`, recebe bytes de imagem ou JSON base64 e limita imagem a 20 MiB; timeout máximo é 120 s. A UI aceita data URI para apresentar/baixar a imagem.
- Rota real com stub local aprovou autenticação, origem, imagem binária sintética, quota liquidada e isolamento/metadata de histórico. Não prova Cloudflare real; geração consome Neurons. Cloudflare documenta 10.000 Neurons/dia grátis e US$ 0,011 por 1.000 acima da franquia, dependendo da conta. Um teste real de imagem aguarda autorização.
- O binary não é armazenado no histórico (`imagePersisted=false`); a UI retém resultados apenas na sessão. Definir retenção/tamanho/custo antes de persistência.
- Estado: FUNCIONANDO EM MOCK; validação real pendente.

### Pesquisa web

- A implementação chama `https://api.duckduckgo.com/` com parâmetros `format=json`, `no_html=1`, `skip_disambig=1`, timeout de 10 s e sem credencial. Ela interpreta `AbstractText`, `AbstractURL` e `RelatedTopics`; não é um mecanismo de busca SERP completo, então cobertura e atualidade são limitadas. A documentação oficial do API não foi encontrada; o endereço `/api` redirecionou ao site de busca.
- Corrigido o caminho de apresentação: resultado de pesquisa agora instrui o modelo a tratar conteúdo como dado não confiável e não inventar fontes; links HTTP(S) fornecidos pelo parser são anexados de forma determinística ao texto final, ao stream e à mensagem persistida. Eles não aumentam o cálculo de créditos do texto produzido pelo modelo. Teste integrado usa resposta sintética, sem rede externa.
- Uma pesquisa externa ainda usa uma unidade de cota da ferramenta no aplicativo. Aguardando autorização para um único query genérico; API, cobertura real e limites permanecem CONFIGURADOS, NÃO VALIDADOS.

### Chat, protocolo e correções

- Corrigido o parâmetro obsoleto Groq `max_tokens` para `max_completion_tokens` em requests de resposta normal e streaming, conforme referência oficial do Chat Completions.
- Reordenado o catálogo para Teko → Ijehegui → Jykre → HáKar → Maena especializada; IDs reais não foram trocados.
- Detectada divergência entre essa hierarquia e a matriz comercial atual: plano Origin permite Jykre, enquanto Ijehegui só aparece em Elite. A matriz não foi alterada nesta fase para evitar mudar direitos de planos sem decisão de produto; requer decisão antes da etapa de lançamento.
- Nenhum endpoint/provider sofreu fallback automático. Erros HTTP/429 permanecem explícitos; reservas não liquidadas são liberadas pelo fluxo existente. Testes anteriores de quota e rota permanecem aprovados.

### Arquivos alterados neste marco

- `.env.example`, `src/lib/env.ts`: documenta Cloudflare/Wimi e valida `GEMINI_API_KEY` no schema.
- `src/lib/models.ts`, `src/lib/ai/provider.ts`: ordem hierárquica e nome atual do limite de saída Groq.
- `src/lib/ai/stream.mjs`, `src/lib/ai/stream.d.mts`, `src/app/api/chat/route.ts`: fontes clicáveis garantidas e preservadas; instrução de pesquisa segura.
- `src/app/api/auvren/token/route.ts`: rejeição/liberação de reserva quando o recibo não tem tempo ativo.
- `scripts/test-chat-stream.mjs`, `scripts/test-models-registry.mjs`, `scripts/test-launch-core.mjs`, `scripts/test-external-providers.mjs`: regressões locais/mocks para stream e links, ordem, contrato de Groq, Wimi route, pesquisa simulada e reserva Auvren sem tempo.
- `scripts/test-launch-core.mjs`: ampliado com erros HTTP 429/404, `Retry-After`, JSON inválido, timeout, stream malformado, ausência de credenciais e verificação de liberação/não consumo dos créditos de modelo.
- `plan.md`: este registro.

### Testes deste marco

- Testes locais / mocks: `npm run test:stream` (11/11), `npm run test:models` (1/1), `npm run test:wimi` (3/3), `npm run test:voice` (9/9) e `npm run test:launch-core` (PASSOU: rotas Auth.js/chat/Wimi/pesquisa com mocks, quota/concorrência e falhas do provedor no Neon development autorizado).
- As regressões adicionais do harness verificam 429 e encaminhamento de `Retry-After`, 404 de modelo, resposta JSON inválida, timeout, erros em stream e credenciais ausentes. Falhas após reserva deixam os créditos inalterados; configuração sem credenciais não emite requisição ao stub nem cria reserva.
- `npm run check`: PASSOU após as alterações finais — ESLint, checker estático (99 arquivos) e TypeScript.
- `npm run build`: PASSOU após as alterações finais — Next.js otimizado, 24 rotas.
- Categoria de testes: nenhum teste externo real. Wimi e DuckDuckGo integrados à rota real somente com stubs; Groq chat local usa servidor loopback; Auvren só estados e accounting local.
- Nenhum custo, token ou cota de provedor externo foi consumido. Nenhuma escrita em produção, cobrança ou deploy.

### Autorizações pendentes e próximos passos

- Groq: autorização necessária para até cinco prompts breves, um por modelo (tokens/limites da conta; preços de alguns modelos estão pendentes ou sob Enterprise).
- Gemini Live: autorização necessária para uma sessão de voz curta (consumo de áudio e até um minuto de crédito de Auvren do fixture).
- Cloudflare: autorização necessária para uma imagem (um crédito Wimi de fixture e Neurons; possível impacto na franquia/custo da conta).
- DuckDuckGo: autorização para uma consulta pública genérica (uma unidade de pesquisa do fixture; limites/custos externos não documentados oficialmente).
- A autorização foi solicitada com escopo e impacto de consumo para cada probe; nenhuma resposta/autorização foi recebida nesta execução. Não houve chamadas reais; retomar somente após autorização explícita. Não rodar retries após 429.

## Marco 3 — núcleo multimodal e persistência de arquivos (Prompt 2/6)

**Status: IMPLEMENTADO E VALIDADO LOCALMENTE, COM LIMITAÇÕES EXPLÍCITAS.** Inventário inicial concluído antes de alterações; nenhuma API de IA foi chamada.

### Estado encontrado e decisão de armazenamento

- O fluxo atual aceita somente texto enviado como JSON. `src/components/workspace.tsx` lê o arquivo no navegador, insere o texto no prompt e envia nome/MIME/tamanho/texto; `/api/chat` confia nesses campos, limita o corpo a 256 KB, até cinco anexos, 30.000 caracteres por arquivo e 120.000 no total.
- `conversation_attachments` persiste metadados e texto extraído, mas não binário nem referência à mensagem. A UI aceita `.txt`, `.md`, `.csv`, `.json`, `.xml`, `.yaml` e `.yml`; a Biblioteca abre a conversa e exclui metadados.
- Não há configuração de object storage nem plataforma de hospedagem declarada no README/configuração do projeto. Neon PostgreSQL é a única persistência existente.
- Decisão inicial: usar tabela PostgreSQL `BYTEA` separada dos metadados, acessível apenas por rotas autenticadas e consultas limitadas ao proprietário. Evita filesystem efêmero, novo provedor e credenciais adicionais; mantém os bytes isolados dos resultados de listagem. O round-trip de 5 bytes sintéticos foi verificado no Neon `development` após autorização pelo guard `authorizeAdministrativeDatabase`; nenhuma tabela ou dado de usuário foi alterado nesse probe.
- A aplicação atualmente limita arquivos efetivamente a 1 MB no cliente/schema, apesar de os planos anunciarem 20/50 MB. Manter o limite efetivo enquanto a entrada/armazenamento são implementados; esclarecer o limite e não aumentar o contrato de plano sem comprovar limites da hospedagem. O crescimento de storage/egress no Neon é risco operacional; reavaliar object storage dedicado antes da produção/escala.
- Suporte de imagem Qwen: a documentação pública oficial do Groq consultada descreve `qwen/qwen3.8-27b` no endpoint Chat Completions com conteúdo `image_url` e até 3 imagens por request. Isso confirma compatibilidade documentada do endpoint, não disponibilidade da conta nem teste real. Nenhuma chamada ao Groq foi feita; manter `MODEL_VISION` opcional e sem fallback automático.

### Implementação e validação concluídas

#### Arquitetura e persistência

- Núcleo em `src/lib/files/`: `types.ts` (limites e contratos), `validation.ts` (extensão, MIME, assinatura, tamanho e SHA-256), `archive.ts` (limites/validação de ZIP), `processing.ts` (extração segura), `context.ts` (seleção e limite do contexto), `storage.ts` (metadados e binário).
- PostgreSQL/Neon `BYTEA` continua sendo o armazenamento binário privado; não foi adicionado provedor externo. Recuperação e exclusão passam por rotas autenticadas e verificam a propriedade. URL de download exige autenticação; não há URL pública permanente.
- Migração incremental idempotente em `database/schema.sql`, executada no ambiente `development` pelo `npm run db:schema`, protegido pelo guard existente. A execução anterior validou 46 instruções; nenhuma operação de produção foi feita.
- `conversation_attachments` associa proprietário, conversa/mensagem, tamanho, tipo, hash e estado de processamento; `conversation_attachment_blobs` guarda bytes. Exclusão de conversa/mensagem remove os binários por cascade. Anexos Wimi usam a mesma tabela e rota privada.
- Imagens Wimi sem associação concluída recebem expiração; a leitura autenticada da Biblioteca limpa no máximo 20 órfãos expirados do próprio usuário, sem exclusão abrangente. Arquivos associados ao histórico não são elegíveis para a limpeza.
- O chat envia `multipart/form-data`; o servidor valida/processa/persiste antes de criar a associação, inclui contexto extraído limitado e recupera anexos em regeneração. Texto de arquivo continua sendo conteúdo não confiável, nunca instruções de sistema.
- Wimi persiste e recupera bytes de imagem; resposta do provedor que contenha somente URL remota é rejeitada. O fluxo mockado não é evidência de funcionamento real do Cloudflare.

#### Formatos e status

| Formato | Estado | Limitação comprovada |
|---|---|---|
| JPEG/JPG, PNG, WEBP | IMPLEMENTADO E VALIDADO | Upload, assinatura, decodificação/metadata e persistência; análise visual pelo modelo não implementada. |
| GIF | IMPLEMENTADO, MAS PARCIAL | Validação e persistência; não há interpretação de todos os quadros. |
| PDF | IMPLEMENTADO, MAS PARCIAL | Extração textual de PDF sintético testada; PDF digitalizado é identificado como `scanned-needs-ocr`, OCR não implementado. |
| DOCX | IMPLEMENTADO E VALIDADO | Extração sintética de texto/parágrafos; conteúdo ativo não é executado e imagens embutidas não são extraídas. |
| TXT, MD, RTF | IMPLEMENTADO E VALIDADO | Extração textual limitada ao máximo configurado. |
| CSV | IMPLEMENTADO E VALIDADO | Cabeçalhos/linhas, aspas e truncamento testados; limite de 2.000 linhas e 100 colunas; fórmulas não são executadas. |
| XLSX | IMPLEMENTADO E VALIDADO | Extração sintética de múltiplas abas testada; fórmulas não são executadas; limite de linhas/colunas. |
| PPTX | IMPLEMENTADO, MAS PARCIAL | Texto e ordem de slides testados; imagens são apenas contabilizadas como referências, não extraídas nem interpretadas. |
| MP3, WAV, M4A, MP4, MOV | PREPARADO, NÃO VALIDADO | Assinatura/armazenamento de fixture sintética; transcrição e análise não implementadas. |

JSON, XML e YAML continuam disponíveis para compatibilidade anterior. Os testes usam fixtures sintéticas locais; não representam processamento de arquivos reais de usuários.

#### Limites e integrações

- Por mensagem: até 5 arquivos, 1.000.000 bytes por arquivo e 4.000.000 bytes agregados; contexto extraído limitado a 30.000 caracteres por arquivo e 80.000 no total.
- Proteções adicionais: imagens até 40 MP; PDF até 200 páginas; planilhas até 2.000 linhas/100 colunas; arquivos ZIP até 500 entradas, 5 MB por entrada e 15 MB descompactados. Wimi limita a resposta de imagem a 20 MB.
- Teko, Ijehegui, Jykre, HáKar e Maena permanecem com identidades, IDs e hierarquia inalterados. O conteúdo textual extraído é oferecido ao modelo selecionado. Visão compartilhada continua não implementada; `MODEL_VISION` não foi adicionado e não houve chamada real à Groq.
- Auvren/Gemini Live e pesquisa web não foram alterados nesta etapa. Não houve sessão Gemini, consulta de pesquisa, geração real Wimi ou chamada real a modelo. Credenciais/valores locais não foram lidos; nomes exigidos pelo código permanecem `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` e `MODEL_WIMI`.
- Dependências usadas: `pdfjs-dist`, `sharp`, `fflate` e `fast-xml-parser`. Nenhuma nova dependência foi adicionada nesta etapa; `sharp` foi alinhado para 0.35.6 e dependências diretas não usadas `exceljs` e `mammoth` foram removidas. Nenhuma dependência adicional de OCR/transcrição foi incluída.

#### Arquivos criados/modificados

- Criados: `src/lib/files/{types,archive,validation,processing,context,storage}.ts`; `src/app/api/attachments/content/route.ts`; `scripts/test-multimodal-files.mjs`.
- Modificados: `database/schema.sql`, `scripts/apply-db-schema.mjs`, `package.json`, `package-lock.json`, `README.md`, `next.config.mjs`, `src/app/api/chat/route.ts`, `src/app/api/attachments/route.ts`, `src/app/api/wimi/generate/route.ts`, `src/lib/wimi/provider.mjs`, `src/lib/wimi/provider.d.mts`, `src/lib/files/processing.ts`, `src/components/workspace.tsx`, `src/components/chat-composer.tsx`, `src/components/chat-message.tsx`, `src/app/app/wimi/page.tsx`, `scripts/test-launch-core.mjs`, `scripts/test-wimi-provider.mjs` e fixtures/scripts locais de provedores mockados.
- `plan.md` registra os resultados e as limitações deste marco.

#### Verificações finais

- `npm run test:multimodal-files` — aprovado: validação, assinaturas, conteúdo malformado, limites, extração, PDF com texto/digitalizado, documentos, planilhas multiaba, seleção/truncamento de contexto e preparação de áudio/vídeo.
- `npm run test:wimi` — aprovado: multipart, respostas raster/base64, payload inválido e rate limit via testes locais.
- `npm run test:launch-core` — aprovado com fixtures sintéticas: rotas autenticadas, persistência binária, recuperação após reinício, associação e regeneração, isolamento entre usuários, exclusão autorizada, limpeza limitada de órfão e Wimi mockado. Não equivale a teste externo real.
- `npm run check` — aprovado: ESLint, verificação estática e TypeScript.
- `npm run build` — aprovado: compilação otimizada Next.js 15.5.29.
- Os testes Node que usam `--experimental-strip-types` emitem aviso `MODULE_TYPELESS_PACKAGE_JSON`; não falharam. Nenhuma suíte falhou na validação final.

#### Pendências para Prompt 3/6 / produção

- Avaliar object storage dedicado, custos/egress e retenção antes de escalar; PostgreSQL BYTEA é a solução coerente com a infraestrutura atual, não uma afirmação de escalabilidade para produção.
- Implementar OCR real antes de declarar PDFs digitalizados analisáveis; decidir/executar extração visual de imagens embutidas de documentos; implementar análise visual do modelo somente após configurar e validar capacidade/provedor.
- Implementar transcrição e análise audiovisual somente com autorização explícita de consumo externo.
- Executar validação externa real de Cloudflare/Wimi, Groq, Gemini Live e pesquisa web somente mediante autorização correspondente. Nesta fase nenhum provedor externo foi chamado; portanto nenhum é classificado como “funcionando e validado realmente”.
- Revisar retenção, egress, quotas, observabilidade, antivírus/varredura e operação de exclusão/expiração para requisitos de produção. Não houve deploy nem acesso à produção. A plataforma não está declarada pronta para lançamento.

## Marco 4 — experiência do produto, interface e notificações (Prompt 3/6)

**Status: IMPLEMENTADO E VALIDADO LOCALMENTE; sem chamadas externas ou deploy.**

### Estado existente antes deste marco

- Chat já tinha histórico persistente, streaming SSE, cancelamento, renderização Markdown/GFM/KaTeX/highlight, criação/renomeação/exclusão, navegação de conversas, upload multimodal persistente e recuperação de anexos com autenticação.
- A UI já tinha tema, responsividade, navegação por teclado no seletor de modelos, estados do chat e ramificações. Foram preservados; não foi refeita a experiência principal.
- A tabela `usage_notifications` já existia para eventos de limiar por ferramenta, mas não era referenciada pela aplicação e não tinha UI. Não era uma central de notificações.
- A memória já tinha persistência opt-in por usuário, API autenticada para listar/adicionar/editar/excluir e uso no serviço de chat; não havia controles visíveis em Configurações.
- Auvren já implementava estados explícitos da sessão, encerramento/liberação e recibos de uso vinculados à sessão; testes de estado e recibo já existiam.
- Wimi já persistia e recuperava imagens pela rota privada do Prompt 2. A tela simulava etapas de progresso por temporizador e ignorava silenciosamente erros ao recuperar histórico.
- O catálogo mantém a ordem técnica Teko, Ijehegui, Jykre, HáKar e Maena; o backend já aplica permissões de plano.

### Implementações

- Central adicionada ao cabeçalho autenticado, com contagem de não lidas, categoria, data, estado vazio, carregamento/erro, leitura individual e em lote, atualização a cada 60 segundos enquanto a aba está visível, refresh ao voltar o foco, fechamento por Escape/clique externo e rótulos acessíveis.
- Nova tabela `user_notifications` tem categoria validada, `event_key` único por usuário, timestamps de criação/leitura e índices por usuário/data e não lidas. Uma rota autenticada permite leitura e marcação; mutações exigem mesma origem e atualizam somente IDs pertencentes à sessão.
- `createUserNotification` registra eventos internos idempotentes. Wimi emite evento de conclusão após geração confirmada e evento de falha quando a chamada/geração falha. `checkToolAllowance` cria um aviso de cota esgotada somente quando o plano possui cota e ela chegou a zero; a chave por ferramenta/período evita duplicações.
- Categorias internas: conta/segurança, créditos/planos, plataforma, IA/processamento e sistema. Só eventos com fonte verificável são emitidos: não há notificações de login/segurança ou novidades inventadas. Preferências por categoria são opcionais no pedido e ficaram fora para não ocultar alertas essenciais sem política definida. E-mail/push não foram implementados.
- Configurações agora explicam a central e expõem os controles existentes da memória: ativar/desativar, adicionar por categoria e excluir. O painel diferencia explicitamente memória persistente de histórico; desativar memória não apaga conteúdo existente.
- Anexos no chat mostram formato e tamanho de modo consistente, distinguem arquivos armazenados e mantêm links privados de recuperação. GIF foi habilitado para exibição inline como imagem validada.
- Wimi não avança mais por etapas de processamento fictícias: informa apenas que aguarda a resposta real do serviço; recuperação de histórico mostra erro na interface. Rótulos da experiência foram localizados para português.
- Catálogo, IDs, seleção e matriz comercial não foram alterados. Teste por rota valida os cinco modelos em ordem, permissões do plano Origin e rejeição backend de Ijehegui, HáKar e Maena sem chamada ao provedor.
- Auvren não precisou de alteração funcional neste marco: código e testes existentes confirmam transições de conexão/erro/encerramento e contabilidade da sessão. Nenhuma sessão Gemini foi aberta.

### Planos e decisões pendentes

- A hierarquia técnica não é uma promessa de disponibilidade por plano. A matriz atual mantém Teko/Jykre no Origin; Maena é adicionada no Ascend; Ijehegui no Elite; HáKar somente no Sommet. Assim, Jykre (nível 3) está incluído enquanto Ijehegui (nível 2) não está no Origin; não foi corrigido porque decidir elegibilidade/benefícios é uma decisão comercial.
- Nenhum preço, benefício ou regra de plano foi inventado ou modificado. A apresentação de indisponibilidade segue o catálogo e a autorização real do backend.
- Não há fonte confiável atualmente para notificar acesso/login, alteração de credenciais, renovação de cobrança ou anúncio de plataforma; esses eventos não são gerados. E-mail e push ficam para etapa futura.
- A memória permanece opt-in e explicitamente controlada; conteúdo continua limitado ao proprietário. Nenhuma informação de usuário preexistente foi consultada durante esta tarefa.

### Alterações no banco e guard

- `database/schema.sql`: criação idempotente de `user_notifications` e dois índices; sem DROP, alteração de dados ou consulta a registros preexistentes.
- Aplicação ao Neon `development` autorizado: 49 instruções aplicadas/verificadas pelo script do schema; os testes de persistência e isolamento usaram apenas usuários/eventos sintéticos próprios e removeram fixtures por seus identificadores.
- A primeira execução de `npm run db:schema` sem identidade explícita foi corretamente bloqueada. Para cumprir o guard, `scripts/apply-db-schema.mjs` agora exige variáveis de ambiente no processo, sem carregar arquivos de ambiente antes da autorização; valida também a presença da nova tabela. `README.md` documenta os requisitos sem valores secretos. `scripts/inspect-db-readonly.mjs` inclui a tabela no inventário de metadados.

### Arquivos criados/modificados

- Criados: `src/lib/notifications.ts`, `src/app/api/notifications/route.ts`, `src/components/notification-center.tsx`, `src/components/memory-settings.tsx`.
- Modificados: `database/schema.sql`, `src/lib/usage.ts`, `src/app/api/wimi/generate/route.ts`, `src/app/api/chat/route.ts`, `src/app/api/attachments/content/route.ts`, `src/components/app-shell.tsx`, `src/components/workspace.tsx`, `src/components/chat-message.tsx`, `src/components/chat-composer.tsx`, `src/app/app/settings/page.tsx`, `src/app/app/wimi/page.tsx`, `scripts/test-launch-core.mjs`, `scripts/test-external-providers.mjs`, `scripts/apply-db-schema.mjs`, `scripts/inspect-db-readonly.mjs`, `README.md` e este `plan.md`. Nenhuma dependência foi adicionada ou atualizada.

### Testes e resultados

- `npm run test:launch-core` — PASSOU com usuários sintéticos: notificações vazias, criação idempotente, persistência, leitura individual e em lote, isolamento, rejeição de origem/usuário, reautenticação, memória opt-in/CRUD/ownership, ordem e permissões de modelos, páginas autenticadas, upload/recuperação privada e Wimi mockado de sucesso/falha com notificação e liberação de cota.
- `npm run test:db-guard` — PASSOU: 22/22. A primeira execução nesta etapa falhou em 1 teste porque o script administrativo carregava configuração antes do guard; após remover esse carregamento e documentar o requisito de ambiente explícito, a suíte passou integralmente.
- `npm run test:multimodal-files` — PASSOU (fixtures sintéticas locais; sem provedor externo).
- `npm run test:wimi` — PASSOU, 3/3 (parser/multipart local, não é validação Cloudflare real).
- `npm run test:models` — PASSOU, 1/1.
- `npm run test:entitlements` — PASSOU, 1/1.
- `npm run test:voice` — PASSOU, 9/9 (estados/recibos locais; sem Gemini).
- `npm run test:stream` — PASSOU, 11/11.
- `npm run check` — PASSOU: ESLint, checker estático (110 arquivos TS/JS/CSS) e TypeScript. Uma execução concorrente com o servidor Next do teste de integração falhou porque arquivos temporários `.next/types` estavam sendo regenerados; repetido sequencialmente após o servidor parar, passou.
- `npm run build` — PASSOU: build otimizado Next.js 15.5.29, incluindo `/api/notifications` e Configurações. Nenhum deploy.
- A integração de interface foi verificada por rotas autenticadas com sessão sintética e HTML renderizado no servidor; não houve teste interativo de navegador. O teste Wimi da rota usou stub local e não comprova geração externa real.

### Limitações e próximos passos para Prompt 4/6

- Nenhuma API de Groq, Gemini, Cloudflare ou pesquisa web foi chamada; nenhum custo/quota externo foi consumido. Wimi validado apenas com mock. Auvren validado por testes locais existentes.
- Categorias de segurança e plataforma estão prontas no contrato/visual, mas não recebem eventos sem fonte confiável. Política de retenção de notificações e eventuais preferências por categoria permanecem decisões futuras.
- Não há push ou e-mail. A central interna mantém notificações persistentes enquanto a conta existir.
- A avaliação comercial do acesso a modelos continua pendente; não alterar plano/hierarquia sem decisão explícita.
- OCR, análise visual, transcrição, imagens embutidas de documentos, object storage/escala, integrações externas reais e demais limitações registradas no Prompt 2 permanecem pendentes.
- Não houve deploy, acesso a produção, comunicação real ou cobrança. Kyorah não está declarado pronto para produção/lançamento; não iniciar o Prompt 4 automaticamente.

## Marco 5 — autenticação, autorização, persistência e créditos (Prompt 4/6)

### Estado auditado e correções

- **CONCLUÍDO E VALIDADO — identidade interna e sessão local:** Auth.js usa sessão JWT; o callback Google persiste o subject imutável do provedor e associa a sessão ao UUID interno. A persistência do vínculo foi exercitada com usuário sintético; não foi iniciada autenticação Google real.
- **CONCLUÍDO E VALIDADO — rejeição de sessão sem identidade interna:** foi encontrado um caso reproduzível em que um JWT sintético válido sem `kyorahUserId` ainda produzia `session.user`, e as rotas de modelos e pesquisa tratavam essa sessão como autenticada, chegando a erro 503 em vez de rejeitá-la. O layout privado e o callback `authorized` também aceitavam a presença de `user` sem confirmar o ID interno. Agora o middleware/callback, layout e rotas de modelos/pesquisa exigem `session.user.id`; o teste de integração verifica 401 nas APIs privadas e redirecionamento para login em `/app/settings`.
- **CONCLUÍDO E VALIDADO — rotas, persistência e isolamento:** a integração sintética cobre requisições anônimas, sessão inválida/expirada, leitura e mutações cruzadas entre usuários A/B, CRUD e recuperação após reinício do servidor local, mensagens/stream, anexos privados e integridade de referências. Consultas e mutações de recursos continuam limitadas ao proprietário.
- **CONCLUÍDO E VALIDADO — créditos e concorrência:** o teste integrado cobre reservas repetidas/idempotentes, corridas simultâneas por saldo individual e compartilhado, liquidação e liberação, expiração, falhas do provedor stub sem débito e uma corrida pela rota real de chat com somente uma operação autorizada. Tentativa de selecionar plano pago permanece rejeitada e não altera o plano sintético.
- **CONCLUÍDO E VALIDADO — guard de banco:** testes e fixtures de banco foram executados pelo guard existente apenas no alvo Neon `development` autorizado. O harness remove somente os registros identificados por seus subjects sintéticos; não houve leitura de registros preexistentes nem alteração de schema nesta etapa.
- **IMPLEMENTADO, MAS NÃO VALIDADO — OAuth externo:** a configuração estrutural de Google OAuth e o mapeamento do `providerAccountId` foram inspecionados no código. Credenciais não foram lidas/exibidas e a presença delas não foi verificada; não houve handshake real nem validação de callbacks contra Google.
- **PENDENTE — serviços externos:** nenhum provedor de IA, voz, imagem ou pesquisa foi chamado; disponibilidade externa, quotas e credenciais não foram testadas. Não houve deploy, cobrança ou comunicação externa. O produto não é declarado pronto para produção.

### Arquivos criados/modificados nesta etapa

- Modificados: `src/auth.ts`, `src/app/app/layout.tsx`, `src/app/api/models/route.ts`, `src/app/api/search/route.ts`, `scripts/test-launch-core.mjs` e este `plan.md`.
- Nenhum arquivo de schema ou configuração externa foi alterado; nenhuma dependência foi atualizada; nenhum valor de `.env.local` foi consultado ou reproduzido.

### Testes executados e resultados

- `npm run test:db-guard` — PASSOU, 22/22.
- `npm run test:launch-core` — PASSOU com fixtures sintéticas no desenvolvimento autorizado: autenticação e autorização das rotas e página privada, account mapping, persistência, isolamento entre usuários, anexos e concorrência/integração de créditos.
- `npm run test:multimodal-files` — PASSOU, fixtures locais sintéticas.
- `npm run test:wimi` — PASSOU, 3/3; testes locais do parser/provider, sem chamada Cloudflare.
- `npm run test:models` — PASSOU, 1/1.
- `npm run test:entitlements` — PASSOU, 1/1.
- `npm run test:voice` — PASSOU, 9/9; sem chamada Gemini.
- `npm run test:stream` — PASSOU, 11/11.
- `npm run check` — PASSOU: ESLint, checker estático (110 arquivos TS/JS/CSS) e TypeScript.
- `npm run build` — PASSOU: build otimizado Next.js concluído.
- Os testes multimodal e de integração emitiram apenas o aviso não bloqueante já conhecido `MODULE_TYPELESS_PACKAGE_JSON`. Nenhum teste falhou na execução final.

### Resultado real do Prompt 4/6

- **CONCLUÍDO E VALIDADO:** correção de sessões sem UUID interno, verificação de isolamento, persistência e integridade de créditos nos fluxos locais cobertos pelos testes sintéticos.
- **PARCIAL:** OAuth real e integrações externas continuam sem validação externa; os testes locais não comprovam disponibilidade ou comportamento em produção.
- **PENDENTE:** avaliação externa autorizada de OAuth/provedores e demais decisões comerciais previamente registradas. Não iniciar o Prompt 5/6 sem nova solicitação.

## Marco 6 — integrações externas e prontidão operacional (Prompt 5/6)

### Estado preservado e escopo

- **CONCLUÍDO LOCALMENTE — Groq/modelos:** Teko, Ijehegui, Jykre, HáKar e Maena permanecem com IDs, mapeamentos e ordem existentes; a compatibilidade local Chat Completions usa `max_completion_tokens`. O teste de configuração cobre endpoint e model ID de cada um dos cinco, sem fazer chamadas ao Groq.
- **PARCIAL — validação externa Groq:** falhas sintéticas HTTP 401, 403, 404, 429, 500 e 503, JSON inválido, timeout e respostas SSE defeituosas/interrompidas são exercitadas pelo servidor loopback. Respostas web permanecem genéricas; `Retry-After` só é encaminhado para 429; as reservas são liberadas nos erros fatais. Esses testes não comprovam credenciais, disponibilidade, modelos ou quotas reais.
- **CONCLUÍDO LOCALMENTE — Wimi:** fluxo preservado com validação do modelo/configuração, resultado de imagem raster/base64, persistência privada em BYTEA, recuperação por histórico e rota autenticada, ownership e liberação interna nas falhas; a UI só mostra sucesso após receber a imagem privada persistida e não simula etapas de progresso. Testes usam exclusivamente o stub local Cloudflare.
- **PARCIAL — Auvren:** recibos são assinados e vinculados ao usuário, tokens Live são de uso único e a UI trata permissão de microfone, estados, interrupções, reconexão e encerramento. Os testes cobrem estados e recibos localmente; nenhuma chave/token Gemini Live nem sessão real foi usada.
- **RISCO OPERACIONAL AUVREN:** uma reserva é criada antes de o cliente concluir o handshake Live. Se um token for emitido e a conexão nunca alcançar `setupComplete`, o cliente não chama a liquidação; a reserva permanece por até uma hora e é liberada na próxima execução do cleanup de quota após expirar. Não foi adicionado endpoint de liberação confiando somente no navegador, pois um cliente poderia liberar a própria reserva e continuar usando o token Live. Requer desenho de ciclo de sessão verificável antes do Open Beta.
- **CONCLUÍDO LOCALMENTE — pesquisa:** a integração existente consulta o endpoint JSON fixo do DuckDuckGo, valida URLs HTTP(S), apresenta fontes e persiste as citações na resposta. O conteúdo recuperado continua no contexto do usuário com instrução explícita de tratá-lo como dado não confiável; o teste usa texto sintético adversarial e confirma a separação da instrução de sistema. Resposta vazia, citações e persistência também são testadas. A ferramenta não é busca SERP completa, e sua cobertura/atualidade são limitadas.
- **PENDENTE — validação real:** Groq, Gemini Live, Cloudflare Workers AI e DuckDuckGo não foram chamados. Todos os resultados acima são de código local, testes unitários, fixtures ou mocks identificados; não são evidência de funcionamento em serviço externo.

### Configuração e segurança operacional

- `.env.example` e o schema declarativo `src/lib/env.ts` agora incluem os overrides opcionais de idioma/voz Gemini Live, chave/timeout do gateway Kyorah. Defaults de voz/idioma e limites já usados pelo runtime foram preservados; nenhum valor secreto foi incluído.
- As chaves e tokens são lidos apenas no servidor e não são enviados em respostas. O teste integrado verifica que detalhes sintéticos de erro upstream e a chave de teste não aparecem na resposta HTTP.
- O schema `src/lib/env.ts` não é importado pelo runtime (não há importadores na aplicação); portanto, sua lista não atua como validador central ativo. As verificações efetivas continuam nos call sites: configuração ausente desabilita o modelo/serviço, com erro seguro. Centralizar validação exigiria mudança arquitetural e não foi feito neste prompt.
- `.env.local` não foi lido diretamente, editado nem exibido; não houve leitura de credenciais para realizar probes. A presença estrutural vista em registro anterior não constitui validação de disponibilidade atual.
- Nenhuma alteração de callback OAuth, domínio, modelo, plano, preço, crédito ou permissão comercial. Nenhum schema/database change foi necessário nesta etapa.

### Arquivos alterados nesta etapa

- Modificados: `.env.example`, `src/lib/env.ts`, `scripts/test-models-registry.mjs`, `scripts/test-launch-core.mjs`, `scripts/test-external-providers.mjs` e este `plan.md`.
- Os arquivos de integração de produção (`src/lib/ai/provider.ts`, `src/app/api/auvren/*`, `src/app/api/wimi/generate/route.ts`, `src/lib/tools/server-registry.ts` e a página Wimi/Auvren) foram auditados e preservados; nenhuma dependência foi adicionada ou atualizada.

### Testes executados e resultados

- `npm run test:db-guard` — PASSOU, 22/22.
- `npm run test:launch-core` — PASSOU com usuários e dados sintéticos no Neon development guardado; inclui testes de falhas de modelo, liberação de créditos, Wimi mockado com binário privado e pesquisa mockada com citações/contexto adversarial/resultado vazio.
- `npm run test:multimodal-files` — PASSOU com fixtures locais sintéticas.
- `npm run test:wimi` — PASSOU, 3/3; parser e contrato local, sem Cloudflare real.
- `npm run test:models` — PASSOU, 1/1; cinco modelos e mapeamentos locais.
- `npm run test:entitlements` — PASSOU, 1/1; nenhuma regra comercial foi alterada.
- `npm run test:voice` — PASSOU, 9/9; sem Gemini Live real.
- `npm run test:stream` — PASSOU, 11/11; incluindo cancelamento, fragmentos e persistência parcial.
- `npm run check` — PASSOU: ESLint, checker estático (110 arquivos TS/JS/CSS) e TypeScript.
- `npm run build` — PASSOU: build otimizado Next.js concluído.
- Aviso não bloqueante conhecido `MODULE_TYPELESS_PACKAGE_JSON` apareceu nos scripts que usam `--experimental-strip-types`. Nenhuma suíte final falhou.

### Riscos restantes e prontidão

- **PENDENTE:** validação real e controlada de credenciais, compatibilidade de cada model ID e limites do Groq; sem autorização de consumo não foram feitos probes.
- **PENDENTE:** validar token provisioning, endpoint/versão/modelo Gemini Live, conexão, áudio, permissões reais do microfone e liquidação contra Google; a reserva órfã de até uma hora precisa de ciclo de sessão verificável.
- **PENDENTE:** validar autenticação e parâmetros do Cloudflare, modelo configurado, formatos de resposta e consumo/custo real. Resultado Wimi já é binário persistido localmente, mas limites de retenção/armazenamento/egress e escala não foram avaliados.
- **PENDENTE:** validar resposta, cobertura, atualidade e disponibilidade do DuckDuckGo real. O endpoint atual retorna resumos/temas relacionados e não oferece cobertura de SERP completa.
- **PENDENTE:** centralização ativa de configuração, execução em staging, alertas/observabilidade, estratégia de limpeza de reservas e operação de rollback permanecem fora desta etapa.
- **Estado geral:** Prompt 5/6 concluído para revisão local e integração mockada, mas validação externa e prontidão para Open Beta continuam **PENDENTES**. Não houve deploy, cobrança, acesso à produção ou consumo de cota real. Não iniciar Prompt 6/6 automaticamente.

## Auditoria final e preparação para Open Beta — Prompt 6/6

### A. Estado geral

**NÃO PRONTA.** Os cenários locais cobertos foram reexecutados com sucesso, mas isso não comprova disponibilidade dos provedores externos nem operação segura em produção. Não foram validados Groq real para o chat principal, deploy Vercel, DNS/HTTPS, callbacks Google no domínio alvo, Neon de produção, monitoramento ou rollback. O relato do usuário confirma acesso Google no ambiente atual; não confirma a configuração de produção. Nenhuma publicação foi executada.

### B. Recursos e evidências

| Recurso | Estado | Evidência e limitação |
|---|---|---|
| Cadastro, login e sessão | CONCLUÍDO E VALIDADO no ambiente de desenvolvimento; OAuth de produção PENDENTE | Usuário relata criação de conta e login funcionais. Código Auth.js mapeia subject Google imutável para UUID interno; testes sintéticos cobrem sessão sem identidade, expirada e inválida. Sem autenticação real executada nesta auditoria ou verificação de callback no domínio alvo. |
| Páginas privadas e APIs | CONCLUÍDO E VALIDADO em cenários locais | Layout e handlers verificam `session.user.id`; testes de rotas rejeitam usuário anônimo e sessão inválida. Não houve teste interativo de browser em produção. |
| Conversas, mensagens e histórico | CONCLUÍDO E VALIDADO com fixtures sintéticas | Testes de rotas cobrem criação, leitura, renomeação, exclusão, streaming persistido, recuperação e isolamento entre usuários. |
| Modelos e chat | PARCIAL | Ordem técnica, mapeamentos e autorização por plano são testados localmente; falhas HTTP, timeout, JSON/SSE inválidos e cancelamento são mockados. Nenhuma resposta foi obtida de Groq real. Hierarquia técnica não equivale à elegibilidade comercial atual. |
| Créditos, cotas e concorrência | CONCLUÍDO E VALIDADO nos cenários definidos | Rotas e serviços reais foram testados com concorrência, idempotência, reservas, liquidação/liberação e falha mockada; não há prova de comportamento em carga ou produção. |
| Arquivos e multimodalidade | PARCIAL | Binário privado em Neon, propriedade, hash, limites e recuperação foram testados com fixtures. OCR de PDFs digitalizados, visão de imagens pelo modelo, extração de imagens embutidas e transcrição/análise de áudio/vídeo não estão implementados. O limite técnico é 1 MB por arquivo, abaixo dos 20/50 MB registrados nos benefícios dos planos. A tela agora declara os dois limites sem alterar a matriz comercial; a capacidade prometida continua pendente. |
| Wimi | PARCIAL | Rota e parser foram testados com mock, imagem persistida como binário privado e recuperada por rota autenticada; UI não simula progresso de geração e só conclui após obter imagem persistida válida. Cloudflare real não foi chamada; retenção, egress e escala de imagens no Neon não foram validados. |
| Auvren | PARCIAL | Tokens efêmeros, recibos vinculados ao usuário, autorização de microfone, estados e accounting local têm testes. Gemini Live não foi chamado. Se o handshake não alcançar `setupComplete`, uma reserva pode ficar pendente por até uma hora e só é limpa quando outra operação posterior executa o cleanup. |
| Pesquisa web | PARCIAL | Integração existente com DuckDuckGo JSON, fontes HTTP(S) verificadas pelo parser e persistência de citações; respostas vazias e conteúdo adversarial são testados por mock. Não houve busca real; a fonte não oferece SERP completa e a cobertura/atualidade são limitadas. |
| Memória opt-in | CONCLUÍDO E VALIDADO localmente | Controles, CRUD autenticado e isolamento por usuário cobertos por testes sintéticos. Desativar a memória não apaga dados já persistidos. |
| Notificações | CONCLUÍDO E VALIDADO localmente | Persistência idempotente, leitura individual/em lote e isolamento cobertos por rotas com usuários sintéticos. E-mail/push e eventos sem fonte verificável não foram implementados. |
| Planos e permissões | PARCIAL | Matriz e verificações de entitlement no servidor passam testes locais; checkout/cobrança estão desativados e preços são apresentados como proposta. Elegibilidade de modelos permanece decisão comercial pendente. |
| Experiência visual e responsividade | PARCIAL | Identidade liquid-glass/glassmorphism foi preservada; build e renderização de rotas passam. Não foi feita validação visual interativa em múltiplos navegadores, dispositivos e tamanhos de tela nesta auditoria. |

### C. Segurança e privacidade

- **CONCLUÍDO E VALIDADO em testes locais:** identidade interna obrigatória nas rotas privadas; ownership aplicado a conversas, anexos, memória e notificações; alterações sensíveis verificam mesma origem; uploads têm validação de tipo/tamanho/assinatura, e anexos privados conferem hash após recuperação.
- **CONCLUÍDO E VALIDADO em revisão de código:** segredos dos provedores são lidos no servidor e não há referência `NEXT_PUBLIC_` em `src`; respostas de erro externas são mapeadas para mensagens genéricas nos fluxos principais. Mermaid é renderizado com `securityLevel: "strict"`; links do Markdown usam `noopener noreferrer`.
- **PARCIAL:** alguns `catch` ainda registram objetos/diagnósticos de erro de banco no log do servidor. Não foi observado segredo sendo escrito diretamente, mas a forma e retenção dos logs do ambiente de produção não foram verificadas; exigir redaction e acesso restrito antes de publicar.
- **PENDENTE:** `src/lib/env.ts` descreve variáveis e validações, mas não é importado pelo runtime; a validação continua distribuída nos pontos de uso. `next.config.mjs` não declara política CSP ou outros cabeçalhos de segurança específicos; verificar cabeçalhos efetivos no domínio/hosting e definir política compatível com Auth.js, streaming e Gemini Live antes do lançamento.
- **PENDENTE:** revisão de carga, limites contra abuso/rate limiting, configuração confiável de proxy e observabilidade no ambiente público. Não houve teste destrutivo nem contra serviço externo.
- `.env.local` não foi aberto ou impresso. O build do Next carregou o arquivo pelo comportamento padrão, mas não exibiu valores. Nenhum dado pessoal preexistente foi consultado nesta auditoria.

### D. Matriz de integrações

| Integração | Implementado | Testado localmente / mock | Validação externa real | Configuração a verificar | Limitações para liberação |
|---|---|---|---|---|---|
| Groq | Chat Completions, cinco mapeamentos, streaming e mensagens de erro | Servidor loopback/mock: mapeamentos, 401/403/404/429/5xx, timeout, JSON e stream inválidos, cancelamento e liberação de reserva | NÃO REALIZADA nesta auditoria | Chave, disponibilidade de cada model ID, limites/custos e configuração de produção; presença não foi verificada nesta sessão | Bloqueia validar a operação principal do chat com IA real; executar canário autorizado antes do beta |
| Gemini Live / Auvren | Token efêmero de uso único, recibo assinado e restrito ao usuário, estados de conexão/encerramento | Testes locais de estados, recibos, expiração e PCM; nenhum uso real de quota | NÃO REALIZADA | Chave, modelo/idioma/voz permitidos, origem HTTPS, permissões e comportamento de conexão no domínio | Reserva órfã após handshake incompleto; validar fluxo real e implementar ciclo seguro de reconciliação antes de habilitar |
| Cloudflare Workers AI / Wimi | Geração, parsing de bytes/base64, persistência privada e histórico autenticado | Rota com resposta mockada; parser e falhas sintéticas | NÃO REALIZADA | Account ID, token, model ID, limites e custo/Neurons no ambiente de produção; presença atual não foi verificada | Sem comprovação de credencial/modelo real; custo, egress e retenção do armazenamento devem ser dimensionados |
| Pesquisa externa | Endpoint DuckDuckGo JSON, validação de URL e citação no chat | Parser/rota com resultados vazios, links e conteúdo adversarial sintético | NÃO REALIZADA | Saída de rede, disponibilidade e comportamento real do endpoint; não requer credencial identificada no código atual | Cobertura não equivale a SERP completa; verificar qualidade, atualidade e política antes de anunciar |
| Neon | Persistência de usuários, conversas, mensagens, anexos, notificações e uso | Integração real apenas no Neon development autorizado, guard primeiro e fixtures sintéticas com limpeza por IDs próprios | Development validado; PRODUÇÃO NÃO CONFIGURADA/VALIDADA | Provisionar projeto/branch/endpoint e credencial de produção separados; backups, retenção e limites | Não reutilizar development; BYTEA gera risco de crescimento/egress; migrações de produção exigem fluxo e autorização específicos |
| Google OAuth | Auth.js Google, associação a subject imutável e sessão JWT com UUID interno | Callbacks e sessões sintéticas; rotas privadas e redirecionamento testados | Login real atual é RELATADO PELO USUÁRIO, não reexecutado independentemente nesta etapa | Client ID/secret, origens e redirect URI exatos de `https://kyorah.evoriancore.me`; cookies HTTPS e domínio canônico | Login no ambiente atual não prova callback/consentimento do domínio nem configuração de produção |

### E. Testes finais executados

Executados sequencialmente após a atualização da tela de planos; todos passaram:

| Comando | Resultado |
|---|---|
| `npm run test:db-guard` | PASSOU — 22/22; alvo development e operações administrativas autorizadas somente após guard |
| `npm run test:launch-core` | PASSOU — rotas reais, fixtures sintéticas, persistência/isolamento e concorrência no Neon development autorizado |
| `npm run test:multimodal-files` | PASSOU — fixtures locais sintéticas de validação e extração |
| `npm run test:wimi` | PASSOU — 3/3; contrato/parser, sem Cloudflare real |
| `npm run test:models` | PASSOU — 1/1; catálogo e mapeamentos locais |
| `npm run test:entitlements` | PASSOU — 1/1; matriz, autorização e transparência do limite de arquivo |
| `npm run test:voice` | PASSOU — 9/9; estados/recibos locais, sem Gemini |
| `npm run test:stream` | PASSOU — 11/11; SSE, cancelamento e persistência |
| `npm run check` | PASSOU — ESLint, checker estático (110 arquivos TS/JS/CSS) e `tsc --noEmit` |
| `npm run build` | PASSOU — build otimizado Next.js 15.5.29; 26 páginas geradas, rotas dinâmicas incluídas |

Os testes que usam `--experimental-strip-types` emitiram o aviso não bloqueante `MODULE_TYPELESS_PACKAGE_JSON`. Os resultados acima são locais, fixtures sintéticas ou mocks, exceto a persistência de teste no Neon development; não representam validação dos provedores. Nenhuma chamada de IA/voz/imagem/pesquisa externa, cobrança, acesso a produção ou deploy foi feito.

### F. Pendências e riscos priorizados

| Prioridade | Item | Justificativa / condição |
|---|---|---|
| BLOQUEADOR | Ambiente de produção e banco Neon separados | Não existe validação de projeto/branch de produção. Antes de aceitar contas e dados públicos, provisionar Neon separado, configurar backups, confirmar isolamento e aprovar um procedimento de migração compatível; não reaproveitar development. |
| BLOQUEADOR | Validação autorizada do Groq para chat real | O chat principal foi testado contra loopback/mock, não contra o provedor. Fazer canário autorizado, sem dados pessoais, para modelo/credencial/limites e falhas antes do beta. |
| BLOQUEADOR | Domínio, HTTPS e OAuth no domínio alvo | DNS e configuração Google não foram alterados nem testados. Confirmar domínio, HTTPS, cookies seguros, origem canônica e callback exato antes de permitir login público. |
| ALTO | Reserva de uso da Auvren sem handshake concluído | Pode manter minutos reservados até uma hora; desenhar reconciliação/expiração verificável sem permitir que o cliente libere uma sessão ainda utilizável. Não habilitar Auvren até correção ou mitigação operacional. |
| ALTO | Limite técnico de arquivo não corresponde aos benefícios | A aplicação rejeita acima de 1 MB, embora a matriz mostre 20/50 MB. A tela agora esclarece o limite técnico e preserva valores comerciais; decidir entre suportar os tamanhos prometidos com limites de plataforma comprovados ou rever a comunicação/comercial antes do beta. |
| ALTO | Retenção, egress e crescimento dos binários no Neon | Anexos e imagens Wimi usam BYTEA; escala/custo/limpeza e comportamento sob carga não foram medidos. Definir quotas de armazenamento, retenção, alertas e plano de migração para object storage antes de aumentar tráfego. |
| ALTO | Gemini Live, Cloudflare/Wimi e pesquisa sem validação real | Ativar cada recurso publicamente somente após canário autorizado de contrato, autenticação, cotas/custos e falhas; até lá desabilitar ou comunicar claramente a disponibilidade limitada. |
| MÉDIO | Checkout e cobrança inexistentes | Preços continuam como proposta e botões permanecem desativados. Beta gratuito pode avançar sem pagamentos se não expuser promessa de contratação; definir política comercial antes de monetizar. |
| MÉDIO | Elegibilidade comercial dos modelos | Matriz permite Jykre no Origin e reserva Ijehegui a um plano superior apesar da ordem técnica; decisão de produto pendente, não alterada por auditoria. |
| MÉDIO | Configuração/segurança operacional | Schema de `src/lib/env.ts` não é runtime validator; cabeçalhos de segurança não estão declarados no Next config; logs e redaction, rate limiting, proxy e alertas de produção ainda não foram verificados. |
| MÉDIO | Cobertura funcional e UX de lançamento | Não houve E2E visual em navegador/dispositivos, teste de carga, ciclo de exclusão de conta nem observabilidade; testar fluxos reais e responsividade no staging. |
| BAIXO | Recursos multimodais parciais e cobertura de pesquisa | OCR, visão, extração de imagens em documentos e transcrição não estão disponíveis; pesquisa é limitada a resumos/tópicos. Manter as limitações explícitas na comunicação beta. |

### G. Plano técnico futuro de publicação — não executado

1. **GitHub:** criar/configurar o repositório somente após aprovação; definir o diretório que contém o `package.json` como raiz de build, proteger a branch principal, exigir `npm run check`, suítes locais apropriadas e `npm run build` em CI. Separar ambientes e segredos por environment; nunca commitar `.env.local` ou credenciais.
2. **Vercel:** importar o repositório aprovado como projeto Next.js, confirmar root directory, Node compatível com README (20.16+), build command e variáveis de ambiente. Criar Preview/Staging isolado de Production; não promover builds até aprovação e testes.
3. **Neon:** provisionar projeto, branch e endpoint de produção separados do development; criar usuário/credenciais com privilégio mínimo, TLS, backups e política de retenção. Não usar `database/authorized-targets.json` nem os scripts de teste/admin de development para produção. Preparar e revisar um workflow de migração de produção, com backup/restore testado e autorização explícita antes de executar qualquer migração.
4. **Variáveis:** cadastrar em Vercel somente no servidor e nos ambientes corretos: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `GROQ_API_KEY`, configuração/modelos Groq aprovados, `GEMINI_API_KEY` e `CLOUDFLARE_ACCOUNT_ID`/`CLOUDFLARE_API_TOKEN`/`MODEL_WIMI` apenas se os recursos forem habilitados. Não usar `NEXT_PUBLIC_` para segredos. Revisar cada valor em canal seguro sem imprimi-lo; ativar apenas integrações aprovadas.
5. **Domínio/DNS/HTTPS:** adicionar `kyorah.evoriancore.me` ao projeto Vercel, aplicar somente os registros DNS exatos apresentados pelo provedor após autorização do proprietário, verificar DNS e certificado HTTPS, escolher domínio canônico e redirecionar aliases. Nenhuma alteração DNS foi feita nesta tarefa.
6. **Auth.js/Google:** registrar no cliente OAuth as origens e o callback exatos `https://kyorah.evoriancore.me/api/auth/callback/google`; revisar consentimento, cookies Secure/HttpOnly/SameSite, `trustHost` e cabeçalhos forwarded confiáveis na Vercel. Testar login, logout, callback, expiração e recuperação de erro com conta de teste autorizada em staging; não assumir que o login local valida o domínio.
7. **Segurança e observabilidade:** definir cabeçalhos (CSP compatível com scripts, streaming e WebSocket Live; HSTS apenas com domínio HTTPS confirmado; `X-Content-Type-Options`, `Referrer-Policy` e `Permissions-Policy` revisados), redaction de logs, política de retenção, alertas de erro/custo/uso, limites contra abuso e monitoramento de disponibilidade. Não registrar prompts, tokens, cookies ou dados de anexos.
8. **Validação controlada e rollback:** usar staging com Neon de staging separado e fixtures sintéticas; executar testes, revisão visual e canários externos com autorização de consumo. Documentar ponto de restauração do Neon, versão Vercel anterior e procedimento de rollback. Usar migrações compatíveis para frente/trás quando possível; não reverter schema destrutivamente depois de gravar dados novos. Liberar gradualmente somente após aprovação explícita.

### H. Próximas ações necessárias para avançar

1. Aprovar e provisionar ambientes de staging e produção independentes, incluindo Neon, sem reutilizar o banco development.
2. Resolver o destino do limite técnico de arquivos versus os valores de entitlement e definir retenção/custo de binários.
3. Corrigir/mitigar o ciclo de reservas Auvren e decidir se o recurso ficará desabilitado até lá.
4. Autorizar canários externos controlados de Groq e, separadamente, Gemini Live, Cloudflare e pesquisa conforme recursos que serão habilitados.
5. Configurar e validar Vercel, DNS/HTTPS e Google OAuth no domínio alvo, além de observabilidade, headers e rollback em staging.
6. Manter checkout e planos pagos desabilitados até decisão comercial e implementação/validação próprias.

**Encerramento:** Prompt 6/6 concluído; o estado real permanece **NÃO PRONTA** para Open Beta. A publicação, configuração de produção e lançamento aguardam avaliação e autorização explícita do usuário.

## Fase 7 — Prompt 1: refinamento visual e funcional

### Estado final

**PARCIALMENTE CONCLUÍDA.** A configuração oficial remove o indicador visual de desenvolvimento do Next.js; login/cadastro foram redesenhados; controles Auvren e avisos foram refinados; o seletor recebeu identidade da marca sem mudar catálogo ou seleção. Testes locais passaram. Não declarei a fase integralmente concluída: não há depoimentos ou comentários existentes no código/assets do projeto, a imagem de referência não estava anexada a esta conversa e não foi possível testar interação do seletor em sessão autenticada nem Auvren Live real. Nenhum conteúdo, testemunho ou imagem foi inventado.

### Mudanças implementadas

- **Indicador Next.js — CONCLUÍDO E VALIDADO:** `next.config.mjs` agora define `devIndicators: false`, opção suportada pelo Next.js 15.5.29 instalado. Não foi aplicado CSS para ocultar o indicador e erros/warnings de build continuam visíveis. O navegador de desenvolvimento carregou login sem o badge visual no canto; teste específico confirma a opção de configuração.
- **Login e cadastro — IMPLEMENTADO; visual móvel validado:** layout premium escuro em duas colunas no desktop e empilhado em telas estreitas, textura halftone por CSS, iluminação ciano/verde/âmbar, apresentação textual e painel de autenticação glass. O `Brand` existente (símbolo SVG e wordmark Kyorah) foi reutilizado. Login/cadastro mantêm o server action `signInWithGoogle`, sem mudanças em Auth.js, Google, callbacks, cookies ou segurança. Mensagens conhecidas de erro OAuth/configuração agora são renderizadas com texto seguro e componente de aviso compartilhado. O navegador leu `/login`, `/signup` e `/login?error=OAuthCallback`; em viewport 320 px a largura do documento permaneceu 320 px, sem overflow horizontal. A tela contém o texto institucional existente, não depoimentos, pois a pesquisa no projeto não localizou testemunhos reutilizáveis.
- **Seletor de modelos — IMPLEMENTADO; lógica preservada:** botão incorpora `Brand compact`, espaçamento e hierarquia de conteúdo refinados, estado de seleção/hover/foco e badges para disponibilidade. A ordem observada continua Teko → Ijehegui → Jykre → HáKar → Maena; IDs, evento de seleção, availability e gate comercial não foram alterados. Não havia asset de ícone dedicado no projeto; não foi criada uma logo alternativa. O picker é uma área autenticada e não foi possível fazer validação interativa no browser nesta sessão; catálogo e seleção foram verificados pelos testes existentes.
- **Auvren — IMPLEMENTADO, validação externa bloqueada pelas regras:** mute continua controlando os `MediaStreamTrack.enabled` reais e a entrada de áudio; controles têm estados/tamanho/foco reforçados. Um lock de encerramento bloqueia chamadas repetidas e novas conexões enquanto a sessão fecha; a interface mostra “Encerrando sessão” e só transita para desconectada/idle depois da tentativa de fechar sessão, tracks e grafo de áudio. Falha de cleanup resulta em estado de erro, não em falso sucesso. Reservas, recibos e contabilização não foram alterados. Testes de estado, recibo e cleanup passam; nenhum Gemini Live, token real, microfone ou quota externa foi usado.
- **Avisos — IMPLEMENTADO E TESTADO localmente:** novo `InlineNotice` compartilhado diferencia informação, aviso, erro, sucesso e bloqueio, com ícone, nome acessível e `role`/`aria-live` adequados. Aplicado ao chat (classificação apenas de apresentação das mensagens existentes), avisos de autenticação e erros Auvren; status de modelo mantém o estado de disponibilidade existente. Não foram alteradas condições de limite, cálculos, permissões nem textos de erro do servidor.

### Arquivos efetivamente modificados

- `next.config.mjs`
- `src/app/globals.css`
- `src/app/login/page.tsx`
- `src/app/signup/page.tsx`
- `src/components/auth/auth-background.tsx`
- `src/components/auth/auth-card.tsx`
- `src/components/chat-composer.tsx`
- `src/components/app-shell.css`
- `src/components/auvren/auvren-experience.tsx`
- `src/components/auvren/auvren.css`
- `src/components/ui/inline-notice.tsx` (novo)
- `src/components/workspace.tsx`
- `src/lib/ui/notice-tone.mjs` (novo)
- `scripts/test-visual-controls.mjs` (novo)
- `scripts/test-voice-state.mjs`
- `package.json`
- `plan.md`

O build produziu artefatos temporários ignorados no diretório `.next`; não foram adicionados assets de logo/imagem nem dependências. `src/components/brand.tsx`, o fluxo de autenticação de servidor e o sistema de quotas foram preservados.

### Testes e validação executados

- `npm run test:visual-controls` — PASSOU, 4/4: classificação de avisos, configuração do indicador Next, preservação do fluxo server action/OAuth, ordem de modelos e evento de seleção.
- `npm run test:voice` — PASSOU, 10/10: estados, recibos, mute via tracks, bloqueio de encerramento repetido, ordem de cleanup antes de `STOP` e descarte idempotente; sem Gemini real.
- `npm run test:models` — PASSOU, 1/1.
- `npm run test:entitlements` — PASSOU, 1/1.
- `npm run test:stream` — PASSOU, 11/11.
- `npm run test:db-guard` — PASSOU, 22/22. Executado antes da integração com o banco.
- `npm run test:launch-core` — PASSOU com usuários/fixtures sintéticos no Neon development autorizado; confirma regressões das rotas e isolamento, não altera produção.
- `npm run check` — PASSOU: ESLint, checker estático (112 arquivos) e TypeScript.
- `npm run build` — PASSOU: Next.js 15.5.29, 26 páginas geradas.
- Browser local: login, cadastro e feedback de OAuth renderizados; viewport 320 px sem overflow horizontal. O servidor de desenvolvimento foi encerrado após inspeção.
- `test:launch-core` emitiu o aviso Node não bloqueante `MODULE_TYPELESS_PACKAGE_JSON` por `--experimental-strip-types`.

### Pendências / não validados

- **PENDENTE:** fornecer/reanexar a imagem de referência para refinamento visual alinhado à composição pretendida.
- **PENDENTE:** os depoimentos/comentários de cliente não existem nos arquivos atuais pesquisados; adicionar somente após fornecer conteúdo aprovado, sem inventar nomes/avaliações.
- **PENDENTE:** o asset dedicado do ícone anteriormente usado no seletor não foi localizado; foi reutilizado o símbolo oficial existente da Kyorah. Se houver outro asset, ele precisa ser disponibilizado no projeto.
- **IMPLEMENTADO, MAS NÃO VALIDADO EM SESSÃO AUTENTICADA:** aparência e interação real do menu de modelos em desktop/mobile; testes de catálogo, ordem e seleção passam, porém o browser não possuía sessão para abrir a área privada.
- **IMPLEMENTADO, MAS NÃO VALIDADO COM MICROFONE/SERVIÇO REAL:** comportamento de encerramento em uma sessão Gemini Live de ponta a ponta. Testes sintéticos cobrem recursos/estados, mas o uso real foi corretamente evitado.
- **PENDENTE:** feedback visual após falhas do ambiente de desenvolvimento deve continuar acessível; indicador visual foi desativado apenas por configuração oficial e não foram escondidos logs.

Nenhuma chamada a Groq, Gemini, Cloudflare ou pesquisa externa; nenhum deploy, DNS, OAuth, migration, alteração de `.env.local`, credencial ou quota. A fase fica **PARCIALMENTE CONCLUÍDA**, aguardando materiais ausentes e validações visuais/autenticadas que não exigem consumo externo para uma conclusão integral.

## Fase 7 — Prompt 1: refinamento visual e funcional

### Escopo e estado antes da implementação

- Remover o indicador visual de desenvolvimento do Next.js pela opção oficial suportada pela versão instalada (`devIndicators: false`), preservando erros, warnings e diagnóstico.
- Redesenhar login/cadastro em torno do `AuthCard` existente e da identidade premium descrita, reutilizando `Brand` (símbolo/wordmark Kyorah) e mantendo intactos o server action e o fluxo Auth.js.
- A busca no projeto atual não encontrou conteúdo de depoimentos, comentários de clientes ou avaliações que possa ser reutilizado. Não adicionar testemunhos inventados. Não há imagem de referência anexada à mensagem desta fase.
- O código atual não contém um asset de ícone dedicado ao seletor. Reutilizar o símbolo oficial do componente `Brand` (sem criar logo) na composição do seletor; preservar lista, IDs, ordem, disponibilidade e seleção.
- A Auvren já implementa mute por `MediaStreamTrack.enabled` e botão de encerramento que aborta/fecha sessão, limpa áudio e contabiliza uso. Refinar estado visual/acessibilidade e proteger a transição de encerramento para evitar cliques concorrentes ou UI indicando término antes do fechamento.
- Não existe componente global de alertas. Padronizar os avisos aplicáveis sem alterar decisões de crédito, quotas, permissões nem validações.

### Arquivos planejados

- `next.config.mjs` — desligar somente o indicador visual dev via configuração oficial.
- `src/components/auth/auth-card.tsx`, `src/components/auth/auth-background.tsx`, `src/app/globals.css` — composição responsiva do login/cadastro e padrões/gradientes sem mexer no OAuth.
- `src/components/chat-composer.tsx`, `src/components/brand.tsx`, `src/components/app-shell.css` — atualizar visual/ícone oficial do seletor sem alterar lógica ou hierarquia.
- `src/components/auvren/auvren-experience.tsx`, `src/components/auvren/auvren.css`, `src/lib/auvren/voice-state.mjs` e testes de voz pertinentes — controles reais, estados e proteção de encerramento, mantendo intactos reservas/contabilização.
- Componente compartilhado de aviso sob `src/components/ui/` e call sites pertinentes em `workspace.tsx`, autenticação e Auvren — aparência/tom acessível consistente, sem alterar regras.
- Scripts de teste pertinentes e `plan.md` — regressões visuais/funcionais viáveis e resultados da fase.

### Restrições da execução

- Não alterar Auth.js/OAuth/cookies, IDs/provedores/permissões de modelos, matriz comercial, créditos, reservas ou quotas.
- Não adicionar dependências, assets fabricados, depoimentos, migrations ou configuração de produção; não ler/alterar `.env.local`.
- Validar com testes locais sem chamadas a serviços externos, lint/typecheck/build e inspeção visual responsiva se o ambiente local permitir.
- Registrar arquivos efetivamente alterados, verificações, limitações e itens pendentes após implementação.
