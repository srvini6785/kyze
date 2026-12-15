# Validação do Kyze em staging

Data da execução: 10/12/2026, horário de São Paulo.

## Ambiente

- Staging: https://kyze-staging.mcviniciussto.workers.dev
- Worker kyze-staging, Durable Object SQLite e variáveis isolados da produção.
- Versão ativa: 00715893-eefe-4ab7-8975-4d301650eef9.
- Cron configurado em */15 * * * *. Evento remoto confirmado em 2026-12-11T00:00:17Z, equivalente a 21:00:17 em São Paulo, com released=0.
- Produção não recebeu deploy ou alteração. Rollback preservado: de95056b-e3a3-4fd2-8b19-b917f7791fc2.

A conta Cloudflare recusou a criação do bucket R2 com erro 10042. O upload no staging usou o armazenamento temporário no Durable Object SQLite, com cota global de 128 MiB. A configuração de binding R2 está pronta, mas falta habilitar R2 na conta e criar kyze-staging-media. O caminho testado em staging funciona sem R2.

## Carga k6 contra a versão final

- Pico de 20 usuários virtuais, 100 iterações.
- 281 requisições, 0 falhas HTTP, 280 verificações aprovadas.
- p95 705,29 ms; p99 773,03 ms; máximo 847,79 ms.
- Média 191,11 ms, aproximadamente 43,7 requisições por segundo.
- A amostra foi curta e não prevê capacidade para milhares de usuários ou operação de longa duração.

## Tickets

O SQL executado para atribuir um chamado fica em src/team.js. Ele insere o claim apenas para um ticket existente com status Aberto, sem claim anterior. ticket_claims possui chave primária por ticket, e o bloco roda dentro do Durable Object SQLite usado pelo staging.

~~~sql
INSERT INTO ticket_claims(ticket,operator,claimed_at,last_activity)
SELECT id,?,?,? FROM tickets
WHERE id=? AND status='Aberto'
  AND NOT EXISTS(SELECT 1 FROM ticket_claims WHERE ticket=tickets.id)
ON CONFLICT(ticket) DO NOTHING
~~~

- 25 requisições HTTP simultâneas de atendentes diferentes produziram um 200 e 24 conflitos 409. O estado final guardou um único responsável.
- A suíte Node serial passou 11/11. O teste deixa um claim com 25 horas de inatividade e invoca o mesmo handler agendado, confirmando liberação e evento de auditoria.
- O evento Cron remoto foi observado no Worker e registrado por /healthz. O caminho de liberação expirado foi exercitado no handler agendado local.
- O back-end confirma permissões e o ticket em cada ação.

## Upload de imagens

O Playwright abriu o staging, autenticou uma conta sintética, criou um rascunho, enviou duas imagens, mostrou a galeria, reordenou e removeu os arquivos, confirmou bloqueio de leitura sem sessão e limpou o rascunho. O smoke terminou com OK após o deploy final.

No cliente, o teste cobre selecionar imagem, pré-visualizar, reordenar e remover. A validação de assinatura de arquivo, stripping de EXIF, ownership e cota tem testes unitários. A ligação real com bucket R2 permanece pendente.

## Playwright, axe e responsividade

Matriz final: 51 aprovados, 24 ignorados e zero falhas, distribuídos por 75 casos. Chromium Desktop, Firefox Desktop, WebKit Desktop, Pixel 7 emulado e iPhone 13 emulado executaram os casos aplicáveis.

- axe nos caminhos de catálogo, login e serviço, mais teclado do combobox.
- Layout de mensagens, pedidos, configurações, atendimento, perfil, editor e formulários.
- Atendimento com sucesso, conflito e visão da conversa.
- Tema claro/escuro e textos longos sem overflow.
- API indisponível com opção de tentar novamente, atraso acima do limite de 12 s, sessão expirada sem perda do texto e duplo clique sem envio duplicado.
- Viewports desktop de 320, 375, 768, 1024, 1440 e 1920 px. Telefones foram verificados nos viewports emulados próprios.
- Os 24 ignorados são capturas da landing/formulário reservadas ao Chromium Desktop e testes de resiliência reservados a Chromium. Capturas esperadas estão em e2e/__screenshots__/Chromium-Desktop.

## Lighthouse e dependências

Uma execução do Lighthouse na landing da versão final registrou:

- Performance 99, Acessibilidade 100, Boas práticas 100 e SEO 66.
- LCP 1,1 s, FCP 0,9 s, Speed Index 1,3 s, TBT 120 ms e CLS 0.
- SEO reduzido porque o staging responde X-Robots-Tag: noindex, nofollow. Esse valor é intencional no ambiente de testes e não mede SEO de produção.
- Não houve coleta de INP real nem aparelhos físicos. São resultados de laboratório em uma única execução.
- npm audit --audit-level=low: 0 vulnerabilidades.

O staging também respondeu com CSP, HSTS, X-Content-Type-Options: nosniff, Referrer-Policy e Permissions-Policy.

## Pendente antes de produção

1. Habilitar R2 na conta Cloudflare, criar buckets separados de staging e produção e repetir a homologação de mídia na binding real.
2. Fazer carga longa com rampa e quantidade de usuários compatíveis com o lançamento.
3. Verificar aparelhos físicos, leitor de tela, Edge, rede offline e falhas de rede reais.
4. Conferir backup operacional, variáveis, logs, alertas e o plano de rollback.
5. Promover somente após revisão e autorização expressa. Produção segue intacta.