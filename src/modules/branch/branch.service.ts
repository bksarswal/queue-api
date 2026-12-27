import type { ClientSession, Types } from 'mongoose';
import { scopeToTenant } from '../auth/tenant.middleware.js';
import { BranchModel, type BranchDocument } from './branch.model.js';

export interface CreateBranchInput {
  tenant_id: Types.ObjectId;
  name: string;
  address?: string;
}

/**
 * Creates a new Branch scoped to a tenant.
 */
export const create = async (
  input: CreateBranchInput,
  session?: ClientSession,
): Promise<BranchDocument> => {
  const [branch] = await BranchModel.create(
    [input],
    session ? { session } : undefined,
  );
  return branch!;
};

/**
 * Finds a Branch by ID scoped to a tenant.
 */
export const findByIdAndTenant = async (
  branchId: string,
  tenantId: string,
): Promise<BranchDocument | null> => {
  return BranchModel.findOne(scopeToTenant(tenantId, { _id: branchId }));
};

/**
 * Finds a Branch by ID (for public endpoints).
 */
export const findById = async (
  branchId: string,
): Promise<BranchDocument | null> => {
  return BranchModel.findById(branchId);
};
import mongoose from 'mongoose';
import { TokenModel } from '../token/token.model.js';
import { StaffModel } from '../staff/staff.model.js';
import { TryError } from '../../utils/error.js';
import { getAsiaKolkataDayRange } from '../../utils/date.js';

export interface TodayStatsResult {
  served_count: number;
  no_show_count: number;
  avg_wait_mins: number | null;
  staff_summary: {
    available: number;
    busy: number;
    on_break: number;
    inactive: number;
  };
}

export const getTodayStats = async (
  tenantId: string,
  branchId: string,
): Promise<TodayStatsResult> => {
  if (!mongoose.Types.ObjectId.isValid(branchId)) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const branch = await BranchModel.findOne({
    _id: branchId,
    tenant_id: tenantId,
  });
  if (!branch) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const { startUtc, endUtc } = getAsiaKolkataDayRange();

  const [servedCount, noShowCount, startedTokens, staffDocs] = await Promise.all([
    TokenModel.countDocuments({
      tenant_id: tenantId,
      branch_id: branchId,
      status: 'completed',
      completed_at: { $gte: startUtc, $lt: endUtc },
    }),
    TokenModel.countDocuments({
      tenant_id: tenantId,
      branch_id: branchId,
      status: 'no_show',
      called_at: { $gte: startUtc, $lt: endUtc },
    }),
    TokenModel.find({
      tenant_id: tenantId,
      branch_id: branchId,
      started_at: { $gte: startUtc, $lt: endUtc },
    }).select('createdAt started_at'),
    StaffModel.find({
      tenant_id: tenantId,
      branch_id: branchId,
    }).select('status'),
  ]);

  let avgWaitMins: number | null = null;
  if (startedTokens.length > 0) {
    let totalWaitMs = 0;
    for (const t of startedTokens) {
      const doc = t as unknown as { createdAt: Date; started_at: Date };
      totalWaitMs += doc.started_at.getTime() - doc.createdAt.getTime();
    }
    const avgMins = totalWaitMs / startedTokens.length / 60000;
    avgWaitMins = Math.round(avgMins * 10) / 10;
  }

  const staffSummary = {
    available: 0,
    busy: 0,
    on_break: 0,
    inactive: 0,
  };
  for (const s of staffDocs) {
    if (s.status === 'available') {
      staffSummary.available += 1;
    }
    else if (s.status === 'busy')
    {
      staffSummary.busy += 1;
    }
    else if (s.status === 'on_break')
    {
      staffSummary.on_break += 1;
    }
    else if (s.status === 'inactive')
    {
      staffSummary.inactive += 1;
    }
  }

  return {
    served_count: servedCount,
    no_show_count: noShowCount,
    avg_wait_mins: avgWaitMins,
    staff_summary: staffSummary,
  };
};

export interface BranchListItem {
  _id: unknown;
  name: string;
  status: string;
}

export const listForUser = async (
  tenantId: string,
  userId: string,
  role: string,
): Promise<BranchListItem[]> => {
  if (role === 'staff') {
    const staff = await StaffModel.findOne({
      tenant_id: tenantId,
      user_id: userId,
    });
    if (!staff) {
      throw TryError('Staff record not found', 403, 'FORBIDDEN');
    }
    const branch = await BranchModel.findOne({
      _id: staff.branch_id,
      tenant_id: tenantId,
      status: 'active',
    }).select('_id name status');
    return branch ? [branch] : [];
  }

  return BranchModel.find({ tenant_id: tenantId, status: 'active' })
    .select('_id name status')
    .sort({ createdAt: 1 })
    .limit(50);
};
