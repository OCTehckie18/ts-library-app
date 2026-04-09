# Build context = project root (set in docker-compose.yml)
FROM node:20-alpine AS builder
WORKDIR /app

# 1. Copy workspace manifests + shared package
COPY package.json package-lock.json ./
COPY tsconfig.base.json ./
COPY shared/package.json ./shared/package.json
COPY services/core/package.json ./services/core/package.json

# 2. Install all workspace deps (prunes devDeps in prod later)
RUN npm ci --workspace=shared --workspace=services/core --ignore-scripts 2>/dev/null || npm ci

# 3. Build shared first (core depends on it)
COPY shared/src ./shared/src
COPY shared/tsconfig.json ./shared/tsconfig.json
RUN cd shared && npx tsc 2>/dev/null || true

# 4. Build core
COPY services/core/src ./services/core/src
COPY services/core/tsconfig.json ./services/core/tsconfig.json
RUN cd services/core && npx tsc

# ── Production image ──────────────────────────────────────────────────────────
FROM node:20-alpine
WORKDIR /app

# Create PDF upload dir (overridden by Docker volume at runtime)
RUN mkdir -p /app/uploads && chown -R node:node /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/shared/package.json ./shared/package.json
COPY --from=builder /app/services/core/dist ./dist
COPY --from=builder /app/services/core/package.json ./package.json

USER node
EXPOSE 3002
CMD ["node", "dist/index.js"]
