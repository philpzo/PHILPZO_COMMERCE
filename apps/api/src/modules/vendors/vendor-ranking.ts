import { formatPaiseToInr } from '@philpzo/contracts';

export interface RankableOfferInput {
  offerId: string;
  vendorId: string;
  vendorSlug: string | null;
  vendorDisplayName: string;
  vendorIsDemo: boolean;
  vendorDemoDisclaimer: string | null;
  productId: string;
  productVariantId: string;
  sellerSku: string;
  currency: string;
  pricePaise: number;
  compareAtPricePaise: number | null;
  conditionNote: string | null;
  dispatchHandlingDays: number | null;
  isDemo: boolean;
  approvedAt: Date | null;
}

export interface RankedVendorOffer {
  offerId: string;
  rank: number;
  vendor: {
    id: string;
    slug: string | null;
    publicStoreName: string;
    isDemo: boolean;
    demoDisclaimer: string | null;
  };
  productId: string;
  productVariantId: string;
  sellerSku: string;
  currency: 'INR';
  pricePaise: number;
  formattedPriceInr: string;
  compareAtPricePaise: number | null;
  formattedCompareAtInr: string | null;
  savingsPaise: number;
  conditionNote: string | null;
  dispatchHandlingDays: number | null;
  isDemo: boolean;
  isLowestPrice: boolean;
  rankingMode: 'DETERMINISTIC_PRICE_BASELINE';
  rankingExplanation: string;
  availabilityDisclaimer: string;
}

export const PHASE4_AVAILABILITY_DISCLAIMER =
  'Real-time inventory stock and delivery SLA promises are not active in Phase 4.';

/**
 * Deterministic, explainable baseline offer ranking:
 * 1. Effective vendor price ascending (integer paise)
 * 2. Earlier moderator approval timestamp ascending (nulls last)
 * 3. Stable offer UUID ascending tie-breaker
 */
export function rankVendorOffersDeterministically(
  offers: RankableOfferInput[],
): RankedVendorOffer[] {
  if (offers.length === 0) {
    return [];
  }

  const sorted = [...offers].sort((a, b) => {
    if (a.pricePaise !== b.pricePaise) {
      return a.pricePaise - b.pricePaise;
    }
    const timeA = a.approvedAt ? a.approvedAt.getTime() : Number.MAX_SAFE_INTEGER;
    const timeB = b.approvedAt ? b.approvedAt.getTime() : Number.MAX_SAFE_INTEGER;
    if (timeA !== timeB) {
      return timeA - timeB;
    }
    return a.offerId.localeCompare(b.offerId);
  });

  const lowestPrice = sorted[0]!.pricePaise;

  return sorted.map((offer, index) => {
    const rank = index + 1;
    const formattedPriceInr = formatPaiseToInr(offer.pricePaise);
    const formattedCompareAtInr =
      offer.compareAtPricePaise !== null ? formatPaiseToInr(offer.compareAtPricePaise) : null;
    const savingsPaise =
      offer.compareAtPricePaise !== null && offer.compareAtPricePaise > offer.pricePaise
        ? offer.compareAtPricePaise - offer.pricePaise
        : 0;
    const isLowestPrice = offer.pricePaise === lowestPrice;
    const deltaPaise = offer.pricePaise - lowestPrice;

    let rankingExplanation: string;
    if (rank === 1 && sorted.length === 1) {
      rankingExplanation = `Rank #1: Only approved vendor offer at ${formattedPriceInr} (lowest verified INR price baseline).`;
    } else if (isLowestPrice && rank === 1) {
      rankingExplanation = `Rank #1: Lowest verified INR price (${formattedPriceInr})${
        sorted[1] && sorted[1].pricePaise === lowestPrice
          ? '; tie broken deterministically by earlier offer approval.'
          : '.'
      }`;
    } else if (isLowestPrice) {
      rankingExplanation = `Rank #${rank}: Tied at lowest verified INR price (${formattedPriceInr}); ordered by deterministic approval & ID tie-breaker.`;
    } else {
      rankingExplanation = `Rank #${rank}: ${formatPaiseToInr(deltaPaise)} above the lowest verified INR offer (${formatPaiseToInr(lowestPrice)}).`;
    }

    return {
      offerId: offer.offerId,
      rank,
      vendor: {
        id: offer.vendorId,
        slug: offer.vendorSlug,
        publicStoreName: offer.vendorDisplayName,
        isDemo: offer.vendorIsDemo,
        demoDisclaimer: offer.vendorDemoDisclaimer,
      },
      productId: offer.productId,
      productVariantId: offer.productVariantId,
      sellerSku: offer.sellerSku,
      currency: 'INR',
      pricePaise: offer.pricePaise,
      formattedPriceInr,
      compareAtPricePaise: offer.compareAtPricePaise,
      formattedCompareAtInr,
      savingsPaise,
      conditionNote: offer.conditionNote,
      dispatchHandlingDays: offer.dispatchHandlingDays,
      isDemo: offer.isDemo,
      isLowestPrice,
      rankingMode: 'DETERMINISTIC_PRICE_BASELINE',
      rankingExplanation,
      availabilityDisclaimer: PHASE4_AVAILABILITY_DISCLAIMER,
    };
  });
}
