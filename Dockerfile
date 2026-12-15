FROM node:24-bookworm-slim AS application
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 DATABASE_FILE=/app/data/kyze.sqlite
COPY --chown=node:node package.json package-lock.json logo.png simbolo.png ./
RUN npm ci --omit=dev --ignore-scripts
COPY --chown=node:node scripts/ ./scripts/
COPY --chown=node:node src ./src
COPY --chown=node:node web ./web
RUN mkdir -p /app/data /app/backups && chown node:node /app/data /app/backups
USER node
EXPOSE 3000
CMD ["node","src/server.js"]

FROM application AS encrypted-backup
USER root
RUN apt-get update && apt-get install -y --no-install-recommends age && rm -rf /var/lib/apt/lists/* && install -d -m 0700 -o node -g node /app/backup-keys
USER node
CMD ["node","src/backup.js"]

FROM application AS runtime
