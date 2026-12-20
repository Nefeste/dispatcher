// Образцы сохранений (путь к 1.0, В1; ADR устава 0004; docs/04-data-model.md, §3): хранилище телефона, записанное
// каждой версией с 0.24.0, читается нынешним кодом, и игрок видит то же, что видел тогда, — настройки, станцию, журнал
// недели, лучшие итоги и журнал сбоев. Незаконченная смена продолжается, если её схема (`SAVE_V`) та же; другая схема —
// смена не продолжается, это записанная потеря (комментарий у `SAVE_V` в src/state/session.ts), остальное — целиком.
//
// Образец пишет tools/test/make-save-fixture.ts в PR, который меняет версию; прежние не пересоздаются: их SHA-256 здесь.
import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SEALED: Record<string, string> = {
  // код тега v0.24.0 — первая сборка, которую ставит владелец (журнала сбоев в ней нет)
  '0.24.0': '231ecf91d94816770e23622a525860a1ad755ac6431c6cb6fc7f0553a6edf63c',
  '0.25.0': 'fa215bd85d718959789e52a70664699e8179a920d253015a8cf97bb837aeb365',
  '0.26.0': '33c5db09f1afc8fef9a91c4a2e72532e3e3855e4d7d9a933a673922a3bd0a753',
  '0.27.0': 'b2e56036f7a964c987371b0d68438e09cd9d0b04cdd863b388736320c69d927b',
  '0.28.0': '3ad91f2484aae33bb17d34fc4eec1f5b760884b73d45c4723e34bcaae10a9a4c',
  '0.29.0': '71936138c1bb57f2bff795b17509fa02779585728d08812c71eddc9d986e2a82',
  '0.30.0': '41322906a96067a0e9e0da0b780b29d05e27da3f68bfb5ce5d8a3bcf644a460f',
  '0.31.0': 'b51913e4dcb513cb632275d52d5c510b64e27e66a7eec87059188ca398b9a2c2',
  '0.32.0': '98de59d9f8a4c4639ee9d35e7447b875a40d7667c8d16439d647f5d6d3ce36b5',
  '0.33.0': 'd82df06e8197c1a2992e3f68e3e2174824e17c32d4f30363ff2566fc1b396334',
  '0.34.0': '74ea4190741ab105b8b56574b757b972e65ef02cf688af768b9ea6bc432d0de7',
  '0.35.0': 'bd0f6a888337c05cccb286235327c5b54de63a64c76a8a0880b5f310c8e8a340',
  '0.36.0': 'e6b869968be4e20a19dbac85bfb0afbbf981a45544c1b8aa33bc498f22248de2',
  '0.37.0': '342505721844a7b3c7c8d5f88674d4c8978ae678239933aa6073a3d7d039a9ca',
  '0.38.0': '448d3c0bf7a85ea6dc015cad9fde9135a286cc7d7ffab1ef5943278c8b370de8',
  '0.39.0': '4130d8b6643c3aa09da31f93c79b0f1eaf5634e9e2e8a5dbd0905a1c1e38f6d3',
  '0.40.0': 'd741ac77e335b745f047d9cb3b1adaff9a2603313240b8bae30ddb7f48e6867b',
  '0.41.0': '9e3146a64441a79d0dc74362367fc54cef5da160f09c3fa5c7d9f0127ac647e5',
  '0.42.0': '508a5b258a41f37813e0e7011b59cb588cd5ece172d17a20e887f8a6afa8870d',
  '0.43.0': '6a3726a513c659497b052466e7417a5dce8d4e68cfc55a93a1565881a5ef8f9e',
  '0.44.0': '59438f95237e182b92af21e93477128f5b4d87de254a2a4fb026035c99e61caa',
  '0.45.0': 'ce026be86056c983b96152d8cab53c8bb1f14bc350b0f757587f68c8e04cbb40',
  '0.46.0': '6d269db0456aa2b0ab813663c04cfaa9e3e9f54dd30bbf4e3c563551a04a4171',
  '0.47.0': 'fa82d05bd1acdba33c8a401744a1c9edf73b63d81f59cc2cba174ed5a3ca3fb2',
  '0.48.0': 'f5917bbe0283b9995677747ad3b5bd8074ebdb5b10e1e399ad8ec8392f2eded2',
  '0.49.0': 'e79620b217acde396e893a2b0c570c5451ad5679ca75809edf55fef5c2975df8',
  '0.50.0': '07c67501bd94a91877bbc921888ff630048eef15b6cc3f7f16fd46c497f5b2e7',
  '0.51.0': '64e6f7221cc999c68b184b5f0407084c50a2c840b1031360ad1576f25330125e',
  '1.0.0': '6a1939cc34926e9ce428cde327efe94d1696c633156da0a9d6b041991bab552b',
  '1.0.2': 'f667e44c9fc7cfce6dea1f185b5a9e3bc7e9f62078e31c53e902d192fafb67d4',
  '1.0.3': '0f49a67d996379fddb2912f07187e1eb432818326ae8e11ff588f66a19fea986',
  '1.0.4': 'bc596591758b4835434380c04ccab64244a7fc1f5cae1bbee1ce3a80a3ed11e2',
  '1.0.5': 'accf3fa05bf9d0b35e2746f135d73b402e478bb0c1fdc97399fb37214cea134e',
  '1.0.6': '6aaba518b37dc83747b2e347ba5ccdeeed7bb97d901507ca3bffb2f77a027652',
  '1.0.7': '54b8e35c5c6e63a58c9269ede9d68e21ed187a53dc438b0b182ef2b1bf707726',
  '1.0.8': '3cb7583f85a66fc0c30cf1482162784869929d23d4844ad3a584726d6f5aff77',
  '1.0.9': 'cbb19c0559ec2f14a4ee9046696f7267da955a97602770e94a32cfa27a38d437',
  '1.0.10': '422fb33bb2bbe6687b22b93b7c3d67dc82ea96e4d1b44aba1e4f832880e41e4e',
  '1.1.0': 'e2b0fe3d53314fa46d0fee85c0f2cb2134d6ffc27dcea9beec834c57293244d0',
  '1.0.11': 'b3480ca2aa1cceadd9318d6c90a59d64a45bcd406261f6b3752b8d55aa68c970',
  '1.0.1': '7f57ad74e82ece7b928efb440e53c97d75f8c3335f55569553a05c7c5db442d1',
};

