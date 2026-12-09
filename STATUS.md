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
- A publicação de produção ainda depende do commit/push e do segredo de bootstrap definido pelo titular.