# ZAHFIT — Test de charge

Objectif du plan : **50 salles × 2 000 adhérents, scan < 1 s, pages < 3 s.**

## Méthode

`pnpm charge` (script `scripts/charge/charge.mts`), sur la base de **test** uniquement :

1. **Données** insérées en masse : 50 salles, 100 000 adhérents, ~95 000 abonnements (85 % actifs, 10 % expirés), ~95 000 paiements, ~285 000 passages sur 30 jours.
2. **Mesures** avec le rôle applicatif, **RLS actif**, exactement comme en production :
   - 500 scans QR réels (génération du QR, vérification HMAC, abonnement, anti-retour, journal), **10 accueils en même temps** ;
   - requêtes des pages les plus lourdes, réparties sur les 50 salles.
3. Nettoyage automatique (option `--garder` pour conserver les données).

Une page affichée = ses requêtes (mesurées ici) + le rendu React (quelques dizaines de millisecondes en production).

## Résultats (30/11/2026, avec le filtre de salle explicite)

Poste de développement : Windows 11, PostgreSQL 18 local, Node 24 — un serveur de production dédié fera au moins aussi bien.

| Mesure | Échantillons | p50 (ms) | p95 (ms) | max (ms) | Cible p95 (ms) | p95 avant le filtre (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Scan QR (10 accueils simultanés) | 500 | 54 | **71** | 323 | < 1000 | 77 |
| Tableau de bord de la salle | 30 | 29 | **45** | 64 | < 3000 | 1503 |
| Recherche d'adhérent (« kou ») | 30 | 18 | **23** | 25 | < 3000 | 620 |
| Liste des adhérents (page 1) | 30 | 14 | **18** | 18 | < 3000 | 667 |
| Abonnements à renouveler | 30 | 11 | **18** | 25 | < 3000 | 84 |
| Paiements du mois | 30 | 49 | **69** | 72 | < 3000 | 387 |
| Statistiques (périodes + formules) | 20 | 64 | **87** | 87 | < 3000 | 2050 |
| Cohortes de rétention (6 mois) | 10 | 235 | **261** | 261 | < 3000 | 498 |
| Tableau de bord ZahDigit (toutes salles) | 5 | 67 | **99** | 99 | < 3000 | 98 |

**Tous les objectifs sont atteints, avec une large marge.** Le tableau de bord de la salle est environ 33 fois plus rapide qu'avant, les statistiques environ 24 fois.

## Constat : le RLS seul obligeait à lire toute la plateforme

Les politiques RLS de plusieurs tables combinent des conditions par un OU (contexte plateforme, OU salle courante, OU l'adhérent lui-même). PostgreSQL ne peut alors pas utiliser l'index sur `tenant_id` : **chaque requête parcourait les lignes de toutes les salles**, et sa durée croissait avec le nombre total de salles.

Mesure (`EXPLAIN ANALYZE`, rôle applicatif, 50 salles × 2 000 adhérents) — nombre d'adhérents actifs d'une salle :

| Requête | Plan | Lignes lues | Durée |
|---|---|---:|---:|
| RLS seul | Parcours complet de `members` | 100 000 | 391 ms |
| Avec `tenant_id = <salle>` explicite (RLS toujours actif) | Index sur `tenant_id` | 2 000 | **5 ms** |

**Correction appliquée** (`lib/db.ts`) : dans un contexte de salle (`withTenant`), une extension du client Prisma ajoute `tenantId` aux requêtes des modèles qui en ont un (liste déduite du client généré, rien à maintenir). Les créations ne sont pas touchées, et les contextes plateforme et utilisateur ne reçoivent aucun filtre. Le RLS reste la garantie de cloisonnement ; le filtre donne un index au planificateur et ajoute une seconde barrière (vérifiée dans `tests/integration/tenant-scope.test.ts` avec un rôle qui ignore le RLS).

**À ne pas oublier** : le SQL brut (`$queryRaw`) n'est pas réécrit. Les deux agrégats concernés (`accessOverview`, `retentionCohorts`) portent la condition à la main ; toute nouvelle requête brute sur une table de salle doit la porter aussi.

## Autres points

- **Clés étrangères sans index** (corrigé, migration `20270121080200_fk_indexes`) : `payments.subscription_id` (filtré par `netPaid` à chaque encaissement), `payments.refund_of_id` et `subscriptions.previous_id`. Sans eux, supprimer les données de charge prenait plus de 30 minutes ; avec, le test complet, nettoyage compris, tient en quelques minutes.
- **Tableau de bord ZahDigit** (toutes salles) : non filtré, par nature. À surveiller au-delà de quelques centaines de salles.

## Rejouer

```bash
pnpm charge                                   # 50 × 2 000, mesures, nettoyage
pnpm charge -- --salles=100 --adherents=3000  # palier suivant
pnpm charge -- --garder                       # conserver les données (ex. exercice de restauration à l'échelle)
```

Pour les temps de page de bout en bout (réseau, rendu, CDN), compléter par un test HTTP sur l'environnement de préproduction (k6, Artillery) une fois l'hébergement choisi.
