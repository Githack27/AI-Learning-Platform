# Container infrastructure

The root `scripts/platform.mjs` invokes Docker with argument arrays and absolute
paths, so the same npm commands work on Windows, macOS, and Linux without shell
scripts or globally installed task runners. Root `.env` is the container stack's
source of configuration; the API directory's `.env` is only for optional host runs.
The root npm package deliberately does not replace the existing per-app lockfiles.

## Architecture

```mermaid
flowchart LR
  subgraph SharedPostgres["ed-postgres: one PostgreSQL instance"]
    AppDB[(ai_learning_platform)]
    LLMDB[(litellm)]
  end
  Browser --> Web[React / Vite or Nginx]
  Web --> API[Fastify API]
  API --> AppDB
  API --> Redis[(Redis)]
  API -. future AI calls .-> Gateway[LiteLLM]
  API -. future workloads .-> Python[Python / FastAPI]
  Gateway --> LLMDB
  Gateway --> Redis
  Gateway --> Ollama[Ollama]
  Python --> Redis
  Python --> Gateway
  Python --> Milvus[(Milvus)]
  Milvus --> Etcd[(etcd)]
  Milvus --> MinIO[(MinIO)]
```

`ai` is a Compose profile containing the model/vector services and Python. Core
services are always enabled. The `tools` profile contains isolated test runners.
The frontend and account API do not depend on model availability, and health checks
do not make paid or local inference calls. Python readiness checks Redis, LiteLLM
readiness, and Milvus health using pooled clients and returns 503 on failure.

## Configuration files

| File                  | Responsibility                                                                          |
| --------------------- | --------------------------------------------------------------------------------------- |
| `compose.yaml`        | Core services, AI profile, persistent volumes, health ordering, resource limits, tests. |
| `compose.dev.yaml`    | Development image targets, narrow source mounts, source reloads.                        |
| `compose.gpu.yaml`    | Optional NVIDIA device reservations for Ollama.                                         |
| `compose.debug.yaml`  | Compatibility alias for the already-published API host port.                            |
| `litellm/config.yaml` | Local model aliases, Redis routing state, gateway DB pool and usage retention.          |
| `redis/redis.conf`    | Bounded memory, no eviction, AOF durability.                                            |
| `../.env.example`     | Documented root settings; private values are generated into ignored `.env`.             |

