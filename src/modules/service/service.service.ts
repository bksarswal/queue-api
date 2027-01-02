import type { ClientSession, Types } from 'mongoose';
import { scopeToTenant } from '../auth/tenant.middleware.js';
import * as BranchService from '../branch/branch.service.js';
import { TryError } from '../../utils/error.js';
import type {
  CreateServiceInput,
  ListServiceQuery,
  UpdateServiceInput,
} from './service.interface.js';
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
    session ? { session, ordered: true } : undefined,
  );
};

/**
 * Lists services for a branch, paginated and sorted by createdAt desc.
 */
export const listByBranch = async (
  tenantId: string,
  branchId: string,
  query: ListServiceQuery,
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
    ServiceModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.limit),
    ServiceModel.countDocuments(filter),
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
 * Creates a new service for a branch.
 */
export const create = async (
  tenantId: string,
  branchId: string,
  input: CreateServiceInput,
) => {
  const branch = await BranchService.findByIdAndTenant(branchId, tenantId);
  if (!branch) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  return ServiceModel.create({
    tenant_id: tenantId,
    branch_id: branchId,
    name: input.name,
    duration_mins: input.duration_mins,
    price: input.price,
    status: 'active',
  });
};

/**
 * Updates a service scoped to the tenant.
 */
export const update = async (
  tenantId: string,
  serviceId: string,
  input: UpdateServiceInput,
) => {
  const service = await ServiceModel.findOne(
    scopeToTenant(tenantId, { _id: serviceId }),
  );
  if (!service) {
    throw TryError('Service not found', 404, 'NOT_FOUND');
  }

  if (input.name !== undefined) service.name = input.name;
  if (input.duration_mins !== undefined) service.duration_mins = input.duration_mins;
  if (input.price !== undefined) service.price = input.price;
  if (input.status !== undefined) service.status = input.status;

  await service.save();
  return service;
};

/**
 * Lists active services for a public branch view.
 * Returns 404 if the branch does not exist or is inactive.
 */
export const listPublicByBranch = async (branchId: string) => {
  const branch = await BranchService.findById(branchId);
  if (!branch || branch.status === 'inactive') {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  return ServiceModel.find({ branch_id: branchId, status: 'active' })
    .select('name duration_mins price')
    .sort({ createdAt: -1 });
};
