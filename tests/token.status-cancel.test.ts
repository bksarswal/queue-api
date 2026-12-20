import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { getBranchWaitIntelligence } from '../src/modules/token/token.wait.service.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';
import { TokenModel } from '../src/modules/token/token.model.js';

describe('S2-04 getBranchWaitIntelligence targetTokenId', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns this token's customers_ahead, not the branch count", async () => {
    const tenantId = new mongoose.Types.ObjectId().toString();
    const branchId = new mongoose.Types.ObjectId().toString();
    const token1Id = new mongoose.Types.ObjectId();
    const token2Id = new mongoose.Types.ObjectId();
    const token3Id = new mongoose.Types.ObjectId();

    vi.spyOn(StaffModel, 'find').mockResolvedValue([
      {
        _id: new mongoose.Types.ObjectId(),
        name: 'Ramesh',
        status: 'available',
      },
    ] as never);

    vi.spyOn(TokenModel, 'find').mockReturnValue({
      populate: vi.fn().mockReturnValue({
        sort: vi.fn().mockResolvedValue([
          { _id: token1Id, status: 'waiting', service_id: { duration_mins: 20 } },
          { _id: token2Id, status: 'waiting', service_id: { duration_mins: 20 } },
          { _id: token3Id, status: 'waiting', service_id: { duration_mins: 20 } },
        ]),
      }),
    } as never);

    const result = await getBranchWaitIntelligence(
      tenantId,
      branchId,
      token2Id.toString(),
    );

    expect(result.customers_ahead).toBe(1);
    expect(result.estimated_wait_mins).toBe(20);
  });
});

import request from 'supertest';
import { app } from '../src/app.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';
import { CustomerModel } from '../src/modules/customer/customer.model.js';
import * as WaitService from '../src/modules/token/token.wait.service.js';

const validTokenId = 'a'.repeat(32);
const tId = new mongoose.Types.ObjectId();
const bId = new mongoose.Types.ObjectId();
const sId = new mongoose.Types.ObjectId();
const cId = new mongoose.Types.ObjectId();
const tokObjId = new mongoose.Types.ObjectId();

const mockValidTokenAndBranch = () => {
  vi.spyOn(TokenModel, 'findOne').mockResolvedValue({
    _id: tokObjId,
    tokenId: validTokenId,
    tenant_id: tId,
    branch_id: bId,
    service_id: sId,
    customer_id: cId,
    token_number: 'Q-4',
    join_code: 'ABC123',
    status: 'waiting',
  } as never);
  vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
    _id: bId,
    tenant_id: tId,
    status: 'active',
  } as never);
  vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
    _id: sId,
    name: 'Haircut',
  } as never);
  vi.spyOn(WaitService, 'getBranchWaitIntelligence').mockResolvedValue({
    queue_status: 'open',
    estimated_wait_mins: 15,
    customers_ahead: 1,
    fastest_available_staff: null,
    recommended_arrival_time: new Date(),
  });
};

describe('S2-04 POST /api/v1/public/queue/:tokenId/status', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('status returns 200 with the expected shape for a valid tokenId + phone', async () => {
    mockValidTokenAndBranch();
    vi.spyOn(CustomerModel, 'findOne').mockResolvedValue({
      _id: cId,
      phone: '9876543210',
    } as never);

    const res = await request(app)
      .post(`/api/v1/public/queue/${validTokenId}/status`)
      .send({ phone: '9876543210' });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      token_number: 'Q-4',
      status: 'waiting',
      service_name: 'Haircut',
      estimated_wait_mins: 15,
      customers_ahead: 1,
    });
  });

  it('status works with join_code instead of phone', async () => {
    mockValidTokenAndBranch();

    const res = await request(app)
      .post(`/api/v1/public/queue/${validTokenId}/status`)
      .send({ join_code: 'abc123' });

    expect(res.status).toBe(200);
    expect(res.body.data.token_number).toBe('Q-4');
  });

  it('wrong phone returns 404 NOT_FOUND (same body as unknown token)', async () => {
    mockValidTokenAndBranch();
    vi.spyOn(CustomerModel, 'findOne').mockResolvedValue({
      _id: cId,
      phone: '9876543210',
    } as never);

    const wrongPhoneRes = await request(app)
      .post(`/api/v1/public/queue/${validTokenId}/status`)
      .send({ phone: '9999999999' });

    vi.spyOn(TokenModel, 'findOne').mockResolvedValue(null);
    const unknownRes = await request(app)
      .post(`/api/v1/public/queue/${validTokenId}/status`)
      .send({ phone: '9999999999' });

    expect(wrongPhoneRes.status).toBe(404);
    expect(unknownRes.status).toBe(404);
    expect(wrongPhoneRes.body.code).toBe('NOT_FOUND');
    expect(wrongPhoneRes.body).toEqual(unknownRes.body);
  });

  it('malformed tokenId returns 404', async () => {
    const res = await request(app)
      .post('/api/v1/public/queue/not-a-valid-token-id/status')
      .send({ phone: '9876543210' });

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('response has no phone, customer_id or join_code', async () => {
    mockValidTokenAndBranch();
    vi.spyOn(CustomerModel, 'findOne').mockResolvedValue({
      _id: cId,
      phone: '9876543210',
    } as never);

    const res = await request(app)
      .post(`/api/v1/public/queue/${validTokenId}/status`)
      .send({ phone: '9876543210' });

    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('phone');
    expect(res.body.data).not.toHaveProperty('customer_id');
    expect(res.body.data).not.toHaveProperty('join_code');
  });

  it('tenant_id in body is ignored', async () => {
    mockValidTokenAndBranch();

    const res = await request(app)
      .post(`/api/v1/public/queue/${validTokenId}/status`)
      .send({
        join_code: 'ABC123',
        tenant_id: new mongoose.Types.ObjectId().toString(),
      });

    expect(res.status).toBe(200);
    expect(WaitService.getBranchWaitIntelligence).toHaveBeenCalledWith(
      tId.toString(),
      bId.toString(),
      tokObjId.toString(),
    );
  });
});

