# AI Learning Platform API

Fastify + [Drizzle ORM](https://orm.drizzle.team/docs/overview) + PostgreSQL.
Requires Node.js 22.12+ (24 LTS recommended).

## Development

The recommended workflow is **`npm run dev` from the repository root**. It builds
and runs this API in Docker with source reload, initializes PostgreSQL, and connects
shared Redis rate limits. `npm run dev:core` omits the AI services. Root `npm test`
runs the API tests in an isolated container/database. See the
[root README](../../README.md). The steps below are optional host-only development.

1. Start PostgreSQL using the Compose command in the [root README](../../README.md).
2. Run `npm install` here and copy `.env.example` to `.env`.
3. Run `npm run db:setup`, then `npm run dev`.

Default address: `http://127.0.0.1:3000`. The webapp uses Vite's `/api` proxy.
`APP_ORIGIN` must match the browser origin, normally `http://127.0.0.1:38000`.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Watch and restart the API. |
| `npm start` | Run without the file watcher. |
| `npm run db:setup` | Migrate, seed, and attempt a Wikidata board sync. |
| `npm run db:generate` | Generate SQL after editing `src/db/schema.js`. |
| `npm run db:migrate` | Apply committed migrations. |
| `npm run db:seed` | Seed missing catalog entries without consuming IDs on existing rows. |
| `npm run db:sync-boards` | Update Indian board records from Wikidata. |
| `npm test` | Run database-backed integration tests using `TEST_DATABASE_URL`. |

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Process health. |
| GET | `/api/ready` | Database readiness. |
| GET | `/api/hello` | Original sample greeting. |
| GET | `/api/onboarding/options` | Active lookup lists. |
| GET | `/api/onboarding/fields?degree_type_id=1` | Courses belonging to a degree level. |
| GET | `/api/onboarding/job-roles?industry_id=1` | Roles belonging to an industry. |
| GET | `/api/onboarding/institutions?q=school&type=SCHOOL` | Up to 20 matching Indian institutions; `COLLEGE` is also accepted. |
| POST | `/api/auth/register` | Create the complete account atomically and issue a session. |
| POST | `/api/auth/login` | Sign in using email or username. |
| GET | `/api/auth/me` | Authenticated account, learner category, preferences, goals, and subjects. |
| POST | `/api/auth/logout` | Revoke the current session and clear its cookie. |

POST requests use JSON and require `X-CSRF-Protection: 1`. Browser requests must
have the configured origin; cross-site requests are rejected. No CORS plugin is
needed because the webapp and API share a browser origin through the proxy.

Registration accepts `{ account, profile, preferences }`. The profile contains a
`learner_type_code` and only that category's `details`. The server validates active
lookup IDs, degree/course pairing, industry/role pairing, years, and subject ratings.
Empty optional numbers are represented by `null`. Confirmation passwords are a
client check and are never sent. Unknown account fields, verification flags, and
timestamps are rejected.

Preferences use `timezone: "Asia/Kolkata"`, optional `preferred_language_id`, a
supported `date_format`, `goal_ids`, and `subjects` entries with `subject_id` and
`interest_level` (1–5). See `src/validation.js` for the complete request contract.

## Storage and resource use

The schema preserves the supplied entities, adding the missing Professional
learner category, `degree_fields`, language foreign key, and session table.
Board records also retain Wikidata IDs, short names, and sync timestamps. Board
names allow 200 characters so upstream names need not be truncated to 120.
Database triggers maintain `updated_at`; CITEXT enforces case-insensitive account
uniqueness. Composite foreign keys enforce valid college/graduate course pairings.

Drizzle uses PostgreSQL queries without a separate ORM engine. The runtime pool
defaults to eight connections (`API_DB_POOL_SIZE`), with idle connections released
after 20 seconds.
Public lookup lists are cached for one minute, and simultaneous catalog requests
share the same load. Password work runs outside database transactions and is capped
at two concurrent Argon2id operations, each using 19 MiB of hashing memory, two
iterations, and one lane. This is an implementation choice; no comparative ORM
performance benchmark is claimed.

Only SHA-256 digests of random 256-bit session tokens are stored. Cookies are
HttpOnly and SameSite=Lax, plus Secure in production unless explicitly configured
for local HTTP with `COOKIE_SECURE=false`. A registration session lasts
seven days; sign-in lasts one day with a browser-session cookie, or 30 days when
remember-me is selected. Logout revokes the database session. Expired session rows
are pruned when sessions are created. Run the API behind HTTPS with `NODE_ENV=production`
and the matching `APP_ORIGIN` with `COOKIE_SECURE=true` for deployment. Containers
use the shared Redis rate-limit store. An optional host run without `REDIS_URL`
uses the original in-process store. The container proxy replaces forwarding headers
and the API trusts exactly that immediate proxy hop for client IP rate limits.

Email and SMS verification and password recovery delivery are not configured.
The corresponding verification flags remain false. User-added institutions remain
unverified. Wikidata failures never delete existing board records.

## Tests

Root `npm test` prepares a separate `ai_learning_platform_test` database and runs
the tests in Docker. For a host run, create that database, set `TEST_DATABASE_URL`
(included in `.env.example`), and run `npm test` here.
Tests refuse a database name that does not end in `_test`. They cover all learner
categories, lookup filtering, password hashing, duplicate accounts, session cookies,
expiry/revocation, disabled accounts, validation, CSRF, rate limits, rollback, and
Wikidata failure/deduplication. Test accounts are cleaned up afterward.
