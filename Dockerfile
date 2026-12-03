# Production image, published as ghcr.io/team1619/otterschedule and run with compose.yaml.
# Development uses Dockerfile.dev. Build it yourself with:
#   docker build --build-arg VERSION=local -t ghcr.io/team1619/otterschedule:local .
FROM node:24-alpine AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json prisma.config.ts ./
# prisma.config.ts reads the database URL through this file.
COPY src/lib/database-url.ts ./src/lib/
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund && npm cache clean --force

FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build && npm prune --omit=dev && npm cache clean --force

FROM node:24-alpine AS runner
ARG VERSION=dev
LABEL org.opencontainers.image.title="OtterSchedule" \
      org.opencontainers.image.description="Build-season shift scheduling for FRC teams" \
      org.opencontainers.image.source="https://github.com/Team1619/otterschedule" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.vendor="Team 1619 Up-A-Creek Robotics" \
      org.opencontainers.image.version="${VERSION}"
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
# Only what running, migrating and the two admin scripts need.
# next.config.ts too: `next start` reads it at runtime (the upload size limit, logging), and
# without it the server silently runs on Next's defaults.
COPY --from=build --chown=node:node /app/package.json /app/prisma.config.ts /app/tsconfig.json /app/next.config.ts ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/scripts ./scripts
COPY --from=build --chown=node:node /app/config ./config
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/docker/prod-entrypoint.sh ./docker/prod-entrypoint.sh
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["sh", "./docker/prod-entrypoint.sh"]
