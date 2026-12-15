# Kyze · Relatório de preparação para produção

**Decisão em 15/12/2026 — manter em validação.** A implementação local passou nos ensaios descritos abaixo. Ainda há requisitos parciais e integrações sem homologação. Nenhuma mudança foi enviada à produção. Nenhuma cobrança real foi criada.

## Revisão de interface e dos fluxos de contratação em 15/12/2026

A lista completa continua em [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md). Os dados, acessos e decisões de terceiros estão em [CONFIGURACAO_FINAL.md](CONFIGURACAO_FINAL.md). Os testes abaixo usam contas, anúncios e pagamentos de laboratório.

| Área | O que mudou | Evidência e limite |
| --- | --- | --- |
| Acesso | Uma coluna de ações com Google e Apple quando habilitados, e-mail recolhido, indicação do último método e atalhos legais. A arte e o formulário mudam de posição em telas estreitas. | Links e retornos locais, respostas controladas, teclado e largura de 320 px. O Reel permaneceu indisponível. A composição usa o resumo enviado e os elementos da Kyze. A autenticação externa depende dos aplicativos OAuth. |
| Catálogo | O cabeçalho mantém altura durante a rolagem. A busca tem menu que escolhe o lado com mais espaço, filtra sem acento e informa quando não há opção. O foco volta ao controle após cancelar ou selecionar. | `e2e/interaction.spec.js` cobre a troca de foco, Enter sem resultado, Escape, Tab, o último item de uma lista longa, cabeçalho e atalhos. `web/motion.js` acompanha o ponteiro fino, interrompe o trabalho fora da tela e descarrega observadores ao sair. A preferência por menos movimento desativa o efeito. |
| Busca e ofertas | Índices de perfil e atributos da oferta, termos internacionais, busca literal e outros termos normalizados antes de paginar. Pacote básico e até duas opções adicionais, com preço, prazo, escopo e revisões. | `test/production.test.js` confere a alteração do índice e rejeita preços incompatíveis. `e2e/production.spec.js` salva e reabre a oferta, seleciona um pacote na compra e verifica os dados da contratação. |
| Pedido e gestão | A espera de informações impede a entrega até a resposta do contratante. Edições de categoria e de solicitações administrativas levam a versão lida na tela. | A suíte Node confere autorização, duplicidade, sequência das ações e conflito de versões. As páginas de administração exibem filtros de categoria e saldo em BRL sob demanda. |
| Pagamentos | Reserva, estornos identificados por operação, eventos repetidos e consulta de disponível e pendente por moeda e ambiente. | `test/stripe-recovery.test.js` e `test/production.test.js` usam eventos assinados localmente e respostas simuladas. Ainda é necessário homologar o ciclo real. O painel não inicia um segundo estorno complementar depois de um parcial. Nunca trate o retorno do navegador como recibo. |

### Carregamento com cache vazio

Comparação local com Chrome, latência configurada em 562,5 ms, download de 180.000 bytes/s e upload de 84.375 bytes/s. O celular emulado tem 390 × 844 px, densidade 2 e CPU limitada em 4 vezes. O desktop tem 1440 × 900 px e CPU sem limitação. A página foi recarregada a cada caso. A interação abre filtros ou expande o formulário.

| Página | LCP anterior | LCP medido após ajustes | CLS anterior e após ajustes | Maior evento após ajustes |
| --- | ---: | ---: | ---: | ---: |
| Catálogo no celular | 5.632 ms | 4.528 ms | 0 e 0 | 120 ms |
| Catálogo no desktop | 5.064 ms | 4.480 ms | 0 e 0 | 112 ms |
| Login no celular | 5.056 ms | 4.532 ms | 0 e 0 | 72 ms |
| Login no desktop | 4.772 ms | 3.176 ms | 0 e 0 | 80 ms |

São amostras de uma execução por cenário. O carregamento de módulos e o CSS começam juntos, e a tela de entrada consulta a sessão e os métodos de acesso em paralelo. Uma versão intermediária deslocava o rodapé em 390 px, com CLS de 0,126. O cartão e o estado de carregamento passaram a reservar o mesmo espaço. As medidas da tabela foram colhidas após essa correção, antes dos ajustes finais nos painéis e nos ícones. As durações dos eventos oscilam entre execuções. Não há INP de campo nem evidência de atendimento à meta de LCP de 2,5 s nessa rede.

### Evidências visuais

`scripts/visual-review.js` intercepta o tráfego do Chrome, carrega os arquivos compilados e usa o adaptador do Worker com SQLite e perfis sintéticos. São 26 rotas ou abas em seis larguras no tema claro e mais duas larguras no tema escuro. As capturas de 390 e 1366 px e as medidas ficam em `tmp/review`. Cada largura faz uma navegação nova. Verificar a largura da página não garante a leitura de todo o conteúdo nem cobre todos os diálogos, textos, contas ou estados possíveis.

O primeiro teste de teclado contava também as opções dos filtros de país. A asserção passou a consultar a lista da categoria. O teste detectou ainda que a própria lista rolável retinha o foco. Agora a lista usa o foco do controle e Tab avança para o próximo campo. As duas imagens de referência foram comparadas lado a lado antes de serem atualizadas. O catálogo mostra a nova arte e a busca. O editor mostra o andamento do perfil em três etapas.

Na rodada final no Chrome 158.0.8127.110, as **208 visitas** abriram com o estado de sessão esperado. O script gerou 104 capturas nos dois temas. Não ocorreram erros de página ou de resposta HTTP, rolagem horizontal no documento acima de 1 px ou URLs duplicadas na mesma navegação. A maior soma de deslocamentos sem entrada recente observada foi **0,0198** com arredondamento para cima. Essa medição se limita ao intervalo observado em laboratório. As métricas de pintura abaixo usam apenas as duas larguras com espera adicional para as capturas, sem limitação de rede.

