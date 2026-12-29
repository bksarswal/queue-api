import type { Request, Response } from 'express';
import { CatchError, TryError } from '../../utils/error.js';
import { sendSuccess } from '../../utils/response.js';
import * as AppointmentService from './appointment.service.js';
import {
  bookAppointmentBodySchema,
  branchParamsSchema,
  checkInParamsSchema,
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
