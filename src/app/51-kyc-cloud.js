  /* ===================== KYC documents in the cloud =====================
     Aadhaar, PAN, photographs and agreements used to stay on the device they
     were added on. When signed in to the cloud they are now copied to a PRIVATE
     store (bucket "kyc-docs", one row per file in "kyc_docs") that only logins
     in staff_access can open.

       * Adding a document uploads it; deleting it removes it on both devices.
       * The computer downloads every file in the background, so it still has
         them offline and in its backups.
       * The phone lists them and downloads a file only when it is opened.
       * A document stays on this device until its upload has succeeded, and a
         failed step is simply tried again on the next round.

     Records in the local vault gain:  cid (cloud id) · up (uploaded) · dirty
     (filed under a corrected name/phone, to be sent). blob is null for a file
     that has not been downloaded yet. */
  (function () {
    var DELQ = 'shivam_kyc_del_v1', BUCKET = '/storage/v1/object/kyc-docs/', AUTH = '/storage/v1/object/authenticated/kyc-docs/';
    var MAX = 15 * 1024 * 1024, busy = false, again = false, timer = null, seen = null, told = {};
    function _android() { return !!(window.isAndroidApp && window.isAndroidApp()); }
    function _q() { try { var a = JSON.parse(localStorage.getItem(DELQ) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
    function _qSave(a) { try { localStorage.setItem(DELQ, JSON.stringify(a)); } catch (e) {} }
    function _fp(d) { return (d.custKey || '') + '|' + (d.name || '') + '|' + (d.addedAt || ''); }
    function _json(o) { return { 'Content-Type': 'application/json', 'Prefer': o || 'return=minimal' }; }
    async function _req(p, o) { return (typeof window.cloudRequest === 'function') ? window.cloudRequest(p, o) : null; }
    function _dev() { try { return window.cloudDeviceId(); } catch (e) { return ''; } }
    function _refresh() { try { if (typeof renderVault === 'function') renderVault(); } catch (e) {} try { if (typeof window.mobileUiRefresh === 'function') window.mobileUiRefresh(); } catch (e) {} }

    /* a phone photo is 4–8 MB; 2000 px on the long side stays perfectly readable */
    function _shrink(blob) {
      if (!blob || !/^image\/(jpeg|png|webp)$/i.test(blob.type || '') || blob.size < 1200000) return Promise.resolve(blob);
      return new Promise(function (res) {
        var u = URL.createObjectURL(blob), im = new Image(), done = function (b) { URL.revokeObjectURL(u); res(b && b.size < blob.size ? b : blob); };
        im.onload = function () {
          try {
            var k = Math.min(1, 2000 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
            c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
            var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
            c.toBlob(done, 'image/jpeg', 0.86);
          } catch (e) { done(null); }
        };
        im.onerror = function () { done(null); }; im.src = u;
      });
    }
    function _meta(d) { return { custKey: d.custKey, name: d.name, category: d.category, type: d.type, size: d.size, addedAt: d.addedAt }; }
    async function _putRow(d, deleted) {
      var r = await _req('/rest/v1/kyc_docs', { method: 'POST', headers: _json('resolution=merge-duplicates,return=minimal'), body: JSON.stringify([{ id: d.cid, data: deleted ? {} : _meta(d), deleted: !!deleted, updated_by: _dev(), updated_at: new Date().toISOString() }]) });
      return !!(r && r.ok);
    }

    /* the file of a document that was added on the other device */
    var _getting = {};
    window.kycFetch = function (d) {
      if (!d || d.blob || !d.cid) return Promise.resolve(d);
      if (_getting[d.cid]) return _getting[d.cid];
      _getting[d.cid] = (async function () {
        try {
          var r = await _req(AUTH + encodeURIComponent(d.cid), { method: 'GET' }); if (!r || !r.ok) return null;
          var raw = await r.blob(); if (!raw || !raw.size) return null;
          var b = new Blob([raw], { type: raw.type && raw.type !== 'application/octet-stream' ? raw.type : (d.type || '') });
          var cur = await vaultGetRaw(d.id), rec = Object.assign({}, cur || d, { blob: b });
          if (cur) await vaultPut(rec);
          return rec;
        } catch (e) { return null; } finally { delete _getting[d.cid]; }
      })();
      return _getting[d.cid];
    };

    async function _round() {
      var head = await _req('/rest/v1/kyc_docs?select=updated_at&order=updated_at.desc&limit=1', { method: 'GET' });
      if (!head || !head.ok) return false;                                        // signed out, offline, or not set up
      var h = await head.json(), mark = (h && h[0] && h[0].updated_at) || 'none';
      var mine = await vaultGetAll(), changed = false, q = _q();

      /* 1. documents deleted here */
      for (var i = 0; i < q.length; i++) {
        if (!(await _putRow({ cid: q[i] }, true))) return false;
        try { await _req(BUCKET + encodeURIComponent(q[i]), { method: 'DELETE' }); } catch (e) {}
        _qSave(_q().filter(function (x) { return x !== q[i]; }));
        mark = 'changed';
      }
      /* 2. what the other device added, renamed or deleted — always looked at
            before sending anything, so a file restored from a backup is matched
            with its cloud copy instead of being sent again */
      if (mark !== seen || mine.some(function (d) { return d.blob && !d.up; })) {
        var rows = [], from = 0;
        for (;;) {
          var r = await _req('/rest/v1/kyc_docs?select=id,data,deleted&order=id.asc&limit=1000&offset=' + from, { method: 'GET' });
          if (!r || !r.ok) return false;
          var part = await r.json(); rows = rows.concat(part); if (part.length < 1000) break; from += 1000;
        }
        var byCid = {}, byFp = {}, dead = _q(); mine.forEach(function (d) { if (d.cid) byCid[d.cid] = d; else byFp[_fp(d)] = d; });
        for (var j = 0; j < rows.length; j++) {
          var w = rows[j], x = w.data || {}, L = byCid[w.id];
          if (w.deleted) { if (L) { await vaultDeleteRaw(L.id); changed = true; } continue; }
          if (dead.indexOf(w.id) >= 0 || !x.custKey) continue;
          if (L) { if (!L.dirty && (L.custKey !== x.custKey || L.category !== x.category || !L.up)) { await vaultPut(Object.assign({}, L, { custKey: x.custKey, category: x.category, up: true })); changed = true; } continue; }
          var same = byFp[_fp(x)];                                                // e.g. restored from a backup file
          if (same) { same.cid = w.id; same.up = true; await vaultPut(same); delete byFp[_fp(x)]; continue; }
          await vaultPut(Object.assign(_meta(x), { cid: w.id, up: true, blob: null })); changed = true;
        }
        mine = await vaultGetAll();
      }
      /* 3. what this device has that the cloud does not */
      var send = mine.filter(function (d) { return d.blob && !d.up; }), big = 0, sent = 0;
      if (send.length > 2 && !told.up) { told.up = 1; try { toast('Copying ' + send.length + ' customer documents to your private cloud…', 5000); } catch (e) {} }
      for (var s = 0; s < send.length; s++) {
        var d = send[s];
        if (!/^(image\/|application\/pdf$)/i.test(d.type || '')) continue;
        var body = await _shrink(d.blob); if (body.size > MAX) { big++; continue; }
        if (!d.cid) { d.cid = 'K' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); await vaultPut(d); }   // the id survives a failed upload, so a retry replaces, never doubles
        var u = await _req(BUCKET + encodeURIComponent(d.cid), { method: 'POST', headers: { 'Content-Type': body.type || d.type, 'x-upsert': 'true' }, body: body });
        if (!u || !u.ok) return false;
        var now = await vaultGetRaw(d.id); if (!now) { _qSave(_q().concat([d.cid])); continue; }                              // deleted while it was uploading
        if (!(await _putRow(now))) return false;
        now.up = true; delete now.dirty; await vaultPut(now); sent++; changed = true;
      }
      if (big && !told.big) { told.big = 1; try { toast(big + ' document(s) are over 15 MB and stay on this device only', 6000); } catch (e) {} }
      var ren = mine.filter(function (d) { return d.cid && d.up && d.dirty; });
      for (var m = 0; m < ren.length; m++) { if (!(await _putRow(ren[m]))) return false; var c = await vaultGetRaw(ren[m].id); if (c) { delete c.dirty; await vaultPut(c); } sent++; }
      seen = (sent || mark === 'changed') ? null : mark;
      if (changed) _refresh();
      /* 4. the computer keeps every file; the phone waits until one is opened */
      if (!_android()) {
        var miss = (await vaultGetAll()).filter(function (d) { return d.cid && !d.blob; });
        for (var f = 0; f < miss.length; f++) { if (!(await window.kycFetch(miss[f]))) break; }
      }
      return true;
    }
    async function kycSync() {
      if (busy) { again = true; return false; }
      busy = true; var ok = false;
      try { ok = await _round(); } catch (e) { ok = false; }
      busy = false;
      if (again) { again = false; setTimeout(kycSync, 500); }
      return ok;
    }
    window.kycSync = kycSync;
    window.kycTouched = function () { clearTimeout(timer); timer = setTimeout(kycSync, 1500); };
    window.kycDeleted = function (cid) { var a = _q(); if (a.indexOf(cid) < 0) { a.push(cid); _qSave(a); } window.kycTouched(); };
    /* documents are filed by name + phone: follow a correction, unless another loan still uses the old details */
    window.kycRekey = async function (from, to) {
      if (!from || !to || from === to) return 0;
      if ((loans || []).some(function (l) { return l && custKeyOf(l) === from; })) return 0;
      var ds = await vaultList(from);
      for (var i = 0; i < ds.length; i++) { ds[i].custKey = to; if (ds[i].cid) ds[i].dirty = true; await vaultPut(ds[i]); }
      if (ds.length) { window.kycTouched(); _refresh(); }
      return ds.length;
    };
    if (window.indexedDB) {
      setTimeout(function loop() { kycSync().then(function () { setTimeout(loop, 60000); }); }, 9000);
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') window.kycTouched(); });
    }
  })();
