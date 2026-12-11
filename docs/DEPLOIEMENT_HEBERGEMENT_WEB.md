# ZAHFIT — Mise en production sur l'hébergement Web Hostinger

L'hébergement Web Hostinger fait tourner l'application Node.js, mais n'héberge pas PostgreSQL. La base est donc chez **Supabase**, une association que Hostinger documente officiellement.

| Élément | Où |
|---|---|
| Application | Hostinger, site « Node.js Web App » relié au dépôt GitHub |
| Base de données | Supabase (PostgreSQL) |
| Préparation de la base, compte Super Admin | `pnpm supabase:preparer`, depuis **votre ordinateur** |
| Tâches planifiées | hPanel → Avancé → Tâches Cron |

Le mot de passe propriétaire de la base (`postgres` chez Supabase) **ne va jamais sur Hostinger**. L'application n'a que le rôle `zahfit_app`, soumis au RLS : si le site était compromis, l'attaquant ne pourrait pas lire toutes les salles.

L'assistant « Connecter Supabase » de hPanel ne suffit pas. Il fournit les variables de `supabase-js` ou l'accès administrateur, alors que ZAHFIT doit se connecter avec son propre rôle.

## 1. Dans Supabase (2 minutes)

1. **Désactivez l'API de données** : Project Settings → Data API. ZAHFIT ne s'en sert pas, et elle exposerait les tables à la clé publique « anon ».
2. Ayez sous la main le **mot de passe de la base**. Si vous ne l'avez pas, réinitialisez-le : Project Settings → Database → Reset database password.
3. Cliquez **Connect** → onglet **Session pooler**, et copiez l'adresse affichée.
4. **Offre** : gratuite pour essayer, **Pro** pour la production. Le projet gratuit se met en pause et n'a pas de sauvegardes quotidiennes.

## 2. Une commande sur votre ordinateur

Dans PowerShell, à la racine du projet :

```powershell
pnpm supabase:preparer
```

La commande vous demande :
- l'adresse **Session pooler** ;
- le **mot de passe** de la base, qui ne s'affiche pas ;
- l'**adresse du site**, par exemple `bright-lightyellow-elephant-97.hostingersite.com`.

Puis, toute seule, elle :
1. crée le rôle `zahfit_app` avec un mot de passe aléatoire. Seule une empreinte est envoyée à la base, jamais le mot de passe en clair ;
2. ferme les tables à l'API publique de Supabase ;
3. crée les tables (migrations) ;
4. vérifie les droits et le cloisonnement entre salles. Elle s'arrête si quelque chose ne va pas ;
5. vérifie que l'application se connecte et ne voit aucune donnée sans contexte de salle ;
6. écrit toutes les variables de production dans `C:\Users\<vous>\zahfit-production-<date>.env`, **hors du dépôt**, avec des secrets neufs ;
7. propose de créer votre **compte Super Admin**.

## 3. Dans hPanel

hPanel → Sites → votre site Node.js :

1. **Variables d'environnement** :
   - supprimez celles ajoutées par l'assistant Supabase ;
   - ajoutez chaque ligne `CLÉ=valeur` du fichier `zahfit-production-….env`, sans les lignes commençant par `#`.
2. **Version de Node.js** : 24 si elle est proposée, sinon 22.
3. **Appliquez**, puis **redéployez**. Le journal doit se terminer sans « Variable d'environnement manquante ».
4. Ouvrez `https://<votre-site>/api/sante` : la page doit afficher `"status"`.
5. Rangez le fichier `.env` dans votre **gestionnaire de mots de passe**, puis supprimez-le de l'ordinateur. hPanel ne garde pas d'historique des variables.

Ne relancez pas `pnpm supabase:preparer` une fois le site ouvert : de nouveaux secrets invalideraient les QR d'entrée, les sessions et les clés des salles.

## 4. Tâches planifiées

hPanel → votre site → Avancé → **Tâches Cron**. Créez 4 tâches, en remplaçant `<CRON_SECRET>` par la valeur du fichier et `<site>` par l'adresse du site. Les heures sont en UTC, comme à Abidjan.

| Fréquence | Commande |
|---|---|
| Toutes les 5 minutes | `curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://<site>/api/cron/paiements` |
| Toutes les heures | `curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://<site>/api/cron/notifications` |
| Chaque jour à 03:00 | `curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://<site>/api/cron/planning` |
| Chaque jour à 06:00 | `curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://<site>/api/cron/facturation` |

