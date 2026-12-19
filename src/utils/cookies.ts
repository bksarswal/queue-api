import type { CookieOptions, Response } from 'express';
import { env } from '../config/env.js';

export const ACCESS_TOKEN_COOKIE = 'access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';

/**
 * Parses a raw `Cookie` header string into a key-value map.
 */
export const parseCookies = (cookieHeader?: string): Record<string, string> => {
  if (!cookieHeader) {
    return {};
  }

  const cookies: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const separatorIndex = part.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }

    const name = part.slice(0, separatorIndex).trim();
    const value = part.slice(separatorIndex + 1).trim();
    if (!name) {
      continue;
    }

    cookies[name] = decodeURIComponent(value);
  }

  return cookies;
}

const buildCookieOptions = (
  maxAgeMs?: number,
  isProduction = env.NODE_ENV === 'production',
): CookieOptions => {
  const options: CookieOptions = {
    httpOnly: true,
    sameSite: 'strict',
    secure: isProduction,
    path: '/',
  };

  if (maxAgeMs !== undefined) {
    options.maxAge = maxAgeMs;
  }

  return options;
}

/**
 * Sets `access_token` and `refresh_token` as `httpOnly`, `SameSite=Strict` cookies.
 */
export const setAuthCookies = (
  res: Response,
  accessToken: string,
  refreshToken: string,
  isProduction = env.NODE_ENV === 'production',
): void => {
  res.cookie(
    ACCESS_TOKEN_COOKIE,
    accessToken,
    buildCookieOptions(15 * 60 * 1000, isProduction),
  );
  res.cookie(
    REFRESH_TOKEN_COOKIE,
    refreshToken,
    buildCookieOptions(7 * 24 * 60 * 60 * 1000, isProduction),
  );
}

/**
 * Clears `access_token` and `refresh_token` cookies.
 */
export const clearAuthCookies = (res: Response): void => {
  res.clearCookie(ACCESS_TOKEN_COOKIE, buildCookieOptions());
  res.clearCookie(REFRESH_TOKEN_COOKIE, buildCookieOptions());
}
