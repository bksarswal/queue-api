import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface TokenCounterDocument extends Document {
  branch_id: Types.ObjectId;
  date_key: string;
  seq: number;
}

const tokenCounterSchema = new Schema<TokenCounterDocument>(
  {
    branch_id: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    date_key: { type: String, required: true, trim: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);

tokenCounterSchema.index({ branch_id: 1, date_key: 1 }, { unique: true });

export const TokenCounterModel = mongoose.model<TokenCounterDocument>(
  'TokenCounter',
  tokenCounterSchema,
);
