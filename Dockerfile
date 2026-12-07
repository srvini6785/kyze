FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 DATABASE_FILE=/app/data/kyze.sqlite
COPY --chown=node:node package.json logo.png simbolo.png ./
COPY --chown=node:node src ./src
COPY --chown=node:node web ./web
RUN mkdir -p /app/data /app/backups && chown node:node /app/data /app/backups
USER node
EXPOSE 3000
CMD ["node","src/server.js"]