| Largura | Visitas | LCP no percentil 75 | Maior LCP | Maior soma de deslocamentos | Maior memória JS observada | Consultas SQL por visita |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 390 px | 52 | 272 ms | 540 ms | 0,0184 | 19,6 MB | 1 a 59 |
| 1366 px | 52 | 412 ms | 1.172 ms | 0,0078 | 21,5 MB | 1 a 59 |

Os tempos variam com a carga da máquina. O adaptador em memória evita a rede real. O máximo de memória informado pelo Chrome é uma amostra por página. O ensaio não permite concluir que a aplicação está livre de vazamentos ou de consultas SQL repetidas.

### Próximas verificações

1. Priorizar a redução do LCP em rede lenta. Medir transferência de CSS, imagens e JavaScript com a compressão e o cache de borda de um ambiente autorizado. Repetir as medições e registrar percentis em uma amostra representativa.
2. Ampliar os testes de diálogos, leitores de tela, teclados virtuais, abandono do fluxo de login e recuperação de formulário. Conferir aparelhos e motores que não estavam instalados.
3. Exercitar a restauração de banco e índices em uma cópia isolada, as disputas, um segundo estorno parcial e as falhas entre a resposta da Stripe e a gravação local. Conferir os eventos com os extratos de teste.
4. Resolver as pendências de configuração e aprovação com os responsáveis. Repetir a validação no ambiente integrado antes de uma decisão de lançamento.

## Resultado e reprodução

As siglas na matriz abaixo apontam para estes ensaios. Os testes criam dados isolados. As jornadas de navegador usam `e2e/setup.js`, servidor em loopback, diretório temporário e credenciais de teste separadas. O conjunto inclui testes de interface com respostas controladas e jornadas com o servidor Node real. Os totais de navegadores se sobrepõem.

| Ensaio | Resultado observado | Cobertura e limite |
| --- | --- | --- |
| U · `node --test` | 34 passaram, zero falhas ou ignorados | Unidade e integração na mesma suíte. `test/production.test.js` inclui FTS, contrato, revisão documental, medidas, estornos, JWT, anexos e instalação inicial. `test/marketplace.test.js` e `test/worker.test.js` exercitam persistência, sessões, permissões e filas. Demais casos cobrem imagens, paleta, migrações, Stripe e concorrência. |
| E · `e2e/production.spec.js` | Quatro jornadas aprovadas no Chrome, Edge e Chrome com perfil Pixel 7 | Rotas públicas, cadastro, perfil, rascunho, suporte, busca, contratação, avisos, cancelamento sem pagamento, exportação, pedido de exclusão, recuperação e recusa de acesso. Aprovação do vendedor preparada no banco de teste. |
| V · `e2e/accessibility.spec.js`, `kyze-panels.spec.js`, `layout-regression.spec.js` e `ticket-panel.spec.js` | Chrome desktop, duas referências visuais e temas claro e escuro. Subconjunto de três casos de atendimento e layout também passou no Edge e no Pixel emulado | Teclado, contraste, axe, painel, prévia, campos longos, imagens, chamados e atribuição simultânea. Parte das respostas de interface é controlada nos testes. |
| R · `e2e/resilience.spec.js` | Quatro casos aprovados | API indisponível, demora, sessão expirada e duplo clique. Verifica mensagens, preservação de dados e desbloqueio do formulário. |
| D · `e2e/diagnostics.spec.js` | Login com rede limitada e impressão no Chrome. Segundo teste com provedores habilitados por resposta controlada em 320 px | Na medição final do Chrome de 15/12, LCP 2.548 ms, CLS 0, duração de interação observada 24 ms. Amostra de laboratório, sem INP de campo. Perfil 390 × 844, latência 100 ms, 200.000 bytes/s de download e CPU 2× mais lenta. PDF em memória com assinatura PDF e 44.176 bytes. |
| B · `npm run build` e `node scripts/production-smoke.js` | Build com `NODE_ENV=production` aprovado. 12 arquivos conferidos, 10 rotas testadas e 48 consultas em quatro páginas sobre 96 ofertas em uma rodada final de 6.736 ms | SQLite em memória e adaptador do Worker, integridade e chaves estrangeiras sem problemas nessa base, origens inválidas recusadas, HTTPS simulado e cache privado desabilitado. Cadastro barrado antes da liberação, aceite obsoleto recusado, abertura de sessão, cookies seguros, área privilegiada negada, logout e geração local dos dois redirecionamentos OAuth verificados sem contatar os provedores. Não mede a infraestrutura da Cloudflare. |
| S · `npm run check` | Sintaxe e verificações básicas aprovadas | `scripts/check.js` confere arquivos JS, marcadores de conflito e alguns padrões de chaves. O projeto não tem compilação TypeScript nem lint dedicado. Houve também uma busca por padrões de chaves privadas, Stripe e GitHub em 59 arquivos de código e configuração, sem correspondências. A verificação não equivale a auditoria completa de segredos. |

A revisão final local aprovou **34 de 34** testes Node, **28 de 28** casos no Chrome, **15 casos distintos** no Edge em duas execuções com dois testes sobrepostos e **15 de 15** no perfil Pixel 7 do Chrome. A suíte do Edge cobriu 13 casos e depois quatro casos, incluindo duas repetições do login e os estados dos painéis. As suítes se sobrepõem entre navegadores. As referências do catálogo e do editor passaram novamente sem nova gravação. A validação estática conferiu 58 arquivos JavaScript. O build de produção foi comparado com os arquivos atuais e o ensaio local seguinte passou nas 10 rotas com 12 arquivos, 48 consultas e integridade confirmada. A resposta 503 na recusa de configuração ausente foi intencional.

Ambos os navegadores instalados usam Chromium. Firefox, WebKit, Safari, iPhone e Android físico permanecem sem confirmação. Os executáveis adicionais do Playwright não estavam acessíveis neste ambiente.

Para repetir no PowerShell com Node 24.15 ou superior, a partir da raiz do projeto e com as dependências instaladas, use um ambiente descartável sem segredos de produção.

