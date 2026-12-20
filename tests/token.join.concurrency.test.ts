import { describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import { joinQueue } from '../src/modules/token/token.service.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';
import { CustomerModel } from '../src/modules/customer/customer.model.js';
import { TokenCounterModel } from '../src/modules/token/token.counter.model.js';
import { TokenModel } from '../src/modules/token/token.model.js';

const mongoUri = process.env['MONGODB_TEST_URI'];

describe('S2-03 concurrent join integration', () => {
  it.skipIf(!mongoUri)(
    'concurrent joins at the same branch receive distinct Q-N token numbers',
    async () => {
      await mongoose.connect(mongoUri as string);
      const tenantId = new mongoose.Types.ObjectId();
      const branch = await BranchModel.create({
        tenant_id: tenantId,
        name: 'Concurrency Test Branch',
        status: 'active',
      });
      const branchId = branch._id;
      const service = await ServiceModel.create({
        tenant_id: tenantId,
        branch_id: branchId,
        name: 'Haircut',
        duration_mins: 30,
        price: 200,
        status: 'active',
      });

      try {
        const phones = [
          '9876543211',
          '9876543212',
          '9876543213',
          '9876543214',
          '9876543215',
        ];
        const results = await Promise.all(
          phones.map((phone, idx) =>
            joinQueue(branchId.toString(), {
              name: `Customer ${idx}`,
              phone,
              service_id: service._id.toString(),
              dpdp_consent: true,
            }),
          ),
        );

        const tokenNumbers = results.map((r) => r.token_number);
        expect(new Set(tokenNumbers).size).toBe(phones.length);
      }
      finally
      {
        await TokenModel.deleteMany({ branch_id: branchId });
        await TokenCounterModel.deleteMany({ branch_id: branchId });
        await CustomerModel.deleteMany({ tenant_id: tenantId });
        await ServiceModel.deleteMany({ branch_id: branchId });
        await BranchModel.deleteMany({ _id: branchId });
        await mongoose.disconnect();
      }
    },
  );
});
