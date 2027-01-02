import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientRoot = path.resolve(__dirname, '..');
const workspaceRoot = path.resolve(clientRoot, '..');
const serverRoot = path.join(workspaceRoot, 'Industrial Hub Server');
const botRoot = path.join(workspaceRoot, 'Discord_Hub');

const errors = [];
const warnings = [];

function fail(msg) {
    errors.push(msg);
}

function warn(msg) {
    warnings.push(msg);
}

function readUtf8(p) {
    return fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
}

function walkFiles(dir, { excludeDirs = new Set(), exts = null } = {}) {
    const out = [];
    if (!fs.existsSync(dir)) return out;
    const stack = [dir];
    while (stack.length > 0) {
        const curr = stack.pop();
        for (const entry of fs.readdirSync(curr, { withFileTypes: true })) {
            const full = path.join(curr, entry.name);
            if (entry.isDirectory()) {
                if (excludeDirs.has(entry.name)) continue;
                stack.push(full);
            } else if (entry.isFile()) {
                if (!exts || exts.has(path.extname(entry.name).toLowerCase())) {
                    out.push(full);
                }
            }
        }
    }
    return out;
}

function flattenKeys(obj, prefix = '', out = new Map()) {
    for (const [k, v] of Object.entries(obj || {})) {
        const fullKey = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
            flattenKeys(v, fullKey, out);
        } else {
            out.set(fullKey, v);
        }
    }
    return out;
}

function checkLockSync(repoDir, label) {
    const pkgPath = path.join(repoDir, 'package.json');
    const lockPath = path.join(repoDir, 'package-lock.json');
    if (!fs.existsSync(pkgPath) || !fs.existsSync(lockPath)) {
        fail(`[lock-sync] Missing package.json or package-lock.json in ${label}`);
        return;
    }
    const pkg = JSON.parse(readUtf8(pkgPath));
    const lock = JSON.parse(readUtf8(lockPath));
    const rootPkg = lock.packages?.[''];
    if (!rootPkg) {
        fail(`[lock-sync] Missing packages[""] in ${label}/package-lock.json`);
        return;
    }
    if (pkg.version !== rootPkg.version) {
        fail(`[lock-sync] ${label} version mismatch: package.json=${pkg.version} lock=${rootPkg.version}`);
    }
    for (const section of ['dependencies', 'devDependencies']) {
        const pDeps = pkg[section] || {};
        const lDeps = rootPkg[section] || {};
        const allNames = new Set([...Object.keys(pDeps), ...Object.keys(lDeps)]);
        for (const name of allNames) {
            if (pDeps[name] !== lDeps[name]) {
                fail(`[lock-sync] ${label} ${section}.${name} mismatch: package.json=${pDeps[name]} lock=${lDeps[name]}`);
            }
        }
    }
}

function parseSetLiterals(source, varName) {
    const re = new RegExp(`const\\s+${varName}\\s*=\\s*new\\s+Set\\(\\s*\\[([\\s\\S]*?)\\]\\s*\\)`);
    const m = source.match(re);
    if (!m) return null;
    const items = [];
    for (const sm of m[1].matchAll(/['"]([^'"]+)['"]/g)) {
        items.push(sm[1]);
    }
    return new Set(items);
}

function parsePsArray(source, varName) {
    const re = new RegExp(`\\$${varName}\\s*=\\s*@\\(([\\s\\S]*?)\\)`);
    const m = source.match(re);
    if (!m) return null;
    const items = [];
    for (const sm of m[1].matchAll(/"([^"]+)"/g)) {
        items.push(sm[1].replace(/\\/g, '/'));
    }
    return new Set(items);
}

// 1. GPU & cursor policy checks on Industrial Hub src/
const srcDir = path.join(clientRoot, 'src');
const srcFiles = walkFiles(srcDir, {
    excludeDirs: new Set(['node_modules', 'dist', 'release']),
    exts: new Set(['.js', '.jsx', '.ts', '.tsx', '.css'])
});
const bannedStyleChecks = [
    { name: 'animate-pulse', re: /\banimate-pulse\b/ },
    { name: 'backdrop-blur', re: /\bbackdrop-blur(?:-[a-z0-9[\]]+)?\b/ },
    { name: 'shadowBlur', re: /\bshadowBlur\b/ },
    { name: 'cursor-help', re: /\bcursor-help\b/ },
    { name: 'cursor: help', re: /cursor\s*:\s*help\b/i }
];
function stripComments(text) {
    return text
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
}

