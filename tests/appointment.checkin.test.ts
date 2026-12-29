import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { AppointmentModel } from '../src/modules/appointment/appointment.model.js';
import { TokenCounterModel } from '../src/modules/token/token.counter.model.js';
import { TokenModel } from '../src/modules/token/token.model.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';
import { SlotCapacityModel } from '../src/modules/appointment/slot-capacity.model.js';

const tenantId = new mongoose.Types.ObjectId();
const branchId = new mongoose.Types.ObjectId();
const userId = new mongoose.Types.ObjectId();
const appointmentId = 'a'.repeat(32);

const signCookie = (role: 'owner' | 'staff') => {
  const token = jwt.sign(
    { userId: userId.toString(), role, tenant_id: tenantId.toString(), must_change_password: false },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' },
  );
  return `access_token=${token}`;
};

describe('S3-05a Appointment Check-In (mocked)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('check-in creates a walk-in token and sets checked_in without decrementing the seat', async () => {
    const saveSpy = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(AppointmentModel, 'findOne').mockResolvedValue({
      appointmentId,
      tenant_id: tenantId,
      branch_id: branchId,
      service_id: new mongoose.Types.ObjectId(),
      customer_id: new mongoose.Types.ObjectId(),
      status: 'booked',
      save: saveSpy,
    } as never);
    vi.spyOn(TokenCounterModel, 'findOneAndUpdate').mockResolvedValue({
      seq: 1,
    } as never);
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue(null);
    vi.spyOn(TokenModel, 'create').mockResolvedValue({} as never);
    const slotUpdateSpy = vi.spyOn(SlotCapacityModel, 'findOneAndUpdate');

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/appointments/${appointmentId}/check-in`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie('staff'));

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('checked_in');
    expect(res.body.data.token_number).toBe('Q-1');
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(slotUpdateSpy).not.toHaveBeenCalled();
  });

  it('check-in on a non-booked appointment returns 409', async () => {
    vi.spyOn(AppointmentModel, 'findOne').mockResolvedValue({
      appointmentId,
      status: 'cancelled',
    } as never);

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/appointments/${appointmentId}/check-in`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie('owner'));

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('INVALID_QUEUE_TRANSITION');
  });

  it('cross-tenant check-in returns 404', async () => {
    vi.spyOn(AppointmentModel, 'findOne').mockResolvedValue(null);

    const res = await request(app)
      .post(`/api/v1/branches/${branchId.toString()}/appointments/${appointmentId}/check-in`)
      .set('Origin', env.CLIENT_URL)
      .set('Cookie', signCookie('owner'));

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });
});
