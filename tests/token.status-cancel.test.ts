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
