import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface SlotCapacityDocument extends Document {
  _id: Types.ObjectId;
  tenant_id: Types.ObjectId;
  branch_id: Types.ObjectId;
  slot_start: Date;
  capacity: number;
  booked_count: number;
  createdAt: Date;
  updatedAt: Date;
}

const slotCapacitySchema = new Schema<SlotCapacityDocument>(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    slot_start: { type: Date, required: true },
    capacity: { type: Number, required: true, min: 0 },
    booked_count: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true },
);

slotCapacitySchema.index({ branch_id: 1, slot_start: 1 }, { unique: true });

export const SlotCapacityModel = mongoose.model<SlotCapacityDocument>(
  'SlotCapacity',
  slotCapacitySchema,
);
