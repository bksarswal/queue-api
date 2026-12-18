import type { ClientSession, Types } from 'mongoose';
import { BusinessModel, type BusinessDocument } from './business.model.js';

export interface CreateBusinessInput {
  name: string;
  template?: 'hair_salon';
}

export const BusinessService = {
  /**
   * Creates a new Business (tenant) document.
   */
  async create(
    input: CreateBusinessInput,
    session?: ClientSession,
  ): Promise<BusinessDocument> {
    const [business] = await BusinessModel.create(
      [{ name: input.name, template: input.template ?? 'hair_salon' }],
      session ? { session } : undefined,
    );
    return business!;
  },

  /**
   * Links the owner User ID to the Business document.
   */
  async setOwner(
    businessId: Types.ObjectId,
    ownerUserId: Types.ObjectId,
    session?: ClientSession,
  ): Promise<void> {
    await BusinessModel.updateOne(
      { _id: businessId },
      { $set: { owner_user_id: ownerUserId } },
      session ? { session } : undefined,
    );
  },
};
