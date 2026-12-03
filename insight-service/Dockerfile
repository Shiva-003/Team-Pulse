# Build context is the TeamPulse repo root:
#   docker build -f insight-service/Dockerfile -t insight-service .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY insight-service/package.json insight-service/package.json
RUN npm ci -w insight-service --include-workspace-root
COPY insight-service insight-service
RUN npm run build -w insight-service

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY insight-service/package.json insight-service/package.json
RUN npm ci -w insight-service --omit=dev
COPY --from=build /app/insight-service/dist insight-service/dist
USER node
EXPOSE 4005
CMD ["node", "insight-service/dist/index.js"]