for (const file of srcFiles) {
    const text = stripComments(readUtf8(file));
    const rel = path.relative(clientRoot, file).replace(/\\/g, '/');
    for (const chk of bannedStyleChecks) {
        if (chk.re.test(text)) {
            fail(`[ui-policy] Forbidden ${chk.name} found in ${rel}`);
        }
    }
}

// 2. Locales parity & forbidden standalone words
const localePaths = {
    ru: path.join(clientRoot, 'src', 'locales', 'ru.json'),
    ua: path.join(clientRoot, 'src', 'locales', 'ua.json'),
    en: path.join(clientRoot, 'src', 'locales', 'en.json')
};
const localeMaps = {};
for (const [lang, lPath] of Object.entries(localePaths)) {
    if (!fs.existsSync(lPath)) {
        fail(`[i18n] Missing locale file: ${lang}`);
        continue;
    }
    const raw = readUtf8(lPath);
    const seen = new Set();
    for (const line of raw.split(/\r?\n/)) {
        const km = line.match(/^\s{2}"([^"]+)"\s*:/);
        if (km) {
            if (seen.has(km[1])) {
                fail(`[i18n] Duplicate top-level key "${km[1]}" in ${lang}.json`);
            }
            seen.add(km[1]);
        }
    }
    const parsed = JSON.parse(raw);
    localeMaps[lang] = flattenKeys(parsed);
}
if (localeMaps.ru && localeMaps.ua && localeMaps.en) {
    const allKeys = new Set([
        ...localeMaps.ru.keys(),
        ...localeMaps.ua.keys(),
        ...localeMaps.en.keys()
    ]);
    for (const key of allKeys) {
        for (const lang of ['ru', 'ua', 'en']) {
            if (!localeMaps[lang].has(key)) {
                fail(`[i18n] Missing key "${key}" in ${lang}.json`);
            }
        }
    }
    // Check forbidden standalone words in locale values (Latin & Cyrillic word boundaries, case-insensitive)
    const forbiddenWordRe = /(?:^|[^\p{L}\p{N}_])(Vision|AI|ИИ|ШІ)(?:$|[^\p{L}\p{N}_])/iu;
    for (const [lang, map] of Object.entries(localeMaps)) {
        for (const [key, val] of map.entries()) {
            if (typeof val === 'string' && forbiddenWordRe.test(val)) {
                fail(`[eac-word] Forbidden standalone term in ${lang}.json key "${key}"`);
            }
        }
    }
}

// 3. Signing preservation (SignPath is NOT approved yet)
const mainJsPath = path.join(clientRoot, 'electron', 'main.js');
if (fs.existsSync(mainJsPath)) {
    const mainJs = readUtf8(mainJsPath);
    for (const token of ['TRUSTED_THUMBPRINTS', 'verifyFileSignature', 'UntrustedRoot', 'UnknownError']) {
        if (!mainJs.includes(token)) {
            fail(`[signing] Required self-signed verification symbol missing in electron/main.js: ${token}`);
        }
    }
} else {
    fail('[signing] electron/main.js missing');
}
if (!fs.existsSync(path.join(clientRoot, 'scripts', 'sign-windows.cjs'))) {
    fail('[signing] scripts/sign-windows.cjs missing');
}

// 4. Bot invite permissions=8 preservation
const clanConfigPath = path.join(clientRoot, 'src', 'views', 'clanManager', 'utils', 'clanConfigUtils.js');
if (fs.existsSync(clanConfigPath)) {
    const txt = readUtf8(clanConfigPath);
    if (!txt.includes('permissions=8')) {
        fail('[bot-perms] BOT_INVITE_URL must preserve permissions=8 in clanConfigUtils.js');
    }
} else {
    fail('[bot-perms] clanConfigUtils.js missing');
}

