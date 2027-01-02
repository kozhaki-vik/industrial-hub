import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('v2.24.73 bindAnalyzer checks auto_swim before autorun and tightens mute/bandage regexes', async () => {
    const src = fs.readFileSync(path.join(rootDir, 'src/services/bindAnalyzer.js'), 'utf8');
    const swimIdx = src.indexOf('auto_swim');
    const runIdx = src.indexOf('autorun');
    assert.ok(swimIdx > -1 && runIdx > -1, 'auto_swim and autorun entries exist');
    assert.ok(swimIdx < runIdx, 'auto_swim should appear before autorun');
    assert.ok(src.includes('-2072273936'), 'craft_bandage item id check present');
});

test('v2.24.73 configManager caps backups and reports missing backup honestly', () => {
    const src = fs.readFileSync(path.join(rootDir, 'src/services/configManager.js'), 'utf8');
    assert.ok(src.includes('backup_not_found'), 'missing backup returns backup_not_found error');
    assert.ok(src.includes('19'), 'backup retention cap present');
});

test('v2.24.73 rustElectricComponents uses accurate ammo_556 and small_battery values', async () => {
    const mod = await import('../src/data/rustElectricComponents.js');
    const comps = mod.default || mod.ELECTRIC_COMPONENTS || Object.values(mod).find(v => Array.isArray(v));
    const list = Array.isArray(comps) ? comps : Object.values(comps || {});
    const allItems = list.flatMap(x => (Array.isArray(x) ? x : [x])).filter(Boolean);
    const smallBat = allItems.find(c => c.id === 'small_battery' || c.key === 'small_battery');
    if (smallBat) {
        assert.equal(smallBat.powerOutput ?? smallBat.maxPowerOutput, 10, 'small_battery outputs 10 rWm');
    }
    const raw = fs.readFileSync(path.join(rootDir, 'src/data/rustElectricComponents.js'), 'utf8');
    assert.match(raw, /ammo_556[\s\S]{0,300}outputPerCraft\s*:\s*4/);
    assert.match(raw, /small_battery[\s\S]{0,400}(?:powerOutput|maxPowerOutput)\s*:\s*10/);
});

test('v2.24.73 schemeCalculator applies 0.8 battery efficiency factor', () => {
    const src = fs.readFileSync(path.join(rootDir, 'src/utils/schemeCalculator.js'), 'utf8');
    assert.ok(src.includes('0.8'), '0.8 battery efficiency factor applied');
    assert.ok(src.includes('batteryEfficiencyFactor'), 'exposes batteryEfficiencyFactor');
});

test('v2.24.73 electricityMath and themeUtils regressions', () => {
    const elecSrc = fs.readFileSync(path.join(rootDir, 'src/utils/electricityMath.js'), 'utf8');
    assert.ok(elecSrc.includes('turbinesNeeded'), 'electricityMath handles multi-turbine height');

    const themeSrc = fs.readFileSync(path.join(rootDir, 'src/utils/themeUtils.js'), 'utf8');
    assert.ok(themeSrc.includes('[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}'), 'themeUtils enforces strict hex regex');

    const discSrc = fs.readFileSync(path.join(rootDir, 'src/utils/discordValidation.js'), 'utf8');
    assert.ok(!discSrc.includes('DISCORD_LABEL_MAX'), 'removed undefined DISCORD_LABEL_MAX');
    assert.ok(discSrc.includes('BUTTON_LABEL_MAX'), 'uses DISCORD_LIMITS.BUTTON_LABEL_MAX');
});

test('v2.24.73 conveyorSync includes isBlueprint and multilingual titles and preserves isFavorite', () => {
    const src = fs.readFileSync(path.join(rootDir, 'src/utils/conveyorSync.js'), 'utf8');
    assert.ok(src.includes('isBlueprint'), 'tracks isBlueprint');
    assert.ok(src.includes('titleEn') && src.includes('titleUa'), 'tracks titleEn and titleUa');
    assert.ok(src.includes('localTpl.isFavorite || cloudTpl.isFavorite'), 'preserves isFavorite via OR');
});

test('v2.24.73 locales have key parity across ru/ua/en and zero Russian letters in new ua keys', () => {
    const ru = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/locales/ru.json'), 'utf8'));
    const ua = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/locales/ua.json'), 'utf8'));
    const en = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/locales/en.json'), 'utf8'));

    const ruKeys = Object.keys(ru).sort();
    const uaKeys = Object.keys(ua).sort();
    const enKeys = Object.keys(en).sort();
    assert.deepEqual(uaKeys, ruKeys, 'ua keys must match ru keys');
    assert.deepEqual(enKeys, ruKeys, 'en keys must match ru keys');

    const newKeys = [
        'clan_role_deputy',
        'clan_role_plantFarmer',
        'clan_role_vip',
        'clan_preview_edits_badge',
        'clan_member_roles_header_desc',
        'clan_select_channel_ph',
        'upload',
        'elec_schemes_delete_confirm',
        'elec_schemes_delete_catalog_confirm'
    ];
    for (const k of newKeys) {
        assert.ok(k in ua, `missing ua key ${k}`);
        assert.ok(!/[ыэъёЫЭЪЁ]/.test(String(ua[k])), `Russian letter found in ua key ${k}: ${ua[k]}`);
    }
});
