import type { Request, Response } from 'express';
import { CatchError } from '../../utils/error.js';
import { sendSuccess } from '../../utils/response.js';
import * as BranchService from './branch.service.js';
import { branchIdParamsSchema } from './branch.validation.js';

/**
 * Owner endpoint to fetch today's queue and staff summary stats for a branch.
 */
export const getTodayStats = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = branchIdParamsSchema.parse(req.params);
    const data = await BranchService.getTodayStats(
      req.user!.tenant_id,
      branchId,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Today stats fetched',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};
