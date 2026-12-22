# Kyze · revisão da home, atendimento e publicação

Revisão local de 16 de dezembro de 2026, a partir da base `5416a33`. O projeto permanece em JavaScript com módulos ES, CSS, Node.js, SQLite e o adaptador de produção para Cloudflare Workers e Durable Objects. Nenhum serviço externo precisa servir fontes ou texturas para abrir o catálogo.

[Ver a home em 1440 × 900](kyze-home.jpg) · [Ver a home em 390 × 844](kyze-mobile.jpg)

## Estado encontrado e decisões

| Item | Origem | Estado inicial | Resultado |
| --- | --- | --- | --- |
| Catálogo, favoritos, busca e categorias | Antigo | Funcionais | Mantidos, com filtros por país, região e faixa de preço |
| Sessão e cadastro social | Antigo | Parcial | Retorno, confirmação, revogação e mensagens de erro tratados |
| Placa inclinável e chamada da home | Antigo | Somente desktop | Substituídas na entrada do catálogo. As buscas filtradas abrem direto nos resultados |
| Título da marca | Ajuste atual | Letras de uma fonte genérica | Máscara SVG desenhada sobre a marca oficial e texto KYZE no DOM |
| Núcleo de cristal | Ajuste atual | Cena interativa com esfera | Prisma facetado, luz pulsante, anéis, arcos, estilhaços e raios em WebGL 2 e Canvas |
| Abertura | Ajuste atual | Ausente | Logo em traçado, progresso real, limite de espera, saída e alternativa sem JavaScript |
| Movimento e acessibilidade | Novo | Parcial | Arraste, teclado, inércia, paralaxe, pausa, entrada opcional e versão estática |
| Atendimento | Antigo | Trava no servidor, abertura frágil na interface | Uma leitura do detalhe, repetição segura e recarga da fila |
| Anúncios | Antigo | Rascunho, imagens e moderação já existiam | Validação do estado no envio, na publicação e na republicação |
| Segurança e apresentação | Ambos | Regras e estilos dispersos | Política de conteúdo, destinos de navegação, tokens, componentes e testes compartilhados |

## Direção visual e movimento

O arquivo oficial é `logo.png`. O título usa o desenho vetorial das letras minúsculas da marca, com haste inclinada, corte diagonal e junção de k e y. O SVG é uma máscara do texto KYZE no título. Nenhuma fonte externa foi necessária. A abertura usa a imagem oficial com o contorno em vetor.

O núcleo tem 24 faces triangulares, duas pontas e duas coroas hexagonais assimétricas. A luz central pulsa por trás das facetas. O shader calcula reflexão e refração sobre um ambiente de luz procedural, com transparência e reflexos de Fresnel. É uma aproximação em tempo real. Os anéis metálicos e os arcos compartilham o teste de profundidade do núcleo. Os estilhaços são instanciados. A geometria ramificada dos raios é gerada no Canvas 2D e o brilho reage ao ponteiro.

A entrada espera cinco etapas observáveis. São elas a decodificação da logo, a máscara do título, as fontes do documento, o pôster e o primeiro quadro WebGL ou a escolha da alternativa estática. Cada uma vale um quinto da barra. Em uma abertura normal, o tempo mínimo de 1,2 s serve apenas para evitar uma piscada. Se o recurso demorar, o limite libera os controles em 5,6 s e a saída termina em cerca de 6 s. Pular, Escape ou navegar também libera a página. O armazenamento de sessão evita repetir a abertura em novas cargas na mesma aba. Se esse armazenamento for bloqueado, a página continua funcional e a abertura pode voltar ao recarregar.

O pôster foi renderizado com o shader da cena. O caminho principal usa OffscreenCanvas em um Worker e a alternativa usa WebGL 2 na página. Sem WebGL ou ao solicitar movimento reduzido, o pôster permanece visível. O custo de renderização varia conforme a capacidade do aparelho e a demora dos quadros. O desenho para quando a aba fica oculta ou a cena sai da tela. O botão de pausa interrompe a animação contínua, e as setas permitem girar o cristal manualmente.

