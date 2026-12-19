import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';
import * as ServiceService from '../src/modules/service/service.service.js';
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

describe('Service Endpoints (/api/v1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/v1/branches/:branchId/services returns paginated services for owner or staff', async () => {
    const tenantId = new Types.ObjectId().toString();
    const branchId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'staff' });

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
    } as never);

    const mockItems = [
      { _id: 'svc1', name: 'Haircut', duration_mins: 30, price: 300, status: 'active' },
      { _id: 'svc2', name: 'Color', duration_mins: 60, price: 1200, status: 'inactive' },
    ];
    const limitMock = vi.fn().mockResolvedValue(mockItems);
    const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
    const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
    vi.spyOn(ServiceModel, 'find').mockReturnValue({ sort: sortMock } as never);
    vi.spyOn(ServiceModel, 'countDocuments').mockResolvedValue(2);

    const response = await request(app)
      .get(`/api/v1/branches/${branchId}/services?page=1&limit=20`)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.items).toHaveLength(2);
    expect(response.body.data.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 2,
      totalPages: 1,
    });
  });

  it('GET /api/v1/branches/:branchId/services returns 404 NOT_FOUND for cross-tenant branchId', async () => {
    const token = signAccessJwt({ userId: 'u1', tenant_id: 'tenant-a', role: 'owner' });
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue(null);

    const response = await request(app)
      .get('/api/v1/branches/branch-from-tenant-b/services')
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`);

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('POST /api/v1/branches/:branchId/services as owner creates service with status active and returns 201', async () => {
    const tenantId = new Types.ObjectId().toString();
    const branchId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
    } as never);
    vi.spyOn(ServiceModel, 'create').mockResolvedValue({
      _id: 'svc1',
      tenant_id: tenantId,
      branch_id: branchId,
      name: 'Haircut',
      duration_mins: 30,
      price: 300,
      status: 'active',
    } as never);

    const response = await request(app)
      .post(`/api/v1/branches/${branchId}/services`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ name: 'Haircut', duration_mins: 30, price: 300 });

    expect(response.status).toBe(201);
    expect(response.body.data.service.status).toBe('active');
  });

  it('POST /api/v1/branches/:branchId/services as staff returns 403 FORBIDDEN', async () => {
    const token = signAccessJwt({ userId: 'u2', tenant_id: 'tenant-a', role: 'staff' });

    const response = await request(app)
      .post('/api/v1/branches/branch-1/services')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ name: 'Haircut', duration_mins: 30, price: 300 });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('FORBIDDEN');
  });

  it('POST /api/v1/branches/:branchId/services returns 404 NOT_FOUND for cross-tenant branchId', async () => {
    const token = signAccessJwt({ userId: 'u1', tenant_id: 'tenant-a', role: 'owner' });
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue(null);

    const response = await request(app)
      .post('/api/v1/branches/branch-from-tenant-b/services')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ name: 'Haircut', duration_mins: 30, price: 300 });

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('PATCH /api/v1/services/:serviceId as owner updates duration_mins, price, and status and returns 200', async () => {
    const tenantId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const serviceDoc = {
      _id: 'svc1',
      tenant_id: tenantId,
      name: 'Haircut',
      duration_mins: 30,
      price: 300,
      status: 'active',
      save: saveMock,
    };
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue(serviceDoc as never);

    const response = await request(app)
      .patch('/api/v1/services/svc1')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ duration_mins: 45, price: 400, status: 'inactive' });

    expect(response.status).toBe(200);
    expect(serviceDoc.duration_mins).toBe(45);
    expect(serviceDoc.price).toBe(400);
    expect(serviceDoc.status).toBe('inactive');
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it('PATCH /api/v1/services/:serviceId with cross-tenant serviceId returns 404 NOT_FOUND', async () => {
    const token = signAccessJwt({ userId: 'u1', tenant_id: 'tenant-a', role: 'owner' });
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue(null);

    const response = await request(app)
      .patch('/api/v1/services/service-from-tenant-b')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ price: 500 });

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('PATCH /api/v1/services/:serviceId strips branch_id and tenant_id from body', async () => {
    const tenantId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });
    const serviceDoc = {
      _id: 'svc1',
      tenant_id: tenantId,
      branch_id: 'branch-1',
      price: 300,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue(serviceDoc as never);
    const updateSpy = vi.spyOn(ServiceService, 'update');

    const response = await request(app)
      .patch('/api/v1/services/svc1')
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({ price: 350, tenant_id: 'other-tenant', branch_id: 'other-branch' });

    expect(response.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(tenantId, 'svc1', { price: 350 });
  });

  it('GET /api/v1/public/branches/:branchId/services returns only active services with exact keys', async () => {
    const branchId = new Types.ObjectId().toString();
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      status: 'active',
    } as never);

    const publicItems = [
      { _id: 'svc1', name: 'Haircut', duration_mins: 30, price: 300 },
    ];
    const sortMock = vi.fn().mockResolvedValue(publicItems);
    const selectMock = vi.fn().mockReturnValue({ sort: sortMock });
    vi.spyOn(ServiceModel, 'find').mockReturnValue({ select: selectMock } as never);

    const response = await request(app).get(
      `/api/v1/public/branches/${branchId}/services`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.services).toEqual([
      { _id: 'svc1', name: 'Haircut', duration_mins: 30, price: 300 },
    ]);
  });

  it('GET /api/v1/public/branches/:branchId/services without Origin header is allowed', async () => {
    const branchId = new Types.ObjectId().toString();
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      status: 'active',
    } as never);
    const sortMock = vi.fn().mockResolvedValue([]);
    const selectMock = vi.fn().mockReturnValue({ sort: sortMock });
    vi.spyOn(ServiceModel, 'find').mockReturnValue({ select: selectMock } as never);

    const response = await request(app).get(
      `/api/v1/public/branches/${branchId}/services`,
    );

    expect(response.status).toBe(200);
  });

  it('POST /api/v1/branches/:branchId/services uses branchId from params and ignores branch_id in body', async () => {
    const tenantId = new Types.ObjectId().toString();
    const paramBranchId = new Types.ObjectId().toString();
    const token = signAccessJwt({ userId: 'u1', tenant_id: tenantId, role: 'owner' });

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: paramBranchId,
      tenant_id: tenantId,
    } as never);
    const createSpy = vi.spyOn(ServiceModel, 'create').mockResolvedValue({
      _id: 'svc1',
      tenant_id: tenantId,
      branch_id: paramBranchId,
      name: 'Haircut',
      duration_mins: 30,
      price: 300,
      status: 'active',
    } as never);

    const response = await request(app)
      .post(`/api/v1/branches/${paramBranchId}/services`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', `${ACCESS_TOKEN_COOKIE}=${token}`)
      .send({
        name: 'Haircut',
        duration_mins: 30,
        price: 300,
        branch_id: 'body-branch-id',
      });

    expect(response.status).toBe(201);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant_id: tenantId,
        branch_id: paramBranchId,
      }),
    );
  });

  it('GET /api/v1/public/branches/:branchId/services returns 404 for unknown or inactive branchId', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValueOnce(null);
    const unknownRes = await request(app).get(
      '/api/v1/public/branches/unknown-branch/services',
    );
    expect(unknownRes.status).toBe(404);
    expect(unknownRes.body.code).toBe('NOT_FOUND');

    vi.spyOn(BranchModel, 'findById').mockResolvedValueOnce({
      _id: 'inactive-branch',
      status: 'inactive',
    } as never);
    const inactiveRes = await request(app).get(
      '/api/v1/public/branches/inactive-branch/services',
    );
    expect(inactiveRes.status).toBe(404);
    expect(inactiveRes.body.code).toBe('NOT_FOUND');
  });
});
