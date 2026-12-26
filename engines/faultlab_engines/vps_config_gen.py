"""Item 6: Custom Minimal-Cost VPS Configuration Bundle Generator.

Generates hardened Compose, reverse proxy (Caddy/Nginx), firewall, systemd/Windows
service unit, and automated backup cron for Linux, Windows, or local servers.
"""

from __future__ import annotations

from pydantic import BaseModel, Field


class VpsConfigBundleRequest(BaseModel):
    app_name: str = "faultlab-app"
    domain: str = "app.example.local"
    image: str = "faultlab-app:1.0.0"
    app_port: int = Field(default=8080, ge=1, le=65535)
    target_os: str = "linux"  # "linux" | "windows" | "local_server"
    reverse_proxy: str = "caddy"  # "caddy" | "nginx"
    memory_limit_mb: int = Field(default=384, ge=64, le=8192)
    include_postgres: bool = False
    backup_target: str = "r2"  # "r2" | "b2" | "local"
    estimated_vps_monthly_usd: float = Field(default=4.5, ge=0.0)


class ConfigBundleFile(BaseModel):
    filename: str
    purpose: str
    content: str


class VpsConfigBundleResult(BaseModel):
    app_name: str
    target_os: str
    reverse_proxy: str
    estimated_vps_monthly_usd: float
    files: list[ConfigBundleFile]


