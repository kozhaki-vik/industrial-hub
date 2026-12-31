import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');
const workspaceRoot = path.resolve(clientRoot, '..');
const webRoot = path.join(workspaceRoot, 'Industrial Hub Web');
const serverRoot = path.join(workspaceRoot, 'Industrial Hub Server');
const botRoot = path.join(workspaceRoot, 'Discord_Hub');

const checkOnly = process.argv.includes('--check');

if (!fs.existsSync(webRoot) || !fs.existsSync(serverRoot) || !fs.existsSync(botRoot)) {
    console.warn('[sync-shared-data] Sibling repositories not present — skipping cross-repo shared data check.');
    process.exit(0);
}

const drifts = [];
const updated = [];

function stripBom(str) {
    return str.replace(/^\uFEFF/, '');
}

function readUtf8(p) {
    return stripBom(fs.readFileSync(p, 'utf8'));
}

function normEol(str) {
    return str.replace(/\r\n/g, '\n');
}

function writeUtf8NoBom(p, content) {
    fs.writeFileSync(p, normEol(content), { encoding: 'utf8' });
}

function syncExactFile(srcRel, dstRel, srcAbs, dstAbs) {
    const srcBuf = fs.readFileSync(srcAbs);
    const dstExists = fs.existsSync(dstAbs);
    const dstBuf = dstExists ? fs.readFileSync(dstAbs) : null;
    if (dstBuf && srcBuf.equals(dstBuf)) return;
    if (checkOnly) {
        drifts.push(`${dstRel} differs from ${srcRel}`);
    } else {
        fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
        fs.writeFileSync(dstAbs, srcBuf);
        updated.push(dstRel);
    }
}

function syncGeneratedText(label, dstAbs, expectedText) {
    const expectedNorm = normEol(expectedText);
    const actualNorm = fs.existsSync(dstAbs) ? normEol(fs.readFileSync(dstAbs, 'utf8')) : null;
    if (actualNorm === expectedNorm) return;
    if (checkOnly) {
        drifts.push(`${label} is out of sync with source`);
    } else {
        fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
        writeUtf8NoBom(dstAbs, expectedNorm);
        updated.push(label);
    }
}

function extractRawItemsArray(sourceText) {
    const m = sourceText.match(/const\s+rawItemsDB\s*=\s*(\[[\s\S]*?\]);/);
    if (!m) {
        throw new Error('Could not locate const rawItemsDB = [...] array');
    }
    return { fullMatch: m[0], arrayText: m[1], data: JSON.parse(m[1]) };
}

// 1a. items_ru.json (Client -> Web)
const itemsRuClientPath = path.join(clientRoot, 'src', 'data', 'items_ru.json');
const itemsRuWebPath = path.join(webRoot, 'src', 'data', 'items_ru.json');
syncExactFile(
    'Industrial Hub/src/data/items_ru.json',
    'Industrial Hub Web/src/data/items_ru.json',
    itemsRuClientPath,
    itemsRuWebPath
);

// 1b. rustItemLabels.json (generated from items_ru.json with lowercased sorted keys)
const itemsRuObj = JSON.parse(readUtf8(itemsRuClientPath));
const lowerEntries = [];
for (const [k, v] of Object.entries(itemsRuObj)) {
    const lk = String(k).trim().toLowerCase();
    const label = typeof v === 'string' ? v : (v && typeof v.name === 'string' ? v.name : '');
    if (lk && label) lowerEntries.push([lk, label]);
}
lowerEntries.sort((a, b) => a[0].localeCompare(b[0]));
const labelsObj = Object.fromEntries(lowerEntries);
const labelsPath = path.join(serverRoot, 'data', 'rustItemLabels.json');
syncGeneratedText(
    'Industrial Hub Server/data/rustItemLabels.json',
    labelsPath,
    JSON.stringify(labelsObj, null, 2) + '\n'
);

// 2. conveyorCatalog.json -> Client & Web defaultConveyors.js
const catalogPath = path.join(serverRoot, 'data', 'conveyorCatalog.json');
const catalog = JSON.parse(readUtf8(catalogPath));
const expectedDefaultConveyors = [
    `export const CONVEYOR_CATALOG_VERSION = ${JSON.stringify(catalog.version)};`,
    `export const CONVEYOR_CATALOG_UPDATED_AT = ${JSON.stringify(catalog.updatedAt)};`,
    '',
    `export const defaultCategories = ${JSON.stringify(catalog.categories, null, 2)};`,
    '',
    `export const defaultConveyors = ${JSON.stringify(catalog.templates, null, 2)};`,
    ''
].join('\n');
syncGeneratedText(
    'Industrial Hub/src/data/defaultConveyors.js',
    path.join(clientRoot, 'src', 'data', 'defaultConveyors.js'),
    expectedDefaultConveyors
);
syncGeneratedText(
    'Industrial Hub Web/src/data/defaultConveyors.js',
    path.join(webRoot, 'src', 'data', 'defaultConveyors.js'),
    expectedDefaultConveyors
);

