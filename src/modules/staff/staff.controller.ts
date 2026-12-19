import type { Request, Response } from 'express';
import { CatchError } from '../../utils/error.js';
import { sendSuccess } from '../../utils/response.js';
import * as StaffService from './staff.service.js';
import {
  branchParamsSchema,
  createStaffSchema,
  listStaffQuerySchema,
  staffParamsSchema,
  updateStaffSchema,
} from './staff.validation.js';

/**
 * Lists staff members for a branch.
 */
export const listByBranch = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = branchParamsSchema.parse(req.params);
    const query = listStaffQuerySchema.parse(req.query);
    const result = await StaffService.listByBranch(
      req.tenantId!,
      branchId,
      query,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Staff fetched',
      data: result,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Creates a new staff member in a branch.
 */
export const create = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = branchParamsSchema.parse(req.params);
    const input = createStaffSchema.parse(req.body);
    const staff = await StaffService.create(req.tenantId!, branchId, input);

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Staff created',
      data: { staff },
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Updates a staff member's details or status.
 */
export const update = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { staffId } = staffParamsSchema.parse(req.params);
    const input = updateStaffSchema.parse(req.body);
    const staff = await StaffService.update(
      req.tenantId!,
      staffId,
      req.user!,
      input,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Staff updated',
      data: { staff },
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};