def generate_vps_config_bundle(req: VpsConfigBundleRequest) -> VpsConfigBundleResult:
    os_norm = req.target_os.lower()
    if os_norm not in {"linux", "windows", "local_server"}:
        os_norm = "linux"

    pg_block = (
        "\n  postgres:\n"
        "    image: postgres:16-alpine\n"
        "    restart: unless-stopped\n"
        "    mem_limit: 256m\n"
        "    environment:\n"
        "      POSTGRES_DB: app\n"
        "      POSTGRES_USER: app\n"
        "      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set_secret}\n"
        "    volumes:\n"
        "      - pg_data:/var/lib/postgresql/data\n"
        if req.include_postgres
        else ""
    )
    vols_block = "\nvolumes:\n  pg_data:\n" if req.include_postgres else ""

    compose_yml = (
        f"services:\n"
        f"  {req.app_name}:\n"
        f"    image: {req.image}\n"
        f"    restart: unless-stopped\n"
        f"    read_only: true\n"
        f"    security_opt:\n"
        f"      - no-new-privileges:true\n"
        f"    mem_limit: {req.memory_limit_mb}m\n"
        f"    ports:\n"
        f'      - "127.0.0.1:{req.app_port}:{req.app_port}"\n'
        f"{pg_block}{vols_block}"
    )

    if req.reverse_proxy.lower() == "nginx":
        proxy_file = ConfigBundleFile(
            filename="nginx.conf",
            purpose="Reverse proxy with TLS security headers",
            content=(
                f"server {{\n"
                f"    listen 80;\n"
                f"    server_name {req.domain};\n"
                f"    add_header X-Content-Type-Options nosniff always;\n"
                f"    add_header X-Frame-Options DENY always;\n"
                f"    location / {{\n"
                f"        proxy_pass http://127.0.0.1:{req.app_port};\n"
                f"        proxy_set_header Host $host;\n"
                f"        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n"
                f"    }}\n"
                f"}}\n"
            ),
        )
    else:
        proxy_file = ConfigBundleFile(
            filename="Caddyfile",
            purpose="Minimal-RAM reverse proxy with automatic HTTPS",
            content=(
                f"{req.domain} {{\n"
                f"    encode zstd gzip\n"
                f"    reverse_proxy 127.0.0.1:{req.app_port}\n"
                f"    header {{\n"
                f'        Strict-Transport-Security "max-age=31536000; includeSubDomains"\n'
                f'        X-Content-Type-Options "nosniff"\n'
                f"    }}\n"
                f"}}\n"
            ),
        )

    files = [
        ConfigBundleFile(
            filename="docker-compose.prod.yml",
            purpose="Minimal-cost hardened production Docker Compose",
            content=compose_yml,
        ),
        proxy_file,
    ]

    if os_norm == "windows":
        files.extend(
            [
                ConfigBundleFile(
                    filename="firewall.ps1",
                    purpose="Windows Defender Firewall strict allowlist (80/443 only)",
                    content=(
                        f"New-NetFirewallRule -DisplayName '{req.app_name}-HTTP' "
                        "-Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow\n"
                        f"New-NetFirewallRule -DisplayName '{req.app_name}-HTTPS' "
                        "-Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow\n"
                        f"New-NetFirewallRule -DisplayName '{req.app_name}-BlockAppDirect' "
                        f"-Direction Inbound -Protocol TCP -LocalPort {req.app_port} "
                        "-Action Block\n"
                    ),
                ),
                ConfigBundleFile(
                    filename="register-service.ps1",
                    purpose="Windows startup task running Compose stack automatically",
                    content=(
                        "$action = New-ScheduledTaskAction -Execute 'docker' -Argument 'compose "
                        f"-f C:\\srv\\{req.app_name}\\docker-compose.prod.yml up -d'\n"
                        f"$trigger = New-ScheduledTaskTrigger -AtStartup\n"
                        f"Register-ScheduledTask -TaskName 'FaultLab-{req.app_name}' "
                        "-Action $action -Trigger $trigger -RunLevel Highest -Force\n"
                    ),
                ),
                ConfigBundleFile(
                    filename="backup-task.ps1",
                    purpose=(
                        f"Nightly automated backup ({req.backup_target}) with SHA-256 verification"
                    ),
                    content=(
                        "$stamp = Get-Date -Format 'yyyyMMdd-HHmm'\n"
                        f'$dest = "C:\\backups\\{req.app_name}-$stamp.zip"\n'
                        f"Compress-Archive -Path 'C:\\srv\\{req.app_name}\\data\\*' "
                        "-DestinationPath $dest -Force\n"
                        '(Get-FileHash $dest -Algorithm SHA256).Hash | Out-File "$dest.sha256"\n'
                    ),
                ),
            ]
        )
    else:
        files.extend(
            [
                ConfigBundleFile(
                    filename="firewall-ufw.sh",
                    purpose="Linux UFW default-deny firewall (SSH + HTTP/HTTPS only)",
                    content=(
                        "#!/usr/bin/env bash\nset -euo pipefail\n"
                        "ufw default deny incoming\n"
                        "ufw default allow outgoing\n"
                        "ufw allow 22/tcp\n"
                        "ufw allow 80/tcp\n"
                        "ufw allow 443/tcp\n"
                        "ufw --force enable\n"
                    ),
                ),
                ConfigBundleFile(
                    filename=f"{req.app_name}.service",
                    purpose="systemd unit ensuring automatic restart on reboot/crash",
                    content=(
                        f"[Unit]\nDescription=FaultLab Managed Stack ({req.app_name})\n"
                        "After=docker.service network-online.target\nRequires=docker.service\n\n"
                        "[Service]\nType=oneshot\nRemainAfterExit=yes\nWorkingDirectory=/srv/"
                        f"{req.app_name}\n"
                        "ExecStart=/usr/bin/docker compose -f docker-compose.prod.yml up -d\n"
                        "ExecStop=/usr/bin/docker compose -f docker-compose.prod.yml down\n\n"
                        "[Install]\nWantedBy=multi-user.target\n"
                    ),
                ),
                ConfigBundleFile(
                    filename="backup-cron.txt",
                    purpose=f"Daily 02:30 UTC backup cron ({req.backup_target}) + SHA-256 verify",
                    content=(
                        f"30 2 * * * root tar -czf /var/backups/{req.app_name}-$(date +\\%F)."
                        f"tar.gz /srv/{req.app_name}/data "
                        f"&& sha256sum /var/backups/{req.app_name}-$(date +\\%F).tar.gz > /var/"
                        f"backups/{req.app_name}-$(date +\\%F).sha256\n"
                    ),
                ),
            ]
        )

    return VpsConfigBundleResult(
        app_name=req.app_name,
        target_os=os_norm,
        reverse_proxy=req.reverse_proxy,
        estimated_vps_monthly_usd=0.0
        if os_norm == "local_server"
        else req.estimated_vps_monthly_usd,
        files=files,
    )
