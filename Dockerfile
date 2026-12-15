# Build the frontend
FROM node:20-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Runtime image: FastAPI serves the API and the built SPA on one origin.
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    ENVIRONMENT=production \
    DEBUG=false

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY backend/requirements.txt backend/requirements-ai.txt ./
ARG INSTALL_AI=false
RUN pip install --no-cache-dir -r requirements.txt \
    && if [ "$INSTALL_AI" = "true" ]; then pip install --no-cache-dir -r requirements-ai.txt; fi

COPY backend/ ./backend/
COPY --from=frontend-build /app/frontend/dist ./frontend/dist
# Bundled source workbook so AUTO_IMPORT_CORPUS works in a fresh container.
COPY AU_Islamabad_Complete_Guide.xlsx ./corpus/AU_Islamabad_Complete_Guide.xlsx

# Storage holds SQLite (if used), uploads, extracted text and vector data.
RUN mkdir -p /app/storage/documents /app/storage/knowledge /app/storage/processed /app/storage/vector_store \
    && useradd --create-home --uid 10001 alexa \
    && chown -R alexa:alexa /app
USER alexa

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=240s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8000/api/health || exit 1

CMD ["uvicorn", "app.main:app", "--app-dir", "backend", "--host", "0.0.0.0", "--port", "8000"]
