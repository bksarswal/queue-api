import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface BusinessDocument extends Document {
  _id: Types.ObjectId;
  name: string;
  template: 'hair_salon';
  owner_user_id?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const businessSchema = new Schema<BusinessDocument>(
  {
    name: { type: String, required: true, trim: true },
    template: {
      type: String,
      enum: ['hair_salon'],
      default: 'hair_salon',
      required: true,
    },
    owner_user_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: false,
    },
  },
  { timestamps: true },
);

export const BusinessModel = mongoose.model<BusinessDocument>(
  'Business',
  businessSchema,
);
