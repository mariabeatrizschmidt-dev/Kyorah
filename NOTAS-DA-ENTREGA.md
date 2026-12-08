# Kyorah Exodum — notas desta entrega

Esta é uma cópia reorganizada e higienizada do ZIP enviado nesta conversa.

## Segurança
- `.env.local` e `.env` foram excluídos. Não coloque credenciais reais no ZIP nem no Git.
- `.env.example` foi mantido como modelo sem credenciais.
- `node_modules`, `.next`, `.git` e arquivos de cache/build foram excluídos para reduzir o tamanho e evitar artefatos de outra máquina.

## Importante sobre o estado do código
Esta entrega não deve ser confundida com uma nova rodada de correções de código. O arquivo `AUDITORIA-CORRECOES.md` já existia no ZIP recebido. Nesta conversa, não foram aplicadas alterações funcionais aos arquivos-fonte nem executados testes de build; portanto, não há aprovação nova de compilação ou integração.

## Preparar no Windows
1. Extraia a pasta do projeto.
2. Copie `.env.example` para `.env.local`.
3. Preencha as variáveis localmente, sem compartilhar os valores.
4. No terminal, execute `npm install`.
5. Execute `npm run check` e depois `npm run build`.
