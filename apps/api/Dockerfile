# Hardened Multi-Stage Non-Root Rust Control Plane API Image
FROM rust:1-bookworm AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY crates ./crates
COPY apps/api ./apps/api
COPY apps/runner ./apps/runner
COPY apps/web ./apps/web
RUN cargo build --release --bin faultlab-api && strip /app/target/release/faultlab-api

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -r -u 10001 -m faultlab
WORKDIR /app
COPY --from=builder --chown=faultlab:faultlab /app/target/release/faultlab-api /usr/local/bin/faultlab-api
USER faultlab
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD curl -fsS http://127.0.0.1:4000/health/live || exit 1
CMD ["faultlab-api"]