```powershell
npm.cmd run check
node --test
$env:NODE_ENV='production'
npm.cmd run build
Remove-Item Env:NODE_ENV
node scripts/production-smoke.js
$env:KYZE_CHROME='C:\Program Files\Google\Chrome\Application\chrome.exe'
node scripts/visual-review.js
node scripts/cold-review.js after
npm.cmd run test:e2e -- --project="Chromium Desktop" --workers=1
npm.cmd run test:e2e -- production.spec.js ticket-panel.spec.js diagnostics.spec.js layout-regression.spec.js:39 interaction.spec.js panel-states.spec.js --project="Pixel 7 Android" --workers=1
$env:KYZE_CHROME='C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
npm.cmd run test:e2e -- production.spec.js ticket-panel.spec.js diagnostics.spec.js layout-regression.spec.js:39 interaction.spec.js panel-states.spec.js --project="Chromium Desktop" --workers=1
```

### Falhas encontradas durante a execução

- A comparação de arquivos do build detectou que o CSS e os ícones de autenticação tinham sido editados durante a revisão. Foi gerado outro build com os arquivos atuais. A checagem de integridade voltou a passar nos 12 arquivos.
- Uma rodada emulada de cadastro ultrapassou o tempo de espera para abrir a conta após o login. A execução posterior do conjunto no Pixel 7 emulado passou nos 15 casos, inclusive o cenário de cadastro.
- Durante uma rodada prolongada, a sessão sintética expirou e as rotas privadas exibiram a tela de entrada. Essa rodada foi descartada. O script de revisão passou a preparar a validade das sessões antes de cada visita no SQLite em memória e a falhar se o usuário esperado não estiver ativo. A política de sessão da aplicação permaneceu intacta.

- As primeiras execuções detectaram um erro de sintaxe em uma consulta e incompatibilidade de testes antigos com a assinatura de aceite e a opção de e-mail recolhida. O código e os clientes de teste passaram a usar os contratos atuais. Nenhum teste foi desabilitado.
- A execução paralela apresentou estouro de tempo nos painéis e divergência visual da página inicial. A paleta e a composição foram revistas. As referências da abertura e do editor foram atualizadas após inspeção e depois comparadas em execução sem atualização de imagens. Isso estabelece uma nova referência visual.
- O encerramento do servidor de teste ficou preso em execuções no Windows. O processo passou a usar uma instância isolada com fechamento explícito e remoção da base temporária. A execução completa seguinte terminou normalmente com um trabalhador.
- A primeira prova de publicação inicial usou uma transação aninhada não aceita pelo SQLite. O teste passou a restaurar o conteúdo original entre cenários, mantendo a verificação de texto adulterado.
- O teste de PDF inicialmente procurava os termos na aba do cadastro. O link abre outra aba para preservar o formulário. O teste agora acompanha essa aba, confirma o título e gera o PDF.
- Ao incluir a trilha de navegação, a comparação do editor revelou um problema anterior. O campo de arquivo oculto aumentava a largura de 1.440 para 1.966 px no desktop, de 768 para 1.083 px no tablet e de 320 para 337 px no celular. A regra de largura passou a respeitar o tamanho do controle oculto. A regressão mede a página aberta antes e depois de anexar a imagem. A referência revista ficou com 1.440 × 2.364 px.
- O controle de conta restrita passou a distinguir leitura e escrita na mesma rota de pedidos. O mediador fica impedido de retomar um pedido próprio. O titular pode enviar uma resposta complementar apenas quando solicitada. U cobre essas três correções e o isolamento entre contas.
- `npm audit --omit=dev` e a consulta Git pela rede local não puderam concluir. A consulta de leitura a /healthz do staging recebeu EACCES na rede local e também não estava acessível pelo leitor externo. O registro de pacotes e os ambientes externos precisam de nova validação. Não há evidência de ausência de vulnerabilidades em todas as dependências.

## Mapa das entregas e dos limites

Cada referência numérica de [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md) aponta para uma seção desta matriz. A descrição de cada linha na lista identifica a função específica. Linhas de referência, exemplos e restrições também foram mantidos. Um teste em uma amostra vale para o cenário indicado.

<a id="s00"></a>

**00 · Escopo**

Revisão do repositório existente. A gravação de demonstração da Kyze não abriu e o Reel não pôde ser reproduzido. O resumo enviado pelo usuário orientou a tela de acesso. Sem validação quadro a quadro.

<a id="s01"></a>

**01 · Protocolo**

PRODUCTION_CHECKLIST.md lista dependências e itens numerados. O relatório registra os resultados e as ressalvas. Os números de linhas não medem esforço ou qualidade.

<a id="s02"></a>

**02 · Arquitetura**

src/server.js e src/worker.js encaminham HTTP a src/api.js. SPA modular em web/app.js com SQLite e FTS5 nos dois runtimes. Inspeção de código, testes de referência e comparação com GitHub. Sem acesso a dados de clientes.

<a id="s03"></a>

**03 · Identidade**

web/index.html, web/style.css e web/app.js. Marca, arte, bases neutras e azul de ação nos dois temas. U e V cobrem a paleta e duas referências da abertura. O ajuste visual é interpretativo.

<a id="s04"></a>

**04 · Componentes**

web/style.css, web/app.js e web/pages.js. Controles, seletor por teclado, prévia em diálogo, filtros recolhíveis, paginação e feedback. V e R cobrem uma amostra. Há regras locais de telas antigas.

<a id="s05"></a>

**05 · Autenticação**

src/identity.js, src/api.js, src/team.js, src/recovery.js e web/app.js. Sem abas. Provedores configurados precedem o e-mail sob demanda. Indicação do último método neste navegador, links legais, mostrar senha, recuperação única, sessões e passkeys de equipe. U, E, D e R. Sem SMTP, OAuth externo ou teste manual de teclado virtual e gerenciadores de senha.

<a id="s06"></a>

**06 · Navegação**

