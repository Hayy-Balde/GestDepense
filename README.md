# Fin-Track — SaaS Premium de Gestion Financière

Fin-Track est une application web fullstack de gestion financière personnelle, développée avec **Laravel 13** (API Backend) et **React 19** (Frontend).

---

> 🎨 Direction visuelle « Sauge & Or » et guide d'implémentation : [`docs/DESIGN.md`](docs/DESIGN.md).

## 🏗 Architecture du Projet

Le projet est divisé en deux dossiers principaux :
- `/backend` : API RESTful (Laravel, PHP 8.3, PostgreSQL).
- `/frontend` : Single Page Application (React, TypeScript, TailwindCSS, Zustand).

---

## 🚀 Procédure de Lancement (Environnement de Développement)

### Prérequis
Assurez-vous d'avoir installé sur votre machine :
- **PHP** (8.3+) & **Composer**
- **Node.js** (v18+) & **npm**
- **PostgreSQL** (16+)

### Étape 1 : Démarrer le Backend (Laravel API)

1. **Aller dans le dossier backend :**
   ```bash
   cd backend
   ```

2. **Installer les dépendances PHP :**
   ```bash
   composer install
   ```

3. **Générer le fichier d'environnement :**
   ```bash
   cp .env.example .env
   php artisan key:generate
   ```

4. **Configurer la base de données :**
   Éditez le fichier `.env` et paramétrez vos accès PostgreSQL :
   ```
   DB_CONNECTION=pgsql
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_DATABASE=gestdepense
   DB_USERNAME=postgres
   DB_PASSWORD=votre_mot_de_passe
   ```

5. **Exécuter les Migrations et les données de référence :**
   ```bash
   php artisan migrate
   php artisan db:seed   # devises, catégories système, taux de change indicatifs
   ```

6. **Récupérer les taux de change du jour** (remplace les taux indicatifs) :
   ```bash
   php artisan exchange-rates:refresh
   ```

L'API Backend sera accessible sur : **http://localhost:12000**

### Étape 2 : Démarrer le Frontend (React SPA)

Le frontend utilise Vite comme bundler de développement.

1. **Aller dans le dossier frontend :**
   ```bash
   cd frontend
   ```

2. **Installer les dépendances NPM :**
   ```bash
   npm install
   ```

3. **Configurer l'environnement :**
   ```bash
   echo "VITE_API_URL=http://localhost:12000/api/v1" > .env
   ```

4. **Lancer le serveur de développement :**
   ```bash
   npm run dev
   ```

L'interface web sera accessible sur : **http://localhost:12005** (par défaut avec Vite).

---

## 🔗 Procédure d'Intégration (API & Frontend)

### Authentification (Sanctum)
L'application utilise **Laravel Sanctum** avec l'authentification par **Bearer Token**.
- Lors de l'appel à `/api/v1/auth/login`, l'API renvoie un token `access_token`.
- Ce token est stocké dans le `localStorage` du frontend par `Zustand` (`authStore.ts`).
- L'instance `axios` (dans `frontend/src/services/api.ts`) intercepte automatiquement toutes les requêtes sortantes pour y ajouter le header : `Authorization: Bearer <token>`.

### Gestion des Erreurs et Expiration
Si le Backend renvoie une erreur `401 Unauthorized` (Token expiré ou invalide), l'intercepteur réseau d'Axios déconnectera automatiquement l'utilisateur et le redirigera vers la page de `/login`.

### Conventions API
* Toutes les URL de l'API commencent par le préfixe : `/api/v1/`
* Le format de requête et de réponse attendu est toujours `application/json`.
* Toutes les entités principales (Comptes, Dépenses, Revenus, Budgets, Caisses) utilisent des **UUID** en tant qu'identifiants primaires, générés automatiquement côté serveur (`HasUuids`).

---

## 🛠 Commandes Utiles

**Construire le Frontend pour la Production :**
```bash
cd frontend && npm run build
```

---

## 🚢 Déploiement local (Apache + PHP-FPM)

Le déploiement local sert deux sous-domaines depuis
`/Users/admin/Sites/fin-track` :

