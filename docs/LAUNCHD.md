# Automatisation locale avec launchd

Cette page documente l'installation launchd mise en place pour le déploiement
local de Fin-Track. Elle complète `deploy/launchd/README.md`, qui reste le
rappel rapide des commandes.

## 1. Contexte

Le backend déployé sur la machine est situé dans :

```text
/Users/admin/Sites/fin-track/backend
```

Deux processus Laravel doivent tourner en permanence :

- le **worker de queue**, pour exécuter les jobs (emails, rapports, tâches
  différées) ;
- le **planificateur**, pour déclencher les commandes définies dans
  `routes/console.php` (rapports quotidiens, purge des jetons expirés, etc.).

Ils sont lancés par deux **LaunchAgents utilisateur** macOS, et non par des
LaunchDaemons système : aucun `sudo` n'est nécessaire, mais les agents ne
démarrent qu'à l'ouverture de la session graphique de l'utilisateur.

## 2. Architecture

| Agent | Commande | Déclenchement | Log |
|---|---|---|---|
| `com.fintrack.queue-worker` | `php artisan queue:work --sleep=3 --tries=3 --max-time=3600 --no-interaction` | `RunAtLoad`, puis `KeepAlive` | `~/Library/Logs/fintrack/queue-worker.log` |
| `com.fintrack.scheduler` | `php artisan schedule:run --no-interaction` | `RunAtLoad`, puis toutes les 60 s (`StartInterval`) | `~/Library/Logs/fintrack/scheduler.log` |

Le worker est recyclé au plus tard toutes les heures (`--max-time=3600`) et
relancé automatiquement par `KeepAlive` s'il s'arrête. Le planificateur est
volontairement sans `ProcessType=Background` : ce réglage ralentissait ou
throttlait les exécutions courtes sur macOS.

## 3. Fichiers du dépôt

```text
deploy/launchd/
├── com.fintrack.queue-worker.plist
├── com.fintrack.scheduler.plist
├── install.sh
├── uninstall.sh
└── README.md
```

Les plist contiennent des placeholders (`__PHP_BIN__`, `__APP_DIR__`,
`__HOME__`, `__LOG_DIR__`) remplacés par `install.sh`. Les fichiers installés
sont écrits dans :

```text
~/Library/LaunchAgents/com.fintrack.queue-worker.plist
~/Library/LaunchAgents/com.fintrack.scheduler.plist
```

## 4. Prérequis

- `backend/artisan` existe dans le répertoire cible ;
- PHP est installé à `/usr/local/bin/php` (ou la valeur de `PHP_BIN`) ;
- le fichier `.env` du backend contient `APP_KEY`, les accès PostgreSQL et la
  configuration mail ;
- les migrations sont à jour ;
- la table de queue existe (`php artisan migrate`) ;
- l'utilisateur courant a le droit d'écrire dans `~/Library/LaunchAgents` et
  `~/Library/Logs/fintrack`.

Vérification rapide :

```bash
cd /Users/admin/Sites/fin-track/backend
/usr/local/bin/php artisan about
/usr/local/bin/php artisan migrate:status
```

## 5. Installation

Depuis la racine du dépôt :

```bash
bash deploy/launchd/install.sh
```

Pour un autre emplacement ou un autre binaire PHP :

```bash
FITRACK_APP_DIR=/chemin/vers/backend \
PHP_BIN=/usr/local/bin/php \
bash deploy/launchd/install.sh
```

Le script :

1. vérifie que `artisan` et le binaire PHP existent ;
2. crée `~/Library/LaunchAgents` et `~/Library/Logs/fintrack` ;
3. remplace les placeholders dans chaque plist ;
4. valide chaque plist avec `plutil -lint` ;
5. décharge l'agent s'il était déjà chargé (`launchctl bootout`) ;
6. attend sa disparition effective, puis le recharge (`launchctl bootstrap`).

L'attente entre `bootout` et `bootstrap` évite l'erreur
`Input/output error` observée lorsque le rechargement est trop rapide. Si
`bootstrap` échoue quand même, le script retente une fois après deux secondes.

## 6. Vérification

### Agents chargés

```bash
launchctl list | grep fintrack
launchctl print gui/$(id -u)/com.fintrack.queue-worker
launchctl print gui/$(id -u)/com.fintrack.scheduler
```

### Worker

```bash
tail -n 50 ~/Library/Logs/fintrack/queue-worker.log
cd /Users/admin/Sites/fin-track/backend
php artisan queue:monitor default
```

Le log doit montrer le démarrage du worker, puis les jobs traités. Un message
`Worker STOPPED Interrupted` suivi d'un nouveau démarrage est normal lors d'une
réinstallation ou d'un `queue:restart`.

