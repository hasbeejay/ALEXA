"""ALEXA FastAPI application entry point."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import auth, chat, documents, knowledge, routes
from .bootstrap import bootstrap_application
from .config import settings
from .database import init_db
from .embeddings import embedding_status
from .llm import provider_status
from .rag import vector_store_name

logging.basicConfig(
    level=logging.INFO if not settings.debug else logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger("alexa")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.ensure_directories()
    init_db()
    await run_in_threadpool(bootstrap_application)
    llm_state = provider_status()
    logger.info("ALEXA %s starting in %s mode", settings.app_version, settings.environment)
    logger.info("Database: %s", "SQLite" if settings.is_sqlite else "PostgreSQL")
    logger.info("AI: %s", llm_state["message"])
    logger.info("Embeddings: %s | Vector store: %s", embedding_status()["provider"], vector_store_name())
    yield
    logger.info("ALEXA shutting down")


def create_app() -> FastAPI:
    app = FastAPI(
        title="ALEXA API",
        version=settings.app_version,
        description=(
            "Air University Learning & EXploration Assistant. "
            "Chat, document library, knowledge ingestion and the RAG foundation. "
            "Runs in an honest development mode when no LLM provider is configured."
        ),
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Content-Disposition"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        return response

    prefix = settings.api_prefix
    app.include_router(auth.router, prefix=prefix)
    app.include_router(chat.router, prefix=prefix)
    app.include_router(documents.router, prefix=prefix)
    app.include_router(knowledge.router, prefix=prefix)
    app.include_router(routes.router, prefix=prefix)

    @app.get("/api", include_in_schema=False)
    def api_index():
        return {
            "name": settings.app_name,
            "version": settings.app_version,
            "docs": "/docs",
            "health": "/api/health",
        }

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        if isinstance(exc, HTTPException):
            return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected server error occurred. Please try again."},
        )

    # Optional single-origin production serving of the built SPA.
    dist = settings.frontend_dist
    if dist.is_dir() and (dist / "index.html").is_file():
        assets = dist / "assets"
        if assets.is_dir():
            app.mount("/assets", StaticFiles(directory=assets), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        def serve_spa(full_path: str):
            if full_path.startswith(("api/", "docs", "openapi.json", "redoc")):
                raise HTTPException(status_code=404, detail="Not found.")
            candidate = (dist / full_path).resolve()
            if full_path and candidate.is_file() and dist.resolve() in candidate.parents:
                return FileResponse(candidate)
            return FileResponse(dist / "index.html")

        logger.info("Serving built frontend from %s", dist)

    return app


app = create_app()