web/app.js, web/team.js e web/style.css. Menu móvel, trilha acessível da conta, retorno, rotas internas e menu da equipe recolhível. V verifica larguras e E localiza a página atual em Privacidade. Persistência e atalhos com cobertura parcial.

<a id="s07"></a>

**07 · Catálogo**

web/app.js, web/index.html e web/style.css. Abertura, busca, cartões, categorias, rodapé e informações. V e E cobrem base vazia e oferta publicada em teste.

<a id="s08"></a>

**08 · Busca**

src/discovery.js, src/catalog.js e web/app.js. FTS5 com BM25, prefixos, normalização, sinônimos, correção pelo vocabulário conhecido e preferências explícitas. U cobre TikTok, identidade visual, grafia, habilidade e especialidade. A semântica se limita ao dicionário local e à indexação.

<a id="s09"></a>

**09 · Filtros**

src/discovery.js e web/app.js. Condições parametrizadas, contagem, 24 resultados por página, filtros na URL e campos por categoria. U, E e B cobrem combinações. Popularidade usa pedidos pagos concluídos. Alguns atributos dependem de grafia livre.

<a id="s10"></a>

**10 · Geografia**

src/discovery.js, src/account.js e web/app.js. Residência e mercados separados, UF, região brasileira, cidade opcional, idioma e modalidade. U testa SP, Sudeste, mercado PT e UF inválida. Lista de subdivisões limitada. Interface pt-BR e cobrança BRL.

<a id="s11"></a>

**11 · Anúncio**

web/app.js, src/api.js e src/requests.js. Galeria, condições, profissional, revisões, contato, favoritos e denúncia. E testa abrir e contratar. Opção básica e até duas adicionais por anúncio. A escolha altera total e prazo antes da confirmação. U e E verificam a seleção e os dados congelados do pacote.

<a id="s12"></a>

**12 · Cliente**

src/account.js, web/app.js e web/pages.js. Indicadores, favoritos, histórico, mensagens, avisos, chamados, segurança e preferências. E cobre pedido, cancelamento, exportação e solicitação de exclusão.

<a id="s13"></a>

**13 · Profissional**

src/account.js, src/discovery.js, web/app.js e src/api.js. Biografia, imagens, portfólio, habilidades, disponibilidade e editor da oferta. E e V cobrem perfil, rascunho, prévia e imagens. Perfil, moderação e recebimento são etapas separadas. Não foi validado todo o onboarding com o Connect.

<a id="s14"></a>

**14 · Pedidos**

src/requests.js, src/governance.js, src/api.js e web/app.js. Cópia imutável, participantes, eventos, entrega, revisão, conclusão e disputa. Pagamento tem estado próprio. O cliente vê se deve responder ao profissional ou aguardar a entrega. A interface de ambos os participantes é testada em `e2e/panel-states.spec.js`. U testa condições, repetição e eventos assinados. E cobre solicitação e cancelamento antes de cobrança.

<a id="s15"></a>

**15 · Conversas**

src/account.js, src/api.js e web/app.js. Busca, lista, histórico, remetente, leitura, comunicação e anexos privados. U testa 12 repetições da chave de envio e bloqueio de terceiro. V cobre larguras. Anexos restritos a imagens sanitizadas.

<a id="s16"></a>

**16 · Atendimento**

src/team.js, src/account.js, web/team.js e web/app.js. Fila, classificação, ordenação, leitura por operador, notas internas, transferência, encerramento e reabertura. U e V cobrem atribuição exclusiva, leitura, prioridade e reabertura. Busca e ordenação na tela limitadas ao lote de 100 chamados.

<a id="s17"></a>

**17 · Administração**

src/team.js, src/operations.js, web/team.js e web/pages.js. Indicadores, moderação, cadastro, medidas, casos, disputas e financeiro. U cobre recusas e retirada e restauração de anúncio. V cobre o layout. Sem ensaio de cada decisão com chave física.

<a id="s18"></a>

**18 · Taxonomia**

src/discovery.js, src/operations.js, src/team.js e web/pages.js. Categoria, hierarquia, atributos, ordem e desativação preservando vínculos. U testa categoria inativa, filtro de resolução, regras de hierarquia, registro imutável da edição e a propagação de campos e ordem ao catálogo. A busca e o filtro por situação estão cobertos em `e2e/panel-states.spec.js`. Migração real ainda requer ensaio.

<a id="s19"></a>

**19 · Financeiro**

src/stripe.js, src/requests.js, src/operations.js e web/pages.js. Stripe Checkout e Connect preservados. Transações, comissão, líquido, repasse e reserva de reembolso integral ou parcial em disputa elegível. U cobre assinatura, repetição e falha em ambiente controlado. A consulta de saldo em BRL exige o proprietário. U testa modo, moeda, acesso e indisponibilidade. A interface foi testada com retorno simulado. Conferir o saldo com a Stripe na homologação. Sem cobrança real.

<a id="s20"></a>

**20 · Equipe**

src/team.js e web/team.js. Papéis, passkeys, autorização por operação, convites e revogação. U testa separação de acesso e vínculo da sessão privilegiada à conta. Dispositivo físico pendente.

<a id="s21"></a>

**21 · Auditoria**

src/schema.js, src/team.js, src/operations.js e web/pages.js. Autor, operação, objeto, data, justificativa e consulta paginada. Triggers protegem registros. U cobre decisões selecionadas. Diferenças antes e depois e recusas não têm a mesma granularidade em todas as operações.

<a id="s22"></a>

**22 · Notificações**

src/governance.js, src/account.js e web/pages.js. Eventos internos, preferências, marcação e contagem. U e E cobrem geração, repetição e leitura. Canal interno, sem push ou e-mail.

<a id="s23"></a>

**23 · Segurança**

src/api.js, src/identity.js, src/team.js, src/account.js, src/images.js e src/stripe.js. Sessões revogáveis, origem, limites, escopo por objeto, sanitização, validação de JWT e de eventos financeiros. U, E e B incluem cenários negativos. Sem certificação de segurança.

<a id="s24"></a>

**24 · Telas**

