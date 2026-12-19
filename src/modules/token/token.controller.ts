import type { Request, Response } from 'express';
import { CatchError } from '../../utils/error.js';
import { sendSuccess } from '../../utils/response.js';
import * as TokenWaitService from './token.wait.service.js';
import { publicBranchParamsSchema } from './token.validation.js';

/**
 * Returns public live-queue intelligence and active services for a branch.
 */
export const getPublicLiveQueue = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = publicBranchParamsSchema.parse(req.params);
    const data = await TokenWaitService.getPublicLiveQueue(branchId);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Live queue fetched',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};
