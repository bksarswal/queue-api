import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';
import { CustomerModel } from '../src/modules/customer/customer.model.js';
import { AppointmentModel } from '../src/modules/appointment/appointment.model.js';
import { SlotCapacityModel } from '../src/modules/appointment/slot-capacity.model.js';

const TEST_URI = process.env['MONGODB_TEST_URI'];

describe.skipIf(!TEST_URI)('Appointment Manage Integration (real MongoDB)', () => {
  let tenantId: mongoose.Types.ObjectId;
  let branchId: mongoose.Types.ObjectId;
  let serviceId: mongoose.Types.ObjectId;
  let customerId: mongoose.Types.ObjectId;

  function makeOwnerCookie(tId: mongoose.Types.ObjectId) {
    const token = jwt.sign(
      {
        userId: new mongoose.Types.ObjectId().toString(),
        tenant_id: tId.toString(),
        role: 'owner',
        must_change_password: false,
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' },
    );
    return `access_token=${token}`;
  }

  beforeAll(async () => {
    await mongoose.connect(TEST_URI!);
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      BranchModel.deleteMany({}),
      ServiceModel.deleteMany({}),
      CustomerModel.deleteMany({}),
      AppointmentModel.deleteMany({}),
      SlotCapacityModel.deleteMany({}),
    ]);

    tenantId = new mongoose.Types.ObjectId();
    const branch = await BranchModel.create({
      tenant_id: tenantId,
      name: 'Main Salon',
      status: 'active',
    });
    branchId = branch._id as mongoose.Types.ObjectId;

    const service = await ServiceModel.create({
      tenant_id: tenantId,
      branch_id: branchId,
      name: 'Haircut',
      duration_mins: 30,
      price: 300,
      status: 'active',
    });
    serviceId = service._id as mongoose.Types.ObjectId;

    const customer = await CustomerModel.create({
      tenant_id: tenantId,
      name: 'Asha',
      phone: '9876543210',
      dpdp_consent_at: new Date(),
    });
    customerId = customer._id as mongoose.Types.ObjectId;
  });

  it('public cancel decrements booked_count atomically', async () => {
    const slotStart = new Date('2026-12-30T10:00:00.000Z');
    await SlotCapacityModel.create({
      tenant_id: tenantId,
      branch_id: branchId,
      slot_start: slotStart,
      capacity: 2,
      booked_count: 1,
    });
    const appt = await AppointmentModel.create({
      appointmentId: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId,
      customer_id: customerId,
      slot_start: slotStart,
      status: 'booked',
      booking_code: 'ABC123',
    });

    const res = await request(app)
      .post(`/api/v1/public/appointments/${appt.appointmentId}/cancel`)
      .send({ booking_code: 'ABC123' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('cancelled');

    const cap = await SlotCapacityModel.findOne({ branch_id: branchId, slot_start: slotStart });
    expect(cap?.booked_count).toBe(0);
  });

  it('owner cancel decrements booked_count atomically', async () => {
    const slotStart = new Date('2026-12-30T11:00:00.000Z');
    await SlotCapacityModel.create({
      tenant_id: tenantId,
      branch_id: branchId,
      slot_start: slotStart,
      capacity: 2,
      booked_count: 1,
    });
    const appt = await AppointmentModel.create({
      appointmentId: 'b1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId,
      customer_id: customerId,
      slot_start: slotStart,
      status: 'booked',
      booking_code: 'DEF456',
    });

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/appointments/${appt.appointmentId}/cancel`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', makeOwnerCookie(tenantId));

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('cancelled');

    const cap = await SlotCapacityModel.findOne({ branch_id: branchId, slot_start: slotStart });
    expect(cap?.booked_count).toBe(0);
  });

  it('concurrent public cancel: one returns 200, the other 409, booked_count decremented once', async () => {
    const slotStart = new Date('2026-12-30T12:00:00.000Z');
    await SlotCapacityModel.create({
      tenant_id: tenantId,
      branch_id: branchId,
      slot_start: slotStart,
      capacity: 2,
      booked_count: 2,
    });
    const appt = await AppointmentModel.create({
      appointmentId: 'c1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId,
      customer_id: customerId,
      slot_start: slotStart,
      status: 'booked',
      booking_code: 'GHI789',
    });

    const [r1, r2] = await Promise.all([
      request(app).post(`/api/v1/public/appointments/${appt.appointmentId}/cancel`).send({ booking_code: 'GHI789' }),
      request(app).post(`/api/v1/public/appointments/${appt.appointmentId}/cancel`).send({ booking_code: 'GHI789' }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const cap = await SlotCapacityModel.findOne({ branch_id: branchId, slot_start: slotStart });
    expect(cap?.booked_count).toBe(1);
  });

  it('owner no-show after 15-min grace period sets no_show and decrements booked_count', async () => {
    const slotStart = new Date(Date.now() - 20 * 60 * 1000);
    await SlotCapacityModel.create({
      tenant_id: tenantId,
      branch_id: branchId,
      slot_start: slotStart,
      capacity: 2,
      booked_count: 1,
    });
    const appt = await AppointmentModel.create({
      appointmentId: 'd1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId,
      customer_id: customerId,
      slot_start: slotStart,
      status: 'booked',
      booking_code: 'JKL012',
    });

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/appointments/${appt.appointmentId}/no-show`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', makeOwnerCookie(tenantId));

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('no_show');

    const cap = await SlotCapacityModel.findOne({ branch_id: branchId, slot_start: slotStart });
    expect(cap?.booked_count).toBe(0);
  });

  it('transaction rollback: if booked_count is 0, cancel aborts and appointment stays booked', async () => {
    const slotStart = new Date('2026-12-30T14:00:00.000Z');
    await SlotCapacityModel.create({
      tenant_id: tenantId,
      branch_id: branchId,
      slot_start: slotStart,
      capacity: 2,
      booked_count: 0,
    });
    const appt = await AppointmentModel.create({
      appointmentId: 'e1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId,
      customer_id: customerId,
      slot_start: slotStart,
      status: 'booked',
      booking_code: 'MNO345',
    });

    const res = await request(app)
      .post(`/api/v1/public/appointments/${appt.appointmentId}/cancel`)
      .send({ booking_code: 'MNO345' });

    expect(res.status).toBe(500);
    const reloaded = await AppointmentModel.findById(appt._id);
    expect(reloaded?.status).toBe('booked');
  });

  it('owner list isolates by tenant and Asia/Kolkata day boundary', async () => {
    const otherTenant = new mongoose.Types.ObjectId();
    await AppointmentModel.create({
      appointmentId: 'f1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: serviceId,
      customer_id: customerId,
      slot_start: new Date('2026-12-30T18:00:00.000Z'), // 23:30 IST on 2026-12-30
      status: 'booked',
      booking_code: 'PQR678',
    });
    await AppointmentModel.create({
      appointmentId: '01b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      tenant_id: otherTenant,
      branch_id: branchId,
      service_id: serviceId,
      customer_id: customerId,
      slot_start: new Date('2026-12-30T18:00:00.000Z'),
      status: 'booked',
      booking_code: 'STU901',
    });

    const res = await request(app)
      .get(`/api/v1/branches/${branchId.toString()}/appointments?date=2026-12-30`)
      .set('Cookie', makeOwnerCookie(tenantId));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].appointmentId).toBe('f1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4');
  });
});
