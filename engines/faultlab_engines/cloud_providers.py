"""Item 13: Common Cloud Provider Interface + Alibaba Cloud Adapter (alicloud / ACK).

Places AWS, Azure, GCP, OCI, and Alibaba Cloud behind one common provider contract and
explicitly surfaces every emulation/parity/billing gap instead of hiding them.
Zero real accounts, zero real credentials, zero paid steps ($0.00).
"""

from __future__ import annotations

from pydantic import BaseModel, Field

from faultlab_engines.models import EvidenceKind


class CloudProviderDescriptor(BaseModel):
    provider_id: str
    display_name: str
    terraform_provider_source: str
    terraform_provider_version: str
    managed_k8s_service: str
    object_storage_service: str
    local_emulation_supported: bool
    local_emulator_name: str | None = None
    known_gaps: list[str]


class CloudProviderPlanRequest(BaseModel):
    provider_id: str = "alibaba"
    cluster_name: str = "faultlab-ack-staging"
    region: str = "me-east-1"
    node_count: int = Field(default=2, ge=1, le=20)
    instance_type: str = "ecs.g7.large"
    kubernetes_version: str = "1.30.1-aliyun.1"


class CloudProviderPlanResult(BaseModel):
    provider: CloudProviderDescriptor
    evidence_kind: EvidenceKind = EvidenceKind.STATIC_ANALYSIS
    terraform_hcl: str
    visible_gaps: list[str]
    estimated_monthly_usd_predicted: float
    paid_step_executed: bool = False


_PROVIDERS: dict[str, CloudProviderDescriptor] = {
    "aws": CloudProviderDescriptor(
        provider_id="aws",
        display_name="Amazon Web Services (AWS)",
        terraform_provider_source="hashicorp/aws",
        terraform_provider_version="~> 5.80",
        managed_k8s_service="EKS",
        object_storage_service="S3",
        local_emulation_supported=True,
        local_emulator_name="aws/aws-emulator + floci",
        known_gaps=["Simulated IAM/KMS boundaries are never valid security-test evidence."],
    ),
    "azure": CloudProviderDescriptor(
        provider_id="azure",
        display_name="Microsoft Azure",
        terraform_provider_source="hashicorp/azurerm",
        terraform_provider_version="~> 4.10",
        managed_k8s_service="AKS",
        object_storage_service="Blob Storage",
        local_emulation_supported=True,
        local_emulator_name="floci-az + azurite",
        known_gaps=[
            "ManagedHSM and multi-region Cosmos DB conflict resolution not emulated locally."
        ],
    ),
    "gcp": CloudProviderDescriptor(
        provider_id="gcp",
        display_name="Google Cloud Platform (GCP)",
        terraform_provider_source="hashicorp/google",
        terraform_provider_version="~> 6.10",
        managed_k8s_service="GKE",
        object_storage_service="Cloud Storage (GCS)",
        local_emulation_supported=True,
        local_emulator_name="floci-gcp",
        known_gaps=[
            "GKE Autopilot control-plane admission webhooks require live cluster or kind/k3d."
        ],
    ),
    "oci": CloudProviderDescriptor(
        provider_id="oci",
        display_name="Oracle Cloud Infrastructure (OCI)",
        terraform_provider_source="oracle/oci",
        terraform_provider_version="~> 6.20",
        managed_k8s_service="OKE",
        object_storage_service="Object Storage",
        local_emulation_supported=True,
        local_emulator_name="floci-oci",
        known_gaps=[
            "IAM Identity Domains federation & cross-region replication policies not emulated."
        ],
    ),
    "alibaba": CloudProviderDescriptor(
        provider_id="alibaba",
        display_name="Alibaba Cloud (Aliyun / ACK)",
        terraform_provider_source="aliyun/alicloud",
        terraform_provider_version="~> 1.236",
        managed_k8s_service="ACK (alicloud_cs_managed_kubernetes)",
        object_storage_service="OSS (alicloud_oss_bucket)",
        local_emulation_supported=False,
        local_emulator_name=None,
        known_gaps=[
            "GAP-ALICLOUD-01: No open-source local Alibaba Cloud API/ACK/OSS emulator exists "
            "in FaultLab's vendored stack; Kubernetes workloads must be tested locally via k3d/"
            "kind.",
            "GAP-ALICLOUD-02: RAM policy evaluation & KMS/ActionTrail semantics cannot be "
            "simulated locally — require isolated staging verification.",
            "GAP-ALICLOUD-03: Regional ECS/ACK spot pricing varies by region "
            "(me-east-1/eu-central-1/cn-*) and is reported as PREDICTED estimate only.",
        ],
    ),
}


def list_cloud_providers() -> list[CloudProviderDescriptor]:
    return list(_PROVIDERS.values())


def generate_cloud_provider_plan(req: CloudProviderPlanRequest) -> CloudProviderPlanResult:
    key = req.provider_id.strip().lower()
    if key not in _PROVIDERS:
        raise ValueError(
            f"Unknown cloud provider '{req.provider_id}'. Supported: {sorted(_PROVIDERS)}"
        )
    desc = _PROVIDERS[key]

    if key == "alibaba":
        hcl = f'''terraform {{
  required_version = ">= 1.7.0"
  required_providers {{
    alicloud = {{
      source  = "{desc.terraform_provider_source}"
      version = "{desc.terraform_provider_version}"
    }}
  }}
}}

provider "alicloud" {{
  region = "{req.region}"
}}

resource "alicloud_vpc" "faultlab" {{
  vpc_name   = "{req.cluster_name}-vpc"
  cidr_block = "10.20.0.0/16"
}}

resource "alicloud_vswitch" "faultlab" {{
  vpc_id     = alicloud_vpc.faultlab.id
  cidr_block = "10.20.1.0/24"
  zone_id    = "{req.region}a"
}}

resource "alicloud_cs_managed_kubernetes" "ack" {{
  name                 = "{req.cluster_name}"
  cluster_spec         = "ack.pro.small"
  version              = "{req.kubernetes_version}"
  vswitch_ids          = [alicloud_vswitch.faultlab.id]
  service_cidr         = "172.21.0.0/20"
  slb_internet_enabled = false
  deletion_protection  = true
}}

resource "alicloud_cs_kubernetes_node_pool" "workers" {{
  cluster_id     = alicloud_cs_managed_kubernetes.ack.id
  node_pool_name = "minimal-workers"
  vswitch_ids    = [alicloud_vswitch.faultlab.id]
  instance_types = ["{req.instance_type}"]
  desired_size   = {req.node_count}
  system_disk_encrypted = true
}}
'''
        est_usd = round(38.0 * req.node_count + 72.0, 2)
    else:
        hcl = f'''terraform {{
  required_version = ">= 1.7.0"
  required_providers {{
    cloud = {{
      source  = "{desc.terraform_provider_source}"
      version = "{desc.terraform_provider_version}"
    }}
  }}
}}
# Common Provider Interface Plan for {desc.display_name} ({desc.managed_k8s_service})
# Cluster: {req.cluster_name} | Region: {req.region} | Nodes: {req.node_count} ({req.instance_type})
'''
        est_usd = round(35.0 * req.node_count + 70.0, 2)

    return CloudProviderPlanResult(
        provider=desc,
        terraform_hcl=hcl,
        visible_gaps=list(desc.known_gaps),
        estimated_monthly_usd_predicted=est_usd,
        paid_step_executed=False,
    )
