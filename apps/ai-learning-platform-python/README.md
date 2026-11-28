# AI Learning Platform Python services

Internal FastAPI scaffold for future retrieval, embeddings, and AI jobs. The root
`npm run dev` starts this service with the AI stack. No host Python installation is
required. It has no public host port and does not yet implement inference or RAG.

- `GET /health`: process liveness, independent of downstream services.
- `GET /ready`: concurrent Redis, LiteLLM-readiness, and Milvus health checks.
  Returns 503 if any configured dependency is unavailable. No model requests run.
- FastAPI OpenAPI routes are internal for future service development.

Lifespan management creates one shared `httpx.AsyncClient` (32 connections, eight
keepalive connections) and one Redis client (eight connections). Timeouts are
bounded; resources close on shutdown. The runtime uses one Uvicorn worker and a
64-request concurrency ceiling, runs as a non-root user, and has a read-only
filesystem except `/tmp`. Environment provides gateway credentials and Milvus URLs
for future feature routers; secrets are not copied into the image.

Dependencies are defined in `pyproject.toml` and locked in `uv.lock`. The Dockerfile
uses pinned uv tooling, a cached dependency stage, compiled bytecode, and separate
runtime/development/test targets. Source changes reload in root development mode.
When changing dependencies, run `uv lock --python 3.12` and rebuild through the root
command. `npm test` runs the Python health tests in a disposable test container.
