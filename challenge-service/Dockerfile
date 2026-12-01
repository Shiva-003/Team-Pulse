# Build context is the TeamPulse repo root:
#   docker build -f challenge-service/Dockerfile -t challenge-service .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY challenge-service/package.json challenge-service/package.json
RUN npm ci -w challenge-service --include-workspace-root
COPY challenge-service challenge-service
RUN npm run build -w challenge-service

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY challenge-service/package.json challenge-service/package.json
RUN npm ci -w challenge-service --omit=dev
COPY --from=build /app/challenge-service/dist challenge-service/dist
USER node
EXPOSE 4003
CMD ["node", "challenge-service/dist/index.js"]
