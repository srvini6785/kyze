# Worklog — Kyze

## 2026-12-09 — rodada de refinamento
- Mantida a marca, a cena 3D e o fluxo atual do catálogo.
- Criado favicon quadrado a partir do símbolo existente e incluído na entrega estática.
- Adicionado componente combobox acessível com select nativo sincronizado.
- Criados o tema claro refinado e o toggle de tema com suporte ao sistema e a movimento reduzido.
- Ligados favoritos autenticados ao painel da conta e incluído o link do Discord oficial no cabeçalho.
- Refinados estados dos campos, botões, menus, feedbacks, scrollbars e transições.
- Validação final: 3/3 testes, build estático, sintaxe dos scripts e viewport 320–3840 px.

## 2026-12-09 — correção de responsividade
- Ajustados os limites do wordmark no cabeçalho e no rodapé e reorganizados os cards de categoria em duas colunas no celular estreito.
- Removido o contorno azul indevido que surgia quando uma rota dava foco ao conteúdo principal.
- Conferidos os layouts locais em 320 px e 1280 px.

## 2026-12-09 — análise do backlog de painéis
- Revisadas as 22 páginas do material e conferida a implementação atual do Kyze.
- Identificado console genérico de equipe na VPS, sem RBAC; banco desse console é diferente do banco do Worker publicado.
- Preparadas matriz de lacunas (G0) e ADR proposta de fonte de dados e acesso privilegiado (G1).

## 2026-12-09 — painéis de cliente, profissional e equipe (G2)
- Preservadas a marca, as rotas públicas, a cena 3D, o tema e a stack atual.
- Adicionadas telas operacionais por função com permissões aplicadas no servidor; integração ao Durable Object usado pelo site Worker.
- Passkeys para ativação/entrada da equipe, convites por conta com expiração, revogação, fila de chamados e trilha append-only.
- Administração de categorias passou a refletir no catálogo público; ações de revisão/suspensão de perfis e anúncios ficam auditadas.
- Financeiro real continua desabilitado; convites são entregues fora da plataforma enquanto não houver provedor de e-mail.
- Testes de RBAC, vínculo de sessão à conta, vínculo do convite e concorrência de claims: aprovados (4/4 na suíte).

## Publicação G2
- Commit 256ebad enviado ao branch remoto codex/refine-kyze-experience.
- Wrangler publicou a versão 125c2569-9bc7-4af1-a70f-fdd990033c4f em https://kyze.mcviniciussto.workers.dev.
- Checagem ao vivo: health 200, catálogo com 21 categorias, módulo /team.js 200 e equipe sem sessão 401.
- Segredo de bootstrap ausente na conta; o painel privilegiado segue fechado até o titular provisioná-lo.

## 2026-12-09 — ajuste da passkey integrada
- Fixado authenticatorAttachment=platform para orientar o navegador a usar Windows Hello ou um gerenciador de passkeys no aparelho.
- Mensagens nativas de timeout/cancelamento agora são explicadas em português; a página informa que o cadastro não foi ativado.
- Chrome com Google Password Manager é documentado como opção; código TOTP do Google Authenticator continua fora do fluxo.
- Suíte 6/6, npm audit 0 vulnerabilidades e Wrangler dry-run aprovados.

## Publicação do ajuste de passkey
- Commit c5b3917 publicado no branch de trabalho; Worker versão ca850f1a-76aa-48e2-8f42-e531eb65f9bd.
- Verificação remota confirmou endpoint de saúde 200, asset web/team.js atualizado e proteção de sessão ativa.

## 2026-12-09 — compatibilidade de passkey
- residentKey agora é preferencial para compatibilidade; authenticatorAttachment=platform e userVerification=required foram mantidos.
- Autenticação usa allowCredentials vinculadas à conta, preservando o vínculo do login.
- Cloudflare Worker publicado na versão 23141d92-27a8-4a63-89b2-d2cc9c74bdef; endpoint /healthz verificado com resposta 200.

## 2026-12-09 — organização do painel da equipe
- Tela longa agrupada em menu lateral e páginas focadas para visão geral, moderação, atendimento, catálogo, equipe e auditoria.
- A navegação respeita as permissões existentes e mantém ações e estados de formulários.
- Cloudflare publicou a navegação reorganizada na versão fc62da00-a62a-4593-9912-83ef0a36df25; health e os módulos atualizados verificados ao vivo.

## 2026-12-09 — shell do painel
- Isolada a navegação administrativa da navegação pública para tornar a mudança de contexto visível; identidade, tema e rotas públicas continuam preservados.