const DIR = join(import.meta.dir, 'fixtures/saves');
const ROOT = join(import.meta.dir, '../..');
const files = readdirSync(DIR).filter(f => f.endsWith('.json')).sort();

interface Seen {
  settings: Record<string, unknown>;
  station: { fund: number; done: string[]; decided: number; extra: number; kits: Record<string, number>; level?: string };
  weekShifts: string[];
  best: Record<string, unknown>;
  crashlog: number;
  shift: { setup: string; seed: number; commands: number; t: number; level?: string };
}
interface Fixture { version: string; saveV: number; keys: Record<string, string>; seen: Seen }
interface Read extends Omit<Seen, 'shift'> { saveV: number; saved: string | null; shift: (Seen['shift'] & { over: boolean }) | null }

describe('образцы сохранений', () => {
  test('каждый образец закреплён, и каждый закреплённый лежит на месте', () => {
    expect(files.length).toBeGreaterThan(0);
    expect(files.map(f => f.replace(/\.json$/, ''))).toEqual(Object.keys(SEALED).sort());
    for (const f of files) {
      const sha = createHash('sha256').update(readFileSync(join(DIR, f))).digest('hex');
      expect(`${f} ${sha}`).toBe(`${f} ${SEALED[f.replace(/\.json$/, '')]}`);
    }
  });

  for (const f of files) {
    test(`${f}: нынешний код видит то же, что видел игрок`, () => {
      const fx = JSON.parse(readFileSync(join(DIR, f), 'utf8')) as Fixture;
      expect(fx.version).toBe(f.replace(/\.json$/, ''));
      // свой процесс: модули игры держат хранилище и смену в себе
      const run = Bun.spawnSync(['bun', 'tools/test/read-save.ts', join(DIR, f)], { cwd: ROOT, env: process.env });
      expect(run.stderr.toString()).toBe('');
      expect(run.exitCode).toBe(0);
      const got = JSON.parse(run.stdout.toString()) as Read;

      expect(got.settings).toEqual({
        music: fx.seen.settings.sound !== false, musicVolume: 25, soundVolume: 80, ...fx.seen.settings,
      });
      expect(got.station).toEqual(fx.seen.station);
      expect(got.weekShifts).toEqual(fx.seen.weekShifts);
      expect(got.best).toEqual(fx.seen.best);
      expect(got.crashlog).toBe(fx.seen.crashlog);

      if (fx.saveV === got.saveV) {
        // та же схема — смена продолжается с той же секунды и теми же командами
        expect(got.saved).toBe(fx.seen.shift.setup);
        expect(got.shift).toEqual({ ...fx.seen.shift, over: false });
      } else {
        // другая схема: эта смена по новым правилам переигралась бы в другую — не продолжается, игра не падает
        expect(got.saved).toBeNull();
        expect(got.shift).toBeNull();
      }
    }, 60_000);
  }
});
