import path from 'node:path';
import express from 'express';
import { createApiApp } from './server/app.ts';
import { serverEnv } from './server/env.ts';

async function bootstrap() {
  const app = createApiApp();

  if (!serverEnv.isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '7d' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(serverEnv.port, '0.0.0.0', () => {
    // Minimal startup confirmation with zero secrets logged
    console.log(`Epyllion Knitex ERP V2 listening on port ${serverEnv.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
