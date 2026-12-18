import type { ClientSession, Types } from 'mongoose';
import { BranchModel, type BranchDocument } from './branch.model.js';

export interface CreateBranchInput {
  tenant_id: Types.ObjectId;
  name: string;
  address?: string;
}

export const BranchService = {
  /**
   * Creates a new Branch scoped to a tenant.
   */
  async create(
    input: CreateBranchInput,
    session?: ClientSession,
  ): Promise<BranchDocument> {
    const [branch] = await BranchModel.create([input], session ? { session } : undefined);
    return branch!;
  },
};
