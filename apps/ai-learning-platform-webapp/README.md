# AI Learning Platform Webapp

React application built with Vite, using JavaScript, React Fast Refresh, and Oxlint.

## Getting started

From the repository root:

```sh
cd apps/ai-learning-platform-webapp
npm install
npm run dev
```

Use Node.js 22.12+ or 24 LTS. Open the local URL printed by Vite.

Start the backend in a separate terminal using the instructions in
[`../ai-learning-platform-api/README.md`](../ai-learning-platform-api/README.md).
The page fetches a sample greeting from `/api/hello`, shows loading and connection
errors, and provides a button to retry the request.

Vite's [development proxy](https://vite.dev/config/server-options#server-proxy)
forwards `/api` requests to `http://127.0.0.1:3000`, so local requests use the same
origin without a CORS plugin. Vite preview also inherits this proxy. For production,
configure your web server or reverse proxy to route `/api` to the Fastify backend.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server with hot module replacement. |
| `npm run build` | Build the application for production in `dist/`. |
| `npm run lint` | Run Oxlint checks. |
| `npm run preview` | Serve the production build locally after building. |

## Project structure

- `src/App.jsx`: starter application component.
- `src/main.jsx`: React entry point.
- `src/App.css` and `src/index.css`: component and global styles.
- `public/`: static assets served without transformation.
- `vite.config.js`: Vite configuration with the React plugin.

Scaffolded with the [official Vite React template](https://vite.dev/guide/).
