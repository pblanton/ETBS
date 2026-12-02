// Downloads the large media files listed in scripts/content-manifest.json
// into Content/ (they're too big for git — see Content/Videos in
// .gitignore). Run automatically before `npm start`/`npm run build` (see
// package.json "pre*" scripts), same as generate-resources.js/
// generate-chapters.js, but checked FIRST so new/changed media shows up in
// the sidebar the same run it's fetched.
//
// Safe to run on every build: each asset's local file is hashed and
// compared against the manifest's sha256 before doing anything, so a build
// with everything already in place is just a handful of fast local hashes,
// not nine gigabytes of re-downloading.
const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');

const PROJECT_ROOT = path.join(__dirname, '..');
const CONTENT_DIR = path.join(PROJECT_ROOT, 'Content');
const MANIFEST_FILE = path.join(__dirname, 'content-manifest.json');

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

// Node's https doesn't follow redirects itself, and GitHub release
// downloads are a 302 to a signed, short-lived S3 URL — so follow manually.
function download(url, destPath, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) {
          reject(new Error(`too many redirects fetching ${url}`));
          return;
        }
        resolve(download(res.headers.location, destPath, redirectsLeft - 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`${url} responded with HTTP ${res.statusCode}`));
        return;
      }
      const file = fs.createWriteStream(destPath);
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
      file.on('error', reject);
    }).on('error', reject);
  });
}

async function ensureAsset(asset) {
  const destPath = path.join(CONTENT_DIR, asset.dest);
  const label = asset.dest;

  if (fs.existsSync(destPath)) {
    const existingHash = await sha256File(destPath);
    if (existingHash === asset.sha256) {
      console.log(`fetch-content: ${label} already up to date, skipping`);
      return;
    }
    console.log(`fetch-content: ${label} exists but doesn't match the manifest, re-fetching`);
  } else {
    console.log(`fetch-content: fetching ${label} (${(asset.size / (1024 * 1024)).toFixed(0)} MiB)...`);
  }

  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.download`;
  try {
    await download(asset.url, tmpPath);
    const downloadedHash = await sha256File(tmpPath);
    if (downloadedHash !== asset.sha256) {
      throw new Error(`${label}: checksum mismatch after download (got ${downloadedHash}, expected ${asset.sha256}) — the release asset may have changed or the download was corrupted`);
    }
    fs.renameSync(tmpPath, destPath);
    console.log(`fetch-content: ${label} done`);
  } catch (err) {
    if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    throw err;
  }
}

async function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8'));
  for (const asset of manifest.assets) {
    // Sequential, not Promise.all — these are multi-hundred-MB files, and
    // running nine of them at once would just contend for the same
    // bandwidth while making failures harder to read.
    // eslint-disable-next-line no-await-in-loop
    await ensureAsset(asset);
  }
}

main().catch((err) => {
  console.error(`fetch-content: ${err.message}`);
  process.exit(1);
});
