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
