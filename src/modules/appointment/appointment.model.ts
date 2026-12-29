import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type AppointmentStatus =
  | 'booked'
  | 'checked_in'
  | 'cancelled'
  | 'no_show';

export interface AppointmentDocument extends Document {
  _id: Types.ObjectId;
  tenant_id: Types.ObjectId;
  branch_id: Types.ObjectId;
  service_id: Types.ObjectId;
  customer_id: Types.ObjectId;
  slot_start: Date;
  status: AppointmentStatus;
  booking_code: string;
  appointmentId: string;
  createdAt: Date;
  updatedAt: Date;
}

const appointmentSchema = new Schema<AppointmentDocument>(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    service_id: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    customer_id: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    slot_start: { type: Date, required: true },
    status: {
      type: String,
      enum: ['booked', 'checked_in', 'cancelled', 'no_show'],
      default: 'booked',
      required: true,
    },
    booking_code: { type: String, required: true, trim: true },
    appointmentId: { type: String, required: true, unique: true, trim: true },
  },
  { timestamps: true },
);

appointmentSchema.index({ tenant_id: 1, branch_id: 1, slot_start: 1 });
appointmentSchema.index(
  { tenant_id: 1, branch_id: 1, slot_start: 1, booking_code: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['booked', 'checked_in'] },
    },
  },
);

export const AppointmentModel = mongoose.model<AppointmentDocument>(
  'Appointment',
  appointmentSchema,
);
