// RuStore Pay из набора студии (ADR 0022, gornitsa-kit v1.1.0). Только Android, с номером из RuStore Console.
import { Platform } from 'react-native';
import { pay } from '@gornitsa/kit/rustore-pay';
import { buy } from '@gornitsa/kit/rustore-pay/rules';
import { KEYS, readRaw, writeRaw } from '../state/storage';
import { CAMPAIGN_PRODUCT, PRODUCT_TYPE, campaignOpen, campaignOwned } from './rules';

export const purchaseEnabled = Platform.OS === 'android' && process.env.EXPO_PUBLIC_STORE !== 'other' && Boolean(process.env.EXPO_PUBLIC_RUSTORE_APP_ID?.trim());

export type PurchaseStatus = 'open' | 'empty' | 'noStore' | 'signIn' | 'error' | 'cancelled';
let pending: Promise<PurchaseStatus> | null = null;

export async function loadCampaignAccess(): Promise<boolean> {
  return campaignOpen(purchaseEnabled, purchaseEnabled ? await readRaw(KEYS.purchase) : null);
}

export async function campaignPrice(): Promise<string | null> {
  if (!purchaseEnabled || !pay) return null;
  try {
    const products = await pay.getProducts([CAMPAIGN_PRODUCT]);
    return products.find(p => p.productId === CAMPAIGN_PRODUCT && p.type === PRODUCT_TYPE)?.amountLabel || null;
  } catch {
    return null;
  }
}

function transact(action: (store: NonNullable<typeof pay>) => Promise<PurchaseStatus>): Promise<PurchaseStatus> {
  if (!purchaseEnabled || !pay) return Promise.resolve('error');
  const store = pay;
  pending ??= (async () => {
    if (await loadCampaignAccess()) return 'open';
    if (!(await store.isRuStoreInstalled())) return 'noStore';
    if (!(await store.getUserAuthorizationStatus())) return 'signIn';
    const status = await action(store);
    if (status === 'open') await writeRaw(KEYS.purchase, CAMPAIGN_PRODUCT);
    return status;
  })().catch((): PurchaseStatus => 'error').finally(() => { pending = null; });
  return pending;
}

async function restore(store: NonNullable<typeof pay>): Promise<PurchaseStatus> {
  const list = await store.getPurchases(PRODUCT_TYPE, 'CONFIRMED', null);
  return campaignOwned(list) ? 'open' : 'empty';
}

export function restoreCampaign(): Promise<PurchaseStatus> {
  return transact(restore);
}

export function buyCampaign(): Promise<PurchaseStatus> {
  return transact(async store => {
    // После переустановки или отложенного ответа сначала проверяем прежнюю оплату.
    if (await restore(store) === 'open') return 'open';
    const result = await buy(store, CAMPAIGN_PRODUCT, 'DARK');
    if (result.ok && result.result.productId === CAMPAIGN_PRODUCT && result.result.productType === PRODUCT_TYPE) return 'open';
    const restored = await restore(store).catch(() => 'error');
    if (restored === 'open') return 'open';
    return !result.ok && result.cancelled ? 'cancelled' : 'error';
  });
}