| URL | Contenu |
|---|---|
| <http://fintrack.test> | SPA React (`frontend/`) |
| <http://api.fintrack.test/api/v1> | API Laravel (`backend/public`) |

```bash
make deploy    # build frontend + copie backend + migrations
```

Prérequis Apache :

- `/etc/hosts` contient les deux domaines en IPv4 **et** IPv6 ;
- `deploy/httpd-fintrack.conf` est inclus dans `/usr/local/etc/httpd/httpd.conf` ;
- PHP passe par **PHP-FPM** (`brew services start php@8.4`), et non par mod_php.
  La configuration globale doit contenir :
  ```apache
  <FilesMatch \.php$>
      SetHandler "proxy:fcgi://127.0.0.1:9000"
  </FilesMatch>
  ```
  et laisser `#LoadModule php_module ...` commenté : sur macOS, mod_php
  déclenche `objc_initializeAfterForkError` (segfault) dès qu'une requête
  touche PostgreSQL ;
- recharger Apache : `sudo /usr/local/opt/httpd/bin/apachectl graceful`.

> `httpd` tourne comme **LaunchDaemon système**
> (`/Library/LaunchDaemons/sh.brew.httpd.plist`) car il doit lier le port 80.
> Ne pas lancer `brew services start httpd` : cela crée en plus un LaunchAgent
> utilisateur qui échoue (`error 1`, port déjà occupé). Pour redémarrer :
> `sudo launchctl kickstart -k system/sh.brew.httpd`.

Symptôme « l'API renvoie le code source de `index.php` » : PHP n'est plus
interprété (mod_php déchargé et aucun handler FPM). Vérifier :

```bash
/usr/local/opt/httpd/bin/httpd -M | grep -E 'php|fcgi'
brew services list | grep php
curl -i http://api.fintrack.test/api/v1
```

---

## 📬 Mailpit (emails en local)

Mailpit capture les emails envoyés par le backend sans les expédier à de vrais
destinataires.

- Interface web : <http://127.0.0.1:8025>
- SMTP : `127.0.0.1:1025`
- Service macOS : `brew services start mailpit`

Configuration attendue dans `backend/.env` (et dans le `.env` du déploiement
local) :

```dotenv
MAIL_MAILER=smtp
MAIL_HOST=127.0.0.1
MAIL_PORT=1025
MAIL_USERNAME=null
MAIL_PASSWORD=null
MAIL_ENCRYPTION=null
```

Après modification du `.env` :

```bash
cd backend && php artisan optimize:clear
```

Les emails de vérification d'adresse et de réinitialisation de mot de passe
sont alors visibles dans l'interface Mailpit.

---

## 🔁 Automatisation locale (launchd)

Pour exécuter le worker de queue et le planificateur Laravel en arrière-plan sur macOS :

```bash
bash deploy/launchd/install.sh
```

Les agents sont chargés dans la session de l'utilisateur courant et redémarrent
automatiquement. Voir `deploy/launchd/README.md` pour les commandes rapides et
`docs/LAUNCHD.md` pour la documentation détaillée (architecture, prérequis,
vérifications, logs, dépannage, sécurité et désinstallation).

---

## 💱 Taux de change

Aucune conversion n'est faite sans taux : une opération entre deux devises sans
taux enregistré est refusée (`422`), plutôt que de supposer une parité 1:1.

