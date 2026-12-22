#!/usr/bin/env node
/*
 * Copies the BUILT desktop front end (../index.html + ../app.bundle.js and the
 * files they load) into mobile/www, which Capacitor packs into the Android app.
 *
 * Run `npm run build` in the project root first. Nothing in the desktop app is
 * changed: this only reads from the root and writes into mobile/www.
 *
 * The single difference in the Android copy: the Content-Security-Policy's
 * connect-src also allows the app's own files / blobs (the phone hands printed
 * pages and downloads to Android as data) and https://api.github.com, so the
 * phone app can check GitHub Releases for a newer APK (the desktop app gets
 * its updates through electron-updater).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const oi = process.argv.indexOf('--out');
const WWW = oi > 0 && process.argv[oi + 1] ? path.resolve(process.argv[oi + 1]) : path.join(__dirname, 'www');   // --out <dir> is used by the tests

function rm(p) { fs.rmSync(p, { recursive: true, force: true }); }
function copy(rel) {
  const from = path.join(ROOT, rel), to = path.join(WWW, rel);
  if (!fs.existsSync(from)) throw new Error('Missing ' + rel + ' — run "npm run build" in the project root first');
  (function walk(a, b) {
    if (fs.statSync(a).isDirectory()) {
      fs.mkdirSync(b, { recursive: true });
      fs.readdirSync(a).forEach(function (n) { if (n !== '.DS_Store') walk(path.join(a, n), path.join(b, n)); });
    } else {
      fs.mkdirSync(path.dirname(b), { recursive: true });
      fs.copyFileSync(a, b);
    }
  })(from, to);
}

rm(WWW);
fs.mkdirSync(WWW, { recursive: true });
['index.html', 'app.bundle.js', 'src/theme-boot.js', 'src/styles', 'src/assets', 'src/vendor'].forEach(copy);

const idx = path.join(WWW, 'index.html');
let html = fs.readFileSync(idx, 'utf8');
const before = html;
/* only inside the real <meta http-equiv="Content-Security-Policy"> tag (the comment above it also mentions connect-src) */
html = html.replace(/(<meta http-equiv="Content-Security-Policy" content="[^"]*?connect-src [^;"]*)/, function (m) { return m.indexOf('api.github.com') >= 0 ? m : m + " 'self' blob: data: https://api.github.com"; });
if (html === before) throw new Error('Could not find connect-src in the Content-Security-Policy meta tag');
fs.writeFileSync(idx, html, 'utf8');

const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
console.log('mobile/www ready for v' + ver);
