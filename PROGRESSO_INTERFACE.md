# Progresso da Interface de IA

## Fase 1 — Estrutura Geral, Tela Inicial e Estética Base (Itens 1 e 2)
- [x] Configurar o tema escuro profundo (dark mode) com estética minimalista e detalhes em brilho/glow.
- [x] Criar o Layout Shell: Sidebar retrátil à esquerda (com botão Novo Chat, pastas/projetos, histórico agrupado por data e navegação de modos) e Header superior (seletor de modelo, botão compartilhar e modal de Configurações para chaves de API BYOK, parâmetros e tema).
- [x] Criar a Tela Inicial (Empty State): Elemento visual central animado, saudação e cartões de sugestão clicáveis.

### Entrega da Fase 1
- Implementados o seletor de modelo no header sincronizado com o chat, compartilhamento por cópia de link, modal de configurações e alternância de tema escuro/claro.
- Sidebar com acesso ao chat, botão Novo Chat, histórico existente e projetos locais criáveis.
- Empty state com `ThinkingOrb`, saudação e quatro sugestões clicáveis que preenchem o prompt.
- A chave BYOK não é enviada nem armazenada nesta fase; temperatura e idioma são controles visuais ainda não conectados ao provedor.
- Arquivos criados/alterados:
  - `PROGRESSO_INTERFACE.md`
  - `src/components/app-shell.tsx`
  - `src/components/conversation-sidebar.tsx`
  - `src/components/workspace.tsx`
  - `src/app/globals.css`
- Validação: `npm run check` e `npm run build` concluídos com sucesso.

## Fase 2 — Caixa de Entrada Avançada e Indicadores de Status (Itens 3 e 4)
- [x] Criar o Prompt Input com borda iluminada (glow effect), textarea auto-expansível (Shift+Enter), persistência de rascunho no localStorage e botão dinâmico Enviar/Parar.
- [x] Implementar menus flutuantes (popovers) para gatilhos `@` (menções) e `/` (comandos rápidos).
- [x] Implementar suporte a anexos (upload, drag-and-drop e Ctrl+V) com pré-visualização e remoção, além dos botões de Busca na Web, Modo Agente e Voz.
- [x] Integrar os componentes `ThinkingOrb` (estados `composing` e `searching`) e `GeneratingOrb` (`generating`), além do bloco expansível de progresso e avisos de Tool Calling.

### Entrega da Fase 2
- O rascunho é salvo por conversa no `localStorage`; o textarea continua autoexpansível, `Shift+Enter` insere linha e o botão alterna entre enviar e parar.
- Menus `@` e `/` têm filtragem por texto, navegação por setas e seleção por Enter. O modo agente acrescenta instruções ao modelo; a busca na web pode ser ativada para enriquecer a próxima solicitação.
- Upload, arrastar e colar agora compartilham validação, prévia e remoção de arquivos. Permanecem aceitos somente os formatos de texto que o backend já processa (`.txt`, `.md`, `.csv`, `.json`, `.xml`, `.yaml` e `.yml`); imagens e PDFs ainda não são suportados pelo pipeline atual.
- `ThinkingOrb` continua indicando pensamento e pesquisa. `GeneratingOrb` foi criado em CSS, compatível com as opções usadas pela demo, e responde ao evento `kyorah:image-generation-state` via `notifyImageGenerationState`; o renderer canvas e o serviço de geração de imagem não estão conectados nesta fase.
- O bloco expansível mostra estado e duração do processamento, sem expor cadeia de pensamento privada.
- Arquivos criados/alterados:
  - `PROGRESSO_INTERFACE.md`
  - `src/components/workspace.tsx`
  - `src/components/ui/generating-orb.tsx`
  - `src/components/ui/generating-orb.css`
  - `src/app/api/chat/route.ts`
  - `src/lib/ai/provider.ts`
- Validação: `npm run check`, `npm run test:stream` e `npm run build` concluídos com sucesso.

## Fase 3 — Área de Conversa, Streaming e Conteúdo Especializado (Itens 5 e 9)
- [x] Construir o feed de mensagens com diferenciação visual clara e efeito de streaming (typewriter) simulado/real.
- [x] Configurar renderização rica: Markdown completo, blocos de código com syntax highlighting e botão de copiar, fórmulas matemáticas (LaTeX/KaTeX), diagramas (Mermaid.js) e player de mídia nativo (galeria de imagens com zoom, vídeo e áudio).
- [x] Adicionar ações pós-resposta (copiar, regenerar, like/dislike, TTS, contador aproximado de tokens), edição com ramificação de mensagens (`< 1/3 >`) e auto-scroll inteligente com botão "Rolar para o final".

### Entrega da Fase 3
- Feed de mensagens com estilos distintos para usuário e IA; durante o streaming, o texto é revelado progressivamente e a rolagem acompanha a resposta somente enquanto o usuário permanece no final.
- Respostas renderizam Markdown/GFM, tabelas responsivas, blocos de código com realce de sintaxe e cópia, matemática LaTeX/KaTeX, diagramas Mermaid com fallback de erro, imagens com lightbox e players nativos de vídeo/áudio.
- Ações disponíveis: copiar resposta/código, regenerar, feedback positivo/negativo, leitura em voz alta (TTS), edição da pergunta mais recente e navegação entre versões da resposta. As ramificações são persistidas localmente por conversa.
- O contador mostra uma estimativa aproximada de tokens (1 token para cada 4 caracteres). Custo monetário não é exibido porque não há preços confiáveis configurados por modelo; nenhum valor foi inventado.
- A regeneração preserva a mensagem original e salva a nova resposta como outra versão sem inserir uma pergunta duplicada.
- Arquivos criados/alterados:
  - `PROGRESSO_INTERFACE.md`
  - `package.json`
  - `package-lock.json`
  - `src/app/layout.tsx`
  - `src/app/api/chat/route.ts`
  - `src/components/workspace.tsx`
  - `src/components/chat-message.tsx`
  - `src/components/chat-message.css`
  - `src/components/mermaid-diagram.tsx`
- Validação: `npm run check`, `npm run test:stream` (5 testes) e `npm run build` concluídos com sucesso.

## Fase 4 — Artifacts / Canvas e Citações de Fontes (Itens 7 e 8)
- [ ] Criar o painel lateral dividido (Split-View / Artifacts) que abre quando a IA gera códigos longos ou documentos, com abas de Código/Texto e Live Preview (HTML/React/SVG) e navegação entre versões.
- [ ] Implementar sistema de citações (Grounding/RAG): badges clicáveis inline no texto, carrossel de Source Cards e visualizador de PDF destacando o trecho citado.

## Fase 5 — Navegação Avançada, Resiliência e Polimento Mobile (Itens 6, 10 e 11)
- [ ] Criar modal de Busca Global (`Ctrl+K`) para pesquisar mensagens no histórico.
- [ ] Implementar atalhos de teclado globais (`Esc`, `Ctrl+Shift+O`, seta para cima para editar última mensagem).
- [ ] Adicionar estados de carregamento (Skeleton Screens), notificações Toast, tratamento amigável de erros de API/créditos/rede e alerta de limite de contexto.
- [ ] Garantir responsividade total para mobile (transformando a Sidebar em Drawer/gaveta deslizante).