// 5. Untouchable UI blocks & hidden routes
const settingsPath = path.join(clientRoot, 'src', 'views', 'Settings.jsx');
if (fs.existsSync(settingsPath)) {
    const txt = readUtf8(settingsPath);
    if (!txt.includes('settings_support_rf')) {
        fail('[ui-guard] Russian banks donation block key settings_support_rf missing in Settings.jsx');
    }
} else {
    fail('[ui-guard] src/views/Settings.jsx missing');
}
if (localeMaps.ru) {
    const rfVal = String(localeMaps.ru.get('settings_support_rf') || '');
    for (const term of ['Сбер', 'Т-Банк', 'СБП']) {
        if (!rfVal.includes(term)) {
            fail(`[ui-guard] settings_support_rf missing "${term}" in ru.json`);
        }
    }
}
const appJsxPath = path.join(clientRoot, 'src', 'App.jsx');
if (fs.existsSync(appJsxPath)) {
    const appTxt = readUtf8(appJsxPath);
    if (!appTxt.includes('path="/monuments"') || !appTxt.includes('path="/servers"')) {
        fail('[ui-guard] Hidden redirect routes /monuments and /servers missing in App.jsx');
    }
} else {
    fail('[ui-guard] src/App.jsx missing');
}

// 6. Client lockfile sync
checkLockSync(clientRoot, 'Industrial Hub');

