import { z } from 'zod';
import {
  AuthRealmSchema,
  PermissionKeySchema,
  RoleKeySchema,
  ScopeTypeSchema,
  SelfRegisterRealmSchema,
  UserStatusSchema,
} from './realms.js';

export const RegisterRequestSchema = z
  .object({
    email: z.string().trim().email().max(255).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[1-9]\d{7,14}$/, 'Must be a valid E.164-like phone number')
      .optional(),
    password: z
      .string()
      .min(12, 'Password must be at least 12 characters')
      .max(128, 'Password cannot exceed 128 characters'),
    realm: SelfRegisterRealmSchema.default('customer'),
    fullName: z.string().trim().min(2).max(120),
    vendorDisplayName: z.string().trim().min(2).max(120).optional(),
  })
  .refine((val) => Boolean(val.email || val.phone), {
    message: 'Either email or phone is required',
    path: ['email'],
  });
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  identifier: z.string().trim().min(3).max(255),
  password: z.string().min(1).max(128),
  realm: AuthRealmSchema,
  deviceName: z.string().trim().max(120).optional(),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const RefreshRequestSchema = z.object({
  refreshToken: z.string().min(20).max(512),
});
export type RefreshRequest = z.infer<typeof RefreshRequestSchema>;

export const LogoutRequestSchema = z.object({
  refreshToken: z.string().min(20).max(512).optional(),
  allSessions: z.boolean().optional().default(false),
});
export type LogoutRequest = z.infer<typeof LogoutRequestSchema>;

export const OtpRequestSchema = z.object({
  channel: z.enum(['email', 'sms']),
  destination: z.string().trim().min(3).max(255),
  realm: AuthRealmSchema,
  purpose: z.enum(['verify_contact', 'login', 'password_reset']),
});
export type OtpRequest = z.infer<typeof OtpRequestSchema>;

export const OtpVerifySchema = z.object({
  challengeId: z.string().uuid(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
  realm: AuthRealmSchema,
});
export type OtpVerify = z.infer<typeof OtpVerifySchema>;

export const AccountRecoveryConfirmSchema = z.object({
  challengeId: z.string().uuid(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
  realm: AuthRealmSchema,
  newPassword: z.string().min(12).max(128),
});
export type AccountRecoveryConfirm = z.infer<typeof AccountRecoveryConfirmSchema>;

export const AdminMfaVerifySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'TOTP code must be 6 digits'),
});
export type AdminMfaVerify = z.infer<typeof AdminMfaVerifySchema>;

export const UpdateMeSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{7,14}$/)
    .optional(),
});
export type UpdateMe = z.infer<typeof UpdateMeSchema>;

export const AssignRoleSchema = z.object({
  realm: AuthRealmSchema,
  roleKey: RoleKeySchema,
  scopeType: ScopeTypeSchema,
  scopeId: z.string().uuid().nullable().optional(),
  attributes: z
    .object({
      maxRefundPaise: z.number().int().nonnegative().optional(),
      allowedVendorIds: z.array(z.string().uuid()).optional(),
      allowedLocationIds: z.array(z.string().uuid()).optional(),
    })
    .optional(),
  reason: z.string().trim().min(5).max(500),
});
export type AssignRole = z.infer<typeof AssignRoleSchema>;

export const UpdateLifecycleSchema = z.object({
  status: UserStatusSchema,
  reason: z.string().trim().min(5).max(500),
});
export type UpdateLifecycle = z.infer<typeof UpdateLifecycleSchema>;

export const AbacRefundApprovalCheckSchema = z.object({
  amountPaise: z.number().int().positive(),
  orderId: z.string().uuid(),
});
export type AbacRefundApprovalCheck = z.infer<typeof AbacRefundApprovalCheckSchema>;

export interface AuthTokenPairResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  realm: z.infer<typeof AuthRealmSchema>;
  mfaRequired: boolean;
  mfaVerified: boolean;
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    fullName: string;
    status: z.infer<typeof UserStatusSchema>;
    roles: Array<{
      roleKey: z.infer<typeof RoleKeySchema>;
      scopeType: z.infer<typeof ScopeTypeSchema>;
      scopeId: string | null;
      permissions: Array<z.infer<typeof PermissionKeySchema>>;
    }>;
  };
}
