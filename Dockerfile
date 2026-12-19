FROM node:25-trixie-slim AS build
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /srv/knit
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:25-trixie-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 TZ=Asia/Kolkata
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client-17 ca-certificates fonts-dejavu-core fonts-noto-core tzdata && rm -rf /var/lib/apt/lists/* && install -d -m 700 -o node -g node /data /backups
WORKDIR /srv/knit
COPY --from=build --chown=node:node /srv/knit /srv/knit
USER node
EXPOSE 3000
CMD ["node","--import","tsx","server.ts"]
