import { createApiApp } from './app.ts';

// Vercel serverless entrypoint (bundled to api/index.mjs via `npm run build:api`)
const app = createApiApp();

export default app;
