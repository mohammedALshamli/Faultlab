# Decoupled Python Engines Service Image (QA, Security, Analysis & Bilingual RTL WeasyPrint Reports)
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    libcairo2 \
    libpango-1.0-0 \
    libpangoft2-1.0-0 \
    libharfbuzz0b \
    libgdk-pixbuf-2.0-0 \
    libffi8 \
    shared-mime-info \
    fonts-noto-core \
    git \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -r -u 10003 -m engines

WORKDIR /app
COPY engines/pyproject.toml ./
COPY engines/faultlab_engines ./faultlab_engines
COPY benchmarks ./benchmarks
RUN pip install --no-cache-dir .

USER engines
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD curl -fsS http://127.0.0.1:8000/health || exit 1
CMD ["uvicorn", "faultlab_engines.app:app", "--host", "0.0.0.0", "--port", "8000"]
