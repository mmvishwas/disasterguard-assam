import 'dotenv/config';
import http from 'http';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { app } from './src/server/app.ts';

const PORT = Number(process.env.PORT) || 3000;
const distPath = path.join(process.cwd(), 'dist');
const hasDist = fs.existsSync(path.join(distPath, 'index.html'));

// Automatically enable Vite development mode during local development (HMR enabled)
// Only serve production dist/ if explicitly in production mode or SERVE_DIST=true.
const isExplicitProduction = process.env.NODE_ENV === 'production' || process.env.SERVE_DIST === 'true';
const USE_VITE_DEV = !isExplicitProduction || (!hasDist);

async function startServer() {
  if (USE_VITE_DEV) {
    // Dev mode: Vite handles frontend with HMR
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    console.log('Running in Vite DEV mode (HMR enabled)');
  } else {
    // Production mode: serve pre-built dist/
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    // SPA fallback: only fallback HTML for client navigation paths (not API or assets/source files)
    app.get('*', (req, res) => {
      if (!req.path.startsWith('/api') && req.path !== '/health' && !req.path.startsWith('/src') && !path.extname(req.path)) {
        res.sendFile(path.join(distPath, 'index.html'));
      } else {
        res.status(404).json({ error: 'Not found', path: req.path });
      }
    });
    console.log('Running in PRODUCTION mode (serving dist/)');
  }

  const httpServer = http.createServer(app);

  httpServer.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`\n❌ Port ${PORT} is already in use.`);
      console.error(`   Stop the existing server (Ctrl+C) then run again.\n`);
      process.exitCode = 1;
      return;
    }
    console.error('DisasterGuard server error:', error);
    process.exitCode = 1;
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`\n✅ DisasterGuard running on → http://localhost:${PORT}\n`);
  });
}

startServer();
