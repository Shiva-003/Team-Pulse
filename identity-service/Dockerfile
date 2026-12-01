# Build context is the TeamPulse repo root:
#   docker build -f identity-service/Dockerfile -t identity-service .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY identity-service/package.json identity-service/package.json
RUN npm ci -w identity-service --include-workspace-root
COPY identity-service identity-service
RUN npm run build -w identity-service

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY identity-service/package.json identity-service/package.json
RUN npm ci -w identity-service --omit=dev
COPY --from=build /app/identity-service/dist identity-service/dist
USER node
EXPOSE 4001
CMD ["node", "identity-service/dist/index.js"]
