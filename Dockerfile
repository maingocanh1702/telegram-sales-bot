# Multi-stage production Dockerfile for telegram-sales-bot (R3-04 & R3-09)
# - Zero ARG/ENV secrets baked into image layers (replaces Nixpacks)
# - Prunes devDependencies (vitest/tinypool) from runtime image
# - Runs as non-root uid/gid 1001 matching host /srv/data/telegram-sales-bot (root:ubuntu 2770)
# - Container starts as root just long enough to fix ownership of any
#   mounted volume under /data (e.g. a backups volume added later), then
#   drops to appuser via su-exec before the app ever runs. See
#   docker-entrypoint.sh for why this is needed.

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

FROM node:20-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app

RUN apk upgrade --no-cache && \
    apk add --no-cache su-exec && \
    addgroup -S -g 1001 appuser && \
    adduser -S -u 1001 -G appuser appuser && \
    mkdir -p /data && \
    chown -R appuser:appuser /app /data

COPY --from=deps --chown=appuser:appuser /app/node_modules ./node_modules
COPY --chown=appuser:appuser package.json ./
COPY --chown=appuser:appuser src ./src
COPY --chown=appuser:appuser public ./public
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# Stays root here on purpose - docker-entrypoint.sh chowns any mounted
# volume (e.g. /data/backups) then drops to appuser via su-exec before CMD.

EXPOSE 3000
ENV PORT=3000

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "src/bot.js"]
