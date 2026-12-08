/**
 * Affiche les variables de production à saisir dans hPanel (hébergement Web
 * Hostinger), avec des secrets neufs tirés au hasard.
 *
 *   pnpm variables:production app.zahfit.ci
 *
 * Préférez `pnpm supabase:preparer`, qui prépare aussi la base et remplit
 * DATABASE_URL. Rien n'est écrit sur le disque. Relancer la commande produit
 * d'AUTRES secrets : ne la relancez pas une fois la production ouverte
 * (QR d'entrée, sessions et clés des salles seraient invalidés).
 */
import { DOMAIN_PATTERN, productionEnv } from "./variables.mjs";

const domain = process.argv[2]?.trim().toLowerCase();
if (!domain || !DOMAIN_PATTERN.test(domain)) {
  console.error("Usage : pnpm variables:production <domaine>   (ex. app.zahfit.ci, sans https://)");
  process.exit(1);
}

console.log(productionEnv(domain));
