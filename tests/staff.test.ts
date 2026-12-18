import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';
import * as StaffService from '../src/modules/staff/staff.service.js';
import { ACCESS_TOKEN_COOKIE } from '../src/utils/cookies.js';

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
});
