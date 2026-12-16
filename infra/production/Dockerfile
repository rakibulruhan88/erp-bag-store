# Production images for the API, its one-off migrate step, and the web app.
# Build from the repository root:
#   docker compose -f infra/production/docker-compose.yml build

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1
# openssl: Prisma's migrate engine. ca-certificates: HTTPS to SMS gateways.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable
WORKDIR /repo

# Dependencies first, so a code change does not reinstall them.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/api-client/package.json packages/api-client/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
# Where the web server reaches the API inside the Compose network. Next.js
# bakes its /api rewrite in at build time.
ARG API_URL=http://api:4000
ENV API_URL=$API_URL
# A new id for every deploy (deploy script: DEPLOYMENT_ID). A page still open
# from the previous version then reloads itself instead of calling server
# actions that no longer exist. Empty: Next.js uses no deployment id.
ARG NEXT_DEPLOYMENT_ID=
ENV NEXT_DEPLOYMENT_ID=$NEXT_DEPLOYMENT_ID
# prisma generate reads the config, which names DATABASE_URL; nothing connects.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
    pnpm --filter @bag-erp/api db:generate \
 && pnpm turbo run build --filter=@bag-erp/api --filter=@bag-erp/web
# The API with production dependencies only.
RUN pnpm --filter @bag-erp/api deploy --prod --legacy /out/api

# Applies migrations and the seed, then exits. It keeps the full toolchain
# (prisma CLI, tsx) that the running API does not need.
FROM build AS migrate
WORKDIR /repo/apps/api
ENV NODE_ENV=production
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && pnpm exec prisma db seed"]

FROM node:24-bookworm-slim AS api
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=4000 \
    MEDIA_DIR=/data/media
WORKDIR /app
COPY --from=build --chown=node:node /out/api ./
RUN mkdir -p /data/media && chown node:node /data/media
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/main.js"]

FROM node:24-bookworm-slim AS web
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "apps/web/server.js"]
