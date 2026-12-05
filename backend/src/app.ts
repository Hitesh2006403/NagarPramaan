import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env';
import { sendError } from './lib/validation/http';
import { adminRouter } from './routes/admin';
import { aiRouter } from './routes/ai';
import { assignmentsRouter } from './routes/assignments';
import { auditRouter } from './routes/audit';
import { authRouter } from './routes/auth';
import { citizenResponseRouter } from './routes/citizenResponse';
import { complaintsRouter } from './routes/complaints';
import { contractorRouter } from './routes/contractor';
import { dashboardRouter } from './routes/dashboard';
import { evidenceRouter } from './routes/evidence';
import { geoRouter } from './routes/geo';
import { notificationsRouter } from './routes/notifications';
import { officerRouter } from './routes/officer';
import { ratingsRouter } from './routes/ratings';
import { votesRouter } from './routes/votes';

/**
 * Builds the Express application instance without binding to a port
 * so it can be imported by both server.ts and integration tests.
 */
export function createApp() {
  const app = express();

  const allowedOrigins = (process.env.CORS_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );
  app.use(express.json({ limit: '5mb' }));

  app.get('/health', (_req: Request, res: Response) => {
    let envConfigured = true;
    try {
      getEnv();
    } catch {
      envConfigured = false;
    }

    res.status(200).json({
      status: 'ok',
      service: 'nagarpramaan-backend',
      envConfigured,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', authRouter);
  app.use('/api', adminRouter);
  app.use('/api', votesRouter);
  app.use('/api', notificationsRouter);
  app.use('/api', complaintsRouter);
  app.use('/api', assignmentsRouter);
  app.use('/api', contractorRouter);
  app.use('/api', evidenceRouter);
  app.use('/api', geoRouter);
  app.use('/api', ratingsRouter);
  app.use('/api', auditRouter);
  app.use('/api', citizenResponseRouter);
  app.use('/api', aiRouter);
  app.use('/api', officerRouter);
  app.use('/api', dashboardRouter);

  app.use((_req: Request, res: Response) => {
    return sendError(res, 404, 'Route not found');
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      (err as { type?: unknown }).type === 'entity.parse.failed'
    ) {
      return sendError(res, 400, 'Invalid JSON request body');
    }
    console.error('[express] Unhandled error:', err);
    return sendError(res, 500, 'Internal server error');
  });

  return app;
}