describe('S2-04 POST /api/v1/public/queue/:tokenId/cancel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('cancel moves waiting -> cancelled and returns 200', async () => {
    mockValidTokenAndBranch();
    vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValue({
      token_number: 'Q-4',
      status: 'cancelled',
    } as never);

    const res = await request(app)
      .post(`/api/v1/public/queue/${validTokenId}/cancel`)
      .send({ join_code: 'ABC123' });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      token_number: 'Q-4',
      status: 'cancelled',
    });
  });

  it('cancel on called, in_service, completed, no_show returns 409 INVALID_QUEUE_TRANSITION', async () => {
    for (const status of ['called', 'in_service', 'completed', 'no_show']) {
      vi.restoreAllMocks();
      vi.spyOn(TokenModel, 'findOne').mockResolvedValue({
        _id: tokObjId,
        tokenId: validTokenId,
        tenant_id: tId,
        branch_id: bId,
        service_id: sId,
        customer_id: cId,
        token_number: 'Q-4',
        join_code: 'ABC123',
        status,
      } as never);
      vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
        _id: bId,
        tenant_id: tId,
        status: 'active',
      } as never);
      vi.spyOn(TokenModel, 'findOneAndUpdate').mockResolvedValue(null);

      const res = await request(app)
        .post(`/api/v1/public/queue/${validTokenId}/cancel`)
        .send({ join_code: 'ABC123' });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('INVALID_QUEUE_TRANSITION');
    }
  });

  it('two concurrent cancels: one returns 200, the other returns 409, no double update', async () => {
    vi.spyOn(TokenModel, 'findOne')
      .mockResolvedValueOnce({
        _id: tokObjId,
        tokenId: validTokenId,
        tenant_id: tId,
        branch_id: bId,
        service_id: sId,
        customer_id: cId,
        token_number: 'Q-4',
        join_code: 'ABC123',
        status: 'waiting',
      } as never)
      .mockResolvedValueOnce({
        _id: tokObjId,
        tokenId: validTokenId,
        tenant_id: tId,
        branch_id: bId,
        service_id: sId,
        customer_id: cId,
        token_number: 'Q-4',
        join_code: 'ABC123',
        status: 'waiting',
      } as never)
      .mockResolvedValueOnce({
        _id: tokObjId,
        tokenId: validTokenId,
        tenant_id: tId,
        branch_id: bId,
        service_id: sId,
        customer_id: cId,
        token_number: 'Q-4',
        join_code: 'ABC123',
        status: 'cancelled',
      } as never);

    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: bId,
      tenant_id: tId,
      status: 'active',
    } as never);

    const updateSpy = vi
      .spyOn(TokenModel, 'findOneAndUpdate')
      .mockResolvedValueOnce({
        token_number: 'Q-4',
        status: 'cancelled',
      } as never)
      .mockResolvedValueOnce(null);

    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/api/v1/public/queue/${validTokenId}/cancel`)
        .send({ join_code: 'ABC123' }),
      request(app)
        .post(`/api/v1/public/queue/${validTokenId}/cancel`)
        .send({ join_code: 'ABC123' }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    expect(updateSpy).toHaveBeenCalledTimes(2);
  });
});
