import express from 'express';
import { loadFirestoreConfig, mountApiRoutes } from '../server/apiRouter.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

const firestoreCfg = loadFirestoreConfig();
mountApiRoutes(app, firestoreCfg);

export default app;
