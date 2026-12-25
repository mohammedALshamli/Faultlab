"""Module 14: Migration Readiness Engine — VMware vSphere to Proxmox VE / ZStack Assessment."""

from __future__ import annotations

import math

from pydantic import BaseModel, Field

from faultlab_engines.models import EvidenceKind, Finding, RetestState, Severity


class VmwareVmSpec(BaseModel):
    name: str
    vcpu: int = Field(ge=1)
    ram_gb: float = Field(gt=0.0)
    disk_gb: float = Field(gt=0.0)
    guest_os: str = "linux"
    nics: int = Field(default=1, ge=1)
    uses_rdm: bool = False
    has_snapshots: bool = False
    uses_fault_tolerance: bool = False
    tier: str = "app"


class VmwareMigrationRequest(BaseModel):
    cluster_name: str = "prod-vsphere-01"
    target_hypervisor: str = "proxmox"  # "proxmox" or "zstack"
    physical_cores_licensed: int = Field(default=64, ge=16)
    vsphere_features: list[str] = Field(default_factory=lambda: ["HA", "DRS"])
    vms: list[VmwareVmSpec] = Field(default_factory=list)
    exchange_rate_lyd_per_usd: float = Field(default=4.85, gt=0.0)


class MigrationWave(BaseModel):
    wave: int
    title_en: str
    title_ar: str
    vm_names: list[str]
    strategy: str


class TargetClusterSizing(BaseModel):
    target_hypervisor: str
    recommended_nodes: int
    per_node_spec: str
    storage_architecture: str
    network_mapping: str
    vmware_annual_usd: float
    target_annual_usd: float
    three_year_savings_usd: float
    three_year_savings_lyd: float


class VmwareMigrationResult(BaseModel):
    cluster_name: str
    target_hypervisor: str
    readiness_score_pct: int
    verdict: str
    total_vms: int
    total_vcpu: int
    total_ram_gb: float
    total_disk_gb: float
    sizing: TargetClusterSizing
    waves: list[MigrationWave]
    findings: list[Finding]
    evidence_kind: EvidenceKind = EvidenceKind.STATIC_ANALYSIS


