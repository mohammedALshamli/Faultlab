# Multi-Stage Leptos (Rust/WASM) + Standalone TailwindCSS -> Unprivileged Nginx
FROM rust:1-bookworm AS builder
ARG TRUNK_VERSION=0.22.3
RUN rustup target add wasm32-unknown-unknown \
    && curl -fsSL "https://github.com/trunk-rs/trunk/releases/download/v${TRUNK_VERSION}/trunk-x86_64-unknown-linux-gnu.tar.gz" \
       | tar -xz -C /usr/local/bin
WORKDIR /app
COPY Cargo.toml Cargo.lock* ./
COPY crates ./crates
COPY apps/api ./apps/api
COPY apps/runner ./apps/runner
COPY apps/web ./apps/web
WORKDIR /app/apps/web
RUN trunk build --release

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
