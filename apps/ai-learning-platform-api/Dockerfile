# syntax=docker/dockerfile:1.7
FROM node:24-bookworm-slim AS base
WORKDIR /app

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund

FROM base AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 NODE_OPTIONS=--max-old-space-size=256
COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node drizzle ./drizzle
RUN mkdir -p /app/data/notes && chown node:node /app/data/notes
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]

FROM runtime AS development
ENV NODE_ENV=development
CMD ["node", "--watch", "src/server.js"]

FROM runtime AS test
COPY --chown=node:node test ./test
CMD ["sh", "-c", "node src/db/prepare-test-database.js && node --test --test-concurrency=1 test/*.test.js"]
