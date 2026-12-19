import type { Request, Response } from 'express';
import { CatchError } from '../../utils/error.js';
import { sendSuccess } from '../../utils/response.js';
import * as ServiceService from './service.service.js';
import {
  branchParamsSchema,
  createServiceSchema,
  listServiceQuerySchema,
  serviceParamsSchema,
  updateServiceSchema,
} from './service.validation.js';

/**
 * Lists services for a branch (protected).
 */
export const listByBranch = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = branchParamsSchema.parse(req.params);
    const query = listServiceQuerySchema.parse(req.query);
    const result = await ServiceService.listByBranch(
      req.tenantId!,
      branchId,
      query,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Services fetched',
      data: result,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Creates a new service in a branch.
 */
export const create = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = branchParamsSchema.parse(req.params);
    const input = createServiceSchema.parse(req.body);
    const service = await ServiceService.create(req.tenantId!, branchId, input);

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Service created',
      data: { service },
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Updates a service.
 */
export const update = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { serviceId } = serviceParamsSchema.parse(req.params);
    const input = updateServiceSchema.parse(req.body);
    const service = await ServiceService.update(req.tenantId!, serviceId, input);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Service updated',
      data: { service },
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Lists active services for a public branch view.
 */
export const listPublicByBranch = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = branchParamsSchema.parse(req.params);
    const services = await ServiceService.listPublicByBranch(branchId);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Services fetched',
      data: { services },
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};
