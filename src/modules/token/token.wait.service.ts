import type { StaffStatus } from '../staff/staff.interface.js';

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

/**
 * Computes remaining minutes for an active `in_service` token, floored at 0.
 */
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

/**
 * Counts active staff (`available` or `busy`), excluding `on_break` and `inactive`.
 */
export const computeActiveStaffCount = (staff: WaitStaffInput[]): number => {
  return staff.filter(
    (member) => member.status === 'available' || member.status === 'busy',
  ).length;
};

/**
 * Returns the first staff member with status `available` sorted by name, or `null`.
 */
export const computeFastestAvailableStaff = (
  staff: WaitStaffInput[],
): { id: string; name: string } | null => {
  const available = staff
    .filter((member) => member.status === 'available')
    .sort((a, b) => a.name.localeCompare(b.name));

  const first = available[0];
  return first ? { id: first.id, name: first.name } : null;
};

/**
 * Computes BR-2 / BR-3 wait intelligence from active staff and queue tokens.
 */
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
