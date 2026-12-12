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
    isRuStoreInstalled: async () => { requests++; return true; },
    getUserAuthorizationStatus: async () => true,
    getPurchases: async () => owned ? [{ productPurchase: { productId, productType, status: 'CONFIRMED' } }] : [],
    purchase: async () => { purchases++; return { productId, productType }; },
  },
}));
const game = await import('../../src/money');
assert.equal(await game.loadCampaignAccess(), false);
assert.equal(rows.has(KEYS.purchase), false);
assert.equal(await game.buyCampaign(), 'error');
assert.equal(requests, 0);
assert.equal(await game.restoreCampaign(), 'empty');
owned = true;
writable = false;
assert.equal(await game.restoreCampaign(), 'localError');
writable = true;
assert.equal(await game.restoreCampaign(), 'open');
const before = requests;
assert.equal(await game.loadCampaignAccess(), true);
assert.equal(requests, before);
assert.equal(rows.get(KEYS.continuation), 'save');
assert.equal(purchases, 0);

// Переустановка с копией пройденной недели. Перед оплатой игра ещё раз ищет старую покупку.
file = '';
const best = Object.fromEntries(weekShifts().map(({ id }) => [id, { accepted: 1 }]));
rows.set(KEYS.progress, JSON.stringify({ best }));
assert.equal(await game.buyCampaign(), 'open');
assert.equal(purchases, 0);
owned = false;
file = '';
assert.deepEqual(await Promise.all([game.buyCampaign(), game.buyCampaign()]), ['open', 'open']);
assert.equal(purchases, 1);
assert.equal(file, productId);
