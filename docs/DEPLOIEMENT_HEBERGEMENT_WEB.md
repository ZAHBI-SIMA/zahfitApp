# ZAHFIT — Mise en production sur l'hébergement Web Hostinger

L'hébergement Web Hostinger fait tourner l'application Node.js, mais n'héberge pas PostgreSQL. La base est donc chez **Supabase**, une association que Hostinger documente officiellement.

| Élément | Où |
|---|---|
| Application | Hostinger, site « Node.js Web App » relié au dépôt GitHub |
| Base de données | Supabase (PostgreSQL) |
| Tâches planifiées | hPanel → Avancé → Tâches Cron |
| Migrations, compte Super Admin | Depuis **votre ordinateur**, une fois par changement |

Le mot de passe propriétaire de la base (`postgres` chez Supabase) **ne va jamais sur Hostinger** : l'application n'a que le rôle `zahfit_app`, soumis au RLS. Si le site était compromis, l'attaquant n'aurait pas les droits de lire toutes les salles.

## 1. Créer la base chez Supabase

1. Sur supabase.com, créez un projet :
   - **Région** : Europe, au plus près du serveur Hostinger ;
   - **Mot de passe de la base** : solide, rangé dans votre gestionnaire de mots de passe ;
   - **Offre** : gratuite pour essayer, **Pro** pour la production. Le projet gratuit se met en pause et n'a pas de sauvegardes quotidiennes.
2. **Désactivez l'API de données** : Project Settings → Data API. ZAHFIT ne s'en sert pas, et elle exposerait les tables à la clé publique « anon ».
3. Générez un mot de passe pour le rôle de l'application, dans PowerShell sur votre ordinateur :
   ```powershell
   node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
   ```
4. Ouvrez SQL Editor et collez le contenu de [deploy/hebergement-web/1-avant-migrations.sql](../deploy/hebergement-web/1-avant-migrations.sql). Remplacez `REMPLACER_PAR_UN_MOT_DE_PASSE` par ce mot de passe, puis cliquez **Run**.

## 2. Récupérer les adresses de connexion

Dans Supabase → **Connect** → **Session pooler**. L'adresse ressemble à :

```
postgresql://postgres.abcdefghijklmnop:[YOUR-PASSWORD]@aws-1-eu-west-3.pooler.supabase.com:5432/postgres
```

Notez la **référence du projet** (après `postgres.`) et l'**hôte** (après `@`). Vous allez construire deux adresses :

| Usage | Adresse | Où elle va |
|---|---|---|
| Migrations | `postgresql://postgres.<REF>:<MOT_DE_PASSE_BASE>@<HOTE>:5432/postgres?sslmode=require` | Votre ordinateur uniquement |
| Application | `postgresql://zahfit_app.<REF>:<MOT_DE_PASSE_ZAHFIT_APP>@<HOTE>:5432/postgres?sslmode=no-verify` | hPanel (`DATABASE_URL`) |

Utilisez bien le **Session pooler** (port 5432) : l'adresse « Direct connection » ne fonctionne qu'en IPv6.

## 3. Créer les tables (depuis votre ordinateur)

Dans PowerShell, à la racine du projet :

```powershell
$env:MIGRATE_DATABASE_URL = "<adresse Migrations>"
```

```powershell
pnpm db:deploy
```

Fermez ensuite la fenêtre PowerShell : la variable disparaît avec elle.

Revenez dans SQL Editor et lancez [deploy/hebergement-web/2-apres-migrations.sql](../deploy/hebergement-web/2-apres-migrations.sql). Le résultat attendu est :
- `droits_api_publique` = 0 ;
- `app_superutilisateur` et `app_ignore_rls` = false ;
- `tables_rls_force` supérieur à 30.

## 4. Générer les variables de production

```powershell
pnpm variables:production app.zahfit.ci
```

Remplacez `app.zahfit.ci` par l'adresse du site, par exemple l'adresse temporaire `bright-lightyellow-elephant-97.hostingersite.com`. La commande affiche toutes les variables, avec des secrets neufs.

