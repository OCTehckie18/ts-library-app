# Build context = project root
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY tsconfig.base.json ./
COPY shared/package.json ./shared/package.json
COPY services/auth/package.json ./services/auth/package.json

RUN npm ci --workspace=shared --workspace=services/auth --ignore-scripts 2>/dev/null || npm ci

COPY shared/src ./shared/src
COPY shared/tsconfig.json ./shared/tsconfig.json
RUN cd shared && npx tsc 2>/dev/null || true

COPY services/auth/src ./services/auth/src
COPY services/auth/tsconfig.json ./services/auth/tsconfig.json
RUN cd services/auth && npx tsc

# ── Production image ──────────────────────────────────────────────────────────
FROM node:20-alpine
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/shared/package.json ./shared/package.json
COPY --from=builder /app/services/auth/dist ./dist
COPY --from=builder /app/services/auth/package.json ./package.json

USER node
EXPOSE 3001
CMD ["node", "dist/index.js"]
