import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { BranchModel } from '../branch/branch.model.js';
import { ServiceModel } from '../service/service.model.js';
import { StaffModel } from '../staff/staff.model.js';
import { CustomerModel } from '../customer/customer.model.js';
import { TokenModel } from '../token/token.model.js';
import { TokenCounterModel } from '../token/token.counter.model.js';
import { getAsiaKolkataDateKey } from '../token/token.service.js';
import { getAsiaKolkataDayRange } from '../../utils/date.js';
import { AppointmentModel } from './appointment.model.js';
import { SlotCapacityModel } from './slot-capacity.model.js';
import { TryError } from '../../utils/error.js';
import type {
  AppointmentProofBody,
  BookAppointmentBody,
} from './appointment.validation.js';

const BOOKING_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_BOOKING_CODE_ATTEMPTS = 5;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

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

const generateBookingCode = (): string => {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += BOOKING_CODE_CHARS[crypto.randomInt(0, BOOKING_CODE_CHARS.length)];
  }
  return code;
};

export const isValidIstSlotBoundary = (slotStart: Date): boolean => {
  const istMs = slotStart.getTime() + IST_OFFSET_MS;
  const istDate = new Date(istMs);
  const hours = istDate.getUTCHours();
  const minutes = istDate.getUTCMinutes();
  const seconds = istDate.getUTCSeconds();
  const ms = istDate.getUTCMilliseconds();

  if (seconds !== 0 || ms !== 0) {
    return false;
  }
  if (minutes !== 0 && minutes !== 30) {
    return false;
  }
  if (hours < 9 || hours >= 21) {
    return false;
  }
  return true;
};

