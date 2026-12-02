# Build context is the TeamPulse repo root:
#   docker build -f event-tracking-service/Dockerfile -t event-tracking-service .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY event-tracking-service/package.json event-tracking-service/package.json
RUN npm ci -w event-tracking-service --include-workspace-root
COPY event-tracking-service event-tracking-service
RUN npm run build -w event-tracking-service

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY event-tracking-service/package.json event-tracking-service/package.json
RUN npm ci -w event-tracking-service --omit=dev
COPY --from=build /app/event-tracking-service/dist event-tracking-service/dist
USER node
EXPOSE 4004
CMD ["node", "event-tracking-service/dist/index.js"]
