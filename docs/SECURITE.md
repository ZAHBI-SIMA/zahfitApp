# ZAHFIT — Revue de sécurité (OWASP Top 10 : 2021)

Revue interne de la Phase 5, à remettre à l'auditeur du **pentest externe** (non réalisé à ce jour : il doit être confié à un prestataire indépendant avant l'ouverture commerciale). Chaque mesure renvoie au code qui l'applique ; les garanties les plus sensibles sont tenues **par la base de données** (RLS, déclencheurs, contraintes), pas seulement par l'interface.

## Synthèse

| Risque OWASP | Mesures en place | Risque résiduel |
|---|---|---|
| A01 Contrôle d'accès défaillant | RLS forcé sur toutes les tables métier (`app.current_tenant_id()`), rôle `zahfit_app` sans privilèges de propriétaire ; RBAC par permission revérifié dans **chaque** Server Action (`requireActionContext`) et chaque page (`requireSpace`) ; modules du forfait vérifiés côté serveur ; accès du support en lecture seule et audité | Faible — couvert par les tests d'intégration (cloisonnement entre salles, écritures refusées) |
| A02 Défaillances cryptographiques | Mots de passe scrypt (Better Auth) ; HSTS 2 ans ; QR d'accès HMAC dérivés par salle et par jour ; badges stockés hachés ; webhooks signés (HMAC, comparaison à temps constant) ; IP et téléphones hachés dans la limitation | Secrets à générer aléatoirement en production (`BETTER_AUTH_SECRET`, `ACCESS_QR_SECRET`, `CRON_SECRET`, `MESSAGING_SECRET`, `INTEGRATIONS_KEY`). Les clés d'API des salles sont chiffrées en AES-256-GCM, liées à leur salle, jamais réaffichées ni journalisées |
| A03 Injection | Requêtes Prisma paramétrées, SQL brut uniquement en gabarits paramétrés ; validation Zod de toutes les entrées ; exports CSV protégés contre l'injection de formules (`csvCell`) | Faible |
| A04 Conception non sécurisée | Règles métier critiques en base : numérotation sans trou (reçus, factures), mouvements de caisse et historiques immuables, stock tenu par déclencheur, factures figées ; prix relus côté serveur | Faible |
| A05 Mauvaise configuration | En-têtes : CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (caméra limitée au site), COOP ; `x-powered-by` retiré ; 2FA imposée aux rôles sensibles (`ENFORCE_2FA`) ; prestataires « bac à sable » refusés en production | CSP avec `'unsafe-inline'` pour les scripts (voir ci-dessous) |
| A06 Composants vulnérables | `pnpm audit --prod` : 2 alertes, toutes deux dans l'**outillage** (voir ci-dessous) | À surveiller à chaque mise à jour |
| A07 Identification et authentification | Inscription publique désactivée ; vérification d'e-mail ; limitation des tentatives (connexion 5/min, 2FA 5/min, réinitialisation 3/5 min) stockée en base ; sessions révoquées à la réinitialisation ; liens d'invitation à usage unique (24 h) | Faible |
| A08 Intégrité des données et du logiciel | Webhooks de paiement signés et idempotents (rejeu sans effet, montant vérifié) ; migrations versionnées ; lockfile | Faible |
| A09 Journalisation et surveillance | Journal d'audit en ajout seul, dans la transaction de l'opération ; accès du support visibles par la salle ; suivi des tâches planifiées, sonde `/api/sante`, page `/statut` | Alertes externes à configurer (docs/EXPLOITATION.md) |
| A10 SSRF | Aucun appel réseau vers une URL fournie par un utilisateur (prestataires et API à adresses fixes) | Nul à ce jour |

## Points d'attention

**CSP sans nonce.** Une CSP à nonce impose le rendu dynamique de chaque page et est incompatible avec le pré-rendu partiel (`cacheComponents`), qui rend la navigation instantanée. La politique retenue interdit toute origine externe (`default-src 'self'`), les objets, l'intégration dans un cadre et les formulaires vers un autre site, mais autorise les scripts en ligne de Next. Le risque XSS reste maîtrisé par l'échappement systématique de React : les deux seuls `dangerouslySetInnerHTML` affichent un SVG de QR généré côté serveur et un script de thème constant.

