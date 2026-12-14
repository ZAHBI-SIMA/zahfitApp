# syntax=docker/dockerfile:1
# ZAHFIT — image de production (site Next.js et outils d'administration).
# Construite sur le VPS par deploy/docker/installer.sh : docs/DEPLOIEMENT_DOCKER.md.
#
# L'image garde toutes les dépendances (prisma, tsx) : les migrations et la
# création du Super Admin tournent avec la même image que le site, dans le
# même réseau que la base. Rien n'est à installer sur le serveur lui-même.

FROM node:24-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.5.1 && npm cache clean --force
WORKDIR /app

FROM base AS build
# Dépendances d'abord : cette étape reste en cache tant que le verrou ne change pas.
# `postinstall` génère le client Prisma : il lui faut le schéma et sa configuration.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile
COPY . .
# Compilation sans base ni secret (voir lib/db.ts) : ils n'arrivent qu'au démarrage.
RUN pnpm build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3100/api/sante').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3100"]
