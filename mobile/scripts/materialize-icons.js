// Decode the Strava-used v2 icon (repo-root icon-source.b64, UTF-8-safe)
// into the PNG assets Expo references, since binary PNGs can't be pushed
// through the snapshot path. Runs as eas-build-pre-install on EAS.
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', '..', 'icon-source.b64');
const png = Buffer.from(fs.readFileSync(src, 'utf8').replace(/\s/g, ''), 'base64');
const assets = path.join(__dirname, '..', 'assets');
fs.mkdirSync(assets, { recursive: true });
for (const name of ['icon.png', 'adaptive-icon.png', 'splash-icon.png']) {
  fs.writeFileSync(path.join(assets, name), png);
}
console.log('materialized icon assets', png.length, 'bytes');
