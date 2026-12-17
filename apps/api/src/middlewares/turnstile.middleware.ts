import { verifyTurnstile } from '../integrations/turnstile.adapter';
import { requestClientIp } from './rateLimit.middleware';
import { asyncHandler } from './validate.middleware';

export const turnstile = (action: string, guestOnly = false) =>
  asyncHandler(async (req, res, next) => {
    if (!guestOnly || !req.user) {
      await verifyTurnstile(req.get('x-turnstile-token'), requestClientIp(req), action);
      res.locals.turnstileVerified = { ...res.locals.turnstileVerified, [action]: true };
    }
    next();
  });
