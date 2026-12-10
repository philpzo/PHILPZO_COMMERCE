import { describe, expect, it } from 'vitest';
import {
  generateSyntheticPdfBuffer,
  generateSyntheticPngBuffer,
  validateKycDocumentMagicBytes,
} from '../catalog/media/media-storage.adapter';
import { rankVendorOffersDeterministically } from './vendor-ranking';
import {
  canTransitionApplication,
  canTransitionKycDocument,
  canTransitionOfferModeration,
} from './vendor-state';

describe('Phase 4 Vendor Ecosystem Unit Logic', () => {
  it('enforces legal vendor application, KYC, and offer state transitions', () => {
    expect(canTransitionApplication('DRAFT', 'SUBMITTED')).toBe(true);
    expect(canTransitionApplication('DRAFT', 'APPROVED')).toBe(false);
    expect(canTransitionApplication('SUBMITTED', 'APPROVED')).toBe(false);
    expect(canTransitionApplication('SUBMITTED', 'UNDER_REVIEW')).toBe(true);
    expect(canTransitionApplication('UNDER_REVIEW', 'APPROVED')).toBe(true);
    expect(canTransitionApplication('UNDER_REVIEW', 'NEEDS_CHANGES')).toBe(true);
    expect(canTransitionApplication('NEEDS_CHANGES', 'SUBMITTED')).toBe(true);
    expect(canTransitionApplication('REJECTED', 'SUBMITTED')).toBe(true);

    expect(canTransitionKycDocument('PENDING_REVIEW', 'VERIFIED_INTERNALLY')).toBe(true);
    expect(canTransitionKycDocument('REJECTED', 'VERIFIED_INTERNALLY')).toBe(false);

    expect(canTransitionOfferModeration('DRAFT', 'PENDING_REVIEW')).toBe(true);
    expect(canTransitionOfferModeration('DRAFT', 'APPROVED')).toBe(false);
    expect(canTransitionOfferModeration('PENDING_REVIEW', 'APPROVED')).toBe(true);
    expect(canTransitionOfferModeration('APPROVED', 'PENDING_REVIEW')).toBe(true);
  });

  it('validates KYC document magic bytes for PDF and images strictly', () => {
    const validPdf = generateSyntheticPdfBuffer('TEST-KYC');
    const validPng = generateSyntheticPngBuffer(85, 38, 58);
    const spoofedHtml = Buffer.from('<html>not-a-pdf</html>');

    expect(validateKycDocumentMagicBytes(validPdf, 'application/pdf')).toBe(true);
    expect(validateKycDocumentMagicBytes(validPng, 'image/png')).toBe(true);
    expect(validateKycDocumentMagicBytes(spoofedHtml, 'application/pdf')).toBe(false);
    expect(validateKycDocumentMagicBytes(validPng, 'application/pdf')).toBe(false);
    expect(validateKycDocumentMagicBytes(validPdf, 'text/html')).toBe(false);
  });

  it('ranks eligible vendor offers deterministically by lowest price then approval timestamp and ID tie-breaker', () => {
    const ranked = rankVendorOffersDeterministically([
      {
        offerId: 'offer-c',
        vendorId: 'v3',
        vendorSlug: 'seller-c',
        vendorDisplayName: 'Seller C',
        vendorIsDemo: true,
        vendorDemoDisclaimer: 'DEMO',
        productId: 'p1',
        productVariantId: 'pv1',
        sellerSku: 'SKU-C',
        currency: 'INR',
        pricePaise: 249900,
        compareAtPricePaise: 299900,
        conditionNote: null,
        dispatchHandlingDays: 2,
        isDemo: true,
        approvedAt: new Date('2026-12-01T10:00:00Z'),
      },
      {
        offerId: 'offer-b',
        vendorId: 'v2',
        vendorSlug: 'seller-b',
        vendorDisplayName: 'Seller B',
        vendorIsDemo: true,
        vendorDemoDisclaimer: 'DEMO',
        productId: 'p1',
        productVariantId: 'pv1',
        sellerSku: 'SKU-B',
        currency: 'INR',
        pricePaise: 199900,
        compareAtPricePaise: null,
        conditionNote: null,
        dispatchHandlingDays: 3,
        isDemo: true,
        approvedAt: new Date('2026-12-02T10:00:00Z'),
      },
      {
        offerId: 'offer-a',
        vendorId: 'v1',
        vendorSlug: 'seller-a',
        vendorDisplayName: 'Seller A',
        vendorIsDemo: true,
        vendorDemoDisclaimer: 'DEMO',
        productId: 'p1',
        productVariantId: 'pv1',
        sellerSku: 'SKU-A',
        currency: 'INR',
        pricePaise: 199900,
        compareAtPricePaise: 229900,
        conditionNote: null,
        dispatchHandlingDays: null,
        isDemo: true,
        approvedAt: new Date('2026-12-01T10:00:00Z'),
      },
    ]);

    expect(ranked.map((r) => r.offerId)).toEqual(['offer-a', 'offer-b', 'offer-c']);
    expect(ranked[0]!.rank).toBe(1);
    expect(ranked[0]!.isLowestPrice).toBe(true);
    expect(ranked[0]!.formattedPriceInr).toBe('₹1,999.00');
    expect(ranked[0]!.savingsPaise).toBe(30000);
    expect(ranked[1]!.rank).toBe(2);
    expect(ranked[1]!.isLowestPrice).toBe(true);
    expect(ranked[2]!.rank).toBe(3);
    expect(ranked[2]!.isLowestPrice).toBe(false);
    expect(ranked[2]!.rankingExplanation).toContain('₹500.00');
  });
});
