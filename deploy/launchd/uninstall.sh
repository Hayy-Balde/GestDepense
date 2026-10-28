#!/usr/bin/env bash
#
# Décharge et supprime les agents launchd de Fin-Track pour l'utilisateur courant.
#
set -euo pipefail

AGENTS_DIR="$HOME/Library/LaunchAgents"
UID_NUM="$(id -u)"

for label in com.fintrack.queue-worker com.fintrack.scheduler; do
    launchctl bootout "gui/$UID_NUM/$label" 2>/dev/null || true
    rm -f "$AGENTS_DIR/$label.plist"
    echo "Supprimé : $label"
done
