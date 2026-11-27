# AI Learning Platform API

Sample JavaScript backend using [Fastify](https://fastify.dev/docs/latest/Guides/Getting-Started/).
Requires Node.js 22.12+ or 24 LTS.

From the repository root:

```sh
cd apps/ai-learning-platform-api
npm install
npm run dev
```

The API listens at `http://127.0.0.1:3000`. Use `npm start` to run without watching files.
Optionally copy `.env.example` to `.env` to change `HOST` or `PORT`.

| Endpoint | Sample response |
| --- | --- |
| `GET /api/health` | `{ "status": "ok" }` |
| `GET /api/hello` | `{ "message": "Hello from the AI Learning Platform API!" }` |

The webapp calls `/api/hello` through Vite's local proxy. If you change the API port,
update the proxy target in `../ai-learning-platform-webapp/vite.config.js` as well.
