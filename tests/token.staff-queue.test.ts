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
