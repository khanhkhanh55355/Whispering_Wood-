import { Router } from 'express';
import * as controller from '../controllers/auth.controller';
import * as schema from '../validators/auth.schema';
import { validate, asyncHandler } from '../middlewares/validate.middleware';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole, requireRoleAllowTotpSetup } from '../middlewares/rbac.middleware';
import { authRateLimit } from '../middlewares/rateLimit.middleware';
import { turnstile } from '../middlewares/turnstile.middleware';
export const authRouter = Router();
authRouter.get('/session', asyncHandler(controller.session));
authRouter.use(authRateLimit);
authRouter.post(
  '/register',
  turnstile('register'),
  validate(schema.registerSchema),
  asyncHandler(controller.register),
);
authRouter.post('/login', validate(schema.loginSchema), asyncHandler(controller.login));
authRouter.post(
  '/admin/login',
  validate(schema.adminLoginSchema),
  asyncHandler(controller.adminLogin),
);
authRouter.post('/google', validate(schema.googleSchema), asyncHandler(controller.google));
authRouter.post(
  '/verify-email',
  validate(schema.tokenSchema),
  asyncHandler(controller.verifyEmail),
);
authRouter.post(
  '/forgot-password',
  turnstile('forgot_password'),
  validate(schema.emailRequestSchema),
  asyncHandler(controller.forgotPassword),
);
authRouter.post(
  '/reset-password',
  validate(schema.resetSchema),
  asyncHandler(controller.resetPassword),
);
authRouter.post(
  '/change-password',
  requireAuth,
  validate(schema.changePasswordSchema),
  asyncHandler(controller.changePassword),
);
authRouter.post('/logout', requireAuth, asyncHandler(controller.logout));
authRouter.post(
  '/totp/setup',
  requireAuth,
  requireRoleAllowTotpSetup('ADMIN', 'STAFF'),
  asyncHandler(controller.setupTotp),
);
authRouter.post(
  '/totp/confirm',
  requireAuth,
  requireRoleAllowTotpSetup('ADMIN', 'STAFF'),
  validate(schema.totpConfirmSchema),
  asyncHandler(controller.confirmTotp),
);
authRouter.post(
  '/totp/recovery-codes',
  requireAuth,
  requireRole('ADMIN', 'STAFF'),
  validate(schema.totpDisableSchema),
  asyncHandler(controller.regenerateRecoveryCodes),
);
authRouter.post(
  '/totp/disable',
  requireAuth,
  requireRole('ADMIN', 'STAFF'),
  validate(schema.totpDisableSchema),
  asyncHandler(controller.disableTotp),
);