web/style.css e e2e/production.spec.js. E mede largura do documento em catálogo, entrada, cadastro, recuperação, central jurídica, sobre e ajuda a 320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920, 2560 e 3440 px e a 740 × 360. V cobre parte das áreas internas. Sem matriz de todos os diálogos e aparelhos físicos.

<a id="s25"></a>

**25 · Interação**

web/motion.js, web/style.css e web/app.js. Feedback, indicador de envio, foco e movimento reduzido. R cobre envio duplo, perda de sessão e retomada. Revisão parcial nos aparelhos mais lentos.

<a id="s26"></a>

**26 · Falhas**

web/app.js, web/pages.js e src/seo.js. Estados vazios, acesso negado, erro de rede e retomada. E e R cobrem casos selecionados. Serviços reais não foram interrompidos.

<a id="s27"></a>

**27 · Acessibilidade**

web/app.js, web/pages.js e web/style.css. Teclado, foco, controles, contraste e avisos. V e E sem violações graves ou críticas nos recortes axe de catálogo, entrada, anúncio e documento selecionado. Sem atestado WCAG 2.2 AA ou teste com leitor de tela.

<a id="s28"></a>

**28 · Desempenho**

src/discovery.js, src/schema.js, web/app.js e scripts/production-smoke.js. Índices, paginação, módulos sob demanda e consultas limitadas. D e B fornecem amostras locais. Ainda sem métricas reais de usuários ou teste prolongado.

<a id="s29"></a>

**29 · Documentos**

src/policies.js contém as 20 minutas brasileiras. src/governance.js, src/operations.js e web/pages.js ligam as versões aos fluxos. Os itens de redação se referem às minutas. A validade das condições depende da revisão jurídica e das decisões da operadora.

<a id="s29-1"></a>

**29.1 · termos**

`src/policies.js` · Definições, capacidade, intermediação, responsabilidades, solução de problemas e condições brasileiras. U e E conferem o vínculo ao cadastro.

<a id="s29-2"></a>

**29.2 · profissional**

`src/policies.js` · Oferta, habilitação, execução, autoria, IA e recebimento. U e E verificam aceite próprio no perfil.

<a id="s29-3"></a>

**29.3 · cliente**

`src/policies.js` · Conferência, deveres e execução. E e U verificam a cópia do contrato em src/requests.js.

<a id="s29-4"></a>

**29.4 · privacidade**

`src/policies.js` · Categorias de dados, finalidades, segurança, direitos e fornecedores. Inventário real, bases e transferências internacionais exigem validação da operadora.

<a id="s29-5"></a>

**29.5 · Privacidade do titular**

src/account.js, src/operations.js e web/pages.js. Preferências, confirmação de senha, JSON e protocolo de direitos. U e E testam identidade e histórico. O tratamento de exclusão é assistido. Exportação direta é parcial e não inclui os arquivos binários.

<a id="s29-6"></a>

**29.6 · cookies**

`src/policies.js` · Preferências, armazenamento local e sessões. U testa revogação. Sem publicidade ou medição de terceiros na interface implementada.

<a id="s29-7"></a>

**29.7 · comunidade**

`src/policies.js` · Convivência, abuso, integridade e denúncia. U cobre registro de caso e retorno.

<a id="s29-8"></a>

**29.8 · proibidos**

`src/policies.js` · Serviços restritos, habilitação e moderação. U testa ocultação e restauração. Não há classificação automática do conteúdo.

<a id="s29-9"></a>

**29.9 · ia**

`src/policies.js` · Transparência, autorização e revisão humana. src/requests.js registra escolhas contratuais. Não há inspeção do processo criativo.

<a id="s29-10"></a>

**29.10 · autoral**

`src/policies.js` · Licença, cessão, material anterior e contestação. U testa denúncia por propriedade intelectual. Prova de titularidade analisada por pessoa.

<a id="s29-11"></a>

**29.11 · comercial**

`src/policies.js` · Preço, parcela do líquido e despesas. U verifica preservação da base. Valor definitivo requer dados conciliados da Stripe e condições aprovadas.

<a id="s29-12"></a>

**29.12 · pagamentos**

`src/policies.js` · Confirmação, recusa, chargeback e disponibilidade. U testa eventos locais e repasse sob condições controladas.

<a id="s29-13"></a>

**29.13 · cancelamento**

`src/policies.js` · Cancelamento, arrependimento, estornos e atendimento. E cobre cancelamento sem cobrança. U cobre reembolso assinado em teste.

<a id="s29-14"></a>

**29.14 · disputa**

`src/policies.js` · src/operations.js e src/team.js. Mediação, evidências e retomada. U exercita conflito financeiro. Não cobre todos os desfechos externos.

<a id="s29-15"></a>

**29.15 · fraude**

`src/policies.js` · Abuso de pagamentos e reputação. Revisão humana de alertas. U trata repetição e assinaturas divergentes.

<a id="s29-16"></a>

**29.16 · externo**

`src/policies.js` · Reuniões, ferramentas externas e desvios comerciais. Canal de denúncia. A apuração depende de evidências.

<a id="s29-17"></a>

**29.17 · avaliacoes**

`src/policies.js` · src/requests.js e src/operations.js. Uma avaliação por cliente em contratação paga concluída, com contestação e moderação.

<a id="s29-18"></a>

**29.18 · sigilo**

`src/policies.js` · Confidencialidade, materiais, acessos temporários e condições específicas. U verifica acesso privado. Não equivale a acordo individual de confidencialidade.

<a id="s29-19"></a>

**29.19 · moderacao**

`src/policies.js` · src/operations.js e src/account.js. Medida, motivo, aviso e recurso. U cobre a solicitação de revisão. Independência depende de outro responsável autorizado.

<a id="s29-20"></a>

**29.20 · conduta**

`src/policies.js` · Código interno e aceite de equipe em src/team.js. U verifica separação dos documentos públicos. Operação com passkey física pendente.

<a id="s29-21"></a>

