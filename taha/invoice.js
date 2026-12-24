/* Taha General Trading Corporation: invoice document renderer, shared by the office app and the customer invoice page */
(function () {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => { const x = parseFloat(String(v ?? '').replace(/[,\s]/g, '')); return isFinite(x) ? x : 0; };
  const CUR = {
    PKR: { sym: 'Rs', name: 'Pakistani Rupees', dec: 0 },
    USD: { sym: '$', name: 'US Dollars', dec: 2 },
    AED: { sym: 'AED', name: 'UAE Dirhams', dec: 2 },
    SAR: { sym: 'SAR', name: 'Saudi Riyals', dec: 2 },
    EUR: { sym: '€', name: 'Euros', dec: 2 },
    GBP: { sym: '£', name: 'Pounds Sterling', dec: 2 },
    CNY: { sym: 'CNY', name: 'Chinese Yuan', dec: 2 },
    AFN: { sym: 'AFN', name: 'Afghanis', dec: 2 },
    TJS: { sym: 'TJS', name: 'Tajik Somoni', dec: 2 },
    UZS: { sym: 'UZS', name: 'Uzbek Som', dec: 0 }
  };
  const cur = c => CUR[c] || { sym: c || '', name: c || '', dec: 2 };
  function fmt(n, c) {
    const d = cur(c).dec, r = Math.round(n * 100) / 100, frac = Math.abs(r % 1) > 0.0001;
    return r.toLocaleString('en-US', { minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: frac ? 2 : d });
  }
  function money(n, c) { const s = cur(c).sym; return (n < 0 ? '− ' : '') + (s ? s + ' ' : '') + fmt(Math.abs(n), c); }
  function qtyFmt(n) { return (Math.round(n * 1000) / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 }); }

  const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const w2 = n => n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  const w3 = n => (n >= 100 ? ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' : '') : '') + (n % 100 ? w2(n % 100) : '');
  function southAsian(n) { if (!n) return 'zero'; const p = []; const cr = Math.floor(n / 1e7); n %= 1e7; const lk = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1e3); n %= 1e3;
    if (cr) p.push((cr > 99 ? southAsian(cr) : w2(cr)) + ' crore'); if (lk) p.push(w2(lk) + ' lakh'); if (th) p.push(w2(th) + ' thousand'); if (n) p.push(w3(n)); return p.join(' '); }
  function intl(n) { if (!n) return 'zero'; const u = ['', ' thousand', ' million', ' billion', ' trillion']; const p = []; let i = 0;
    while (n > 0 && i < u.length) { const c = n % 1000; if (c) p.unshift(w3(c) + u[i]); n = Math.floor(n / 1000); i++; } return p.join(' '); }
  function words(n, c) {
    n = Math.abs(n); const whole = Math.floor(n + 1e-9), cents = Math.round((n - whole) * 100);
    const w = c === 'PKR' ? southAsian(whole) : intl(whole);
    const tail = cents ? ' and ' + (c === 'PKR' ? w2(cents) + ' paisa' : cents + '/100') : '';
    const s = cur(c).name + ' ' + w + tail + ' only';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function totals(d) {
    d = d || {};
    const items = (d.items || []).filter(it => it && (it.d || num(it.q) || num(it.r))).map(it => ({ ...it, amt: num(it.q) * num(it.r) }));
    const sub = items.reduce((t, it) => t + it.amt, 0);
    const adj = (d.adj || []).filter(a => a && (a.l || num(a.a)));
    const add = adj.filter(a => a.t !== '-').reduce((t, a) => t + num(a.a), 0);
    const less = adj.filter(a => a.t === '-').reduce((t, a) => t + num(a.a), 0);
    const total = sub + add - less, rec = num(d.received);
    return { items, adj, sub, add, less, total, rec, bal: total - rec };
  }
  function fdate(s) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(s || '')) return s || '';
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const nl = s => esc(s).replace(/\n/g, '<br>');

  // inv: { number, date, status, currency, data }, company: settings.company
  function render(inv, company, opt) {
    opt = opt || {}; company = company || {};
    const base = opt.base || '', d = inv.data || {}, c = inv.currency || 'PKR', t = totals(d);
    const cu = d.customer || {}, sh = d.ship || {}, st = inv.status || 'draft';
    const shipRows = [['Vehicle / container', sh.vehicle], ['Product', sh.product], ['Route', [sh.from, sh.to].filter(Boolean).join(' to ')], ['Loading date', fdate(sh.date)]].filter(r => r[1]);
    const bank = [['Account title', company.bank_title], ['Bank', company.bank_name], ['Account no.', company.bank_account], ['IBAN', company.bank_iban]].filter(r => r[1]);
    const terms = d.terms != null ? d.terms : company.terms;
    const mark = st === 'draft' ? 'Draft' : st === 'cancelled' ? 'Cancelled' : st === 'paid' ? 'Paid' : '';
    return `<div class="tinv tinv-${esc(st)}">
<img class="tinv-head" src="${base}/taha/header.jpg" alt="${esc(company.name || 'Taha General Trading Corporation')}" crossorigin="anonymous">
${mark ? `<div class="tinv-mark tinv-mark-${esc(st)}">${mark}</div>` : ''}
<div class="tinv-main">
 <div class="tinv-top">
  <div><h1>Invoice</h1>${company.ntn ? `<p class="tinv-ntn">NTN ${esc(company.ntn)}</p>` : ''}${company.phone ? `<p class="tinv-ntn">Phone ${esc(company.phone)}</p>` : ''}</div>
  <table class="tinv-meta"><tr><th>Invoice no.</th><td>${esc(inv.number)}</td></tr><tr><th>Date</th><td>${esc(fdate(inv.date))}</td></tr>${d.due ? `<tr><th>Due date</th><td>${esc(fdate(d.due))}</td></tr>` : ''}${d.ref ? `<tr><th>Reference</th><td>${esc(d.ref)}</td></tr>` : ''}</table>
 </div>
 <div class="tinv-parties">
  <div class="tinv-box"><h4>Bill to</h4><b>${esc(cu.name || '—')}</b>${cu.firm ? `<span>${esc(cu.firm)}</span>` : ''}${cu.address ? `<span>${nl(cu.address)}</span>` : ''}${cu.phone ? `<span>${esc(cu.phone)}</span>` : ''}${cu.ntn ? `<span>NTN / CNIC ${esc(cu.ntn)}</span>` : ''}</div>
  ${shipRows.length ? `<div class="tinv-box"><h4>Shipment</h4><dl>${shipRows.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl></div>` : ''}
 </div>
 <table class="tinv-items"><thead><tr><th class="tinv-c">#</th><th>Description</th><th class="tinv-n">Qty</th><th>Unit</th><th class="tinv-n">Rate</th><th class="tinv-n">Amount</th></tr></thead>
 <tbody>${t.items.length ? t.items.map((it, i) => `<tr><td class="tinv-c">${i + 1}</td><td>${nl(it.d)}</td><td class="tinv-n">${qtyFmt(num(it.q))}</td><td>${esc(it.u)}</td><td class="tinv-n">${fmt(num(it.r), c)}</td><td class="tinv-n">${fmt(it.amt, c)}</td></tr>`).join('') : '<tr><td colspan="6" class="tinv-empty">No items yet</td></tr>'}</tbody></table>
 <div class="tinv-sum">
  <div class="tinv-words"><h4>Amount in words</h4><p>${esc(words(t.total, c))}</p>${d.notes ? `<h4>Notes</h4><p>${nl(d.notes)}</p>` : ''}</div>
  <table class="tinv-tot"><tr><th>Subtotal</th><td>${money(t.sub, c)}</td></tr>${t.adj.map(a => `<tr><th>${esc(a.l || (a.t === '-' ? 'Less' : 'Charges'))}</th><td>${a.t === '-' ? '− ' : '+ '}${fmt(num(a.a), c)}</td></tr>`).join('')}
  <tr class="tinv-grand"><th>Total</th><td>${money(t.total, c)}</td></tr>${t.rec ? `<tr><th>Received</th><td>− ${fmt(t.rec, c)}</td></tr><tr class="tinv-due"><th>${t.bal <= 0.005 ? 'Balance' : 'Balance due'}</th><td>${t.bal <= 0.005 ? 'Paid in full' : money(t.bal, c)}</td></tr>` : ''}</table>
 </div>
 <div class="tinv-bottom">
  <div class="tinv-bank">${d.showBank !== false && bank.length ? `<h4>Bank details</h4><dl>${bank.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl>` : ''}${terms ? `<h4>Terms</h4><p>${nl(terms)}</p>` : ''}</div>
  <div class="tinv-sign"><img src="${base}/taha/stamp.jpg" alt="" crossorigin="anonymous"><span>Authorised signature</span></div>
 </div>
 <p class="tinv-thanks">Thank you for your business. This is a computer-generated invoice.</p>
</div>
<img class="tinv-foot" src="${base}/taha/footer.jpg" alt="" crossorigin="anonymous">
</div>`;
  }
  window.TahaInvoice = { render, totals, money, fmt, words, num, esc, fdate, CUR };
})();
