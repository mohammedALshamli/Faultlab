# Official AWS Emulator Container (per AWS Emulator User Guide)
# Telemetry explicitly disabled by default; runs as non-root UID 1000.
FROM public.ecr.aws/amazonlinux/amazonlinux:2023-minimal

RUN curl -fsSL "https://downloads.aws.com/aws-emulator/packages/aws-emulator/LTS/latest/aws-emulator-$(uname -m).rpm" \
    -o /tmp/aws-emulator.rpm \
 && rpm -i /tmp/aws-emulator.rpm && rm -f /tmp/aws-emulator.rpm \
 && mkdir -p /home/emulator/.aws/emulator && chown -R 1000:1000 /home/emulator

USER 1000
ENV HOME=/home/emulator \
    EMULATOR_BIND_ADDRESS=0.0.0.0 \
    EMULATOR_TELEMETRY=off

EXPOSE 9297
ENTRYPOINT ["aws-emulator"]
CMD ["-p", "9297", "--telemetry", "off"]
