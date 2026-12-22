// Settings and registers that used to stay on one device now travel through
// the "kvsync" row of app_settings. Two real app pages (a computer and a new
// phone, separate storage) share one in-memory stand-in for the cloud.
const { chromium } = require('playwright');
const path = require('path');
const URL_ = 'file://' + path.resolve(__dirname, '..', 'index.html');
let fails = 0;
function chk(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok ? '' : '\n        got  ' + JSON.stringify(got) + '\n        want ' + JSON.stringify(want)));
}
let CLOUD = null, writes = 0, online = true;
async function wire(page) {
  await page.exposeBinding('__cloudRead', () => (online ? { ok: true, row: CLOUD ? JSON.parse(JSON.stringify(CLOUD)) : null } : { ok: false }));
  await page.exposeBinding('__cloudWrite', (_s, data) => { if (!online) return { ok: false }; writes++; CLOUD = { data: data, updated_at: new Date(Date.now() + writes).toISOString() }; return { ok: true }; });
  await page.evaluate(() => {
    window.cloudGetSettingEx = async (key, fields) => {
      const r = await window.__cloudRead(); if (!r.ok) return { ok: false, signedIn: true };
      if (!r.row) return { ok: true, row: null };
      return { ok: true, row: fields === 'updated_at' ? { updated_at: r.row.updated_at } : r.row };
    };
    window.cloudSetSetting = async (key, data) => window.__cloudWrite(data);
  });
}

