# Hardened Multi-Stage Non-Root React SPA Image
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.base.json ./
COPY packages/contracts/package.json ./packages/contracts/
COPY apps/web/package.json ./apps/web/
RUN npm ci --workspace=@faultlab/contracts --workspace=@faultlab/web
COPY packages/contracts ./packages/contracts
COPY apps/web ./apps/web
RUN npm run build --workspace=@faultlab/contracts && npm run build --workspace=@faultlab/web

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
USER 101
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder --chown=101:101 /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
