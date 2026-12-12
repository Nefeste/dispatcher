// RuStore Pay из набора студии (ADR 0022, gornitsa-kit v1.1.0). Только Android, с номером из RuStore Console.
import { Platform } from 'react-native';
import { pay } from '@gornitsa/kit/rustore-pay';
import { buy } from '@gornitsa/kit/rustore-pay/rules';
import { File, Paths } from 'expo-file-system';
import { freeOpen } from '../state/free';
import { readBest } from '../state/progress';
import { KEYS, writeRaw } from '../state/storage';
import { CAMPAIGN_PRODUCT, PRODUCT_TYPE, campaignOpen, campaignOwned, saveAccess } from './rules';

export const purchaseEnabled = Platform.OS === 'android' && process.env.EXPO_PUBLIC_STORE !== 'other' && Boolean(process.env.EXPO_PUBLIC_RUSTORE_APP_ID?.trim());

export type PurchaseStatus = 'open' | 'empty' | 'noStore' | 'signIn' | 'error' | 'cancelled' | 'localError';
let pending: Promise<PurchaseStatus> | null = null;

// ADR 0011. В резервную копию входит только база, файл остаётся в этой установке.
const marker = () => new File(Paths.document, 'campaign-v1');

export async function loadCampaignAccess(): Promise<boolean> {
  if (!purchaseEnabled) return true;
  await writeRaw(KEYS.purchase, null);
  try {
    const file = marker();
    return campaignOpen(true, file.exists ? file.textSync() : null);
  } catch {
    return false;
  }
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
    if (status === 'open' && !saveAccess(marker)) return 'localError';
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

export async function buyCampaign(): Promise<PurchaseStatus> {
  if (!freeOpen(await readBest())) return 'error';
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