**Paiement sans JavaScript.** `form-action 'self'` bloque un envoi de formulaire HTML classique suivi d'une redirection vers le prestataire de paiement. Avec JavaScript (cas normal), la redirection est une navigation du routeur et n'est pas concernée. Si un prestataire impose un formulaire auto-soumis, ajouter son origine à `form-action` dans `next.config.mjs`.

**Adresse IP derrière un proxy.** La limitation des parcours publics lit la première adresse de `X-Forwarded-For`. Elle n'est fiable que derrière un proxy de confiance (Vercel, Nginx) qui réécrit cet en-tête ; sinon, la limite par numéro de téléphone reste la protection principale.

**Requêtes simultanées dans une transaction.** Le test de charge fait apparaître un avertissement du pilote `pg` (« client.query() when the client is already executing a query »). Sa trace mène à l'interpréteur de requêtes de **Prisma** (`@prisma/client-engine-runtime`), qui charge certaines relations en parallèle dans une transaction interactive — pas au code de ZAHFIT (les deux `Promise.all` sur une transaction ajoutés au Sprint 14 ont été rendus séquentiels, comme le reste du code). Sans effet aujourd'hui (le pilote met les requêtes en file) ; **ne pas passer à `pg` 9 avant une version de Prisma qui le prend en charge**.

**Dépendances signalées par `pnpm audit --prod`** (26/11/2026) :

| Paquet | Gravité | Chemin | Exposition |
|---|---|---|---|
| `effect` ≤ 3.22.0 (ReDoS) | haute | `prisma > @prisma/config > effect` | Lecture de la configuration de la CLI Prisma (migrations), jamais à l'exécution de l'application. Corrigé par une mise à jour de Prisma. |
| `minimatch` < 11.0.1 (ReDoS) | modérée | `shadcn > ts-morph > minimatch` | CLI de génération de composants ; seule sa feuille CSS est utilisée, au build. |

## Parcours publics (sans compte)

| Parcours | Protection |
|---|---|
| Inscription en ligne `/s/<salle>/inscription` | 20 / heure par adresse IP, 5 / heure par numéro et par salle (`lib/rate-limit.ts`) ; validation stricte ; aucun accès à un compte |
| Souscription d'une salle `/souscrire` | Rien n'est créé avant l'ouverture du lien envoyé par e-mail ; jeton aléatoire stocké haché, valable 24 h, à usage unique ; table réservée au contexte plateforme (RLS) ; mot de passe d'un compte existant jamais modifié ; un essai par administrateur ; 5 / heure par IP, 3 / heure par adresse, 200 / jour au total, 20 activations / heure par IP ; champ piège ; refusée en production sans `RESEND_API_KEY`. Limite connue : une autre adresse e-mail permet un autre essai (surveiller les avis envoyés à `SUPPORT_EMAIL`) |
| Renouvellement en un clic | Lien signé ; 30 ouvertures de paiement / heure par adresse IP |
| Désinscription WhatsApp/SMS | Lien signé ; confirmation par bouton (un aperçu de lien ne désinscrit personne) |
| Webhooks de paiement et de messagerie | Signature HMAC vérifiée à temps constant ; traitement idempotent |
| Tâches planifiées `/api/cron/*` | `Authorization: Bearer <CRON_SECRET>` comparé à temps constant ; échecs enregistrés sans détail public |
| `/api/sante`, `/statut` | Aucune donnée de salle, aucun message d'erreur interne |

## Check-list du pentest externe

1. Cloisonnement : avec un compte de la salle A, tenter de lire ou modifier des données de la salle B (identifiants dans les URL, Server Actions rejouées avec d'autres identifiants).
2. Élévation de rôle : réceptionniste et coach contre les actions d'administration et de finance ; adhérent contre les données d'autres adhérents.
3. Contournement de la lecture seule (impayé) et de l'accès du support (aucune écriture possible).
4. Webhooks : signature absente, altérée, rejouée, montant modifié.
5. QR d'accès : rejeu, QR d'une autre salle, QR périmé, badge révoqué ; QR de la salle (signature falsifiée, affiche révoquée, photo d'écran rescannée plus tard, identifiant de passage d'un autre adhérent). Limite connue : en mode « affiche imprimée », une photo permet de valider à distance.
6. Téléversements : type déguisé, taille, contenu malveillant dans les justificatifs.
7. Limitation : force brute sur la connexion, la 2FA, l'inscription publique.
8. En-têtes et TLS en production (CSP, HSTS, cookies `Secure`/`HttpOnly`/`SameSite`).
