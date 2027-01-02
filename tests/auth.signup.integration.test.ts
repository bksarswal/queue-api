import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { BusinessModel } from '../src/modules/business/business.model.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { UserModel } from '../src/modules/auth/auth.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';

const TEST_URI = process.env['MONGODB_TEST_URI'];

describe.skipIf(!TEST_URI)('Auth Signup Integration (real MongoDB)', () => {
  beforeAll(async () => {
    await mongoose.connect(TEST_URI!);
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('POST /api/v1/auth/signup creates Business, Branch, owner User, and 3 active Services', async () => {
    const uniqueEmail = `signup_int_${Date.now()}@example.com`;
    const res = await request(app)
      .post('/api/v1/auth/signup')
      .set('Origin', env.CLIENT_URL)
      .send({
        businessName: 'Integration Salon',
        branchName: 'Main Branch',
        ownerName: 'Test Owner',
        email: uniqueEmail,
        password: 'Password123!',
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);

    const setCookieHeader = res.headers['set-cookie'];
    const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : [];
    expect(cookies.some((c) => c.startsWith('access_token='))).toBe(true);
    expect(cookies.some((c) => c.startsWith('refresh_token='))).toBe(true);

    const tenantId = res.body.data?.user?.tenant_id;
    expect(tenantId).toBeTruthy();

    const [businesses, branches, users, services] = await Promise.all([
      BusinessModel.find({ _id: tenantId }),
      BranchModel.find({ tenant_id: tenantId }),
      UserModel.find({ tenant_id: tenantId, role: 'owner' }),
      ServiceModel.find({ tenant_id: tenantId, status: 'active' }),
    ]);

    expect(businesses).toHaveLength(1);
    expect(branches).toHaveLength(1);
    expect(users).toHaveLength(1);
    expect(services).toHaveLength(3);
  });
});
