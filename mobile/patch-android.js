#!/usr/bin/env node
/*
 * Run after `npx cap add android` / `npx cap sync android` (GitHub does this).
 * Adjusts the generated Android project:
 *   - version name/code from the root package.json (2.49.0 -> 24900)
 *   - Shivam Enterprises launcher icon and splash screen (android-res/)
 *   - no Android cloud backup of app data (keeps the sign-in off Google Drive)
 *   - code shrinking off (plugins are loaded by name; shrinking can strip them)
 *   - release signing from the ANDROID_KEYSTORE_* secrets, when present
 */
const fs = require('fs');
const path = require('path');

const AND = path.join(__dirname, 'android');
const APP = path.join(AND, 'app');
const RES = path.join(APP, 'src', 'main', 'res');
const ver = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version;
const m = /^(\d+)\.(\d+)\.(\d+)/.exec(ver);
if (!m) throw new Error('Bad version ' + ver);
const code = (+m[1]) * 10000 + (+m[2]) * 100 + (+m[3]);

function edit(file, fn) {
  const p = path.join(APP, file);
  const s = fs.readFileSync(p, 'utf8'), t = fn(s);
  fs.writeFileSync(p, t, 'utf8');
}
function must(s, re, what) { if (!re.test(s)) throw new Error('patch-android: could not find ' + what); }

edit('build.gradle', function (s) {
  must(s, /versionCode\s+\d+/, 'versionCode');
  must(s, /versionName\s+"[^"]*"/, 'versionName');
  s = s.replace(/versionCode\s+\d+/, 'versionCode ' + code)
       .replace(/versionName\s+"[^"]*"/, 'versionName "' + ver + '"')
       .replace(/minifyEnabled\s+true/g, 'minifyEnabled false');
  const ks = process.env.ANDROID_KEYSTORE_FILE;
  if (ks && fs.existsSync(ks)) {
    s += '\n// --- added by mobile/patch-android.js: release signing from GitHub secrets ---\n' +
      'android {\n' +
      '    signingConfigs {\n' +
      '        shivam {\n' +
      '            storeFile file(System.getenv("ANDROID_KEYSTORE_FILE"))\n' +
      '            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")\n' +
      '            keyAlias System.getenv("ANDROID_KEY_ALIAS") ?: "shivam"\n' +
      '            keyPassword System.getenv("ANDROID_KEY_PASSWORD") ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")\n' +
      '        }\n' +
      '    }\n' +
      '    buildTypes { release { signingConfig signingConfigs.shivam } }\n' +
      '}\n';
    console.log('release signing: on');
  } else {
    console.log('release signing: OFF (no keystore secret) — a debug-signed APK will be built instead');
  }
  return s;
});

edit(path.join('src', 'main', 'AndroidManifest.xml'), function (s) {
  must(s, /android:allowBackup="true"/, 'allowBackup');
  return s.replace(/android:allowBackup="true"/, 'android:allowBackup="false"');
});

/* icons + splash: copy every file in android-res over the template's */
(function copyRes(from, to) {
  fs.readdirSync(from, { withFileTypes: true }).forEach(function (e) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) { fs.mkdirSync(b, { recursive: true }); copyRes(a, b); }
    else fs.copyFileSync(a, b);
  });
})(path.join(__dirname, 'android-res'), RES);
/* the template's vector foreground is the Capacitor logo — drop it so only ours is used */
try { fs.rmSync(path.join(RES, 'drawable-v24', 'ic_launcher_foreground.xml'), { force: true }); } catch (e) {}

console.log('Android project patched: v' + ver + ' (code ' + code + ')');
