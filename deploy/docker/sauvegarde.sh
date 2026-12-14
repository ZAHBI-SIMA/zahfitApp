#!/bin/sh
# Sauvegarde de la base (format personnalisé pg_dump, restaurable par pg_restore).
# Lancée chaque nuit par le planificateur, ou à la demande : zahfit sauvegarder
# Fichiers : /srv/zahfit/sauvegardes sur le serveur, conservés 30 jours.
# À copier régulièrement HORS du serveur (docs/DEPLOIEMENT_DOCKER.md).
set -eu

# Rôle propriétaire (BYPASSRLS) : sans lui, le RLS forcé viderait la sauvegarde.
# PostgreSQL ignore un fichier de mot de passe aux droits trop larges, ce que
# les droits de l'hôte (montage) ne garantissent pas : copie privée, droits 0600.
pgpass="$(mktemp)"
cp /zahfit/pgpass "$pgpass"
chmod 600 "$pgpass"
export PGPASSFILE="$pgpass"
dossier=/sauvegardes
fichier="${dossier}/zahfit-$(date -u +%Y%m%d-%H%M%S).dump"
# Rien ne reste après le script : ni le mot de passe, ni une sauvegarde interrompue.
trap 'rm -f "$pgpass" "${fichier}.partiel"' EXIT

# Écrit sous un nom provisoire : une sauvegarde interrompue ne passe jamais pour complète.
pg_dump -h postgres -U zahfit_owner -d zahfit -Fc -f "${fichier}.partiel"
mv "${fichier}.partiel" "$fichier"
find "$dossier" -name 'zahfit-*.dump' -mtime +30 -delete

echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) sauvegarde : ${fichier} ($(du -h "$fichier" | cut -f1))"
