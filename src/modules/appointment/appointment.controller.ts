import type { Request, Response } from 'express';
import { CatchError, TryError } from '../../utils/error.js';
import { sendSuccess } from '../../utils/response.js';
import * as AppointmentService from './appointment.service.js';
import {
  appointmentIdParamsSchema,
  appointmentProofBodySchema,
  bookAppointmentBodySchema,
  branchParamsSchema,
  checkInParamsSchema,
  listAppointmentsQuerySchema,
} from './appointment.validation.js';

/**
 * Public endpoint to book an appointment slot at a branch.
 */
export const bookAppointment = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = branchParamsSchema.parse(req.params);
    const parsed = bookAppointmentBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw TryError(
        parsed.error.issues[0]?.message ?? 'Validation error',
        400,
        'VALIDATION_ERROR',
      );
    }
    const data = await AppointmentService.bookAppointment(branchId, parsed.data);

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Appointment booked',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Staff/Owner endpoint to check in a booked appointment and create a walk-in token.
 */
export const checkInAppointment = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId, appointmentId } = checkInParamsSchema.parse(req.params);
    const data = await AppointmentService.checkInAppointment(
      req.user!.tenant_id,
      branchId,
      appointmentId,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Appointment checked in',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Public endpoint to get appointment status with phone or booking_code proof.
 */
export const getPublicAppointmentStatus = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { appointmentId } = appointmentIdParamsSchema.parse(req.params);
    const parsed = appointmentProofBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw TryError(
        parsed.error.issues[0]?.message ?? 'Validation error',
        400,
        'VALIDATION_ERROR',
      );
    }
    const data = await AppointmentService.getPublicAppointmentStatus(
      appointmentId,
      parsed.data,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Appointment status retrieved',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Public endpoint to cancel an appointment with phone or booking_code proof.
 */
export const cancelPublicAppointment = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { appointmentId } = appointmentIdParamsSchema.parse(req.params);
    const parsed = appointmentProofBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw TryError(
        parsed.error.issues[0]?.message ?? 'Validation error',
        400,
        'VALIDATION_ERROR',
      );
    }
    const data = await AppointmentService.cancelPublicAppointment(
      appointmentId,
      parsed.data,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Appointment cancelled',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Staff/Owner endpoint to list appointments for a branch on a given date.
 */
export const listBranchAppointments = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId } = branchParamsSchema.parse(req.params);
    const parsed = listAppointmentsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw TryError(
        parsed.error.issues[0]?.message ?? 'Validation error',
        400,
        'VALIDATION_ERROR',
      );
    }
    const data = await AppointmentService.listBranchAppointments(
      req.user!.tenant_id,
      branchId,
      parsed.data.date,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Appointments retrieved',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Staff/Owner endpoint to cancel a booked appointment.
 */
export const cancelBranchAppointment = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId, appointmentId } = checkInParamsSchema.parse(req.params);
    const data = await AppointmentService.cancelBranchAppointment(
      req.user!.tenant_id,
      branchId,
      appointmentId,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Appointment cancelled',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};

/**
 * Staff/Owner endpoint to mark a booked appointment as no_show after grace period.
 */
export const markAppointmentNoShow = async (
  req: Request,
  res: Response,
): Promise<Response | void> => {
  try {
    const { branchId, appointmentId } = checkInParamsSchema.parse(req.params);
    const data = await AppointmentService.markAppointmentNoShow(
      req.user!.tenant_id,
      branchId,
      appointmentId,
    );

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Appointment marked no_show',
      data,
    });
  }
  catch (err: unknown)
  {
    return CatchError(err, res);
  }
};
