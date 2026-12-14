# Status — refinamento do Kyze

## Concluído
- Customização acessível dos seletores com busca, teclado, fechamento por Escape/clique externo e sincronização com os selects nativos.
- Estilos compartilhados para campos, mensagens de validação, foco, estados desativados, toggles, arquivo e intervalo.
- Alternância clara/escura com preferência inicial do sistema, whitelist para localStorage, animação circular com fallback e respeito a movimento reduzido.
- Atalho autenticado de favoritos, link do Discord oficial e favicon quadrado baseado no símbolo original.
- Ajustes visuais de menus, botões, tooltips, notificações, scrollbars, carregamento e transição de página.

## Validação
- npm test: 3 testes aprovados.
- node --check nos arquivos JavaScript alterados: aprovado.
- Build de assets: favicon copiado para dist/favicon.png.
- Navegador: 320 px e 3840 px sem rolagem horizontal; busca e seleção por teclado no dropdown; troca de tema verificada.
- Servidor local: GET /favicon.png respondeu HTTP 200 (image/png).

## Correção de responsividade
- Impedidos recortes do logo e dos cards de categoria em telas de até 400 px; a grade passa a exibir duas colunas.
- Removido o contorno de foco indevido aplicado ao contêiner principal após navegação por hash.
- Verificação visual local em 320 px e 1280 px.

## Análise do backlog de painéis (G0/G1)
- PDF completo revisado e comparado com as rotas, API, schema, console privado, deploy e documentação do Kyze.
- Confirmado: painéis de cliente e profissional existem parcialmente; moderação e administração têm apenas operações genéricas internas, sem RBAC.
- Registrada a divergência entre o SQLite do Worker publicado e o SQLite do console VPS.
- Arquitetura aprovada: Durable Object do Worker como fonte oficial; console VPS isolado. G2 criou RBAC, passkeys, convites, filas, administração por função e auditoria no mesmo banco publicado. E-mails e pagamentos continuam bloqueados/pendentes.

## Etapa G2 — painéis e controles
- Rota /equipe integrada à conta e ao módulo distribuído no Worker e no servidor Node.
- Passkey/WebAuthn, convites vinculados à conta, papéis explícitos, revogação e auditoria append-only.
- Painéis de moderação, administração e Owner usam o banco Durable Object do marketplace publicado.
- Testes adicionados para RBAC, sessão entre contas, convite e disputa concorrente por chamado.
- Pendentes para operação: provisionar segredo de bootstrap, escolher Owner e validar a publicação; entrega de convites ainda é manual.

## Validação G2
- npm test: 6 testes aprovados.
- npm audit: 0 vulnerabilidades.
- Wrangler deploy --dry-run: aprovado; 10 assets lidos, upload 981.73 KiB (167.91 KiB gzip).
- Publicação de produção concluída no Cloudflare. O segredo KYZE_OWNER_BOOTSTRAP_TOKEN está ausente; o primeiro acesso privilegiado permanece fechado até o titular defini-lo.

## Publicação G2
- Commit de implementação: 256ebad, enviado para codex/refine-kyze-experience.
- Worker publicado: https://kyze.mcviniciussto.workers.dev (versão 125c2569-9bc7-4af1-a70f-fdd990033c4f).
- Verificação ao vivo: /healthz 200; /api/me sem sessão retorna usuário nulo; catálogo responde 21 categorias; /team.js 200; /api/team/access sem sessão 401.
- Nenhum segredo foi definido pelo agente. Configure KYZE_OWNER_BOOTSTRAP_TOKEN conforme README para escolher o Owner e abrir o bootstrap de uso único.

## Ajuste de configuração no Windows
- Cadastro de passkey agora pede autenticador integrado ao dispositivo; a modal de chave USB não deve ser oferecida como padrão.
- Erros do navegador são traduzidos e orientam Chrome com Google Password Manager ou Windows Hello.
- Google Authenticator com código TOTP não está implementado neste fluxo.
- Validação desta correção: 6 testes aprovados, npm audit sem vulnerabilidades e Wrangler dry-run aprovado.

## Publicação da correção de passkey
- Commit c5b3917 enviado ao branch codex/refine-kyze-experience.
- Cloudflare Worker publicado: versão ca850f1a-76aa-48e2-8f42-e531eb65f9bd.
- Verificação ao vivo: /healthz 200; /team.js contém fluxo platform; /api/team/access sem sessão 401.
- A tela atualizada pede Windows Hello ou Google Password Manager no Chrome; Authenticator TOTP segue não suportado.

## Compatibilidade de autenticador
- Credencial descobrível passou de obrigatória para preferencial; autenticador integrado continua preferido e verificação do usuário segue obrigatória.
- Login continua restrito à credencial cadastrada para a conta por allowCredentials.
- Publicado no Cloudflare: versão 23141d92-27a8-4a63-89b2-d2cc9c74bdef; healthz respondeu 200.

## Reorganização do painel da equipe
- Painel refeito com navegação lateral, áreas separadas por função e visão geral com atalhos; permissões e formulários existentes foram preservados.
- Navegação responsiva adapta-se a uma faixa horizontal no celular e mantém o item atual acessível por teclado.
- Publicação confirmada: versão Cloudflare fc62da00-a62a-4593-9912-83ef0a36df25; /healthz, /app.js e /team.js responderam 200 e contêm a navegação nova.

## Modo administrativo dedicado
- Área autenticada da equipe agora usa shell administrativo separado da navegação pública, com menu fixo, conteúdo em largura completa e atalhos essenciais no cabeçalho.

## Correções de atendimento e anúncios — 2026-12-09
- Corrigida a comparação do ID do atendente autenticado e a abertura imediata da conversa após claim.
- Claim permanece atômico e retorna conflito explícito com nome/horário; permissões de leitura e escrita são verificadas na API. Polling leve de 15 s e liberação de claims inativos em 24 h.
- Atendimento agora apresenta fila e conversa lado a lado, filtros, dados do cliente, histórico, notas privadas, resposta, transferência, devolução e encerramento.
- O fluxo textual de serviços tem cobertura de criação/edição, análise/rejeição/reenvio/publicação, pausar/republicar, duplicar e excluir com regras de propriedade e pedidos ativos.
- Validação local: npm test 8/8; Playwright Chromium 3/3; npm audit sem vulnerabilidades. Matriz visual inclui 320, 375, 768, 1024, 1440 e 1920 px.
- Pendente: upload de mídia exige bucket/configuração externa; k6, outros navegadores, dispositivos reais, Lighthouse e homologação de carga em staging não foram executados.
- Ver roteiro e execução manual em docs/ticket-and-service-qa.md.