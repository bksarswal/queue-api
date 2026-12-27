import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { getAsiaKolkataDayRange } from '../src/utils/date.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { TokenModel } from '../src/modules/token/token.model.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';

const tenantId = new mongoose.Types.ObjectId();
const branchId = new mongoose.Types.ObjectId();
const userId = new mongoose.Types.ObjectId();

const signCookie = (role: 'owner' | 'staff') => {
  const token = jwt.sign(
    { userId: userId.toString(), role, tenant_id: tenantId.toString(), must_change_password: false },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' },
  );
  return `access_token=${token}`;
};

describe('S3-01 getAsiaKolkataDayRange', () => {
  it('computes exact UTC instants for 23:59 IST and 00:01 IST', () => {
    const lateIst = new Date('2026-12-27T18:29:00.000Z'); // 23:59 IST on Dec 27
    const r1 = getAsiaKolkataDayRange(lateIst);
    expect(r1.dateKey).toBe('2026-12-27');
    expect(r1.startUtc.toISOString()).toBe('2026-12-26T18:30:00.000Z');
    expect(r1.endUtc.toISOString()).toBe('2026-12-27T18:30:00.000Z');

    const earlyIst = new Date('2026-12-27T18:31:00.000Z'); // 00:01 IST on Dec 28
    const r2 = getAsiaKolkataDayRange(earlyIst);
    expect(r2.dateKey).toBe('2026-12-28');
    expect(r2.startUtc.toISOString()).toBe('2026-12-27T18:30:00.000Z');
    expect(r2.endUtc.toISOString()).toBe('2026-12-28T18:30:00.000Z');
  });
});

describe('S3-01 GET /api/v1/branches/:branchId/stats/today (mocked)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('staff gets 403', async () => {
    const res = await request(app)
      .get(`/api/v1/branches/${branchId.toString()}/stats/today`)
      .set('Cookie', signCookie('staff'));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('cross-tenant branchId gets 404', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/v1/branches/${branchId.toString()}/stats/today`)
      .set('Cookie', signCookie('owner'));

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('malformed branchId gets 404, not 500', async () => {
    const res = await request(app)
      .get('/api/v1/branches/not-an-object-id/stats/today')
      .set('Cookie', signCookie('owner'));

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('avg_wait_mins is null when no tokens started today', async () => {
    vi.spyOn(BranchModel, 'findOne').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(TokenModel, 'countDocuments')
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(1);
    vi.spyOn(TokenModel, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([]),
    } as never);
    vi.spyOn(StaffModel, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([
        { status: 'available' },
        { status: 'busy' },
      ]),
    } as never);

    const res = await request(app)
      .get(`/api/v1/branches/${branchId.toString()}/stats/today`)
      .set('Cookie', signCookie('owner'));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      served_count: 3,
      no_show_count: 1,
      avg_wait_mins: null,
      staff_summary: {
        available: 1,
        busy: 1,
        on_break: 0,
        inactive: 0,
      },
    });
  });
});
