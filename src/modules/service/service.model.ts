import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface ServiceDocument extends Document {
  _id: Types.ObjectId;
  tenant_id: Types.ObjectId;
  branch_id: Types.ObjectId;
  name: string;
  duration_mins: number;
  price: number;
  is_active: boolean;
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
    duration_mins: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
    is_active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

export const ServiceModel = mongoose.model<ServiceDocument>(
  'Service',
  serviceSchema,
);