Si hPanel refuse les guillemets, utilisez un service externe qui accepte un en-tête personnalisé, comme cron-job.org : en-tête `Authorization`, valeur `Bearer <CRON_SECRET>`. Le résultat de chaque tâche s'affiche sur `/statut`.

## 5. E-mails et WhatsApp

Ajoutez vous-même ces variables dans hPanel quand vous les aurez, puis redéployez :

| Variable | Sans elle |
|---|---|
| `RESEND_API_KEY` (domaine de `MAIL_FROM` vérifié chez Resend) | Aucun e-mail (reçus, invitations, mot de passe oublié) et souscription en ligne refusée |
| `SUPPORT_EMAIL` | L'équipe ZahDigit n'est pas avertie des tickets et des souscriptions |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` | Aucun message WhatsApp (modèles : docs/WHATSAPP_MODELES.md) |

`PAYMENT_PROVIDER` reste absent : le simulateur est refusé en production, et aucun prestataire réel n'est encore branché pour les factures ZahDigit. Les adhérents paient sur le compte Wave de leur salle.

## 6. Mettre à jour

- **Sans nouvelle migration** : `git push` suffit, Hostinger recompile le site.
- **Avec une nouvelle migration** (nouveau dossier dans `prisma/migrations`) : appliquez-la **avant** le `git push`, depuis votre ordinateur :
  ```powershell
  $env:MIGRATE_DATABASE_URL = "postgresql://postgres.<REF>:<MOT_DE_PASSE>@<HOTE>:5432/postgres?sslmode=require&sslaccept=accept_invalid_certs"
  ```
  ```powershell
  pnpm db:deploy
  ```
  Puis fermez la fenêtre PowerShell. Les migrations ajoutent des tables ou des colonnes ; l'ancienne version du site continue de fonctionner pendant ce temps.

## 7. Surveillance et sauvegardes

- Moniteur externe sur `https://<site>/api/sante` (docs/EXPLOITATION.md).
- Sauvegardes : quotidiennes avec l'offre Supabase Pro, restauration à un instant précis en option. Restauration : docs/SAUVEGARDE.md.

## Méthode manuelle (sans `pnpm supabase:preparer`)

1. Dans SQL Editor, lancez [1-avant-migrations.sql](../deploy/hebergement-web/1-avant-migrations.sql), avec un mot de passe à vous pour `zahfit_app`.
2. Lancez les migrations comme à l'étape 6.
3. Dans SQL Editor, lancez [2-apres-migrations.sql](../deploy/hebergement-web/2-apres-migrations.sql) et contrôlez le résultat attendu.
4. Générez les variables avec `pnpm variables:production <site>`. Complétez `DATABASE_URL` : `postgresql://zahfit_app.<REF>:<MOT_DE_PASSE>@<HOTE>:5432/postgres?sslmode=no-verify`.
5. Créez le compte Super Admin depuis votre ordinateur (voir « Créer le compte Super Admin plus tard »), en mettant les variables de l'étape 4 dans un fichier, par exemple `C:\Users\<vous>\zahfit-production.env`.

## Créer le compte Super Admin plus tard

La commande se lance **sur votre ordinateur**, jamais sur Hostinger : elle se connecte directement à Supabase. Donnez-lui en 3e argument le fichier de variables écrit par `pnpm supabase:preparer` (dans votre dossier personnel) :

```powershell
pnpm admin:creer votre-email@exemple.com "Équipe ZahDigit" "$HOME\zahfit-production-AAAAMMJJ-HHMMSS.env"
```

Elle affiche la base visée (par exemple `zahfit_app.<REF> sur aws-0-….pooler.supabase.com:5432/postgres`) et attend « oui ». Sans le fichier, elle viserait la base de développement de votre `.env` : vérifiez toujours cette ligne.

## Limites connues de cet hébergement

- **Système ancien** : le compilateur natif de Next.js ne se charge pas, et Next passe en WebAssembly (compilation plus lente, mais fonctionnelle). Si des images du site ne s'affichent pas, l'outil d'optimisation des images est en cause : signalez-le.
- **Connexion sortante vers la base** : si le journal du site affiche un délai dépassé (`timeout`) vers `pooler.supabase.com`, demandez au support Hostinger que le port sortant 5432 soit ouvert pour votre offre.
- **Certificat de la base** : la connexion est chiffrée, mais le certificat du pooler Supabase n'est pas vérifié (`sslmode=no-verify`). Pour le vérifier, il faudrait ajouter le certificat de Supabase au projet.
