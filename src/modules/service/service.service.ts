import type { ClientSession, Types } from 'mongoose';
import { ServiceModel, type ServiceDocument } from './service.model.js';

export interface CreateServiceInput {
  tenant_id: Types.ObjectId;
  branch_id: Types.ObjectId;
  name: string;
  duration_mins: number;
  price: number;
}

export const ServiceService = {
  /**
   * Bulk-creates services for a branch (used for template seeding).
   */
  async createMany(
    inputs: CreateServiceInput[],
    session?: ClientSession,
  ): Promise<ServiceDocument[]> {
    return ServiceModel.create(inputs, session ? { session } : undefined);
  },
};
