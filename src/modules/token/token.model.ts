import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type TokenStatus =
  | 'waiting'
  | 'called'
  | 'in_service'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export interface TokenDocument extends Document {
  _id: Types.ObjectId;
  tenant_id: Types.ObjectId;
  branch_id: Types.ObjectId;
  customer_id: Types.ObjectId;
  service_id: Types.ObjectId;
  staff_id?: Types.ObjectId;
  token_number: string;
  tokenId: string;
  join_code: string;
  status: TokenStatus;
  called_at?: Date;
  started_at?: Date;
  completed_at?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const tokenSchema = new Schema<TokenDocument>(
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
    customer_id: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
    },
    service_id: {
      type: Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
    },
    staff_id: {
      type: Schema.Types.ObjectId,
      ref: 'Staff',
      required: false,
    },
    token_number: { type: String, required: true, trim: true },
    tokenId: { type: String, required: true, unique: true, trim: true },
    join_code: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: [
        'waiting',
        'called',
        'in_service',
        'completed',
        'cancelled',
        'no_show',
      ],
      default: 'waiting',
      required: true,
    },
    called_at: { type: Date, required: false },
    started_at: { type: Date, required: false },
    completed_at: { type: Date, required: false },
  },
  { timestamps: true },
);

tokenSchema.index({ tenant_id: 1, branch_id: 1, status: 1, createdAt: 1 });
tokenSchema.index({ tenant_id: 1, tokenId: 1 });
tokenSchema.index(
  { tenant_id: 1, branch_id: 1, customer_id: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['waiting', 'called', 'in_service'] },
    },
  },
);
tokenSchema.index(
  { branch_id: 1, join_code: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['waiting', 'called', 'in_service'] },
    },
  },
);
tokenSchema.index(
  { tenant_id: 1, branch_id: 1, staff_id: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['called', 'in_service'] },
    },
  },
);

export const TokenModel = mongoose.model<TokenDocument>('Token', tokenSchema);

