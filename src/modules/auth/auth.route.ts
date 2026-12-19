import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import {
  openApiRegistry,
  SuccessResponseSchema,
} from '../../config/openapi.js';
import { authenticate } from './auth.middleware.js';
import * as AuthController from './auth.controller.js';
import { verifyOrigin } from './csrf.middleware.js';
import { changePasswordSchema } from './auth.validation.js';

const router = Router();

// Skip rate limiting in test environment so tests do not share limiter state across cases.
const isTest = env.NODE_ENV === 'test';

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  skip: () => isTest,
  standardHeaders: true,
  legacyHeaders: false,
});

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  skip: () => isTest,
  standardHeaders: true,
  legacyHeaders: false,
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
