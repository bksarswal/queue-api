import { describe, it, expect } from 'vitest';
import { TokenModel } from '../src/modules/token/token.model.js';

describe('S2-05 TokenModel staff queue indexes', () => {
  it('defines partial unique index on (tenant_id, branch_id, staff_id) for called and in_service', () => {
    const indexes = TokenModel.schema.indexes();
    const staffIndex = indexes.find(([fields]) => {
      const keys = Object.keys(fields);
      return (
        keys.length === 3 &&
        fields['tenant_id'] === 1 &&
        fields['branch_id'] === 1 &&
        fields['staff_id'] === 1
      );
    });

    expect(staffIndex).toBeDefined();
    expect(staffIndex?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: {
        status: { $in: ['called', 'in_service'] },
      },
    });
  });
});

import { vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';

const tenantId = new mongoose.Types.ObjectId();
const otherTenantId = new mongoose.Types.ObjectId();
const branchId = new mongoose.Types.ObjectId();
const staffUserId = new mongoose.Types.ObjectId();
const ownerUserId = new mongoose.Types.ObjectId();

const signCookie = (userId: string, role: 'owner' | 'staff', tId: string) => {
  const token = jwt.sign(
    { userId, role, tenant_id: tId, must_change_password: false },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' },
  );
  return `access_token=${token}`;
};

describe('S2-05 GET /api/v1/branches/:branchId/queue/current', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET current returns branch tokens and no phone, customer_id, tokenId or join_code', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);

    vi.spyOn(TokenModel, 'find').mockReturnValue({
      populate: vi.fn().mockReturnValue({
        sort: vi.fn().mockResolvedValue([
          {
            token_number: 'Q-1',
            status: 'waiting',
            service_id: { name: 'Haircut' },
            staff_id: undefined,
            called_at: undefined,
            started_at: undefined,
            phone: '9876543210',
            customer_id: new mongoose.Types.ObjectId(),
            tokenId: 'secret-token-id',
            join_code: 'XYZ123',
          },
        ]),
      }),
    } as never);

    const res = await request(app)
      .get(`/api/v1/branches/${branchId.toString()}/queue/current`)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toEqual({
      token_number: 'Q-1',
      status: 'waiting',
      service_name: 'Haircut',
      staff_id: null,
      called_at: null,
      started_at: null,
    });
    expect(res.body.data[0]).not.toHaveProperty('phone');
    expect(res.body.data[0]).not.toHaveProperty('customer_id');
    expect(res.body.data[0]).not.toHaveProperty('tokenId');
    expect(res.body.data[0]).not.toHaveProperty('join_code');
  });

  it("GET current with another tenant's branchId returns 404", async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/v1/branches/${branchId.toString()}/queue/current`)
      .set('Cookie', signCookie(ownerUserId.toString(), 'owner', otherTenantId.toString()));

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });
});

import { StaffModel } from '../src/modules/staff/staff.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';

const staffId1 = new mongoose.Types.ObjectId();
const staffId2 = new mongoose.Types.ObjectId();
const staffUserId2 = new mongoose.Types.ObjectId();
const serviceId1 = new mongoose.Types.ObjectId();

describe('S2-05 POST /api/v1/branches/:branchId/queue/call-next', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('call-next assigns the oldest waiting token and sets staff_id, called_at', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'available',
    } as never);
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue(null);
    const calledAt = new Date();
    const updateSpy = vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValue({
      token_number: 'Q-1',
      status: 'called',
      service_id: serviceId1,
      called_at: calledAt,
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId1,
      name: 'Haircut',
    } as never);

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      token_number: 'Q-1',
      status: 'called',
      service_name: 'Haircut',
      called_at: calledAt.toISOString(),
      started_at: null,
      completed_at: null,
    });
    expect(updateSpy).toHaveBeenCalledWith(
      { tenant_id: tenantId.toString(), branch_id: branchId.toString(), status: 'waiting' },
      expect.objectContaining({ $set: expect.objectContaining({ status: 'called', staff_id: staffId1 }) }),
      { sort: { createdAt: 1 }, new: true },
    );
  });

  it('body tenant_id is ignored', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'available',
    } as never);
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue(null);
    const updateSpy = vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValue({
      token_number: 'Q-1',
      status: 'called',
      service_id: serviceId1,
      called_at: new Date(),
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId1,
      name: 'Haircut',
    } as never);

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()))
      .send({ tenant_id: otherTenantId.toString() });

    expect(res.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(
      { tenant_id: tenantId.toString(), branch_id: branchId.toString(), status: 'waiting' },
      expect.anything(),
      expect.anything(),
    );
  });

  it('call-next with no waiting tokens returns 200 with data null', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'available',
    } as never);
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue(null);
    vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValue(null);

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()));

    expect(res.status).toBe(200);
    expect(res.body.data).toBeNull();
  });

  it('two concurrent call-next calls: each gets a different token', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne')
      .mockResolvedValueOnce({ _id: staffId1, status: 'available' } as never)
      .mockResolvedValueOnce({ _id: staffId2, status: 'available' } as never);
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue(null);
    vi.spyOn(TokenModel, 'findOneAndUpdate')
      .mockResolvedValueOnce({
        token_number: 'Q-1',
        status: 'called',
        service_id: serviceId1,
        called_at: new Date(),
      } as never)
      .mockResolvedValueOnce({
        token_number: 'Q-2',
        status: 'called',
        service_id: serviceId1,
        called_at: new Date(),
      } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId1,
      name: 'Haircut',
    } as never);

    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
        .set('Origin', env.CLIENT_URL)
        .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString())),
      request(app)
        .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
        .set('Origin', env.CLIENT_URL)
        .set('Cookie', signCookie(staffUserId2.toString(), 'staff', tenantId.toString())),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(res1.body.data.token_number).not.toBe(res2.body.data.token_number);
  });

  it('two concurrent call-next by the same staff: one gets a token, the other gets 409', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'available',
    } as never);
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue(null);
    vi.spyOn(TokenModel, 'findOneAndUpdate')
      .mockResolvedValueOnce({
        token_number: 'Q-1',
        status: 'called',
        service_id: serviceId1,
        called_at: new Date(),
      } as never)
      .mockRejectedValueOnce({
        code: 11000,
        keyPattern: { tenant_id: 1, branch_id: 1, staff_id: 1 },
      });
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId1,
      name: 'Haircut',
    } as never);

    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
        .set('Origin', env.CLIENT_URL)
        .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString())),
      request(app)
        .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
        .set('Origin', env.CLIENT_URL)
        .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString())),
    ]);

    expect([res1.status, res2.status].sort((a, b) => a - b)).toEqual([200, 409]);
  });

  it('call-next returns 409 when staff has an in_service token', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'busy',
    } as never);
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue({
      status: 'in_service',
    } as never);

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()));

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('INVALID_QUEUE_TRANSITION');
  });

  it('call-next by on_break staff returns 409', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'on_break',
    } as never);

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()));

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('INVALID_QUEUE_TRANSITION');
  });

  it('call-next by a user with no Staff record returns 403 FORBIDDEN', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue(null);

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(ownerUserId.toString(), 'owner', tenantId.toString()));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('POST without Origin header returns 403 FORBIDDEN (verifyOrigin)', async () => {
    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/queue/call-next`)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });
});

