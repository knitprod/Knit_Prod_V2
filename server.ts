import path from 'node:path';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { serverEnv } from './server/env.ts';
import { adminRouter } from './server/routes/admin.ts';
import { adminMasterRouter } from './server/routes/adminMaster.ts';
import { dbStatusRouter } from './server/routes/dbStatus.ts';
import { authRouter } from './server/routes/auth.ts';
import { dataRouter } from './server/routes/data.ts';
import { excelRouter } from './server/routes/excel.ts';
import { inventoryRouter } from './server/routes/inventory.ts';
import { knittingStatusRouter } from './server/routes/knittingStatus.ts';
import { productionLedgerRouter } from './server/routes/productionLedger.ts';
import { raihanRouter } from './server/routes/raihan.ts';
import { yarnAllocationsRouter } from './server/routes/yarnAllocations.ts';
import { csrfOriginGuard, isSameOriginAllowed } from './server/security.ts';

async function bootstrap() {
  const app = express();

  // Required behind Cloud Run / reverse proxies so Secure cookies & rate limits work properly
  app.set('trust proxy', 1);

  // Security headers (frameguard disabled to allow AI Studio iframe preview)
  app.use(
    helmet({
      frameguard: false,
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  // Brotli / Gzip HTTP compression for small egress
  app.use(compression());

  // Strict origin CORS (no wildcard '*' on authenticated endpoints)
  app.use(
    '/api',
    cors((req, callback) => {
      const origin = req.headers.origin;
      const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
      if (isSameOriginAllowed(origin, host)) {
        callback(null, { origin: origin || false, credentials: true });
      } else {
        callback(null, { origin: false, credentials: false });
      }
    })
  );

  app.use(cookieParser());
  // Dedicated larger body limit only for Excel import routes (prevents 413 on large workbooks)
  const importJsonParser = express.json({ limit: '25mb' });
  app.use('/api/knitting-status/running-orders/import', importJsonParser);
  app.use('/api/knitting-status/pmc/import', importJsonParser);
  app.use('/api/inventory/grey-fabric/import', importJsonParser);
  app.use('/api/inventory/grey-yarn/import', importJsonParser);
  app.use('/api/production-ledger/import', importJsonParser);
  app.use('/api/yarn-allocations/import', importJsonParser);
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', csrfOriginGuard);

  // Unified API route mounts
  app.use('/api', authRouter);
  app.use('/api', dataRouter);
  app.use('/api', productionLedgerRouter);
  app.use('/api', knittingStatusRouter);
  app.use('/api', inventoryRouter);
  app.use('/api', yarnAllocationsRouter);
  app.use('/api', excelRouter);
  app.use('/api', raihanRouter);
  app.use('/api', adminRouter);
  app.use('/api', adminMasterRouter);
  app.use('/api', dbStatusRouter);

  // Unknown API route handler
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler — never leak stack traces or credentials
  app.use(
    (
      err: Error & { type?: string; status?: number },
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({
          error: 'Upload payload is too large (max 25 MB). Try importing a smaller file or removing unused columns.',
        });
        return;
      }
      const message = err?.message?.includes('Only .xlsx')
        ? err.message
        : 'An unexpected server error occurred.';
      res.status(err?.message?.includes('Only .xlsx') ? 400 : 500).json({ error: message });
    }
  );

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
