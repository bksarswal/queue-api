import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { RefreshTokenModel, UserModel } from '../src/modules/auth/auth.model.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { BusinessModel } from '../src/modules/business/business.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '../src/utils/cookies.js';

function signRefreshJwt(payload: {
  userId: string;
  tenant_id: string;
  role: string;
}): string {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    algorithm: 'HS256',
    expiresIn: '7d',
  });
}

describe('Auth Endpoints (/api/v1/auth)', () => {
  beforeEach(() => {
    const mockSession = {
      startTransaction: vi.fn(),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      abortTransaction: vi.fn().mockResolvedValue(undefined),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(mongoose, 'startSession').mockResolvedValue(
      mockSession as unknown as mongoose.ClientSession,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('POST /api/v1/auth/signup creates Business, Branch, owner User, seeds 3 Hair Salon services, sets cookies, and returns 201', async () => {
    const businessId = new Types.ObjectId();
    const branchId = new Types.ObjectId();
    const userId = new Types.ObjectId();

    vi.spyOn(UserModel, 'findOne').mockResolvedValue(null);
    vi.spyOn(BusinessModel, 'create').mockResolvedValue([
      { _id: businessId, name: 'Glow Salon', template: 'hair_salon' },
    ] as never);
    vi.spyOn(BusinessModel, 'updateOne').mockResolvedValue({
      acknowledged: true,
    } as never);
    vi.spyOn(BranchModel, 'create').mockResolvedValue([
      { _id: branchId, tenant_id: businessId, name: 'Main Branch' },
    ] as never);
    vi.spyOn(UserModel, 'create').mockResolvedValue([
      {
        _id: userId,
        tenant_id: businessId,
        name: 'Ravi',
        email: 'ravi@glow.com',
        role: 'owner',
      },
    ] as never);
    vi.spyOn(ServiceModel, 'create').mockResolvedValue([
      { name: 'Haircut' },
      { name: 'Beard Trim' },
      { name: 'Hair Wash' },
    ] as never);
    vi.spyOn(RefreshTokenModel, 'create').mockResolvedValue([] as never);

    const response = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', env.CLIENT_URL)
      .send({
        businessName: 'Glow Salon',
        branchName: 'Main Branch',
        ownerName: 'Ravi',
        email: 'ravi@glow.com',
        password: 'Password123!',
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.servicesCount).toBe(3);
    expect(response.body.data.user.role).toBe('owner');
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith(`${ACCESS_TOKEN_COOKIE}=`))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${REFRESH_TOKEN_COOKIE}=`))).toBe(true);
  });

  it('POST /api/v1/auth/signup returns 409 CONFLICT if email already exists', async () => {
    vi.spyOn(UserModel, 'findOne').mockResolvedValue({
      _id: new Types.ObjectId(),
      email: 'ravi@glow.com',
    } as never);

    const response = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', env.CLIENT_URL)
      .send({
        businessName: 'Glow Salon',
        branchName: 'Main Branch',
        ownerName: 'Ravi',
        email: 'ravi@glow.com',
        password: 'Password123!',
      });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('CONFLICT');
  });

  it('POST /api/v1/auth/login with valid credentials sets both cookies and returns 200', async () => {
    const userId = new Types.ObjectId();
    const tenantId = new Types.ObjectId();
    const passwordHash = await bcrypt.hash('Password123!', 10);

    vi.spyOn(UserModel, 'findOne').mockResolvedValue({
      _id: userId,
      tenant_id: tenantId,
      name: 'Ravi',
      email: 'ravi@glow.com',
      passwordHash,
      role: 'owner',
    } as never);
    vi.spyOn(RefreshTokenModel, 'create').mockResolvedValue([] as never);

    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', env.CLIENT_URL)
      .send({ email: 'ravi@glow.com', password: 'Password123!' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user.must_change_password).toBe(false);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith(`${ACCESS_TOKEN_COOKIE}=`))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${REFRESH_TOKEN_COOKIE}=`))).toBe(true);
  });

  it('POST /api/v1/auth/login returns 401 UNAUTHORIZED with the same message for unknown email and wrong password', async () => {
    vi.spyOn(UserModel, 'findOne').mockResolvedValue(null);
    const unknownRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', env.CLIENT_URL)
      .send({ email: 'missing@glow.com', password: 'Password123!' });

    const passwordHash = await bcrypt.hash('Password123!', 10);
    vi.spyOn(UserModel, 'findOne').mockResolvedValue({
      _id: new Types.ObjectId(),
      tenant_id: new Types.ObjectId(),
      email: 'ravi@glow.com',
      passwordHash,
      role: 'owner',
    } as never);
    const wrongPassRes = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', env.CLIENT_URL)
      .send({ email: 'ravi@glow.com', password: 'WrongPassword!' });

    expect(unknownRes.status).toBe(401);
    expect(wrongPassRes.status).toBe(401);
    expect(unknownRes.body.message).toBe(wrongPassRes.body.message);
    expect(unknownRes.body.code).toBe('UNAUTHORIZED');
  });

  it('POST /api/v1/auth/refresh rotates the refresh token and sets new cookies', async () => {
    const userId = new Types.ObjectId();
    const tenantId = new Types.ObjectId();
    const tokenId = new Types.ObjectId();
    const refreshJwt = signRefreshJwt({
      userId: userId.toString(),
      tenant_id: tenantId.toString(),
      role: 'owner',
    });

    vi.spyOn(RefreshTokenModel, 'findOne').mockResolvedValue({
      _id: tokenId,
      userId,
      tenant_id: tenantId,
      revokedAt: undefined,
    } as never);
    const updateOneSpy = vi
      .spyOn(RefreshTokenModel, 'updateOne')
      .mockResolvedValue({ acknowledged: true } as never);
    vi.spyOn(RefreshTokenModel, 'create').mockResolvedValue([] as never);

    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${REFRESH_TOKEN_COOKIE}=${refreshJwt}`);

    expect(response.status).toBe(200);
    expect(updateOneSpy).toHaveBeenCalledTimes(1);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith(`${ACCESS_TOKEN_COOKIE}=`))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${REFRESH_TOKEN_COOKIE}=`))).toBe(true);
  });

  it('POST /api/v1/auth/refresh with a revoked token revokes all tokens for that user and returns 401', async () => {
    const userId = new Types.ObjectId();
    const tenantId = new Types.ObjectId();
    const refreshJwt = signRefreshJwt({
      userId: userId.toString(),
      tenant_id: tenantId.toString(),
      role: 'owner',
    });

    vi.spyOn(RefreshTokenModel, 'findOne').mockResolvedValue({
      _id: new Types.ObjectId(),
      userId,
      tenant_id: tenantId,
      revokedAt: new Date(),
    } as never);
    const updateManySpy = vi
      .spyOn(RefreshTokenModel, 'updateMany')
      .mockResolvedValue({ acknowledged: true } as never);

    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${REFRESH_TOKEN_COOKIE}=${refreshJwt}`);

    expect(response.status).toBe(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
    expect(updateManySpy).toHaveBeenCalledWith(
      { userId, revokedAt: { $exists: false } },
      expect.objectContaining({ $set: expect.objectContaining({ revokedAt: expect.any(Date) }) }),
    );
  });

  it('POST /api/v1/auth/refresh with no refresh_token cookie returns 401 UNAUTHORIZED', async () => {
    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.CLIENT_URL);

    expect(response.status).toBe(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
  });

  it('POST /api/v1/auth/logout revokes the refresh token and clears both cookies', async () => {
    const updateOneSpy = vi
      .spyOn(RefreshTokenModel, 'updateOne')
      .mockResolvedValue({ acknowledged: true } as never);

    const response = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${REFRESH_TOKEN_COOKIE}=some-refresh-token`);

    expect(response.status).toBe(200);
    expect(updateOneSpy).toHaveBeenCalledTimes(1);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith(`${ACCESS_TOKEN_COOKIE}=;`))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${REFRESH_TOKEN_COOKIE}=;`))).toBe(true);
  });

  it('POST /api/v1/auth/logout with no cookies returns 200 and still clears both cookies', async () => {
    const response = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', env.CLIENT_URL);

    expect(response.status).toBe(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith(`${ACCESS_TOKEN_COOKIE}=;`))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${REFRESH_TOKEN_COOKIE}=;`))).toBe(true);
  });

  it('POST /api/v1/auth/login without Origin header returns 403 FORBIDDEN', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ravi@glow.com', password: 'Password123!' });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('FORBIDDEN');
  });

  it('protected routes return 403 PASSWORD_CHANGE_REQUIRED while must_change_password is true', async () => {
    const token = jwt.sign(
      {
        userId: 'user-1',
        tenant_id: 'tenant-a',
        role: 'staff',
        must_change_password: true,
      },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: '15m' },
    );

    const response = await request(app)
      .get('/api/v1/branches/branch-1/staff')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('while must_change_password is true, POST /api/v1/auth/logout still succeeds', async () => {
    const token = jwt.sign(
      {
        userId: 'user-1',
        tenant_id: 'tenant-a',
        role: 'staff',
        must_change_password: true,
      },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: '15m' },
    );

    const response = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(200);
  });

  it('POST /api/v1/auth/change-password with wrong currentPassword returns 401 UNAUTHORIZED', async () => {
    const userId = new Types.ObjectId();
    const passwordHash = await bcrypt.hash('OldPassword123!', 10);
    vi.spyOn(UserModel, 'findOne').mockResolvedValue({
      _id: userId,
      passwordHash,
      must_change_password: true,
    } as never);

    const token = jwt.sign(
      { userId: userId.toString(), tenant_id: 'tenant-a', role: 'staff', must_change_password: true },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: '15m' },
    );

    const response = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ currentPassword: 'WrongPassword!', newPassword: 'NewPassword123!' });

    expect(response.status).toBe(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
  });

  it('POST /api/v1/auth/change-password clears must_change_password, revokes old refresh tokens, and issues new cookies', async () => {
    const userId = new Types.ObjectId();
    const tenantId = new Types.ObjectId();
    const passwordHash = await bcrypt.hash('OldPassword123!', 10);
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const userDoc = {
      _id: userId,
      tenant_id: tenantId,
      role: 'staff',
      passwordHash,
      must_change_password: true,
      save: saveMock,
    };
    vi.spyOn(UserModel, 'findOne').mockResolvedValue(userDoc as never);
    const updateManySpy = vi
      .spyOn(RefreshTokenModel, 'updateMany')
      .mockResolvedValue({ acknowledged: true } as never);
    vi.spyOn(RefreshTokenModel, 'create').mockResolvedValue([] as never);

    const token = jwt.sign(
      { userId: userId.toString(), tenant_id: tenantId.toString(), role: 'staff', must_change_password: true },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: '15m' },
    );

    const response = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ currentPassword: 'OldPassword123!', newPassword: 'NewPassword123!' });

    expect(response.status).toBe(200);
    expect(userDoc.must_change_password).toBe(false);
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(updateManySpy).toHaveBeenCalledWith(
      { userId, revokedAt: { $exists: false } },
      expect.objectContaining({ $set: expect.objectContaining({ revokedAt: expect.any(Date) }) }),
    );
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith(`${ACCESS_TOKEN_COOKIE}=`))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${REFRESH_TOKEN_COOKIE}=`))).toBe(true);
  });

  it('old refresh token is rejected on POST /api/v1/auth/refresh after change-password', async () => {
    const userId = new Types.ObjectId();
    const tenantId = new Types.ObjectId();
    const oldRefreshJwt = signRefreshJwt({
      userId: userId.toString(),
      tenant_id: tenantId.toString(),
      role: 'staff',
    });

    vi.spyOn(RefreshTokenModel, 'findOne').mockResolvedValue({
      _id: new Types.ObjectId(),
      userId,
      tenant_id: tenantId,
      revokedAt: new Date(),
    } as never);
    vi.spyOn(RefreshTokenModel, 'updateMany').mockResolvedValue({
      acknowledged: true,
    } as never);

    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${REFRESH_TOKEN_COOKIE}=${oldRefreshJwt}`);

    expect(response.status).toBe(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
  });

  it('POST /api/v1/auth/login returns must_change_password: true for newly provisioned staff', async () => {
    const userId = new Types.ObjectId();
    const tenantId = new Types.ObjectId();
    const passwordHash = await bcrypt.hash('TempPass123!', 10);

    vi.spyOn(UserModel, 'findOne').mockResolvedValue({
      _id: userId,
      tenant_id: tenantId,
      name: 'Asha',
      email: 'asha@salon.com',
      passwordHash,
      role: 'staff',
      must_change_password: true,
    } as never);
    vi.spyOn(RefreshTokenModel, 'create').mockResolvedValue([] as never);

    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', env.CLIENT_URL)
      .send({ email: 'asha@salon.com', password: 'TempPass123!' });

    expect(response.status).toBe(200);
    expect(response.body.data.user.must_change_password).toBe(true);
  });
});