**29.21 · Central jurídica**

web/pages.js e web/style.css. Busca, índice, links diretos, versão, vigência e impressão. D confirma PDF gerado pelo navegador. O usuário escolhe Salvar como PDF na janela de impressão.

<a id="s29-22"></a>

**29.22 · Versões**

src/governance.js. Minuta, revisão, aprovação, agendamento, publicação, substituição e arquivo. U testa transições, proteção e agenda. A vigência programada é processada pelo cron do Worker ou no próximo acesso à API.

<a id="s29-23"></a>

**29.23 · Aceites**

src/governance.js e src/account.js. Contexto, versão, data, idioma e resumo criptográfico no servidor. U e E testam versão inválida, reenvio, cadastro, profissional e compra. O código administrativo tem contexto próprio.

<a id="s29-24"></a>

**29.24 · Renovação**

src/governance.js e web/pages.js. Aviso, resumo e renovação por operação. U cobre vigência, substituição e integridade de contrato antigo.

<a id="s29-25"></a>

**29.25 · Gestão jurídica**

src/operations.js e web/pages.js. Controle do proprietário, edição, comparação, agenda e relatório de aceites. U verifica acesso e fluxo documental. Não há parecer externo automatizado.

<a id="s29-26"></a>

**29.26 · Denúncias**

src/account.js e src/operations.js. Autor, entidade, regra, evidência, prioridade, estado e resposta. O solicitante pode complementar uma vez por solicitação de informações. U testa repetição e retorno. Apuração e análise humana continuam necessárias.

<a id="s29-27"></a>

**29.27 · Operação interna**

Minuta operacao em src/policies.js. Segurança, acesso, retenção, backups, incidentes e desligamento. src/backup.js e docs/staging-and-rollback.md apoiam VPS e recuperação. Sem ensaio real de restauração ou calendário definitivo de descarte.

<a id="s29-28"></a>

**29.28 · Institucional**

web/pages.js. Sobre, ajuda, perguntas frequentes, contratação, venda, atendimento e confiança. E cobre ajuda e sobre. Identificação da operadora depende dos dados reais.

<a id="s29-29"></a>

**29.29 · Integração**

src/api.js, src/requests.js e src/team.js. U e E cobrem aceites, pedidos, denúncias e regras da equipe. Revisão manual de políticas de conteúdo e medidas.

<a id="s29-30"></a>

**29.30 · Jurisdição**

src/governance.js. Versões por idioma e país. A apresentação e o aceite comercial estão limitados a BR e pt-BR. Outras jurisdições, moedas e condições financeiras dependem de definição e integração.

<a id="s29-31"></a>

**29.31 · Pendências externas**

.env.example, compose.yaml e scripts/review-policies.js. U verifica bloqueio sem aprovação e invalidação por mudança de texto ou comissão. As variáveis estão descritas adiante.

<a id="s29-32"></a>

**29.32 · Ensaios jurídicos**

test/production.test.js, e2e/production.spec.js e e2e/diagnostics.spec.js. Cenários positivos e negativos em U, E e D. Nenhum deles substitui a aprovação jurídica.

<a id="s29-33"></a>

**29.33 · Aceitação jurídica**

Minutas, histórico e proteção técnica disponíveis para revisão. A validação da operadora, a homologação do gateway e o enquadramento jurídico continuam abertos.

<a id="s30"></a>

**30 · Comunicação**

web/app.js, web/pages.js e web/team.js. Revisão em português de ações, erros e textos de ajuda. V e E exercitam textos principais. Nem todos os retornos antigos foram revisados individualmente.

<a id="s31"></a>

**31 · SEO**

src/seo.js, src/server.js, src/worker.js e web/index.html. /servicos/{id}, canonical, Open Graph, dados estruturados, sitemap e robots. U e B cobrem publicação, escape e exclusão de rascunhos. Sem teste em buscadores.

<a id="s32"></a>

**32 · Banco**

src/schema.js, src/discovery.js e src/governance.js. U verifica instalação repetida e migração anterior de chamados. B verifica integridade. Mudanças aditivas detalhadas adiante.

<a id="s33"></a>

**33 · Hospedagem**

wrangler.jsonc, arquivos de staging, compose.yaml e src/worker.js. SQLite em Durable Object e mídia R2 na Cloudflare. Pages e D1 não são utilizados. B testa adaptador local. DNS, HTTPS real, quotas e bindings remotos sem validação.

<a id="s34"></a>

**34 · Unidade e integração**