- `php artisan db:seed` installe des taux **indicatifs** pour les paires
  absentes (XOF est arrimé à l'euro, les autres valeurs sont approximatives).
- Le job `RefreshExchangeRates` tourne chaque jour à 05:30 (planificateur) et
  enregistre toutes les paires croisées entre devises connues.
- Fournisseur configurable : `EXCHANGE_RATES_URL` (format open.er-api.com) et
  `EXCHANGE_RATES_BASE` (devise pivot, `EUR` par défaut). En cas d'échec du
  fournisseur, les derniers taux restent en place.

Tous les totaux (tableau de bord, comptes, rapports, analyses, budgets) sont
exprimés dans la **devise du profil** : chaque montant est converti avant
d'être additionné. Une devise sans taux est exclue du total et signalée dans
`missing_rates`.

---

## 🏷 Catégories

Chaque utilisateur possède ses propres catégories. Les catégories par défaut
(`App\Support\DefaultCategories`) sont créées automatiquement à la création du
compte, quel que soit le chemin (inscription, Google, seed). L'utilisateur peut
les renommer, les supprimer ou en créer d'autres :

- supprimer une catégorie utilisée exige une catégorie de destination
  (`reassign_to`) : dépenses, revenus et lignes de budget y sont déplacés ;
- `POST /api/v1/categories/restore-defaults` recrée les catégories par défaut
  supprimées, sans toucher aux autres.

## 🧭 Tutoriel de première connexion

Tant que `users.onboarded_at` est vide, l'utilisateur est redirigé vers
`/bienvenue` : devise principale et fuseau horaire, premier compte, choix des
catégories. Chaque étape enregistre immédiatement ses réglages ; « Passer le
tutoriel » le termine (`POST /api/v1/auth/onboarding/complete`).

---

## 🖼 Avatars

`AVATAR_DISK=public` en local (fichiers servis via `php artisan storage:link`),
`AVATAR_DISK=s3` en production avec les variables `AWS_*`. Le remplacement d'un
avatar supprime l'ancien fichier ; un avatar Google (URL externe) n'est jamais
supprimé.

---

## ✅ Qualité & tests

| Commande | Rôle |
|---|---|
| `cd backend && php artisan test` | Suite principale (SQLite en mémoire) |
| `cd backend && vendor/bin/phpunit -c phpunit.pgsql.xml` | Tests de concurrence sur PostgreSQL (base `gestdepense_test`) |
| `cd backend && vendor/bin/pint` | Formatage PHP |
| `cd backend && vendor/bin/phpstan analyse` | Analyse statique (Larastan niveau 5) |
| `cd frontend && npm run lint && npm test` | Lint et tests frontend |

Les erreurs Larastan antérieures sont gelées dans
`backend/phpstan-baseline.neon` : tout nouveau code doit passer sans erreur.
Pour réduire la dette, corriger des entrées puis régénérer la baseline
(`vendor/bin/phpstan analyse --generate-baseline`).

Les tests de concurrence lancent deux processus PHP en parallèle (`pcntl`) et
recréent le schéma de `gestdepense_test` à chaque exécution :

```bash
createdb gestdepense_test
cd backend && vendor/bin/phpunit -c phpunit.pgsql.xml
```

### Intégration continue

`.github/workflows/ci.yml` exécute à chaque push et pull request :

- **Backend** : Pint, Larastan, tests SQLite, tests de concurrence sur
  PostgreSQL 16, `composer audit` ;
- **Frontend** : `npm ci`, lint, tests, build, `npm audit --omit=dev`.

---

## 📱 Application Android

L'application Android emballe le frontend React avec **Capacitor 8** : même code, mêmes écrans, même API de production (`frontend/android`).

La version de l'appli vient du champ `version` de `frontend/package.json` : `versionName` le reprend tel quel et `versionCode` vaut `majeur × 10000 + mineur × 100 + correctif`. Incrémenter ce champ avant chaque nouvel APK.

### Obtenir l'APK sans rien installer
Le workflow GitHub Actions **Android APK** (`.github/workflows/android.yml`) compile l'APK à chaque push touchant `frontend/` (ou manuellement via *Actions → Android APK → Run workflow*). Téléchargez l'artefact `fintrack-apk`, puis installez `app-debug.apk` sur le téléphone (autoriser les sources inconnues).

Pour un APK/AAB **release signé** (Play Store), ajoutez les secrets : `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

### Compiler en local (SDK Android + JDK 21)
```bash
cd frontend
npm install
npm run build:android   # build web (API de prod, cf. .env.android) + cap sync
npm run android:open    # ouvre Android Studio
# ou : npm run android:apk  → android/app/build/outputs/apk/debug/app-debug.apk
```

### Spécificités natives
- **Connexion Google** : ouverte dans un onglet Chrome (Google interdit les WebViews), retour par le lien profond `fintrack://auth/callback`, code lié à un défi **PKCE** (S256).
- **Rapports PDF** : enregistrés puis proposés via la feuille de partage Android.
- Bouton retour matériel, barre d'état synchronisée avec le thème, encoches (safe areas), sauvegarde cloud désactivée.

### Côté API
- CORS : les origines `https://localhost` (WebView Capacitor) et `app://fintrack` (Electron) sont autorisées.
- `GET /api/auth/google/redirect?platform=android|desktop&code_challenge=…` : le défi PKCE est mémorisé avec le `state` (toujours lié au navigateur par cookie), et le retour se fait vers `MOBILE_CALLBACK_URL` (défaut `fintrack://auth/callback`). `POST /api/auth/oauth/exchange` exige alors `code_verifier`.

---

## 🖥 Application macOS

`desktop/` emballe le même frontend avec **Electron** (Chromium, comme la WebView Android ; Tauri demanderait Rust et utiliserait WebKit, Capacitor ne cible pas macOS). Elle appelle l'API de production (`frontend/.env.desktop`).

```bash
cd desktop
npm install
npm start      # build web (vite --mode desktop) puis lance l'appli
npm run dist   # → desktop/release/Fin-Track-<version>.dmg (+ release/mac/Fin-Track.app)
```

- Les fichiers sont servis par le protocole interne `app://fintrack` (origine stable, routeur React, IndexedDB) ; la page n'a accès ni à Node ni à l'IPC brut (`contextIsolation`, `sandbox`), seulement au pont `window.fintrackDesktop` de `preload.cjs`.
- Connexion Google : navigateur du système, retour par `fintrack://auth/callback` (enregistré par l'appli), PKCE (`platform=desktop`).
- Liens externes : toujours dans le navigateur du système.
- Version : champ `version` de `desktop/package.json` (à garder aligné avec `frontend/package.json`). L'appli n'est pas signée : au premier lancement, clic droit → *Ouvrir*.

---

## 📴 Mode hors ligne (web, Android, macOS)

Le code est dans `frontend/src/lib/offline/`, branché sur le client axios (`api`) : aucune page n'a eu besoin d'être modifiée.

- **Consultation** : chaque réponse GET est copiée dans IndexedDB et resservie sans réseau. Les listes des formulaires (comptes, caisses, catégories, configuration, taux) sont préchargées à la connexion et à chaque retour du réseau.
- **Saisie** : dépenses, revenus et saisie rapide (création), et modification ou suppression de dépenses et de revenus, sont mises en file d'attente hors ligne (réponse « 202, enregistrée hors ligne »). Les autres actions (virements, comptes, dettes, paramètres…) sont refusées sans réseau avec un message clair.
- **Synchronisation** : au retour du réseau (événement `online`, sonde de `/up` toutes les 15 s, retour au premier plan), la file est rejouée dans l'ordre de saisie, puis les pages sont rechargées.
- **Sans doublon** : chaque écriture porte un en-tête `Idempotency-Key`. L'API (`EnsureIdempotentWrite`) mémorise la réponse 24 h par utilisateur et par clé, et une requête rejouée reçoit la même réponse (`Idempotent-Replayed: true`).
- **Conflits** : une modification ou suppression différée porte la version vue (`X-Expected-Updated-At`). Si la ligne a changé entre-temps, l'API (`RejectStaleWrite`) répond 409 avec la version actuelle, et l'utilisateur choisit entre *Écraser* et *Abandonner*. Supprimer une ligne déjà supprimée est considéré comme réussi.
- **Refus** : 422, 403 ou 404 placent l'opération dans « à revoir » : champs saisis corrigeables puis renvoyés, ou abandon. 401 (session expirée) et 5xx (incident) laissent la file intacte pour un nouvel essai.
- **Confidentialité** : cache et file séparés par utilisateur. La déconnexion efface le cache, et les écritures en attente sont conservées jusqu'à la reconnexion de leur auteur.
- **Web** : un service worker (`vite-plugin-pwa`) met l'appli elle-même en cache. Il n'est pas généré pour Android et macOS, qui embarquent déjà leurs fichiers.