(async () => {
  const b = await chromium.launch();

  /* ---- the computer: has customised values from before this version ---- */
  const A = await (await b.newContext()).newPage();
  const errs = []; A.on('pageerror', (e) => errs.push('A ' + e));
  await A.addInitScript(() => {
    if (localStorage.getItem('__seeded')) return;
    localStorage.setItem('__seeded', '1');
    localStorage.setItem('shivam_latefee_v1', '5');
    localStorage.setItem('shivam_msg_v1', JSON.stringify({ reminder: 'Namaste {name}, custom wording' }));
    localStorage.setItem('shivam_docreg_v1', JSON.stringify([{ no: 'LTR/26-27/0001', type: 'LTR', title: 'Letter', date: '2026-12-01', at: 1764547200000, prints: 1 }]));
    localStorage.setItem('shivam_docseq_v1', JSON.stringify({ 'LTR/26-27': 1 }));
    localStorage.setItem('shivam_theme', 'dark');
  });
  await A.goto(URL_, { waitUntil: 'load' }); await A.waitForTimeout(400);
  await wire(A);
  let d = await A.evaluate(async () => { const ok = await kvSyncNow(); return [ok, kvSyncStatus().ready]; });
  chk('computer: first round ok', d, [true, true]);
  chk('computer: offers its existing values to the cloud as "old" (time 1)', CLOUD && [CLOUD.data.keys.shivam_latefee_v1, !!CLOUD.data.keys.shivam_msg_v1, JSON.parse(CLOUD.data.keys.shivam_docreg_v1.v).length, !!CLOUD.data.keys.shivam_theme],
    [{ v: '5', at: 1 }, true, 1, false]);

  /* ---- a brand-new phone ---- */
  const P = await (await b.newContext({ viewport: { width: 412, height: 880 } })).newPage();
  P.on('pageerror', (e) => errs.push('P ' + e));
  await P.addInitScript(() => { window.Capacitor = { getPlatform: () => 'android', nativePromise: () => Promise.resolve({}), addListener: () => ({ remove() {} }) }; });
  await P.goto(URL_, { waitUntil: 'load' }); await P.waitForTimeout(400);
  await wire(P);
  const before = JSON.stringify(CLOUD);
  d = await P.evaluate(async () => {
    localStorage.setItem('shivam_bouncefee_v1', '590');          // start-up housekeeping, before any sign-in
    await kvSyncNow();
    return [localStorage.getItem('shivam_latefee_v1'), JSON.parse(localStorage.getItem('shivam_msg_v1') || '{}').reminder, JSON.parse(localStorage.getItem('shivam_docreg_v1') || '[]').map((r) => r.no), getLateFeeRate()];
  });
  chk('phone: takes the computer\'s values (late fee, wording, register)', d, ['5', 'Namaste {name}, custom wording', ['LTR/26-27/0001'], 5]);
  chk('phone: its own start-up default is NOT pushed over the cloud', JSON.parse(JSON.stringify(CLOUD)).data.keys.shivam_bouncefee_v1 || null, null);
  chk('phone: nothing written when there was nothing new', JSON.stringify(CLOUD) === before, true);

  /* the phone numbers a letter and changes the late fee */
  d = await P.evaluate(async () => {
    const e = docRegIssue({ type: 'LTR', title: 'Letter on letterhead', key: 'ltr:test1', name: 'Ravi' });
    setLateFeeRate(7);
    await kvSyncNow();
    return e.no;
  });
  chk('phone: next letter number continues the series', d, 'LTR/26-27/0002');
  chk('cloud: has both letters and the new late fee', [JSON.parse(CLOUD.data.keys.shivam_docreg_v1.v).map((r) => r.no), CLOUD.data.keys.shivam_latefee_v1.v, JSON.parse(CLOUD.data.keys.shivam_docseq_v1.v)['LTR/26-27']],
    [['LTR/26-27/0001', 'LTR/26-27/0002'], '7', 2]);

  /* back on the computer */
  d = await A.evaluate(async () => {
    await kvSyncNow();
    const reg = JSON.parse(localStorage.getItem('shivam_docreg_v1') || '[]').map((r) => r.no);
    const next = docPeekNo('LTR', '2026-12-20');
    return [getLateFeeRate(), reg, next, localStorage.getItem('shivam_theme')];
  });
  chk('computer: picks up the phone\'s letter + late fee; next number 0003; theme stays per device', d, [7, ['LTR/26-27/0001', 'LTR/26-27/0002'], 'LTR/26-27/0003', 'dark']);

  /* the computer changes the wording; offline phone edit made later wins on reconnect */
  d = await A.evaluate(async () => { localStorage.setItem('shivam_dn_tpl_v1', JSON.stringify({ demand_en: 'A wording' })); await kvSyncNow(); return true; });
  online = false;
  await P.evaluate(async () => { await new Promise((r) => setTimeout(r, 5)); localStorage.setItem('shivam_lategrace_v1', '3'); await kvSyncNow(); });
  online = true;
  d = await P.evaluate(async () => { await kvSyncNow(); return [localStorage.getItem('shivam_dn_tpl_v1'), localStorage.getItem('shivam_lategrace_v1')]; });
  chk('phone back online: gets the computer\'s notice wording and keeps its own grace days', d, ['{"demand_en":"A wording"}', '3']);
  d = await A.evaluate(async () => { await kvSyncNow(); return localStorage.getItem('shivam_lategrace_v1'); });
  chk('computer: receives the grace days changed offline on the phone', d, '3');

  /* a register merge never loses an entry and both devices end identical */
  d = await A.evaluate(() => window.__kvSync.mergeReg([{ no: 'X/1', at: 2, v: 'local' }, { no: 'X/2', at: 3 }], [{ no: 'X/1', at: 2, v: 'cloud' }, { no: 'X/0', at: 1 }], true));
  chk('merge: union, newer side wins a clash, ordered', d.map((r) => r.no + (r.v ? ':' + r.v : '')), ['X/0', 'X/1:cloud', 'X/2']);
  chk('merge: counters only go up', await A.evaluate(() => window.__kvSync.mergeSeq({ a: 3, b: 1 }, { a: 2, c: 5 })), { a: 3, b: 1, c: 5 });
  chk('the theme and sign-in are never shared', await A.evaluate(() => window.__kvSync.watched().filter((k) => /theme|cloud_sess|users|lock/.test(k))), []);
  chk('no JS errors', errs, []);
  await b.close();
  console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nALL SETTINGS-SYNC CHECKS PASS');
  process.exitCode = fails ? 1 : 0;
})();
