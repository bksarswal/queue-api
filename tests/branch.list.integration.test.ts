import { describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import { listForUser } from '../src/modules/branch/branch.service.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';

const mongoUri = process.env['MONGODB_TEST_URI'];

describe('GET /api/v1/branches integration', () => {
  it.skipIf(!mongoUri)(
    'owner gets only their tenant active branches and staff gets only their own branch',
    async () => {
      await mongoose.connect(mongoUri as string);
      const tenant1 = new mongoose.Types.ObjectId();
      const tenant2 = new mongoose.Types.ObjectId();
      const owner1 = new mongoose.Types.ObjectId();
      const staffUser1 = new mongoose.Types.ObjectId();

      try {
        const branchA = await BranchModel.create({
          tenant_id: tenant1,
          name: 'Branch A',
          status: 'active',
        });
        await BranchModel.create({
          tenant_id: tenant1,
          name: 'Branch B',
          status: 'active',
        });
        const branchOther = await BranchModel.create({
          tenant_id: tenant2,
          name: 'Other Tenant Branch',
          status: 'active',
        });

        await StaffModel.create({
          tenant_id: tenant1,
          branch_id: branchA._id,
          user_id: staffUser1,
          name: 'Ramesh',
          role: 'staff',
          status: 'available',
        });

        const ownerBranches = await listForUser(
          tenant1.toString(),
          owner1.toString(),
          'owner',
        );
        const ownerNames = ownerBranches.map((b) => b.name);
        expect(ownerNames).toContain('Branch A');
        expect(ownerNames).toContain('Branch B');
        expect(ownerNames).not.toContain(branchOther.name);

        const staffBranches = await listForUser(
          tenant1.toString(),
          staffUser1.toString(),
          'staff',
        );
        expect(staffBranches).toHaveLength(1);
        expect(staffBranches[0]?.name).toBe('Branch A');
      }
      finally
      {
        await StaffModel.deleteMany({ tenant_id: { $in: [tenant1, tenant2] } });
        await BranchModel.deleteMany({ tenant_id: { $in: [tenant1, tenant2] } });
        await mongoose.disconnect();
      }
    },
  );
});
