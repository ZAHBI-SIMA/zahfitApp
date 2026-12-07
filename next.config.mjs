// En `.mjs` et non en `.ts` : sur un serveur où le compilateur natif de Next ne se charge
// pas (glibc ancienne, repli WebAssembly), la lecture d'un `next.config.ts` échoue.

const isDev = process.env.NODE_ENV === "development";

/**
 * Politique de sécurité du contenu, SANS nonce : un nonce impose un rendu
 * dynamique de chaque page et est incompatible avec le pré-rendu partiel
 * (App Shell instantané, `cacheComponents`). D'où 'unsafe-inline' pour les
 * scripts d'amorçage de Next et le script de thème ; le reste est verrouillé
 * (aucune origine externe, pas d'objets, pas d'intégration dans un cadre).
 * Voir docs/SECURITE.md.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Caméra : uniquement pour le scan QR de la réception, sur notre propre origine.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // HTTPS obligatoire pendant 2 ans (production uniquement : le développement est en http).
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

/** @type {import("next").NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Justificatifs et bannière publique : 5 Mo par fichier (+ champs du formulaire)
    serverActions: { bodySizeLimit: "6mb" },
  },
  // `pnpm build` utilise webpack, qui ignore le bloc `turbopack` : sans cette règle,
  // la compilation réussit mais le CSS sort sans aucune classe Tailwind.
  // La règle vise la seule feuille Tailwind : un `test` couvrant tous les `.css`
  // ferait désactiver à Next sa propre prise en charge du CSS.
  webpack(config) {
    config.module.rules.push({
      test: /[\\/]app[\\/]globals\.css$/,
      enforce: "pre",
      use: ["@tailwindcss/turbopack"],
    });
    return config;
  },
  // Utilisé par `pnpm dev` (Turbopack).
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
