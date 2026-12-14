# ADR 0001 — painéis de moderação e administração

- **Status:** arquitetura aprovada pelo Owner; G2 implementada parcialmente, com fluxo de equipe ativo no Worker. Revisar antes de ampliar operações privilegiadas.
- **Data:** 2026-12-09

## Contexto

O Kyze mantém a aplicação pública em Cloudflare Workers com Durable Object SQLite. Existe também um console operacional Node na VPS, restrito por túnel SSH, mas ele usa outro SQLite e concede o mesmo conjunto de comandos a um identificador genérico de operador. O site Worker não compartilha esses dados. O cliente e o profissional já têm rotas privadas básicas; administração e moderação ainda não têm identidades ou áreas distintas.

## Decisão

- Preservar a stack e o deploy público atuais.
- Tratar o Durable Object do Worker como fonte de verdade do site publicado e implementar nele as rotas de equipe, para que qualquer ação administrativa atinja os mesmos dados do marketplace.
- Manter o console VPS isolado para instalações Node/VPS enquanto não existir migração de dados aprovada e verificada. Não criar uma ponte implícita entre os dois bancos.
- Armazenar permissões explícitas por ação e recurso; não inferir autorização pela ordem ou pelo número do cargo.
- Separar moderadores, supervisores, administradores e Owner. Moderação recebe apenas o acesso necessário ao caso atribuído; operações financeiras críticas exigem segunda pessoa e não permitem editar saldo diretamente.
- Usar convites individuais de uso único, vinculados ao ID da conta, com validade limitada e passkey WebAuthn. Sem provedor de e-mail, a confirmação da pessoa é manual e o link deve ser entregue por canal confiável. Não criar Owner padrão, senha fixa ou autoelevação; o Owner inicial depende de segredo de implantação.
- Aplicar a identidade Kyze e componentes visuais existentes, sem publicar detalhes internos no marketplace.

## Alternativas consideradas

1. **Expandir o console VPS como painel do Worker.** Rejeitada: são bancos separados; seria fácil exibir dados de um ambiente e alterar outro.
2. **Publicar o console genérico na internet.** Rejeitada: não tem RBAC, MFA, CSRF token, dupla aprovação nem fronteira adequada para administração.
3. **Migrar o site para VPS junto com o console.** Não escolhida nesta etapa: mudaria o destino de produção e exige decisão de migração, backup, corte e rollback.

## Controles obrigatórios

- Guardar sessões e convites no servidor, com tokens aleatórios de uso único e digest persistido.
- Verificar origem, CSRF, expiração, estado do membro, sessão autenticada por WebAuthn e permissão em toda requisição administrativa.
- Reautenticar ações críticas; trilha de auditoria append-only; dupla aprovação em reembolsos, permissões privilegiadas, comissões retroativas e operações financeiras extraordinárias.
- Respostas minimizadas e sem credenciais, documentos KYC, números bancários completos ou dados de conversas não relacionados ao caso.
- Testes negativos de BOLA/BFLA, elevação de papel, replay/expiração de convite, revogação de sessão e corrida ao assumir chamado.

## Limites e próximos passos

- O primeiro Owner é definido no ato de bootstrap por quem controla o segredo de implantação e a conta Kyze usada. A escolha nominal e a confirmação de identidade continuam sendo responsabilidade operacional.
- Não há provedor de e-mail: convites vinculam token, conta Kyze de destino e passkey, mas a entrega e a confirmação externa da pessoa são manuais.
- Papéis iniciais e ações estão implementados por permissões explícitas. Não há editor de permissões customizadas.
- Operações financeiras, reembolsos, saldos, repasses e mudanças comerciais seguem fora do painel até ADR, homologação e controles de dupla aprovação.
- A auditoria e a autorização precisam de revisão contínua e mais testes antes de adicionar ações privilegiadas.
- O console VPS continua isolado; nenhuma ponte ou replicação entre bancos foi criada.
## Consequências

A decisão mantém o produto público e a identidade atual. O painel Worker altera a mesma base usada pelo marketplace; a equipe precisa de sessão da conta, passkey e permissão de servidor. O console VPS continua sem ponte para o banco do Worker. A implementação base está ativa; convites por e-mail, recuperação do Owner e qualquer ação financeira seguem pendentes.