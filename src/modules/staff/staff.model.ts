import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { StaffRole, StaffStatus } from './staff.interface.js';

export interface StaffDocument extends Document {
  _id: Types.ObjectId;
  tenant_id: Types.ObjectId;
  branch_id: Types.ObjectId;
  user_id?: Types.ObjectId;
  name: string;
  role: StaffRole;
  status: StaffStatus;
  createdAt: Date;
  updatedAt: Date;
}

const staffSchema = new Schema<StaffDocument>(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      index: true,
    },
    branch_id: {
      type: Schema.Types.ObjectId,
      ref: 'Branch',
      required: true,
      index: true,
    },
    user_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: false,
    },
    name: { type: String, required: true, trim: true },
    role: {
      type: String,
      enum: ['owner', 'staff'],
      default: 'staff',
      required: true,
    },
    status: {
      type: String,
      enum: ['available', 'busy', 'on_break', 'inactive'],
      default: 'available',
      required: true,
    },
  },
  { timestamps: true },
);

staffSchema.index({ tenant_id: 1, branch_id: 1, createdAt: -1 });

export const StaffModel = mongoose.model<StaffDocument>('Staff', staffSchema);
