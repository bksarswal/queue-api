import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { getOpenAPIDocument } from '../src/config/openapi.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';

const tenantId = new mongoose.Types.ObjectId();
const userId = new mongoose.Types.ObjectId();

const signCookie = (role: 'owner' | 'staff') => {
  const token = jwt.sign(
    { userId: userId.toString(), role, tenant_id: tenantId.toString(), must_change_password: false },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' },
  );
  return `access_token=${token}`;
};

describe('GET /api/v1/branches (mocked)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('no branches returns 200 with []', async () => {
    vi.spyOn(BranchModel, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    } as never);

    const res = await request(app)
      .get('/api/v1/branches')
      .set('Cookie', signCookie('owner'));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it('response has only _id, name, status', async () => {
    const bId = new mongoose.Types.ObjectId();
    vi.spyOn(BranchModel, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([
            { _id: bId.toString(), name: 'Main Branch', status: 'active' },
          ]),
        }),
      }),
    } as never);

    const res = await request(app)
      .get('/api/v1/branches')
      .set('Cookie', signCookie('owner'));

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      { _id: bId.toString(), name: 'Main Branch', status: 'active' },
    ]);
    expect(Object.keys(res.body.data[0]).sort()).toEqual(['_id', 'name', 'status']);
  });

  it('staff with no Staff record gets 403', async () => {
    vi.spyOn(StaffModel, 'findOne').mockResolvedValue(null);

    const res = await request(app)
      .get('/api/v1/branches')
      .set('Cookie', signCookie('staff'));

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('OpenAPI registration: path present, cookieAuth, 200, 401, 403', () => {
    const doc = getOpenAPIDocument();
    const op = (doc.paths as Record<string, Record<string, { security?: unknown[]; responses?: Record<string, unknown> }>>)[
      '/api/v1/branches'
    ]?.['get'];

    expect(op).toBeDefined();
    expect(op?.security).toEqual([{ cookieAuth: [] }]);
    expect(op?.responses).toHaveProperty('200');
    expect(op?.responses).toHaveProperty('401');
    expect(op?.responses).toHaveProperty('403');
  });
});
