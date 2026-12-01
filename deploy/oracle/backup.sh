#!/usr/bin/env bash
# Sauvegarde de la base PostgreSQL (garde les 14 dernières).
# À planifier : sudo crontab -e  ->  15 3 * * * /chemin/deploy/oracle/backup.sh
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p backups
chmod 700 backups
file="backups/gestdepense-$(date +%Y%m%d-%H%M%S).sql.gz"
docker compose exec -T db pg_dump -U gestdepense gestdepense | gzip > "$file"
ls -1t backups/*.sql.gz | tail -n +15 | xargs -r rm --
echo "Sauvegarde : $file"