// 7. Sibling repo checks (only when running inside full multi-repo workspace)
if (fs.existsSync(serverRoot) && fs.existsSync(botRoot)) {
    checkLockSync(serverRoot, 'Industrial Hub Server');
    checkLockSync(botRoot, 'Discord_Hub');

    // Action set invariant: MUTATING_ACTIONS ⊆ ADMIN_ACTIONS and INTERNAL_ONLY_ACTIONS non-empty
    const clanSrc = readUtf8(path.join(serverRoot, 'ws', 'clan.js'));
    const connSrc = readUtf8(path.join(botRoot, 'src', 'services', 'serverConnection.js'));
    const mutating = parseSetLiterals(clanSrc, 'MUTATING_ACTIONS');
    const internalOnly = parseSetLiterals(clanSrc, 'INTERNAL_ONLY_ACTIONS');
    const adminActions = parseSetLiterals(connSrc, 'ADMIN_ACTIONS');
    if (!mutating || mutating.size === 0) {
        fail('[actions] Could not parse non-empty MUTATING_ACTIONS in ws/clan.js');
    }
    if (!internalOnly || internalOnly.size === 0) {
        fail('[actions] Could not parse non-empty INTERNAL_ONLY_ACTIONS in ws/clan.js');
    }
    if (!adminActions || adminActions.size === 0) {
        fail('[actions] Could not parse non-empty ADMIN_ACTIONS in Discord_Hub/src/services/serverConnection.js');
    }
    if (mutating && adminActions) {
        for (const act of mutating) {
            if (!adminActions.has(act)) {
                fail(`[actions] MUTATING_ACTIONS entry "${act}" missing from Discord_Hub ADMIN_ACTIONS`);
            }
        }
    }

    // Express 5 bare '*' wildcard check
    const serverJsFiles = walkFiles(serverRoot, {
        excludeDirs: new Set(['node_modules', 'web-dist', 'tests', 'deploy', 'logs', 'backups']),
        exts: new Set(['.js'])
    });
    const wildcardRe = /\.(?:get|post|put|patch|delete|all|use)\(\s*['"]\*['"]/;
    for (const file of serverJsFiles) {
        if (wildcardRe.test(readUtf8(file))) {
            fail(`[express5] Bare '*' route wildcard found in ${path.relative(workspaceRoot, file)}`);
        }
    }

    // Deploy script hardening checks
    const deployDir = path.join(serverRoot, 'deploy');
    for (const scriptName of ['deploy_to_vps.ps1', 'rollback_vps.ps1', 'control_bot.ps1']) {
        const sPath = path.join(deployDir, scriptName);
        if (!fs.existsSync(sPath)) {
            fail(`[deploy] Missing ${scriptName}`);
            continue;
        }
        const txt = readUtf8(sPath);
        if (/StrictHostKeyChecking\s*=\s*no/i.test(txt)) {
            fail(`[deploy] ${scriptName} contains StrictHostKeyChecking=no`);
        }
        if (/Name\s+-eq\s+'node\.exe'\s*\)\s*-or/.test(txt)) {
            fail(`[deploy] ${scriptName} contains unfiltered bare node.exe kill`);
        }
    }

    const deployTxt = readUtf8(path.join(deployDir, 'deploy_to_vps.ps1'));
    for (const token of ['pg_dump', 'pg_restore', 'known_hosts', 'BatchMode=yes']) {
        if (!deployTxt.includes(token)) {
            fail(`[deploy] deploy_to_vps.ps1 missing required safeguard: ${token}`);
        }
    }

    // $serverFiles / $botFiles bidirectional drift check
    const serverList = parsePsArray(deployTxt, 'serverFiles');
    const botList = parsePsArray(deployTxt, 'botFiles');
    if (serverList) {
        const actualServer = walkFiles(serverRoot, {
            excludeDirs: new Set(['node_modules', 'web-dist', 'tests', 'deploy', 'logs', 'backups', 'keys', '.git']),
            exts: new Set(['.js', '.json', '.sql', '.bat'])
        }).map((f) => path.relative(serverRoot, f).replace(/\\/g, '/'));
        for (const rel of actualServer) {
            if (!serverList.has(rel)) {
                fail(`[deploy-drift] Server file missing from $serverFiles: ${rel}`);
            }
        }
        for (const rel of serverList) {
            if (!fs.existsSync(path.join(serverRoot, rel))) {
                fail(`[deploy-drift] Stale entry in $serverFiles does not exist on disk: ${rel}`);
            }
        }
    } else {
        fail('[deploy-drift] Could not parse $serverFiles in deploy_to_vps.ps1');
    }
    if (botList) {
        const actualBot = [
            ...walkFiles(path.join(botRoot, 'src'), { exts: new Set(['.js']) }),
            ...walkFiles(path.join(botRoot, 'prisma'), { exts: new Set(['.prisma', '.toml', '.sql']) })
        ].map((f) => path.relative(botRoot, f).replace(/\\/g, '/'));
        for (const rel of actualBot) {
            if (!botList.has(rel)) {
                fail(`[deploy-drift] Bot file missing from $botFiles: ${rel}`);
            }
        }
        for (const rel of botList) {
            if (!fs.existsSync(path.join(botRoot, rel))) {
                fail(`[deploy-drift] Stale entry in $botFiles does not exist on disk: ${rel}`);
            }
        }
    } else {
        fail('[deploy-drift] Could not parse $botFiles in deploy_to_vps.ps1');
    }

    // Industrial Hub Web checks (GPU CSS, cursor, lock sync)
    const webRoot = path.join(workspaceRoot, 'Industrial Hub Web');
    if (fs.existsSync(webRoot)) {
        checkLockSync(webRoot, 'Industrial Hub Web');
        const webFiles = walkFiles(path.join(webRoot, 'src'), {
            exts: new Set(['.js', '.jsx', '.ts', '.tsx', '.css'])
        });
        for (const wf of webFiles) {
            const wtxt = readUtf8(wf);
            const relW = path.relative(workspaceRoot, wf).replace(/\\/g, '/');
            for (const rule of [
                { name: 'animate-pulse', re: /\banimate-pulse\b/ },
                { name: 'backdrop-blur', re: /\bbackdrop-blur\b/ },
                { name: 'shadowBlur', re: /\bshadowBlur\b/ },
                { name: 'cursor-help', re: /\bcursor-help\b/ },
                { name: 'cursor: help', re: /cursor\s*:\s*help\b/i }
            ]) {
                if (rule.re.test(wtxt)) {
                    fail(`[web-style] Forbidden "${rule.name}" in ${relW}`);
                }
            }
        }
    }

    // Shared data parity check (items_ru, rustItemLabels, defaultConveyors, itemsDB, PRIVACY/TERMS)
    const syncScript = path.join(clientRoot, 'scripts', 'sync-shared-data.mjs');
    if (fs.existsSync(syncScript)) {
        try {
            execFileSync(process.execPath, [syncScript, '--check'], { stdio: 'pipe' });
        } catch (err) {
            const out = (err.stderr || err.stdout || '').toString('utf8').trim();
            fail(`[shared-data] ${out || 'sync-shared-data.mjs --check failed'}`);
        }
    }
} else {
    warn('Sibling repos (Industrial Hub Server / Discord_Hub) not present — skipped cross-repo checks.');
}

for (const w of warnings) {
    console.warn(`[WARN] ${w}`);
}
if (errors.length > 0) {
    console.error(`Policy check FAILED with ${errors.length} error(s):`);
    for (const e of errors) {
        console.error(`  - ${e}`);
    }
    process.exit(1);
}
console.log('Policy check PASSED (all checks clean).');
