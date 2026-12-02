#!/usr/bin/env bash
# Remplace la base PostgreSQL de Render par un dump local.
#
# 1. Sauvegarde la base Render actuelle dans .db-transfer/ (retour arrière).
# 2. Vide entièrement la base (schéma public supprimé) puis la recrée.
# 3. Affiche le nombre de lignes des tables principales.
#
# Usage :
#   deploy/restore-render.sh <hôte externe> <base> <utilisateur> [dump]
# Exemple :
#   deploy/restore-render.sh dpg-xxxx-a.frankfurt-postgres.render.com gestdepense_8pa4 hayy
#
# Le mot de passe est demandé au clavier : il n'apparaît ni dans
# l'historique du shell ni dans la liste des processus.
set -euo pipefail

host="${1:?hôte externe Render manquant}"
db="${2:?nom de la base manquant}"
user="${3:?utilisateur manquant}"
root="$(cd "$(dirname "$0")/.." && pwd)"
dump="${4:-$root/.db-transfer/local-complet.dump}"

[ -f "$dump" ] || { echo "Dump introuvable : $dump" >&2; exit 1; }

read -r -s -p "Mot de passe PostgreSQL Render pour $user : " PGPASSWORD; echo
export PGPASSWORD PGSSLMODE=require PGHOST="$host" PGUSER="$user" PGDATABASE="$db"

psql -Atc 'select 1' >/dev/null || { echo "Connexion impossible." >&2; exit 1; }

backup="$root/.db-transfer/render-avant-restauration-$(date +%Y%m%d-%H%M%S).dump"
echo "Sauvegarde de la base Render → $backup"
pg_dump -Fc --no-owner --no-privileges -n public -f "$backup"
chmod 600 "$backup"

echo
echo "La base « $db » sur $host va être ENTIÈREMENT VIDÉE puis remplacée par $dump."
read -r -p "Tape OUI pour continuer : " answer
[ "$answer" = "OUI" ] || { echo "Annulé, rien n'a été modifié."; exit 0; }

# Réinitialisation complète : le schéma public est supprimé avec TOUT son
# contenu (tables, données, séquences, objets absents du dump), puis recréé
# par le dump. Une seule transaction (-1) : en cas d'erreur, rien ne change.
{
  echo 'SET client_min_messages = warning;'
  echo 'DROP SCHEMA IF EXISTS public CASCADE;'
  pg_restore --no-owner --no-privileges -f - "$dump"
} | psql -q -1 -v ON_ERROR_STOP=1 >/dev/null

echo
echo "Restauration terminée. Contenu :"
for t in users categories currencies accounts expenses incomes budgets savings debts; do
  printf '  %-12s %s\n' "$t" "$(psql -Atc "select count(*) from $t")"
done
echo
echo "Retour arrière possible avec :"
echo "  deploy/restore-render.sh $host $db $user $backup"
