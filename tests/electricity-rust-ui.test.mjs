import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  WIND_POWER_EMPIRICAL_TABLE,
  WIND_TURRET_PRESETS,
  calculateEmpiricalWind,
  calculateWindTurbine,
} from '../src/utils/electricityMath.js';
import { DEFAULT_SCHEMES } from '../src/data/defaultSchemes.js';
import { getComponentById } from '../src/data/rustElectricComponents.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('empirical wind power table covers GRND..14 with exact Korrektor 146h test values', () => {
  assert.equal(WIND_POWER_EMPIRICAL_TABLE.length, 15);
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[0].label, 'GRND');
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[0].avgRawW, 67.7);
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[0].usableW, 54);
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[8].avgRawW, 101.9);
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[8].usableW, 81);
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[8].costTier, 'optimal');
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[12].avgRawW, 117.8);
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[12].usableW, 94);
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[12].costTier, 'expensive');
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[14].avgRawW, 125.4);
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[14].usableW, 100);
  assert.equal(WIND_POWER_EMPIRICAL_TABLE[14].precision, 'projected');

  assert.deepEqual(
    WIND_TURRET_PRESETS.map((p) => [p.floor, p.turrets, p.loadW]),
    [
      [3, 6, 61],
      [6, 7, 71],
      [9, 8, 81],
      [12, 9, 91],
    ]
  );

  const solved = calculateEmpiricalWind({ targetUsableW: 81, terrain: 'plain' });
  assert.equal(solved.floor, 8);
  assert.equal(solved.usableW, 81);
  assert.equal(solved.turbinesNeeded, 1);

  const multi = calculateEmpiricalWind({ targetUsableW: 150, terrain: 'plain' });
  assert.equal(multi.exceedsSingleTurbine, true);
  assert.equal(multi.turbinesNeeded, 2);

  // Preserve legacy calculateWindTurbine contract
  const legacy = calculateWindTurbine({ targetPower: 200, terrain: 'plain' });
  assert.ok(legacy.turbinesNeeded >= 2);
});

test('rustCctvAndGuides.js contains all 5 monuments, 27 exact CCTV codes, 3 seismic tiers, and 4 video guides', () => {
  const src = fs.readFileSync(path.join(rootDir, 'src/data/rustCctvAndGuides.js'), 'utf8');
  const expectedCodes = [
    'OILRIG2L6D', 'OILRIG2L6C', 'OILRIG2L6B', 'OILRIG2L6A', 'OILRIG2EXHAUST', 'OILRIG2HELI',
    'OILRIG2L5', 'OILRIG2L4', 'OILRIG2L3B', 'OILRIG2L3A', 'OILRIG2L2', 'OILRIG2L1', 'OILRIG2DOCK',
    'OILRIG1L4', 'OILRIG1L3', 'OILRIG1L2', 'OILRIG1L1', 'OILRIG1DOCK', 'OILRIG1HELI',
    'DOME1', 'DOMETOP',
    'AIRFIELDGARAGE',
    'SILOEXIT1', 'SILOSHIPPING', 'SILOEXIT2', 'SILOTOWER', 'SILOMISSILE',
  ];
  assert.equal(expectedCodes.length, 27);
  for (const code of expectedCodes) {
    assert.ok(src.includes(`'${code}'`), `Missing CCTV code: ${code}`);
  }
  const expectedVideos = ['_W99y6EU2oc', 'LRI-BCyAVpk', '7uajbB9sd8o', 'U7t_o7HASjg'];
  for (const vid of expectedVideos) {
    assert.ok(src.includes(vid), `Missing YouTube guide ID: ${vid}`);
  }
  assert.ok(src.includes('powerRw: 1') && src.includes('powerRw: 2') && src.includes('powerRw: 3'));
});

test('all built-in schemes stay inside bounds, have no overlapping cards, and keep generation on the roof', () => {
  assert.ok(DEFAULT_SCHEMES.length >= 6);
  for (const scheme of DEFAULT_SCHEMES) {
    assert.ok(Array.isArray(scheme.nodes) && scheme.nodes.length > 0);
    for (let i = 0; i < scheme.nodes.length; i += 1) {
      const a = scheme.nodes[i];
      const comp = getComponentById(a.componentId);
      assert.ok(comp, `${scheme.id}.${a.id}: unknown componentId ${a.componentId}`);
      assert.ok(a.x >= 60 && a.x <= 940, `${scheme.id}.${a.id}: x=${a.x} out of 60..940`);
      assert.ok(a.y >= 60 && a.y <= 540, `${scheme.id}.${a.id}: y=${a.y} out of 60..540`);

      if (comp.category === 'generation') {
        assert.ok(a.y <= 155, `${scheme.id}.${a.id}: generator should sit on roof (y<=155), got y=${a.y}`);
      }

      for (let j = i + 1; j < scheme.nodes.length; j += 1) {
        const b = scheme.nodes[j];
        const dx = Math.abs(a.x - b.x);
        const dy = Math.abs(a.y - b.y);
        assert.ok(
          dx >= 120 || dy >= 65,
          `${scheme.id}: nodes ${a.id}(${a.x},${a.y}) and ${b.id}(${b.x},${b.y}) overlap (dx=${dx}, dy=${dy})`
        );
      }
    }
  }
});

test('new v2.24.74 localization keys have ru/ua/en parity and zero Russian letters in ua', () => {
  const ru = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/locales/ru.json'), 'utf8'));
  const ua = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/locales/ua.json'), 'utf8'));
  const en = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/locales/en.json'), 'utf8'));

  assert.deepEqual(Object.keys(ua).sort(), Object.keys(ru).sort());
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ru).sort());

  const newPrefixes = ['elec_tab_cctv', 'elec_wind_table_', 'elec_wind_cost_', 'elec_wind_trouble_', 'elec_skin_', 'elec_house_', 'elec_cctv_', 'elec_seismic_', 'elec_guides_'];
  for (const [k, v] of Object.entries(ua)) {
    if (newPrefixes.some((pref) => k.startsWith(pref))) {
      assert.ok(!/[ыэъёЫЭЪЁ]/.test(String(v)), `Russian letter found in ua key ${k}: ${v}`);
    }
  }
});
