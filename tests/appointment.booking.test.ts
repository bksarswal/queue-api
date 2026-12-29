import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { getOpenAPIDocument } from '../src/config/openapi.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';
import { CustomerModel } from '../src/modules/customer/customer.model.js';
import { TokenModel } from '../src/modules/token/token.model.js';
import { SlotCapacityModel } from '../src/modules/appointment/slot-capacity.model.js';
import { AppointmentModel } from '../src/modules/appointment/appointment.model.js';

const branchId = new mongoose.Types.ObjectId();
const tenantId = new mongoose.Types.ObjectId();
const serviceId = new mongoose.Types.ObjectId();
const customerId = new mongoose.Types.ObjectId();

const validSlot = '2026-12-30T10:00:00+05:30';

describe('S3-05a Appointment Booking (mocked)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('booking returns appointmentId and 6-char booking_code', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId,
      duration_mins: 30,
      status: 'active',
    } as never);
    vi.spyOn(CustomerModel, 'findOneAndUpdate').mockResolvedValue({
      _id: customerId,
    } as never);
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue(null);
    vi.spyOn(SlotCapacityModel, 'findOne').mockResolvedValue({
      capacity: 2,
      booked_count: 0,
    } as never);
    vi.spyOn(SlotCapacityModel, 'findOneAndUpdate').mockResolvedValue({
      booked_count: 1,
    } as never);
    vi.spyOn(AppointmentModel, 'create').mockImplementation(async (doc: unknown) => {
      const d = doc as { appointmentId: string; booking_code: string; slot_start: Date };
      return {
        appointmentId: d.appointmentId,
        booking_code: d.booking_code,
        slot_start: d.slot_start,
        status: 'booked',
      } as never;
    });

    const res = await request(app)
      .post(`/api/v1/public/branches/${branchId.toString()}/appointments`)
      .send({
        name: 'Rakesh',
        phone: '9876543210',
        service_id: serviceId.toString(),
        slot_start: validSlot,
        dpdp_consent: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.appointmentId).toMatch(/^[0-9a-f]{32}$/);
    expect(res.body.data.booking_code).toHaveLength(6);
    expect(res.body.data.status).toBe('booked');
  });

  it('slot outside 09:00-21:00 or not on a 30-min boundary returns 400', async () => {
    const offBoundary = await request(app)
      .post(`/api/v1/public/branches/${branchId.toString()}/appointments`)
      .send({
        name: 'Rakesh',
        phone: '9876543210',
        service_id: serviceId.toString(),
        slot_start: '2026-12-30T10:15:00+05:30',
        dpdp_consent: true,
      });
    expect(offBoundary.status).toBe(400);

    const tooEarly = await request(app)
      .post(`/api/v1/public/branches/${branchId.toString()}/appointments`)
      .send({
        name: 'Rakesh',
        phone: '9876543210',
        service_id: serviceId.toString(),
        slot_start: '2026-12-30T08:30:00+05:30',
        dpdp_consent: true,
      });
    expect(tooEarly.status).toBe(400);
  });

  it('missing consent returns 400', async () => {
    const res = await request(app)
      .post(`/api/v1/public/branches/${branchId.toString()}/appointments`)
      .send({
        name: 'Rakesh',
        phone: '9876543210',
        service_id: serviceId.toString(),
        slot_start: validSlot,
        dpdp_consent: false,
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('active walk-in token overlapping the slot returns 409 QUEUE_TOKEN_ALREADY_ACTIVE', async () => {
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(ServiceModel, 'findOne').mockResolvedValue({
      _id: serviceId,
      duration_mins: 60,
      status: 'active',
    } as never);
    vi.spyOn(CustomerModel, 'findOneAndUpdate').mockResolvedValue({
      _id: customerId,
    } as never);
    vi.spyOn(TokenModel, 'findOne').mockResolvedValue({
      status: 'waiting',
    } as never);
    vi.spyOn(StaffModel, 'countDocuments').mockResolvedValue(2);

    const nowSlot = new Date(Date.now() + 10 * 60 * 1000);
    // Align to 30-min boundary in IST
    nowSlot.setUTCSeconds(0, 0);
    const istMins = nowSlot.getUTCMinutes();
    nowSlot.setUTCMinutes(istMins < 30 ? 0 : 30);

    // Force a valid IST hour (10:00 IST) by mocking Date.now()
    const fixedNow = new Date('2026-12-30T09:50:00+05:30').getTime();
    vi.spyOn(Date, 'now').mockReturnValue(fixedNow);

    const res = await request(app)
      .post(`/api/v1/public/branches/${branchId.toString()}/appointments`)
      .send({
        name: 'Rakesh',
        phone: '9876543210',
        service_id: serviceId.toString(),
        slot_start: '2026-12-30T10:00:00+05:30',
        dpdp_consent: true,
      });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('QUEUE_TOKEN_ALREADY_ACTIVE');
  });

  it('OpenAPI registration for both appointment paths', () => {
    const doc = getOpenAPIDocument();
    const paths = doc.paths as Record<string, Record<string, { security?: unknown[]; responses?: Record<string, unknown> }>>;

    const pubOp = paths['/api/v1/public/branches/{branchId}/appointments']?.['post'];
    expect(pubOp).toBeDefined();
    expect(pubOp?.security).toBeUndefined();
    expect(pubOp?.responses).toHaveProperty('201');
    expect(pubOp?.responses).toHaveProperty('429');

    const checkInOp =
      paths['/api/v1/branches/{branchId}/appointments/{appointmentId}/check-in']?.['post'];
    expect(checkInOp).toBeDefined();
    expect(checkInOp?.security).toEqual([{ cookieAuth: [] }]);
    expect(checkInOp?.responses).toHaveProperty('200');
  });
});
