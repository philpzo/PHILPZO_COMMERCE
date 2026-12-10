import { describe, expect, it } from 'vitest';
import {
  assertIntegerPaise,
  createErrorEnvelope,
  createSuccessEnvelope,
  CreateVendorOfferSchema,
  formatPaiseToInr,
  InviteVendorStaffSchema,
  PresignKycDocumentSchema,
  RegisterRequestSchema,
} from './index.js';

describe('contracts', () => {
  it('enforces integer paise and formats INR cleanly', () => {
    expect(assertIntegerPaise(100000)).toBe(100000);
    expect(formatPaiseToInr(100000)).toBe('₹1,000.00');
    expect(formatPaiseToInr(47050)).toBe('₹470.50');
    expect(() => assertIntegerPaise(10.5)).toThrow();
    expect(() => assertIntegerPaise(-1)).toThrow();
  });

  it('rejects admin realm on public self-registration schema', () => {
    const res = RegisterRequestSchema.safeParse({
      email: 'bad@example.com',
      password: 'VeryStrongPassword123!',
      realm: 'admin',
      fullName: 'Attacker',
    });
    expect(res.success).toBe(false);
  });

  it('builds consistent API envelopes', () => {
    expect(createSuccessEnvelope({ ok: true }, 'req-1')).toEqual({
      data: { ok: true },
      meta: { requestId: 'req-1' },
    });
    expect(createErrorEnvelope('FORBIDDEN', 'Denied', 'req-2')).toEqual({
      error: { code: 'FORBIDDEN', message: 'Denied' },
      meta: { requestId: 'req-2' },
    });
  });

  it('validates Phase 4 KYC, staff role & offer schemas', () => {
    const kycBad = PresignKycDocumentSchema.safeParse({
      documentType: 'BUSINESS_REGISTRATION',
      mimeType: 'text/html',
      sizeBytes: 1024,
      declarationAccepted: true,
    });
    expect(kycBad.success).toBe(false);

    const staffBad = InviteVendorStaffSchema.safeParse({
      email: 'staff@vendor.test',
      fullName: 'Staff Escalation',
      roleKey: 'super_admin',
    });
    expect(staffBad.success).toBe(false);

    const offerBad = CreateVendorOfferSchema.safeParse({
      productId: '00000000-0000-4000-8000-000000000001',
      productVariantId: '00000000-0000-4000-8000-000000000002',
      sellerSku: 'SKU-1',
      pricePaise: 50000,
      compareAtPricePaise: 40000,
    });
    expect(offerBad.success).toBe(false);
  });
});
