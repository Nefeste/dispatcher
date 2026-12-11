// В5, решение #46: одна разовая покупка продолжения. Офлайн хранится только право на товар.
import type { RsPurchase } from '@gornitsa/kit/rustore-pay';

export const CAMPAIGN_PRODUCT = 'full_campaign';
export const PRODUCT_TYPE = 'NON_CONSUMABLE_PRODUCT';

export function campaignOwned(purchases: readonly RsPurchase[]): boolean {
  return purchases.some(({ productPurchase: p }) =>
    p?.productId === CAMPAIGN_PRODUCT && p.productType === PRODUCT_TYPE && p.status === 'CONFIRMED');
}

export function campaignOpen(gated: boolean, cached: string | null): boolean {
  return !gated || cached === CAMPAIGN_PRODUCT;
}
