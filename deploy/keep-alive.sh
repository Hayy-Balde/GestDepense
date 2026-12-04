#!/usr/bin/env bash
# Garde le service Render éveillé : l'offre gratuite met le service en veille
# après 15 min sans requête, et le réveil prend ~30-60 s.
#
# Usage :
#   RENDER_URL=https://mon-service.onrender.com deploy/keep-alive.sh
#     → un seul appel (trois tentatives).
#   RENDER_URL=… DURATION_MIN=345 INTERVAL_SEC=300 deploy/keep-alive.sh
#     → appelle /health toutes les INTERVAL_SEC secondes pendant DURATION_MIN
#       minutes (mode utilisé par .github/workflows/keep-alive.yml).
#
# Pourquoi une boucle : les tâches planifiées de GitHub Actions ne sont pas
# garanties. Un cron « toutes les 10 min » n'était déclenché que quelques fois
# par jour, et le service s'endormait entre deux. Un job qui reste actif des
# heures ne dépend plus de la ponctualité du planificateur.
set -uo pipefail

url="${RENDER_URL:?Définir RENDER_URL (ex. https://mon-service.onrender.com)}"
url="${url%/}/health"
duration_min="${DURATION_MIN:-0}"
interval_sec="${INTERVAL_SEC:-300}"

# Un service endormi peut mettre jusqu'à une minute à répondre : on laisse
# 90 s et trois tentatives avant de déclarer l'échec.
ping_once() {
  local attempt code
  for attempt in 1 2 3; do
    code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 90 "$url" 2>/dev/null) || code=""
    if [ "$code" = "200" ]; then
      echo "$(date -u +%H:%M:%S) OK ($url → $code, tentative $attempt)"
      return 0
    fi
    echo "$(date -u +%H:%M:%S) Tentative $attempt : ${code:-pas de réponse}" >&2
    sleep 10
  done
  echo "$(date -u +%H:%M:%S) Échec : $url ne répond pas en 200" >&2
  return 1
}

if [ "$duration_min" -le 0 ]; then
  ping_once
  exit $?
fi

deadline=$(( $(date +%s) + duration_min * 60 ))
pings=0
failures=0
while [ "$(date +%s)" -lt "$deadline" ]; do
  pings=$((pings + 1))
  ping_once || failures=$((failures + 1))
  remaining=$(( deadline - $(date +%s) ))
  [ "$remaining" -le 0 ] && break
  sleep $(( remaining < interval_sec ? remaining : interval_sec ))
done

echo "Terminé : $pings appel(s), $failures échec(s)."
# Échec du job seulement si le service n'a jamais répondu : une panne isolée
# (redéploiement Render) ne doit pas noyer les notifications.
[ "$failures" -lt "$pings" ]
