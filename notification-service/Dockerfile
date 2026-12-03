# Build context is the TeamPulse repo root:
#   docker build -f notification-service/Dockerfile -t notification-service .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY notification-service/package.json notification-service/package.json
RUN npm ci -w notification-service --include-workspace-root
COPY notification-service notification-service
RUN npm run build -w notification-service

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY notification-service/package.json notification-service/package.json
RUN npm ci -w notification-service --omit=dev
COPY --from=build /app/notification-service/dist notification-service/dist
USER node
EXPOSE 4006
CMD ["node", "notification-service/dist/index.js"]