1. Remplacez la ligne `DATABASE_URL` par votre adresse **Application** (étape 2).
2. Copiez le bloc complet dans votre **gestionnaire de mots de passe** : hPanel ne garde pas d'historique.

Ne relancez pas cette commande une fois le site ouvert : de nouveaux secrets invalideraient les QR d'entrée, les sessions et les clés des salles.

## 5. Configurer le site sur Hostinger

hPanel → Sites → votre site Node.js :

1. **Variables d'environnement** : ajoutez chaque ligne `CLÉ=valeur` générée à l'étape 4, sans les lignes commençant par `#`.
2. **Version de Node.js** : 24 si elle est proposée, sinon 22.
3. **Commande de compilation** : `pnpm build` (valeur par défaut).
4. **Redéployez**. Le journal doit se terminer sans « Variable d'environnement manquante ».
5. Ouvrez `https://<votre-domaine>/api/sante` : la page doit afficher `"status"`.

## 6. Créer le compte Super Admin (depuis votre ordinateur)

```powershell
$env:DATABASE_URL = "<adresse Application>"
```

```powershell
pnpm admin:creer votre-email@exemple.com "Équipe ZahDigit"
```

Tapez deux fois un mot de passe d'au moins 12 caractères ; il ne s'affiche pas. Fermez ensuite la fenêtre PowerShell. Connectez-vous sur `https://<votre-domaine>/connexion`, où la double authentification vous sera demandée.

## 7. Tâches planifiées

hPanel → votre site → Avancé → **Tâches Cron**. Créez 4 tâches en remplaçant `<CRON_SECRET>` (étape 4) et le domaine. Les heures sont en UTC, comme Abidjan.

| Fréquence | Commande |
|---|---|
| Toutes les 5 minutes | `curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://<domaine>/api/cron/paiements` |
| Toutes les heures | `curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://<domaine>/api/cron/notifications` |
| Chaque jour à 03:00 | `curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://<domaine>/api/cron/planning` |
| Chaque jour à 06:00 | `curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://<domaine>/api/cron/facturation` |

Si hPanel refuse les guillemets, utilisez un service externe qui accepte un en-tête personnalisé, comme cron-job.org (en-tête `Authorization`, valeur `Bearer <CRON_SECRET>`). Le résultat de chaque tâche s'affiche sur `/statut`.

## 8. Mettre à jour

- **Sans nouvelle migration** : `git push` suffit, Hostinger recompile le site.
- **Avec une nouvelle migration** (nouveau dossier dans `prisma/migrations`) : refaites l'étape 3 **avant** le `git push`. Les migrations ajoutent des tables ou des colonnes ; l'ancienne version du site continue de fonctionner pendant ce temps.

## 9. Surveillance et sauvegardes

- Moniteur externe sur `https://<domaine>/api/sante` (docs/EXPLOITATION.md).
- Sauvegardes : quotidiennes avec l'offre Supabase Pro, restauration à un instant précis en option. Restauration : docs/SAUVEGARDE.md.

## Limites connues de cet hébergement

- **Système ancien** : le compilateur natif de Next.js ne se charge pas, et Next passe en WebAssembly (compilation plus lente, mais fonctionnelle). Si des images du site ne s'affichent pas, l'outil d'optimisation des images est en cause : signalez-le.
- **Connexion sortante vers la base** : si le journal du site affiche un délai dépassé (`timeout`) vers `pooler.supabase.com`, demandez au support Hostinger que le port sortant 5432 soit ouvert pour votre offre.
- **Certificat de la base** : la connexion est chiffrée, mais le certificat du pooler Supabase n'est pas vérifié (`sslmode=no-verify`). Pour le vérifier, il faudrait ajouter le certificat de Supabase au projet.
- **Paiement en ligne des factures ZahDigit** : aucun prestataire réel n'est encore branché (`PAYMENT_PROVIDER` absent). Les adhérents paient sur le compte Wave de leur salle.
