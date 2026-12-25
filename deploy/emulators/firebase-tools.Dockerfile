# Firebase Emulator Suite / Firebase CLI built directly from vendored source (vendor/firebase-tools)
# Upstream: https://github.com/firebase/firebase-tools (v16.0.1)
# Telemetry / usage reporting disabled by default.
FROM node:22-bookworm-slim AS builder
WORKDIR /build
ENV PUPPETEER_SKIP_DOWNLOAD=true \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json npm-shrinkwrap.json tsconfig*.json ./
COPY src ./src
COPY scripts ./scripts
COPY prompts ./prompts
COPY schema ./schema
COPY standalone ./standalone
COPY templates ./templates
RUN npm ci --ignore-scripts && npm run build:publish

FROM node:22-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
      openjdk-17-jre-headless ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -r -u 1001 -m firebase
WORKDIR /app
ENV PUPPETEER_SKIP_DOWNLOAD=true \
    DO_NOT_TRACK=1
COPY --from=builder /build/package.json /build/npm-shrinkwrap.json ./
COPY --from=builder /build/lib ./lib
COPY --from=builder /build/prompts ./prompts
COPY --from=builder /build/schema ./schema
COPY --from=builder /build/standalone ./standalone
COPY --from=builder /build/templates ./templates
COPY LICENSE ./LICENSE
RUN npm ci --omit=dev --ignore-scripts \
 && ln -sf /app/lib/bin/firebase.js /usr/local/bin/firebase \
 && chmod +x /app/lib/bin/firebase.js \
 && chown -R 1001:1001 /app
USER firebase
EXPOSE 4000 8080 9099
ENTRYPOINT ["firebase"]
CMD ["--version"]
