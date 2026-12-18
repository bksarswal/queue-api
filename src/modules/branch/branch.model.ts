import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface BranchDocument extends Document {
  _id: Types.ObjectId;
  tenant_id: Types.ObjectId;
  name: string;
  address?: string;
  open_time: string;
  close_time: string;
  status: 'active' | 'inactive';
  createdAt: Date;
  updatedAt: Date;
}

const branchSchema = new Schema<BranchDocument>(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    address: { type: String, trim: true },
    open_time: { type: String, default: '09:00', required: true },
    close_time: { type: String, default: '21:00', required: true },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      required: true,
    },
  },
  { timestamps: true },
);

export const BranchModel = mongoose.model<BranchDocument>(
  'Branch',
  branchSchema,
);
