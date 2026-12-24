#!/usr/bin/env bash
set -e

# Si DATABASE_URL est fourni par Render
if [ -n "$DATABASE_URL" ]; then
    export DB_CONNECTION=pgsql
fi

# IMPORTANT : On vide les caches au démarrage pour éviter les conflits
php artisan config:clear
php artisan route:clear
php artisan view:clear

# Attente active de la base de données
echo "Waiting for database connection..."
for i in $(seq 1 30); do
    if php artisan db:monitor &>/dev/null || php artisan db:show &>/dev/null; then
        echo "Database connected."
        break
    fi
    echo "Attempt $i/30 - waiting for database..."
    sleep 2
done

# Exécution des migrations obligatoires
php artisan migrate --force

# Données de référence (devises, types de compte, taux…) : n'insère que les
# entrées absentes, sans toucher aux modifications faites depuis l'admin.
php artisan db:seed --class='Database\Seeders\ReferenceDataSeeder' --force \
    || echo "Données de référence : échec du seed, démarrage poursuivi." >&2

# Création du lien symbolique storage (pour les avatars)
php artisan storage:link --force 2>/dev/null || true

# Recréer le cache proprement si nécessaire (optionnel, vous pouvez aussi laisser clear en dev)
php artisan config:cache
php artisan route:cache

# Démarrage de Nginx en arrière-plan
nginx -g 'daemon off;' &
NGINX_PID=$!

# Consommateur de la file d'attente.
#
# Les jobs (renouvellement d'abonnements, traitement des récurrences) sont
# `ShouldQueue` : sans ce processus, ils s'accumulent dans la table `jobs` sans
# jamais être exécutés.
#
# `--max-time` fait sortir le worker proprement toutes les heures (libère la
# mémoire accumulée) : la boucle le relance aussitôt. Sans elle, plus aucun job
# n'était traité une heure après le démarrage du conteneur. Le `sleep` évite de
# tourner à vide si le worker plante dès son lancement (base indisponible…).
if [ "${RUN_QUEUE_WORKER:-true}" = "true" ]; then
    (
        while true; do
            php artisan queue:work --sleep=3 --tries=3 --max-time=3600 --verbose \
                || echo "Worker de file : arrêt en erreur (code $?), relance." >&2
            sleep 5
        done
    ) &
fi

# Planificateur Laravel (routes/console.php : taux de change, abonnements,
# récurrences, purge des jetons).
#
# Il n'existe aucune tâche cron sur Render (payante) : `schedule:work` déclenche
# donc `schedule:run` chaque minute depuis le conteneur. Les tâches partent
# dans la file et sont exécutées par le worker ci-dessus. Pendant que le
# service est endormi, rien ne tourne : une tâche dont l'heure tombe dans ce
# créneau est sautée ce jour-là.
if [ "${RUN_SCHEDULER:-true}" = "true" ]; then
    (
        while true; do
            php artisan schedule:work \
                || echo "Planificateur : arrêt en erreur (code $?), relance." >&2
            sleep 5
        done
    ) &
fi

# Maintien en éveil depuis le serveur lui-même.
#
# L'offre gratuite de Render endort le service après 15 min sans requête
# entrante. Le service appelle donc sa propre URL publique toutes les 5 min :
# la requête repasse par le proxy de Render et compte comme du trafic. Ce
# mécanisme ne peut pas réveiller un service déjà endormi (le processus est
# arrêté) : le workflow GitHub `keep-alive.yml` s'en charge.
# RENDER_EXTERNAL_URL est fournie automatiquement par Render ; hors Render,
# rien ne démarre sauf si KEEP_ALIVE_URL est définie.
KEEP_ALIVE_TARGET="${KEEP_ALIVE_URL:-${RENDER_EXTERNAL_URL:-}}"
if [ "${KEEP_ALIVE:-true}" = "true" ] && [ -n "$KEEP_ALIVE_TARGET" ]; then
    KEEP_ALIVE_TARGET="${KEEP_ALIVE_TARGET%/}/health"
    echo "Keep-alive interne : ${KEEP_ALIVE_TARGET} toutes les ${KEEP_ALIVE_INTERVAL:-300} s."
    (
        sleep 60
        while true; do
            curl -fsS -o /dev/null --max-time 60 "$KEEP_ALIVE_TARGET" \
                || echo "Keep-alive interne : échec de l'appel à ${KEEP_ALIVE_TARGET}" >&2
            sleep "${KEEP_ALIVE_INTERVAL:-300}"
        done
    ) &
fi

# Démarrage de PHP-FPM au premier plan
php-fpm -F -R