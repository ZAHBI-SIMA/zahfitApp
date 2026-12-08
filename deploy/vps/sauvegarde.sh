#!/usr/bin/env bash
# Sauvegarde logique quotidienne de la base (docs/SAUVEGARDE.md), conservée 30 jours.
# Lancé par cron en tant que `zahfit`, avec le rôle propriétaire (jamais le
# superutilisateur) ; le mot de passe vient de ~/.pgpass, jamais de la commande.
set -euo pipefail
umask 077

dossier=/srv/zahfit/sauvegardes
mkdir -p "$dossier"
fichier="$dossier/zahfit-$(date -u +%Y%m%d-%H%M%S).dump"

# Écrit d'abord dans un fichier temporaire : une sauvegarde interrompue ne
# laisse jamais un .dump incomplet qui passerait pour valide.
pg_dump -h 127.0.0.1 -U zahfit_owner -d zahfit -Fc -f "$fichier.partiel"
mv "$fichier.partiel" "$fichier"

find "$dossier" -name 'zahfit-*.dump' -mtime +30 -delete
find "$dossier" -name '*.partiel' -mtime +1 -delete
echo "Sauvegarde : $fichier ($(du -h "$fichier" | cut -f1))"
