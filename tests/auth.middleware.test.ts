import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { ACCESS_TOKEN_COOKIE } from '../src/utils/cookies.js';
import { createProtectedTestApp, type MockModel } from './fixtures/protected.route.js';

function signTestToken(
  payload: { userId: string; tenant_id: string; role: string },
  expiresIn: jwt.SignOptions['expiresIn'] = '15m',
): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn,
  });
}

describe('Auth, RBAC, CSRF Origin, and Tenant Scoping Middleware', () => {
  let mockModel: MockModel;

  beforeEach(() => {
    mockModel = {
      findOne: vi.fn(),
    };
  });

  it('attaches req.user and calls next() for a valid access_token cookie', async () => {
    const app = createProtectedTestApp(mockModel);
    const token = signTestToken({
      userId: 'user-1',
      tenant_id: 'tenant-a',
      role: 'owner',
    });

    const response = await request(app)
      .get('/api/v1/protected/me')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: 'OK',
      data: {
        user: {
          userId: 'user-1',
          tenant_id: 'tenant-a',
          role: 'owner',
          must_change_password: false,
        },
        tenantId: 'tenant-a',
      },
    });
  });

  it('returns 401 UNAUTHORIZED when access_token cookie is missing', async () => {
    const app = createProtectedTestApp(mockModel);

    const response = await request(app).get('/api/v1/protected/me');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      message: 'Authentication required',
      code: 'UNAUTHORIZED',
    });
  });

  it('returns 401 UNAUTHORIZED when access_token cookie is invalid or expired', async () => {
    const app = createProtectedTestApp(mockModel);

    const invalidRes = await request(app)
      .get('/api/v1/protected/me')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=not-a-valid-jwt`);
    expect(invalidRes.status).toBe(401);
    expect(invalidRes.body).toEqual({
      success: false,
      message: 'Invalid or expired token',
      code: 'UNAUTHORIZED',
    });

    const expiredToken = signTestToken(
      { userId: 'user-1', tenant_id: 'tenant-a', role: 'owner' },
      '-1s',
    );
    const expiredRes = await request(app)
      .get('/api/v1/protected/me')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.code).toBe('UNAUTHORIZED');
  });

  it("returns 403 FORBIDDEN when requireRole('owner') is called with role 'staff'", async () => {
    const app = createProtectedTestApp(mockModel);
    const token = signTestToken({
      userId: 'user-2',
      tenant_id: 'tenant-a',
      role: 'staff',
    });

    const response = await request(app)
      .get('/api/v1/protected/owner-only')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      success: false,
      message: 'Insufficient permissions',
      code: 'FORBIDDEN',
    });
  });

  it("calls next() when requireRole('owner', 'staff') is called with role 'staff'", async () => {
    const app = createProtectedTestApp(mockModel);
    const token = signTestToken({
      userId: 'user-2',
      tenant_id: 'tenant-a',
      role: 'staff',
    });

    const response = await request(app)
      .get('/api/v1/protected/me')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user.role).toBe('staff');
  });

  it('returns 404 NOT_FOUND on cross-tenant request', async () => {
    vi.mocked(mockModel.findOne).mockResolvedValue(null);
    const app = createProtectedTestApp(mockModel);
    const token = signTestToken({
      userId: 'user-1',
      tenant_id: 'tenant-a',
      role: 'owner',
    });

    const response = await request(app)
      .post('/api/v1/protected/records/record-from-tenant-b')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      success: false,
      message: 'Record not found',
      code: 'NOT_FOUND',
    });
    expect(mockModel.findOne).toHaveBeenCalledWith({
      _id: 'record-from-tenant-b',
      tenant_id: 'tenant-a',
    });
  });

  it('tenant_id sent in request body or params is ignored; the JWT tenant_id is always used', async () => {
    vi.mocked(mockModel.findOne).mockResolvedValue({
      _id: 'rec-1',
      tenant_id: 'tenant-a',
      name: 'Tenant A Record',
    });
    const app = createProtectedTestApp(mockModel);
    const token = signTestToken({
      userId: 'user-1',
      tenant_id: 'tenant-a',
      role: 'owner',
    });

    const response = await request(app)
      .post('/api/v1/protected/records/rec-1?tenant_id=tenant-b')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ tenant_id: 'tenant-b' });

    expect(response.status).toBe(200);
    expect(mockModel.findOne).toHaveBeenCalledWith({
      _id: 'rec-1',
      tenant_id: 'tenant-a',
    });
  });

  it('returns 403 FORBIDDEN on POST with missing Origin header', async () => {
    const app = createProtectedTestApp(mockModel);
    const token = signTestToken({
      userId: 'user-1',
      tenant_id: 'tenant-a',
      role: 'owner',
    });

    const response = await request(app)
      .post('/api/v1/protected/records/rec-1')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      success: false,
      message: 'Missing Origin header',
      code: 'FORBIDDEN',
    });
  });

  it('returns 403 FORBIDDEN on POST with Origin from another site', async () => {
    const app = createProtectedTestApp(mockModel);
    const token = signTestToken({
      userId: 'user-1',
      tenant_id: 'tenant-a',
      role: 'owner',
    });

    const response = await request(app)
      .post('/api/v1/protected/records/rec-1')
      .set('Origin', 'https://evil.example.com')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      success: false,
      message: 'Invalid Origin header',
      code: 'FORBIDDEN',
    });
  });

  it('does not block GET requests without Origin header', async () => {
    const app = createProtectedTestApp(mockModel);
    const token = signTestToken({
      userId: 'user-1',
      tenant_id: 'tenant-a',
      role: 'owner',
    });

    const response = await request(app)
      .get('/api/v1/protected/me')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
  });

  it('accepts a matching Origin when CLIENT_URL has a trailing slash', async () => {
    vi.resetModules();
    vi.doMock('../src/config/env.js', () => ({
      env: {
        ...env,
        CLIENT_URL: 'http://localhost:3000/',
      },
    }));

    const { createProtectedTestApp: createAppWithTrailingSlash } = await import(
      './fixtures/protected.route.js'
    );

    vi.mocked(mockModel.findOne).mockResolvedValue({
      _id: 'rec-1',
      tenant_id: 'tenant-a',
      name: 'Tenant A Record',
    });
    const app = createAppWithTrailingSlash(mockModel);
    const token = signTestToken({
      userId: 'user-1',
      tenant_id: 'tenant-a',
      role: 'owner',
    });

    const response = await request(app)
      .post('/api/v1/protected/records/rec-1')
      .set('Origin', 'HTTP://LOCALHOST:3000')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    vi.doUnmock('../src/config/env.js');
    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
  });
});

