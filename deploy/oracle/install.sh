#!/usr/bin/env bash
# Installation de l'API Fin-Track sur une VM Ubuntu (Oracle Cloud Always Free
# ou n'importe quel serveur). Idempotent : peut être relancé pour mettre à jour.
#
#   cd GestDepense/deploy/oracle && sudo ./install.sh
set -euo pipefail

cd "$(dirname "$0")"

if [ "$(id -u)" -ne 0 ]; then
  echo "Lancez ce script avec sudo : sudo ./install.sh" >&2
  exit 1
fi

# 1. Docker ---------------------------------------------------------------
if ! command -v docker >/dev/null 2>&1; then
  echo "==> Installation de Docker"
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

# 2. Pare-feu de la VM ----------------------------------------------------
# Les images Ubuntu d'Oracle bloquent tout sauf SSH via iptables, même si la
# « Security List » de la console autorise 80/443. On ouvre donc ici 80 et 443.
if command -v iptables >/dev/null 2>&1; then
  for port in 80 443; do
    if ! iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
      echo "==> Ouverture du port $port"
      iptables -I INPUT -p tcp -m state --state NEW --dport "$port" -j ACCEPT
    fi
  done
  if command -v netfilter-persistent >/dev/null 2>&1; then
    netfilter-persistent save
  fi
fi

# 3. Configuration --------------------------------------------------------
if [ ! -f .env ]; then
  cp .env.example .env
  chmod 600 .env
fi

set_var() { # set_var NOM valeur : remplace la ligne NOM= dans .env
  sed -i "s|^$1=.*|$1=$2|" .env
}
get_var() { grep -E "^$1=" .env | head -1 | cut -d= -f2-; }

if [ -z "$(get_var APP_KEY)" ]; then
  set_var APP_KEY "base64:$(openssl rand -base64 32)"
  echo "==> APP_KEY générée"
fi
if [ -z "$(get_var DB_PASSWORD)" ]; then
  set_var DB_PASSWORD "$(openssl rand -hex 24)"
  echo "==> Mot de passe PostgreSQL généré"
fi
if [ -z "$(get_var API_DOMAIN)" ]; then
  ip=$(curl -fsS https://api.ipify.org || true)
  if [ -n "$ip" ]; then
    set_var API_DOMAIN "${ip//./-}.sslip.io"
    echo "==> API_DOMAIN = ${ip//./-}.sslip.io (modifiable dans .env)"
  else
    echo "Renseignez API_DOMAIN dans deploy/oracle/.env puis relancez." >&2
    exit 1
  fi
fi

# 4. Démarrage ------------------------------------------------------------
echo "==> Construction et démarrage (premier lancement : quelques minutes)"
docker compose up -d --build

echo
echo "API : https://$(get_var API_DOMAIN)/up"
echo "Suivre les logs : sudo docker compose logs -f api"