const validTokenId = 'b'.repeat(32);

describe('S2-05 PATCH /api/v1/queue/:tokenId/status', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('PATCH called -> in_service sets started_at', async () => {
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue({
      tokenId: validTokenId,
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId1,
      staff_id: staffId1,
      status: 'called',
    } as never);
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'available',
    } as never);
    const startedAt = new Date();
    vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValue({
      token_number: 'Q-1',
      status: 'in_service',
      service_id: serviceId1,
      started_at: startedAt,
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId1,
      name: 'Haircut',
    } as never);

    const res = await request(app)
      .patch(`/api/v1/queue/${validTokenId}/status`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()))
      .send({ status: 'in_service' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('in_service');
    expect(res.body.data.started_at).toBe(startedAt.toISOString());
  });

  it('PATCH in_service -> completed sets completed_at', async () => {
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue({
      tokenId: validTokenId,
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId1,
      staff_id: staffId1,
      status: 'in_service',
    } as never);
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'busy',
    } as never);
    const completedAt = new Date();
    vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValue({
      token_number: 'Q-1',
      status: 'completed',
      service_id: serviceId1,
      completed_at: completedAt,
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId1,
      name: 'Haircut',
    } as never);

    const res = await request(app)
      .patch(`/api/v1/queue/${validTokenId}/status`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()))
      .send({ status: 'completed' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('completed');
    expect(res.body.data.completed_at).toBe(completedAt.toISOString());
  });

  it('PATCH in_service -> completed works on an inactive branch', async () => {
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue({
      tokenId: validTokenId,
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId1,
      staff_id: staffId1,
      status: 'in_service',
    } as never);
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'inactive',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'busy',
    } as never);
    vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValue({
      token_number: 'Q-1',
      status: 'completed',
      service_id: serviceId1,
      completed_at: new Date(),
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId1,
      name: 'Haircut',
    } as never);

    const res = await request(app)
      .patch(`/api/v1/queue/${validTokenId}/status`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()))
      .send({ status: 'completed' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('completed');
  });

  it('PATCH called -> no_show before 5 min returns 409 INVALID_QUEUE_TRANSITION; after 5 min returns 200', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'available',
    } as never);

    vi.spyOn(TokenModel, 'findOne').mockResolvedValueOnce({
      tokenId: validTokenId,
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId1,
      staff_id: staffId1,
      status: 'called',
      called_at: new Date(Date.now() - 2 * 60 * 1000),
    } as never);

    const earlyRes = await request(app)
      .patch(`/api/v1/queue/${validTokenId}/status`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()))
      .send({ status: 'no_show' });

    expect(earlyRes.status).toBe(409);
    expect(earlyRes.body.code).toBe('INVALID_QUEUE_TRANSITION');

    vi.spyOn(TokenModel, 'findOne').mockResolvedValueOnce({
      tokenId: validTokenId,
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId1,
      staff_id: staffId1,
      status: 'called',
      called_at: new Date(Date.now() - 6 * 60 * 1000),
    } as never);
    vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValueOnce({
      token_number: 'Q-1',
      status: 'no_show',
      service_id: serviceId1,
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId1,
      name: 'Haircut',
    } as never);

    const lateRes = await request(app)
      .patch(`/api/v1/queue/${validTokenId}/status`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()))
      .send({ status: 'no_show' });

    expect(lateRes.status).toBe(200);
    expect(lateRes.body.data.status).toBe('no_show');
  });

  it('PATCH any other transition (e.g. waiting -> completed) returns 409', async () => {
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue({
      tokenId: validTokenId,
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId1,
      staff_id: staffId1,
      status: 'waiting',
    } as never);
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'available',
    } as never);
    vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValue(null);

    const res = await request(app)
      .patch(`/api/v1/queue/${validTokenId}/status`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()))
      .send({ status: 'completed' });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('INVALID_QUEUE_TRANSITION');
  });

  it('staff PATCHes a token assigned to another staff returns 403 FORBIDDEN', async () => {
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue({
      tokenId: validTokenId,
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId1,
      staff_id: staffId2,
      status: 'called',
    } as never);
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue({
      _id: staffId1,
      status: 'available',
    } as never);

    const res = await request(app)
      .patch(`/api/v1/queue/${validTokenId}/status`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(staffUserId.toString(), 'staff', tenantId.toString()))
      .send({ status: 'in_service' });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('owner PATCHes any token in branch returns 200', async () => {
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue({
      tokenId: validTokenId,
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId1,
      staff_id: staffId2,
      status: 'called',
    } as never);
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValue({
      token_number: 'Q-1',
      status: 'in_service',
      service_id: serviceId1,
      started_at: new Date(),
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId1,
      name: 'Haircut',
    } as never);

    const res = await request(app)
      .patch(`/api/v1/queue/${validTokenId}/status`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie(ownerUserId.toString(), 'owner', tenantId.toString()))
      .send({ status: 'in_service' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('in_service');
  });
});
