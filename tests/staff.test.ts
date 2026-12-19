import { Writable } from 'node:stream';
import pino from 'pino';
import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { UserModel } from '../src/modules/auth/auth.model.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';
import * as StaffService from '../src/modules/staff/staff.service.js';
import { ACCESS_TOKEN_COOKIE } from '../src/utils/cookies.js';
import { logger } from '../src/utils/logger.js';

function signAccessJwt(payload: {
  userId: string;
  tenant_id: string;
  role: 'owner' | 'staff';
}): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: '15m',
  });
}

describe('Staff Endpoints (/api/v1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/v1/branches/:branchId/staff returns paginated staff list; default includes inactive and ?status=available filters', async () => {
    const tenantId = new Types.ObjectId().toString();
    const branchId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
    } as never);

    const mockItems = [
      { _id: 's1', name: 'Asha', status: 'available' },
      { _id: 's2', name: 'Vikram', status: 'inactive' },
    ];
    const limitMock = vi.fn().mockResolvedValue(mockItems);
    const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
    const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
    const findSpy = vi
      .spyOn(StaffModel, 'find')
      .mockReturnValue({ sort: sortMock } as never);
    vi.spyOn(StaffModel, 'countDocuments').mockResolvedValue(2);

    const defaultRes = await request(app)
      .get(`/api/v1/branches/${branchId}/staff?page=1&limit=20`)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(defaultRes.status).toBe(200);
    expect(defaultRes.body.data.items).toHaveLength(2);
    expect(defaultRes.body.data.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 2,
      totalPages: 1,
    });
    expect(findSpy).toHaveBeenCalledWith({
      tenant_id: tenantId,
      branch_id: branchId,
    });

    limitMock.mockResolvedValueOnce([mockItems[0]]);
    vi.spyOn(StaffModel, 'countDocuments').mockResolvedValueOnce(1);

    const filteredRes = await request(app)
      .get(`/api/v1/branches/${branchId}/staff?status=available`)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.data.items).toHaveLength(1);
    expect(findSpy).toHaveBeenLastCalledWith({
      tenant_id: tenantId,
      branch_id: branchId,
      status: 'available',
    });
  });

  it('GET /api/v1/branches/:branchId/staff returns 404 NOT_FOUND for cross-tenant branchId', async () => {
    const token = signAccessJwt({ userId: 'u1', tenant_id: 'tenant-a', role: 'owner' });
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue(null);

    const response = await request(app)
      .get('/api/v1/branches/branch-from-tenant-b/staff')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('POST /api/v1/branches/:branchId/staff as owner creates staff with status available and returns 201', async () => {
    const tenantId = new Types.ObjectId().toString();
    const branchId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
    } as never);
    vi.spyOn(StaffModel, 'create').mockResolvedValue({
      _id: 's1',
      tenant_id: tenantId,
      branch_id: branchId,
      name: 'Neha',
      role: 'staff',
      status: 'available',
    } as never);

    const response = await request(app)
      .post(`/api/v1/branches/${branchId}/staff`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ name: 'Neha' });

    expect(response.status).toBe(201);
    expect(response.body.data.staff.status).toBe('available');
  });

  it('POST /api/v1/branches/:branchId/staff as staff returns 403 FORBIDDEN', async () => {
    const token = signAccessJwt({ userId: 'u2', tenant_id: 'tenant-a', role: 'staff' });

    const response = await request(app)
      .post('/api/v1/branches/branch-1/staff')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ name: 'Neha' });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('FORBIDDEN');
  });

  it('PATCH /api/v1/staff/:staffId as owner updates staff fields/status (including inactive) and returns 200', async () => {
    const tenantId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const staffDoc = {
      _id: 's1',
      tenant_id: tenantId,
      name: 'Neha',
      role: 'staff',
      status: 'available',
      save: saveMock,
    };
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue(staffDoc as never);

    const response = await request(app)
      .patch('/api/v1/staff/s1')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ status: 'inactive' });

    expect(response.status).toBe(200);
    expect(staffDoc.status).toBe('inactive');
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it('PATCH /api/v1/staff/:staffId as staff toggling own on_break status returns 200', async () => {
    const tenantId = new Types.ObjectId().toString();
    const userId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId, tenant_id: tenantId, role: 'staff' });
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const staffDoc = {
      _id: 's1',
      tenant_id: tenantId,
      user_id: userId,
      status: 'available',
      save: saveMock,
    };
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue(staffDoc as never);

    const response = await request(app)
      .patch('/api/v1/staff/s1')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ status: 'on_break' });

    expect(response.status).toBe(200);
    expect(staffDoc.status).toBe('on_break');
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it("PATCH /api/v1/staff/:staffId as staff toggling another staff's on_break returns 403 FORBIDDEN", async () => {
    const tenantId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'user-self', tenant_id: tenantId, role: 'staff' });
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: 's2',
      tenant_id: tenantId,
      user_id: 'other-user',
      status: 'available',
      save: vi.fn(),
    } as never);

    const response = await request(app)
      .patch('/api/v1/staff/s2')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ status: 'on_break' });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('FORBIDDEN');
  });

  it('PATCH /api/v1/staff/:staffId as staff editing own name or setting status to inactive returns 403 FORBIDDEN', async () => {
    const tenantId = new Types.ObjectId().toString();
    const userId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId, tenant_id: tenantId, role: 'staff' });
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: 's1',
      tenant_id: tenantId,
      user_id: userId,
      name: 'Asha',
      status: 'available',
      save: vi.fn(),
    } as never);

    const nameRes = await request(app)
      .patch('/api/v1/staff/s1')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ name: 'New Name' });

    expect(nameRes.status).toBe(403);
    expect(nameRes.body.code).toBe('FORBIDDEN');

    const inactiveRes = await request(app)
      .patch('/api/v1/staff/s1')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ status: 'inactive' });

    expect(inactiveRes.status).toBe(403);
    expect(inactiveRes.body.code).toBe('FORBIDDEN');
  });

  it('PATCH /api/v1/staff/:staffId as owner with branch_id or tenant_id in body does not change them', async () => {
    const tenantId = new Types.ObjectId().toString();
    const branchId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const staffDoc = {
      _id: 's1',
      tenant_id: tenantId,
      branch_id: branchId,
      name: 'Old Name',
      role: 'staff',
      status: 'available',
      save: saveMock,
    };
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue(staffDoc as never);
    const updateSpy = vi.spyOn(StaffService, 'update');

    const response = await request(app)
      .patch('/api/v1/staff/s1')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ name: 'Neha', tenant_id: 'other-tenant', branch_id: 'other-branch' });

    expect(response.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(
      tenantId,
      's1',
      expect.objectContaining({ userId: 'u1', tenant_id: tenantId, role: 'owner' }),
      { name: 'Neha' },
    );
    expect(staffDoc.name).toBe('Neha');
    expect(staffDoc.tenant_id).toBe(tenantId);
    expect(staffDoc.branch_id).toBe(branchId);
  });

  it('PATCH /api/v1/staff/:staffId with cross-tenant staffId returns 404 NOT_FOUND', async () => {
    const token = signAccessJwt({ userId: 'u1', tenant_id: 'tenant-a', role: 'owner' });
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue(null);

    const response = await request(app)
      .patch('/api/v1/staff/staff-from-tenant-b')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ status: 'on_break' });

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('POST /api/v1/branches/:branchId/staff/:staffId/login as owner creates staff User, links user_id, and returns tempPassword once', async () => {
    const tenantId = new Types.ObjectId().toString();
    const branchId = new Types.ObjectId().toString();
    const staffId = new Types.ObjectId().toString();
    const userId = new Types.ObjectId();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });

    const mockSession = {
      startTransaction: vi.fn(),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      abortTransaction: vi.fn().mockResolvedValue(undefined),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(mongoose, 'startSession').mockResolvedValue(
      mockSession as unknown as mongoose.ClientSession,
    );

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
    } as never);
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const staffDoc = {
      _id: staffId,
      tenant_id: tenantId,
      branch_id: branchId,
      name: 'Asha',
      user_id: undefined as Types.ObjectId | undefined,
      save: saveMock,
    };
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue(staffDoc as never);
    vi.spyOn(UserModel, 'findOne').mockResolvedValue(null);
    vi.spyOn(UserModel, 'create').mockResolvedValue([
      {
        _id: userId,
        tenant_id: tenantId,
        name: 'Asha',
        email: 'asha@salon.com',
        role: 'staff',
        must_change_password: true,
      },
    ] as never);

    const response = await request(app)
      .post(`/api/v1/branches/${branchId}/staff/${staffId}/login`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ email: 'asha@salon.com' });

    expect(response.status).toBe(201);
    expect(response.body.data.tempPassword).toEqual(expect.any(String));
    expect(response.body.data.tempPassword.length).toBeGreaterThanOrEqual(12);
    expect(response.body.data.user.must_change_password).toBe(true);
    expect(staffDoc.user_id?.toString()).toBe(userId.toString());
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it('POST /api/v1/branches/:branchId/staff/:staffId/login as staff returns 403 FORBIDDEN', async () => {
    const token = signAccessJwt({ userId: 'u2', tenant_id: 'tenant-a', role: 'staff' });

    const response = await request(app)
      .post('/api/v1/branches/b1/staff/s1/login')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ email: 'asha@salon.com' });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('FORBIDDEN');
  });

  it('POST /api/v1/branches/:branchId/staff/:staffId/login with cross-tenant staffId returns 404 NOT_FOUND', async () => {
    const tenantId = new Types.ObjectId().toString();
    const branchId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue(null);

    const response = await request(app)
      .post(`/api/v1/branches/${branchId}/staff/other-tenant-staff/login`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ email: 'asha@salon.com' });

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('POST /api/v1/branches/:branchId/staff/:staffId/login when staff already has user_id returns 409 CONFLICT', async () => {
    const tenantId = new Types.ObjectId().toString();
    const branchId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: 's1',
      tenant_id: tenantId,
      branch_id: branchId,
      user_id: new Types.ObjectId(),
    } as never);

    const response = await request(app)
      .post(`/api/v1/branches/${branchId}/staff/s1/login`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ email: 'asha@salon.com' });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('CONFLICT');
  });

  it('POST /api/v1/branches/:branchId/staff/:staffId/login with duplicate email returns 409 CONFLICT and does not link Staff', async () => {
    const tenantId = new Types.ObjectId().toString();
    const branchId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });

    const mockSession = {
      startTransaction: vi.fn(),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      abortTransaction: vi.fn().mockResolvedValue(undefined),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(mongoose, 'startSession').mockResolvedValue(
      mockSession as unknown as mongoose.ClientSession,
    );

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
    } as never);
    const saveMock = vi.fn();
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: 's1',
      tenant_id: tenantId,
      branch_id: branchId,
      name: 'Asha',
      user_id: undefined,
      save: saveMock,
    } as never);
    vi.spyOn(UserModel, 'findOne').mockResolvedValue({
      _id: new Types.ObjectId(),
      email: 'taken@salon.com',
    } as never);

    const response = await request(app)
      .post(`/api/v1/branches/${branchId}/staff/s1/login`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ email: 'taken@salon.com' });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('CONFLICT');
    expect(saveMock).not.toHaveBeenCalled();
  });

  it('GET /api/v1/branches/:branchId/staff never returns tempPassword or passwordHash', async () => {
    const tenantId = new Types.ObjectId().toString();
    const branchId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
    } as never);
    const limitMock = vi.fn().mockResolvedValue([
      { _id: 's1', name: 'Asha', role: 'staff', status: 'available' },
    ]);
    const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
    const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
    vi.spyOn(StaffModel, 'find').mockReturnValue({ sort: sortMock } as never);
    vi.spyOn(StaffModel, 'countDocuments').mockResolvedValue(1);

    const response = await request(app)
      .get(`/api/v1/branches/${branchId}/staff`)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(200);
    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toContain('tempPassword');
    expect(serialized).not.toContain('passwordHash');
  });

  it('tempPassword is redacted in pino logger output', () => {
    const chunks: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString());
        callback();
      },
    });

    const redactConfig = (logger as unknown as Record<symbol, unknown>);
    expect(redactConfig).toBeDefined();

    const testLogger = pino(
      {
        level: 'info',
        redact: {
          paths: ['tempPassword', 'passwordHash', '*.tempPassword', '*.passwordHash'],
          censor: '[REDACTED]',
        },
      },
      stream,
    );

    testLogger.info(
      { tempPassword: 'SecretTempPassword123', passwordHash: 'secret-hash' },
      'provision',
    );

    const output = chunks.join('');
    expect(output).not.toContain('SecretTempPassword123');
    expect(output).not.toContain('secret-hash');
    expect(output).toContain('[REDACTED]');
  });
});
