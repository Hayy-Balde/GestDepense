# Sécurité — rotation des secrets

## Incident : `backend/.env` a été versionné

Jusqu'au 28 octobre 2026, `backend/.env` était suivi par Git alors qu'il
contenait des secrets réels :

- `APP_KEY` (chiffrement des sessions et des données sensibles) ;
- `DB_PASSWORD` (mot de passe PostgreSQL) ;
- `MAIL_PASSWORD` (SMTP).

Le fichier a été retiré de l'index (`git rm --cached backend/.env`) et
l'historique a été purgé (`git log --all -- backend/.env` est vide, y compris
sur `origin/main`). Toute personne ayant cloné le dépôt **avant** la purge
possède néanmoins encore les anciennes valeurs : la rotation des secrets
ci-dessous reste obligatoire.

## Vérification d'email et connexion OAuth

Depuis le lot P1 « vérification d'email », les règles suivantes s'appliquent :

- **Comptes mot de passe** : l'inscription envoie un lien signé valable
  60 minutes. Les routes métier renvoient `403` avec le code
  `email_verification_required` tant que `email_verified_at` est nul. Le
  profil (`GET /api/v1/auth/user`) et le renvoi de l'email restent accessibles
  aux comptes non vérifiés, sinon ils seraient définitivement bloqués.
- **Renvoi** : limité à 3 envois par minute et par utilisateur/IP.
- **Lien de vérification** : route publique signée
  `GET /api/v1/auth/email/verify/{id}/{hash}`. Elle vérifie la signature et le
  hash de l'adresse avant de marquer le compte, puis redirige vers
  `FRONTEND_URL/verifier-email?verified=true`. Un lien invalide ou expiré
  redirige avec `?error=invalid_signature` ou `?error=invalid_link`.
- **OAuth Google** : le paramètre `state` est généré côté serveur, stocké 5
  minutes et lié au navigateur par un cookie `HttpOnly`, `SameSite=Lax`
  (`oauth_state_google`). Un callback sans cookie correspondant est refusé
  (`?error=invalid_state`), ce qui bloque le login CSRF par rejeu d'un
  callback capturé.
- **Email OAuth** : `email_verified` doit être vrai. Une adresse absente ou
  non vérifiée est refusée (`?error=email_missing` / `?error=email_unverified`).
- **Association de comptes** : un compte mot de passe non vérifié n'est jamais
  rattaché automatiquement à Google (`?error=account_link_required`) ; il doit
  d'abord vérifier son adresse ou se connecter par mot de passe.

### Prérequis de déploiement

- `APP_URL` doit être l'URL publique de l'API : elle sert à signer les liens de
  vérification.
- `FRONTEND_URL` doit être l'URL publique du frontend : elle sert aux
  redirections après vérification et après OAuth.
- En local, Mailpit (`smtp` sur `127.0.0.1:1025`, interface `:8025`) capture les
  emails ; en production, configurer un transport SMTP réel, sinon aucun
  utilisateur ne peut vérifier son adresse.
- Si l'email de vérification ne peut pas être envoyé à l'inscription, celle-ci
  est **annulée** (`503`, code `email_delivery_failed`) : aucun compte non
  vérifié orphelin n'est créé et l'adresse reste disponible pour une nouvelle
  tentative.
- Les comptes existants dont `email_verified_at` est nul devront vérifier leur
  adresse à la prochaine connexion ; ils peuvent demander un nouveau lien
  depuis `/verifier-email`.

Les non-régressions sont couvertes par
`backend/tests/Feature/EmailVerificationTest.php` et
`backend/tests/Feature/SocialAuthTest.php`.

### 1. Faire tourner les secrets

À faire dans cet ordre, sinon les données chiffrées deviennent illisibles.

1. **APP_KEY de production** (variables d'environnement de la plateforme) :
   ```bash
   php artisan key:generate --show
   ```
   Copier la valeur dans `APP_KEY`, puis redéployer. Toutes les sessions et tous
   les cookies chiffrés sont invalidés (les utilisateurs devront se reconnecter).

   > Les secrets 2FA sont désormais chiffrés avec `APP_KEY`. Si des utilisateurs
   > ont déjà activé la 2FA **avant** ce déploiement, leurs secrets sont encore
   > en clair et seront chiffrés par la migration avec la nouvelle clé : aucune
   > action. Si la 2FA a été activée **après** le déploiement, un changement de
   > `APP_KEY` rend les secrets illisibles : il faut soit conserver l'ancienne
   > clé le temps d'une migration de re-chiffrement, soit demander aux
   > utilisateurs de ré-enrôler leur application d'authentification.

2. **Mot de passe PostgreSQL** :
   ```sql
   ALTER USER gestdepense WITH PASSWORD 'nouveau-mot-de-passe-fort';
   ```
   Mettre à jour `DB_PASSWORD` dans les variables d'environnement de la
   plateforme, puis redéployer. Vérifier qu'aucun autre projet ne partage
   encore ce mot de passe.

3. **Mot de passe SMTP** : révoquer l'ancien mot de passe applicatif chez le
   fournisseur, en générer un nouveau, mettre à jour `MAIL_PASSWORD`.

4. **Secret OAuth Google** : si `GOOGLE_CLIENT_SECRET` a été exposé dans un
   `.env` versionné, le révoquer dans Google Cloud Console et en générer un
   nouveau.

### 2. Purger l'historique Git

`git filter-repo` est l'outil recommandé (à installer : `brew install git-filter-repo`).

```bash
# Sauvegarde complète avant réécriture
git clone --mirror . ../GestDepense2-backup.git

git filter-repo --path backend/.env --invert-paths --force

# Réappliquer les remotes (filter-repo les retire)
git remote add origin <url-origin>
git remote add backend <url-backend>
git remote add frontend <url-frontend>

# Réécriture distante : prévenir tous les collaborateurs avant
git push --force --all
git push --force --tags
```

Après coup :

- demander à chaque collaborateur de **re-cloner** le dépôt (un simple `pull`
  ne suffit pas) ;
- vérifier `git log --all -- backend/.env` (doit être vide) ;
- activer le *secret scanning* GitHub/GitLab et révoquer les alertes.

### 3. Vérifications

```bash
git ls-files backend/.env          # doit ne rien afficher
git log --all -- backend/.env      # doit être vide après purge
cd backend && composer audit       # doit être propre
cd frontend && npm audit           # doit être propre
```

### 4. Prévention

- `.env` et `.env.*` sont ignorés (sauf `.env.example`) ;
- ne jamais mettre de secret dans un fichier versionné, même temporairement ;
- utiliser les variables d'environnement de la plateforme d'hébergement ou un
  gestionnaire de secrets ;
- un utilisateur PostgreSQL dédié par projet, avec des droits limités, plutôt
  qu'un compte superutilisateur partagé.
