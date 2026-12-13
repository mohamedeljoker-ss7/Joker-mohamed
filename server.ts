import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import https from 'https';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { loadFirestoreConfig, mountApiRoutes } from './server/apiRouter.ts';

dotenv.config();

const PORT = 3000;

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const firestoreCfg = loadFirestoreConfig();

  // Same-origin Firebase transport relay (Firestore + Auth REST; preserves client Auth tokens & rules)
  app.use((req, res, next) => {
    const urlPath = req.path || '';
    const isWebChannel =
      urlPath === '/google.firestore.v1.Firestore/Listen/channel' ||
      urlPath === '/google.firestore.v1.Firestore/Write/channel' ||
      urlPath.startsWith('/google.firestore.v1.Firestore/');
    const isRestV1 =
      Boolean(firestoreCfg.projectId && firestoreCfg.firestoreDatabaseId) &&
      firestoreCfg.projectId !== 'remixed-project-id' &&
      urlPath.startsWith(
        `/v1/projects/${firestoreCfg.projectId}/databases/${firestoreCfg.firestoreDatabaseId}`
      );
    const isIdentityToolkit = urlPath.startsWith('/__firebase_auth/identitytoolkit/');
    const isSecureToken = urlPath.startsWith('/__firebase_auth/securetoken/');

    if (!isWebChannel && !isRestV1 && !isIdentityToolkit && !isSecureToken) {
      next();
      return;
    }

    if (req.method === 'OPTIONS') {
      const origin = String(req.headers.origin || '*');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', String(req.headers['access-control-request-headers'] || '*'));
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.status(204).end();
      return;
    }

    let upstreamHost = 'firestore.googleapis.com';
    let upstreamPath = req.originalUrl;
    if (isIdentityToolkit) {
      upstreamHost = 'identitytoolkit.googleapis.com';
      upstreamPath = req.originalUrl.replace(/^\/__firebase_auth\/identitytoolkit/, '');
    } else if (isSecureToken) {
      upstreamHost = 'securetoken.googleapis.com';
      upstreamPath = req.originalUrl.replace(/^\/__firebase_auth\/securetoken/, '');
    }

    const forwardHeaders: Record<string, string | string[]> = {
      host: upstreamHost,
      'accept-encoding': 'identity',
    };
    const allowedReqHeaders = [
      'accept',
      'authorization',
      'content-length',
      'content-type',
      'google-cloud-resource-prefix',
      'x-client-version',
      'x-firebase-appcheck',
      'x-firebase-client',
      'x-firebase-gmpid',
      'x-firebase-locale',
      'x-goog-api-client',
      'x-goog-api-key',
      'x-goog-request-params',
      'x-http-session-id',
    ];
    for (const key of allowedReqHeaders) {
      const val = req.headers[key];
      if (val !== undefined) {
        forwardHeaders[key] = val;
      }
    }

    const upstreamReq = https.request(
      {
        hostname: upstreamHost,
        port: 443,
        path: upstreamPath,
        method: req.method,
        headers: forwardHeaders,
      },
      (upstreamRes) => {
        const respHeaders: Record<string, string | string[]> = {};
        const hopByHop = new Set([
          'alt-svc',
          'connection',
          'keep-alive',
          'proxy-authenticate',
          'proxy-authorization',
          'te',
          'trailers',
          'transfer-encoding',
          'upgrade',
        ]);
        for (const [hKey, hVal] of Object.entries(upstreamRes.headers)) {
          if (hVal !== undefined && !hopByHop.has(hKey.toLowerCase())) {
            respHeaders[hKey] = hVal;
          }
        }
        res.writeHead(upstreamRes.statusCode || 502, respHeaders);
        res.flushHeaders?.();
        upstreamRes.pipe(res);
      }
    );

    upstreamReq.setTimeout(isWebChannel ? 65000 : 15000, () => {
      upstreamReq.destroy(new Error('Upstream timeout'));
    });

    upstreamReq.on('error', (err) => {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Firebase relay upstream error', details: err.message });
      } else {
        res.end();
      }
    });

    req.on('aborted', () => {
      upstreamReq.destroy();
    });
    res.on('close', () => {
      if (!res.writableEnded) {
        upstreamReq.destroy();
      }
    });

    req.pipe(upstreamReq);
  });

  app.use(express.json({ limit: '1mb' }));

  mountApiRoutes(app, firestoreCfg);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`E-Commerce server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
