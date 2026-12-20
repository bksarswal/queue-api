import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { BranchModel } from '../branch/branch.model.js';
import { ServiceModel } from '../service/service.model.js';
import { StaffModel } from '../staff/staff.model.js';
import { CustomerModel } from '../customer/customer.model.js';
import { TokenModel } from './token.model.js';
import { TokenCounterModel } from './token.counter.model.js';
import { getBranchWaitIntelligence } from './token.wait.service.js';
import { TryError } from '../../utils/error.js';
import type { JoinQueueBody, TokenProofBody } from './token.validation.js';

const TOKEN_ID_REGEX = /^[0-9a-fA-F]{32}$/;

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

export interface PublicTokenStatusResult {
  token_number: string;
  status: string;
  service_name: string;
  estimated_wait_mins: number | null;
  customers_ahead: number;
}

export const verifyTokenAndProof = async (
  tokenId: string,
  proof: TokenProofBody,
) => {
  if (!TOKEN_ID_REGEX.test(tokenId)) {
    throw TryError('Token not found', 404, 'NOT_FOUND');
  }

  const token = await TokenModel.findOne({ tokenId });
  if (!token) {
    throw TryError('Token not found', 404, 'NOT_FOUND');
  }

  const branch = await BranchModel.findOne({
    _id: token.branch_id,
    tenant_id: token.tenant_id,
  });
  if (!branch || branch.status !== 'active') {
    throw TryError('Token not found', 404, 'NOT_FOUND');
  }

  if (proof.join_code) {
    if (token.join_code.toUpperCase() !== proof.join_code.toUpperCase()) {
      throw TryError('Token not found', 404, 'NOT_FOUND');
    }
  }
  else if (proof.phone)
  {
    const customer = await CustomerModel.findOne({
      _id: token.customer_id,
      tenant_id: token.tenant_id,
    });
    if (!customer || customer.phone !== proof.phone) {
      throw TryError('Token not found', 404, 'NOT_FOUND');
    }
  }
  else
  {
    throw TryError('Token not found', 404, 'NOT_FOUND');
  }

  return token;
};

export const getPublicTokenStatus = async (
  tokenId: string,
  proof: TokenProofBody,
): Promise<PublicTokenStatusResult> => {
  const token = await verifyTokenAndProof(tokenId, proof);

  const [service, wait] = await Promise.all([
    ServiceModel.findOne({
      _id: token.service_id,
      tenant_id: token.tenant_id,
    }),
    getBranchWaitIntelligence(
      token.tenant_id.toString(),
      token.branch_id.toString(),
      token._id.toString(),
    ),
  ]);

  return {
    token_number: token.token_number,
    status: token.status,
    service_name: service?.name ?? '',
    estimated_wait_mins: wait.estimated_wait_mins,
    customers_ahead: wait.customers_ahead,
  };
};

export interface CancelPublicTokenResult {
  token_number: string;
  status: 'cancelled';
}

export const cancelPublicToken = async (
  tokenId: string,
  proof: TokenProofBody,
): Promise<CancelPublicTokenResult> => {
  const token = await verifyTokenAndProof(tokenId, proof);

  const updated = await TokenModel.findOneAndUpdate(
    { tokenId, tenant_id: token.tenant_id, status: 'waiting' },
    { $set: { status: 'cancelled' } },
    { new: true },
  );

  if (!updated) {
    const latest = await TokenModel.findOne({ tokenId });
    if (!latest) {
      throw TryError('Token not found', 404, 'NOT_FOUND');
    }
    throw TryError(
      `Cannot cancel token in status ${latest.status}`,
      409,
      'INVALID_QUEUE_TRANSITION',
    );
  }

  return {
    token_number: updated.token_number,
    status: 'cancelled',
  };
};

export interface StaffQueueTokenItem {
  token_number: string;
  status: string;
  service_name: string;
  staff_id: string | null;
  called_at: Date | null;
  started_at: Date | null;
}

export const getBranchCurrentQueue = async (
  tenantId: string,
  branchId: string,
): Promise<StaffQueueTokenItem[]> => {
  const branch = await BranchModel.findOne({
    _id: branchId,
    tenant_id: tenantId,
  });
  if (!branch) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const tokens = await TokenModel.find({
    tenant_id: tenantId,
    branch_id: branchId,
    status: { $in: ['waiting', 'called', 'in_service'] },
  })
    .populate('service_id', 'name')
    .sort({ createdAt: 1 });

  return tokens.map((raw) => {
    const t = raw as unknown as {
      token_number: string;
      status: string;
      service_id?: { name?: string };
      staff_id?: { toString: () => string };
      called_at?: Date;
      started_at?: Date;
    };
    return {
      token_number: t.token_number,
      status: t.status,
      service_name: t.service_id?.name ?? '',
      staff_id: t.staff_id ? t.staff_id.toString() : null,
      called_at: t.called_at ?? null,
      started_at: t.started_at ?? null,
    };
  });
};

export interface StaffTokenResult {
  token_number: string;
  status: string;
  service_name: string;
  called_at: Date | null;
  started_at: Date | null;
  completed_at: Date | null;
}

