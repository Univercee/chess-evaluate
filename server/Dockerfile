# Admin server: API + admin panel. Build from the repository root (it needs seo.defaults.json):
#   docker compose --profile admin up -d --build

FROM node:22-alpine AS build
WORKDIR /app/server
# Toolchain in case better-sqlite3 has to compile its native module
RUN apk add --no-cache python3 make g++
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app/server
ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    SEO_DEFAULTS_FILE=/app/seo.defaults.json
COPY --from=build /app/server/package.json ./
COPY --from=build /app/server/node_modules ./node_modules
COPY --from=build /app/server/dist ./dist
COPY --from=build /app/server/dist-admin ./dist-admin
COPY seo.defaults.json /app/seo.defaults.json
# The database and its daily backups live in the /data volume, owned by the unprivileged user
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
# 127.0.0.1, not localhost: in Alpine localhost resolves to ::1 first, and the server listens on IPv4
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:8080/health || exit 1
CMD ["node", "dist/index.js"]
