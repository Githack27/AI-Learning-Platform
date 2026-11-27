# AI-Learning-Platform

## Local development

Requires Node.js 22.12+ or 24 LTS. Run these commands in two separate terminals
from the repository root.

Backend:

```sh
cd apps/ai-learning-platform-api
npm install
npm run dev
```

Webapp:

```sh
cd apps/ai-learning-platform-webapp
npm install
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`). The webapp displays
a greeting fetched from Fastify through the `/api` proxy. The backend defaults to
`http://127.0.0.1:3000` and exposes `GET /api/hello` and `GET /api/health`.

Both apps use the repository's root `.gitignore`.
