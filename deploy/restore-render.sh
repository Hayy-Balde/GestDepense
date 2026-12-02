#!/usr/bin/env bash
# Remplace la base PostgreSQL de Render par un dump local.
#
# 1. Sauvegarde la base Render actuelle dans .db-transfer/ (retour arrière).
# 2. Restaure le dump : tables supprimées puis recréées avec les données.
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
dump="${4:-$root/.db-transfer/local-vers-render.dump}"

[ -f "$dump" ] || { echo "Dump introuvable : $dump" >&2; exit 1; }

read -r -s -p "Mot de passe PostgreSQL Render pour $user : " PGPASSWORD; echo
export PGPASSWORD PGSSLMODE=require PGHOST="$host" PGUSER="$user" PGDATABASE="$db"

psql -Atc 'select 1' >/dev/null || { echo "Connexion impossible." >&2; exit 1; }

backup="$root/.db-transfer/render-avant-restauration-$(date +%Y%m%d-%H%M%S).dump"
echo "Sauvegarde de la base Render → $backup"
pg_dump -Fc --no-owner --no-privileges -n public -f "$backup"
chmod 600 "$backup"

echo
echo "La base « $db » sur $host va être REMPLACÉE par $dump."
read -r -p "Tape OUI pour continuer : " answer
[ "$answer" = "OUI" ] || { echo "Annulé, rien n'a été modifié."; exit 0; }

# --clean --if-exists : supprime puis recrée chaque objet du dump.
# --single-transaction : en cas d'erreur, rien n'est appliqué.
pg_restore --clean --if-exists --no-owner --no-privileges \
  --single-transaction --exit-on-error -d "$db" "$dump"

echo
echo "Restauration terminée. Contenu :"
for t in users categories currencies accounts expenses incomes budgets savings debts; do
  printf '  %-12s %s\n' "$t" "$(psql -Atc "select count(*) from $t")"
done
echo
echo "Retour arrière possible avec :"
echo "  deploy/restore-render.sh $host $db $user $backup"
