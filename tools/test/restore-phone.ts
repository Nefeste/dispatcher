// Отдельный процесс, чтобы подмены Android и магазина не перешли в другие тесты.
import { mock } from 'bun:test';
import { strict as assert } from 'node:assert';
import { memoryPhone } from './phone';
import { KEYS } from '../../src/state/storage';
import { weekShifts } from '../../src/state/week';
import { CAMPAIGN_PRODUCT as productId, PRODUCT_TYPE as productType } from '../../src/money/rules';

process.env.EXPO_PUBLIC_STORE = 'rustore';
process.env.EXPO_PUBLIC_RUSTORE_APP_ID = 'fixture';
const rows = memoryPhone({ [KEYS.purchase]: productId, [KEYS.continuation]: 'save' });
let file = '';
let writable = true;
let owned = false;
let purchases = 0;
let requests = 0;
let amountLabel = '299 ₽';
let installed = true;
let signedIn = true;
let historyError = false;
let outcome: 'ok' | 'cancel' | 'late' | 'wrong' = 'ok';
mock.module('react-native', () => ({ Platform: { OS: 'android' } }));
mock.module('expo-file-system', () => ({
  Paths: { document: 'app' },
  File: class {
    get exists() { return Boolean(file); }
    create() { if (!writable) throw new Error('storage'); }
    textSync() { return file; }
    write(s: string) { file = s; }
  },
}));
mock.module('@gornitsa/kit/rustore-pay', () => ({
  pay: {
    isRuStoreInstalled: async () => { requests++; return installed; },
    getUserAuthorizationStatus: async () => signedIn,
    getProducts: async (ids: string[]) => {
      assert.deepEqual(ids, [productId]);
      return [{ productId: 'other', amountLabel: '1 ₽', type: productType }, { productId, type: productType, amountLabel }];
    },
    getPurchases: async (...args: unknown[]) => {
      assert.deepEqual(args, [productType, 'CONFIRMED', null]);
      if (historyError) throw new Error('offline');
      return owned ? [{ productPurchase: { productId, productType, status: 'CONFIRMED' } }] : [];
    },
    purchase: async (...args: unknown[]) => {
      assert.deepEqual(args, [productId, null, null, null, null, null, 'ONE_STEP', 'DARK', {}]);
      purchases++;
      if (outcome === 'cancel') throw { code: 'ProductPurchaseCancelled' };
      if (outcome === 'late') { owned = true; throw new Error('lost response'); }
      return { productId: outcome === 'wrong' ? 'other' : productId, productType };
    },
  },
}));
const game = await import('../../src/money');
const buy = () => game.buyCampaign('299 ₽', () => true);
assert.equal(await game.loadCampaignAccess(), false);
assert.equal(rows.has(KEYS.purchase), false);
assert.equal(await buy(), 'error');
assert.equal(requests, 0);
assert.equal(await game.restoreCampaign(), 'empty');
owned = true;
writable = false;
assert.equal(await game.restoreCampaign(), 'localError');
assert.equal(game.needsAccessSave(), true);
assert.equal(await game.campaignPrice(), null);
const checked = requests;
installed = false;
writable = true;
assert.equal(await game.restoreCampaign(), 'open');
assert.equal(requests, checked);
assert.equal(game.needsAccessSave(), false);
installed = true;
const before = requests;
assert.equal(await game.loadCampaignAccess(), true);
assert.equal(requests, before);
assert.equal(rows.get(KEYS.continuation), 'save');
assert.equal(purchases, 0);

// Переустановка с копией пройденной недели. Перед оплатой игра ещё раз ищет старую покупку.
file = '';
const best = Object.fromEntries(weekShifts().map(({ id }) => [id, { accepted: 1 }]));
rows.set(KEYS.progress, JSON.stringify({ best }));
assert.equal(await buy(), 'open');
assert.equal(purchases, 0);
owned = false;
file = '';
// Нельзя начинать оплату, если нет магазина, авторизации, ответа об уже купленном или согласия на текущую цену.
installed = false;
assert.equal(await buy(), 'noStore');
installed = true;
signedIn = false;
assert.equal(await buy(), 'signIn');
signedIn = true;
historyError = true;
assert.equal(await buy(), 'error');
historyError = false;
amountLabel = '  ';
assert.equal(await game.campaignPrice(), null);
assert.equal(await buy(), 'priceChanged');
amountLabel = '349 ₽';
assert.equal(await buy(), 'priceChanged');
amountLabel = '299 ₽';
assert.equal(await game.campaignPrice(), amountLabel);
let visible = true;
assert.equal(await game.buyCampaign(amountLabel, () => {
  const open = visible;
  visible = false;
  return open;
}), 'cancelled');
assert.equal(purchases, 0);

outcome = 'cancel';
assert.equal(await buy(), 'cancelled');
outcome = 'wrong';
assert.equal(await buy(), 'error');
assert.equal(await game.loadCampaignAccess(), false);

outcome = 'late';
assert.equal(await buy(), 'open');
assert.equal(file, productId);
file = '';
owned = false;
outcome = 'ok';
writable = false;
const paidBefore = purchases;
assert.deepEqual(await Promise.all([buy(), buy()]), ['localError', 'localError']);
assert.equal(purchases, paidBefore + 1);
assert.equal(await game.loadCampaignAccess(), false);
assert.equal(game.needsAccessSave(), true);
writable = true;
assert.equal(await game.restoreCampaign(), 'open');
assert.equal(purchases, paidBefore + 1);
assert.equal(file, productId);
assert.equal(rows.get(KEYS.continuation), 'save');
