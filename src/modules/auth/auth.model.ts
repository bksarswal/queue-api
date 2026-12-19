import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { UserRole } from './auth.types.js';

export interface UserDocument extends Document {
  _id: Types.ObjectId;
  tenant_id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  must_change_password: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDocument>(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ['customer', 'staff', 'owner', 'admin'],
      required: true,
    },
    must_change_password: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  { timestamps: true },
);

export const UserModel = mongoose.model<UserDocument>('User', userSchema);

export interface RefreshTokenDocument extends Document {
  _id: Types.ObjectId;
  tenant_id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  revokedAt?: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const refreshTokenSchema = new Schema<RefreshTokenDocument>(
  {
    tenant_id: {
      type: Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tokenHash: { type: String, required: true, index: true },
    revokedAt: { type: Date, required: false },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

export const RefreshTokenModel = mongoose.model<RefreshTokenDocument>(
  'RefreshToken',
  refreshTokenSchema,
);
