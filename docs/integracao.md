# Kyze · roteiro de implantação e verificação

A aplicação usa JavaScript ESM e Node 24.15 ou superior. A API atende tanto o servidor Node com SQLite quanto o Worker Cloudflare com SQLite em um Durable Object. A interface usa HTML, CSS e JavaScript, com recursos de imagem no R2 quando configurado. O banco local e o banco do Worker são independentes.

## Publicar o site e recuperar o Owner no Cloudflare

O site pode entrar no ar com os pagamentos desativados. Para recuperar a senha da conta do site, publique primeiro o Worker com a rota de recuperação. Depois execute o bloco **Site Cloudflare** na seção 2. O comando local atua apenas no banco do computador.

### Preparar uma cópia limpa

Abra o PowerShell em uma pasta de trabalho. Os comandos abaixo criam outra pasta e preservam a cópia com as suas edições. A branch de trabalho é `codex/refine-kyze-experience`. Se já tiver integrado essa versão à branch de produção, use a branch de produção no lugar dela.

```powershell
git clone --branch codex/refine-kyze-experience --single-branch https://github.com/srvini6785/kyze.git kyze-publicacao
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível obter a versão da Kyze.' }
Set-Location kyze-publicacao
git log -1 --oneline
node --version
npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw 'Confirme a versão do Node e a instalação.' }
npm.cmd test
if ($LASTEXITCODE -ne 0) { throw 'Corrija os testes antes de prosseguir.' }
npx.cmd wrangler login
npx.cmd wrangler whoami
npx.cmd wrangler deployments list --name kyze
npx.cmd wrangler r2 bucket list
```

Confira a conta e anote a versão ativa do Worker `kyze` antes de continuar. Garanta uma cópia recuperável do banco. O Worker de produção usa o Durable Object `MARKETPLACE`, classe `Marketplace`, instância `kyze`. Preserve esses identificadores e o histórico de migrações para manter os usuários existentes.

### Publicar sem ativar cobranças

1. Confirme se o bucket `kyze-production-media` existe na mesma conta. Se estiver ausente, habilite o R2 no painel Cloudflare, confira os custos e execute uma vez `npx.cmd wrangler r2 bucket create kyze-production-media`. O erro 10042 indica que é preciso habilitar o serviço antes de criar o bucket. A configuração SQLite de staging pertence ao ambiente de testes.
2. Em Workers & Pages, abra **kyze → Settings → Variables and Secrets**. Confira se `PUBLIC_ORIGIN` corresponde à origem HTTPS exata que vai usar para abrir o site e recuperar o Owner, sem barra final. Use `https://kyze.mcviniciussto.workers.dev` se continuar no endereço original. Quando usar um domínio próprio, vincule-o primeiro e mantenha a mesma origem nos comandos. Se houver passkeys cadastradas, recupere o acesso no domínio em que foram criadas antes de migrar.
3. Para a primeira publicação sem pagamentos, confirme que o Worker não tem credenciais live ativas. Confira se a conta suporta a carga de autenticação. O arquivo `wrangler.jsonc` já define `KYZE_ENVIRONMENT=production`. O comando abaixo preserva as demais variáveis do painel. Se usar deploy automático pelo Git, mantenha o mesmo parâmetro `--keep-vars` no comando de produção e confirme a branch configurada. Evite publicar duas versões ao mesmo tempo.

```powershell
$env:PUBLIC_ORIGIN = 'https://kyze.mcviniciussto.workers.dev'
npx.cmd wrangler deploy --config wrangler.jsonc --dry-run --keep-vars
if ($LASTEXITCODE -ne 0) { throw 'O build falhou. A produção não foi atualizada.' }
npx.cmd wrangler deploy --config wrangler.jsonc --keep-vars --var "PUBLIC_ORIGIN:$env:PUBLIC_ORIGIN"
if ($LASTEXITCODE -ne 0) { throw 'Confira o erro de publicação no Cloudflare.' }
Invoke-RestMethod "$env:PUBLIC_ORIGIN/healthz"
Invoke-RestMethod "$env:PUBLIC_ORIGIN/api/me"
Invoke-RestMethod "$env:PUBLIC_ORIGIN/api/catalog"
```

