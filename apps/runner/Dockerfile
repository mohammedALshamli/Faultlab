# Ultra-Small Isolated Static Rust Runner Image (musl + scratch, zero runtime, non-root UID)
FROM rust:1-alpine AS builder
RUN apk add --no-cache musl-dev
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY crates ./crates
COPY apps/api ./apps/api
COPY apps/runner ./apps/runner
COPY apps/web ./apps/web
RUN cargo build --release --target x86_64-unknown-linux-musl --bin faultlab-runner \
    && strip /app/target/x86_64-unknown-linux-musl/release/faultlab-runner

FROM scratch AS runtime
COPY --from=builder /app/target/x86_64-unknown-linux-musl/release/faultlab-runner /faultlab-runner
USER 65534:65534
ENTRYPOINT ["/faultlab-runner"]
