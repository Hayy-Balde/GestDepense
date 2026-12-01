# Héberger l'API Fin-Track sur Oracle Cloud (gratuit)

Une VM « Always Free » d'Oracle fait tourner l'API Laravel, PostgreSQL, le
planificateur et Caddy (HTTPS automatique). Contrairement à Render gratuit, le
serveur **ne s'endort jamais**. La même procédure marchera sur votre futur
serveur loué (n'importe quel Ubuntu).

## 1. Créer la VM (≈ 10 min, depuis un ordinateur de préférence)

1. Créez un compte sur https://www.oracle.com/cloud/free/ (une carte bancaire
   est demandée pour vérifier l'identité ; l'offre Always Free n'est pas facturée).
   Choisissez une région proche (ex. Paris, Marseille, Francfort) : elle ne
   pourra plus être changée.
2. **Compute → Instances → Create instance**
   - Image : **Ubuntu 24.04**
   - Shape : **Ampere (VM.Standard.A1.Flex)**, 2 OCPU / 12 Go suffisent
     (si « out of capacity », réessayez plus tard ou prenez 1 OCPU / 6 Go)
   - Téléchargez la **clé SSH privée** proposée et gardez-la précieusement.
3. Notez l'**adresse IP publique** de l'instance.
4. Ouvrez les ports web : sur la page de l'instance, cliquez sur le
   **sous-réseau → Security List → Add Ingress Rules** :
   source `0.0.0.0/0`, protocole TCP, ports **80,443**.

## 2. Installer l'API

Connectez-vous en SSH (`ssh -i cle.key ubuntu@IP`), puis :

```bash
git clone https://github.com/Hayy-Balde/GestDepense.git
cd GestDepense
git checkout claude/gestdepense-android-version-dkz46y   # ou main une fois fusionné
cd deploy/oracle
cp .env.example .env
nano .env        # FRONTEND_URL, GOOGLE_*, MAIL_* (le reste est automatique)
sudo ./install.sh
```

Le script installe Docker, ouvre les ports 80/443 du pare-feu de la VM,
génère `APP_KEY` et le mot de passe de la base, choisit un domaine
`IP-avec-tirets.sslip.io` si vous n'en avez pas, puis démarre tout.

Vérification : `https://<API_DOMAIN>/up` doit répondre (le certificat HTTPS
est obtenu automatiquement au premier accès, comptez quelques secondes).

> Dépôt privé ? `git clone` demandera un identifiant : utilisez un
> *Personal access token* GitHub (lecture seule) comme mot de passe.

## 3. Brancher les clients sur la nouvelle API

| Où | Quoi |
|---|---|
| `frontend/.env.android` | `VITE_API_URL=https://<API_DOMAIN>/api/v1` puis recompiler l'APK |
| Vercel (frontend web) | variable `VITE_API_URL` + `connect-src` dans `frontend/vercel.json` |
| Console Google Cloud → Identifiants | URI de redirection : `https://<API_DOMAIN>/api/auth/google/callback` |

## 4. Exploitation

```bash
cd ~/GestDepense/deploy/oracle
sudo docker compose ps                 # état des services
sudo docker compose logs -f api        # logs
git pull && sudo ./install.sh          # mise à jour
sudo ./backup.sh                       # sauvegarde de la base (backups/)
```

Sauvegarde quotidienne automatique : `sudo crontab -e` puis
`15 3 * * * /home/ubuntu/GestDepense/deploy/oracle/backup.sh`.
Copiez régulièrement le dossier `backups/` hors de la VM.

**Migrer les données depuis Render** (facultatif, à faire juste après
l'installation) : sur un poste ayant `pg_dump`,
`pg_dump --no-owner --no-acl "<URL externe de la base Render>" > render.sql`,
copiez le fichier sur la VM, puis :

```bash
sudo docker compose stop api scheduler
sudo docker compose exec -T db psql -U gestdepense gestdepense -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
sudo docker compose exec -T db psql -U gestdepense gestdepense < render.sql
sudo docker compose start api scheduler
```

⚠️ La première commande `DROP SCHEMA` efface la base de la VM : ne la lancez
qu'une fois, avant d'y avoir saisi des données.