## 2026-12-09 — atendimento e fluxo de anúncios
- Raiz confirmada: o render do painel comparava `assignedTo` com `access.userId`, que não era o campo emitido para a equipe (`access.staff.userId`); além disso, a ação de assumir limpava o ticket selecionado. Agora o ID é normalizado e a conversa abre após o claim.
- Claim foi mantido/fechado em operação SQL condicional dentro de transação, com conflito nomeado, data de atribuição, idempotência do próprio responsável e auditoria. Foram adicionados estados, polling de fila, timeout de 24 h, leitura de histórico e ações autorizadas no servidor.
- A tela de tickets virou espaço de trabalho em duas colunas com fallback empilhado em telas estreitas; inclusão de cliente, prioridade, status, mensagens, nota interna, transferência e encerramento.
- Ciclo textual de serviços: endpoints de pausa, republicação, duplicação e exclusão protegida; registro de estado e motivo da revisão; testes de análise, rejeição, reenvio e publicação.
- Testes locais: npm test (8/8), Playwright Chromium (3/3), npm audit (0 vulnerabilidades). Verificações E2E medem overflow em seis larguras e tema claro/escuro no painel.
- Limitações sem validação: carga k6 em staging (k6 ausente e staging não fornecido), Firefox/WebKit/Edge e aparelhos móveis reais. Upload e compressão de imagem requerem bucket externo ainda não configurado. Não foi feita alegação de Lighthouse 90+.
- Procedimentos de QA manual, comandos e limites estão em docs/ticket-and-service-qa.md.
## 2026-12-10 — staging, cron e mídia de serviço
- Criada configuração de staging separada (Worker/namespace Durable Object SQLite/binding R2) e runbook de deploy, promoção e rollback; produção explicitamente congelada.
- Cron agendado para processar claims de chamados inativos de 24 h e instrumentado com contagem sem PII.
- Criado pipeline R2 com assinatura de arquivo, parsing de estrutura e dimensões, remoção de EXIF e outros metadados, limites e autorização por dono. A tela de rascunho tem dropzone, previews, compressão, retry, barra de progresso, ordem, remoção e galeria responsiva.
- Concorrência local de 25 atendentes: um claim aceito, 24 conflitos; handler agendado local limpou o claim com 25 horas. Testes de upload locais passaram (2/2).
- Próximos passos: validar instalação de dependências/browser, rodar matriz E2E/axe, staging real, Cron ao vivo, k6, Lighthouse e auditoria.
- Revalidação de staging. R2 recusou provisionamento com código 10042. CSP permite prévias blob apenas em imagens. Falhas no Cron passam a sinalizar erro ao agendador.

## 2026-12-10 — validação real de staging
- Staging publicou com namespace SQLite próprio. Upload de imagens no fluxo real passou usando fallback limitado em Durable Object, já que Cloudflare R2 retornou código 10042 e requer habilitação da conta.
- k6 contra staging: 20 VUs, 281 requests, zero falhas, 280 checks aprovados, p95 666,7 ms.
- Playwright em staging autenticou usuário de teste, criou rascunho, enviou duas imagens, reordenou/removeu, validou leitura privada e limpou rascunho.
- Cron real observado no endpoint de saúde após frequência temporária de 1 minuto, depois voltou a 15 minutos. 25 atendentes concorrentes: 1 claim e 24 conflitos, teste repetido isoladamente.
- npm audit sem vulnerabilidades. Matriz axe em Chromium/Firefox e teclado em Chromium/Firefox/WebKit aprovada depois de reduzir movimento e fixar esquema de cor. Matriz completa e Lighthouse ainda em execução.
## 2026-12-10 — encerramento da validação em staging
- Deploy final de staging db75469e-e8e6-46eb-8998-65a2a61afd21, com Cron */15 * * * *; execução remota confirmou evento em 23:45:04 UTC (released=0).
- Playwright completo: 47 aprovados, 8 capturas ignoradas por serem referência exclusiva do Chromium Desktop; Chromium, Firefox, WebKit e emulações Pixel 7/iPhone 13 passaram.
- axe, teclado, overflow, editor e imagem foram validados. Node serial passou 11/11; npm audit registrou zero vulnerabilidades.
- Lighthouse staging: performance 98, acessibilidade 100, boas práticas 100, SEO 66 por noindex. LCP 1,1 s e CLS 0.
- k6 20 VUs: 281 requisições, zero falhas, p95 666,7 ms.
- R2 continua bloqueado pela conta Cloudflare (10042); o fallback SQLite staging passou no fluxo ponta a ponta. Produção permaneceu intacta.
## 2026-12-10 — versão final após os testes de resiliência
- Front-end aborta chamadas da API após 12 s, mostra mensagem de timeout em português, restaura o botão e mantém o formulário recuperável.
- Novos E2E cobrem API indisponível, atraso/timeout, sessão expirada preservando texto e clique duplo sem duplicar login. Quatro testes passam em Chromium.
- Matriz completa atualizada: 51 passaram, 24 ignorados intencionalmente, zero falhas. Node serial 11/11.
- Deploy staging 00715893-eefe-4ab7-8975-4d301650eef9. Smoke remoto de login e upload com duas imagens passou.
- k6 final: 20 VUs de pico, 281 requisições, 0 falhas, 280 checks, p95 705,29 ms.
- Lighthouse final: Performance 99, Acessibilidade 100, Boas práticas 100, SEO 66 por noindex, LCP 1,1 s, CLS 0.