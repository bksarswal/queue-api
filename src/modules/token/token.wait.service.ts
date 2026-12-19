import { scopeToTenant } from '../auth/tenant.middleware.js';
import * as BranchService from '../branch/branch.service.js';
import * as ServiceService from '../service/service.service.js';
import { StaffModel } from '../staff/staff.model.js';
import type { StaffStatus } from '../staff/staff.interface.js';
import { TryError } from '../../utils/error.js';
import { TokenModel } from './token.model.js';

export interface WaitStaffInput {
  id: string;
  name: string;
  status: StaffStatus;
}

export interface WaitInServiceTokenInput {
  duration_mins: number;
  started_at?: Date;
}

export interface WaitQueueTokenInput {
  id: string;
  duration_mins: number;
}

export interface WaitIntelligenceResult {
  queue_status: 'open' | 'unavailable';
  estimated_wait_mins: number | null;
  customers_ahead: number;
  fastest_available_staff: { id: string; name: string } | null;
  recommended_arrival_time: Date | null;
}

const ARRIVAL_BUFFER_MINS = 5;
const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;

export const computeRemainingMins = (
  durationMins: number,
  startedAt: Date | undefined,
  now: Date,
): number => {
  if (!startedAt) {
    return Math.max(0, durationMins);
  }
  const elapsedMins = (now.getTime() - startedAt.getTime()) / 60000;
  return Math.max(0, durationMins - elapsedMins);
};

export const computeActiveStaffCount = (staff: WaitStaffInput[]): number => {
  return staff.filter(
    (member) => member.status === 'available' || member.status === 'busy',
  ).length;
};

export const computeFastestAvailableStaff = (
  staff: WaitStaffInput[],
): { id: string; name: string } | null => {
  const available = staff
    .filter((member) => member.status === 'available')
    .sort((a, b) => a.name.localeCompare(b.name));

  const first = available[0];
  return first ? { id: first.id, name: first.name } : null;
};

export const computeWaitIntelligence = ({
  staff,
  inServiceTokens,
  waitingTokens,
  targetTokenId,
  now = new Date(),
}: {
  staff: WaitStaffInput[];
  inServiceTokens: WaitInServiceTokenInput[];
  waitingTokens: WaitQueueTokenInput[];
  targetTokenId?: string;
  now?: Date;
}): WaitIntelligenceResult => {
  const activeStaffCount = computeActiveStaffCount(staff);
  const fastestAvailableStaff = computeFastestAvailableStaff(staff);

  let tokensAhead = waitingTokens;
  if (targetTokenId !== undefined) {
    const targetIndex = waitingTokens.findIndex((t) => t.id === targetTokenId);
    if (targetIndex !== -1) {
      tokensAhead = waitingTokens.slice(0, targetIndex);
    }
  }

  const customersAhead = tokensAhead.length;

  if (activeStaffCount === 0) {
    return {
      queue_status: 'unavailable',
      estimated_wait_mins: null,
      customers_ahead: customersAhead,
      fastest_available_staff: null,
      recommended_arrival_time: null,
    };
  }

  const inServiceRemaining = inServiceTokens.reduce(
    (sum, token) =>
      sum + computeRemainingMins(token.duration_mins, token.started_at, now),
    0,
  );
  const waitingTotal = tokensAhead.reduce(
    (sum, token) => sum + token.duration_mins,
    0,
  );

  const estimatedWaitMins = Math.round(
    (inServiceRemaining + waitingTotal) / activeStaffCount,
  );
  const arrivalOffsetMins = Math.max(0, estimatedWaitMins - ARRIVAL_BUFFER_MINS);
  const recommendedArrivalTime = new Date(
    now.getTime() + arrivalOffsetMins * 60000,
  );

  return {
    queue_status: 'open',
    estimated_wait_mins: estimatedWaitMins,
    customers_ahead: customersAhead,
    fastest_available_staff: fastestAvailableStaff,
    recommended_arrival_time: recommendedArrivalTime,
  };
};

export const getBranchWaitIntelligence = async (
  tenantId: string,
  branchId: string,
  targetTokenId?: string,
): Promise<WaitIntelligenceResult> => {
  const [staffDocs, tokenDocs] = await Promise.all([
    StaffModel.find(scopeToTenant(tenantId, { branch_id: branchId })),
    TokenModel.find(
      scopeToTenant(tenantId, {
        branch_id: branchId,
        status: { $in: ['in_service', 'waiting'] as ('in_service' | 'waiting')[] },
      }),
    )
      .populate('service_id', 'duration_mins')
      .sort({ createdAt: 1 }),
  ]);

  const staff: WaitStaffInput[] = staffDocs.map((s) => ({
    id: s._id.toString(),
    name: s.name,
    status: s.status,
  }));

  const inServiceTokens: WaitInServiceTokenInput[] = [];
  const waitingTokens: WaitQueueTokenInput[] = [];

  for (const raw of tokenDocs) {
    const t = raw as unknown as {
      _id: { toString: () => string };
      status: string;
      started_at?: Date;
      service_id?: { duration_mins?: number };
    };
    const durationMins = t.service_id?.duration_mins ?? 0;
    if (t.status === 'in_service') {
      inServiceTokens.push({
        duration_mins: durationMins,
        started_at: t.started_at,
      });
    }
    else if (t.status === 'waiting')
    {
      waitingTokens.push({
        id: t._id.toString(),
        duration_mins: durationMins,
      });
    }
  }

  return computeWaitIntelligence({
    staff,
    inServiceTokens,
    waitingTokens,
    targetTokenId,
  });
};

/**
 * Returns public live-queue intelligence and active services for an active branch.
 * Returns 404 for malformed, unknown, or inactive branchId.
 */
export const getPublicLiveQueue = async (branchId: string) => {
  if (!OBJECT_ID_HEX_REGEX.test(branchId)) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const branch = await BranchService.findById(branchId);
  if (!branch || branch.status === 'inactive') {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const tenantId = branch.tenant_id.toString();
  const [wait, services] = await Promise.all([
    getBranchWaitIntelligence(tenantId, branchId),
    ServiceService.listPublicByBranch(branchId),
  ]);

  return {
    queue_status: wait.queue_status,
    estimated_wait_mins: wait.estimated_wait_mins,
    customers_ahead: wait.customers_ahead,
    fastest_available_staff: wait.fastest_available_staff
      ? {
          id: wait.fastest_available_staff.id,
          name: wait.fastest_available_staff.name,
        }
      : null,
    recommended_arrival_time: wait.recommended_arrival_time,
    services: services.map((s) => ({
      _id: s._id,
      name: s.name,
      duration_mins: s.duration_mins,
      price: s.price,
    })),
  };
};