### Planificateur

```bash
tail -n 20 ~/Library/Logs/fintrack/scheduler.log
```

En l'absence de tâche due, le log contient :

```text
No scheduled commands are ready to run.
```

Le code de sortie doit être `0`. Pour forcer une exécution immédiate :

```bash
launchctl kickstart -k gui/$(id -u)/com.fintrack.scheduler
```

### Test manuel des commandes

```bash
cd /Users/admin/Sites/fin-track/backend
php artisan queue:work --stop-when-empty
php artisan schedule:run
```

## 7. Logs

Les deux flux stdout et stderr sont redirigés vers le même fichier par agent.
Les logs ne sont pas rotés automatiquement. Pour éviter qu'ils grossissent
indéfiniment, ajouter une rotation `newsyslog` ou vider périodiquement :

```bash
: > ~/Library/Logs/fintrack/queue-worker.log
: > ~/Library/Logs/fintrack/scheduler.log
```

Les logs peuvent contenir des identifiants de jobs, des adresses email ou des
extraits de données métier : ils doivent rester lisibles uniquement par
l'utilisateur (`chmod 700` sur le répertoire de logs si nécessaire).

## 8. Après un déploiement

`make deploy` ne recharge pas les agents launchd. Après un déploiement qui
modifie le code, les dépendances ou la configuration :

```bash
bash deploy/launchd/install.sh
```

Cela recrée les plist avec le même chemin et redémarre les deux agents. Si le
binaire PHP a changé (par exemple après une mise à jour Homebrew), relancer
l'installation avec le nouveau `PHP_BIN` ou vérifier que
`/usr/local/bin/php` pointe toujours vers la bonne version.

## 9. Dépannage

### `launchctl bootstrap` renvoie `Input/output error`

Le service précédent n'était pas encore complètement déchargé. Le script attend
et retente. En cas de blocage persistant :

```bash
launchctl bootout gui/$(id -u)/com.fintrack.queue-worker 2>/dev/null || true
sleep 2
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.fintrack.queue-worker.plist
```

### Le worker s'arrête en boucle

Consulter `queue-worker.log`. Causes fréquentes :

- `APP_KEY` absent ou invalide ;
- connexion PostgreSQL refusée ;
- migration manquante ;
- erreur dans un job qui dépasse `--tries=3`.

Corriger la cause puis relancer :

```bash
launchctl kickstart -k gui/$(id -u)/com.fintrack.queue-worker
```

### Le planificateur ne s'exécute pas

```bash
launchctl print gui/$(id -u)/com.fintrack.scheduler | grep -E "state|last exit|runs"
```

Vérifier que la session graphique est ouverte. Un LaunchAgent utilisateur ne
tourne pas si l'utilisateur n'est pas connecté, contrairement à un LaunchDaemon.

### `php: command not found` dans les logs

Le `PATH` des plist est limité à `/usr/local/bin:/usr/local/sbin:/usr/bin:/bin:/usr/sbin:/sbin`.
Si PHP est installé ailleurs (par exemple `~/.herd/bin/php`), réinstaller avec
`PHP_BIN=/chemin/vers/php`.

### Erreurs libpq/GSS

Les plist définissent `PGGSSENCMODE=disable` pour éviter les erreurs observées
avec php-fpm sur macOS. Si une erreur PostgreSQL persiste, vérifier que le
client `psql` et l'extension PHP utilisent la même bibliothèque.

## 10. Sécurité

- Les agents tournent avec l'utilisateur courant, pas avec `root`.
- Aucun secret n'est stocké dans les plist : le backend lit son `.env`.
- Le fichier `.env` doit être en `chmod 600` et ne jamais être versionné.
- Ne pas ajouter `sudo` au script d'installation : cela créerait des fichiers
  appartenant à `root` dans le répertoire de l'utilisateur.
- Les logs doivent être protégés comme des données applicatives.

## 11. Démarrage au boot

Un LaunchAgent démarre à l'ouverture de session, pas au démarrage de la
machine. Pour un serveur qui doit exécuter les tâches sans session graphique,
il faut des **LaunchDaemons** dans `/Library/LaunchDaemons`, avec `UserName`
et une installation via `sudo`. Ce mode n'est pas installé par défaut ; il doit
être généré et validé séparément pour éviter de donner des droits root au
worker Laravel.

## 12. Désinstallation

```bash
bash deploy/launchd/uninstall.sh
```

Le script décharge les deux agents et supprime leurs plist de
`~/Library/LaunchAgents`. Les logs restent dans `~/Library/Logs/fintrack` ;
les supprimer manuellement si nécessaire.
