#!/usr/bin/env bash
# Appelle une tâche planifiée de ZAHFIT sur le serveur local (docs/EXPLOITATION.md).
# Usage : bash tache.sh paiements|notifications|planning|facturation
set -euo pipefail

tache="${1:-}"
case "$tache" in
  paiements | notifications | planning | facturation) ;;
  *) echo "Tâche inconnue : '$tache'" >&2; exit 2 ;;
esac

secret="$(grep -E '^CRON_SECRET=' /etc/zahfit/zahfit.env | cut -d= -f2- | tr -d '"')"
if [[ -z "$secret" ]]; then
  echo "CRON_SECRET absent de /etc/zahfit/zahfit.env" >&2
  exit 1
fi

# L'en-tête passe par l'entrée standard (-H @-) : le secret n'apparaît pas
# dans la liste des processus, contrairement à un argument de commande.
printf 'Authorization: Bearer %s\n' "$secret" |
  curl -fsS --max-time 300 -o /dev/null -H @- "http://127.0.0.1:3100/api/cron/${tache}"
