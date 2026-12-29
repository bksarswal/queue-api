import { describe, it, expect, vi } from 'vitest';
import mongoose from 'mongoose';
import { bookAppointment } from '../src/modules/appointment/appointment.service.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';
import { CustomerModel } from '../src/modules/customer/customer.model.js';
import { SlotCapacityModel } from '../src/modules/appointment/slot-capacity.model.js';
import { AppointmentModel } from '../src/modules/appointment/appointment.model.js';

const mongoUri = process.env['MONGODB_TEST_URI'];

describe('S3-05a Appointment Capacity Integration', () => {
  it.skipIf(!mongoUri)(
    'enforces capacity N, handles concurrent race, and compensates on insert failure',
    async () => {
      await mongoose.connect(mongoUri as string);
      const tenantId = new mongoose.Types.ObjectId();
      const branch = await BranchModel.create({
        tenant_id: tenantId,
        name: 'Capacity Test Branch',
        status: 'active',
      });
      const service = await ServiceModel.create({
        tenant_id: tenantId,
        branch_id: branch._id,
        name: 'Haircut',
        duration_mins: 30,
        price: 200,
        status: 'active',
      });
      await StaffModel.create({
        tenant_id: tenantId,
        branch_id: branch._id,
        name: 'Ramesh',
        role: 'staff',
        status: 'available',
      });

      const slotStart = '2026-12-30T11:00:00+05:30';

      try {
        // Concurrent race: 2 parallel bookings for capacity 1 -> exactly one succeeds
        const results = await Promise.allSettled([
          bookAppointment(branch._id.toString(), {
            name: 'Cust 1',
            phone: '9876543211',
            service_id: service._id.toString(),
            slot_start: slotStart,
            dpdp_consent: true,
          }),
          bookAppointment(branch._id.toString(), {
            name: 'Cust 2',
            phone: '9876543212',
            service_id: service._id.toString(),
            slot_start: slotStart,
            dpdp_consent: true,
          }),
        ]);

        const fulfilled = results.filter((r) => r.status === 'fulfilled');
        const rejected = results.filter((r) => r.status === 'rejected');
        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);

        // Failed appointment insert releases the seat
        const slot2 = '2026-12-30T12:00:00+05:30';
        const createSpy = vi
          .spyOn(AppointmentModel, 'create')
          .mockRejectedValueOnce(new Error('DB write failed'));

        await expect(
          bookAppointment(branch._id.toString(), {
            name: 'Cust 3',
            phone: '9876543213',
            service_id: service._id.toString(),
            slot_start: slot2,
            dpdp_consent: true,
          }),
        ).rejects.toThrow('DB write failed');
        createSpy.mockRestore();

        const capDoc = await SlotCapacityModel.findOne({
          branch_id: branch._id,
          slot_start: new Date(slot2),
        });
        expect(capDoc?.booked_count).toBe(0);
      }
      finally
      {
        await AppointmentModel.deleteMany({ branch_id: branch._id });
        await SlotCapacityModel.deleteMany({ branch_id: branch._id });
        await CustomerModel.deleteMany({ tenant_id: tenantId });
        await StaffModel.deleteMany({ branch_id: branch._id });
        await ServiceModel.deleteMany({ branch_id: branch._id });
        await BranchModel.deleteMany({ _id: branch._id });
        await mongoose.disconnect();
      }
    },
  );
});
