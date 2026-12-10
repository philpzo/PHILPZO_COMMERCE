import { describe, expect, it } from 'vitest';
import {
  adminMfaEnrollments,
  auditLogs,
  authSessions,
  brands,
  catalogModerationRecords,
  categories,
  locations,
  mediaAssets,
  otpChallenges,
  outboxEvents,
  permissions,
  products,
  productVariants,
  refreshTokens,
  rolePermissions,
  roles,
  userRoleAssignments,
  users,
  vendorApplicationHistory,
  vendorApplications,
  vendorKycDocuments,
  vendorKycReviewRecords,
  vendorMemberships,
  vendorOfferModerationRecords,
  vendorOffers,
  vendors,
} from '../drizzle/schema.js';

describe('database schema Phase 1 + Phase 2 + Phase 3 + Phase 4', () => {
  it('exports foundation, identity, catalog, and vendor ecosystem schema tables', () => {
    expect(outboxEvents).toBeDefined();
    expect(users).toBeDefined();
    expect(authSessions).toBeDefined();
    expect(refreshTokens).toBeDefined();
    expect(otpChallenges).toBeDefined();
    expect(adminMfaEnrollments).toBeDefined();
    expect(roles).toBeDefined();
    expect(permissions).toBeDefined();
    expect(rolePermissions).toBeDefined();
    expect(userRoleAssignments).toBeDefined();
    expect(vendors).toBeDefined();
    expect(vendorMemberships).toBeDefined();
    expect(vendorApplications).toBeDefined();
    expect(vendorApplicationHistory).toBeDefined();
    expect(vendorKycDocuments).toBeDefined();
    expect(vendorKycReviewRecords).toBeDefined();
    expect(vendorOffers).toBeDefined();
    expect(vendorOfferModerationRecords).toBeDefined();
    expect(locations).toBeDefined();
    expect(auditLogs).toBeDefined();
    expect(categories).toBeDefined();
    expect(brands).toBeDefined();
    expect(products).toBeDefined();
    expect(productVariants).toBeDefined();
    expect(mediaAssets).toBeDefined();
    expect(catalogModerationRecords).toBeDefined();
  });
});
