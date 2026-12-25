"""Bilingual EN/AR report engine scaffold (WeasyPrint RTL/LTR PDF generation)."""

from faultlab_engines.models import EngineJobRequest, Finding


def render_bilingual_html(title_en: str, title_ar: str, locale: str) -> str:
    is_ar = locale.lower().startswith("ar")
    direction = "rtl" if is_ar else "ltr"
    lang = "ar" if is_ar else "en"
    heading = title_ar if is_ar else title_en
    return (
        f'<!DOCTYPE html><html lang="{lang}" dir="{direction}">'
        f"<head><meta charset=\"utf-8\" /><title>{heading}</title></head>"
        f"<body><h1>{heading}</h1><p><bdi dir=\"ltr\">FaultLab Evidence Contract v0.1.0</bdi></p>"
        "</body></html>"
    )


def run_reports_scaffold(req: EngineJobRequest) -> list[Finding]:
    _ = render_bilingual_html(
        "FaultLab Assurance Report",
        "تقرير ضمان FaultLab",
        req.locale,
    )
    return []
