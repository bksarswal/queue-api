import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../../config/env.js';
import { AuthController } from './auth.controller.js';
import { verifyOrigin } from './csrf.middleware.js';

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

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  skip: () => isTest,
  standardHeaders: true,
  legacyHeaders: false,
});

router.post('/register', verifyOrigin, registerLimiter, AuthController.register);
router.post('/login', verifyOrigin, loginLimiter, AuthController.login);
router.post('/refresh', verifyOrigin, AuthController.refresh);
router.post('/logout', verifyOrigin, AuthController.logout);

export default router;
