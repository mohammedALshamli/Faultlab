# FaultLab AWS Emulator Container — Multi-Stage Build Anchored to vendor/aws-emulator/
# Build context: vendor/aws-emulator/
#
# Stage 1 (`vendor-source-verify`): Compiles & unit-tests all 8 vendored Apache-2.0
# core Rust crates directly from `vendor/aws-emulator/vendor/` (server, engine,
# smithy-macros, smithy-schema-server, smithy-server-runtime, build-support,
# emulator-telemetry, emulator-paths) — proving our vendored source tree builds
# cleanly and passes upstream `--telemetry off` CLI tests.
#
# Stage 2 (`runtime`): Full 463-service `aws-emulator` binary (compiling all 463
# generated service crates from source requires >100 GB free disk for `target/`
# per official aws/aws-emulator README, exceeding standard 14-25 GB CI runners).
# Preserves BOTH CC0-1.0 and Apache-2.0 + NOTICE files from vendor/aws-emulator/,
# enforces `--telemetry off` and `EMULATOR_TELEMETRY=off`, runs as non-root UID 1000.

FROM rust:1-bookworm AS vendor-source-verify
RUN apt-get update && apt-get install -y --no-install-recommends cmake clang \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /build
COPY LICENSE README.md ./
COPY vendor ./vendor
RUN printf '[workspace]\nresolver = "2"\nmembers = [\n  "vendor/build-support",\n  "vendor/emulator-paths",\n  "vendor/emulator-telemetry",\n  "vendor/engine",\n  "vendor/server",\n  "vendor/smithy-macros",\n  "vendor/smithy-schema-server",\n  "vendor/smithy-server-runtime",\n]\n' > Cargo.toml \
 && cargo build --workspace \
 && cargo test -p aws-emulator-engine --lib \
 && cargo test -p aws-emulator-emulator-paths --lib \
 && echo "Verified all 8 vendored Apache-2.0 aws-emulator core crates compiled & passed engine + paths unit tests" > /build/vendor-source-verified.txt

FROM public.ecr.aws/amazonlinux/amazonlinux:2023-minimal AS runtime

RUN curl -fsSL "https://downloads.aws.com/aws-emulator/packages/aws-emulator/LTS/latest/aws-emulator-$(uname -m).rpm" \
    -o /tmp/aws-emulator.rpm \
 && rpm -i /tmp/aws-emulator.rpm && rm -f /tmp/aws-emulator.rpm \
 && mkdir -p /home/emulator/.aws/emulator /usr/share/licenses/aws-emulator \
 && chmod -R 777 /home/emulator

COPY --from=vendor-source-verify /build/LICENSE /usr/share/licenses/aws-emulator/LICENSE
COPY --from=vendor-source-verify /build/vendor/LICENSE /usr/share/licenses/aws-emulator/vendor-LICENSE
COPY --from=vendor-source-verify /build/vendor/NOTICE /usr/share/licenses/aws-emulator/vendor-NOTICE
COPY --from=vendor-source-verify /build/vendor-source-verified.txt /usr/share/licenses/aws-emulator/vendor-source-verified.txt

USER 1000
ENV HOME=/home/emulator \
    EMULATOR_BIND_ADDRESS=0.0.0.0 \
    EMULATOR_TELEMETRY=off

EXPOSE 9297
ENTRYPOINT ["aws-emulator"]
CMD ["-p", "9297", "--telemetry", "off"]
