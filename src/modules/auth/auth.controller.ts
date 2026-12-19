import type { Request, Response } from 'express';
import {
  clearAuthCookies,
  parseCookies,
  REFRESH_TOKEN_COOKIE,
  setAuthCookies,
} from '../../utils/cookies.js';
import { CatchError } from '../../utils/error.js';
import { sendSuccess } from '../../utils/response.js';
import * as AuthService from './auth.service.js';
import {
  changePasswordSchema,
  loginSchema,
  signupSchema,
} from './auth.validation.js';

export const signup = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const input = signupSchema.parse(req.body);
    const result = await AuthService.signup(input);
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
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

export const login = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const input = loginSchema.parse(req.body);
    const result = await AuthService.login(input);
    setAuthCookies(res, result.tokens.accessToken, result.tokens.refreshToken);

    return sendSuccess(res, {
      message: 'Login successful',
      data: { user: result.user },
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

export const refresh = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const tokens = await AuthService.refresh(cookies[REFRESH_TOKEN_COOKIE]);
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

    return sendSuccess(res, { message: 'Token refreshed' });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

export const logout = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    await AuthService.logout(cookies[REFRESH_TOKEN_COOKIE]);
    clearAuthCookies(res);

    return sendSuccess(res, { message: 'Logged out' });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

export const changePassword = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const input = changePasswordSchema.parse(req.body);
    const tokens = await AuthService.changePassword(req.user!.userId, input);
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Password changed successfully',
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};