const upsertCustomer = async (
  tenantId: mongoose.Types.ObjectId,
  phone: string,
  name: string,
) => {
  const filter = { tenant_id: tenantId, phone };
  const update = {
    $set: { dpdp_consent_at: new Date() },
    $setOnInsert: { tenant_id: tenantId, phone, name },
  };
  const options = { upsert: true, returnDocument: 'after' as const };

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

const ensureSlotAndClaimSeat = async (
  tenantId: mongoose.Types.ObjectId,
  branchId: mongoose.Types.ObjectId,
  slotStart: Date,
): Promise<void> => {
  let slot = await SlotCapacityModel.findOne({
    branch_id: branchId,
    slot_start: slotStart,
  });

  if (!slot) {
    const activeStaffCount = await StaffModel.countDocuments({
      tenant_id: tenantId,
      branch_id: branchId,
      status: { $ne: 'inactive' },
    });

    try {
      slot = await SlotCapacityModel.create({
        tenant_id: tenantId,
        branch_id: branchId,
        slot_start: slotStart,
        capacity: activeStaffCount,
        booked_count: 0,
      });
    }
    catch (err: unknown)
    {
      if (isDuplicateKeyError(err)) {
        slot = await SlotCapacityModel.findOne({
          branch_id: branchId,
          slot_start: slotStart,
        });
      }
      else
      {
        throw err;
      }
    }
  }

  if (!slot || slot.capacity === 0) {
    throw TryError('Slot is full', 409, 'INVALID_QUEUE_TRANSITION');
  }

  const claimed = await SlotCapacityModel.findOneAndUpdate(
    {
      branch_id: branchId,
      slot_start: slotStart,
      $expr: { $lt: ['$booked_count', '$capacity'] },
    },
    { $inc: { booked_count: 1 } },
    { returnDocument: 'after' },
  );

  if (!claimed) {
    throw TryError('Slot is full', 409, 'INVALID_QUEUE_TRANSITION');
  }
};

const releaseSeat = async (
  branchId: mongoose.Types.ObjectId,
  slotStart: Date,
): Promise<void> => {
  await SlotCapacityModel.findOneAndUpdate(
    {
      branch_id: branchId,
      slot_start: slotStart,
      booked_count: { $gt: 0 },
    },
    { $inc: { booked_count: -1 } },
  );
};

export interface BookAppointmentResult {
  appointmentId: string;
  booking_code: string;
  slot_start: Date;
  status: 'booked';
}

export const bookAppointment = async (
  branchId: string,
  input: BookAppointmentBody,
): Promise<BookAppointmentResult> => {
  if (!mongoose.Types.ObjectId.isValid(branchId)) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const slotStart = new Date(input.slot_start);
  if (Number.isNaN(slotStart.getTime()) || !isValidIstSlotBoundary(slotStart)) {
    throw TryError(
      'Slot must be on a 30-minute boundary within 09:00-21:00 IST',
      400,
      'VALIDATION_ERROR',
    );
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

  const customer = await upsertCustomer(branch.tenant_id, input.phone, input.name);
  if (!customer) {
    throw TryError('Unable to create customer', 500, 'INTERNAL_ERROR');
  }

  // Overlap rule: if customer has an active walk-in token at this branch,
  // block booking if slot_start is within [now, now + service.duration_mins].
  const activeToken = await TokenModel.findOne({
    tenant_id: branch.tenant_id,
    branch_id: branch._id,
    customer_id: customer._id,
    status: { $in: ['waiting', 'called', 'in_service'] },
  });
  if (activeToken) {
    const nowMs = Date.now();
    const windowEndMs = nowMs + service.duration_mins * 60 * 1000;
    const slotMs = slotStart.getTime();
    if (slotMs >= nowMs - 30 * 60 * 1000 && slotMs <= windowEndMs) {
      throw TryError(
        'Customer already has an active token overlapping this slot',
        409,
        'QUEUE_TOKEN_ALREADY_ACTIVE',
      );
    }
  }

  await ensureSlotAndClaimSeat(branch.tenant_id, branch._id, slotStart);

  const appointmentId = crypto.randomBytes(16).toString('hex');
  try {
    let created = null;
    for (let attempt = 1; attempt <= MAX_BOOKING_CODE_ATTEMPTS; attempt += 1) {
      const bookingCode = generateBookingCode();
      try {
        created = await AppointmentModel.create({
          tenant_id: branch.tenant_id,
          branch_id: branch._id,
          service_id: service._id,
          customer_id: customer._id,
          slot_start: slotStart,
          status: 'booked',
          booking_code: bookingCode,
          appointmentId,
        });
        break;
      }
      catch (err: unknown)
      {
        if (isDuplicateKeyError(err) && attempt < MAX_BOOKING_CODE_ATTEMPTS) {
          continue;
        }
        throw err;
      }
    }

    if (!created) {
      throw TryError('Unable to create appointment', 500, 'INTERNAL_ERROR');
    }

    return {
      appointmentId: created.appointmentId,
      booking_code: created.booking_code,
      slot_start: created.slot_start,
      status: 'booked',
    };
  }
  catch (err: unknown)
  {
    // Compensation: release claimed seat if appointment insert fails
    await releaseSeat(branch._id, slotStart);
    throw err;
  }
};

export interface CheckInResult {
  appointmentId: string;
  status: 'checked_in';
  token_number: string;
  tokenId: string;
}

export const checkInAppointment = async (
  tenantId: string,
  branchId: string,
  appointmentId: string,
): Promise<CheckInResult> => {
  if (!mongoose.Types.ObjectId.isValid(branchId)) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const appointment = await AppointmentModel.findOne({
    appointmentId,
    tenant_id: tenantId,
    branch_id: branchId,
  });
  if (!appointment) {
    throw TryError('Appointment not found', 404, 'NOT_FOUND');
  }
  if (appointment.status !== 'booked') {
    throw TryError(
      `Cannot check in appointment with status ${appointment.status}`,
      409,
      'INVALID_QUEUE_TRANSITION',
    );
  }

  const dateKey = getAsiaKolkataDateKey();
  const counter = await TokenCounterModel.findOneAndUpdate(
    { branch_id: appointment.branch_id, date_key: dateKey },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' },
  );
  const tokenNumber = `Q-${counter?.seq ?? 1}`;
  const tokenId = crypto.randomBytes(16).toString('hex');
  const joinCode = generateBookingCode();

  const freeStaff = await StaffModel.findOne({
    tenant_id: tenantId,
    branch_id: branchId,
    status: 'available',
  });

  try {
    await TokenModel.create({
      tenant_id: appointment.tenant_id,
      branch_id: appointment.branch_id,
      service_id: appointment.service_id,
      customer_id: appointment.customer_id,
      staff_id: freeStaff ? freeStaff._id : undefined,
      token_number: tokenNumber,
      tokenId,
      join_code: joinCode,
      status: 'waiting',
    });
  }
  catch (err: unknown)
  {
    if (isDuplicateKeyError(err)) {
      throw TryError(
        'Customer already has an active token at this branch',
        409,
        'QUEUE_TOKEN_ALREADY_ACTIVE',
      );
    }
    throw err;
  }

  appointment.status = 'checked_in';
  await appointment.save();

  return {
    appointmentId: appointment.appointmentId,
    status: 'checked_in',
    token_number: tokenNumber,
    tokenId,
  };
};

const NO_SHOW_GRACE_MS = 15 * 60 * 1000;
const LIST_APPOINTMENTS_LIMIT = 200;

async function verifyAppointmentProof(
  appointment: {
    tenant_id: mongoose.Types.ObjectId;
    customer_id: mongoose.Types.ObjectId;
    booking_code: string;
  },
  proof: AppointmentProofBody,
): Promise<boolean> {
  if (proof.booking_code) {
    return (
      appointment.booking_code.toUpperCase() === proof.booking_code.toUpperCase()
    );
  }
  if (proof.phone) {
    const customer = await CustomerModel.findOne({
      _id: appointment.customer_id,
      tenant_id: appointment.tenant_id,
    }).select('phone');

    return customer !== null && customer.phone === proof.phone;
  }
  return false;
}

async function transitionAppointmentWithCapacityDecrement(
  appointmentId: string,
  tenantId: string,
  branchId: string,
  targetStatus: 'cancelled' | 'no_show',
  conflictCode: string,
  conflictMessage: string,
): Promise<{ appointmentId: string; status: 'cancelled' | 'no_show' }> {
  const session = await mongoose.startSession();
  try {
    let result: { appointmentId: string; status: 'cancelled' | 'no_show' } | null = null;
    await session.withTransaction(async () => {
      const updated = await AppointmentModel.findOneAndUpdate(
        {
          appointmentId,
          tenant_id: tenantId,
          branch_id: branchId,
          status: 'booked',
        },
        { $set: { status: targetStatus } },
        { returnDocument: 'after', session },
      );

      if (!updated) {
        throw TryError(conflictMessage, 409, conflictCode);
      }

      const capResult = await SlotCapacityModel.updateOne(
        {
          branch_id: branchId,
          slot_start: updated.slot_start,
          booked_count: { $gt: 0 },
        },
        { $inc: { booked_count: -1 } },
        { session },
      );

      if (capResult.matchedCount === 0) {
        throw new Error('Slot capacity decrement failed');
      }

      result = {
        appointmentId: updated.appointmentId,
        status: targetStatus,
      };
    });

    return result!;
  }
  finally
  {
    await session.endSession();
  }
}

export const getPublicAppointmentStatus = async (
  appointmentId: string,
  proof: AppointmentProofBody,
) => {
  const appointment = await AppointmentModel.findOne({ appointmentId });
  if (!appointment) {
    throw TryError('Appointment not found', 404, 'NOT_FOUND');
  }

  const branch = await BranchModel.findOne({
    _id: appointment.branch_id,
    tenant_id: appointment.tenant_id,
    status: 'active',
  }).select('_id');
  if (!branch) {
    throw TryError('Appointment not found', 404, 'NOT_FOUND');
  }

  const proofOk = await verifyAppointmentProof(appointment, proof);
  if (!proofOk) {
    throw TryError('Appointment not found', 404, 'NOT_FOUND');
  }

  const service = await ServiceModel.findById(appointment.service_id).select('name');

  return {
    appointmentId: appointment.appointmentId,
    status: appointment.status,
    slot_start: appointment.slot_start.toISOString(),
    service_name: service?.name ?? 'Service',
  };
};

export const cancelPublicAppointment = async (
  appointmentId: string,
  proof: AppointmentProofBody,
) => {
  const appointment = await AppointmentModel.findOne({ appointmentId });
  if (!appointment) {
    throw TryError('Appointment not found', 404, 'NOT_FOUND');
  }

  const branch = await BranchModel.findOne({
    _id: appointment.branch_id,
    tenant_id: appointment.tenant_id,
    status: 'active',
  }).select('_id');
  if (!branch) {
    throw TryError('Appointment not found', 404, 'NOT_FOUND');
  }

  const proofOk = await verifyAppointmentProof(appointment, proof);
  if (!proofOk) {
    throw TryError('Appointment not found', 404, 'NOT_FOUND');
  }

  return transitionAppointmentWithCapacityDecrement(
    appointment.appointmentId,
    appointment.tenant_id.toString(),
    appointment.branch_id.toString(),
    'cancelled',
    'APPOINTMENT_NOT_CANCELLABLE',
    'Only booked appointments can be cancelled',
  );
};

export const listBranchAppointments = async (
  tenantId: string,
  branchId: string,
  dateStr: string,
) => {
  if (!mongoose.isValidObjectId(branchId)) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const branch = await BranchModel.findOne({
    _id: branchId,
    tenant_id: tenantId,
  }).select('_id');
  if (!branch) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const refDate = new Date(`${dateStr}T12:00:00.000+05:30`);
  const { startUtc, endUtc } = getAsiaKolkataDayRange(refDate);

  const appointments = await AppointmentModel.find({
    tenant_id: tenantId,
    branch_id: branchId,
    slot_start: { $gte: startUtc, $lt: endUtc },
  })
    .select('appointmentId slot_start status service_id customer_id')
    .sort({ slot_start: 1, createdAt: 1 })
    .limit(LIST_APPOINTMENTS_LIMIT);

  if (appointments.length === 0) {
    return [];
  }

  const serviceIds = [...new Set(appointments.map((a) => a.service_id.toString()))];
  const customerIds = [...new Set(appointments.map((a) => a.customer_id.toString()))];

  const [services, customers] = await Promise.all([
    ServiceModel.find({ _id: { $in: serviceIds } }).select('_id name'),
    CustomerModel.find({ _id: { $in: customerIds } }).select('_id name phone'),
  ]);

  const serviceMap = new Map(services.map((s) => [s._id.toString(), s.name]));
  const customerMap = new Map(
    customers.map((c) => [c._id.toString(), { name: c.name, phone: c.phone }]),
  );

  return appointments.map((a) => {
    const customer = customerMap.get(a.customer_id.toString());
    const phoneLast4 = customer?.phone ? customer.phone.slice(-4) : '';
    return {
      appointmentId: a.appointmentId,
      slot_start: a.slot_start.toISOString(),
      status: a.status,
      service_name: serviceMap.get(a.service_id.toString()) ?? 'Service',
      customer_name: customer?.name ?? '',
      phone_last4: phoneLast4,
    };
  });
};

export const cancelBranchAppointment = async (
  tenantId: string,
  branchId: string,
  appointmentId: string,
) => {
  if (!mongoose.isValidObjectId(branchId)) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const appointment = await AppointmentModel.findOne({
    appointmentId,
    tenant_id: tenantId,
    branch_id: branchId,
  }).select('_id');
  if (!appointment) {
    throw TryError('Appointment not found', 404, 'NOT_FOUND');
  }

  return transitionAppointmentWithCapacityDecrement(
    appointmentId,
    tenantId,
    branchId,
    'cancelled',
    'APPOINTMENT_NOT_CANCELLABLE',
    'Only booked appointments can be cancelled',
  );
};

export const markAppointmentNoShow = async (
  tenantId: string,
  branchId: string,
  appointmentId: string,
) => {
  if (!mongoose.isValidObjectId(branchId)) {
    throw TryError('Branch not found', 404, 'NOT_FOUND');
  }

  const appointment = await AppointmentModel.findOne({
    appointmentId,
    tenant_id: tenantId,
    branch_id: branchId,
  }).select('_id status slot_start');
  if (!appointment) {
    throw TryError('Appointment not found', 404, 'NOT_FOUND');
  }

  if (appointment.status !== 'booked') {
    throw TryError(
      'Only booked appointments can be marked no_show',
      409,
      'INVALID_QUEUE_TRANSITION',
    );
  }

  if (Date.now() < appointment.slot_start.getTime() + NO_SHOW_GRACE_MS) {
    throw TryError(
      'No-show can only be marked 15 minutes after slot start',
      409,
      'INVALID_QUEUE_TRANSITION',
    );
  }

  return transitionAppointmentWithCapacityDecrement(
    appointmentId,
    tenantId,
    branchId,
    'no_show',
    'INVALID_QUEUE_TRANSITION',
    'Only booked appointments can be marked no_show',
  );
};
