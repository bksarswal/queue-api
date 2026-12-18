import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { ServiceStatus } from './service.interface.js';

export interface ServiceDocument extends Document {
  _id: Types.ObjectId;
  tenant_id: Types.ObjectId;
  branch_id: Types.ObjectId;
  name: string;
  duration_mins: number;
  price: number;
  status: ServiceStatus;
  createdAt: Date;
  updatedAt: Date;
}

const serviceSchema = new Schema<ServiceDocument>(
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
    name: { type: String, required: true, trim: true },
    duration_mins: { type: Number, required: true, min: 5, max: 480 },
    price: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      required: true,
    },
  },
  { timestamps: true },
);

serviceSchema.index({ tenant_id: 1, branch_id: 1, createdAt: -1 });

export const ServiceModel = mongoose.model<ServiceDocument>(
  'Service',
  serviceSchema,
);
