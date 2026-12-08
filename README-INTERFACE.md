# Kyorah Exodum — interface e identidade visual

## Identidade
- Símbolo original da Kyorah preservado em SVG.
- Logotipo KYORAH desenhado com caracteres geométricos em CSS, sem depender de uma fonte externa.
- Assinatura KYORAH FUSION CORE construída com a mesma linguagem geométrica.
- Tipografia geral com pilha local de fontes; nenhuma requisição externa é necessária para renderizar a marca.

## Landing page
- Hero, Manifesto/Fusion Core, Modelos, Ecossistema, EVORIAN e encerramento.
- Componentes React Bits mantidos em `src/components/react-bits`.
- Interação dos canvases preservada por `pointer-events: auto` na camada de fundo.
- Sobreposições atmosféricas nas bordas das seções para suavizar a transição dos backgrounds.
- Navegação compactada em telas menores para evitar CTAs comprimidos.

## Autenticação
- Login e cadastro compartilham `AuthCard` e usam Google OAuth via Auth.js.
- A ação do servidor inicia o OAuth e redireciona para `/app`.
- O botão usa `useFormStatus` para desabilitar envios repetidos e exibir o Banter Loader durante a ação.
- A autenticação por e-mail/senha não está implementada; não é simulada.
- O CSS compartilhado das páginas de autenticação fica em `src/app/globals.css`.

## Verificações
Execute na raiz:

```bash
npm run check
npm run build
```

`npm run check` valida sintaxe/imports locais e faz verificação de tipos TypeScript. O build de produção deve ser executado no ambiente local do projeto, com a versão de Node suportada e dependências instaladas.
