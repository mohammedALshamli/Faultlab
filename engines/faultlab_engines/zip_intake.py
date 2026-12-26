"""Item 11: Secure ZIP Upload Intake alongside GitHub Intake.

Extracts uploaded ZIP archives with strict zip-slip path traversal protection,
file count and uncompressed byte caps, detects stack + Dockerfile/CI/Terraform,
and runs the shared FaultLab analysis & security pipeline.
"""

from __future__ import annotations

import base64
import io
import zipfile
from pathlib import PurePosixPath

from pydantic import BaseModel

from faultlab_engines.analysis import analyze_intake
from faultlab_engines.models import IntakeAnalysisResult, IntakeRequest

MAX_ZIP_FILES = 500
MAX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024  # 25 MB


class ZipIntakeRequest(BaseModel):
    filename: str
    zip_base64: str
    branch: str = "zip-upload"
    locale: str = "en"
    run_security: bool = True


def analyze_zip_intake(req: ZipIntakeRequest) -> IntakeAnalysisResult:
    try:
        raw_bytes = base64.b64decode(req.zip_base64, validate=True)
    except Exception as exc:
        raise ValueError(f"Invalid base64 ZIP payload: {exc}") from exc

    if len(raw_bytes) > MAX_UNCOMPRESSED_BYTES:
        raise ValueError("ZIP payload exceeds 25 MB intake cap.")

    try:
        zf = zipfile.ZipFile(io.BytesIO(raw_bytes))
    except zipfile.BadZipFile as exc:
        raise ValueError(f"Corrupt or invalid ZIP archive: {exc}") from exc

    extra_files: dict[str, str] = {}
    dockerfile_content: str | None = None
    ci_workflow_content: str | None = None
    terraform_content: str | None = None
    detected_files: list[str] = []
    total_uncompressed = 0

    with zf:
        infos = [info for info in zf.infolist() if not info.is_dir()]
        if len(infos) > MAX_ZIP_FILES:
            raise ValueError(f"ZIP contains {len(infos)} files (max {MAX_ZIP_FILES}).")

        for info in infos:
            norm = PurePosixPath(info.filename.replace("\\", "/"))
            if norm.is_absolute() or ".." in norm.parts:
                raise ValueError(f"Zip-slip path traversal blocked: {info.filename}")
            total_uncompressed += info.file_size
            if total_uncompressed > MAX_UNCOMPRESSED_BYTES:
                raise ValueError("ZIP uncompressed contents exceed 25 MB safety limit.")

            rel_path = norm.as_posix().lstrip("./")
            detected_files.append(rel_path)
            if info.file_size > 256 * 1024:
                continue
            try:
                text = zf.read(info).decode("utf-8", errors="ignore")
            except Exception:
                continue

            lower = rel_path.lower()
            name = norm.name.lower()
            if name == "dockerfile" and dockerfile_content is None:
                dockerfile_content = text
            elif (
                ".github/workflows/" in lower
                and lower.endswith((".yml", ".yaml"))
                and ci_workflow_content is None
            ):
                ci_workflow_content = text
            elif lower.endswith(".tf") and terraform_content is None:
                terraform_content = text
            else:
                extra_files[rel_path] = text

    intake_req = IntakeRequest(
        repo_url=f"zip://{req.filename.strip()}",
        branch=req.branch,
        clone_repo=False,
        dockerfile_content=dockerfile_content,
        ci_workflow_content=ci_workflow_content,
        terraform_content=terraform_content,
        extra_files=extra_files,
        run_security=req.run_security,
        locale=req.locale,
    )
    result = analyze_intake(intake_req)
    result.stack.source_mode = "zip_upload"
    result.stack.detected_files = sorted(set(result.stack.detected_files + detected_files))[:80]
    return result
