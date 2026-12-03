  /* ===================== Bank details on documents =====================
     The firm's current account (Firm Details) printed on the GST tax invoice
     and the payment receipt, so borrowers know where to pay their EMIs.

     Every document is a standalone HTML page, so the box carries its own
     inline styles and prints exactly as previewed.

     No account number in Firm Details = no box anywhere. */
  (function () {
    function _e(s) { return (typeof esc === 'function') ? esc(s) : String(s == null ? '' : s); }
    function _t(v) { return String(v == null ? '' : v).trim(); }

    function firmBank() {
      var f = (typeof FIRM === 'function') ? FIRM() : {};
      var acno = _t(f.bankAcno).replace(/\s+/g, '');
      if (!acno) return null;
      return {
        name: _t(f.bankName), branch: _t(f.bankBranch), acName: _t(f.bankAcName) || _t(f.name),
        acno: acno, ifsc: _t(f.bankIfsc).toUpperCase(), type: _t(f.bankAcType), upi: _t(f.bankUpi)
      };
    }

    /* opts: { acno, what } — what = 'emi' | 'interest' */
    function bankBoxHTML(opts) {
      opts = opts || {};
      var b = firmBank(); if (!b) return '';
      var lb = 'color:#666;font-size:11px;white-space:nowrap';
      var cell = function (k, v, strong) {
        return v ? ('<span style="' + lb + '">' + k + '</span>' + (strong ? '<b style="white-space:nowrap">' + _e(v) + '</b>' : '<span>' + _e(v) + '</span>')) : '';
      };
      var what = opts.what === 'interest' ? 'your monthly interest' : 'your EMIs';
      var line = 'Please pay ' + what + ' to the following account' + (opts.acno ? (', quoting your loan A/C no. <b>' + _e(opts.acno) + '</b>.') : '.');
      var grid = '<div style="display:grid;grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr);gap:3px 14px;font-size:12px;margin-top:6px;line-height:1.45">'
        + cell('Account name', b.acName, true) + cell('Account type', b.type, false)
        + cell('Bank', [b.name, b.branch].filter(Boolean).join(', '), false) + cell('IFSC', b.ifsc, true)
        + cell('Account no.', b.acno, true) + '<span></span><span></span>'
        + (b.upi ? ('<span style="' + lb + '">UPI ID</span><b style="grid-column:2 / span 3;word-break:break-all">' + _e(b.upi) + '</b>') : '')
        + '</div>';
      return '<div class="se-bank" style="border:1px solid #d9dee8;padding:9px 11px;margin-top:14px;page-break-inside:avoid;break-inside:avoid;'
        + 'display:flex;gap:16px;align-items:center;text-align:left;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-variant-numeric:lining-nums tabular-nums;color:#141414">'
        + '<div style="flex:1;min-width:0"><div style="font-size:12.5px;font-weight:700;color:#0b1f4b">Bank details</div>'
        + '<div style="font-size:12px;margin-top:2px">' + line + '</div>' + grid + '</div>'
        + '</div>';
    }

    window.firmBank = firmBank;
    window.bankBoxHTML = bankBoxHTML;
  })();
