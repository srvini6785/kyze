# Roteiro de validação: chamados e anúncios

## Pré-requisitos

- Node.js 24.15 ou superior.
- Dependências instaladas com `npm ci`.
- Para navegador: `npx playwright install chromium` (uma vez).
- Para carga: k6 instalado e um ambiente de staging isolado, com HTTPS, contas descartáveis e chamados de teste.

## Suíte automatizada

```powershell
npm test
npm run test:e2e
npm audit --audit-level=high
```

Ou rode as duas suítes de aplicação em sequência:

```powershell
npm run test:all
```

Os testes Node sobem um Worker local com SQLite temporário e cobrem RBAC, isolamento de sessão, criação e edição de rascunho, ciclo de revisão de anúncio, ações de anúncio, privacidade de nota interna e concorrência de atribuição. Os testes Playwright usam APIs simuladas para validar a resposta visual e a ausência de rolagem horizontal em 320, 375, 768, 1024, 1440 e 1920 px. O painel de tickets também é percorrido em tema claro e escuro.

## Validar manualmente a disputa por um chamado

1. Use duas contas de equipe ativas, em dois navegadores/perfis separados. A conta deve ter `moderation.tickets.claim`.
2. Abra a mesma fila e localize um chamado com estado **Aberto**.
3. Clique em **Assumir** nas duas sessões quase ao mesmo tempo.
4. Uma sessão deve abrir a conversa e mostrar o responsável atual. A outra deve receber aviso com o nome de quem assumiu e o horário, sem abrir ações de resposta.
5. Atualize a fila nas duas sessões. O responsável deve continuar consistente.
6. Na sessão vencedora, valide resposta, nota interna, transferência e devolução à fila. Confirme que o cliente não vê a nota interna.

Para um teste rápido só no backend, `npm test` inclui duas claims paralelas sobre o mesmo ticket e exige exatamente uma resposta 200 e uma 409.

## Teste de carga em staging

O script `scripts/tickets-load.k6.js` cria tickets e tenta assumi-los usando cookies de contas descartáveis. Ele bloqueia o hostname de produção conhecido e exige HTTPS mais uma confirmação explícita de staging. O modo de criação de rascunhos de anúncios é opcional (`KYZE_RUN_SERVICE_POSTS=true`). A execução gera registros; use somente base de teste e limpe os dados de teste depois.

Exemplo no PowerShell, preenchendo somente dados de staging:

```powershell
$env:KYZE_STAGING_URL='https://kyze-staging.exemplo.test'
$env:KYZE_RUN_CONFIRM='I_CONFIRMED_STAGING_DATA'
$env:KYZE_CUSTOMER_COOKIE='kyze=<cookie descartável>'
$env:KYZE_STAFF_COOKIES='kyze=<cookie de equipe descartável>'
$env:KYZE_VUS='10'
$env:KYZE_DURATION='1m'
k6 run scripts/tickets-load.k6.js
```

Não use cookies de produção e não rode carga no Worker público. Para misturar criação de anúncio, configure também `KYZE_PROFESSIONAL_COOKIE` e `KYZE_RUN_SERVICE_POSTS=true`.

## Limites da validação atual

- Playwright foi executado somente em Chromium local; Firefox, WebKit/Safari, Edge, iOS e Android ainda não foram executados.
- Não houve homologação de carga em staging. k6 não estava instalado no ambiente desta rodada e nenhuma carga foi enviada à produção.
- Upload, compressão, preview e armazenamento de imagens não existem na arquitetura atual e dependem de um bucket de mídia com política de tamanho, MIME real, inspeção e expiração. O fluxo de serviços testado é textual.
- A matriz visual mede overflow e navegação dos fluxos cobertos; não é uma auditoria manual de todas as páginas, combinações de leitor de tela ou Lighthouse.