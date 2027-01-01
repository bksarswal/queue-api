import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';
import { CustomerModel } from '../src/modules/customer/customer.model.js';
import { AppointmentModel } from '../src/modules/appointment/appointment.model.js';

vi.mock('../src/modules/branch/branch.model.js');
vi.mock('../src/modules/service/service.model.js');
vi.mock('../src/modules/customer/customer.model.js');
vi.mock('../src/modules/appointment/appointment.model.js');
vi.mock('../src/modules/appointment/slot-capacity.model.js');

const TENANT_ID = new mongoose.Types.ObjectId();
const BRANCH_ID = new mongoose.Types.ObjectId();
const SERVICE_ID = new mongoose.Types.ObjectId();
const CUSTOMER_ID = new mongoose.Types.ObjectId();
const APPOINTMENT_ID = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';

function makeOwnerCookie() {
  const token = jwt.sign(
    {
      userId: new mongoose.Types.ObjectId().toString(),
      tenant_id: TENANT_ID.toString(),
      role: 'owner',
      must_change_password: false,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '1h' },
  );
  return `access_token=${token}`;
}

describe('Appointment Manage Endpoints (mocked)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('public status with valid phone returns 200', async () => {
    vi.mocked(AppointmentModel.findOne).mockResolvedValue({
      _id: APPOINTMENT_ID,
      appointmentId: APPOINTMENT_ID,
      tenant_id: TENANT_ID,
      branch_id: BRANCH_ID,
      service_id: SERVICE_ID,
      customer_id: CUSTOMER_ID,
      slot_start: new Date('2026-12-30T10:00:00.000Z'),
      status: 'booked',
      booking_code: 'ABC123',
    } as never);
    vi.mocked(BranchModel.findOne).mockReturnValue({
      select: vi.fn().mockResolvedValue({ _id: BRANCH_ID }),
    } as never);
    vi.mocked(CustomerModel.findOne).mockReturnValue({
      select: vi.fn().mockResolvedValue({ phone: '9876543210' }),
    } as never);
    vi.mocked(ServiceModel.findById).mockReturnValue({
      select: vi.fn().mockResolvedValue({ name: 'Haircut' }),
    } as never);

    const res = await request(app)
      .post(`/api/v1/public/appointments/${APPOINTMENT_ID}/status`)
      .send({ phone: '9876543210' });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      appointmentId: APPOINTMENT_ID,
      status: 'booked',
      slot_start: '2026-12-30T10:00:00.000Z',
      service_name: 'Haircut',
    });
  });

  it('public status with valid booking_code (case-insensitive) returns 200', async () => {
    vi.mocked(AppointmentModel.findOne).mockResolvedValue({
      _id: APPOINTMENT_ID,
      appointmentId: APPOINTMENT_ID,
      tenant_id: TENANT_ID,
      branch_id: BRANCH_ID,
      service_id: SERVICE_ID,
      customer_id: CUSTOMER_ID,
      slot_start: new Date('2026-12-30T10:00:00.000Z'),
      status: 'booked',
      booking_code: 'ABC123',
    } as never);
    vi.mocked(BranchModel.findOne).mockReturnValue({
      select: vi.fn().mockResolvedValue({ _id: BRANCH_ID }),
    } as never);
    vi.mocked(ServiceModel.findById).mockReturnValue({
      select: vi.fn().mockResolvedValue({ name: 'Haircut' }),
    } as never);

    const res = await request(app)
      .post(`/api/v1/public/appointments/${APPOINTMENT_ID}/status`)
      .send({ booking_code: 'abc123' });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('booked');
  });

  it('public status with wrong proof returns 404 NOT_FOUND', async () => {
    vi.mocked(AppointmentModel.findOne).mockResolvedValue({
      _id: APPOINTMENT_ID,
      appointmentId: APPOINTMENT_ID,
      tenant_id: TENANT_ID,
      branch_id: BRANCH_ID,
      service_id: SERVICE_ID,
      customer_id: CUSTOMER_ID,
      slot_start: new Date('2026-12-30T10:00:00.000Z'),
      status: 'booked',
      booking_code: 'ABC123',
    } as never);
    vi.mocked(BranchModel.findOne).mockReturnValue({
      select: vi.fn().mockResolvedValue({ _id: BRANCH_ID }),
    } as never);

    const res = await request(app)
      .post(`/api/v1/public/appointments/${APPOINTMENT_ID}/status`)
      .send({ booking_code: 'WRONG1' });

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('public cancel on non-booked appointment returns 409 APPOINTMENT_NOT_CANCELLABLE', async () => {
    vi.mocked(AppointmentModel.findOne).mockResolvedValue({
      _id: APPOINTMENT_ID,
      appointmentId: APPOINTMENT_ID,
      tenant_id: TENANT_ID,
      branch_id: BRANCH_ID,
      service_id: SERVICE_ID,
      customer_id: CUSTOMER_ID,
      slot_start: new Date('2026-12-30T10:00:00.000Z'),
      status: 'checked_in',
      booking_code: 'ABC123',
    } as never);
    vi.mocked(BranchModel.findOne).mockReturnValue({
      select: vi.fn().mockResolvedValue({ _id: BRANCH_ID }),
    } as never);

    const fakeSession = {
      withTransaction: vi.fn(async (fn: () => Promise<void>) => fn()),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(mongoose, 'startSession').mockResolvedValue(fakeSession as never);
    vi.mocked(AppointmentModel.findOneAndUpdate).mockResolvedValue(null as never);

    const res = await request(app)
      .post(`/api/v1/public/appointments/${APPOINTMENT_ID}/cancel`)
      .send({ booking_code: 'ABC123' });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('APPOINTMENT_NOT_CANCELLABLE');
  });

  it('owner list returns appointments with phone_last4 and no booking_code or full phone', async () => {
    vi.mocked(BranchModel.findOne).mockReturnValue({
      select: vi.fn().mockResolvedValue({ _id: BRANCH_ID }),
    } as never);
    vi.mocked(AppointmentModel.find).mockReturnValue({
      select: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            {
              appointmentId: APPOINTMENT_ID,
              slot_start: new Date('2026-12-30T04:30:00.000Z'),
              status: 'booked',
              service_id: SERVICE_ID,
              customer_id: CUSTOMER_ID,
            },
          ]),
        }),
      }),
    } as never);
    vi.mocked(ServiceModel.find).mockReturnValue({
      select: vi.fn().mockResolvedValue([{ _id: SERVICE_ID, name: 'Haircut' }]),
    } as never);
    vi.mocked(CustomerModel.find).mockReturnValue({
      select: vi.fn().mockResolvedValue([
        { _id: CUSTOMER_ID, name: 'Asha', phone: '9876543210' },
      ]),
    } as never);

    const res = await request(app)
      .get(`/api/v1/branches/${BRANCH_ID.toString()}/appointments?date=2026-12-30`)
      .set('Cookie', makeOwnerCookie());

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toEqual({
      appointmentId: APPOINTMENT_ID,
      slot_start: '2026-12-30T04:30:00.000Z',
      status: 'booked',
      service_name: 'Haircut',
      customer_name: 'Asha',
      phone_last4: '3210',
    });
    expect(res.body.data[0].booking_code).toBeUndefined();
    expect(res.body.data[0].phone).toBeUndefined();
  });

  it('owner list returns 400 VALIDATION_ERROR for invalid date', async () => {
    const res = await request(app)
      .get(`/api/v1/branches/${BRANCH_ID.toString()}/appointments?date=30-12-2026`)
      .set('Cookie', makeOwnerCookie());

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('owner no-show before 15-min grace period returns 409 INVALID_QUEUE_TRANSITION', async () => {
    vi.mocked(AppointmentModel.findOne).mockReturnValue({
      select: vi.fn().mockResolvedValue({
        _id: APPOINTMENT_ID,
        status: 'booked',
        slot_start: new Date(Date.now() - 5 * 60 * 1000),
      }),
    } as never);

    const res = await request(app)
      .post(`/api/v1/branches/${BRANCH_ID.toString()}/appointments/${APPOINTMENT_ID}/no-show`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', makeOwnerCookie());

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('INVALID_QUEUE_TRANSITION');
  });
});
