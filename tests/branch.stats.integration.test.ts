import { describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import { getTodayStats } from '../src/modules/branch/branch.service.js';
import { getAsiaKolkataDayRange } from '../src/utils/date.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { TokenModel } from '../src/modules/token/token.model.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';

const mongoUri = process.env['MONGODB_TEST_URI'];

describe('S3-01 stats/today integration', () => {
  it.skipIf(!mongoUri)(
    'counts served by completed_at, no_show by called_at, and avg_wait_mins by started_at in Asia/Kolkata day',
    async () => {
      await mongoose.connect(mongoUri as string);
      const tenantId = new mongoose.Types.ObjectId();
      const branch = await BranchModel.create({
        tenant_id: tenantId,
        name: 'Stats Test Branch',
        status: 'active',
      });
      const branchId = branch._id;
      const serviceId = new mongoose.Types.ObjectId();
      const customerId = new mongoose.Types.ObjectId();

      const { startUtc, endUtc } = getAsiaKolkataDayRange();
      const yesterday = new Date(startUtc.getTime() - 60 * 60 * 1000);
      const todayMid = new Date(startUtc.getTime() + 60 * 60 * 1000);
      const tomorrow = new Date(endUtc.getTime() + 60 * 60 * 1000);

      try {
        await StaffModel.create({
          tenant_id: tenantId,
          branch_id: branchId,
          name: 'Ramesh',
          role: 'staff',
          status: 'available',
        });

        // 1. Joined yesterday, completed today -> counts in served_count
        await TokenModel.create({
          tenant_id: tenantId,
          branch_id: branchId,
          service_id: serviceId,
          customer_id: customerId,
          token_number: 'Q-1',
          tokenId: 'a'.repeat(32),
          join_code: 'AAA111',
          status: 'completed',
          completed_at: todayMid,
          createdAt: yesterday,
        });

        // 2. Joined today, completed tomorrow -> does NOT count in served_count
        await TokenModel.create({
          tenant_id: tenantId,
          branch_id: branchId,
          service_id: serviceId,
          customer_id: customerId,
          token_number: 'Q-2',
          tokenId: 'b'.repeat(32),
          join_code: 'BBB222',
          status: 'completed',
          completed_at: tomorrow,
          createdAt: todayMid,
        });

        // 3. no_show with called_at today -> counts in no_show_count
        await TokenModel.create({
          tenant_id: tenantId,
          branch_id: branchId,
          service_id: serviceId,
          customer_id: customerId,
          token_number: 'Q-3',
          tokenId: 'c'.repeat(32),
          join_code: 'CCC333',
          status: 'no_show',
          called_at: todayMid,
        });

        // 4. Joined yesterday, started_at today -> counts in avg_wait_mins only
        await TokenModel.create({
          tenant_id: tenantId,
          branch_id: branchId,
          service_id: serviceId,
          customer_id: customerId,
          token_number: 'Q-4',
          tokenId: 'd'.repeat(32),
          join_code: 'DDD444',
          status: 'in_service',
          started_at: todayMid,
          createdAt: new Date(todayMid.getTime() - 10 * 60 * 1000),
        });

        const stats = await getTodayStats(tenantId.toString(), branchId.toString());
        expect(stats.served_count).toBe(1);
        expect(stats.no_show_count).toBe(1);
        expect(stats.avg_wait_mins).toBe(10);
        expect(stats.staff_summary.available).toBe(1);
      }
      finally
      {
        await TokenModel.deleteMany({ branch_id: branchId });
        await StaffModel.deleteMany({ branch_id: branchId });
        await BranchModel.deleteMany({ _id: branchId });
        await mongoose.disconnect();
      }
    },
  );
});
