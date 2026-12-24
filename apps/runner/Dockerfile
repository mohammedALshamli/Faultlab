# Isolated Non-Root Rust Execution Plane Runner Image (No Docker Socket Mounted)
FROM rust:1-bookworm AS builder
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY crates ./crates
COPY apps/api ./apps/api
COPY apps/runner ./apps/runner
RUN cargo build --release --bin faultlab-runner

FROM debian:bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/* \
    && useradd -r -u 10002 -m runner
WORKDIR /runner
COPY --from=builder --chown=runner:runner /app/target/release/faultlab-runner /usr/local/bin/faultlab-runner
USER runner
CMD ["faultlab-runner"]
