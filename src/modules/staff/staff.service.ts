import mongoose from 'mongoose';
import type { AuthUser } from '../auth/auth.types.js';
import * as AuthService from '../auth/auth.service.js';
import { scopeToTenant } from '../auth/tenant.middleware.js';
import * as BranchService from '../branch/branch.service.js';
import { TryError } from '../../utils/error.js';
import type {
  CreateStaffInput,
  ListStaffQuery,
  UpdateStaffInput,
} from './staff.interface.js';
import { StaffModel } from './staff.model.js';

/**
 * Lists staff for a branch, paginated and sorted by createdAt desc.
 */
export const listByBranch = async (
  tenantId: string,
  branchId: string,
  query: ListStaffQuery,
) => {
  const branch = await BranchService.findByIdAndTenant(branchId, tenantId);
  if (!branch) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const filter = scopeToTenant(tenantId, {
    branch_id: branchId,
    ...(query.status ? { status: query.status } : {}),
  });

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    StaffModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit),
    StaffModel.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit) || 1,
    },
  };
};

/**
 * Creates a new staff member for a branch.
 */
export const create = async (
  tenantId: string,
  branchId: string,
  input: CreateStaffInput,
) => {
  const branch = await BranchService.findByIdAndTenant(branchId, tenantId);
  if (!branch) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  return StaffModel.create({
    tenant_id: tenantId,
    branch_id: branchId,
    name: input.name,
    role: input.role ?? 'staff',
    status: 'available',
    ...(input.user_id !== undefined ? { user_id: input.user_id } : {}),
  });
};

/**
 * Updates a staff member.
 * Owners can update any field; staff can only toggle their own `on_break` status.
 */
export const update = async (
  tenantId: string,
  staffId: string,
  actor: AuthUser,
  input: UpdateStaffInput,
) => {
  const staff = await StaffModel.findOne(scopeToTenant(tenantId, { _id: staffId }));
  if (!staff) {
    throw TryError('Staff member not found', 404, 'NOT_FOUND');
  }

  if (actor.role === 'staff') {
    const isSelf = staff.user_id?.toString() === actor.userId;
    const isOnlyBreakToggle =
      input.name === undefined &&
      input.role === undefined &&
      (input.status === 'on_break' || input.status === 'available');

    if (!isSelf || !isOnlyBreakToggle) {
      throw TryError('Insufficient permissions', 403, 'FORBIDDEN');
    }
  }

  if (input.name !== undefined) staff.name = input.name;
  if (input.role !== undefined) staff.role = input.role;
  if (input.status !== undefined) staff.status = input.status;

  await staff.save();
  return staff;
};

/**
 * Provisions a staff login account with a one-time temporary password.
 */
export const createLogin = async (
  tenantId: string,
  branchId: string,
  staffId: string,
  email: string,
) => {
  const branch = await BranchService.findByIdAndTenant(branchId, tenantId);
  if (!branch) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const staff = await StaffModel.findOne(
    scopeToTenant(tenantId, { _id: staffId, branch_id: branchId }),
  );
  if (!staff) {
    throw TryError('Staff member not found', 404, 'NOT_FOUND');
  }

  if (staff.user_id) {
    throw TryError('Staff member already has a login', 409, 'CONFLICT');
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const result = await AuthService.createStaffUser(
      { tenantId, name: staff.name, email },
      session,
    );

    staff.user_id = new mongoose.Types.ObjectId(result.user.id);
    await staff.save({ session });

    await session.commitTransaction();
    return result;
  }
  catch (err)
  {
    await session.abortTransaction();
    throw err;
  }
  finally
  {
    await session.endSession();
  }
};

export interface StaffMeResult {
  staff_id: string;
  branch_id: string;
  status: string;
}

/**
 * Returns the caller's Staff record for the current tenant.
 * Assumption: a user has at most one Staff record per tenant.
 */
export const getMe = async (
  tenantId: string,
  userId: string,
): Promise<StaffMeResult> => {
  const staff = await StaffModel.findOne({
    tenant_id: tenantId,
    user_id: userId,
  }).select('_id branch_id status');

  if (!staff) {
    throw TryError('Staff record not found', 403, 'FORBIDDEN');
  }

  return {
    staff_id: staff._id.toString(),
    branch_id: staff.branch_id.toString(),
    status: staff.status,
  };
};
