# syntax=docker/dockerfile:1.7
# HaritVahan: India-adjusted battery-pack and powertrain LCA workbench.
# Stage 1 builds and tests the React workbench; stage 2 is the Python runtime that serves the API and the built UI.

FROM node:22-slim AS web
WORKDIR /src/apps/web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/web/ ./
RUN npm run typecheck && npm test && npm run build

FROM python:3.13-slim AS runtime
ARG VERSION=1.0.0
LABEL org.opencontainers.image.title="HaritVahan" \
      org.opencontainers.image.description="India-adjusted, auditable cradle-to-gate LCA workbench for EV battery packs and electric powertrains" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.source="https://github.com/chinmay-yo/HaritVahan" \
      org.opencontainers.image.vendor="Team HaritVahan, IIIT Nagpur"
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HV_DB_PATH=/data/haritvahan.sqlite3 \
    HV_WEB_DIST=/app/apps/web/dist \
    PORT=8000
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY lca_core/ lca_core/
COPY services/ services/
COPY data/ data/
COPY packages/ packages/
COPY scripts/ scripts/
COPY docs/ docs/
COPY README.md implementation.md agents.md features.md ./
COPY --from=web /src/apps/web/dist apps/web/dist
RUN useradd --create-home --uid 10001 haritvahan && mkdir -p /data && chown haritvahan:haritvahan /data
USER haritvahan
# /data holds the SQLite database. Mount a volume there to keep it (docker run -v, compose, or the host's own
# volumes such as Railway Volumes); there is no VOLUME instruction because some hosts, Railway among them, reject it.
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import os,sys,urllib.request; sys.exit(0 if urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"8000\")}/api/v1/health', timeout=4).status == 200 else 1)"
CMD ["sh", "-c", "exec uvicorn services.api.app:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*'"]