As receitas de [transitions.dev](https://transitions.dev/) foram adaptadas ao CSS e à Web Animations API do projeto. Menus, diálogos, páginas, avisos e entradas escalonadas usam variáveis globais. O deslocamento do núcleo acompanha a rolagem nativa. O conteúdo do catálogo fica disponível para leitura sem esperar animações.

## Correções verificáveis

### Chamado assumido sem conversa

A interface buscava o detalhe ao clicar e novamente ao renderizar. Se a segunda leitura falhasse, a tela perdia a conversa e anunciava sucesso. A interface agora mantém apenas o identificador, usa a leitura do painel e permite tentar novamente sem repetir a atribuição. Em conflito, atualiza a fila e informa a resposta do servidor. O tratamento de sessão expirada continua separado.

```js
if(claim)await api('team/tickets/claim',{ticketId})
if(state!==teamUiState||locationState().route!=='equipe')return
state.view='tickets'
state.ticket={id:ticketId}
const rendered=await render()
if(!rendered)return
```

O servidor conserva a inserção condicional e a transação que atualiza o status, o histórico e a auditoria. A repetição pelo titular devolve o mesmo vínculo. A comparação de identidade aceita as representações textual e numérica do banco. A ação exige também a permissão de leitura.

```js
if(!hasPermission(staff,'moderation.tickets.read')||!hasPermission(staff,permissions[action]))fail(403,'Você não tem permissão para esta ação.')
const own=String(current.operator)===String(user.id)
```

### Abertura e leitura pública

A home anterior ficava no esqueleto de carregamento se o JavaScript estivesse desativado. Agora o servidor fornece um bloco `noscript` com os serviços públicos mais recentes. Títulos e descrições passam pela codificação de HTML. A busca interativa e as operações autenticadas continuam dependendo de JavaScript.

```js
const rows=db.prepare('SELECT id,title FROM public_services ORDER BY id DESC LIMIT 12').all()
const links=rows.map(s=>'<li><a href="/servicos/'+encode(s.id)+'">'+encode(s.title)+'</a></li>').join('')
```

### Destinatário de uma transferência

A consulta anterior buscava uma palavra dentro do JSON das permissões. Uma pessoa podia receber um ticket sem conseguir abri-lo ou responder. A fila e a transferência usam as permissões efetivas do cargo, e a transação revalida o destinatário antes de alterar a atribuição.

```js
function canHandleTicket(member){
  const grants=permissionsFor(member)
  return ['team.access','moderation.queue','moderation.tickets.read','moderation.tickets.claim','moderation.tickets.reply'].every(p=>grants.includes(p))
}
```

### Exclusão, cópia e armazenamento

A remoção esperava o armazenamento externo antes de excluir o anúncio no banco. Outra aba podia enviar o rascunho para análise nesse intervalo. A transação agora verifica os vínculos, registra as chaves de limpeza e remove o anúncio e suas referências antes da chamada assíncrona. Se a exclusão física falhar, o trabalho agendado tenta novamente. A cópia só aparece quando as imagens já foram copiadas e a origem e a cota foram conferidas outra vez.

```js
// Dentro da transação de exclusão, após verificar propriedade, estado e vínculos.
for(const image of oldImages)enqueueRemoval(db,image.objectKey,now)
db.prepare('DELETE FROM favorites WHERE service_id=?').run(service)
db.prepare('DELETE FROM service_review_state WHERE service_id=?').run(service)
db.prepare('DELETE FROM service_images WHERE service_id=? AND owner=?').run(service,id)
db.prepare('DELETE FROM services WHERE id=? AND user_id=?').run(service,id)
```

```js
// Depois do commit.
await removeMedia(db,env.MEDIA,removed)
```

### Envio de uma versão desatualizada do anúncio

O formulário de envio era independente do formulário de edição. A página agora exige salvar as alterações de texto e imagem e concluir o upload antes do envio.

```js
if(editor.dataset.changed||editor.hasAttribute('aria-busy')){
  announce('Salve o rascunho e aguarde o envio das imagens antes de publicar.')
  editor.querySelector('button[type=submit]')?.focus()
  return
}
```

O servidor valida o identificador antes da consulta, verifica o proprietário e reavalia o estado do perfil e da categoria dentro da transação. Perfis pendentes podem mandar para análise. A publicação exige aprovação e referência de verificação. A desativação da categoria durante a análise também bloqueia a publicação.

```js
if(!draft)fail(409,'Anúncio indisponível para envio.')
if(draft.status==='suspended')fail(403,'Seu perfil profissional está suspenso.')
if(!activeCategories().includes(draft.category))fail(409,'Escolha uma categoria ativa e salve o rascunho antes de enviar.')
```

### Troca de imagem no limite da galeria

A inclusão antes da exclusão impedia a troca da sexta imagem. A nova reserva identifica a imagem substituída e confere proprietário, anúncio e estado. O banco só troca a referência depois de o armazenamento receber o arquivo novo. A remoção do objeto antigo ocorre após a confirmação. Uma falha nessa limpeza gera o evento `media.cleanup` para reconciliação.

```js
if(count.serviceCount-(previous?1:0)>=SERVICE_IMAGE_COUNT)fail(409,'Cada anúncio pode ter até 6 imagens.')
if(count.bytes-(previous?.size||0)+sanitized.bytes.byteLength>SERVICE_IMAGE_QUOTA)fail(413,'Você atingiu a cota de 30 MB em imagens.')
```

### Conteúdo da interface e entrada de dados

Sugestões usam nós de opção. Os modelos escapam texto, e `viewFragment` restringe elementos, atributos executáveis e destinos antes da montagem. A verificação estática recusa novas atribuições a `innerHTML` e `outerHTML` no cliente. A política de conteúdo parte de `default-src 'none'` com exceções explícitas para a própria origem, imagens locais e prévias. Scripts, estilos e o Worker são locais. A página não usa scripts ou folhas de estilo de terceiros que precisem de SRI.

```js
search.list.replaceChildren(...searchHistory().map(t=>new Option(t,t)))
main.replaceChildren(viewFragment(content))
```

A identidade Google usa PKCE S256. O vínculo de método exige confirmação e a sessão é verificada depois do login. Erros internos usam mensagem pública genérica. As mudanças são controles defensivos pontuais, sem certificação de conformidade ou garantia de ausência de falhas.

### Paleta e contraste

Uma segunda declaração de cores sobrescrevia os tokens da marca. O teste anterior procurava valores de uma paleta antiga no CSS. Os valores de azul foram recalculados e os testes verificam os dois temas e os pares de texto com contraste mínimo de 4,5 para 1.

```css
:root {
  --primary:#144ea8;--tint:#126ac2;--deep:#031837;
  --action:#8bd7ff;--action-hover:#b1ebff;--action-border:#2878ac;
}
```

### Painel de categorias e contraste

Um campo do formulário administrativo se chama `attributes`. Em um formulário HTML esse nome pode ocultar a coleção de atributos. A verificação usa os métodos de Element diretamente para ler as propriedades corretas. A opção ativa do menu da equipe passou de azul claro para o azul primário com texto branco. O teste de contraste foi repetido nos dois temas.

```js
for(const name of Element.prototype.getAttributeNames.call(node)){
  // Verificação de atributos e destinos em web/app.js
}
```

## Verificação local

Na rodada final, o lint conferiu 71 arquivos JavaScript e o build de produção passou. O `git diff --check` terminou sem erros.

| Suíte | Aprovados |
| --- | ---: |
| Node.js, SQLite e integração | 40 de 40 |
| Chrome desktop, suíte completa | 47 de 47 |
| Pixel 7 emulado, seleção de login, filtros, interação, sessão, chamados e cena 3D | 25 de 25 |

| Medida | Desktop | Celular emulado |
| --- | ---: | ---: |
| Lighthouse Performance na home com a abertura | 100 | 94 |
| CLS | 0 | 0 |
| LCP | 0,62 s | 2,85 s |
| Tempo total de bloqueio | 0 ms | 83 ms |

Resultados de laboratório em 16 de dezembro, com o catálogo local de teste e uma sessão nova para cada perfil. O Lighthouse mede a pintura do conteúdo. O tempo de abertura é controlado separadamente e pode ultrapassar o LCP. O teste com latência de 400 ms, 750 kbit/s de download e CPU 6× mais lenta confirmou o acesso ao catálogo e o foco na busca.

- A tentativa de enviar o anúncio para análise durante uma exclusão foi exercitada com armazenamento simulado. A falha de uma exclusão física deixou uma entrada na fila. O processamento posterior removeu o objeto e preservou as seis imagens do anúncio original.
- A disputa de 25 clientes HTTP teve um vencedor. Os 24 restantes receberam conflito. Só o titular entre esses atendentes conseguiu abrir o chamado e repetir a operação sem duplicar o histórico.
- O teste de sessão durou 15 minutos, com 31 rodadas, 268 requisições e 8 revogações. Servidor, contas e dados de teste ficaram isolados.
- O adaptador do Worker foi exercitado localmente com 16 arquivos, 10 rotas e 48 consultas. O teste verifica também a recusa esperada de cadastro sem a configuração necessária.
- A captura com WebGL registrou 61 envios de quadro ao Worker em uma amostra de um segundo. Fora da tela houve zero envios. A ocultação simulada da aba também pausou a cena, que voltou a desenhar após a retomada. Não houve erros de console nesse percurso. A amostra não garante 60 FPS em outros dispositivos.
- A verificação visual cobriu larguras de 320 a 3440 px. Na abertura, a barra parou em quatro de cinco recursos com a imagem retida e concluiu ao liberar o arquivo. A página abriu também com o armazenamento de sessão bloqueado, sem JavaScript, sem WebGL e com movimento reduzido.

## Limites e próximos passos

1. Repetir `npm audit` com o registro npm acessível. O acesso ao serviço de alertas retornou EACCES nas verificações de dependências e não há veredito sobre vulnerabilidades das dependências.
2. Validar em celulares físicos e no Safari, especialmente giroscópio, bateria e estabilidade da taxa de quadros.
3. Validar em homologação HTTPS com provedores OAuth e pagamentos de teste configurados. A revisão não publicou o projeto nem movimentou dinheiro.

## Execução e reprodução

Com Node.js 24.15 ou superior, execute na pasta do projeto. Use `npm ci` em uma instalação nova com acesso ao registro. Para abrir a aplicação, rode `npm start` e acesse [localhost:3000](http://localhost:3000/#catalogo).

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd test
node scripts/production-smoke.js
$env:KYZE_CHROME = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run test:e2e -- --project="Chromium Desktop" --workers=1
npm.cmd run test:e2e -- opening.spec.js orbit.spec.js interaction.spec.js access-flow.spec.js filters.spec.js ticket-panel.spec.js session.spec.js --project="Pixel 7 Android" --workers=1
node scripts/hero-performance.js
node scripts/session-soak.js 15
npm.cmd audit
```

O comando de lint usa o verificador do projeto para sintaxe, conflitos, padrões de credenciais e manipulação insegura de HTML. Os testes abrem bases isoladas. O teste de desempenho abre um servidor temporário em loopback. Para atualizar o pôster após mudar a arte, rode `node scripts/crystal-poster.js`.

## Arquivos da revisão

| Área | Arquivos |
| --- | --- |
| Cena | `web/motion.js`, `web/orbit.js`, `web/orbit-worker.js`, `web/kyze-word.svg`, `web/crystal-poster.webp` |
| Interface | `web/index.html`, `web/theme.js`, `web/style.css`, `web/app.js`, `web/pages.js`, `web/team.js`, `web/service-images.js` |
| Servidor | `src/server.js`, `src/worker.js`, `src/api.js`, `src/schema.js`, `src/seo.js`, `src/media-cleanup.js`, `src/team.js`, `src/account.js`, `src/auth-methods.js`, `src/identity.js`, `src/recovery.js`, `src/discovery.js`, `src/catalog.js`, `src/governance.js` |
| Ferramentas | `package.json`, `package-lock.json`, `scripts/build-assets.js`, `scripts/check.js`, `scripts/production-smoke.js`, `scripts/crystal-poster.js`, `scripts/hero-performance.js`, `scripts/session-soak.js` |
| Testes | `test/catalog-client.test.js`, `test/images.test.js`, `test/palette.test.js`, `test/production.test.js`, `test/social.test.js`, `test/ticket-http-concurrency.test.js`, `test/worker.test.js` |
| Navegador | `e2e/access-flow.spec.js`, `e2e/accessibility.spec.js`, `e2e/filters.spec.js`, `e2e/interaction.spec.js`, `e2e/opening.spec.js`, `e2e/orbit.spec.js`, `e2e/production.spec.js`, `e2e/session.spec.js`, `e2e/ticket-panel.spec.js` e as referências visuais do [catálogo](../e2e/__screenshots__/Chromium-Desktop/kyze-catalog-desktop.png) e do [editor](../e2e/__screenshots__/Chromium-Desktop/kyze-service-editor.png) |
| Documentação | `docs/revisao-kyze.md`, `docs/kyze-home.jpg`, `docs/kyze-mobile.jpg` |
