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