All images use release tags. AI images can be overridden with `OLLAMA_IMAGE`,
`MILVUS_IMAGE`, or `LITELLM_IMAGE` in `.env`. Upgrade these deliberately and validate
their databases/configuration; do not replace them with unreviewed floating tags.
For deployment reproducibility, pin registry digests after validating on the target
architecture. The standalone Milvus layout follows the
[upstream Compose configuration](https://github.com/milvus-io/milvus/blob/v3.0.6/deployments/docker/standalone/docker-compose.yml),
including its volume ownership initialization and native engine seccomp setting.

## Performance defaults

These are bounded local-development defaults, not throughput benchmark results.

The app and gateway share one PostgreSQL instance, avoiding a duplicate database
server and buffer pool. Their query pools remain separate (eight app connections,
five gateway connections). Model weights, vector indexes, context size, and traffic
determine the remaining footprint.

| Component         | Memory ceiling              | Main tuning                                                                                                  |
| ----------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Shared PostgreSQL | 1 GiB                       | 192 MiB shared buffers, 4 MiB work memory, 60 connections; separate app/LiteLLM databases.                   |
| API               | 512 MiB                     | 256 MiB JS heap, 8 DB connections, bounded Argon2 concurrency, shared Redis rate limits.                     |
| Redis             | 384 MiB                     | 128 MiB data limit leaves memory for allocator/AOF work; no eviction.                                        |
| LiteLLM           | 1536 MiB                    | One worker, 5 DB connections, Redis state, bounded retry and request timeout.                                |
| Ollama            | 4 GiB                       | One loaded model, one parallel request, 4096-token context, 32 queued requests, unload after 5 idle minutes. |
| Milvus            | 3 GiB                       | Two CPU cores, bounded Go runtime memory, standalone topology.                                               |
| etcd / MinIO      | 256 / 512 MiB               | Automatic etcd compaction, independent persistent storage.                                                   |
| Python            | 256 MiB                     | One async worker, 64 concurrent requests, 32 HTTP connections, 8 Redis connections.                          |
| Web               | 128 MiB built / 512 MiB dev | Nginx compressed assets and immutable hashed-asset caching in built mode.                                    |

Named volumes keep database, model, and vector I/O inside Docker's Linux filesystem
instead of slow Windows host mounts. Development mounts only source/config files;
Linux-built `node_modules` and `.venv` remain in image layers. BuildKit caches npm
and uv downloads, dependencies are lockfile-driven, and the API runtime excludes
dev dependencies. Python bytecode is compiled in its build stage. Logging rotates
at three 10 MiB files per long-running service. Startup engine concurrency defaults
to three to limit simultaneous image operations.

PostgreSQL fsync/WAL durability is retained. Redis uses AOF with `everysec` fsync;
it can lose approximately the most recent second of writes after a crash. No-eviction
protects state/rate-limit counters from silent eviction; a full Redis rejects writes
and needs capacity or retention adjustment. API rate limiting does not silently
fall back to a process-local counter if the configured Redis is down.

LiteLLM uses Redis for coordination/routing, with response caching disabled until
the product defines its cache scope and invalidation. The bundled model cost map
avoids an external pricing download during startup. Usage log retention is seven
days. Ollama model loading/inference remains the primary variable memory cost:
increase the memory ceiling for larger weights or context, or reduce context and
concurrency. `GOMEMLIMIT` covers Milvus's Go heap, not native vector allocations;
the container ceiling covers the whole process.

## Networking and persistence

Both databases use `postgres:5432`; other container URLs are `redis:6379`,
`litellm:4000`, `ollama:11434`, `milvus:19530`, `python:8000`, and `api:3000`.
Use service DNS names inside containers, never `localhost` for another service.
The single project network keeps service discovery simple. Host-facing ports use
`127.0.0.1` in the 38000–39999 range; see the root README for the complete mapping.
All container ports remain unchanged. For example, `38432:5432` maps the host's
shared database port to PostgreSQL's default port. Browser API requests still go
through the web container; direct API access uses host port 38001.
Containers use fixed `ed-<service>` names. A second copy of the stack on the same
Docker daemon needs another naming scheme because fixed names are daemon-wide.
API container environment includes gateway, Python, and Milvus addresses for future
feature clients. The web container proxies `/api` without revealing server keys.

| Named volume    | Content                                                         |
| --------------- | --------------------------------------------------------------- |
| `postgres_data` | Both app and LiteLLM databases; existing volume name preserved. |
| `redis_data`    | Redis AOF/state.                                                |
| `ollama_data`   | Model downloads and Ollama runtime data.                        |
| `milvus_data`   | Vector runtime and local data.                                  |
| `etcd_data`     | Vector metadata.                                                |
| `minio_data`    | Vector object storage.                                          |

Root stop/down commands never pass `--volumes`. Do not delete volumes to fix a
password mismatch. Changing `.env` credentials does not alter credentials already
stored in a PostgreSQL volume. For passwords containing URL-reserved characters,
use URL-safe generated values here or explicitly encode their URI representation
when adapting the connection configuration.

The `database-init` job provisions a separate `litellm` login and owned database in
the shared instance, including for existing volumes. It preserves existing tables,
applies the saved password, and denies the LiteLLM role superuser, role creation,
database creation, replication, and app-database connection privileges. The gateway
waits for this job before starting; app migrations follow it as well. The job is
removed after startup with the other completed helpers.

During consolidation, the old LiteLLM database was dumped, restored as its own
role, and verified using table row counts and content fingerprints before switching
the gateway connection. The old `ai-learning-platform_litellm_postgres_data` volume
is retained as an offline rollback copy, outside the active Compose configuration.
Private app/LiteLLM dumps and verification records are in ignored
`infrastructure/backups/`. They must not be included in source control or images.

## Operations

`npm run dev` is detached and returns only when services are healthy. The migration
container exits successfully before API startup. Routine startup uses `init`
(migrate + seed), including the reviewed Indian board catalog. `npm run db:setup`
and `npm run db:sync-boards` load the same local catalog without external requests.
The board data migration retires invalid imports while preserving profile references.

`npm test` creates a dedicated `ai_learning_platform_test` database when missing,
runs account tests there, and removes disposable test containers. It does not
truncate the app database. Unit tests exercise Python dependency failures without
calling real inference. Test dependencies are build targets, not runtime packages.

Tests use explicit `ed-*-test` names and `--rm`. A finally block removes stopped
test/helper containers and unused test images even after a test fails. Successful
startup also removes completed migration/volume initialization containers. Use
`npm run cleanup` for a manual project-only cleanup; it never prunes volumes,
other projects' containers/images, running services, or build caches.

Backend logs follow `timestamp: [Process name]: <log>` with ISO UTC timestamps.
Pino formats API/migration entries in a worker, rounds durations, and retains
structured request/error context while omitting sensitive values. Python uses a
matching UTC formatter. `npm run logs` disables Docker's extra prefix and color.

If a startup fails, inspect `npm run status` and `npm run logs -- <service>`. Failed
builds can be retried with `npm run dev`; credentials and volumes are reused.
Model-not-found errors require `npm run models:pull -- <model>` rather than a full
rebuild. Use `npm run down` before switching a full stack to `dev:core` to release
the AI resources. On Windows, if Vite does not observe edits, set
`VITE_USE_POLLING=true`; polling is off by default to avoid idle CPU work.

To add another Python service, reuse the Python Dockerfile/lockfile pattern, create
a service with its own health check and memory ceiling, and share only the explicit
DB/Redis/model clients it needs. Heavy model SDKs, document parsing libraries, and
background workers are intentionally absent from the initial scaffold.
