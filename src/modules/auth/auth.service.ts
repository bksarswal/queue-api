import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { HAIR_SALON_DEFAULT_SERVICES } from '../../config/templates/hair-salon.js';
import { TryError } from '../../utils/error.js';
import * as BranchService from '../branch/branch.service.js';
import * as BusinessService from '../business/business.service.js';
import * as ServiceService from '../service/service.service.js';
import { RefreshTokenModel, UserModel } from './auth.model.js';
import type { UserRole } from './auth.types.js';
import type { ChangePasswordInput, LoginInput, SignupInput } from './auth.validation.js';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

interface RefreshJwtPayload {
  userId?: unknown;
  tenant_id?: unknown;
  role?: unknown;
}

const hashToken = (token: string): string =>
  crypto.createHash('sha256').update(token).digest('hex');

const signAccessToken = (payload: {
  userId: string;
  tenant_id: string;
  role: UserRole;
  must_change_password?: boolean;
}): string => {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

const signRefreshToken = (payload: {
  userId: string;
  tenant_id: string;
  role: UserRole;
}): string => {
  return jwt.sign(
    { ...payload, jti: crypto.randomUUID() },
    env.JWT_REFRESH_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    },
  );
}

/**
 * Registers a new Business, Branch, owner User, and seeds 3 Hair Salon services
 * inside a single MongoDB transaction.
 */
export const signup = async (input: SignupInput) => {
    const existing = await UserModel.findOne({ email: input.email });
    if (existing) {
      throw TryError('Email is already registered', 409, 'CONFLICT');
    }

    const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_SALT_ROUNDS);
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const business = await BusinessService.create(
        { name: input.businessName, template: 'hair_salon' },
        session,
      );

      const branch = await BranchService.create(
        {
          tenant_id: business._id,
          name: input.branchName,
          ...(input.branchAddress !== undefined
            ? { address: input.branchAddress }
            : {}),
        },
        session,
      );

      const [user] = await UserModel.create(
        [
          {
            tenant_id: business._id,
            name: input.ownerName,
            email: input.email,
            passwordHash,
            role: 'owner',
          },
        ],
        { session },
      );

      await BusinessService.setOwner(business._id, user!._id, session);

      const services = await ServiceService.createMany(
        HAIR_SALON_DEFAULT_SERVICES.map((svc) => ({
          tenant_id: business._id,
          branch_id: branch._id,
          name: svc.name,
          duration_mins: svc.duration_mins,
          price: svc.price,
        })),
        session,
      );

      const tokenPayload = {
        userId: user!._id.toString(),
        tenant_id: business._id.toString(),
        role: user!.role,
      };
      const accessToken = signAccessToken(tokenPayload);
      const refreshToken = signRefreshToken(tokenPayload);

      await RefreshTokenModel.create(
        [
          {
            tenant_id: business._id,
            userId: user!._id,
            tokenHash: hashToken(refreshToken),
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        ],
        { session },
      );

      await session.commitTransaction();

      return {
        user: {
          id: user!._id.toString(),
          name: user!.name,
          email: user!.email,
          role: user!.role,
          tenant_id: business._id.toString(),
        },
        business: {
          id: business._id.toString(),
          name: business.name,
          template: business.template,
        },
        branch: {
          id: branch._id.toString(),
          name: branch.name,
        },
        servicesCount: services.length,
        tokens: { accessToken, refreshToken } satisfies AuthTokens,
      };
    }
    catch (err)
    {
      await session.abortTransaction();
      throw err;
    }
    finally
    {
      await session.endSession();
    }
};

/**
 * Authenticates an existing user and issues access + refresh tokens.
 */
export const login = async (input: LoginInput) => {
    const user = await UserModel.findOne({ email: input.email });
    if (!user) {
      throw TryError('Invalid email or password', 401, 'UNAUTHORIZED');
    }

    const isMatch = await bcrypt.compare(input.password, user.passwordHash);
    if (!isMatch) {
      throw TryError('Invalid email or password', 401, 'UNAUTHORIZED');
    }

    const tokenPayload = {
      userId: user._id.toString(),
      tenant_id: user.tenant_id.toString(),
      role: user.role,
      must_change_password: user.must_change_password === true,
    };
    const accessToken = signAccessToken(tokenPayload);
    const refreshToken = signRefreshToken(tokenPayload);

    await RefreshTokenModel.create([
      {
        tenant_id: user.tenant_id,
        userId: user._id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    ]);

    return {
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        tenant_id: user.tenant_id.toString(),
        must_change_password: user.must_change_password === true,
      },
      tokens: { accessToken, refreshToken } satisfies AuthTokens,
    };
};

