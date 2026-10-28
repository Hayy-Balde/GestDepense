# Automatisation locale (launchd)

> Documentation détaillée : [`docs/LAUNCHD.md`](../../docs/LAUNCHD.md)
> (architecture, prérequis, vérifications, dépannage, sécurité).

Deux agents launchd exécutent les processus Laravel en arrière-plan pour le
déploiement local (`/Users/admin/Sites/fin-track/backend`) :

- `com.fintrack.queue-worker` : `php artisan queue:work` en continu, relancé
  automatiquement s'il s'arrête (recyclage toutes les heures via `--max-time`).
- `com.fintrack.scheduler` : `php artisan schedule:run` toutes les 60 secondes.

## Installation

```bash
bash deploy/launchd/install.sh
```

L'installateur utilise par défaut :

- application : `/Users/admin/Sites/fin-track/backend`
- PHP : `/usr/local/bin/php`
- logs : `~/Library/Logs/fintrack/`

Pour un autre emplacement :

```bash
FITRACK_APP_DIR=/chemin/vers/backend PHP_BIN=/usr/local/bin/php \
  bash deploy/launchd/install.sh
```

Aucun `sudo` n'est nécessaire : les agents sont chargés dans la session de
l'utilisateur courant et démarrent à l'ouverture de session.

## Vérification

```bash
launchctl print gui/$(id -u)/com.fintrack.queue-worker
launchctl print gui/$(id -u)/com.fintrack.scheduler
tail -f ~/Library/Logs/fintrack/queue-worker.log
tail -f ~/Library/Logs/fintrack/scheduler.log
```

## Désinstallation

```bash
bash deploy/launchd/uninstall.sh
```

## Remarque

Un agent utilisateur ne tourne pas si personne n'est connecté à la session
graphique. Pour un serveur qui doit exécuter les tâches dès le démarrage,
utiliser des LaunchDaemons système (nécessite `sudo`) ou un cron système.