export const callNextToken = async (
  tenantId: string,
  branchId: string,
  userId: string,
): Promise<StaffTokenResult | null> => {
  const branch = await BranchModel.findOne({
    _id: branchId,
    tenant_id: tenantId,
  });
  if (!branch) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const staff = await StaffModel.findOne({
    tenant_id: tenantId,
    branch_id: branchId,
    user_id: userId,
  });
  if (!staff || staff.status === 'inactive') {
    throw TryError('Staff member not active', 403, 'FORBIDDEN');
  }
  if (staff.status === 'on_break') {
    throw TryError(
      'Staff member is on break',
      409,
      'INVALID_QUEUE_TRANSITION',
    );
  }

  const existingActive = await TokenModel.findOne({
    tenant_id: tenantId,
    branch_id: branchId,
    staff_id: staff._id,
    status: { $in: ['called', 'in_service'] },
  });
  if (existingActive) {
    throw TryError(
      'Staff member already has an active token',
      409,
      'INVALID_QUEUE_TRANSITION',
    );
  }

  let updated;
  try {
    updated = await TokenModel.findOneAndUpdate(
      { tenant_id: tenantId, branch_id: branchId, status: 'waiting' },
      { $set: { status: 'called', staff_id: staff._id, called_at: new Date() } },
      { sort: { createdAt: 1 }, new: true },
    );
  }
  catch (err: unknown)
  {
    if (
      isDuplicateKeyError(err) &&
      hasKeyPattern(err, ['tenant_id', 'branch_id', 'staff_id'])
    ) {
      throw TryError(
        'Staff member already has an active token',
        409,
        'INVALID_QUEUE_TRANSITION',
      );
    }
    throw err;
  }

  if (!updated) {
    return null;
  }

  const service = await ServiceModel.findOne({
    _id: updated.service_id,
    tenant_id: tenantId,
  });

  return {
    token_number: updated.token_number,
    status: updated.status,
    service_name: service?.name ?? '',
    called_at: updated.called_at ?? null,
    started_at: updated.started_at ?? null,
    completed_at: updated.completed_at ?? null,
  };
};

const TOKEN_ID_REGEX = /^[0-9a-fA-F]{32}$/;
const NO_SHOW_GRACE_MS = 5 * 60 * 1000;

export const updateTokenStatus = async (
  tenantId: string,
  tokenId: string,
  userId: string,
  role: string,
  nextStatus: 'in_service' | 'completed' | 'no_show',
): Promise<StaffTokenResult> => {
  if (!TOKEN_ID_REGEX.test(tokenId)) {
    throw TryError('Token not found', 404, 'NOT_FOUND');
  }

  const token = await TokenModel.findOne({ tokenId, tenant_id: tenantId });
  if (!token) {
    throw TryError('Token not found', 404, 'NOT_FOUND');
  }

  const branch = await BranchModel.findOne({
    _id: token.branch_id,
    tenant_id: tenantId,
  });
  if (!branch) {
    throw TryError('Token not found', 404, 'NOT_FOUND');
  }

  if (role === 'staff') {
    const staff = await StaffModel.findOne({
      tenant_id: tenantId,
      branch_id: token.branch_id,
      user_id: userId,
    });
    if (
      !staff ||
      !token.staff_id ||
      token.staff_id.toString() !== staff._id.toString()
    ) {
      throw TryError('Forbidden', 403, 'FORBIDDEN');
    }
  }

  let expectedFrom: 'called' | 'in_service';
  const setFields: Record<string, unknown> = { status: nextStatus };

  if (nextStatus === 'in_service') {
    expectedFrom = 'called';
    setFields['started_at'] = new Date();
  }
  else if (nextStatus === 'completed')
  {
    expectedFrom = 'in_service';
    setFields['completed_at'] = new Date();
  }
  else
  {
    if (token.status !== 'called') {
      throw TryError(
        `Cannot transition token from ${token.status} to no_show`,
        409,
        'INVALID_QUEUE_TRANSITION',
      );
    }
    if (
      !token.called_at ||
      Date.now() - token.called_at.getTime() < NO_SHOW_GRACE_MS
    ) {
      throw TryError(
        'Cannot mark no_show before 5-minute grace period',
        409,
        'INVALID_QUEUE_TRANSITION',
      );
    }
    expectedFrom = 'called';
  }

  const updated = await TokenModel.findOneAndUpdate(
    { tokenId, tenant_id: tenantId, status: expectedFrom },
    { $set: setFields },
    { new: true },
  );
  if (!updated) {
    throw TryError(
      `Cannot transition token to ${nextStatus}`,
      409,
      'INVALID_QUEUE_TRANSITION',
    );
  }

  const service = await ServiceModel.findOne({
    _id: updated.service_id,
    tenant_id: tenantId,
  });

  return {
    token_number: updated.token_number,
    status: updated.status,
    service_name: service?.name ?? '',
    called_at: updated.called_at ?? null,
    started_at: updated.started_at ?? null,
    completed_at: updated.completed_at ?? null,
  };
};
