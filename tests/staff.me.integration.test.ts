import { describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import { getMe } from '../src/modules/staff/staff.service.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';

const mongoUri = process.env['MONGODB_TEST_URI'];

describe('GET /api/v1/staff/me integration', () => {
  it.skipIf(!mongoUri)(
    'staff of tenant A cannot get tenant B record and inactive staff returns status inactive',
    async () => {
      await mongoose.connect(mongoUri as string);
      const tenantA = new mongoose.Types.ObjectId();
      const tenantB = new mongoose.Types.ObjectId();
      const branchA = new mongoose.Types.ObjectId();
      const branchB = new mongoose.Types.ObjectId();
      const userA = new mongoose.Types.ObjectId();
      const userB = new mongoose.Types.ObjectId();

      try {
        await StaffModel.create({
          tenant_id: tenantA,
          branch_id: branchA,
          user_id: userA,
          name: 'Staff A',
          role: 'staff',
          status: 'inactive',
        });
        await StaffModel.create({
          tenant_id: tenantB,
          branch_id: branchB,
          user_id: userB,
          name: 'Staff B',
          role: 'staff',
          status: 'available',
        });

        const meA = await getMe(tenantA.toString(), userA.toString());
        expect(meA.branch_id).toBe(branchA.toString());
        expect(meA.status).toBe('inactive');

        await expect(
          getMe(tenantA.toString(), userB.toString()),
        ).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
      }
      finally
      {
        await StaffModel.deleteMany({ tenant_id: { $in: [tenantA, tenantB] } });
        await mongoose.disconnect();
      }
    },
  );
});
