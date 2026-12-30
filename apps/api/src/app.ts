import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { getAllowedOrigins } from './config/env';
import { apiRouter } from './routes';
import { errorMiddleware } from './middlewares/error.middleware';
import {
  requestId,
  csrfProtection,
  adminOriginGuard,
  originVerify,
  inputSanitizer,
  noStorePii,
} from './middlewares/security.middleware';
import { AppError } from './lib/errors';
import { globalRateLimit } from './middlewares/rateLimit.middleware';

export function createApp() {
  const app = express();

  app.use(requestId);
  app.use(noStorePii);
  app.use(helmet());
  app.use(originVerify);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || getAllowedOrigins().includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_ORIGIN_REJECTED', 'Nguồn yêu cầu không hợp lệ.'));
      },
      credentials: true,
    }),
  );
  app.use('/api/v1', globalRateLimit);
  app.use(
    ['/api/v1/admin/policies', '/api/v1/admin/products', '/api/v1/admin/posts'],
    express.json({ limit: '2mb' }),
  );
  app.use(express.json({ limit: '256kb' }));
  app.use(inputSanitizer);
  app.use(cookieParser());
  app.use(csrfProtection);
  app.use(adminOriginGuard);

  app.use('/api/v1', apiRouter);

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Endpoint không tồn tại.' },
    });
  });

  app.use(errorMiddleware);
  return app;
}
