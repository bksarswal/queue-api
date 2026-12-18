import { describe, it, expect, vi } from 'vitest';
import type { Response } from 'express';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  parseCookies,
  setAuthCookies,
} from '../src/utils/cookies.js';

describe('Cookie helpers', () => {

  it('parses multiple cookies from one Cookie header', () => {
    const parsed = parseCookies(
      'foo=bar; access_token=abc.def.ghi; refresh_token=xyz%3D123',
    );

    expect(parsed).toEqual({
      foo: 'bar',
      access_token: 'abc.def.ghi',
      refresh_token: 'xyz=123',
    });
  });

  it('sets httpOnly and SameSite=Strict on access_token and refresh_token', () => {
    const cookieMock = vi.fn();
    const res = { cookie: cookieMock } as unknown as Response;

    setAuthCookies(res, 'access-jwt', 'refresh-jwt');

    expect(cookieMock).toHaveBeenCalledTimes(2);
    expect(cookieMock).toHaveBeenNthCalledWith(
      1,
      ACCESS_TOKEN_COOKIE,
      'access-jwt',
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'strict',
      }),
    );
    expect(cookieMock).toHaveBeenNthCalledWith(
      2,
      REFRESH_TOKEN_COOKIE,
      'refresh-jwt',
      expect.objectContaining({
        httpOnly: true,
        sameSite: 'strict',
      }),
    );
  });

  it('sets Secure only when NODE_ENV is production', () => {
    const cookieMock = vi.fn();
    const res = { cookie: cookieMock } as unknown as Response;

    setAuthCookies(res, 'access-jwt', 'refresh-jwt', false);
    expect(cookieMock.mock.calls[0]?.[2]).toMatchObject({ secure: false });
    expect(cookieMock.mock.calls[1]?.[2]).toMatchObject({ secure: false });

    cookieMock.mockClear();
    setAuthCookies(res, 'access-jwt', 'refresh-jwt', true);
    expect(cookieMock.mock.calls[0]?.[2]).toMatchObject({ secure: true });
    expect(cookieMock.mock.calls[1]?.[2]).toMatchObject({ secure: true });
  });
});
