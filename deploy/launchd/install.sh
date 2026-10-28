#!/usr/bin/env bash
#
# Installe les agents launchd de Fin-Track pour l'utilisateur courant.
# Aucun sudo n'est nécessaire : les agents sont chargés dans la session GUI.
#
# Variables optionnelles :
#   FITRACK_APP_DIR  Répertoire backend déployé (défaut : /Users/admin/Sites/fin-track/backend)
#   PHP_BIN          Binaire PHP (défaut : /usr/local/bin/php)
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="${FITRACK_APP_DIR:-/Users/admin/Sites/fin-track/backend}"
PHP_BIN="${PHP_BIN:-/usr/local/bin/php}"
AGENTS_DIR="$HOME/Library/LaunchAgents"
LOG_DIR="$HOME/Library/Logs/fintrack"
UID_NUM="$(id -u)"

if [ ! -f "$APP_DIR/artisan" ]; then
    echo "Erreur : $APP_DIR/artisan est introuvable." >&2
    echo "Définissez FITRACK_APP_DIR ou déployez d'abord l'application." >&2
    exit 1
fi

if [ ! -x "$PHP_BIN" ]; then
    echo "Erreur : $PHP_BIN n'est pas exécutable." >&2
    exit 1
fi

mkdir -p "$AGENTS_DIR" "$LOG_DIR"

for label in com.fintrack.queue-worker com.fintrack.scheduler; do
    src="$SCRIPT_DIR/$label.plist"
    dst="$AGENTS_DIR/$label.plist"

    sed \
        -e "s|__PHP_BIN__|$PHP_BIN|g" \
        -e "s|__APP_DIR__|$APP_DIR|g" \
        -e "s|__HOME__|$HOME|g" \
        -e "s|__LOG_DIR__|$LOG_DIR|g" \
        "$src" > "$dst"

    plutil -lint "$dst" >/dev/null

    # Recharge l'agent s'il était déjà chargé. `bootout` peut être
    # asynchrone : attendre la disparition effective du service avant de le
    # recharger, sinon `bootstrap` échoue avec "Input/output error".
    launchctl bootout "gui/$UID_NUM/$label" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do
        if ! launchctl print "gui/$UID_NUM/$label" >/dev/null 2>&1; then
            break
        fi
        sleep 0.5
    done

    if ! launchctl bootstrap "gui/$UID_NUM" "$dst"; then
        sleep 2
        launchctl bootstrap "gui/$UID_NUM" "$dst"
    fi
done

echo "Agents installés et chargés :"
echo "  - com.fintrack.queue-worker"
echo "  - com.fintrack.scheduler"
echo
echo "Logs : $LOG_DIR/"
echo "État : launchctl print gui/$UID_NUM/com.fintrack.queue-worker"
