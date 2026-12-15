# Staging, promoção e rollback

## Ambiente ativo

O Worker publicado para validação é kyze-staging, em https://kyze-staging.mcviniciussto.workers.dev. Ele usa namespace de Durable Object SQLite separado da produção, KYZE_ENVIRONMENT=staging, origem pública restrita ao domínio de staging e X-Robots-Tag: noindex, nofollow.

R2 ainda não foi habilitado pela conta Cloudflare. A criação do bucket retornou o código 10042. O deploy ativo usa wrangler.staging-sqlite.jsonc, que armazena imagens de staging no Durable Object SQLite com cota global de 128 MiB. O Worker aplica limites menores por arquivo, serviço e conta. Nenhum bucket de produção foi criado ou publicado nesta rodada.

Para habilitar R2, ative o serviço na conta Cloudflare e crie o bucket kyze-staging-media. Depois publique usando wrangler.staging.jsonc. Essa configuração mantém o mesmo nome do Worker e a mesma base de staging. O código encaminha objetos para R2 quando a binding MEDIA estiver configurada.

## Publicação em staging

~~~powershell
npx wrangler deploy --config wrangler.staging-sqlite.jsonc
~~~

Com R2 provisionado e ativo, use:

~~~powershell
npx wrangler deploy --config wrangler.staging.jsonc
~~~

O cron configurado para o ambiente normal é */15 * * * *. A rota /healthz em staging informa ran e released após uma execução real. O teste foi feito com frequência de um minuto por um intervalo breve e a configuração foi depois restaurada para quinze minutos. A validação confirmou o evento real pelo campo cron.ran.

## Segredos de staging

Configure o token de bootstrap apenas no Worker de staging, use valor aleatório com pelo menos 32 caracteres e remova-o depois de criar o Owner.

~~~powershell
npx wrangler secret put KYZE_OWNER_BOOTSTRAP_TOKEN --config wrangler.staging-sqlite.jsonc
npx wrangler secret delete KYZE_OWNER_BOOTSTRAP_TOKEN --config wrangler.staging-sqlite.jsonc
~~~

Não copie cookies, tokens, chaves ou dados de produção para staging. Não configure pagamentos reais no ambiente de testes.

## Rollback da produção publicada

A versão de produção preservada antes desta rodada é de95056b-e3a3-4fd2-8b19-b917f7791fc2. A ajuda local do Wrangler confirmou este comando:

~~~powershell
npx wrangler rollback de95056b-e3a3-4fd2-8b19-b917f7791fc2 --name kyze --yes
~~~

Esse comando atua na produção. Use-o somente para reverter uma promoção autorizada ou em incidente operacional. Não apague o Durable Object nem o bucket ao reverter código. O schema SQLite é aditivo. Uma versão anterior pode não exibir a galeria até que a implementação atual seja promovida novamente.

Depois de um rollback autorizado, confira /healthz, login, leitura de serviços e tickets. O endpoint de acesso da equipe sem sessão deve continuar recusando a requisição.

## Promoção para produção

1. Revisar os resultados de teste e as telas capturadas em docs/qa-staging.md.
2. Provisionar o bucket de produção kyze-production-media e as variáveis necessárias antes de escolher wrangler.jsonc.
3. Confirmar exportação/backup operacional, limites, monitoramento e plano de rollback.
4. Publicar produção apenas com autorização expressa do responsável.
5. Depois da promoção, validar sessão, postagem, upload, atendimento, cron e cabeçalhos e acompanhar erros e latência.