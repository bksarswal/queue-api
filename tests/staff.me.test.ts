import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { getOpenAPIDocument } from '../src/config/openapi.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';

const tenantId = new mongoose.Types.ObjectId();
const branchId = new mongoose.Types.ObjectId();
const staffId = new mongoose.Types.ObjectId();
const userId = new mongoose.Types.ObjectId();

const signCookie = (role: 'owner' | 'staff') => {
  const token = jwt.sign(
    { userId: userId.toString(), role, tenant_id: tenantId.toString(), must_change_password: false },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' },
  );
  return `access_token=${token}`;
};

describe('GET /api/v1/staff/me (mocked)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('staff gets own { staff_id, branch_id, status }', async () => {
    vi.spyOn(StaffModel, 'findOne').mockReturnValue({
      select: vi.fn().mockResolvedValue({
        _id: staffId,
        branch_id: branchId,
        status: 'available',
      }),
    } as never);

    const res = await request(app)
      .get('/api/v1/staff/me')
      .set('Cookie', signCookie('staff'));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      staff_id: staffId.toString(),
      branch_id: branchId.toString(),
      status: 'available',
    });
  });

  it('owner gets 403', async () => {
    const res = await request(app)
      .get('/api/v1/staff/me')
      .set('Cookie', signCookie('owner'));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('staff with no Staff record gets 403', async () => {
    vi.spyOn(StaffModel, 'findOne').mockReturnValue({
      select: vi.fn().mockResolvedValue(null),
    } as never);

    const res = await request(app)
      .get('/api/v1/staff/me')
      .set('Cookie', signCookie('staff'));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('response has only staff_id, branch_id, status', async () => {
    vi.spyOn(StaffModel, 'findOne').mockReturnValue({
      select: vi.fn().mockResolvedValue({
        _id: staffId,
        branch_id: branchId,
        status: 'on_break',
      }),
    } as never);

    const res = await request(app)
      .get('/api/v1/staff/me')
      .set('Cookie', signCookie('staff'));

    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual([
      'branch_id',
      'staff_id',
      'status',
    ]);
  });

  it('OpenAPI: GET /api/v1/staff/me present with cookieAuth, 200, 401, 403', () => {
    const doc = getOpenAPIDocument();
    const op = (doc.paths as Record<string, Record<string, { security?: unknown[]; responses?: Record<string, unknown> }>>)[
      '/api/v1/staff/me'
    ]?.['get'];

    expect(op).toBeDefined();
    expect(op?.security).toEqual([{ cookieAuth: [] }]);
    expect(op?.responses).toHaveProperty('200');
    expect(op?.responses).toHaveProperty('401');
    expect(op?.responses).toHaveProperty('403');
  });
});
