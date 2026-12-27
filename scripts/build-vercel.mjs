import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const outDir = path.join(root, '.vercel', 'output');
const staticDir = path.join(outDir, 'static');
const funcDir = path.join(outDir, 'functions', 'api', 'index.func');

console.log('[vercel-build] 1/4 Building Vite frontend...');
execFileSync('npx', ['vite', 'build'], { stdio: 'inherit' });

if (!fs.existsSync(distDir)) {
  throw new Error('Vite build did not produce dist/ directory.');
}

console.log('[vercel-build] 2/4 Preparing .vercel/output structure...');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(staticDir, { recursive: true });
fs.mkdirSync(funcDir, { recursive: true });

// Copy compiled SPA assets into .vercel/output/static
fs.cpSync(distDir, staticDir, { recursive: true });

console.log('[vercel-build] 3/4 Bundling self-contained Express serverless function...');
execFileSync(
  'npx',
  [
    'esbuild',
    'server/vercelEntry.ts',
    '--bundle',
    '--platform=node',
    '--format=esm',
    '--target=node20',
    '--banner:js=import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);',
    `--outfile=${path.join(funcDir, 'index.mjs')}`,
  ],
  { stdio: 'inherit' }
);

// Include SQL setup script so /api/admin/sql-script works on Vercel
const supabaseDir = path.join(root, 'supabase');
if (fs.existsSync(supabaseDir)) {
  fs.cpSync(supabaseDir, path.join(funcDir, 'supabase'), { recursive: true });
}

// Mark function directory as ESM
fs.writeFileSync(
  path.join(funcDir, 'package.json'),
  JSON.stringify({ type: 'module' }, null, 2) + '\n'
);

// Serverless runtime descriptor
fs.writeFileSync(
  path.join(funcDir, '.vc-config.json'),
  JSON.stringify(
    {
      runtime: 'nodejs22.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: true,
    },
    null,
    2
  ) + '\n'
);

console.log('[vercel-build] 4/4 Writing .vercel/output/config.json routing rules...');
fs.writeFileSync(
  path.join(outDir, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/api(?:/.*)?$', dest: '/api/index' },
        { handle: 'filesystem' },
        { src: '^/(.*)$', dest: '/index.html' },
      ],
    },
    null,
    2
  ) + '\n'
);

console.log('[vercel-build] Done — .vercel/output ready.');
