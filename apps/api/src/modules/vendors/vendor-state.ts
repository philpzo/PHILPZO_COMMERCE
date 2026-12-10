import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type {
  KycDocumentVerificationStatus,
  VendorApplicationStatus,
  VendorOfferModerationStatus,
} from '@philpzo/contracts';
import type { AuthenticatedPrincipal } from '../identity/identity.types';

export interface VendorRequestMeta {
  correlationId?: string;
  ipAddress?: string;
  userAgent?: string;
}

const APPLICATION_TRANSITIONS: Record<VendorApplicationStatus, VendorApplicationStatus[]> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['UNDER_REVIEW', 'NEEDS_CHANGES'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'NEEDS_CHANGES'],
  NEEDS_CHANGES: ['SUBMITTED'],
  APPROVED: [],
  REJECTED: ['SUBMITTED'],
};

const KYC_DOCUMENT_TRANSITIONS: Record<
  KycDocumentVerificationStatus,
  KycDocumentVerificationStatus[]
> = {
  PENDING_REVIEW: ['VERIFIED_INTERNALLY', 'NEEDS_CHANGES', 'REJECTED'],
  NEEDS_CHANGES: ['VERIFIED_INTERNALLY', 'REJECTED'],
  VERIFIED_INTERNALLY: [],
  REJECTED: [],
};

const OFFER_TRANSITIONS: Record<VendorOfferModerationStatus, VendorOfferModerationStatus[]> = {
  DRAFT: ['PENDING_REVIEW'],
  NEEDS_CHANGES: ['PENDING_REVIEW'],
  REJECTED: ['PENDING_REVIEW'],
  PENDING_REVIEW: ['APPROVED', 'NEEDS_CHANGES', 'REJECTED'],
  APPROVED: ['PENDING_REVIEW'],
};

export function canTransitionApplication(
  from: VendorApplicationStatus,
  to: VendorApplicationStatus,
): boolean {
  return APPLICATION_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionKycDocument(
  from: KycDocumentVerificationStatus,
  to: KycDocumentVerificationStatus,
): boolean {
  return KYC_DOCUMENT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionOfferModeration(
  from: VendorOfferModerationStatus,
  to: VendorOfferModerationStatus,
): boolean {
  return OFFER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function resolveScopedVendorId(actor: AuthenticatedPrincipal): string {
  if (actor.realm !== 'vendor') {
    throw new ForbiddenException({
      code: 'VENDOR_REALM_REQUIRED',
      message: 'Vendor realm authentication is required',
    });
  }
  const [vendorId] = Array.from(actor.vendorIds);
  if (!vendorId) {
    throw new ForbiddenException({
      code: 'VENDOR_SCOPE_FORBIDDEN',
      message: 'No active vendor tenancy assignment for this user',
    });
  }
  return vendorId;
}

export function assertVendorOwnership(actor: AuthenticatedPrincipal, vendorId: string): void {
  if (!actor.vendorIds.has(vendorId)) {
    throw new ForbiddenException({
      code: 'VENDOR_SCOPE_FORBIDDEN',
      message: 'You do not have access to this vendor tenant resource',
    });
  }
}

export function isPgUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

export function normalizeSlug(input: string, fallbackSuffix: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (base.length >= 2) {
    return base;
  }
  return `vendor-${fallbackSuffix.slice(0, 8)}`;
}

export function assertNonEmptyFileBuffer(buffer: Buffer, maxBytes: number): void {
  if (buffer.length === 0 || buffer.length > maxBytes) {
    throw new BadRequestException({
      code: 'INVALID_UPLOAD_SIZE',
      message: `Uploaded file size must be between 1 and ${maxBytes} bytes`,
    });
  }
}
