# Kyze — análise de lacunas e escopo

## Essência preservada

Kyze é um marketplace brasileiro de serviços digitais. O fluxo central é descobrir um serviço, conversar, contratar e acompanhar a execução com um profissional. A implementação deve manter Kyze, a marca e o símbolo atuais, o tom em português, a base azul sobre superfícies escuras, a cena 3D e as rotas existentes. O material de referência foi usado como especificação funcional; o nome de marca nele foi desconsiderado.

## Estado observado no repositório

| Área | Estado atual | Lacuna principal |
| --- | --- | --- |
| Catálogo e identidade | Catálogo, categorias, busca, tema, favoritos e cena visual existentes. | Busca, descoberta, ordenação e gestão comercial são mais simples que a especificação; categorias estão no código. |
| Conta do cliente | Conta única, painel Minha conta, favoritos, pedidos, mensagens, segurança e atendimento. | Faltam visão completa de pedido, comprovantes, notificações, revisões, avaliações e solicitações de reembolso integradas. |
| Área profissional | Perfil, rascunhos e envio de anúncios para análise. | Onboarding/KYC completo, pacotes, portfólio, disponibilidade, analytics, reputação, férias e financeiro não estão completos. |
| Pedidos e pagamentos | Fluxo básico de pedidos e integração Asaas condicionada a configuração. O pagamento pode permanecer desativado. | Sem homologação demonstrada, ledger de partidas dobradas, reservas, repasses automatizados, chargeback e reembolso parcial completos. Não ativar operação real sem ADR e aprovação comercial/jurídica. |
| Mensagens | Conversas e histórico básico entre comprador e profissional. | Sem tempo real, anexos, propostas, denúncias, bloqueio e controles de abuso completos. |
| Atendimento e moderação | Chamados e ferramenta interna de equipe com fila, reivindicação de chamado e comandos operacionais. | A ferramenta é genérica, não tem RBAC nem áreas de moderação separadas, recursos, auditoria visível ou matriz de especializações. |
| Administração | Há operações internas para perfis, anúncios, chamados e pedidos. | Não existe painel administrativo completo com permissões granulares, gestão de categorias, equipe, integrações, relatórios e feature flags. |
| Autenticação da equipe | Console privado na instalação VPS, com código de uso único emitido pela CLI e sessão curta. | Sem convites vinculados a e-mail verificado, passkeys/MFA, papéis persistidos, revogação central de permissões ou aprovação dupla. |
| Produção e operação | O site publicado usa Cloudflare Worker e Durable Object SQLite. O console documentado roda na VPS e usa o SQLite da instalação Node. | São bancos e ambientes separados. O console existente não administra os dados do Worker publicado; a fonte oficial de dados de produção precisa ser unificada antes dos painéis. |
| Segurança, privacidade e jurídico | Cabeçalhos, cookies protegidos, consultas parametrizadas, limites de payload e trilhas operacionais básicas já existem. | Falta política completa de RBAC, MFA privilegiado, rate limiting por fluxo, processo de incidentes e revisão dos documentos legais. O console interno ainda usa estilo inline na CSP. |
| Infraestrutura e validação | Build/deploy e testes automatizados básicos existem. Há backup para a instalação VPS. | Não há evidência de homologação de pagamentos/KYC, restauração demonstrada, SLO/custo medido nem suíte de autorização e concorrência cobrindo os requisitos do material. |

## Constatação específica sobre os quatro painéis

- **Cliente:** existe como painel básico Minha conta; não cobre todo o ciclo de compra descrito.
- **Freelancer:** existe como Área profissional para perfil e anúncios; não é uma central comercial completa.
- **Moderador:** existe operação manual parcial no console da equipe, mas não um painel separado com fila e permissões específicas.
- **Administrador:** não existe painel administrativo por função. O console genérico não é equivalente a RBAC nem a um painel de administração.

## Riscos e limites de escopo

1. O banco do Worker publicado e o banco da VPS são independentes. Conectar uma interface de equipe ao banco errado pode alterar dados que os clientes do site não usam.
2. Criar funções de equipe sem identidade verificada, MFA resistente a phishing e autorização no servidor abre risco de elevação de privilégio.
3. Ações sobre dinheiro, reembolsos, comissões ou repasses não devem ser habilitadas por esta etapa. Dependem de decisão comercial, gateway homologado, revisão jurídica e controles de dupla aprovação.
4. KYC deve continuar referenciado por identificador externo; não coletar documentos ou biometria até contratar e aprovar um fornecedor e a política de retenção.
5. A especificação completa é maior que a etapa de painéis. Recursos sem dados, fornecedor ou processo operacional não devem aparecer como funcionais nem ser habilitados em produção.

## Etapa G2 autorizada e implementada parcialmente

1. Decisão aplicada: Worker/Durable Object é a fonte oficial do site publicado; o console VPS permanece isolado.
2. Implementados membros de equipe separados, RBAC explícito por ação, convite individual de uso único com expiração e revogação de sessões/passkeys. A identidade base continua sendo a conta Kyze autenticada.
3. Bootstrap e aceite de convite exigem passkey WebAuthn com verificação do dispositivo; operações privilegiadas exigem sessão curta e passkey vigente.
4. Implementados painéis condicionais por função para moderação, administração e Owner, sem exibir documentos, dados bancários ou conteúdo de chamados não autorizados.
5. Implementada auditoria append-only com ator, ação, recurso, justificativa, horário e resultado. Operações de dinheiro continuam fora do escopo.
6. Testes cobrem separação de papéis, vínculo da sessão à conta, escopo de convite e concorrência ao assumir chamado.

## Situação verificada na implementação

- /equipe está integrado à conta Kyze e só mostra o atalho a membros ativos.
- Owner pode gerir equipe, administração e moderação; Admin pode operar moderação/categorias e gerir Moderadores; Supervisor e Moderador recebem apenas filas compatíveis com suas permissões.
- Passkeys são verificadas no servidor com RP ID/origem, challenge de uso único e contador do autenticador; cookies de equipe são HttpOnly, SameSite=Strict e expiram em 15 minutos.
- Convites não usam e-mail: são vinculados ao ID da conta escolhida, expiram em 24 horas e precisam ser entregues após confirmação manual da pessoa.
- Profissional e cliente mantêm as telas e fluxos já existentes. O novo painel não substitui os fluxos públicos nem ativa checkout, reembolso, saldo ou repasse.
- Pendentes do backlog PDF: verificação automatizada de e-mail/KYC, mediação avançada, notificações, anexos, relatórios financeiros/contábeis, pagamentos/reembolsos, reputação completa, portfólio e demais ferramentas comerciais. Não são apresentados como entregues por esta etapa.

## Critérios de aceite para a etapa de painéis

- Nenhum cadastro público cria ou eleva um papel de equipe.
- Toda leitura e mutação privilegiada é autorizada no servidor por permissão explícita; ocultar botão no navegador não conta como controle.
- Revogar um membro invalida suas sessões e convites pendentes.
- Duas pessoas não conseguem assumir simultaneamente o mesmo chamado; transferências e decisões ficam auditadas.
- Papéis de moderação não acessam configurações financeiras nem dados KYC brutos.
- Painel de equipe usa exatamente a mesma fonte de dados que o marketplace publicado.
- Erros não expõem detalhes internos e a política CSP não depende de estilos inline inseguros.
- Pagamentos e operações financeiras continuam bloqueados até passarem pela ADR e homologação próprias.