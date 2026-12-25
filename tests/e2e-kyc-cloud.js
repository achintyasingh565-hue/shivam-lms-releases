// KYC documents travel between two devices through the private cloud store.
// A computer and a phone (separate storage) sign in to one stand-in Supabase
// that sits at the network level, so the app's real requests are exercised.
const { chromium } = require('playwright');
const path = require('path');
const URL_ = 'file://' + path.resolve(__dirname, '..', 'index.html');
let fails = 0;
function chk(label, got, want) { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want))); }
const S = { rows: {}, files: {}, down: false, failUpload: 0, clock: 0, gets: 0, unsigned: 0 };
const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
async function serve(r) {
  const q = r.request(), u = new URL(q.url()), m = q.method(), J = (o, s) => r.fulfill({ status: s || 200, headers: H, contentType: 'application/json', body: JSON.stringify(o) });
  if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
  if (S.down) return r.abort();
  if (u.pathname.startsWith('/auth/')) return J({ access_token: 'tok', refresh_token: 'ref', expires_in: 3600 });
  if ((q.headers().authorization || '') !== 'Bearer tok') { S.unsigned++; return J({}, 401); }
  if (u.pathname === '/rest/v1/kyc_docs') {
    if (m === 'POST') { JSON.parse(q.postData()).forEach((x) => { S.rows[x.id] = Object.assign({}, x, { updated_at: 't' + String(++S.clock).padStart(6, '0') }); }); return r.fulfill({ status: 201, headers: H, body: '' }); }
    let a = Object.values(S.rows);
    if (/updated_at\.desc/.test(u.search)) a = a.sort((x, y) => y.updated_at.localeCompare(x.updated_at)).slice(0, 1);
    return J(a);
  }
  if (u.pathname.startsWith('/storage/v1/object/')) {
    const id = u.pathname.split('/').pop();
    if (m === 'POST') { if (S.failUpload > 0) { S.failUpload--; return J({}, 500); } S.files[id] = { b: q.postDataBuffer(), t: q.headers()['content-type'] }; return J({ Key: id }); }
    if (m === 'DELETE') { delete S.files[id]; return J({}); }
    S.gets++; return S.files[id] ? r.fulfill({ status: 200, headers: H, contentType: S.files[id].t, body: S.files[id].b }) : J({}, 404);
  }
  return J([]);
}
(async () => {
  const b = await chromium.launch(), errs = [];
  const device = async (phone) => {
    const c = await b.newContext(phone ? { viewport: { width: 412, height: 880 }, isMobile: true, hasTouch: true } : {});
    await c.route(/supabase\.co/, serve); const p = await c.newPage(); p.on('pageerror', (e) => errs.push((phone ? 'phone ' : 'pc ') + e));
    if (phone) await p.addInitScript(() => { window.Capacitor = { getPlatform: () => 'android', nativePromise: () => Promise.resolve({}), addListener: () => ({ remove() {} }) }; });
    await p.goto(URL_, { waitUntil: 'load' }); await p.waitForTimeout(500);
    await p.evaluate(() => { window.confirm = () => true; window.alert = () => {}; });
    return p;
  };
  const signIn = async (p) => { await p.waitForSelector('#cloudSignIn', { timeout: 5000 }); await p.fill('#cloudEmail', 'a@b.c'); await p.fill('#cloudPass', 'x'); await p.click('#cloudSignInBtn'); await p.waitForFunction(() => !document.getElementById('cloudSignIn'), { timeout: 5000 }); };
  const LOAN = { id: 'K1', name: 'Ravi Kumar', acno: 'K-1', phone: '9839000001', addr: 'x', principal: 100000, rate: 2, tenure: 12, tint: 24000, tpay: 124000, emi: 10333, disb: '2026-12-01', payments: [], charges: [] };
  const seed = (p) => p.evaluate((l) => { currentUser = { user: 'admin', name: 'Owner', role: 'admin' }; hideLock(); loans.splice(0, loans.length, l); recomputeAll(); }, LOAN);
  const KEY = 'ph:9839000001|nm:ravi kumar';
  const list = (p, k) => p.evaluate(async (k) => (await vaultList(k)).map((d) => [d.name, d.category, !!d.blob, !!d.up]).sort(), k || KEY);

  const A = await device(false); await seed(A);
  await A.evaluate(async (k) => { await vaultAdd(k, new File(['AADHAAR-BYTES'], 'aadhaar.pdf', { type: 'application/pdf' }), 'Aadhaar'); }, KEY);
  chk('signed out: nothing is sent, the file stays here', [await A.evaluate(() => kycSync()), Object.keys(S.files).length], [false, 0]);
  await signIn(A);
  S.failUpload = 1; await A.evaluate(() => kycSync());
  chk('upload fails: still on this device, no half entry in the cloud', [await list(A), Object.keys(S.rows).length], [[['aadhaar.pdf', 'Aadhaar', true, false]], 0]);
  await A.evaluate(() => kycSync());
  chk('next round uploads it once', [Object.keys(S.rows).length, Object.values(S.files).map((f) => [f.b.toString(), f.t])], [1, [['AADHAAR-BYTES', 'application/pdf']]]);

  /* a big photo is made smaller */
  const sz = await A.evaluate(async (k) => { const c = document.createElement('canvas'); c.width = 4000; c.height = 3000; const g = c.getContext('2d'), im = g.createImageData(4000, 3000); for (let i = 0; i < im.data.length; i++) im.data[i] = (i % 4 === 3) ? 255 : ((i * 2654435761) >>> 24); g.putImageData(im, 0, 0); const bl = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)); await vaultAdd(k, new File([bl], 'photo.jpg', { type: 'image/jpeg' }), 'Photograph'); await kycSync(); return bl.size; }, KEY);
  const ph = Object.keys(S.rows).find((i) => S.rows[i].data.name === 'photo.jpg');
  chk('a large photo is sent smaller', !!ph && S.files[ph].b.length < sz * 0.6 && S.files[ph].t === 'image/jpeg', true);

  const P = await device(true); await seed(P); await signIn(P); S.gets = 0;
  await P.evaluate(() => kycSync());
  chk('phone: lists both, downloads nothing yet', [(await list(P)).map((x) => [x[0], x[2]]), S.gets], [[['aadhaar.pdf', false], ['photo.jpg', false]], 0]);
  chk('phone: opening one fetches it and keeps it', await P.evaluate(async (k) => { const d = (await vaultList(k)).find((x) => x.name === 'aadhaar.pdf'), o = await vaultGet(d.id); return [await o.blob.text(), o.blob.type, !!(await vaultGetRaw(d.id)).blob]; }, KEY), ['AADHAAR-BYTES', 'application/pdf', true]);
  S.down = true;
  chk('phone offline: a file not downloaded is not opened, no crash', await P.evaluate(async (k) => { const d = (await vaultList(k)).find((x) => x.name === 'photo.jpg'); return (await vaultGet(d.id)) === undefined; }, KEY), true);
  S.down = false;

  /* added on the phone → computer has the file itself */
  await P.evaluate(async (k) => { await vaultAdd(k, new File(['PAN'], 'pan.pdf', { type: 'application/pdf' }), 'PAN'); await kycSync(); }, KEY);
  await A.evaluate(() => kycSync());
  chk('computer: receives it with the file, for backups', (await list(A)).find((x) => x[0] === 'pan.pdf'), ['pan.pdf', 'PAN', true, true]);
  chk('computer: its backup includes it', await A.evaluate(async () => (await _vaultBackupData()).docs.length), 3);
  await A.evaluate(async () => { const x = await _vaultBackupData(); const db = await vaultOpen(); await new Promise((r) => { const t = db.transaction('docs', 'readwrite'); t.objectStore('docs').clear(); t.oncomplete = r; }); await _vaultRestoreData(x); await kycSync(); });
  chk('restoring a backup does not double the documents', [(await list(A)).length, Object.keys(S.rows).length], [3, 3]);

  /* deleted on the phone */
  await P.evaluate(async (k) => { const d = (await vaultList(k)).find((x) => x.name === 'pan.pdf'); await vaultDelete(d.id); await kycSync(); }, KEY);
  await A.evaluate(() => kycSync());
  chk('deleted on the phone: gone from the computer and the store', [(await list(A)).map((x) => x[0]), Object.keys(S.files).length], [['aadhaar.pdf', 'photo.jpg'], 2]);
  await P.evaluate(() => kycSync()); chk('and does not come back', (await list(P)).length, 2);

  /* phone number corrected in the loan form: documents follow, on both */
  await A.evaluate(async () => { openLoan('K1'); $('m_phone').value = '9839000002'; await saveLoan(); await new Promise((r) => setTimeout(r, 300)); await kycSync(); });
  await P.evaluate(() => kycSync());
  const K2 = 'ph:9839000002|nm:ravi kumar';
  chk('phone number corrected: documents follow on both devices', [(await list(A, K2)).length, (await list(A)).length, (await list(P, K2)).length, (await list(P)).length], [2, 0, 2, 0]);
  chk('every request was signed in', S.unsigned, 0);
  chk('no JS errors', errs, []);
  await b.close(); console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL KYC-CLOUD CHECKS PASS'); process.exitCode = fails ? 1 : 0;
})();
