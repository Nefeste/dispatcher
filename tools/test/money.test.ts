import { describe, expect, test } from 'bun:test';
import type { RsPurchase } from '@gornitsa/kit/rustore-pay';
import { CAMPAIGN_PRODUCT, PRODUCT_TYPE, campaignOpen, campaignOwned } from '../../src/money/rules';

const ticket = (status: string, productId = CAMPAIGN_PRODUCT): RsPurchase => ({
  productPurchase: { productId, status, purchaseId: 'fixture', productType: PRODUCT_TYPE, sandbox: false },
});

describe('продолжение кампании', () => {
  test('восстановление принимает только подтверждённую разовую покупку продолжения', () => {
    expect(campaignOwned([ticket('PAID'), ticket('CONFIRMED', 'another_item'), ticket('REFUNDED')])).toBe(false);
    expect(campaignOwned([ticket('PROCESSING'), ticket('CONFIRMED')])).toBe(true);
  });

  test('купленное доступно без сети, предварительная сборка оставляет все смены доступными', () => {
    expect(campaignOpen(true, CAMPAIGN_PRODUCT)).toBe(true);
    expect(campaignOpen(true, null)).toBe(false);
    expect(campaignOpen(true, 'true')).toBe(false);
    expect(campaignOpen(false, null)).toBe(true);
  });
});
