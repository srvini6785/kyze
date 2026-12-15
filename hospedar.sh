#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
command -v docker >/dev/null 2>&1 || { echo "Instale o Docker com o plugin Compose na VPS."; exit 1; }
if [ ! -f .env ]; then
  printf 'Domínio público da Kyze (ex.: kyze.com.br): '
  read -r domain
  case "$domain" in ''|*[!a-zA-Z0-9.-]*) echo "Informe somente o nome de domínio."; exit 1;; esac
  sed "s/^KYZE_DOMAIN=$/KYZE_DOMAIN=$domain/" .env.example > .env
fi
docker compose up -d --build
printf '%s\n' 'Aplicação iniciada. O domínio e as opções da Stripe ficam em .env.'
