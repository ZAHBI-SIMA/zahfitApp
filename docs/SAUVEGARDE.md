# ZAHFIT — Sauvegarde et restauration

Une sauvegarde n'a de valeur que si sa restauration a été **essayée, chronométrée et vérifiée**. Cet exercice se rejoue chaque trimestre et après tout changement d'hébergement.

## Politique

| Élément | Valeur cible | Moyen |
|---|---|---|
| **RPO** (perte de données maximale) | 5 minutes | Hébergeur PostgreSQL avec restauration à un instant donné (PITR, archivage des WAL) |
| Sauvegarde logique | Quotidienne, conservée 30 jours, copie hors du fournisseur principal | `pg_dump -Fc` planifié, chiffré, stocké sur un second fournisseur |
| **RTO** (durée d'indisponibilité maximale) | 1 heure | Procédure ci-dessous ; la restauration elle-même prend moins d'une minute au volume cible |
| Exercice de restauration | Trimestriel | `pnpm sauvegarde:exercice` |

Les sauvegardes contiennent des **données personnelles** (adhérents, paiements) : chiffrées au repos, accès limité à l'équipe d'exploitation, jamais dans le dépôt Git.

## Exercice automatisé

`pnpm sauvegarde:exercice` (script `scripts/sauvegarde/exercice.mts`) :

1. `pg_dump` au format compressé de la base (`MIGRATE_DATABASE_URL`) ;
2. création d'une base temporaire `zahfit_restauration_<horodatage>` et `pg_restore` ;
3. vérifications : **nombre de lignes identique table par table**, migrations présentes, tables sous RLS forcé et politiques présentes, **RLS effectif** (le rôle applicatif sans contexte ne voit aucun adhérent) ;
4. suppression de la base temporaire (option `--garder` pour l'inspecter).

Il n'utilise jamais le superutilisateur : le rôle propriétaire (`CREATEDB`) suffit. Les mots de passe passent par `PGPASSWORD`, jamais en argument de commande.

## Résultats (26/11/2026)

| Exercice | Sauvegarde | Création | Restauration | Vérifications | **Total** | Taille | Lignes restaurées |
|---|---:|---:|---:|---:|---:|---:|---:|
| Base de développement (démo) | 0,6 s | 1,4 s | 1,6 s | 0,7 s | **4,3 s** | 0,2 Mo | 301 |
| **Volume cible** : 50 salles × 2 000 adhérents | 2,8 s | 1,8 s | 22,0 s | 1,4 s | **28,1 s** | 21,4 Mo | 575 238 |

Contrôles du volume cible : 43 tables, **aucun écart de lignes**, 33 migrations, 36 tables sous RLS forcé, 55 politiques, **0 adhérent visible sans contexte**. Restauration **validée**.

Le RTO de bout en bout reste dominé par la décision, la communication et le redéploiement de l'application vers la base restaurée, pas par la restauration elle-même.

## Procédure de restauration réelle

1. **Décider** : incident confirmé (`/statut`, hébergeur), point de restauration choisi (instant précédant la corruption ou la perte).
2. **Geler les écritures** : passer l'application en maintenance (désactiver les tâches planifiées et les webhooks côté prestataire, ou couper le trafic).
3. **Restaurer** dans une **nouvelle** base (jamais par-dessus la base d'origine, conservée pour l'enquête) :
   - PITR chez l'hébergeur à l'instant choisi, ou
   - `createdb` puis `pg_restore --exit-on-error -d <nouvelle_base> <sauvegarde.dump>`.
4. **Vérifier** comme l'exercice : nombres de lignes plausibles, `_prisma_migrations` complète, RLS (`SELECT count(*) FROM members` avec le rôle applicatif sans contexte → 0).
5. **Basculer** : mettre à jour `DATABASE_URL` et `MIGRATE_DATABASE_URL`, redéployer, `pnpm db:deploy` (aucune migration attendue), contrôler `/api/sante`.
6. **Rattraper** : relancer `/api/cron/paiements` — les paiements en ligne confirmés pendant la coupure sont rapprochés auprès du prestataire ; vérifier les reçus du jour.
7. **Informer** les salles touchées et consigner l'incident (début, fin, cause, données éventuellement perdues, mesures).
