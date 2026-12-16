import type { NextFunction, Request, Response, RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';
export const asyncHandler =
  (handler: (req: Request, res: Response, next: NextFunction) => unknown): RequestHandler =>
  (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res, next))
      .catch(next);
  };
export const validate =
  (schema: ZodTypeAny, target: 'body' | 'query' | 'params' = 'body'): RequestHandler =>
  (req, _res, next) => {
    try {
      const value = schema.parse(req[target]);
      Object.defineProperty(req, target, { value, writable: true, configurable: true });
      next();
    } catch (e) {
      next(e);
    }
  };
