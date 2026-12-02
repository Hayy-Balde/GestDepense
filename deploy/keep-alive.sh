#!/usr/bin/env bash
# Garde le service Render éveillé : l'offre gratuite met le service en veille
# après 15 min sans requête, et le réveil prend ~30-60 s.
#
# Usage : RENDER_URL=https://mon-service.onrender.com deploy/keep-alive.sh
# Appelé toutes les 10 min par .github/workflows/keep-alive.yml.
set -euo pipefail

url="${RENDER_URL:?Définir RENDER_URL (ex. https://mon-service.onrender.com)}"
url="${url%/}/health"

# Un service endormi peut mettre jusqu'à une minute à répondre : on laisse
# 90 s et trois tentatives avant de déclarer l'échec.
for attempt in 1 2 3; do
  if code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 90 "$url") && [ "$code" = "200" ]; then
    echo "OK ($url → $code, tentative $attempt)"
    exit 0
  fi
  echo "Tentative $attempt : ${code:-pas de réponse}" >&2
  sleep 10
done

echo "Échec : $url ne répond pas en 200" >&2
exit 1
