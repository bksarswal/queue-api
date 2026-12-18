import type { Request, Response } from 'express';
import {
  clearAuthCookies,
  parseCookies,
  REFRESH_TOKEN_COOKIE,
  setAuthCookies,
} from '../../utils/cookies.js';
import { CatchError } from '../../utils/error.js';
import { sendSuccess } from '../../utils/response.js';
import { AuthService } from './auth.service.js';
import { loginSchema, registerSchema } from './auth.validation.js';

export const AuthController = {
  async register(req: Request, res: Response): Promise<Response | void> {
    try {
      const input = registerSchema.parse(req.body);
      const result = await AuthService.register(input);
      setAuthCookies(res, result.tokens.accessToken, result.tokens.refreshToken);

      return sendSuccess(res, {
        statusCode: 201,
        message: 'Registration successful',
        data: {
          user: result.user,
          business: result.business,
          branch: result.branch,
          servicesCount: result.servicesCount,
        },
      });
    } catch (err: unknown) {
      return CatchError(err, res);
    }
  },

  async login(req: Request, res: Response): Promise<Response | void> {
    try {
      const input = loginSchema.parse(req.body);
      const result = await AuthService.login(input);
      setAuthCookies(res, result.tokens.accessToken, result.tokens.refreshToken);

      return sendSuccess(res, {
        message: 'Login successful',
        data: { user: result.user },
      });
    } catch (err: unknown) {
      return CatchError(err, res);
    }
  },

  async refresh(req: Request, res: Response): Promise<Response | void> {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const tokens = await AuthService.refresh(cookies[REFRESH_TOKEN_COOKIE]);
      setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

      return sendSuccess(res, { message: 'Token refreshed' });
    } catch (err: unknown) {
      return CatchError(err, res);
    }
  },

  async logout(req: Request, res: Response): Promise<Response | void> {
    try {
      const cookies = parseCookies(req.headers.cookie);
      await AuthService.logout(cookies[REFRESH_TOKEN_COOKIE]);
      clearAuthCookies(res);

      return sendSuccess(res, { message: 'Logged out' });
    } catch (err: unknown) {
      return CatchError(err, res);
    }
  },
};