def assess_vmware_migration(req: VmwareMigrationRequest) -> VmwareMigrationResult:
    target = "zstack" if req.target_hypervisor.lower() == "zstack" else "proxmox"
    vms = req.vms or [
        VmwareVmSpec(name="web-01", vcpu=2, ram_gb=4, disk_gb=40, guest_os="ubuntu-24.04"),
        VmwareVmSpec(name="api-01", vcpu=4, ram_gb=8, disk_gb=80, guest_os="debian-12"),
        VmwareVmSpec(
            name="erp-win-01",
            vcpu=4,
            ram_gb=16,
            disk_gb=200,
            guest_os="windows-server-2022",
            has_snapshots=True,
        ),
    ]

    total_vcpu = sum(v.vcpu for v in vms)
    total_ram = round(sum(v.ram_gb for v in vms), 1)
    total_disk = round(sum(v.disk_gb for v in vms), 1)

    findings: list[Finding] = []
    penalty = 0
    features_upper = {f.upper() for f in req.vsphere_features}

    if "NSX" in features_upper:
        penalty += 25
        findings.append(
            Finding(
                id="FL-VMW-NSX-SDN",
                domain="MIGRATION_READINESS",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence="Cluster uses VMware NSX micro-segmentation/overlay networking.",
                fix_en=(
                    "Map NSX segments & firewall rules to Proxmox SDN (EVPN/VXLAN) or ZStack VPC."
                ),
                fix_ar="انقل قواعد عزل NSX إلى Proxmox SDN (EVPN/VXLAN) أو ZStack VPC قبل الترحيل.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    if "VSAN" in features_upper:
        penalty += 15
        findings.append(
            Finding(
                id="FL-VMW-VSAN-STORAGE",
                domain="MIGRATION_READINESS",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=(
                    "vSAN storage cluster detected; requires Ceph or ZStack Block repl."
                ),
                fix_en=(
                    "Provision 3-node Ceph (Proxmox) or ZStack SharedBlock with 10GbE replication."
                ),
                fix_ar="جهّز تخزين Ceph ثلاثي العقد (Proxmox) أو ZStack SharedBlock بشبكة 10GbE.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    rdm_vms = [v.name for v in vms if v.uses_rdm]
    if rdm_vms:
        penalty += 20
        findings.append(
            Finding(
                id="FL-VMW-RDM-DISKS",
                domain="MIGRATION_READINESS",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=f"Raw Device Mapping (RDM) disks on VMs: {', '.join(rdm_vms)}.",
                fix_en="Convert RDM LUNs to virtio-scsi iSCSI/Ceph volumes prior to cutover.",
                fix_ar="حوّل أقراص RDM إلى وحدات تخزين virtio-scsi أو iSCSI قبل القطع.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    snap_vms = [v.name for v in vms if v.has_snapshots]
    if snap_vms:
        penalty += 10
        findings.append(
            Finding(
                id="FL-VMW-ACTIVE-SNAPSHOTS",
                domain="MIGRATION_READINESS",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=f"Active VMware snapshots detected on: {', '.join(snap_vms)}.",
                fix_en="Consolidate/delete all VMware snapshots before ESXi import / virt-v2v.",
                fix_ar="ادمج واحذف جميع اللقطات (Snapshots) قبل الاستيراد المباشر من ESXi.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    win_vms = [v.name for v in vms if "win" in v.guest_os.lower()]
    if win_vms:
        penalty += 8
        findings.append(
            Finding(
                id="FL-VMW-WINDOWS-VIRTIO",
                domain="MIGRATION_READINESS",
                severity=Severity.LOW,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=(
                    f"Windows VMs require VirtIO storage/NIC drivers: {', '.join(win_vms)}."
                ),
                fix_en="Pre-install signed `virtio-win` drivers before VMware Tools removal.",
                fix_ar="ثبّت تعريفات `virtio-win` الموقّعة مسبقاً قبل إزالة VMware Tools.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    ft_vms = [v.name for v in vms if v.uses_fault_tolerance]
    if ft_vms:
        penalty += 20
        findings.append(
            Finding(
                id="FL-VMW-FAULT-TOLERANCE",
                domain="MIGRATION_READINESS",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=(
                    f"vSphere lockstep Fault Tolerance enabled on: {', '.join(ft_vms)}."
                ),
                fix_en=(
                    "Replace hypervisor lockstep FT with app-level active-active HA + DB replicas."
                ),
                fix_ar=(
                    "استبدل ميزة Fault Tolerance بنسخ متماثلة على مستوى التطبيق وقاعدة البيانات."
                ),
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    # N+1 HA physical cluster sizing (assume 32 vCPU / 128 GB usable per physical node)
    min_nodes_cpu = math.ceil(total_vcpu / 24.0)
    min_nodes_ram = math.ceil(total_ram / 96.0)
    nodes = max(
        3 if "HA" in features_upper or "VSAN" in features_upper else 2,
        min_nodes_cpu + 1,
        min_nodes_ram + 1,
    )

    # Broadcom VMware VCF/VVF per-core annual benchmark (~$190/core/yr VVF average)
    vmware_annual = round(req.physical_cores_licensed * 190.0, 2)
    # Proxmox Community Subscription (~$125/socket/yr, 2 sockets/node) or ZStack (~$1200/node/yr)
    target_annual = round(nodes * 2 * 125.0, 2) if target == "proxmox" else round(nodes * 1100.0, 2)
    three_yr_usd = round(max(0.0, (vmware_annual - target_annual) * 3.0), 2)
    three_yr_lyd = round(three_yr_usd * req.exchange_rate_lyd_per_usd, 2)

    linux_app = [v.name for v in vms if "win" not in v.guest_os.lower() and v.tier != "db"]
    db_vms = [v.name for v in vms if v.tier == "db"]
    waves = [
        MigrationWave(
            wave=1,
            title_en="Wave 1 — Stateless Linux & Staging Workloads",
            title_ar="الموجة 1 — خوادم Linux وبيئات التجربة",
            vm_names=linux_app or [vms[0].name],
            strategy=(
                "Proxmox ESXi live storage import plugin"
                if target == "proxmox"
                else "ZStack V2V online migration"
            ),
        ),
        MigrationWave(
            wave=2,
            title_en="Wave 2 — Windows VMs (Pre-loaded VirtIO)",
            title_ar="الموجة 2 — خوادم Windows (بعد تثبيت VirtIO)",
            vm_names=win_vms,
            strategy="Install virtio-win -> consolidate snapshots -> offline cutover",
        ),
        MigrationWave(
            wave=3,
            title_en="Wave 3 — Stateful Databases & Critical Services",
            title_ar="الموجة 3 — قواعد البيانات والخدمات الحرجة",
            vm_names=db_vms,
            strategy="Logical replication / streaming replica cutover (near-zero downtime)",
        ),
    ]

    score = max(15, 100 - penalty)
    verdict = (
        "READY_FOR_MIGRATION"
        if score >= 80
        else ("MIGRATE_AFTER_REMEDIATION" if score >= 55 else "HIGH_COMPLEXITY_REARCHITECT")
    )

    return VmwareMigrationResult(
        cluster_name=req.cluster_name,
        target_hypervisor=target,
        readiness_score_pct=score,
        verdict=verdict,
        total_vms=len(vms),
        total_vcpu=total_vcpu,
        total_ram_gb=total_ram,
        total_disk_gb=total_disk,
        sizing=TargetClusterSizing(
            target_hypervisor="Proxmox VE 8.x (KVM + Ceph/ZFS)"
            if target == "proxmox"
            else "ZStack Cloud (KVM + SharedBlock/Ceph)",
            recommended_nodes=nodes,
            per_node_spec=(
                "2x 16-core CPU / 128 GB ECC RAM / 2x NVMe "
                f"({math.ceil(total_disk / nodes * 2)} GB raw)"
            ),
            storage_architecture="Ceph 3x replication or ZFS ZRAID1 + Proxmox Backup Server (PBS)"
            if target == "proxmox"
            else "ZStack SharedBlock / Ceph RBD + incremental S3/R2 snapshots",
            network_mapping="Linux Bridge / OVS VLANs + Proxmox SDN"
            if target == "proxmox"
            else "ZStack VPC + Distributed Virtual Router",
            vmware_annual_usd=vmware_annual,
            target_annual_usd=target_annual,
            three_year_savings_usd=three_yr_usd,
            three_year_savings_lyd=three_yr_lyd,
        ),
        waves=[w for w in waves if w.vm_names],
        findings=findings,
    )
