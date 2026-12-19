import { describe, it, expect, vi, afterEach } from 'vitest';
import { StaffModel } from '../src/modules/staff/staff.model.js';
import { TokenModel } from '../src/modules/token/token.model.js';
import {
  computeActiveStaffCount,
  computeFastestAvailableStaff,
  computeRemainingMins,
  computeWaitIntelligence,
  getBranchWaitIntelligence,
} from '../src/modules/token/token.wait.service.js';

describe('Token Wait-Time Service', () => {
  const now = new Date('2026-12-19T10:00:00.000Z');

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns estimated_wait_mins = null, recommended_arrival_time = null, and queue_status unavailable when 0 staff are active', () => {
    const result = computeWaitIntelligence({
      staff: [
        { id: 's1', name: 'Asha', status: 'on_break' },
        { id: 's2', name: 'Vikram', status: 'inactive' },
      ],
      inServiceTokens: [],
      waitingTokens: [{ id: 't1', duration_mins: 30 }],
      now,
    });

    expect(result).toEqual({
      queue_status: 'unavailable',
      estimated_wait_mins: null,
      customers_ahead: 1,
      fastest_available_staff: null,
      recommended_arrival_time: null,
    });
  });

  it('counts remaining minutes of in_service tokens as duration_mins minus elapsed, floored at 0', () => {
    const tenMinsAgo = new Date(now.getTime() - 10 * 60000);
    const fortyMinsAgo = new Date(now.getTime() - 40 * 60000);

    expect(computeRemainingMins(30, tenMinsAgo, now)).toBe(20);
    expect(computeRemainingMins(30, fortyMinsAgo, now)).toBe(0);
  });

  it('sums duration_mins of waiting tokens ahead', () => {
    const result = computeWaitIntelligence({
      staff: [{ id: 's1', name: 'Asha', status: 'available' }],
      inServiceTokens: [],
      waitingTokens: [
        { id: 't1', duration_mins: 30 },
        { id: 't2', duration_mins: 15 },
      ],
      now,
    });

    expect(result.queue_status).toBe('open');
    expect(result.estimated_wait_mins).toBe(45);
    expect(result.customers_ahead).toBe(2);
  });

  it('excludes on_break and inactive staff from active_staff_count', () => {
    const count = computeActiveStaffCount([
      { id: 's1', name: 'Asha', status: 'available' },
      { id: 's2', name: 'Neha', status: 'busy' },
      { id: 's3', name: 'Ravi', status: 'on_break' },
      { id: 's4', name: 'Vikram', status: 'inactive' },
    ]);

    expect(count).toBe(2);
  });

  it("does not count the customer's own token position as ahead of itself", () => {
    const result = computeWaitIntelligence({
      staff: [{ id: 's1', name: 'Asha', status: 'available' }],
      inServiceTokens: [],
      waitingTokens: [
        { id: 't1', duration_mins: 30 },
        { id: 't2', duration_mins: 15 },
        { id: 't3', duration_mins: 20 },
      ],
      targetTokenId: 't2',
      now,
    });

    expect(result.customers_ahead).toBe(1);
    expect(result.estimated_wait_mins).toBe(30);
  });

  it('recommended_arrival_time never returns a time earlier than now', () => {
    const result = computeWaitIntelligence({
      staff: [{ id: 's1', name: 'Asha', status: 'available' }],
      inServiceTokens: [],
      waitingTokens: [{ id: 't1', duration_mins: 3 }],
      now,
    });

    expect(result.estimated_wait_mins).toBe(3);
    expect(result.recommended_arrival_time?.getTime()).toBe(now.getTime());
  });

  it('fastest_available_staff returns null when only busy staff exist, and never returns on_break or inactive staff', () => {
    expect(
      computeFastestAvailableStaff([
        { id: 's1', name: 'Neha', status: 'busy' },
        { id: 's2', name: 'Ravi', status: 'on_break' },
        { id: 's3', name: 'Vikram', status: 'inactive' },
      ]),
    ).toBeNull();

    expect(
      computeFastestAvailableStaff([
        { id: 's1', name: 'Zoya', status: 'available' },
        { id: 's2', name: 'Asha', status: 'available' },
        { id: 's3', name: 'Neha', status: 'busy' },
      ]),
    ).toEqual({ id: 's2', name: 'Asha' });
  });

  it('wrapper queries only tokens with the given tenant_id and branch_id', async () => {
    const staffFindSpy = vi.spyOn(StaffModel, 'find').mockResolvedValue([
      { _id: 's1', name: 'Asha', status: 'available' },
    ] as never);

    const sortMock = vi.fn().mockResolvedValue([]);
    const populateMock = vi.fn().mockReturnValue({ sort: sortMock });
    const tokenFindSpy = vi
      .spyOn(TokenModel, 'find')
      .mockReturnValue({ populate: populateMock } as never);

    const result = await getBranchWaitIntelligence('tenant-a', 'branch-1');

    expect(staffFindSpy).toHaveBeenCalledWith({
      tenant_id: 'tenant-a',
      branch_id: 'branch-1',
    });
    expect(tokenFindSpy).toHaveBeenCalledWith({
      tenant_id: 'tenant-a',
      branch_id: 'branch-1',
      status: { $in: ['in_service', 'waiting'] },
    });
    expect(result.queue_status).toBe('open');
    expect(result.estimated_wait_mins).toBe(0);
  });
});
