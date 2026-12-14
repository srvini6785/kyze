# Kyze

## Catálogo no Cloudflare Workers

Na integração Git da Cloudflare, use a raiz do repositório e o comando de deploy `npx wrangler deploy`. O Wrangler prepara os arquivos públicos e cria o Durable Object SQLite da Kyze na primeira publicação. O Worker atende a interface e a API no mesmo domínio. Para testar localmente, execute `npx wrangler dev`.

O primeiro banco do Worker começa vazio. Instalações Node existentes mantêm seu próprio SQLite. O painel do site usa o banco Durable Object do Worker; o console privado e os backups VPS usam o SQLite Node da instalação. O catálogo do Worker lista os serviços publicados de profissionais aprovados no banco do Worker.

Após publicar, abra `/api/me` em uma janela anônima para conferir a resposta `{"user":null}`. Em `/api/catalog`, confira as listas de categorias e serviços. Se usar pagamentos no Worker, configure `PUBLIC_ORIGIN` com o endereço HTTPS público e as credenciais da Stripe no ambiente do Worker.

## Hospedar

Use uma VPS Linux com Docker e o plugin Compose. Aponte o registro A do domínio para o IPv4 da VPS. Se usar AAAA, o IPv6 também deve chegar à VPS. Libere as portas TCP 80 e 443. Extraia este pacote, entre na pasta e execute:

```sh
sh hospedar.sh
```

Na primeira execução, informe o domínio. O Compose sobe a aplicação, o proxy HTTPS, o painel privado da equipe e o processo de backup. A emissão do certificado depende do DNS e do acesso às portas públicas. Atualizações usam o mesmo comando na mesma instalação. Preserve o arquivo .env e os volumes. Para desenvolvimento local no Windows com Node 24.15 ou superior, use Iniciar-Kyze.cmd.

## Stripe

Consulte [integração, testes e recuperação do Owner](docs/integracao.md). Use bancos separados por ambiente. O cadastro do freelancer para receber acontece no Stripe Connect em Pedidos.

## Painéis da Kyze

### Painel do site publicado