// 3. conveyorLimitPresets.js (Client -> Web)
syncExactFile(
    'Industrial Hub/src/data/conveyorLimitPresets.js',
    'Industrial Hub Web/src/data/conveyorLimitPresets.js',
    path.join(clientRoot, 'src', 'data', 'conveyorLimitPresets.js'),
    path.join(webRoot, 'src', 'data', 'conveyorLimitPresets.js')
);

// 4. rustCategories.js (Client -> Web)
syncExactFile(
    'Industrial Hub/src/data/rustCategories.js',
    'Industrial Hub Web/src/data/rustCategories.js',
    path.join(clientRoot, 'src', 'data', 'rustCategories.js'),
    path.join(webRoot, 'src', 'data', 'rustCategories.js')
);

// 5a. legacyDefaultConveyors.js (Client -> Web)
const legacyClientPath = path.join(clientRoot, 'src', 'data', 'legacyDefaultConveyors.js');
const legacyWebPath = path.join(webRoot, 'src', 'data', 'legacyDefaultConveyors.js');
syncExactFile(
    'Industrial Hub/src/data/legacyDefaultConveyors.js',
    'Industrial Hub Web/src/data/legacyDefaultConveyors.js',
    legacyClientPath,
    legacyWebPath
);

// 5b. Verify LEGACY_PREINSTALLED_ITEMS_SIG_BY_ID parity vs Server legacyDefaultConveyors.json
const legacyJson = JSON.parse(readUtf8(path.join(serverRoot, 'data', 'legacyDefaultConveyors.json')));
const legacyJsText = readUtf8(legacyClientPath);
const legacyMatch = legacyJsText.match(/export\s+const\s+LEGACY_PREINSTALLED_ITEMS_SIG_BY_ID\s*=\s*(\{[\s\S]*?\});/);
if (!legacyMatch) {
    drifts.push('Could not parse LEGACY_PREINSTALLED_ITEMS_SIG_BY_ID in legacyDefaultConveyors.js');
} else {
    const jsById = JSON.parse(legacyMatch[1]);
    const srvById = legacyJson.byId || {};
    const jsJson = JSON.stringify(jsById);
    const srvJson = JSON.stringify(srvById);
    if (jsJson !== srvJson) {
        const msg = 'LEGACY_PREINSTALLED_ITEMS_SIG_BY_ID differs from Industrial Hub Server/data/legacyDefaultConveyors.json (byId)';
        if (checkOnly) {
            drifts.push(msg);
        } else {
            writeUtf8NoBom(
                path.join(serverRoot, 'data', 'legacyDefaultConveyors.json'),
                JSON.stringify({ byId: jsById }, null, 2) + '\n'
            );
            updated.push('Industrial Hub Server/data/legacyDefaultConveyors.json');
        }
    }
}

// 6. itemsDB.ts <-> itemsDB.js rawItemsDB parity (1,700 items)
const itemsDbTsPath = path.join(clientRoot, 'src', 'data', 'itemsDB.ts');
const itemsDbJsPath = path.join(webRoot, 'src', 'data', 'itemsDB.js');
const itemsDbTsRaw = extractRawItemsArray(readUtf8(itemsDbTsPath));
const itemsDbJsText = fs.readFileSync(itemsDbJsPath, 'utf8');
const itemsDbJsRaw = extractRawItemsArray(stripBom(itemsDbJsText));
if (JSON.stringify(itemsDbTsRaw.data) !== JSON.stringify(itemsDbJsRaw.data)) {
    if (checkOnly) {
        drifts.push('Industrial Hub Web/src/data/itemsDB.js rawItemsDB differs from Industrial Hub/src/data/itemsDB.ts');
    } else {
        const nextJs = itemsDbJsText.replace(itemsDbJsRaw.fullMatch, `const rawItemsDB = ${itemsDbTsRaw.arrayText};`);
        writeUtf8NoBom(itemsDbJsPath, nextJs);
        updated.push('Industrial Hub Web/src/data/itemsDB.js');
    }
}

// 7. PRIVACY.md & TERMS.md (Client -> Bot)
syncExactFile(
    'Industrial Hub/PRIVACY.md',
    'Discord_Hub/PRIVACY.md',
    path.join(clientRoot, 'PRIVACY.md'),
    path.join(botRoot, 'PRIVACY.md')
);
syncExactFile(
    'Industrial Hub/TERMS.md',
    'Discord_Hub/TERMS.md',
    path.join(clientRoot, 'TERMS.md'),
    path.join(botRoot, 'TERMS.md')
);

if (checkOnly) {
    if (drifts.length > 0) {
        console.error(`[sync-shared-data] DRIFT detected (${drifts.length}):`);
        for (const d of drifts) console.error(`  - ${d}`);
        process.exit(1);
    }
    console.log('[sync-shared-data] OK — all shared data files are synchronized.');
} else {
    if (updated.length > 0) {
        console.log(`[sync-shared-data] Updated ${updated.length} file(s):`);
        for (const u of updated) console.log(`  - ${u}`);
    } else {
        console.log('[sync-shared-data] Already synchronized — no files modified.');
    }
}
