import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { BranchModel } from '../branch/branch.model.js';
import { ServiceModel } from '../service/service.model.js';
import { CustomerModel } from '../customer/customer.model.js';
import { TokenModel } from './token.model.js';
import { TokenCounterModel } from './token.counter.model.js';
import { getBranchWaitIntelligence } from './token.wait.service.js';
import { TryError } from '../../utils/error.js';
import type { JoinQueueBody } from './token.validation.js';

const MAX_JOIN_CODE_ATTEMPTS = 5;
const JOIN_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface MongoDuplicateError {
  code?: number;
  keyPattern?: Record<string, unknown>;
}

const isDuplicateKeyError = (err: unknown): err is MongoDuplicateError => {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as MongoDuplicateError).code === 11000
  );
};

const hasKeyPattern = (
  err: MongoDuplicateError,
  keys: string[],
): boolean => {
  if (!err.keyPattern) {
    return false;
  }
  const patternKeys = Object.keys(err.keyPattern);
  return (
    patternKeys.length === keys.length &&
    keys.every((k) => Object.prototype.hasOwnProperty.call(err.keyPattern, k))
  );
};

export const getAsiaKolkataDateKey = (now: Date = new Date()): string => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
};

const generateJoinCode = (): string => {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    const idx = crypto.randomInt(0, JOIN_CODE_CHARS.length);
    code += JOIN_CODE_CHARS[idx];
  }
  return code;
};

const upsertCustomerWithRetry = async (
  tenantId: mongoose.Types.ObjectId,
  phone: string,
  name: string,
) => {
  const filter = { tenant_id: tenantId, phone };
  const update = {
    $set: { dpdp_consent_at: new Date() },
    $setOnInsert: { tenant_id: tenantId, phone, name },
  };
  const options = { upsert: true, new: true };

  try {
    return await CustomerModel.findOneAndUpdate(filter, update, options);
  }
  catch (err: unknown)
  {
    if (isDuplicateKeyError(err)) {
      return await CustomerModel.findOneAndUpdate(filter, update, options);
    }
    throw err;
  }
};

const incrementCounterWithRetry = async (
  branchId: mongoose.Types.ObjectId,
  dateKey: string,
) => {
  const filter = { branch_id: branchId, date_key: dateKey };
  const update = { $inc: { seq: 1 } };
  const options = { upsert: true, new: true };

  try {
    return await TokenCounterModel.findOneAndUpdate(filter, update, options);
  }
  catch (err: unknown)
  {
    if (isDuplicateKeyError(err)) {
      return await TokenCounterModel.findOneAndUpdate(filter, update, options);
    }
    throw err;
  }
};

export interface JoinQueueResult {
  tokenId: string;
  join_code: string;
  token_number: string;
  status: 'waiting';
  estimated_wait_mins: number | null;
  recommended_arrival_time: Date | null;
  service_name: string;
}

export const joinQueue = async (
  branchId: string,
  input: JoinQueueBody,
): Promise<JoinQueueResult> => {
  if (!mongoose.Types.ObjectId.isValid(branchId)) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const branch = await BranchModel.findById(branchId);
  if (!branch || branch.status !== 'active') {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const service = await ServiceModel.findOne({
    _id: input.service_id,
    branch_id: branch._id,
    tenant_id: branch.tenant_id,
    status: 'active',
  });
  if (!service) {
    throw TryError('Service not found', 404, 'NOT_FOUND');
  }

  const customer = await upsertCustomerWithRetry(
    branch.tenant_id,
    input.phone,
    input.name,
  );
  if (!customer) {
    throw TryError('Unable to create customer', 500, 'INTERNAL_ERROR');
  }

  const dateKey = getAsiaKolkataDateKey();
  const counter = await incrementCounterWithRetry(branch._id, dateKey);
  if (!counter) {
    throw TryError('Unable to generate token number', 500, 'INTERNAL_ERROR');
  }

  const tokenNumber = `Q-${counter.seq}`;
  const tokenId = crypto.randomBytes(16).toString('hex');

  let createdToken = null;
  for (let attempt = 1; attempt <= MAX_JOIN_CODE_ATTEMPTS; attempt += 1) {
    const joinCode = generateJoinCode();
    try {
      createdToken = await TokenModel.create({
        tenant_id: branch.tenant_id,
        branch_id: branch._id,
        service_id: service._id,
        customer_id: customer._id,
        token_number: tokenNumber,
        tokenId,
        join_code: joinCode,
        status: 'waiting',
      });
      break;
    }
    catch (err: unknown)
    {
      if (!isDuplicateKeyError(err)) {
        throw err;
      }
      if (hasKeyPattern(err, ['tenant_id', 'branch_id', 'customer_id'])) {
        throw TryError(
          'Customer already has an active token at this branch',
          409,
          'QUEUE_TOKEN_ALREADY_ACTIVE',
        );
      }
      if (hasKeyPattern(err, ['branch_id', 'join_code'])) {
        if (attempt === MAX_JOIN_CODE_ATTEMPTS) {
          throw err;
        }
        continue;
      }
      throw err;
    }
  }

  if (!createdToken) {
    throw TryError('Unable to create token', 500, 'INTERNAL_ERROR');
  }

  const wait = await getBranchWaitIntelligence(
    branch.tenant_id.toString(),
    branch._id.toString(),
  );

  return {
    tokenId: createdToken.tokenId,
    join_code: createdToken.join_code,
    token_number: createdToken.token_number,
    status: 'waiting',
    estimated_wait_mins: wait.estimated_wait_mins,
    recommended_arrival_time: wait.recommended_arrival_time,
    service_name: service.name,
  };
};