O painel de equipe do site usa o mesmo banco Durable Object SQLite do catálogo público. O acesso fica em **Minha conta → Painel da equipe** (rota #equipe) e aparece somente para contas com papel ativo.

1. Configure `PUBLIC_ORIGIN` com a origem HTTPS exata do site. No projeto autenticado pelo Wrangler, crie um segredo temporário de Owner: `npx wrangler secret put KYZE_OWNER_BOOTSTRAP_TOKEN`. Use um valor aleatório com pelo menos 32 caracteres; nunca o inclua no repositório, em .dev.vars versionado ou em mensagens.
2. Crie e entre na conta Kyze escolhida para Owner, abra **Minha conta → Painel da equipe**, informe o segredo e cadastre uma passkey integrada ao aparelho, como Windows Hello ou Google Password Manager no Chrome; não é necessária uma chave USB. A configuração só funciona uma vez, antes do primeiro membro ser gravado.
3. Depois da ativação, remova o segredo de bootstrap: `npx wrangler secret delete KYZE_OWNER_BOOTSTRAP_TOKEN`.
4. O Owner pesquisa uma conta já existente e cria um convite. O link é de uso único, expira em 24 horas e só pode ser aceito pela conta escolhida. Confirme a identidade da pessoa por um canal confiável e entregue o link por esse canal. Ainda não há provedor de e-mail transacional nem verificação automática de e-mail.
5. A pessoa entra na mesma conta indicada e aceita o convite com uma passkey. O Owner pode conceder Administração, Supervisão ou Moderação; Administradores podem convidar e revogar apenas Moderadores. Revogar um acesso invalida imediatamente as sessões e as passkeys daquele membro.

As ações disponíveis dependem de permissões verificadas pela API: revisão de perfis e anúncios, atendimento por chamado assumido, gestão de categorias, indicadores e auditoria. A trilha de auditoria não pode ser alterada pela aplicação. O acesso da equipe dura 15 minutos e exige a sessão normal da conta Kyze e a passkey. Apenas o Owner pode confirmar repasses no Financeiro. O painel não coleta documentos ou biometria para KYC; a aprovação registra apenas uma referência externa conferida manualmente.

### Console privado das instalações VPS

O console operacional local continua separado do painel do site Worker e usa somente o SQLite da instalação Node/VPS. Para acessá-lo, mantenha um túnel SSH aberto:

    ssh -L 3091:127.0.0.1:3091 usuario@SEU-SERVIDOR

Na sessão SSH, entre na pasta da Kyze e execute docker compose exec app node src/ops.js acesso marcos. Abra http://127.0.0.1:3091 no navegador da sua máquina e cole o código. O código vale por cinco minutos e permite uma entrada. A sessão dura trinta minutos. Restrinja o acesso SSH e Docker à equipe autorizada. Não publique o console no proxy nem o exponha no firewall.

## Dados e operação

A instalação usa uma instância Node com SQLite em volume persistente. O proxy Caddy gerencia HTTPS. Os snapshots do banco são feitos a cada 15 minutos e o processo guarda os 96 mais recentes em um segundo volume da mesma VPS. Para recuperação de perda do servidor, exporte os snapshots criptografados e guarde uma cópia da chave de recuperação em local separado. Cada novo backup usa age. O SQLite principal e snapshots antigos com extensão .sqlite continuam legíveis para quem tiver acesso aos respectivos volumes. Uma instalação nova começa com catálogo vazio.

- Status dos serviços: `docker compose ps`
- Logs operacionais: `docker compose logs --tail=100 app edge backup`
- Lista de snapshots: `docker compose exec backup ls -lt /app/backups`
- Exportar o backup criptografado com `docker compose cp backup:/app/backups/NOME.sqlite.age ./copia.sqlite.age`.
- Guarde a chave uma vez em local privado, fora da VPS e separado dos backups. Em uma pasta privada fora do projeto, execute `docker cp "$(docker compose -f /caminho/para/compose.yaml ps -q backup):/app/backup-keys/identity.txt" ./kyze-identity.txt`. A perda dessa chave impede a recuperação das cópias criptografadas.
- Na máquina de recuperação com age instalado, em uma pasta privada, execute `umask 077` e `age -d -i kyze-identity.txt -o copia-kyze.sqlite copia.sqlite.age`. Use um nome de saída livre. Continue com a restauração abaixo.
- Recuperar em uma **nova instalação com volume vazio**: na pasta nova com .env configurado, execute `docker compose build app` e `docker compose run --rm --no-deps -v "$PWD/copia-kyze.sqlite:/restore.sqlite:ro" app sh -c 'test ! -e /app/data/kyze.sqlite && cp /restore.sqlite /app/data/kyze.sqlite'`. Em seguida, inicie o Compose. Mantenha a instalação anterior preservada. Faça a troca do domínio após a conferência dos dados. O arquivo de snapshot deve ser legível pelo usuário node do contêiner.
- Concilie pagamentos e repasses pelo Dashboard da Stripe. Consulte o histórico antes de repetir uma operação.

## Limites desta entrega

A validação local não substitui a homologação no ambiente Stripe da plataforma.


## Interface e experiência

A identidade visual combina a paleta de índigo e azul-céu com o símbolo e a arte metálica da Kyze. O hero usa camadas CSS 3D e reage ao mouse e ao toque, sem WebGL ou dependências adicionais. O movimento pausa fora da área visível, é removido ao navegar e fica estático quando o sistema pede movimento reduzido; no toque, o tilt acontece enquanto a pessoa pressiona a cena.

Para conferir localmente, use Node 24.15 ou superior e execute `node src/server.js`; abra `http://127.0.0.1:3000`. Rode `npm test` para a suíte existente. No navegador, confira a página em 320, 375, 768, 1440 e 3840 px de largura, navegue por teclado e ative **Reduzir movimento** nas configurações de acessibilidade do sistema. Teste também os temas claro, escuro e sistema. No deploy Cloudflare, rode `npx wrangler dev`.