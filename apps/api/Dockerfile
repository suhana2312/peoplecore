FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci --omit=dev --workspace @peoplecore/api
COPY --chown=node:node apps/api apps/api
COPY --chown=node:node db db
COPY --chown=node:node docs/openapi.json docs/openapi.json
RUN mkdir -p /app/.data && chown node:node /app/.data
USER node
EXPOSE 4000
CMD ["node","apps/api/src/index.mjs"]
