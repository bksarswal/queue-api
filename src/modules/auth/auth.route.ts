import { Router } from 'express';
import { createRateLimiter } from '../../shared/middleware/rate-limit.middleware.js';
import {
  openApiRegistry,
  SuccessResponseSchema,
} from '../../config/openapi.js';
import { authenticate } from './auth.middleware.js';
import * as AuthController from './auth.controller.js';
import { verifyOrigin } from './csrf.middleware.js';
import { changePasswordSchema } from './auth.validation.js';

const router = Router();

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
});

const signupLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 3,
});

router.post('/signup', verifyOrigin, signupLimiter, AuthController.signup);
router.post('/login', verifyOrigin, loginLimiter, AuthController.login);
router.post('/refresh', verifyOrigin, AuthController.refresh);
router.post('/logout', verifyOrigin, AuthController.logout);
openApiRegistry.registerPath({
  method: 'post',
  path: '/api/v1/auth/change-password',
  operationId: 'changePassword',
  summary: 'Change authenticated user password',
  tags: ['Auth'],
  request: {
    body: {
      content: {
        'application/json': {
          schema: changePasswordSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Password changed successfully',
      content: {
        'application/json': {
          schema: SuccessResponseSchema,
        },
      },
    },
  },
});

router.post('/change-password', verifyOrigin, authenticate, AuthController.changePassword);

export default router;