Confira `ok = true` no primeiro comando de verificação, uma resposta JSON sem sessão no segundo e o catálogo no terceiro. Abra o site em uma janela privada, confira os serviços e siga a recuperação abaixo. Se precisar reverter o Worker, abra **Deployments** e escolha a versão anterior compatível. O rollback do código não restaura dados do SQLite nem desfaz operações da Stripe. Antes de reverter, verifique a compatibilidade dos hashes bcrypt e das novas tabelas.

### Ativar pagamentos reais separadamente

**O Stripe Tax recusou a conta de teste da Kyze por causa do país da conta.** Confira a elegibilidade antes de habilitar cobranças. O código exige cálculo fiscal automático. Trocar para chaves live não resolve essa recusa. Para homologar, siga a seção 1 e use o Worker de staging, com outras credenciais e banco separado.

Após a homologação, no Dashboard Stripe em modo live crie o destino `https://kyze.mcviniciussto.workers.dev/api/stripe/webhook` ou use a origem própria. Selecione os eventos da seção 1. Registre no Worker `kyze` a variável `SELLER_SHARE_BPS` com o percentual comercial confirmado. Grave os segredos abaixo nos prompts privados do Wrangler. Configure `STRIPE_MODE=live` por último nas variáveis do Worker e publique essa configuração. Nunca use uma chave de teste em produção.

```powershell
npx.cmd wrangler secret put STRIPE_SECRET_KEY --name kyze
npx.cmd wrangler secret put STRIPE_WEBHOOK_SECRET --name kyze
```

Verifique o painel Financeiro, a entrega dos eventos e o vínculo Connect de cada profissional no ambiente live. O código só libera o pedido após a confirmação assinada. Uma prévia do GitHub ou o commit na branch não equivale à publicação da produção.

## 1. Pagamento único em BRL

O profissional cadastra o valor em centavos. A Kyze compara o anúncio publicado com a proposta na solicitação e grava uma cópia imutável do escopo, título, prazo e preço no pedido. No aceite, grava a conta Connect do profissional e a participação acordada. O cliente envia somente o identificador do pedido ao Checkout. A API aceita apenas quem contratou o serviço. Não foram criadas assinaturas comerciais.

1. Instale com `npm ci`. Use uma instalação de teste com banco e credenciais separados. Copie [o modelo](../.env.example) para `.env` e preencha no ambiente privado. O Node lê o arquivo com `node --env-file=.env src/server.js`. Em desenvolvimento local, use `PUBLIC_ORIGIN=http://127.0.0.1:3000`.
2. Substitua imediatamente qualquer chave secreta exposta. Configure `STRIPE_SECRET_KEY` de teste, `STRIPE_MODE=test`, `STRIPE_WEBHOOK_SECRET` do destino correto, `PUBLIC_ORIGIN` e `SELLER_SHARE_BPS`. O valor 9000 é exemplo para simulação e representa 90% do líquido. Confirme o percentual comercial antes da publicação. O Checkout hospedado dispensa chave pública no navegador.
3. No Worker de homologação, use a configuração de staging. Configure os valores privados por Secrets, por exemplo `npx wrangler secret put STRIPE_SECRET_KEY --config wrangler.staging.jsonc` e `npx wrangler secret put STRIPE_WEBHOOK_SECRET --config wrangler.staging.jsonc`. Defina a origem HTTPS exata, o modo e a participação nas variáveis desse ambiente. O Worker marcado como produção recusa pagamentos de teste.
4. Ative Connect para a plataforma. Aprove o perfil do profissional pelo painel e abra **Área profissional → Recebimentos → Conectar ou verificar Stripe**. Conclua o cadastro hospedado e clique novamente para consultar a capacidade de recebimento. A API cria uma conta recipient brasileira, com painel Express, vinculada ao usuário autenticado. O cliente nunca escolhe o destinatário.
5. Configure eventos de snapshot da conta da plataforma no destino HTTPS `/api/stripe/webhook`, versão `2026-11-18.endive`. Para desenvolvimento, use `stripe listen --forward-to http://127.0.0.1:3000/api/stripe/webhook` e o segredo gerado por essa execução. Um evento genérico da CLI não contém a referência de um pedido local. Para liberar um pedido, pague a sessão gerada pela própria Kyze.
6. Registre `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.deleted`, `charge.refunded` e `charge.dispute.created`. O servidor valida os bytes originais por HMAC-SHA256 e compara a assinatura em tempo constante, com tolerância de cinco minutos. Evento e efeitos são gravados na mesma transação. Uma falha reverte ambos para permitir reentrega.
7. Solicite um serviço como comprador. Aceite como profissional e pague como comprador. O redirect não altera a autorização. Somente uma sessão concluída e paga, com referência, moeda, valor e cálculo fiscal conferidos, inicia o serviço. Atualize Pedidos para ver a confirmação. A fatura hospedada fica acessível apenas ao comprador após o evento de pagamento da fatura. Eventos de assinatura ficam no histórico financeiro e não liberam serviços.
8. O Owner confirma o repasse em **Equipe → Financeiro**. A fila exige conclusão há pelo menos sete dias, perfil aprovado, pedido pago e ausência de bloqueio. O servidor consulta novamente o PaymentIntent e o saldo disponível. Calcula a parcela em centavos com arredondamento para baixo, descontando as tarifas e o imposto do preço. A reserva e a chave de idempotência impedem repetir o repasse. Uma tentativa incerta há mais de 23 horas exige conciliação manual no Dashboard. Contestações, estornos parciais e reversões de transferências já feitas exigem análise da equipe. Não há débito automático do profissional após um repasse.