/**
 * Rotates a valid refresh token. Reuse of a revoked token revokes all tokens for that user.
 */
export const refresh = async (refreshToken?: string): Promise<AuthTokens> => {
    if (!refreshToken) {
      throw TryError('Refresh token required', 401, 'UNAUTHORIZED');
    }

    let decoded: RefreshJwtPayload;
    try {
      decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET, {
        algorithms: ['HS256'],
      }) as RefreshJwtPayload;
    }
    catch
    {
      throw TryError('Invalid or expired refresh token', 401, 'UNAUTHORIZED');
    }

    if (
      typeof decoded.userId !== 'string' ||
      typeof decoded.tenant_id !== 'string' ||
      typeof decoded.role !== 'string'
    ) {
      throw TryError('Invalid refresh token payload', 401, 'UNAUTHORIZED');
    }

    const tokenHash = hashToken(refreshToken);
    const stored = await RefreshTokenModel.findOne({ tokenHash });
    if (!stored) {
      throw TryError('Invalid refresh token', 401, 'UNAUTHORIZED');
    }

    if (stored.revokedAt) {
      await RefreshTokenModel.updateMany(
        { userId: stored.userId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
      );
      throw TryError('Refresh token reuse detected', 401, 'UNAUTHORIZED');
    }

    await RefreshTokenModel.updateOne(
      { _id: stored._id },
      { $set: { revokedAt: new Date() } },
    );

    const tokenPayload = {
      userId: decoded.userId,
      tenant_id: decoded.tenant_id,
      role: decoded.role as UserRole,
    };
    const newAccessToken = signAccessToken(tokenPayload);
    const newRefreshToken = signRefreshToken(tokenPayload);

    await RefreshTokenModel.create([
      {
        tenant_id: stored.tenant_id,
        userId: stored.userId,
        tokenHash: hashToken(newRefreshToken),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    ]);

    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
};

/**
 * Revokes the provided refresh token if present.
 */
export const logout = async (refreshToken?: string): Promise<void> => {
    if (!refreshToken) {
      return;
    }

    await RefreshTokenModel.updateOne(
      { tokenHash: hashToken(refreshToken), revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
    );
};

/**
 * Changes the authenticated user's password, clears must_change_password,
 * revokes all existing refresh tokens, and issues a fresh session.
 */
export const changePassword = async (
  userId: string,
  input: ChangePasswordInput,
): Promise<AuthTokens> => {
  const user = await UserModel.findOne({ _id: userId });
  if (!user) {
    throw TryError('User not found', 404, 'NOT_FOUND');
  }

  const isMatch = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!isMatch) {
    throw TryError('Current password is incorrect', 401, 'UNAUTHORIZED');
  }

  user.passwordHash = await bcrypt.hash(input.newPassword, env.BCRYPT_SALT_ROUNDS);
  user.must_change_password = false;
  await user.save();

  await RefreshTokenModel.updateMany(
    { userId: user._id, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } },
  );

  const tokenPayload = {
    userId: user._id.toString(),
    tenant_id: user.tenant_id.toString(),
    role: user.role,
    must_change_password: false,
  };
  const accessToken = signAccessToken(tokenPayload);
  const refreshToken = signRefreshToken(tokenPayload);

  await RefreshTokenModel.create([
    {
      tenant_id: user.tenant_id,
      userId: user._id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  ]);

  return { accessToken, refreshToken };
};

/**
 * Creates a staff User account with a generated 12-char temporary password
 * and must_change_password = true.
 */
export const createStaffUser = async (
  input: { tenantId: string; name: string; email: string },
  session?: mongoose.ClientSession,
) => {
  const existing = await UserModel.findOne({ email: input.email });
  if (existing) {
    throw TryError('Email is already registered', 409, 'CONFLICT');
  }

  const tempPassword = crypto.randomBytes(9).toString('base64url');
  const passwordHash = await bcrypt.hash(tempPassword, env.BCRYPT_SALT_ROUNDS);

  const [user] = await UserModel.create(
    [
      {
        tenant_id: input.tenantId,
        name: input.name,
        email: input.email,
        passwordHash,
        role: 'staff',
        must_change_password: true,
      },
    ],
    session ? { session } : undefined,
  );

  return {
    user: {
      id: user!._id.toString(),
      name: user!.name,
      email: user!.email,
      role: user!.role,
      tenant_id: input.tenantId,
      must_change_password: true,
    },
    tempPassword,
  };
};
