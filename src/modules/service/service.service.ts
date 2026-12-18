import type { ClientSession, Types } from 'mongoose';
import { ServiceModel, type ServiceDocument } from './service.model.js';

export interface SeedServiceInput {
  tenant_id: Types.ObjectId;
  branch_id: Types.ObjectId;
  name: string;
  duration_mins: number;
  price: number;
}

/**
 * Bulk-creates services for a branch (used for template seeding).
 */
export const createMany = async (
  inputs: SeedServiceInput[],
  session?: ClientSession,
): Promise<ServiceDocument[]> => {
  return ServiceModel.create(
    inputs.map((input) => ({ ...input, status: 'active' as const })),
    session ? { session } : undefined,
  );
};
