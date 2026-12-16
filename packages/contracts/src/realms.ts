import { z } from 'zod';

export const AUTH_REALMS = ['customer', 'vendor', 'admin', 'delivery', 'operations'] as const;
export type AuthRealm = (typeof AUTH_REALMS)[number];
export const AuthRealmSchema = z.enum(AUTH_REALMS);

/**
 * Self-registration is only open to non-privileged realms.
 * Admin and operations accounts must be provisioned by an MFA-verified Super Admin.
 */
export const SELF_REGISTER_REALMS = ['customer', 'vendor', 'delivery'] as const;
export const SelfRegisterRealmSchema = z.enum(SELF_REGISTER_REALMS);

export const ROLE_KEYS = [
  'customer',
  'vendor_owner',
  'vendor_admin',
  'vendor_catalog_manager',
  'vendor_offer_manager',
  'vendor_readonly',
  'vendor_staff',
  'store_manager',
  'warehouse_staff',
  'delivery_partner',
  'super_admin',
  'marketplace_admin',
  'finance_admin',
  'support_agent',
  'catalog_moderator',
  'fraud_analyst',
  'read_only_auditor',
] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];
export const RoleKeySchema = z.enum(ROLE_KEYS);

export const VENDOR_STAFF_ASSIGNABLE_ROLES = [
  'vendor_admin',
  'vendor_catalog_manager',
  'vendor_offer_manager',
  'vendor_readonly',
] as const;
export type VendorStaffAssignableRole = (typeof VENDOR_STAFF_ASSIGNABLE_ROLES)[number];
export const VendorStaffAssignableRoleSchema = z.enum(VENDOR_STAFF_ASSIGNABLE_ROLES);

export const PERMISSION_KEYS = [
  'me:read',
  'me:write',
  'vendor:profile:read',
  'vendor:profile:write',
  'vendor:application:write',
  'vendor:staff:manage',
  'vendor:offer:read',
  'vendor:offer:write',
  'operations:location:read',
  'operations:location:write',
  'delivery:profile:read',
  'delivery:shift:write',
  'admin:mfa:manage',
  'admin:audit:read',
  'admin:rbac:manage',
  'admin:users:lifecycle',
  'admin:refund:approve',
  'admin:catalog:moderate',
  'admin:vendor:moderate',
  'admin:fraud:review',
  'admin:courier:read',
  'admin:courier:write',
  'admin:courier_account:read',
  'admin:courier_account:write',
  'admin:shipping_rule:read',
  'admin:shipping_rule:write',
  'admin:rate_card:read',
  'admin:rate_card:write',
  'operations:shipping:read',
  'operations:shipment:read',
  'operations:shipment:write',
  'operations:ndr:read',
  'operations:ndr:write',
  'operations:label:read',
  'operations:label:write',
  'catalog:product:write',
  'catalog:media:upload',
  'admin:return:approve',
  'admin:coupon:manage',
] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];
export const PermissionKeySchema = z.enum(PERMISSION_KEYS);

export const SCOPE_TYPES = ['GLOBAL', 'VENDOR', 'STORE', 'WAREHOUSE', 'SELF'] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];
export const ScopeTypeSchema = z.enum(SCOPE_TYPES);

export const USER_STATUSES = [
  'PENDING_VERIFICATION',
  'ACTIVE',
  'SUSPENDED',
  'DEACTIVATED',
] as const;
export type UserStatus = (typeof USER_STATUSES)[number];
export const UserStatusSchema = z.enum(USER_STATUSES);
