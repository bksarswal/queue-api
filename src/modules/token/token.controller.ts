import type { Request, Response } from 'express';
import { CatchError } from '../../utils/error.js';
import { sendSuccess } from '../../utils/response.js';
import * as TokenWaitService from './token.wait.service.js';
import * as TokenService from './token.service.js';
import {
  joinQueueBodySchema,
  publicBranchParamsSchema,
  staffBranchParamsSchema,
  staffTokenStatusBodySchema,
  tokenIdParamsSchema,
  tokenProofBodySchema,
} from './token.validation.js';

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

/**
 * Public endpoint for a customer to join a branch queue.
 */
export const joinQueue = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = publicBranchParamsSchema.parse(req.params);
    const body = joinQueueBodySchema.parse(req.body);
    const data = await TokenService.joinQueue(branchId, body);

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Joined queue',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Public endpoint to fetch a token's status using phone or join_code proof.
 */
export const getPublicTokenStatus = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { tokenId } = tokenIdParamsSchema.parse(req.params);
    const body = tokenProofBodySchema.parse(req.body);
    const data = await TokenService.getPublicTokenStatus(tokenId, body);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Token status fetched',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Public endpoint to cancel a waiting token using phone or join_code proof.
 */
export const cancelPublicToken = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { tokenId } = tokenIdParamsSchema.parse(req.params);
    const body = tokenProofBodySchema.parse(req.body);
    const data = await TokenService.cancelPublicToken(tokenId, body);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Token cancelled',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Staff/Owner endpoint to list active tokens for a branch.
 */
export const getBranchCurrentQueue = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = staffBranchParamsSchema.parse(req.params);
    const tenantId = req.user!.tenant_id;
    const data = await TokenService.getBranchCurrentQueue(tenantId, branchId);

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Current queue fetched',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Staff/Owner endpoint to atomically call the next waiting token.
 */
export const callNextToken = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = staffBranchParamsSchema.parse(req.params);
    const tenantId = req.user!.tenant_id;
    const userId = req.user!.userId;
    const data = await TokenService.callNextToken(tenantId, branchId, userId);

    return sendSuccess(res, {
      statusCode: 200,
      message: data ? 'Next token called' : 'No waiting tokens',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Staff/Owner endpoint to transition a token status (in_service, completed, no_show).
 */
export const updateTokenStatus = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { tokenId } = tokenIdParamsSchema.parse(req.params);
    const { status } = staffTokenStatusBodySchema.parse(req.body);
    const data = await TokenService.updateTokenStatus(
      req.user!.tenant_id,
      tokenId,
      req.user!.userId,
      req.user!.role,
      status,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Token status updated',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};
