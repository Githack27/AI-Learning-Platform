# AI Learning Platform

React + Fastify + PostgreSQL, with Milvus, LiteLLM, Ollama, Redis, and an internal
Python service scaffold. Requires Node.js 22.12+ (24 LTS recommended) and Docker
Desktop / Docker Engine with Compose 2.24+. Host Python and PostgreSQL are optional.

## Start the platform

```sh
npm run dev
```

The command configures the ignored root `.env` on first use, preserves saved
credentials, builds images, initializes the app database, and waits for healthy
services. React, API, and Python source changes reload inside their containers.
Dependency/Dockerfile changes require another `npm run dev`; installs happen in
cached image build stages.

- Webapp: **http://127.0.0.1:38000**
- API readiness: **http://127.0.0.1:38001/api/ready**
- LiteLLM UI: **http://127.0.0.1:38400/ui**

LiteLLM login uses `LITELLM_UI_USERNAME` and `LITELLM_UI_PASSWORD` in root `.env`.
Allow roughly 12–16 GiB of Docker memory for the full stack and a small loaded
model. For UI/accounts without AI infrastructure, use `npm run dev:core`. To
switch an already-running full stack to core, use `npm run down` first.

## Root commands

| Command                              | Action                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------- |
| `npm run setup`                      | Configure `.env` without rotating secrets; validate Compose.                    |
| `npm run dev`                        | Full stack with source reload.                                                  |
| `npm run dev:core`                   | App PostgreSQL, Redis, initialization, API, and webapp.                         |
| `npm start`                          | Full stack with built web assets served by Nginx.                               |
| `npm run start:core`                 | Core services with built web assets.                                            |
| `npm run stop`                       | Stop services; preserve containers and volumes.                                 |
| `npm run down`                       | Remove project containers/network; preserve volumes.                            |
| `npm run cleanup`                    | Remove completed project helpers/tests and unused test/dangling project images. |
| `npm run status`                     | Show project container health.                                                  |
| `npm run logs -- api`                | Follow a service's logs without Docker's extra prefix.                          |
| `npm run build`                      | Build application images using dependency caches.                               |
| `npm run check`                      | Validate base, development, GPU, compatibility, and test configurations.        |
| `npm test`                           | Run root, frontend, API, and Python tests; clean up test artifacts.             |
| `npm run db:setup`                   | Migrate, seed, and attempt the Indian education-board sync.                     |
| `npm run db:sync-boards`             | Reload the reviewed Indian education board catalog.                                                      |
| `npm run models:pull -- llama3.2:3b` | Download a model into Ollama's persistent volume.                               |

Use `npm run dev -- --gpu` or `npm start -- --gpu` with a working NVIDIA Docker
runtime to attach GPUs to Ollama. CPU inference is the default. Increase
`OLLAMA_MEMORY_LIMIT` for larger models. The API is always exposed on its configured
host port; the older `--debug` flag remains a compatibility alias.

## Ports and container names

All host bindings use `127.0.0.1` and the **38000–39999** range. Internal service
ports and Docker DNS addresses remain unchanged.

| Container     | Host port     | Container port |
| ------------- | ------------- | -------------- |
| `ed-webapp`   | 38000         | 8080           |
| `ed-api`      | 38001         | 3000           |
| `ed-python`   | 38002         | 8000           |
| `ed-postgres` | 38432         | 5432           |
| `ed-redis`    | 38379         | 6379           |
| `ed-litellm`  | 38400         | 4000           |
| `ed-ollama`   | 38434         | 11434          |
| `ed-milvus`   | 39530 / 39091 | 19530 / 9091   |
| `ed-etcd`     | 38279         | 2379           |
| `ed-minio`    | 38900 / 38901 | 9000 / 9001    |

`ed-postgres` hosts two separate databases: `ai_learning_platform` for the app and
`litellm` for the gateway. Both use `127.0.0.1:38432` (inside Docker, `postgres:5432`).
Select the database name and matching user in your database client. LiteLLM uses
the `litellm` role and `LITELLM_DB_PASSWORD`; it cannot connect to the app database.
There is no separate LiteLLM PostgreSQL container or host port.

The root `.env` configures host ports, credentials, image overrides, and resource
limits. Root commands reject duplicate host ports or ports outside the requested
range. Keep `APP_ORIGIN` aligned with the web host URL. When it is loopback,
`localhost`, `127.0.0.1` and `[::1]` are accepted on the same protocol and port.
Other domains and ports are not added automatically. Local HTTP uses
`COOKIE_SECURE=false`; an HTTPS deployment should use `COOKIE_SECURE=true` and its
actual HTTPS origin. Explicit IPv4 URLs avoid an unrelated IPv6 host dev server.

## Cleanup and logs

Successful startup removes completed `ed-db-init`, `ed-migrate`, and `ed-milvus-init` helpers.
Tests use predictable `ed-api-test`, `ed-webapp-test`, and `ed-python-test` container
names and remove them after running. `npm run cleanup` additionally removes unused
test images and dangling images labelled as this project. Running services,
unrelated projects, persistent volumes, and build caches are preserved.

API, migration, and Python logs use UTC timestamps and this format:

```text
2026-11-28T09:30:00.000Z: [ed-api]: INFO request completed {"reqId":"req-1","res":{"statusCode":200},"responseTime":1.25}
```

Use `npm run logs -- api` or `npm run logs -- python`. API formatting runs in a
worker thread and keeps request IDs, severity, status, and timings. Request bodies,
passwords, tokens, and database-bound values are excluded. Multiline messages are
escaped into a single entry. `LOG_LEVEL` controls API verbosity.

## Models and Python workloads

Models are not downloaded or preloaded automatically. After starting the platform:

```sh
npm run models:pull -- llama3.2:3b
npm run models:pull -- nomic-embed-text
```

LiteLLM aliases are `local-chat` and `local-embedding`. Gateway requests require
`Authorization: Bearer <LITELLM_MASTER_KEY>` or a virtual key created in its UI.
Server keys never enter browser bundles. Pull the matching Ollama model when
changing model settings, then restart the gateway. Keep `LITELLM_SALT_KEY` stable
after storing encrypted provider credentials.

The Python service supplies health/readiness checks and bounded reusable clients.
Inference, RAG endpoints, embedding jobs, and vector collection schemas are future
product features. Health checks do not run inference requests.

## Existing account feature and data

The responsive sign-in and three-step registration flow remains:
**Account details → Learner profile → Other preferences**. It supports five learner
types, 394 degree-linked course options, institutions, languages, goals, and subject
ratings. Drizzle transactions, password hashing, server sessions, and database
constraints enforce the account contract. Email/SMS delivery remains unconfigured.

The existing `ai-learning-platform_postgres_data` volume now stores both databases.
The database initialization job provisions the separate LiteLLM role/database on
new and existing volumes before app migrations or gateway startup. Stop/down and
cleanup never delete data volumes. Startup seeds are repeatable and do not depend
on external board requests. The board command reconciles a reviewed local India catalog;
invalid historical imports are retired without deleting profile references.
Changing `.env` database passwords does not change existing database credentials.
Use matching app credentials if you previously customized them.

The earlier separate LiteLLM database was copied and verified before its container
was removed. Its original volume is retained only as a rollback copy; it is no
longer mounted by any service. Private pre-migration dumps and verification records
are under the ignored `infrastructure/backups/` directory.

See the [infrastructure guide](infrastructure/README.md),
[API guide](apps/ai-learning-platform-api/README.md),
[webapp guide](apps/ai-learning-platform-webapp/README.md), and
[Python guide](apps/ai-learning-platform-python/README.md).
