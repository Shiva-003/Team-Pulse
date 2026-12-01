# Build context is the TeamPulse repo root:
#   docker build -f habit-service/Dockerfile -t habit-service .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY habit-service/package.json habit-service/package.json
RUN npm ci -w habit-service --include-workspace-root
COPY habit-service habit-service
RUN npm run build -w habit-service

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY habit-service/package.json habit-service/package.json
RUN npm ci -w habit-service --omit=dev
COPY --from=build /app/habit-service/dist habit-service/dist
USER node
EXPOSE 4002
CMD ["node", "habit-service/dist/index.js"]
