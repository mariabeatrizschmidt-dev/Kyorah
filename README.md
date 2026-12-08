# Kyorah Exodum

Plataforma de conversação com IA da **OMNIA | APEIRONlabs — Powered by EVORIAN**.

## Requisitos

- Node.js 20.16+
- npm
- Neon PostgreSQL
- Credenciais Google OAuth para autenticação
- Credenciais Groq para inferência

## Configuração local

1. Crie ou atualize `.env.local` com `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` e `GROQ_API_KEY`. Para habilitar a Auvren, configure também `GEMINI_API_KEY`.
2. Configure os modelos liberados manualmente usando `GROQ_MODEL`, `GROQ_PRIMARY_MODEL`, `GROQ_PUBLIC_MODELS` e as variáveis de mapeamento `MODEL_JYKRE`, `MODEL_IJEHEGUI`, `MODEL_HAKAR` e `MODEL_MAENA`. Os valores sensíveis devem permanecer somente no servidor e nunca usar o prefixo `NEXT_PUBLIC_`.
3. Para WIMI, configure separadamente `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` e `MODEL_WIMI`. O terceiro valor deve ser o identificador real do modelo Workers AI escolhido na documentação da Cloudflare; o token não é o identificador do modelo.
3. Configure `GROQ_CHAT_ENDPOINT` ou `GROQ_BASE_URL` se a API não usar o endpoint padrão do provedor. Para usar o mesmo processo em `localhost` e por um Cloudflare Tunnel HTTPS, mantenha `AUTH_URL` e `NEXTAUTH_URL` ausentes: a rota Auth.js ajusta a origem de cada requisição com `X-Forwarded-Host` e `X-Forwarded-Proto`, inclusive quando Next.js vê a origem interna como `localhost`. O proxy precisa definir esses cabeçalhos corretamente e não confiar em valores fornecidos pelo cliente; `trustHost` está habilitado explicitamente na configuração do Auth.js. Reinicie o servidor Next.js depois de alterar `.env.local`.
4. Execute:

   ```powershell
   npm install
   npm run db:schema
   npm run test
   npm run check
   npm run build
   npm run dev
   ```

5. Abra `http://localhost:3000`, entre com Google e teste uma conversa. O login completo exige concluir o consentimento Google com uma conta autorizada.

## Integrações

### Auth.js e Google

Crie um OAuth 2.0 Web Client no Google Cloud Console e registre os redirect URIs exatos usados:

`http://localhost:3000/api/auth/callback/google`

Para o túnel, registre também `https://<host-do-tunel>/api/auth/callback/google` como URI de redirecionamento autorizado. Quick Tunnels podem gerar outro host a cada execução; quando isso acontecer, atualize o URI no Google Cloud Console ou use um túnel com hostname estável. Não defina `AUTH_URL`/`NEXTAUTH_URL` para `localhost` ao acessar pelo túnel: esses valores têm prioridade sobre os cabeçalhos forwarded e enviam o fluxo OAuth de volta ao computador servidor. O usuário é associado ao identificador imutável do Google; conversas e mensagens usam o UUID interno do usuário. As sessões Auth.js usam JWT em cookie HttpOnly; o atributo `Secure` e os nomes de cookies são derivados por requisição de `X-Forwarded-Proto`. PKCE e as validações padrão do OAuth permanecem habilitados.

### Neon PostgreSQL

`npm run db:schema` não carrega arquivos de ambiente: para executá-lo, disponibilize no processo `NODE_ENV`, `DATABASE_ENVIRONMENT`, `NEON_PROJECT_ID`, `NEON_BRANCH_ID`, `NEON_ENDPOINT_ID` e `DATABASE_URL`. O guard exige `development` e identidade igual ao alvo fixado em `database/authorized-targets.json` antes de importar o cliente Neon; nunca use esse script para produção. O comando aplica o schema idempotente em `database/schema.sql` e verifica as tabelas, incluindo a central de notificações. Usuários, conversas, mensagens, notificações, metadados e binários privados de anexos ficam no Neon. Consultas e alterações da aplicação são limitadas ao proprietário.

`npm run test` cria registros temporários no banco configurado, verifica isolamento entre dois usuários — incluindo leitura e remoção de anexos — e remove os registros de teste. Execute apenas contra o banco de desenvolvimento apropriado.

### Groq

O cliente de servidor usa `GROQ_API_KEY` e `GROQ_CHAT_ENDPOINT` ou `GROQ_BASE_URL`, mapeia os modelos autorizados e suporta respostas em streaming. A lista pública de modelos deve ser escolhida manualmente pelo proprietário. Erros de configuração e do provedor são retornados explicitamente; respostas não são simuladas.

### Auvren — Gemini Live

A experiência beta de voz está em `/app/auvren`, dentro da área autenticada. O servidor usa `GEMINI_API_KEY` somente para emitir tokens efêmeros v1beta, de uso único e limitados ao modelo/configuração Live da Auvren; a chave permanente nunca é enviada ao navegador. A conversa usa áudio PCM bidirecional ao vivo, tenta retomar sessões após uma queda breve e não grava nem persiste áudio no histórico ou banco de dados. A permissão do microfone é solicitada apenas ao iniciar uma sessão.

### Experiência de conversação

O workspace consome SSE progressivamente e interrompe a leitura/provedor com `AbortController`. Respostas completas e conteúdo parcial cancelado são persistidos no Neon. O indicador usa `thinking-orbs@0.1.0`, fixado aos seis estados previstos para o Thinking Orb.

## Anexos e Biblioteca

O chat aceita até cinco arquivos por envio, com no máximo 1 MB por arquivo e 4 MB no total. JPEG, PNG, WebP e GIF têm assinatura e pixels validados; a análise visual pelo modelo não é executada. PDF, DOCX, TXT, MD, RTF, CSV, XLSX e PPTX têm texto extraído com limites; PDF digitalizado é identificado, mas não recebe OCR. MP3, WAV, M4A, MP4 e MOV são validados e armazenados, mas transcrição/análise ainda não está implementada. Fórmulas não são executadas e imagens embutidas de documentos não são extraídas. Binários e metadados são gravados juntos no Neon, associados à mensagem, e recuperados por uma rota autenticada sem URL pública permanente. A Biblioteca permite excluir anexos autorizados.

## Rotas principais

- `/` — landing page
- `/login` e `/signup` — entrada via Google OAuth
- `/app` — workspace e conversas
- `/app/auvren` — conversa por voz ao vivo
- `/app/models` — modelos autorizados
- `/app/library` — anexos persistidos
- `/app/history` — histórico de conversas
- `/app/explore` — exploração
- `/api/chat` — chat autenticado, streaming e persistência
- `/api/attachments` — listagem e exclusão autenticadas de anexos
- `/api/attachments/content` — recuperação autenticada de conteúdo binário privado

## Verificações

- `npm run db:schema` — aplicar e verificar o schema no Neon.
- `npm run test:multimodal-files` — fixtures sintéticas locais para validação, extração, limites e formatos preparados.
- `npm run test:launch-core` — rotas autenticadas e mocks locais; exige banco de desenvolvimento e não chama provedores reais.
- `npm run test` — testes de persistência/isolamento no Neon e testes locais de SSE/streaming, ferramentas e máquinas de estado.
- `npm run check` — lint estático e TypeScript.
- `npm run build` — build de produção.

Os testes automatizados não concluem o consentimento/callback de uma conta Google real nem abrem uma conversa Live com microfone. Essas etapas requerem uma sessão autenticada, permissão do dispositivo e acesso à API Gemini.
