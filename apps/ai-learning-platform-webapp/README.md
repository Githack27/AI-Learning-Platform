# AI Learning Platform Webapp

React + Vite registration and sign-in experience with a responsive layout.
Requires Node.js 22.12+ (24 LTS recommended).

## Development

Use **`npm run dev` at the repository root** to run the complete containerized
platform, or `npm run dev:core` for the account/UI services. Source reloads inside
the Vite container; its dependencies stay in Linux image layers. Root `npm start`
serves built assets through Nginx with the API on the same origin. Root `npm test`
runs frontend, API, and Python tests in containers. The steps below are optional
host-only development.

Start the [API and PostgreSQL](../ai-learning-platform-api/README.md), then run:

```sh
npm install
npm run dev -- --port 38000
```

Open `http://127.0.0.1:38000`. A host-only Vite run forwards `/api` to the host-run API
at `http://127.0.0.1:3000`; the containerized Vite targets `api:3000` instead.
The host port must match the API's configured allowed origin. If changing it,
update `APP_ORIGIN` in the API environment. For a deployed build, configure the
hosting reverse proxy to route `/api` to Fastify on the same origin.

## Experience

- **Account details:** name, unique username, email, optional Indian mobile, password,
  and password confirmation.
- **Learner profile:** school, college, graduate, professional, or independent.
  Only the selected category's details are submitted. Course choices are fetched
  for the selected degree; changing the degree clears a stale course. Roles are
  filtered by industry. Institution search supports entering an unlisted name.
- **Other preferences:** language, date format, IST, goals, subjects, and a 1–5
  interest rating for each selected subject.
- **Sign-in:** email or username, optional 30-day session, session restoration,
  profile summary, and sign-out.

Back navigation preserves form entries in component memory. Passwords and session
tokens are not written to localStorage or sessionStorage. Server validation errors
return to the relevant registration step. Optional schema fields can be left empty;
server-owned IDs, flags, and timestamps do not appear as editable fields.

| Command           | Purpose                                                              |
| ----------------- | -------------------------------------------------------------------- |
| `npm run dev`     | Development server with hot module replacement.                      |
| `npm run build`   | Production assets in `dist/`.                                        |
| `npm run preview` | Local production-build preview; Vite inherits the development proxy. |
| `npm test`        | Registration and sign-in interaction tests using Vitest and jsdom.   |
| `npm run lint`    | Oxlint checks.                                                       |

`src/App.jsx` coordinates the flow; `src/components/` contains the field and step
components; `src/api.js` handles same-origin JSON requests and errors. The design
uses a native SVG illustration, system-font fallbacks, and optional Google Fonts.
