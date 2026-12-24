# Isolated Non-Root Execution Plane Runner Image (No Docker Socket Mounted)
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.base.json ./
COPY packages/contracts/package.json ./packages/contracts/
COPY apps/runner/package.json ./apps/runner/
RUN npm ci --workspace=@faultlab/contracts --workspace=@faultlab/runner
COPY packages/contracts ./packages/contracts
COPY apps/runner ./apps/runner
RUN npm run build --workspace=@faultlab/contracts && npm run build --workspace=@faultlab/runner

FROM node:22-alpine AS runtime
WORKDIR /runner
ENV NODE_ENV=production
USER node
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=builder --chown=node:node /app/packages/contracts/package.json ./packages/contracts/
COPY --from=builder --chown=node:node /app/apps/runner/dist ./apps/runner/dist
CMD ["node", "apps/runner/dist/index.js"]
