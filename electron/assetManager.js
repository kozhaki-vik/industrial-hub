import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import https from 'https';
import { pathToFileURL } from 'url';
import { net } from 'electron';

const REPO_OWNER = 'kozhaki-vik';
const REPO_NAME = 'industrial-hub-assets';
const BRANCH = 'main';
const MANIFEST_URL = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${BRANCH}/manifest.json`;
const ASSETS_BASE_URL = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${BRANCH}/items`;
const CATEGORIES_BASE_URL = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${BRANCH}/categories`;

export class AssetManager {
  constructor(targetDir) {
    this.cacheDir = path.basename(targetDir).toLowerCase() === 'items'
      ? targetDir
      : path.join(targetDir, 'items');
    this.categoriesCacheDir = path.join(path.dirname(this.cacheDir), 'categories');
    this.isSyncing = false;
    this.ensureDir(this.cacheDir);
    this.ensureDir(this.categoriesCacheDir);
  }

  ensureDir(dir) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  calculateHash(filePath) {
    try {
      const buffer = fs.readFileSync(filePath);
      return crypto.createHash('sha256').update(buffer).digest('hex');
    } catch {
      return null;
    }
  }

  async downloadBuffer(url, redirectsLeft = 5) {
    if (redirectsLeft < 0) {
      throw new Error(`Too many redirects for ${url}`);
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      throw new Error(`Invalid URL: ${url}`);
    }
    if (parsedUrl.protocol !== 'https:') {
      throw new Error(`Disallowed protocol for asset download: ${parsedUrl.protocol}`);
    }
    try {
      const res = await net.fetch(parsedUrl.href, {
        headers: { 'User-Agent': 'Industrial-Hub-Client' },
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${parsedUrl.href}`);
      }
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      return new Promise((resolve, reject) => {
        const req = https.get(parsedUrl.href, { headers: { 'User-Agent': 'Industrial-Hub-Client' } }, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            res.resume();
            let nextUrl;
            try {
              nextUrl = new URL(res.headers.location, parsedUrl.href).href;
            } catch {
              return reject(new Error(`Invalid redirect URL: ${res.headers.location}`));
            }
            return this.downloadBuffer(nextUrl, redirectsLeft - 1).then(resolve).catch(reject);
          }
          if (res.statusCode !== 200) {
            res.resume();
            return reject(new Error(`HTTP ${res.statusCode} for ${parsedUrl.href}`));
          }
          const chunks = [];
          res.on('data', c => chunks.push(c));
          res.on('end', () => resolve(Buffer.concat(chunks)));
          res.on('error', reject);
        });
        req.setTimeout(15000, () => {
          req.destroy(new Error(`Timeout downloading ${parsedUrl.href}`));
        });
        req.on('error', reject);
      });
    }
  }

  async syncAssets(onProgress = () => {}) {
    if (this.isSyncing) return { status: 'already_syncing' };
    this.isSyncing = true;
    console.log('[AssetManager] Starting asset synchronization...');

    try {
      const manifestUrl = `${MANIFEST_URL}?t=${Date.now()}`;
      const manifestBuf = await this.downloadBuffer(manifestUrl);
      const manifest = JSON.parse(manifestBuf.toString('utf8'));

      if (!manifest || !manifest.files) {
        throw new Error('Invalid manifest received');
      }

      this.ensureDir(this.cacheDir);
      const localFiles = new Set(fs.readdirSync(this.cacheDir));
      const manifestEntries = Object.entries(manifest.files);

      const toDownload = [];
      const validNames = new Set();

      for (const [filename, info] of manifestEntries) {
        if (!/^[a-zA-Z0-9_. -]+\.(png|jpg|webp)$/i.test(filename)) continue;
        validNames.add(filename);

        const localPath = path.join(this.cacheDir, filename);
        if (!localFiles.has(filename)) {
          toDownload.push({ filename, info });
        } else {
          try {
            const stat = fs.statSync(localPath);
            if (stat.size !== info.size) {
              toDownload.push({ filename, info });
            } else {
              const localHash = this.calculateHash(localPath);
              if (localHash !== info.hash) {
                toDownload.push({ filename, info });
              }
            }
          } catch {
            toDownload.push({ filename, info });
          }
        }
      }

      // Cleanup files no longer in manifest
      for (const localFile of localFiles) {
        if (!validNames.has(localFile)) {
          try {
            fs.unlinkSync(path.join(this.cacheDir, localFile));
            console.log(`[AssetManager] Removed obsolete file: ${localFile}`);
          } catch {}
        }
      }

      console.log(`[AssetManager] Files to download: ${toDownload.length} / ${manifestEntries.length}`);

      if (toDownload.length === 0) {
        this.isSyncing = false;
        return { success: true, downloaded: 0, total: manifestEntries.length };
      }

      let downloaded = 0;
      let errors = 0;
      const concurrency = 8;
      const queue = [...toDownload];

      const worker = async () => {
        while (queue.length > 0) {
          const item = queue.shift();
          if (!item) break;

          const fileUrl = `${ASSETS_BASE_URL}/${encodeURIComponent(item.filename)}`;
          const destPath = path.join(this.cacheDir, item.filename);
          const tempPath = `${destPath}.tmp.${Date.now()}`;

          try {
            const data = await this.downloadBuffer(fileUrl);
            const downloadedHash = crypto.createHash('sha256').update(data).digest('hex');
            if (downloadedHash !== item.info.hash) {
              console.warn(`[AssetManager] Hash mismatch for ${item.filename}, expected ${item.info.hash}, got ${downloadedHash}`);
              errors++;
              continue;
            }
            fs.writeFileSync(tempPath, data);
            fs.renameSync(tempPath, destPath);
            downloaded++;
            onProgress({ total: toDownload.length, current: downloaded });
          } catch (err) {
            console.warn(`[AssetManager] Failed to download ${item.filename}:`, err.message);
            errors++;
            try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch {}
          }
        }
      };

      const workers = Array.from({ length: Math.min(concurrency, toDownload.length) }, () => worker());
      await Promise.all(workers);

      console.log(`[AssetManager] Sync completed: ${downloaded} downloaded, ${errors} errors.`);
      this.isSyncing = false;
      return { success: true, downloaded, errors, total: manifestEntries.length };
    } catch (e) {
      console.error('[AssetManager] Sync failed:', e);
      this.isSyncing = false;
      return { success: false, error: e.message };
    }
  }

  async handleProtocolRequest(request) {
    try {
      const parsed = new URL(request.url);
      const isCategory =
        parsed.hostname.toLowerCase() === 'categories' ||
        parsed.pathname.toLowerCase().startsWith('/categories/');
      let decodedPath;
      try {
        decodedPath = decodeURIComponent(parsed.pathname);
      } catch {
        return new Response('Bad request', { status: 400 });
      }
      const fileName = path.basename(decodedPath);
      if (!/^[a-zA-Z0-9_. -]+\.(png|jpg|webp)$/i.test(fileName)) {
        return new Response('Not found', { status: 404 });
      }
      const targetDir = isCategory ? this.categoriesCacheDir : this.cacheDir;
      const baseUrl = isCategory ? CATEGORIES_BASE_URL : ASSETS_BASE_URL;
      const localPath = path.join(targetDir, fileName);
      if (fs.existsSync(localPath)) {
        try {
          const st = fs.lstatSync(localPath);
          if (st.isSymbolicLink() || !st.isFile()) {
            return new Response('Forbidden', { status: 403 });
          }
          const realBase = fs.realpathSync(targetDir);
          const realTarget = fs.realpathSync(localPath);
          const rel = path.relative(
            process.platform === 'win32' ? realBase.toLowerCase() : realBase,
            process.platform === 'win32' ? realTarget.toLowerCase() : realTarget
          );
          if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
            return new Response('Forbidden', { status: 403 });
          }
          return net.fetch(pathToFileURL(realTarget).toString());
        } catch {
          return new Response('Forbidden', { status: 403 });
        }
      }

      // Fallback: If not yet cached locally, fetch on demand from remote repository
      const remoteUrl = `${baseUrl}/${encodeURIComponent(fileName)}`;
      const remoteRes = await net.fetch(remoteUrl);
      if (remoteRes.ok) {
        remoteRes.clone().arrayBuffer().then(buf => {
          try {
            this.ensureDir(targetDir);
            if (fs.existsSync(localPath)) {
              const existingStat = fs.lstatSync(localPath);
              if (existingStat.isSymbolicLink()) return;
            }
            const tempPath = `${localPath}.tmp.${Date.now()}.${Math.random().toString(36).slice(2, 6)}`;
            fs.writeFileSync(tempPath, Buffer.from(buf));
            fs.renameSync(tempPath, localPath);
          } catch {}
        }).catch(() => {});
        return remoteRes;
      }

      return new Response('Not found', { status: 404 });
    } catch (err) {
      console.error('[AssetManager] Protocol request error:', err);
      return new Response('Error', { status: 500 });
    }
  }
}
