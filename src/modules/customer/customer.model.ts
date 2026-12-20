import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface CustomerDocument extends Document {
  tenant_id: Types.ObjectId;
  name: string;
  phone: string;
  dpdp_consent_at?: Date;
}

const customerSchema = new Schema<CustomerDocument>(
  {
    tenant_id: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    dpdp_consent_at: { type: Date, required: false },
  },
  { timestamps: true },
);

customerSchema.index({ tenant_id: 1, phone: 1 }, { unique: true });

export const CustomerModel = mongoose.model<CustomerDocument>(
  'Customer',
  customerSchema,
);