### Tributação e produção

O preço exibido é o total contratado, com eventual imposto incluído. O checkout solicita endereço de cobrança e Stripe Tax. Configure o código fiscal padrão e as inscrições válidas da operação com seu responsável fiscal. A Stripe só recolhe imposto nas jurisdições cadastradas. A fatura de pagamento da Stripe não implementa emissão de NFS-e pela Kyze.

Na homologação de 14/12/2026, a conta de teste recusou configurações, inscrições, cálculo e Checkout com Stripe Tax por indisponibilidade para o país da conta. Não houve cálculo tributário válido. Confirme a elegibilidade com [o suporte da Stripe](mailto:stripe-tax-support@stripe.com) e [consulte a cobertura](https://docs.stripe.com/tax/supported-countries). Não altere o país artificialmente. Se necessário, valide uma alternativa fiscal adequada antes de liberar pagamentos reais.

Para produção, use outro banco, credenciais e contas Connect do modo live, origem HTTPS definitiva e segredo exclusivo do endpoint live. Configure `STRIPE_MODE=live` e `KYZE_ENVIRONMENT=production` somente após validar cadastro, tributação, taxas, reembolsos, controle de acesso e conciliação. O modo live é recusado em staging. Nunca copie pedidos pagos em teste para o ambiente real. Em caso de incidente, suspenda novos checkouts retirando a chave de API, mantenha a entrega dos webhooks assinados dos pedidos existentes e concilie antes de restaurar o serviço. Os dados históricos do gateway anterior continuam preservados, sem novas chamadas ao provedor antigo.

## 2. Recuperação do Owner

O comando só aceita o Owner ativo que já existe. Ele não cria um Owner, não troca a conta de destino e não remove a passkey. Execute em terminal privado sem gravação. O segredo temporário gerado tem 24 bytes aleatórios e aparece uma vez. Para digitar a própria senha, defina `OWNER_TEMP_PASSWORD` apenas no ambiente do processo por um gerenciador de segredos. São aceitos 12 a 128 caracteres. Remova essa variável em seguida.

### Banco local ou VPS

Defina o caminho do banco existente e confira se corresponde ao ambiente desejado.

```powershell
$env:DATABASE_FILE = (Resolve-Path .\data\kyze.sqlite).Path
node scripts/reset-owner.js local
```

No contêiner da instalação Node use `docker compose exec app node scripts/reset-owner.js local`. A chave de recuperação do Worker não é usada nesse modo.

### Site Cloudflare

Execute somente depois que o Worker com a nova versão da API estiver publicado. Configure no Worker a mesma origem HTTPS do site, sem barra final. Confirme o nome do Worker antes de gravar o segredo. Não execute dois resets simultâneos. A criação e a exclusão do segredo publicam versões do Worker, portanto aguarde o fim de outros deploys. No PowerShell da pasta do projeto, gere uma autorização descartável e envie apenas o resumo com validade de 15 minutos.

```powershell
$env:PUBLIC_ORIGIN = 'https://kyze.mcviniciussto.workers.dev'
$env:OWNER_RESET_TOKEN = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$autorizado = $false
try {
  $resumo = node scripts/reset-owner.js grant
  if ($LASTEXITCODE -ne 0 -or $resumo -notmatch '^[a-f0-9]{64}\.\d{13}$') { throw 'Falha ao preparar a autorização.' }
  $resumo | npx.cmd wrangler secret put OWNER_RESET_GRANT --name kyze
  if ($LASTEXITCODE -ne 0) { throw 'Não foi possível autorizar o Worker.' }
  $autorizado = $true
  node scripts/reset-owner.js worker
  if ($LASTEXITCODE -ne 0) { throw 'A recuperação não foi confirmada. Confira o Worker e o Owner ativo.' }
} finally {
  Remove-Item Env:OWNER_RESET_TOKEN -ErrorAction SilentlyContinue
  Remove-Item Env:OWNER_TEMP_PASSWORD -ErrorAction SilentlyContinue
  if ($autorizado) {
    npx.cmd wrangler secret delete OWNER_RESET_GRANT --name kyze
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Exclua OWNER_RESET_GRANT no painel do Worker.' }
  }
}
```

Se o domínio ativo for outro, ajuste a origem e confirme a configuração do servidor. Mantenha o token fora da linha de comando e dos logs. O CLI envia o hash por HTTPS. A autorização é consumida atomicamente e a rota fica inativa sem o segredo. Se a senha temporária for perdida, aguarde o prazo expirar antes de uma nova autorização.

Entre com o e-mail do Owner e a senha temporária em até 30 minutos. Salve uma senha definitiva diferente. Até a troca, só a consulta de sessão, a troca e a saída são permitidas. O acesso administrativo continua exigindo a passkey. Gere um novo código de recuperação da conta e confira a trilha de auditoria. O reset revoga sessões comuns, sessões de equipe, desafios, códigos e convites pendentes emitidos ou recebidos pelo Owner. Todos os tokens do console legado são descartados porque o console usa nomes livres de operador.

Após o uso, remova o segredo remoto e, se quiser retirar o CLI, exclua [scripts/reset-owner.js](../scripts/reset-owner.js) e remova o COPY de scripts do Dockerfile. Para remover também a rota desativada, retire o bloco `/api/owner-reset` e a importação de `remoteReset` em [src/api.js](../src/api.js) e a função em [src/recovery.js](../src/recovery.js). Preserve as rotinas de hash e troca obrigatória. Refaça o build e publique a versão revisada.

## 3. Equipe

| Cargo | Permissões de referência |
|---|---|
| Moderação | Analisar perfis e anúncios, atender chamados autorizados e consultar disputas |
| Supervisão existente | Acompanhar a fila, pesquisar usuários, auditar e mediar disputas conforme as concessões |
| Administração | Indicadores, busca de usuários, conteúdo, categorias, atendimento, auditoria, gestão de moderadores |
| Owner | Todas as operações, inclusive gestão de cargos, parâmetros do ambiente e repasses Stripe |

As permissões persistidas são limitadas pela lista do cargo. Cada operação protegida exige sessão comum e sessão de equipe compatíveis. O Owner não pode ser removido ou rebaixado pelo painel. Configurações sensíveis são consultadas no painel e alteradas no ambiente de hospedagem. A equipe usa uma barra lateral própria com grupos, busca de seção, avisos de filas e menu de conta.

## 4. Cliente e profissional

O menu mostra primeiro as ações frequentes e expande para as demais. O cliente acompanha compras e favoritos. O profissional gerencia perfil, anúncios, imagens, atendimento, vendas e recebimentos. A barra inferior fica ao alcance do polegar, e a barra compacta de desktop preserva espaço para a lista de pedidos. No celular, deslizar da borda esquerda volta após navegação interna. Há navegação por teclado e pelo botão de menu, sem depender do gesto. O sistema pode desativar as transições.

## 5. Sistema visual

Os [tokens CSS](../web/style.css) usam HSB com matiz em graus e saturação e brilho em porcentagem. Para obter sRGB, calcule C = B × S, X = C × (1 − |(H/60 mod 2) − 1|) e m = B − C, com S e B entre 0 e 1. Escolha a ordem de C, X e 0 pelo setor de H, some m, multiplique por 255 e arredonde cada canal.

| Variável | Cálculo H, S e B | HEX |
|---|---|---|
| `--primary` | 245°, 75%, 70% | #382DB3 |
| `--action` | 245° − 137,5° = 107,5°, 75%, 95% | #62F23D |
| `--tint` | 245°, 61,8%, 81% | #5A4FCF |
| `--deep` | 245°, 75%, 70% × 0,382 = 26,74% | #151144 |
| `--link` no claro | 107,5°, 75%, brilho ajustado para 38% | #276118 |

O verde original tem contraste de 1,47 para 1 sobre branco. O ajuste dos links no tema claro elevou a relação para 7,48. A relação entre verde e índigo escuro é 11,95. Branco sobre a cor principal alcança 9,57 e sobre o tom claro, 6,08. A aba ativa de Pedidos usava branco sobre lavanda no modo escuro, com relação de 1,76. Agora usa branco sobre o índigo principal. Os tokens de texto secundário têm relação mínima de 6,24 sobre os neutros testados.

A escala de espaçamento usa 4, 8, 12, 16, 24, 32 e 48 px. Os raios principais são de 12 e 22 px. A família sem serifa usa fontes disponíveis no dispositivo. O destaque do título usa Georgia. Não há download de fontes. A navegação responde em 240 ms e respeita a preferência de redução de movimento.

## Auditoria e controles

| Risco identificado | Correção no código |
|---|---|
| Cobranças duplicadas ou liberação por redirecionamento | [Reserva e conciliação em src/stripe.js](../src/stripe.js) e transação idempotente por evento, sessão e lançamento |
| Confiança em preço, conta ou participação enviados por terceiros | [Condições congeladas no aceite em src/requests.js](../src/requests.js) e vínculo com o comprador na consulta SQL |
| Permissão adulterada ou acesso indevido ao Owner, CWE-862 e CWE-639 | [Interseção de permissões e regras do alvo em src/team.js](../src/team.js), revogação da sessão elevada ao mudar de cargo |
| Sessões sobrevivendo à recuperação, CWE-613 | [Invalidação transacional em src/recovery.js](../src/recovery.js), rotação do cookie e acesso limitado até a troca |
| Tentativas repetidas, CWE-307 | [Limites por IP e bloqueio progressivo por conta em src/api.js](../src/api.js), com incremento após cinco falhas |
| XSS e CSRF, CWE-79 e CWE-352 | Escape na renderização, CSP sem scripts externos, validação de origem e tipo, cookie HttpOnly e SameSite, Secure em HTTPS |
| Injeção SQL, CWE-89 | Parâmetros vinculados e listas fechadas para identificadores e operações |
| Build sem dependências do servidor | [Dockerfile](../Dockerfile) usa o lockfile e instala as dependências de execução. O backup temporário usa tmpfs em [compose.yaml](../compose.yaml) |

As senhas novas usam bcrypt com custo 12, salt independente e entrada SHA-384 em base64 com domínio próprio para evitar o truncamento em 72 bytes. Senhas antigas com scrypt continuam verificáveis até serem trocadas. A trilha de equipe e o diário de pagamentos têm gatilhos que rejeitam alterações e exclusões. Uma pessoa com controle administrativo do banco ainda pode alterar o esquema. Exporte eventos para um destino separado com retenção protegida e acesso mínimo, sem incluir senhas, credenciais, corpos de webhook ou URLs privadas.

## Hardening e limites operacionais

- No [Worker](../src/worker.js), exija HTTPS e TLS 1.3 também na borda. Valide o acesso de webhooks e clientes reais antes da mudança. Na VPS, [Caddy](../Caddyfile) aceita TLS 1.3. Mantenha a porta Node privada e só confie nos cabeçalhos do proxy conhecido. [O servidor](../src/server.js) e o Worker aplicam CSP, proteção de enquadramento, HSTS em HTTPS e nosniff.
- O armazenamento do Durable Object é cifrado pelo provedor. Na VPS, habilite AES-256 no volume do banco, incluindo WAL, snapshots, backups e swap. O SQLite local grava arquivos comuns. A aplicação não verifica a criptografia do disco. Mantenha chaves de backup separadas e ensaie uma restauração em uma cópia.
- Restrinja o console legado ao túnel local e desative-o se desnecessário. Execute sem root, fixe a imagem por digest na implantação, remova capacidades desnecessárias e monitore dependências e latência de bcrypt no plano do Worker. Teste a carga e a disponibilidade do adaptador de mídia no ambiente de destino.
- Acompanhe tentativas bloqueadas, falhas de webhook, divergências de valor e saldos negativos. Implante limites complementares no proxy. Use credenciais Stripe restritas quando compatíveis com Checkout, Connect e transferências. Nunca publique arquivos de ambiente ou diretórios de dados.
- Referências de controle para revisão contínua incluem OWASP ASVS, OWASP Top 10, NIST SP 800-63B e NIST SP 800-53 AC-6, AU-9, SC-8 e SC-28. Esta revisão não certifica conformidade.

## Código e testes

| Área | Arquivos completos |
|---|---|
| Configuração | [package.json](../package.json), [package-lock.json](../package-lock.json), [.env.example](../.env.example), [.dockerignore](../.dockerignore), [hospedar.sh](../hospedar.sh), [README.md](../README.md) |
| Dados e financeiro | [src/schema.js](../src/schema.js), [src/requests.js](../src/requests.js), [src/stripe.js](../src/stripe.js), [src/ops.js](../src/ops.js), [src/console.js](../src/console.js) |
| Acesso e APIs | [scripts/reset-owner.js](../scripts/reset-owner.js), [src/recovery.js](../src/recovery.js), [src/api.js](../src/api.js), [src/team.js](../src/team.js), [src/server.js](../src/server.js), [src/worker.js](../src/worker.js) |
| Interface | [web/index.html](../web/index.html), [web/app.js](../web/app.js), [web/team.js](../web/team.js), [web/style.css](../web/style.css) |
| Testes | [test/stripe-recovery.test.js](../test/stripe-recovery.test.js), [test/palette.test.js](../test/palette.test.js), [e2e/kyze-panels.spec.js](../e2e/kyze-panels.spec.js), [e2e/ticket-panel.spec.js](../e2e/ticket-panel.spec.js), [playwright.config.js](../playwright.config.js) |

Execute `npm test` e `node scripts/build-assets.js`. Para repetir as verificações de navegador, use Chromium instalado pelo Playwright ou defina `KYZE_CHROME` com o caminho do executável do Chrome para o projeto Chromium Desktop. Use `npx playwright test --project="Chromium Desktop" e2e/kyze-panels.spec.js e2e/ticket-panel.spec.js`.

- [x] Compra em BRL simulada, associações de conta, preço adulterado, repasse líquido, fatura e estorno.
- [x] Assinatura ausente ou antiga, repetição de eventos, moeda e valor verificados no código, fatura e cancelamento.
- [x] Recuperação do Owner em SQLite descartável, senha obrigatória, auditoria, revogação de sessões e autorização remota de uso único.
- [x] Sessões de teste para Mod, Admin e Owner, proibição de promoção indevida e respostas 403.
- [x] Layout em Chrome, 320 a 1920 px, temas claro e escuro, navegação por teclado e contraste nos cenários exercitados.
- [ ] Confirmar a situação tributária da conta. Completar um pagamento no sandbox com o [cartão de teste da Stripe](https://docs.stripe.com/testing), aguardar o webhook real e reenviá-lo.
- [ ] Concluir o onboarding Connect e reconciliar uma transferência com saldo disponível no sandbox.
- [ ] Validar passkeys físicas em cada cargo, gesto de voltar em dispositivos reais, Firefox, Safari e novas referências visuais. Os testes locais não cobrem todas as combinações de conteúdo dinâmico.
- [ ] Homologar o build de contêiner, TLS, criptografia do volume, restauração e implantação no ambiente de destino antes da produção.
