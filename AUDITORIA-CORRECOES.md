# Kyorah Exodum — auditoria e correções

## Problemas identificados e corrigidos

1. **Tailwind não estava sendo carregado:** `globals.css` não continha as diretivas `@tailwind`. Classes como `h-9`, `w-9`, `flex` e demais utilitários não eram geradas. Isso podia deixar elementos, inclusive o símbolo da marca, com dimensões padrão do navegador.
2. **Autenticação sem estilos:** as classes `.auth-page`, `.auth-card`, `.auth-background` e relacionadas não existiam no CSS do ZIP. Os estilos compartilhados de login/cadastro foram adicionados ao `globals.css`.
3. **Identidade da marca:** o símbolo SVG original foi preservado e o lettering KYORAH passou a usar caracteres geométricos em CSS. FUSION CORE recebeu caracteres próprios na mesma linguagem visual.
4. **Loader de autenticação:** o botão agora acompanha o estado real da Server Action com `useFormStatus`, desabilita envios repetidos e exibe o Banter Loader durante a tentativa de autenticação.
5. **Proteção da API de chat:** `/api/chat` agora exige uma sessão Auth.js válida, valida o formato e o tamanho do conteúdo e não devolve detalhes internos do provedor ao navegador.
6. **Timeout do provedor:** o tempo limite agora possui valor padrão e limites seguros; erros de timeout recebem resposta específica.
7. **Interação dos backgrounds:** a camada de fundo da landing page não bloqueia mais os eventos de ponteiro dos canvases React Bits.
8. **Transições entre seções:** foram adicionadas sombras/gradientes atmosféricos nas bordas para suavizar a passagem entre os backgrounds.
9. **Cabeçalho responsivo:** a navegação é compactada antes de os links e CTAs ficarem comprimidos em larguras intermediárias.
10. **Ações ainda não integradas:** anexos, busca na web e notificações aparecem desabilitados em vez de parecerem controles funcionais sem ação.
11. **Importação CSS:** foi adicionada declaração de tipos para arquivos `.css`, evitando erros de importação lateral em configurações TypeScript mais estritas.
12. **Verificação do projeto:** `npm run lint` não abre mais o assistente interativo do Next.js sem ESLint configurado. Agora executa validação estática de sintaxe CSS/TS/JS e imports locais; `npm run typecheck` executa o TypeScript; `npm run check` executa ambos.

## Verificações executadas

- `npm run check` — aprovado.
- TypeScript com `noUncheckedSideEffectImports` — aprovado.
- Compilação do CSS pelo Tailwind CLI — aprovada; utilitários `h-9` e `w-9` gerados.
- Parsing dos arquivos CSS com PostCSS — aprovado dentro da validação estática.

## O que ainda depende do ambiente/serviços externos

- **Build de produção:** não foi possível executá-lo neste ambiente Linux porque o ZIP contém o binário SWC para Windows e o ambiente não tinha acesso à internet para obter o binário Linux. Execute `npm run build` no Windows do projeto.
- **Google OAuth:** requer `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` e `AUTH_SECRET` válidos.
- **Neon:** requer `DATABASE_URL` e execução manual de `database/schema.sql`. Conversas, mensagens e anexos são persistidos pelas rotas de API; uma conversa só é criada no banco quando a primeira mensagem é enviada.
- **Inferência:** cada modelo requer endpoint compatível com o contrato descrito no README.
- **Produção pública:** a rota de chat exige autenticação, mas ainda precisa de rate limiting/quota por usuário em uma camada compartilhada (por exemplo, Redis ou banco) antes de exposição pública ampla.

Nenhuma auditoria consegue garantir ausência de todo erro futuro. As verificações acima reduzem erros de sintaxe, imports e tipagem; integrações externas e o build final precisam ser testados no ambiente real.

## Inicialização e novo chat

- A rota autenticada `/app` renderiza o `Workspace`; `/app/models` continua sendo a página de catálogo, respeitando a lista publicada pelo servidor.
- O problema era a própria página `src/app/app/page.tsx` renderizar os cards de Modelos em vez do componente de conversação.
- `?new=1` limpa a conversa selecionada e os estados temporários, aborta uma geração em andamento e volta à URL `/app`. A nova conversa permanece como rascunho no cliente até o envio inicial, evitando registros vazios duplicados no Neon.
- A criação da conversa e a persistência de mensagens continuam sob a rota de chat já autenticada. O histórico e as proteções Auth.js/middleware não foram alterados.
