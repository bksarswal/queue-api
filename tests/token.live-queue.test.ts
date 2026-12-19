import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { app } from '../src/app.js';
import { BranchModel } from '../src/modules/branch/branch.model.js';
import { ServiceModel } from '../src/modules/service/service.model.js';
import { StaffModel } from '../src/modules/staff/staff.model.js';
import { TokenModel } from '../src/modules/token/token.model.js';

describe('GET /api/v1/public/branches/:branchId/live-queue', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 200 with the public shape for an active branch', async () => {
    const tenantId = new Types.ObjectId();
    const branchId = new Types.ObjectId().toString();

    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'find').mockResolvedValue([
      { _id: 's1', name: 'Asha', status: 'available', user_id: 'u1', phone: '9999999999' },
    ] as never);

    const tokenSortMock = vi.fn().mockResolvedValue([]);
    const tokenPopulateMock = vi.fn().mockReturnValue({ sort: tokenSortMock });
    vi.spyOn(TokenModel, 'find').mockReturnValue({
      populate: tokenPopulateMock,
    } as never);

    const svcSortMock = vi.fn().mockResolvedValue([
      { _id: 'svc1', name: 'Haircut', duration_mins: 30, price: 300 },
    ]);
    const svcSelectMock = vi.fn().mockReturnValue({ sort: svcSortMock });
    vi.spyOn(ServiceModel, 'find').mockReturnValue({
      select: svcSelectMock,
    } as never);

    const response = await request(app).get(
      `/api/v1/public/branches/${branchId}/live-queue`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      queue_status: 'open',
      estimated_wait_mins: 0,
      customers_ahead: 0,
      fastest_available_staff: { id: 's1', name: 'Asha' },
      recommended_arrival_time: expect.any(String),
      services: [
        { _id: 'svc1', name: 'Haircut', duration_mins: 30, price: 300 },
      ],
    });
  });

  it('returns 404 for an unknown branchId', async () => {
    const branchId = new Types.ObjectId().toString();
    vi.spyOn(BranchModel, 'findById').mockResolvedValue(null);

    const response = await request(app).get(
      `/api/v1/public/branches/${branchId}/live-queue`,
    );

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('returns 404 for an inactive branch', async () => {
    const branchId = new Types.ObjectId().toString();
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: new Types.ObjectId(),
      status: 'inactive',
    } as never);

    const response = await request(app).get(
      `/api/v1/public/branches/${branchId}/live-queue`,
    );

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });

  it('response contains no phone, customer name, tokenId, join_code, or staff user_id', async () => {
    const tenantId = new Types.ObjectId();
    const branchId = new Types.ObjectId().toString();

    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: tenantId,
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'find').mockResolvedValue([
      { _id: 's1', name: 'Asha', status: 'available', user_id: 'secret-user', phone: '9876543210' },
    ] as never);

    const tokenSortMock = vi.fn().mockResolvedValue([]);
    const tokenPopulateMock = vi.fn().mockReturnValue({ sort: tokenSortMock });
    vi.spyOn(TokenModel, 'find').mockReturnValue({
      populate: tokenPopulateMock,
    } as never);

    const svcSortMock = vi.fn().mockResolvedValue([]);
    const svcSelectMock = vi.fn().mockReturnValue({ sort: svcSortMock });
    vi.spyOn(ServiceModel, 'find').mockReturnValue({
      select: svcSelectMock,
    } as never);

    const response = await request(app).get(
      `/api/v1/public/branches/${branchId}/live-queue`,
    );

    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toContain('9876543210');
    expect(serialized).not.toContain('secret-user');
    expect(serialized).not.toContain('tokenId');
    expect(serialized).not.toContain('join_code');
    expect(Object.keys(response.body.data.fastest_available_staff)).toEqual([
      'id',
      'name',
    ]);
  });

  it('tenant_id is taken from the branch, not from a query parameter', async () => {
    const branchTenantId = new Types.ObjectId();
    const branchId = new Types.ObjectId().toString();

    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: branchTenantId,
      status: 'active',
    } as never);
    const staffFindSpy = vi.spyOn(StaffModel, 'find').mockResolvedValue([]);

    const tokenSortMock = vi.fn().mockResolvedValue([]);
    const tokenPopulateMock = vi.fn().mockReturnValue({ sort: tokenSortMock });
    vi.spyOn(TokenModel, 'find').mockReturnValue({
      populate: tokenPopulateMock,
    } as never);

    const svcSortMock = vi.fn().mockResolvedValue([]);
    const svcSelectMock = vi.fn().mockReturnValue({ sort: svcSortMock });
    vi.spyOn(ServiceModel, 'find').mockReturnValue({
      select: svcSelectMock,
    } as never);

    await request(app).get(
      `/api/v1/public/branches/${branchId}/live-queue?tenant_id=other-tenant`,
    );

    expect(staffFindSpy).toHaveBeenCalledWith({
      tenant_id: branchTenantId.toString(),
      branch_id: branchId,
    });
  });

  it('queue_status is unavailable when there are 0 active staff', async () => {
    const branchId = new Types.ObjectId().toString();
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: new Types.ObjectId(),
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'find').mockResolvedValue([
      { _id: 's1', name: 'Asha', status: 'on_break' },
    ] as never);

    const tokenSortMock = vi.fn().mockResolvedValue([]);
    const tokenPopulateMock = vi.fn().mockReturnValue({ sort: tokenSortMock });
    vi.spyOn(TokenModel, 'find').mockReturnValue({
      populate: tokenPopulateMock,
    } as never);

    const svcSortMock = vi.fn().mockResolvedValue([]);
    const svcSelectMock = vi.fn().mockReturnValue({ sort: svcSortMock });
    vi.spyOn(ServiceModel, 'find').mockReturnValue({
      select: svcSelectMock,
    } as never);

    const response = await request(app).get(
      `/api/v1/public/branches/${branchId}/live-queue`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.queue_status).toBe('unavailable');
    expect(response.body.data.estimated_wait_mins).toBeNull();
  });

  it('returns 404 for a malformed branchId (no CastError, no 500)', async () => {
    const findByIdSpy = vi.spyOn(BranchModel, 'findById');

    const response = await request(app).get(
      '/api/v1/public/branches/not-an-object-id/live-queue',
    );

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
    expect(findByIdSpy).not.toHaveBeenCalled();
  });

  it('public route works without a cookie', async () => {
    const branchId = new Types.ObjectId().toString();
    vi.spyOn(BranchModel, 'findById').mockResolvedValue({
      _id: branchId,
      tenant_id: new Types.ObjectId(),
      status: 'active',
    } as never);
    vi.spyOn(StaffModel, 'find').mockResolvedValue([]);

    const tokenSortMock = vi.fn().mockResolvedValue([]);
    const tokenPopulateMock = vi.fn().mockReturnValue({ sort: tokenSortMock });
    vi.spyOn(TokenModel, 'find').mockReturnValue({
      populate: tokenPopulateMock,
    } as never);

    const svcSortMock = vi.fn().mockResolvedValue([]);
    const svcSelectMock = vi.fn().mockReturnValue({ sort: svcSortMock });
    vi.spyOn(ServiceModel, 'find').mockReturnValue({
      select: svcSelectMock,
    } as never);

    const response = await request(app).get(
      `/api/v1/public/branches/${branchId}/live-queue`,
    );

    expect(response.status).toBe(200);
  });
});
