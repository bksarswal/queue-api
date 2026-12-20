import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { joinQueueBodySchema } from '../src/modules/token/token.validation.js';
import {
  joinQueue,
  getAsiaKolkataDateKey,
} from '../src/modules/token/token.service.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';
import { CustomerModel } from '../src/modules/customer/customer.model.js';
import { TokenCounterModel } from '../src/modules/token/token.counter.model.js';
import { TokenModel } from '../src/modules/token/token.model.js';
import * as WaitService from '../src/modules/token/token.wait.service.js';

const branchId = new mongoose.Types.ObjectId();
const tenantId = new mongoose.Types.ObjectId();
const serviceId = new mongoose.Types.ObjectId();
const customerId = new mongoose.Types.ObjectId();

const validBody = {
  name: 'Rakesh',
  phone: '9876543210',
  service_id: serviceId.toString(),
  dpdp_consent: true as const,
};

describe('S2-03 joinQueue validation & service', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 201 shape with expected public fields', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId,
      name: 'Haircut',
      status: 'active',
    } as never);
    vi.spyOn(CustomerModel, 'findOneAndUpdate').mockResolvedValue({
      _id: customerId,
    } as never);
    vi.spyOn(TokenCounterModel, 'findOneAndUpdate').mockResolvedValue({
      seq: 1,
    } as never);
    vi.spyOn(TokenModel, 'create').mockImplementation(async (doc: unknown) => {
      const d = doc as { tokenId: string; join_code: string; token_number: string };
      return {
        tokenId: d.tokenId,
        join_code: d.join_code,
        token_number: d.token_number,
        status: 'waiting',
      } as never;
    });
    const recTime = new Date('2026-12-20T12:10:00Z');
    vi.spyOn(WaitService, 'getBranchWaitIntelligence').mockResolvedValue({
      queue_status: 'open',
      estimated_wait_mins: 15,
      customers_ahead: 1,
      fastest_available_staff: null,
      recommended_arrival_time: recTime,
    });

    const result = await joinQueue(branchId.toString(), validBody);

    expect(Object.keys(result).sort()).toEqual([
      'estimated_wait_mins',
      'join_code',
      'recommended_arrival_time',
      'service_name',
      'status',
      'tokenId',
      'token_number',
    ]);
    expect(result.token_number).toBe('Q-1');
    expect(result.status).toBe('waiting');
    expect(result.service_name).toBe('Haircut');
    expect(result.estimated_wait_mins).toBe(15);
    expect(result.recommended_arrival_time).toEqual(recTime);
  });

  it('rejects dpdp_consent false or missing in Zod schema', () => {
    const falseRes = joinQueueBodySchema.safeParse({
      ...validBody,
      dpdp_consent: false,
    });
    expect(falseRes.success).toBe(false);

    const missingRes = joinQueueBodySchema.safeParse({
      name: validBody.name,
      phone: validBody.phone,
      service_id: validBody.service_id,
    });
    expect(missingRes.success).toBe(false);
  });

  it('rejects invalid phone format in Zod schema', () => {
    expect(
      joinQueueBodySchema.safeParse({ ...validBody, phone: '12345' }).success,
    ).toBe(false);
    expect(
      joinQueueBodySchema.safeParse({ ...validBody, phone: '5876543210' }).success,
    ).toBe(false);
  });

  it('throws 404 NOT_FOUND for unknown or inactive branch', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValue(null);
    await expect(joinQueue(branchId.toString(), validBody)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });

    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'inactive',
    } as never);
    await expect(joinQueue(branchId.toString(), validBody)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
  });

  it('throws 404 NOT_FOUND when service belongs to another branch or is inactive', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue(null);

    await expect(joinQueue(branchId.toString(), validBody)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
  });

  it('throws 409 QUEUE_TOKEN_ALREADY_ACTIVE when active token exists', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId,
      name: 'Haircut',
      status: 'active',
    } as never);
    vi.spyOn(CustomerModel, 'findOneAndUpdate').mockResolvedValue({
      _id: customerId,
    } as never);
    vi.spyOn(TokenCounterModel, 'findOneAndUpdate').mockResolvedValue({
      seq: 2,
    } as never);
    vi.spyOn(TokenModel, 'create').mockRejectedValue({
      code: 11000,
      keyPattern: { tenant_id: 1, branch_id: 1, customer_id: 1 },
    });

    await expect(joinQueue(branchId.toString(), validBody)).rejects.toMatchObject({
      status: 409,
      code: 'QUEUE_TOKEN_ALREADY_ACTIVE',
    });
  });

  it('computes Asia/Kolkata date_key for daily Q-N reset', () => {
    const beforeMidnightIST = new Date('2026-12-20T18:29:59Z'); // 23:59:59 IST
    const afterMidnightIST = new Date('2026-12-20T18:30:01Z'); // 00:00:01 IST next day
    expect(getAsiaKolkataDateKey(beforeMidnightIST)).toBe('2026-12-20');
    expect(getAsiaKolkataDateKey(afterMidnightIST)).toBe('2026-12-21');
  });

  it('response contains no phone or customer_id', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId,
      name: 'Haircut',
      status: 'active',
    } as never);
    vi.spyOn(CustomerModel, 'findOneAndUpdate').mockResolvedValue({
      _id: customerId,
    } as never);
    vi.spyOn(TokenCounterModel, 'findOneAndUpdate').mockResolvedValue({
      seq: 3,
    } as never);
    vi.spyOn(TokenModel, 'create').mockImplementation(async (doc: unknown) => {
      const d = doc as { tokenId: string; join_code: string; token_number: string };
      return {
        tokenId: d.tokenId,
        join_code: d.join_code,
        token_number: d.token_number,
        status: 'waiting',
      } as never;
    });
    vi.spyOn(WaitService, 'getBranchWaitIntelligence').mockResolvedValue({
      queue_status: 'unavailable',
      estimated_wait_mins: null,
      customers_ahead: 0,
      fastest_available_staff: null,
      recommended_arrival_time: null,
    });

    const result = await joinQueue(branchId.toString(), validBody);
    expect(result).not.toHaveProperty('phone');
    expect(result).not.toHaveProperty('customer_id');
  });

  it('strips tenant_id from body and uses tenant_id from Branch', async () => {
    const parsed = joinQueueBodySchema.parse({
      ...validBody,
      tenant_id: new mongoose.Types.ObjectId().toString(),
    });
    expect(parsed).not.toHaveProperty('tenant_id');
  });

  it('customer upsert E11000 is retried once and succeeds', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId,
      name: 'Haircut',
      status: 'active',
    } as never);
    const upsertSpy = vi
      .spyOn(CustomerModel, 'findOneAndUpdate')
      .mockRejectedValueOnce({ code: 11000 })
      .mockResolvedValueOnce({ _id: customerId } as never);
    vi.spyOn(TokenCounterModel, 'findOneAndUpdate').mockResolvedValue({
      seq: 4,
    } as never);
    vi.spyOn(TokenModel, 'create').mockImplementation(async (doc: unknown) => {
      const d = doc as { tokenId: string; join_code: string; token_number: string };
      return {
        tokenId: d.tokenId,
        join_code: d.join_code,
        token_number: d.token_number,
        status: 'waiting',
      } as never;
    });
    vi.spyOn(WaitService, 'getBranchWaitIntelligence').mockResolvedValue({
      queue_status: 'open',
      estimated_wait_mins: 10,
      customers_ahead: 0,
      fastest_available_staff: null,
      recommended_arrival_time: new Date(),
    });

    const result = await joinQueue(branchId.toString(), validBody);
    expect(upsertSpy).toHaveBeenCalledTimes(2);
    expect(result.token_number).toBe('Q-4');
  });

  it('join_code E11000 retries and succeeds on the second attempt', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId,
      name: 'Haircut',
      status: 'active',
    } as never);
    vi.spyOn(CustomerModel, 'findOneAndUpdate').mockResolvedValue({
      _id: customerId,
    } as never);
    vi.spyOn(TokenCounterModel, 'findOneAndUpdate').mockResolvedValue({
      seq: 5,
    } as never);
    const createSpy = vi
      .spyOn(TokenModel, 'create')
      .mockRejectedValueOnce({
        code: 11000,
        keyPattern: { branch_id: 1, join_code: 1 },
      })
      .mockImplementationOnce(async (doc: unknown) => {
        const d = doc as { tokenId: string; join_code: string; token_number: string };
        return {
          tokenId: d.tokenId,
          join_code: d.join_code,
          token_number: d.token_number,
          status: 'waiting',
        } as never;
      });
    vi.spyOn(WaitService, 'getBranchWaitIntelligence').mockResolvedValue({
      queue_status: 'open',
      estimated_wait_mins: 10,
      customers_ahead: 0,
      fastest_available_staff: null,
      recommended_arrival_time: new Date(),
    });

    const result = await joinQueue(branchId.toString(), validBody);
    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(result.token_number).toBe('Q-5');
  });

  it('E11000 on an unknown index is not mapped to 409', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId,
      name: 'Haircut',
      status: 'active',
    } as never);
    vi.spyOn(CustomerModel, 'findOneAndUpdate').mockResolvedValue({
      _id: customerId,
    } as never);
    vi.spyOn(TokenCounterModel, 'findOneAndUpdate').mockResolvedValue({
      seq: 6,
    } as never);
    vi.spyOn(TokenModel, 'create').mockRejectedValue({
      code: 11000,
      keyPattern: { some_other_field: 1 },
    });

    await expect(joinQueue(branchId.toString(), validBody)).rejects.toMatchObject({
      code: 11000,
    });
  });
});
