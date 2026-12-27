import { createApiApp } from './app.ts';

// Vercel serverless entrypoint (bundled to api/index.js via `npm run build:api`)
const app = createApiApp();

export default app;
