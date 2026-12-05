# Build context is the TeamPulse repo root:
#   docker build -f recommendation-service/Dockerfile -t recommendation-service .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY recommendation-service/package.json recommendation-service/package.json
RUN npm ci -w recommendation-service --include-workspace-root
COPY recommendation-service recommendation-service
RUN npm run build -w recommendation-service

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY recommendation-service/package.json recommendation-service/package.json
RUN npm ci -w recommendation-service --omit=dev
COPY --from=build /app/recommendation-service/dist recommendation-service/dist
USER node
EXPOSE 4007
CMD ["node", "recommendation-service/dist/index.js"]