test/*.test.js. U passou incluindo condições inválidas, contratos, identidade, reembolsos e concorrência. Sem validação externa com dados reais.

<a id="s35"></a>

**35 · Ponta a ponta**

e2e/production.spec.js, e2e/diagnostics.spec.js, e2e/resilience.spec.js e e2e/ticket-panel.spec.js. E, D, R e V. Falta percorrer a jornada inteira com OAuth, passkey e Stripe externos.

<a id="s36"></a>

**36 · Compatibilidade**

playwright.config.js, e2e/__screenshots__ e e2e/*.spec.js. V e E distinguem executáveis reais e emulação. Sem Firefox, WebKit ou Safari.

<a id="s37"></a>

**37 · Build**

package.json, scripts/build-assets.js, scripts/production-smoke.js e scripts/check.js. B e S aprovados localmente. Não houve implantação, execução de Wrangler ou Docker nem inspeção do domínio de produção.

<a id="s38"></a>

**38 · Concorrência**

test/ticket-http-concurrency.test.js e test/production.test.js. Uma atribuição para 25 clientes HTTP concorrentes, 12 reenvios idempotentes e 48 consultas locais. R e D cobrem demora e conexão limitada. Sem teste agressivo externo ou falha induzida no banco real.

<a id="s39"></a>

**39 · Diagnóstico**

src/api.js, src/ops.js, src/server.js e src/worker.js. Identificador de requisição, registros de erro, saúde e falhas de webhook. U e B produzem erros controlados e testam /healthz. Sem monitoramento externo configurado.

<a id="s40"></a>

**40 · Regressões**

Comparação inicial, testes anteriores e novos, referências visuais e nova execução. Ver seção de falhas. Compatibilidade plena com dados reais, integrações e todas as telas permanece em aberto.

<a id="s41"></a>

**41 · Restrições**

O gateway foi preservado. Dados de ensaio e respostas controladas limitados a testes, sem transações reais ou implantação. Não foram apagados dados de clientes.

<a id="s42"></a>

**42 · Critérios**

Matriz associada por seção aos 1.755 identificadores. VERIFICADO no texto deste relatório corresponde a VERIFIED na lista. Avaliações amplas permanecem parciais.

<a id="s43"></a>

**43 · Git**

Trabalho local na branch codex/refine-kyze-experience. GitHub consultado via comparação remota. A pasta .git está em modo de leitura nesta sessão. Detalhes adiante.

<a id="s44"></a>

**44 · Entrega**

Este relatório, a lista numerada e os arquivos no repositório registram o que foi implementado e os limites. Manter em validação enquanto persistirem itens impeditivos.

## Inventário de rotas e componentes

O roteador de `web/app.js` resolve catálogo, serviço, cadastro, entrada, recuperação, painel, segurança, favoritos, área profissional, pedidos, mensagens, atendimento, equipe e erro. `web/pages.js` implementa sobre, ajuda, central jurídica, privacidade, avisos, denúncia e governança. `web/team.js` monta a navegação e os painéis por permissão. `web/service-images.js` gere a galeria. `web/theme.js` e `web/motion.js` controlam tema e interação. `src/seo.js` trata endereços públicos e metadados. O inventário deriva da leitura dos despachantes. Cada rota pode impor requisitos adicionais de sessão, papel, estado e titularidade.

As operações abaixo têm prefixo `/api/`, exceto `/healthz` e as páginas públicas.

| Área | Consultas GET | Envios POST |
| --- | --- | --- |
| Acesso | me, access-options, session-count, identity/google/start, identity/apple/start, identity/google/return | auth/register, auth/login, auth/recover, auth/social, identity/apple/return, recovery-code, change-password, logout, logout-others, session-revoke, owner-reset condicionado à autorização |
| Mercado | catalog, categories, service, service-images/{id}, favorite-ids, panel | professional, services, service-action, submit-service, favorites, service-images, service-images/delete, service-images/reorder |
| Contratação | orders | orders, order-note, order-action, rate, checkout, stripe/connect, stripe/invoice, stripe/webhook |
| Comunicação | conversations, messages, attachments, notices | conversations, messages, messages/read, attachments, notices, tickets, reply, reopen |
| Direitos | legal, privacy | preferences, export, accept, cases, case-response |

O grupo da equipe usa `/api/team/`. O fluxo de entrada verifica a sessão da conta e autentica o membro com passkey. As ações seguintes exigem sessão elevada e autorização no servidor.

| Área | Consultas GET | Envios POST |
| --- | --- | --- |
| Identificação | access | enroll/options, enroll/verify, auth/options, auth/verify, logout |
| Gestão | overview, queue, operators, ticket, members, users, audit, registry | invite, revoke, role, profiles/approve, profiles/suspend, services/decision, measures |
| Chamados | ticket, queue | tickets/claim, tickets/reply, tickets/note, tickets/manage, tickets/release, tickets/transfer, tickets/resolve, tickets/close, tickets/reopen |
| Catálogo e governança | categories, taxonomy, legal, cases | categories, taxonomy, legal, cases |
| Operações financeiras | finance, settings, ledger, evidence | disputes/resume, transfer, refund |

## Banco, configuração e liberação

1. Antes de migrar, preservar cópia verificável do SQLite e inventário dos objetos de mídia. Ensaiar a restauração em volume ou ambiente separado. Em Cloudflare, validar recuperação do Durable Object e cópia de R2 separadamente. Seguir [o roteiro de homologação e retorno](docs/staging-and-rollback.md). Em caso de reversão, suspender novas operações financeiras, reconciliar eventos recebidos e tratar alterações posteriores à cópia antes de voltar a aceitar escrita.
2. A instalação cria perfis e detalhes em JSON, metadados de categoria, busca FTS e gatilhos, avaliações públicas, restrições, contratos, documentos, aprovações e aceites. Também cria casos e histórico, anexos, sessões e expiração de recuperação, estados OAuth, preferências, avisos, leitura de chamados, chaves de mensagem, líquido e reembolsos. A migração jurídica v2 registra as minutas iniciais uma vez. Modificar o arquivo de minutas não atualiza documentos existentes. Novas versões passam pelo painel.
3. Definir `PUBLIC_ORIGIN` como origem HTTPS sem barra final. Para VPS, definir `KYZE_DOMAIN` e revisar proxy, persistência e backup. Configurar `KYZE_ENVIRONMENT` explicitamente por instalação. Usar `production` somente no ambiente correspondente. O Worker precisa de `ASSETS`, `MARKETPLACE` e `MEDIA`. Confirmar bucket, cron, domínio e segredos por ambiente. Os anexos de conta vão ao SQLite com autorização e limite individual de 500 KiB. Planejar retenção, volume e custos.
4. Informar `KYZE_LEGAL_NAME`, `KYZE_LEGAL_ID`, `KYZE_BUSINESS_ADDRESS`, `KYZE_REPRESENTATIVE`, `KYZE_SUPPORT_CONTACT`, `KYZE_PRIVACY_CONTACT`, `KYZE_CONTROLLER`, `KYZE_DPO_REVIEW`, `KYZE_COMMERCIAL_RULES`, `KYZE_AUTHORIZED_COUNTRIES` e `SELLER_SHARE_BPS`. Validar comissão, prazos, tributos, guarda, descarte, comunicações de incidentes e transferências de dados. O exemplo de percentual não é uma decisão comercial.
5. Em instalação nova sem equipe, executar `node scripts/review-policies.js` com os campos institucionais no ambiente restrito. O comando apresenta as minutas e o SHA-256 do conjunto. Só depois de aprovação efetiva do texto e dos dados, configurar `KYZE_LEGAL_APPROVAL=approved` e `KYZE_INITIAL_RELEASE_SHA256` com o valor aprovado. O primeiro acesso à API elegível registra a publicação inicial. Remover a impressão de inicialização após conferir a publicação. Para base com equipe, usar a revisão e publicação no painel. Não ativar dados de demonstração em produção.
6. Provisionar o primeiro proprietário com `KYZE_OWNER_BOOTSTRAP_TOKEN` secreto e aleatório de pelo menos 32 caracteres, conta autenticada, aceite e passkey. Retirar o segredo após uso. Validar recuperação e revogação. Segredos devem ficar fora do repositório.
7. Registrar retornos HTTPS em `/api/identity/google/return` e `/api/identity/apple/return`. Usar `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APPLE_CLIENT_ID` e `APPLE_CLIENT_SECRET` válido com rotação. Sem esses dados, a opção correspondente fica oculta. Validar entrada, recusa, identidade já existente e expiração em cada provedor.
8. Homologar Stripe em ambiente separado com `STRIPE_MODE=test`, `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET` de teste. Configurar `/api/stripe/webhook`, Connect, tributação, emissão de fatura e eventos tratados por `src/stripe.js`. Conferir recusa, confirmação assinada, duplicidade, disputa, estorno, disponibilidade e repasse nos extratos de teste. Reservar `live` e chaves correspondentes para liberação comercial autorizada. Nenhuma chave ou confirmação de homologação externa foi fornecida nesta execução.

## Fontes para revisão

A redação inicial considera a [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) para direitos e tratamento, o [CDC](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm) e o [Decreto 7.962](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm) para oferta, atendimento e cancelamento, o [Marco Civil](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm) para registros e a [Lei de Direitos Autorais](https://www.planalto.gov.br/ccivil_03/leis/l9610.htm) para licenças. A equipe responsável deve validar aplicabilidade, fluxos e prazos com assessoria jurídica. Referências técnicas de [webhooks](https://docs.stripe.com/webhooks), [transferências](https://docs.stripe.com/connect/separate-charges-and-transfers) e [limites de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/limits/).

## Git e estado da lista

A leitura local mais recente mostrou a branch `codex/refine-kyze-experience` em `bab688d`, com um commit à frente da referência local `origin/codex/refine-kyze-experience` (`4ee3622`). Esse commit já estava no histórico quando a situação foi conferida após as alterações. A referência local não confirma o estado atual do GitHub. A tentativa de `git fetch` não pôde gravar `.git/FETCH_HEAD`. O diretório de metadados Git está disponível somente para leitura nesta sessão. Nenhuma publicação, sincronização ou alteração do histórico foi feita por esta revisão.

### Comandos para o proprietário do repositório

Execute no PowerShell com acesso de escrita ao repositório. Confirme o nome da branch, examine o conteúdo e pare se aparecerem mudanças de outra tarefa ou se o índice já estiver preparado com outros arquivos. Para um arquivo compartilhado com outras mudanças, selecione apenas as partes relevantes com `git add -p`. Não inclua o arquivo de revisão compactado, artefatos temporários ou segredos.

```powershell
Set-Location -LiteralPath 'C:\Users\Occds Santos\Desktop\kyze'
git status -sb
git log -1 --oneline
git diff --stat
git diff --check
git diff --cached --stat

git add -- web/app.js web/index.html web/motion.js web/style.css web/theme.js
git diff --cached --check
git diff --cached --stat
git commit -m "feat: melhora acesso, catálogo e navegação responsiva da Kyze"

git add -- scripts/cold-review.js scripts/visual-review.js e2e/interaction.spec.js e2e/panel-states.spec.js
git add -- e2e/__screenshots__/Chromium-Desktop/kyze-catalog-desktop.png e2e/__screenshots__/Chromium-Desktop/kyze-service-editor.png
git diff --cached --check
git diff --cached --stat
git commit -m "test: cobre navegação, estados dos painéis e estabilidade visual"

git add -- CONFIGURACAO_FINAL.md PRODUCTION_READINESS.md PRODUCTION_CHECKLIST.md
git diff --cached --check
git diff --cached --stat
git commit -m "docs: registra evidências, limites e configuração da Kyze"
```

Para avaliar a sincronização, confira se os commits terminaram e se a árvore está limpa. Atualize as referências e leia as diferenças.

```powershell
git status -sb
git fetch origin
git log --left-right --oneline HEAD...origin/codex/refine-kyze-experience
git log --left-right --oneline HEAD...origin/main
```

Se for integrar as mudanças revisadas, permaneça na branch de trabalho. Execute um merge de cada vez e pare em qualquer erro.

```powershell
git merge --no-edit origin/codex/refine-kyze-experience
git merge --no-edit origin/main
git diff --name-only --diff-filter=U
```

Em caso de conflito, confira as duas versões de cada arquivo listado, edite, prepare cada resolução com `git add -- caminho-do-arquivo` e confira `git diff --cached --check`. Use `git merge --continue` somente com o conflito resolvido. Repita todos os testes da seção de reprodução no resultado integrado. A publicação remota é uma decisão separada.

| Estado | Linhas | Interpretação |
| --- | ---: | --- |
| VERIFIED | 420 | Evidência de verificação no escopo da matriz |
| IMPLEMENTED | 1.043 | Código, controle ou minuta disponível. Falta validação individual completa |
| IN_PROGRESS | 253 | Cobertura parcial, avaliação ampla ou cenário ainda aberto |
| BLOCKED | 39 | Dependência externa, referência indisponível ou restrição do ambiente |

A contagem preserva 1.558 textos distintos e 197 repetições nos respectivos contextos, inclusive exemplos, condições e orientações. Ela não representa 1.755 funções independentes. Os pontos parciais e os bloqueios impedem declarar a plataforma pronta para operação comercial.
