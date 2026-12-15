# Kyze • Configuração dos responsáveis

Use ambientes separados para homologação e produção. No [painel da Cloudflare](https://dash.cloudflare.com/), entre em Workers & Pages, selecione o Worker do ambiente e abra Settings → Variables and Secrets. Neste guia, **variável** é um valor de configuração e **segredo** é um valor protegido. Guarde os segredos no cofre da equipe. Não envie chaves por chat e não as coloque no Git.

## 1. Cloudflare, domínio e HTTPS

| Serviço e acesso | Configuração e destino | Como conferir | Se ficar pendente |
| --- | --- | --- | --- |
| Cloudflare → Workers & Pages | Confirme os Workers separados `kyze-staging` e `kyze` e a variável `KYZE_ENVIRONMENT`, respectivamente `staging` e `production`. Mantenha as variáveis definidas pela equipe na configuração de cada ambiente para que uma nova versão não as remova. | Compare o endereço e o nome em cada painel. O catálogo, `/healthz` e `/api/me` devem responder. Sem login, a conta deve vir vazia. | A separação de chaves, dados e pagamentos pode ser comprometida. |
| Cloudflare → Bindings | No Worker de produção confirme `ASSETS`, `MARKETPLACE` com classe `Marketplace` e SQLite, e `MEDIA` com o bucket privado `kyze-production-media`. Em homologação use `kyze-staging-media` e um namespace separado. O projeto usa Workers com arquivos estáticos e Durable Objects. Páginas independentes e D1 não são necessários. | Salve e reabra um rascunho de teste após sair e entrar. Envie uma imagem, reordene e confira a leitura com o perfil autorizado. | Sem os vínculos corretos, dados e imagens podem falhar ou misturar ambientes. |
| Cloudflare → Triggers → Cron Triggers | Confirme `*/15 * * * *` em cada Worker. | Confira registros de execução em Observability, inclusive a liberação de chamados inativos e publicações agendadas de teste. | Tarefas agendadas podem atrasar. |
| Registrador e [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) | Delegue o DNS conforme a zona da Cloudflare. Em Settings → Domains & Routes associe o domínio comercial ao Worker correto. Aguarde o certificado ativo. Preencha `PUBLIC_ORIGIN` com a origem HTTPS exata, sem caminho ou barra final. `KYZE_DOMAIN` é o hostname usado apenas na alternativa com Caddy. | Confira HTTPS em janela privada, links canônicos, login, passkey e redirecionamento do checkout no mesmo host. Não aplique cache compartilhado a `/api/*`. | Cookies, autenticação, proteção de origem e retornos do provedor podem falhar. |

## 2. Empresa, contato e e-mail

Use os documentos oficiais e as caixas de entrada controladas pela operadora. Insira os valores abaixo nas variáveis do Worker correspondente.

| Responsável | Variáveis e conteúdo | Conferência e consequência |
| --- | --- | --- |
| Representante legal | `KYZE_LEGAL_NAME` com razão social, `KYZE_LEGAL_ID` com identificação fiscal, `KYZE_BUSINESS_ADDRESS` com endereço institucional e `KYZE_REPRESENTATIVE` com o responsável pela aprovação. | Compare com o cadastro oficial e confira a identificação exibida na Central jurídica. A falta destes dados bloqueia a liberação inicial. |
| Atendimento e privacidade | No provedor de e-mail, crie as caixas de atendimento e privacidade. Confirme os registros DNS indicados pelo provedor. Insira os contatos públicos em `KYZE_SUPPORT_CONTACT` e `KYZE_PRIVACY_CONTACT`. | Envie para cada caixa a partir de uma conta externa, responda e verifique o recebimento. Sem os contatos, falta um canal de atendimento e a configuração jurídica fica pendente. |
| Privacidade e jurídico | `KYZE_CONTROLLER` identifica o controlador e `KYZE_DPO_REVIEW` registra a decisão documentada sobre o encarregado e seu canal. | Confira identificação, contatos e fluxo de uma solicitação de titular. Sem a decisão, a liberação jurídica continua pendente. |

O acesso por e-mail usa senha. A recuperação atual exige um código individual gerado em Segurança. A definição das caixas institucionais não ativa verificação automática de e-mail ou recuperação por link.

## 3. Comissões e alcance comercial

A administração deve aprovar com o financeiro e o jurídico os países, as tarifas, os tributos, as condições de recebimento e as regras de estorno antes de registrar as variáveis.

- `SELLER_SHARE_BPS` é a parte **do profissional** sobre o líquido. Use um inteiro de 1 a 10000. Divida esse valor por 100 para obter o percentual do profissional. A parte da plataforma é o complemento até 100%. Não adote o exemplo de desenvolvimento como decisão comercial.
- `KYZE_COMMERCIAL_RULES` deve conter a definição comercial aprovada, incluindo prazos e regras de repasse e devolução. A configuração textual não altera os cálculos. Confira a correspondência com a retenção técnica de sete dias após conclusão, a apuração de tarifas e impostos e as políticas exibidas.
- `KYZE_AUTHORIZED_COUNTRIES` recebe códigos de duas letras em maiúsculas, separados por vírgula sem espaços. A versão inicial exige `BR`. O recebimento integrado está configurado para Brasil e BRL. A descoberta de profissionais no exterior não libera pagamentos internacionais.

Na homologação compare o valor do pedido e o checkout, confira a parcela exibida ao profissional e reconcilie valor bruto, tributos, tarifa, comissão e repasse com o extrato. Um valor inválido impede o pagamento ou a publicação. Divergência entre texto e cálculo impede a aprovação comercial.

## 4. Revisão jurídica e primeiro proprietário

1. Com as variáveis institucionais e comerciais aprovadas em um ambiente restrito, execute `node scripts/review-policies.js` na raiz do projeto. Envie as minutas e condições à assessoria responsável. O comando só exibe os textos e a impressão digital do conjunto.
2. Após aprovação expressa do conteúdo exato, defina `KYZE_LEGAL_APPROVAL` como `approved`. Na instalação inicial sem equipe, insira a impressão de 64 caracteres aprovada em `KYZE_INITIAL_RELEASE_SHA256`. Se dados ou textos mudarem, confira novamente antes de aprovar. Em instalação com equipe, utilize Jurídico e governança → Documentos para as versões seguintes.
3. Confira na Central jurídica os títulos, versões, vigência, identificação e estado de publicação. Valide o aceite com uma conta de homologação e confira o histórico em Privacidade. Sem a aprovação válida, cadastros ou contratações sujeitos a aceite ficam bloqueados em produção.
4. Para uma base sem equipe, crie no cofre um token aleatório de alta entropia com pelo menos 32 caracteres. Salve-o como segredo `KYZE_OWNER_BOOTSTRAP_TOKEN`. O proprietário autorizado deve entrar na própria conta, acessar `/#equipe`, confirmar o código de conduta e cadastrar a passkey no domínio final. Confirme o acesso na sessão elevada e remova o segredo inicial. Sem esse passo a primeira conta administrativa não pode ser provisionada.

## 5. Stripe

No [Dashboard da Stripe](https://dashboard.stripe.com/), use primeiro a conta de testes. Confirme a aprovação do cadastro da plataforma, do Connect com recebedores no Brasil, do Checkout em BRL, do faturamento e da configuração tributária do Stripe Tax. O checkout solicita endereço de cobrança e imposto incluído. Confirme elegibilidade e custos com o financeiro antes de ativar serviços.

| Local | Valor no Worker | Validação e efeito da ausência |
| --- | --- | --- |
| Stripe → Developers → API keys | Variável `STRIPE_MODE` como `test` em homologação e `live` somente em produção. Segredo `STRIPE_SECRET_KEY` do mesmo modo e da mesma conta do webhook. | Em Governança → Financeiro consulte o saldo em BRL. Confira o modo e compare com o Dashboard. Credenciais ausentes, insuficientes ou incompatíveis impedem as operações. |
| Stripe → Workbench → Webhooks | Crie um destino da conta da plataforma na origem HTTPS do ambiente seguida de `/api/stripe/webhook`. Salve o segredo de assinatura do destino em `STRIPE_WEBHOOK_SECRET`. Confira a versão `2026-11-18.endive` e os eventos abaixo. | Confira entrega assinada, registro único e transição efetiva do pedido. Sem confirmação válida, o retorno do cliente à página não libera o serviço. |
| Stripe → Connect | Complete as verificações de cada recebedor pela Área profissional → Recebimentos. Volte à Kyze e consulte o cadastro novamente. | O recebedor precisa estar ativo para transferências. Sem habilitação, o aceite financeiro fica indisponível. |

Selecione os eventos tratados pelo servidor.

- `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded` e `checkout.session.async_payment_failed`.
- `charge.refunded`, `refund.created`, `refund.updated` e `refund.failed`. A confirmação exige o estorno individual bem-sucedido. O evento da cobrança sozinho pode deixar o pedido retido.
- `charge.dispute.created`, `charge.dispute.closed` e `charge.dispute.funds_withdrawn`. Confira o resultado na Stripe antes de qualquer liberação após uma contestação.
- `invoice.paid`, `invoice.payment_failed` e `customer.subscription.deleted` para os registros correspondentes.

Em homologação valide pagamento aprovado, recusa, expiração, reenvio do mesmo evento, devolução parcial e integral e contestação. Compare os lançamentos individualmente com os registros do provedor. Verifique o repasse em pedido elegível após a retenção. Sem homologação completa, mantenha o modo de produção desativado.

## 6. Google e Apple

Use aplicativos e credenciais separados por ambiente. Substitua `<origem>` pelo valor de `PUBLIC_ORIGIN`.

| Provedor | Onde configurar | Destino na Kyze | Como validar e efeito da ausência |
| --- | --- | --- | --- |
| [Google Auth Platform](https://console.cloud.google.com/auth/clients) | Configure a tela de consentimento, domínio, contatos, páginas legais e cliente OAuth do tipo aplicação web. Cadastre `<origem>/api/identity/google/return` como URI autorizada. | Variável `GOOGLE_CLIENT_ID` e segredo `GOOGLE_CLIENT_SECRET`. | Faça login com uma conta autorizada, saia e repita. Confira recusa e e-mail já usado com outro método. Sem configuração completa o botão fica oculto. |
| [Apple Developer](https://developer.apple.com/account/resources/identifiers/list) | Ative Sign in with Apple no App ID, associe o Services ID, registre o domínio e `<origem>/api/identity/apple/return`. Em Keys, mantenha a chave privada sob controle da equipe e emita o client secret assinado para o Services ID. | Variável `APPLE_CLIENT_ID` com o Services ID e segredo `APPLE_CLIENT_SECRET` com o JWT assinado. Programe a renovação antes do vencimento. | Teste retorno POST no Safari, recusa, acesso recorrente e e-mail privado. Sem os campos o botão fica oculto. Com JWT expirado a autenticação falha. |
