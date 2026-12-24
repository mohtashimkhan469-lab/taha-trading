/* Taha General Trading Corporation: office app (private). Invoices, shipment costing, reports, settings. */
(function () {
'use strict';
const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const T = window.TahaInvoice, esc = T.esc, num = T.num, money = T.money, fmt = T.fmt, fd = T.fdate;
const cfg = window.TAHA_CONFIG;
const pad = n => String(n).padStart(2, '0');
const today = () => { const t = new Date(); return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()); };
const f0 = n => Math.round(n).toLocaleString('en-US');
const f2 = n => (+n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const rs = n => (n < 0 ? '− ' : '') + 'Rs ' + f0(Math.abs(n));
const usd = n => (n < 0 ? '− ' : '') + '$' + f2(Math.abs(n));
const lakh = n => { const a = Math.abs(n), g = n < 0 ? '− ' : ''; return g + 'Rs ' + (a >= 1e7 ? +(a / 1e7).toFixed(2) + ' crore' : a >= 1e5 ? +(a / 1e5).toFixed(2) + ' lakh' : f0(a)); };
const pct = m => m == null ? '—' : (m * 100).toFixed(1) + '%';
const badNum = v => String(v ?? '').trim() !== '' && isNaN(Number(String(v).replace(/[,\s]/g, '')));
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 7) + Date.now().toString(36);
function when(ts) {
  if (!ts) return '';
  const d = new Date(ts), n = new Date(), y = new Date(); y.setDate(n.getDate() - 1);
  const same = (a, b) => a.toDateString() === b.toDateString();
  return same(d, n) ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : same(d, y) ? 'yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/* ---------- cloud data access ---------- */
function realApi() {
  const sb = supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'taha-office-auth' } });
  return {
    session: async () => (await sb.auth.getSession()).data.session,
    onAuth: cb => sb.auth.onAuthStateChange(cb),
    signIn: (e, p) => sb.auth.signInWithPassword({ email: e, password: p }),
    signUp: (e, p) => sb.auth.signUp({ email: e, password: p, options: { emailRedirectTo: location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + 'app.html' } }),
    reset: e => sb.auth.resetPasswordForEmail(e, { redirectTo: location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + 'app.html' }),
    setPassword: p => sb.auth.updateUser({ password: p }),
    signOut: () => sb.auth.signOut(),
    rpc: (n, a) => sb.rpc(n, a || {}),
    list: t => sb.from(t).select('*').order('updated_at', { ascending: false }),
    insert: (t, row) => sb.from(t).insert(row).select().single(),
    update: (t, id, p) => sb.from(t).update(p).eq('id', id).select('id,updated_at,updated_by').single(),
    remove: (t, id) => sb.from(t).delete().eq('id', id),
    settings: () => sb.from('taha_settings').select('*').eq('id', 1).single(),
    saveSettings: p => sb.from('taha_settings').update(p).eq('id', 1).select('updated_at').single(),
    members: () => sb.from('taha_members').select('email,role,user_id,invite_code,added_at,joined_at').order('added_at'),
    setRole: (e, r) => sb.from('taha_members').update({ role: r }).eq('email', e),
    removeMember: e => sb.from('taha_members').delete().eq('email', e),
    backups: () => sb.from('taha_backups').select('id,created_at,kind,counts').order('created_at', { ascending: false }).limit(45),
    backup: id => sb.from('taha_backups').select('snapshot').eq('id', id).single()
  };
}
const api = window.TAHA_API || realApi();

const S = { me: null, settings: { company: {}, prefs: {} }, inv: [], ships: [], view: 'home', cur: null, ship: null };
const C = () => S.settings.company || {}, P = () => S.settings.prefs || {};
const view = h => { $('#view').innerHTML = h; };

/* ---------- toast and dialogs ---------- */
let tt;
function toast(m, a, fn) {
  const t = $('#toast'), b = $('#tAct'); $('#tMsg').textContent = m; b.hidden = !a;
  if (a) { b.textContent = a; b.onclick = () => { t.hidden = true; fn(); }; }
  t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, a ? 7000 : 3200);
}
const closeD = d => { try { d.close(); } catch (e) { d.removeAttribute('open'); } };
function dialog(title, body, actions) {
  const d = $('#dlg'); $('#dlgT').textContent = title; $('#dlgB').innerHTML = body; const A = $('#dlgA'); A.innerHTML = '';
  (actions || [{ label: 'Close', cls: 'pri' }]).forEach(a => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + (a.cls || ''); b.textContent = a.label;
    b.onclick = async () => { if (a.fn) { b.disabled = true; const r = await a.fn(); b.disabled = false; if (r === false) return; } closeD(d); };
    A.appendChild(b);
  });
  try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
  return d;
}
const confirmD = (title, msg, ok, fn, cls = 'pri') => dialog(title, `<p class="dim">${esc(msg)}</p>`, [{ label: 'Cancel' }, { label: ok, cls, fn }]);
function copyText(text, okMsg) {
  const fb = () => dialog('Copy this', `<textarea class="inl" rows="6" readonly style="width:100%">${esc(text)}</textarea>`, [{ label: 'Done', cls: 'pri' }]);
  if (!navigator.clipboard) return fb();
  navigator.clipboard.writeText(text).then(() => toast(okMsg || 'Copied')).catch(fb);
}
function download(name, text, type) {
  const b = new Blob([text], { type }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
const errMsg = x => { const m = (x && (x.message || x.error_description)) || String(x || 'Something went wrong');
  return /invalid login/i.test(m) ? 'Wrong email or password.' : /email not confirmed/i.test(m) ? 'Please open the confirmation link we emailed you, then sign in.' : /already registered/i.test(m) ? 'This email already has an account. Sign in instead.' : /rate limit/i.test(m) ? 'Too many attempts. Please wait a few minutes and try again.' : m; };

/* ---------- sign in ---------- */
let recovery = /type=recovery/.test(location.hash);
function showAuth(mode, info) {
  S.me = null; $('#shell').hidden = true; $('#auth').hidden = false;
  const em = (info && info.email) || '', b = $('#authBody');
  const field = (id, label, type, ac, extra = '') => `<label class="f"><span>${label}</span><input id="${id}" type="${type}" autocomplete="${ac}" required ${extra}></label>`;
  const H = {
    in: `<h2>Sign in</h2><p class="dim">Enter your email and password.</p><form>${field('aEmail', 'Email', 'email', 'username')}${field('aPass', 'Password', 'password', 'current-password')}<p class="aerr" id="aErr" hidden></p><button class="btn pri" type="submit" style="min-height:48px;font-size:16px">Sign in</button></form><div class="alinks"><button type="button" data-am="reset">Forgot password?</button><button type="button" data-am="up">Got an invite code?</button></div>`,
    up: `<h2>Create your account</h2><p class="dim">Use the email address your admin invited. After signing in you will enter your invite code.</p><form>${field('aEmail', 'Email', 'email', 'username')}${field('aPass', 'Choose a password (8 or more characters)', 'password', 'new-password', 'minlength="8"')}<p class="aerr" id="aErr" hidden></p><button class="btn pri" type="submit">Create account</button></form><div class="alinks"><button type="button" data-am="in">Already have an account? Sign in</button></div>`,
    reset: `<h2>Reset your password</h2><p class="dim">We will email you a link to choose a new password.</p><form>${field('aEmail', 'Email', 'email', 'username')}<p class="aerr" id="aErr" hidden></p><button class="btn pri" type="submit">Send reset link</button></form><div class="alinks"><button type="button" data-am="in">Back to sign in</button></div>`,
    wait: `<h2>Check your email</h2><p>We sent a confirmation link to <b>${esc(em)}</b>. Open it, then come back here and sign in.</p><div class="alinks"><button type="button" data-am="in">Back to sign in</button></div>`,
    sent: `<h2>Check your email</h2><p>If <b>${esc(em)}</b> has an account, a password reset link is on its way.</p><div class="alinks"><button type="button" data-am="in">Back to sign in</button></div>`,
    newpass: `<h2>Choose a new password</h2><form>${field('aPass', 'New password (8 or more characters)', 'password', 'new-password', 'minlength="8"')}<p class="aerr" id="aErr" hidden></p><button class="btn pri" type="submit">Save password</button></form>`,
    claim: `<h2>Enter your invite code</h2><p class="dim">Signed in as <b>${esc(em)}</b>. ${info && info.invited ? 'Enter the code your admin sent you.' : 'This email has not been invited yet. Ask your admin to invite it in Settings, then enter the code they send you.'}</p><form><label class="f"><span>Invite code</span><input id="aCode" class="code" autocomplete="one-time-code" placeholder="XXXX-XXXX-XXXX" required></label><p class="aerr" id="aErr" hidden></p><button class="btn pri" type="submit">Continue</button></form><div class="alinks"><button type="button" data-am="out">Sign out</button></div>`
  };
  b.innerHTML = H[mode] || H.in; b.dataset.mode = mode;
  const first = b.querySelector('input'); if (first) setTimeout(() => first.focus(), 30);
}
$('#authBody').addEventListener('submit', async e => {
  e.preventDefault();
  const mode = $('#authBody').dataset.mode, btn = e.target.querySelector('button[type=submit]');
  const err = m => { const x = $('#aErr'); if (x) { x.textContent = m; x.hidden = false; } };
  btn.disabled = true;
  try {
    if (mode === 'in') { const r = await api.signIn($('#aEmail').value.trim(), $('#aPass').value); if (r.error) throw r.error; await enter(); }
    else if (mode === 'up') { const em = $('#aEmail').value.trim(); const r = await api.signUp(em, $('#aPass').value); if (r.error) throw r.error; if (r.data && r.data.session) await enter(); else showAuth('wait', { email: em }); }
    else if (mode === 'reset') { const em = $('#aEmail').value.trim(); const r = await api.reset(em); if (r.error) throw r.error; showAuth('sent', { email: em }); }
    else if (mode === 'newpass') { const r = await api.setPassword($('#aPass').value); if (r.error) throw r.error; recovery = false; history.replaceState(null, '', location.pathname); toast('Password saved'); await enter(); }
    else if (mode === 'claim') { const r = await api.rpc('taha_claim', { p_code: $('#aCode').value }); if (r.error) throw r.error; toast('Welcome aboard'); await enter(); }
  } catch (x) { err(errMsg(x)); }
  if (btn.isConnected) btn.disabled = false;
});
$('#authBody').addEventListener('click', async e => {
  const b = e.target.closest('[data-am]'); if (!b) return;
  if (b.dataset.am === 'out') { await api.signOut(); showAuth('in'); } else showAuth(b.dataset.am);
});
$('#meBtn').addEventListener('click', () => dialog('Your account', `<p>Signed in as <b>${esc(S.me && S.me.email)}</b> (${esc(S.me && S.me.role)}).</p>`, [{ label: 'Close' }, { label: 'Sign out', cls: 'pri', fn: async () => { await api.signOut(); showAuth('in'); } }]));

async function enter() {
  const r = await api.rpc('taha_me');
  if (r.error || !r.data) { showAuth('in'); return; }
  if (recovery) { showAuth('newpass'); return; }
  if (!r.data.member) { showAuth('claim', r.data); return; }
  S.me = r.data; $('#auth').hidden = true; $('#shell').hidden = false; $('#meBtn').textContent = S.me.email;
  $('#view').innerHTML = '<p class="dim">Loading your data…</p>';
  await loadAll(); route();
}
async function loadAll() {
  const [st, iv, sh] = await Promise.all([api.settings(), api.list('taha_invoices'), api.list('taha_shipments')]);
  if (st.data) S.settings = { company: st.data.company || {}, prefs: st.data.prefs || {} };
  if (iv.data) S.inv = iv.data.map(normInv);
  if (sh.data) S.ships = sh.data.map(shipFromRow);
  if (iv.error || sh.error) toast('Some data could not load. Check the internet connection.');
  custList();
}
let syncing = false, localEdit = 0, syncRetry = null;
const touchLocal = () => { localEdit = Date.now(); };
const listView = () => ['home', 'invoices', 'shipments', 'reports'].includes(S.view);
function syncLater() { clearTimeout(syncRetry); if (listView()) syncRetry = setTimeout(sync, 1500); }
async function sync() {
  if (syncing) return;
  if (pending.size) { syncLater(); return; }
  syncing = true;
  const started = Date.now(), viewAt = S.view + ':' + routeArg;
  try {
    const [iv, sh] = await Promise.all([api.list('taha_invoices'), api.list('taha_shipments')]);
    // never let an older server copy replace something changed here while it was loading
    if (pending.size || localEdit >= started) { syncLater(); return; }
    const sig = a => a.map(x => x.id + x.updated_at).join('|');
    let changed = false;
    if (iv.data && sig(iv.data) !== sig(S.inv)) { S.inv = iv.data.map(normInv); changed = true; }
    if (sh.data && sig(sh.data) !== sig(S.ships)) { S.ships = sh.data.map(shipFromRow); changed = true; }
    if (changed && viewAt === S.view + ':' + routeArg && ['home', 'invoices', 'shipments', 'reports'].includes(S.view)) { custList(); renderView(); }
  } finally { syncing = false; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.me) sync(); });

/* ---------- routing ---------- */
let routeArg = null;
function route() {
  if (!S.me) return;
  const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
  S.view = ['invoices', 'invoice', 'shipments', 'shipment', 'reports', 'settings'].includes(a) ? a : 'home';
  routeArg = b || null;
  const nav = S.view === 'invoice' ? 'invoices' : S.view === 'shipment' ? 'shipments' : S.view;
  $$('[data-nav]').forEach(x => x.classList.toggle('on', x.dataset.nav === nav));
  S.cur = null; S.ship = null; window.scrollTo(0, 0);
  renderView();
  if (['home', 'invoices', 'shipments', 'reports'].includes(S.view)) sync();
}
function renderView() {
  ({ home: viewHome, invoices: viewInvoices, invoice: () => viewInvoice(routeArg), shipments: viewShips, shipment: () => viewShip(routeArg), reports: viewReports, settings: viewSettings }[S.view] || viewHome)();
}
addEventListener('hashchange', route);

/* ---------- saving ---------- */
const timers = {}, pending = new Set();
function setSaved(st, txt) {
  const el = $('#isaved') || $('#saved') || $('#ssaved'); if (!el) return;
  el.className = 'saved' + (st === 'ing' ? ' ing' : st === 'bad' ? ' bad' : '');
  el.textContent = txt || (st === 'ing' ? 'Saving…' : 'Saved');
}
function scheduleSave(kind, obj) {
  touchLocal(); setSaved('ing'); pending.add(kind + ':' + obj.id);
  clearTimeout(timers[obj.id]); timers[obj.id] = setTimeout(() => saveNow(kind, obj), 800);
}
async function saveNow(kind, obj) {
  clearTimeout(timers[obj.id]);
  const r = await api.update(kind === 'inv' ? 'taha_invoices' : 'taha_shipments', obj.id, kind === 'inv' ? invPatch(obj) : shipPatch(obj));
  if (r.error) { setSaved('bad', 'Not saved yet, retrying…'); timers[obj.id] = setTimeout(() => saveNow(kind, obj), 5000); return false; }
  pending.delete(kind + ':' + obj.id);
  if (r.data) { obj.updated_at = r.data.updated_at; obj.updated_by = r.data.updated_by; }
  if (!pending.size) setSaved('ok', 'Saved to cloud · ' + when(obj.updated_at || Date.now()));
  return true;
}
addEventListener('beforeunload', e => { if (pending.size) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- invoices ---------- */
const ST_LABEL = { draft: 'Draft', issued: 'Issued', paid: 'Paid', cancelled: 'Cancelled' };
function normInv(i) {
  const d = i.data = i.data || {};
  d.customer = d.customer || {}; d.ship = d.ship || {}; d.items = Array.isArray(d.items) ? d.items : []; d.adj = Array.isArray(d.adj) ? d.adj : [];
  return i;
}
const invT = i => T.totals(i.data);
const invBal = i => { const t = invT(i); return t.total - t.rec; };
const pubLink = i => location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + 'invoice.html?t=' + i.public_token;
function chip(i) {
  if (i.status === 'issued' && num(i.data.received) > 0 && invBal(i) > 0.005) return '<span class="chip due">Part paid</span>';
  return `<span class="chip ${esc(i.status)}">${ST_LABEL[i.status] || esc(i.status)}</span>`;
}
function invRow(i) {
  const t = invT(i), c = i.currency, owe = i.status !== 'cancelled' && t.total - t.rec > 0.005;
  return `<a class="irow" href="#/invoice/${esc(i.id)}"><span class="c-num">${esc(i.number)}</span><span class="c-date">${esc(fd(i.inv_date))}</span><span class="c-cust">${esc(i.data.customer.name || 'No customer yet')}</span><span class="c-veh dim">${esc(i.data.ship.vehicle || '')}</span><span class="c-total n">${money(t.total, c)}</span><span class="c-bal n ${owe ? '' : 'dim'}">${i.status === 'cancelled' ? '—' : money(Math.max(0, t.total - t.rec), c)}</span><span class="c-stat">${chip(i)}</span><span class="c-meta">${esc(i.number)} · ${esc(fd(i.inv_date))}${i.data.ship.vehicle ? ' · ' + esc(i.data.ship.vehicle) : ''}</span></a>`;
}
function byCur(list, f) { const m = {}; list.forEach(x => { const c = x.currency || 'PKR'; m[c] = (m[c] || 0) + f(x); }); return m; }
function curLine(m) {
  const main = P().currency || 'PKR', keys = Object.keys(m).filter(k => Math.abs(m[k]) > 0.005);
  if (!keys.length) return { big: money(0, main), small: '' };
  keys.sort((a, b) => a === main ? -1 : b === main ? 1 : 0);
  return { big: money(m[keys[0]], keys[0]), small: keys.slice(1).map(k => '+ ' + money(m[k], k)).join(' · ') };
}
function custList() {
  const names = [...new Set(S.inv.map(i => (i.data.customer.name || '').trim()).filter(Boolean))].sort();
  $('#custs').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
}

function viewHome() {
  const now = new Date(), ym = today().slice(0, 7), live = S.inv.filter(i => i.status !== 'cancelled');
  const month = live.filter(i => (i.inv_date || '').startsWith(ym) && i.status !== 'draft');
  const inv = curLine(byCur(month, i => invT(i).total)), out = curLine(byCur(live.filter(i => i.status === 'issued'), i => Math.max(0, invBal(i))));
  const drafts = S.inv.filter(i => i.status === 'draft').length, act = S.ships.filter(s => stageOf(s) < 6);
  const hr = now.getHours(), greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  view(`<div class="ph"><div><h1>${greet}</h1><p class="dim">${now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div><div class="row"><button type="button" class="btn gold" data-act="newinv">+ New invoice</button><button type="button" class="btn" data-act="newship">+ New shipment</button></div></div>
<div class="kpis">
<div class="kpi"><span>Invoiced this month</span><b>${inv.big}</b><small>${inv.small || month.length + ' invoice' + (month.length === 1 ? '' : 's') + ' issued'}</small></div>
<div class="kpi"><span>Waiting for payment</span><b>${out.big}</b><small>${out.small || 'Issued, not fully paid'}</small></div>
<div class="kpi"><span>Draft invoices</span><b>${drafts}</b><small>Not sent to customers yet</small></div>
<div class="kpi"><span>Active shipments</span><b>${act.length}</b><small>${lakh(act.reduce((t, s) => t + calc(s).cost, 0))} spent so far</small></div>
</div>
<div class="two"><div class="panel"><h3>Recent invoices <a href="#/invoices">See all</a></h3>${S.inv.slice(0, 6).map(invRow).join('') || '<p class="empty">No invoices yet. Press <b>New invoice</b> to make the first one.</p>'}</div>
<div class="panel"><h3>Shipments on the move <a href="#/shipments">See all</a></h3>${act.slice(0, 6).map(s => { const c = calc(s); return `<a class="irow" href="#/shipment/${esc(s.id)}"><span class="c-cust">${esc(s.name || 'Untitled shipment')}</span><span class="c-total n">${rs(c.cost)}</span><span class="c-stat"><span class="chip">${stageName(stageOf(s))}</span></span><span class="c-meta">${esc([s.code, s.vehicle, s.product].filter(Boolean).join(' · '))}</span></a>`; }).join('') || '<p class="empty">No active shipments.</p>'}</div></div>`);
}

let ifilt = 'all', iq = '';
function viewInvoices() {
  view(`<div class="ph"><div><h1>Invoices</h1><p class="dim">Saved to the cloud as you type. Open one to share it on WhatsApp, download the PDF or print it.</p></div><button type="button" class="btn gold" data-act="newinv">+ New invoice</button></div>
<div class="filters"><input type="search" id="iq" placeholder="Search invoice no., customer, vehicle or product" value="${esc(iq)}" aria-label="Search invoices" autocomplete="off"><div class="pills" id="ipills"></div></div><div id="ilist"></div>`);
  $('#iq').addEventListener('input', e => { iq = e.target.value; invList(); });
  invList();
}
function invList() {
  const unpaid = i => i.status === 'issued' && invBal(i) > 0.005;
  const F = [['all', 'All'], ['draft', 'Drafts'], ['unpaid', 'Waiting for payment'], ['paid', 'Paid'], ['cancelled', 'Cancelled']];
  const ok = (i, k) => k === 'all' || (k === 'unpaid' ? unpaid(i) : i.status === k);
  $('#ipills').innerHTML = F.map(([k, l]) => `<button type="button" data-if="${k}" class="${ifilt === k ? 'on' : ''}">${l} · ${S.inv.filter(i => ok(i, k)).length}</button>`).join('');
  const q = iq.trim().toLowerCase();
  const rows = S.inv.filter(i => ok(i, ifilt) && (!q || [i.number, i.data.customer.name, i.data.customer.firm, i.data.ship.vehicle, i.data.ship.product].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => (b.inv_date || '').localeCompare(a.inv_date || '') || b.number.localeCompare(a.number, undefined, { numeric: true }));
  $('#ilist').innerHTML = rows.length ? `<div class="list"><div class="irow head"><span>Invoice no.</span><span>Date</span><span>Customer</span><span>Vehicle</span><span class="n">Total</span><span class="n">Balance</span><span>Status</span></div>${rows.map(invRow).join('')}</div>`
    : `<div class="panel empty">${S.inv.length ? 'No invoices match this search.' : 'No invoices yet. Press <b>New invoice</b> to make the first one.'}</div>`;
}

async function newInvoice(pre) {
  pre = pre || {};
  const r0 = await api.rpc('taha_next_invoice_number');
  if (r0.error) { toast('Could not start a new invoice: ' + errMsg(r0.error)); return; }
  const d = Object.assign({ due: '', ref: '', customer: { name: '', firm: '', phone: '', address: '', ntn: '' }, ship: { vehicle: '', product: '', from: '', to: '', date: '' }, items: [{ d: '', q: '', u: '', r: '' }], adj: [], received: '', notes: '', terms: C().terms || '', showBank: true }, pre.data || {});
  const row = { number: r0.data, inv_date: today(), currency: pre.currency || P().currency || 'PKR', status: 'draft', data: d, shipment_id: pre.shipment_id || null, customer: d.customer.name || null, total: Math.round(T.totals(d).total * 100) / 100, received: 0 };
  const r = await api.insert('taha_invoices', row);
  if (r.error) { toast('Could not save the new invoice: ' + errMsg(r.error)); return; }
  touchLocal(); S.inv.unshift(normInv(r.data)); custList();
  location.hash = '#/invoice/' + r.data.id;
}
function invPatch(i) {
  const t = invT(i);
  return { inv_date: /^\d{4}-\d{2}-\d{2}$/.test(i.inv_date || '') ? i.inv_date : today(), customer: i.data.customer.name || null, currency: i.currency || 'PKR', total: Math.round(t.total * 100) / 100, received: Math.round(t.rec * 100) / 100, status: i.status, shipment_id: i.shipment_id || null, data: i.data, internal_note: i.internal_note || null };
}
const fi = (label, k, v, type = 'text', list = '', mode = '') => `<label class="f"><span>${label}</span><input data-k="${k}" type="${type}"${list ? ` list="${list}"` : ''}${mode ? ` inputmode="${mode}"` : ''} value="${esc(v ?? '')}" autocomplete="off"></label>`;
function waPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('03')) d = '92' + d.slice(1);
  else if (d.length === 10 && d.startsWith('3')) d = '92' + d;
  return d.length >= 10 ? d : '';
}
let prevT = null, mtab = 'form';
function viewInvoice(id) {
  const i = S.inv.find(x => x.id === id);
  if (!i) { view(`<div class="panel empty">This invoice was not found. It may have been deleted. <a href="#/invoices">Back to invoices</a></div>`); return; }
  S.cur = i; const d = i.data;
  const curOpts = [...new Set([...Object.keys(T.CUR), i.currency])].map(c => `<option${c === i.currency ? ' selected' : ''}>${esc(c)}</option>`).join('');
  const shipOpts = '<option value="">Not linked</option>' + S.ships.map(s => `<option value="${esc(s.id)}"${s.id === i.shipment_id ? ' selected' : ''}>${esc([s.code, s.name || 'Untitled', s.vehicle].filter(Boolean).join(' · '))}</option>`).join('');
  view(`<div class="ed-top"><div class="t"><a class="btn" href="#/invoices" aria-label="Back to invoices">←</a><h1>${esc(i.number)}</h1><span id="ichip">${chip(i)}</span><span class="saved" id="isaved">Saved to cloud · ${esc(when(i.updated_at))}</span></div>
<div class="ed-act"><a class="btn wa" id="aWa" target="_blank" rel="noopener" href="#" data-share>WhatsApp</a><button type="button" class="btn" data-act="copylink">Copy link</button><a class="btn" id="aPdf" target="_blank" rel="noopener" href="#" data-share>Download PDF</a><a class="btn" id="aPrint" target="_blank" rel="noopener" href="#" data-share>Print</a><a class="btn" id="aView" target="_blank" rel="noopener" href="#">Customer view</a></div></div>
<div class="mtabs"><button type="button" data-mt="form" class="${mtab === 'form' ? 'on' : ''}">Edit</button><button type="button" data-mt="prev" class="${mtab === 'prev' ? 'on' : ''}">Preview</button></div>
<div class="ed m-${mtab}" id="ed"><div class="ed-form">
<section class="sec"><h3>Invoice</h3><div class="grid">${fi('Date', 'inv_date', i.inv_date, 'date')}${fi('Due date', 'data.due', d.due, 'date')}${fi('Reference or PO no.', 'data.ref', d.ref)}
<label class="f"><span>Status</span><select data-k="status" id="iStatus">${['draft', 'issued', 'paid', 'cancelled'].map(s => `<option value="${s}"${s === i.status ? ' selected' : ''}>${ST_LABEL[s]}</option>`).join('')}</select></label>
<label class="f"><span>Currency</span><select data-k="currency">${curOpts}</select></label></div></section>
<section class="sec"><h3>Bill to</h3><div class="grid">${fi('Customer name', 'data.customer.name', d.customer.name, 'text', 'custs')}${fi('Company or firm', 'data.customer.firm', d.customer.firm)}${fi('Phone or WhatsApp', 'data.customer.phone', d.customer.phone, 'tel')}${fi('NTN or CNIC', 'data.customer.ntn', d.customer.ntn)}</div>
<label class="f" style="margin-top:12px"><span>Address</span><textarea data-k="data.customer.address" rows="2">${esc(d.customer.address)}</textarea></label></section>
<section class="sec"><h3>Shipment</h3><div class="grid"><label class="f"><span>Linked shipment file</span><select data-k="shipment_id">${shipOpts}</select></label>${fi('Vehicle or container no.', 'data.ship.vehicle', d.ship.vehicle)}${fi('Product', 'data.ship.product', d.ship.product, 'text', 'prods')}${fi('From', 'data.ship.from', d.ship.from)}${fi('To', 'data.ship.to', d.ship.to)}${fi('Loading date', 'data.ship.date', d.ship.date, 'date')}</div></section>
<section class="sec"><h3>Items</h3><div id="items"></div><button type="button" class="btn" data-act="additem">+ Add item</button></section>
<section class="sec"><h3>Charges and deductions</h3><p class="dim" style="margin:-6px 0 10px;font-size:13.5px">Freight, customs, commission, discount and similar lines.</p><div id="adjs"></div><button type="button" class="btn" data-act="addadj">+ Add charge or deduction</button></section>
<section class="sec"><h3>Totals and payment</h3><div class="grid">${fi('Amount received', 'data.received', d.received, 'text', '', 'decimal')}</div><div class="totbox" id="itot"></div><p class="words" id="iwords"></p></section>
<section class="sec"><h3>Notes and terms</h3><label class="f"><span>Note printed on the invoice</span><textarea data-k="data.notes" rows="2">${esc(d.notes)}</textarea></label><label class="f" style="margin-top:12px"><span>Terms</span><textarea data-k="data.terms" rows="2">${esc(d.terms)}</textarea></label><label class="chk"><input type="checkbox" data-k="data.showBank" ${d.showBank !== false ? 'checked' : ''}> Show bank details on the invoice</label></section>
<section class="sec private"><h3>Private note</h3><p>Only your team sees this. It never appears on the invoice.</p><label class="f"><textarea data-k="internal_note" rows="2" aria-label="Private note">${esc(i.internal_note)}</textarea></label></section>
<div class="acts"><button type="button" class="btn" data-act="dupinv">Duplicate</button><button type="button" class="btn danger" data-act="delinv">Delete invoice</button></div>
</div><div class="ed-prev"><div class="prevbox"><div class="prevwrap" id="pwrap"><div class="prevfit" id="pfit"></div></div></div></div></div>`);
  renderItems(); renderAdj(); invRefresh(true);
}
function renderItems() {
  const i = S.cur;
  $('#items').innerHTML = `<div class="it it-h"><span>Description</span><span>Qty</span><span>Unit</span><span>Rate</span><span style="text-align:right">Amount</span><span></span></div>` +
    i.data.items.map((it, n) => `<div class="it"><textarea class="inl i-d" data-k="data.items.${n}.d" rows="1" placeholder="Description" aria-label="Description, item ${n + 1}">${esc(it.d)}</textarea><input class="inl i-q" data-k="data.items.${n}.q" inputmode="decimal" placeholder="Qty" aria-label="Quantity, item ${n + 1}" value="${esc(it.q)}" autocomplete="off"><input class="inl i-u" data-k="data.items.${n}.u" list="units" placeholder="Unit" aria-label="Unit, item ${n + 1}" value="${esc(it.u)}" autocomplete="off"><input class="inl i-r" data-k="data.items.${n}.r" inputmode="decimal" placeholder="Rate" aria-label="Rate, item ${n + 1}" value="${esc(it.r)}" autocomplete="off"><span class="amt i-a" data-amt="${n}"></span><button type="button" class="xb i-x" data-act="delitem" data-n="${n}" aria-label="Remove item ${n + 1}">×</button></div>`).join('');
}
function renderAdj() {
  const i = S.cur;
  $('#adjs').innerHTML = i.data.adj.map((a, n) => `<div class="aj"><input class="inl a-l" data-k="data.adj.${n}.l" placeholder="For example: Freight to Taftan" aria-label="Line name" value="${esc(a.l)}" autocomplete="off"><select class="inl a-t" data-k="data.adj.${n}.t" aria-label="Add or less"><option value="+"${a.t !== '-' ? ' selected' : ''}>+ Add</option><option value="-"${a.t === '-' ? ' selected' : ''}>− Less</option></select><input class="inl a-a" data-k="data.adj.${n}.a" inputmode="decimal" placeholder="Amount" aria-label="Amount" value="${esc(a.a)}" autocomplete="off"><button type="button" class="xb a-x" data-act="deladj" data-n="${n}" aria-label="Remove line">×</button></div>`).join('');
}
function invRefresh(now) {
  const i = S.cur; if (!i || !$('#itot')) return;
  const t = invT(i), c = i.currency;
  i.data.items.forEach((it, n) => { const a = $(`[data-amt="${n}"]`); if (a) a.textContent = fmt(num(it.q) * num(it.r), c); });
  $('#itot').innerHTML = `<div><span>Subtotal</span><b>${money(t.sub, c)}</b></div>${t.add ? `<div><span>Charges</span><b>+ ${fmt(t.add, c)}</b></div>` : ''}${t.less ? `<div><span>Deductions</span><b>− ${fmt(t.less, c)}</b></div>` : ''}<div class="g"><span>Total</span><span>${money(t.total, c)}</span></div>${t.rec ? `<div><span>Received</span><b>− ${fmt(t.rec, c)}</b></div><div><span>Balance due</span><b class="${t.bal > 0.005 ? '' : 'pos'}">${t.bal > 0.005 ? money(t.bal, c) : 'Paid in full'}</b></div>` : ''}`;
  $('#iwords').textContent = T.words(t.total, c);
  $('#ichip').innerHTML = chip(i);
  const link = pubLink(i), cu = i.data.customer;
  $('#aWa').href = `https://wa.me/${waPhone(cu.phone)}?text=` + encodeURIComponent(`Assalam o Alaikum${cu.name ? ' ' + cu.name : ''},\nHere is invoice ${i.number} from ${C().name || 'Taha General Trading Corporation'}.\nAmount: ${money(t.total, c)}${t.rec && t.bal > 0.005 ? `\nBalance due: ${money(t.bal, c)}` : ''}\nView, download or print: ${link}`);
  $('#aPdf').href = link + '&pdf=1'; $('#aPrint').href = link + '&print=1'; $('#aView').href = link;
  clearTimeout(prevT); prevT = setTimeout(prevRender, now ? 0 : 160);
}
function prevRender() {
  const i = S.cur, f = $('#pfit'); if (!i || !f) return;
  f.innerHTML = T.render({ number: i.number, date: i.inv_date, status: i.status, currency: i.currency, data: i.data }, C(), { base: '' });
  prevFit(); $$('img', f).forEach(im => { if (!im.complete) im.addEventListener('load', prevFit, { once: true }); });
}
function prevFit() {
  const f = $('#pfit'), w = $('#pwrap'); if (!f || !w || !f.firstElementChild) return;
  const avail = w.parentElement.clientWidth - 28; if (avail <= 0) return;
  const s = Math.min(1, avail / 794); f.style.transform = `scale(${s})`;
  w.style.width = 794 * s + 'px'; w.style.height = f.firstElementChild.offsetHeight * s + 'px';
}
addEventListener('resize', prevFit);
function setPath(obj, path, val) {
  const ks = path.split('.'); let o = obj;
  for (let j = 0; j < ks.length - 1; j++) { const k = ks[j]; if (o[k] == null) o[k] = /^\d+$/.test(ks[j + 1]) ? [] : {}; o = o[k]; }
  o[ks[ks.length - 1]] = val;
}
function setField(k, v) { const el = $(`[data-k="${k}"]`); if (el && el.value !== v) el.value = v ?? ''; }
function onInvInput(el) {
  const i = S.cur; if (!i) return;
  const k = el.dataset.k, v = el.type === 'checkbox' ? el.checked : el.value;
  if (k === 'shipment_id') {
    i.shipment_id = v || null;
    const s = S.ships.find(x => x.id === v);
    if (s) { const sh = i.data.ship; [['vehicle', s.vehicle], ['product', s.product], ['to', s.dest], ['date', s.date]].forEach(([f, val]) => { if (!sh[f] && val) { sh[f] = val; setField('data.ship.' + f, val); } }); }
  } else setPath(i, k, v);
  if (/^data\.(items|adj)\.\d+\.(q|r|a)$/.test(k) || k === 'data.received') el.classList.toggle('bad', badNum(v));
  if (k === 'data.received' || /^data\.(items|adj)/.test(k)) autoStatus(i);
  if (k === 'data.customer.name') {
    const prev = S.inv.find(x => x !== i && (x.data.customer.name || '').trim().toLowerCase() === String(v).trim().toLowerCase());
    if (prev) ['firm', 'phone', 'address', 'ntn'].forEach(f => { if (!i.data.customer[f] && prev.data.customer[f]) { i.data.customer[f] = prev.data.customer[f]; setField('data.customer.' + f, prev.data.customer[f]); } });
  }
  invRefresh(); scheduleSave('inv', i);
}
function autoStatus(i) {
  const t = invT(i); if (i.status === 'cancelled') return;
  if (t.total > 0 && t.rec >= t.total - 0.005 && i.status !== 'paid') { i.status = 'paid'; const s = $('#iStatus'); if (s) s.value = 'paid'; toast('Fully paid, marked as Paid'); }
  else if (i.status === 'paid' && t.rec < t.total - 0.005) { i.status = 'issued'; const s = $('#iStatus'); if (s) s.value = 'issued'; }
}
function markIssued(i) {
  if (i.status !== 'draft') return;
  i.status = 'issued'; const s = $('#iStatus'); if (s) s.value = 'issued';
  invRefresh(); pending.add('inv:' + i.id); setSaved('ing'); saveNow('inv', i); toast('Marked as issued');
}

/* ---------- shipments: internal costing (never shown to customers) ---------- */
const UN = { Carton: ['carton', 'cartons', 'کاٹن'], Bag: ['bag', 'bags', 'بوری'], Crate: ['crate', 'crates', 'کریٹ'], Box: ['box', 'boxes', 'ڈبہ'] };
const un = s => UN[s.unit] || UN.Carton;
const L = (s, t) => t.replace('{s}', un(s)[0]).replace('{p}', un(s)[1]).replace(/\{U\}/g, un(s)[2]).replace(/\{C\}/g, P().saleCur || 'SOM').replace(/\{cn\}/g, P().saleCurName || 'somoni').replace(/\{cu\}/g, P().saleCurUr || 'سمن');
const ST = [
  { en: 'Loading', ur: 'لوڈنگ', cta: 'Loading done', tip: 'Truck details and the goods on board. This is your loading slip.', f: [['cartons', 'Number of {p}', 'تعداد {U}', ''], ['kg', 'Weight per {s}', 'وزن فی {U}', 'kg'], ['rate', 'Purchase rate per {s}', 'فی {U} ریٹ', 'PKR'], ['labour', 'Loading, packing and labour', 'لوڈنگ اور مزدوری', 'PKR']] },
  { en: 'Pakistan side', ur: 'پاکستان', cta: 'Pakistan side done', tip: 'Freight inside Pakistan up to the border, and Pakistan customs.', f: [['punjab', 'Punjab freight, to Taftan', 'پنجاب کرایہ', 'PKR'], ['pkCustoms', 'Pakistan customs', 'کسٹم پاکستان', 'PKR']] },
  { en: 'Transit', ur: 'راستہ', cta: 'Transit done', tip: 'Freight and expenses on the road, paid in dollars.', f: [['usdRate', 'Dollar rate, rupees for $1', 'تبادلہ پاکستانی ریٹ', 'PKR'], ['iranFreight', 'Taftan to Lutfabad, Iranian truck', 'تفتان سے لطف آباد ایرانی گاڑی کرایہ', 'USD'], ['lutExp', 'Lutfabad expenses', 'لطف آباد خرچہ', 'USD'], ['dushFreight', 'Lutfabad to Dushanbe freight', 'لطف آباد سے دوشنبہ کرایہ', 'USD']] },
  { en: 'Destination customs', ur: 'کسٹم', cta: 'Customs cleared', tip: 'Customs and clearing at the destination.', f: [['tjCustoms', 'Destination customs', 'کسٹم تاجکستان', 'USD']] },
  { en: 'Sale', ur: 'فروخت', cta: 'Sale done', tip: 'What the agent sold the goods for. Type the rate or the total and the other one fills in.', f: [['saleCartons', 'Number of {p} sold', '{U} فروخت', ''], ['saleRate', 'Sale rate per {s}', 'فی {U} ریٹ', '{C}'], ['saleTotal', 'Total sale', 'کل فروخت', '{C}'], ['comm', 'Agent commission', 'کمشن', '%'], ['somRate', 'Dollar rate, {cn} for $1', 'تبادلہ ریٹ ڈالر', '{C}']] },
  { en: 'Profit', ur: 'حساب', cta: '' }
];
const OUT = [
  [['load', 'Loading total', 'لوڈنگ ٹوٹل', 1]], [['pk', 'Pakistan side total', 'ٹوٹل', 1]],
  [['trU', 'Transit total in dollars', 'ٹوٹل ڈالر', 1], ['tr', 'In rupees', 'پاکستانی']],
  [['cuU', 'Customs total in dollars', 'ٹوٹل ڈالر', 1], ['cu', 'In rupees', 'پاکستانی']],
  [['gross', 'Gross sale', 'کل فروخت'], ['comm', 'Commission', 'کمشن'], ['bal', 'Balance', 'بقایا'], ['dollars', 'Total dollars, rounded down as on agent bills', 'ٹوٹل ڈالر', 1], ['rev', 'In rupees', 'ٹوٹل پاکستانی']]
];
const BU = [['tjCustoms', 'Destination customs', 'کسٹم'], ['dushFreight', 'Lutfabad to Dushanbe freight', 'لطف آباد سے دوشنبہ کرایہ'], ['iranFreight', 'Taftan to Lutfabad, Iranian truck', 'تفتان سے لطف آباد ایرانی گاڑی کرایہ'], ['lutExp', 'Lutfabad expenses', 'لطف آباد خرچہ']];
const BP = [['punjab', 'Punjab freight', 'پنجاب کرایہ'], ['pkCustoms', 'Customs Pakistan', 'کسٹم پاکستان']];
function shipFromRow(r) {
  const d = r.data || {};
  const s = Object.assign({ product: '', unit: 'Carton', party: '', dest: '', date: '', tab: 0 }, d, { id: r.id, code: r.code || '', name: r.name || '', vehicle: r.vehicle || '', updated_at: r.updated_at, updated_by: r.updated_by, created_at: r.created_at });
  s.done = [0, 1, 2, 3, 4, 5].map(i => !!(Array.isArray(d.done) && d.done[i]));
  s.f = d.f && typeof d.f === 'object' ? d.f : {}; s.extra = Array.isArray(d.extra) ? d.extra : []; s.pay = Array.isArray(d.pay) ? d.pay : [];
  s.tab = Math.min(5, Math.max(0, +s.tab || 0)); return s;
}
const shipPatch = s => ({ code: s.code, name: s.name || null, vehicle: s.vehicle || null, stage: stageOf(s), data: { product: s.product, unit: s.unit, party: s.party, dest: s.dest, date: s.date, done: s.done, tab: s.tab, extra: s.extra, pay: s.pay, f: s.f } });
function calc(s) {
  const f = s.f, R = num(f.usdRate), ex = (a, b, c) => s.extra.filter(x => x.st >= a && x.st <= b && x.cur === c).reduce((t, x) => t + num(x.amt), 0);
  const qty = num(f.cartons), goods = qty * num(f.rate);
  const load = goods + num(f.labour) + ex(0, 0, 'PKR') + ex(0, 0, 'USD') * R;
  const pk = num(f.punjab) + num(f.pkCustoms) + ex(1, 1, 'PKR') + ex(1, 1, 'USD') * R;
  const trU = num(f.iranFreight) + num(f.lutExp) + num(f.dushFreight) + ex(2, 2, 'USD'), cuU = num(f.tjCustoms) + ex(3, 3, 'USD');
  const tr = trU * R + ex(2, 2, 'PKR'), cu = cuU * R + ex(3, 3, 'PKR');
  const billU = num(f.iranFreight) + num(f.lutExp) + num(f.dushFreight) + num(f.tjCustoms) + ex(1, 3, 'USD');
  const billP = num(f.punjab) + num(f.pkCustoms) + ex(1, 3, 'PKR');
  const cost = load + pk + tr + cu;
  const gross = num(f.saleTotal), comm = gross * num(f.comm) / 100, bal = gross - comm, sr = num(f.somRate);
  const dollars = sr > 0 ? Math.floor(bal / sr + 1e-9) : 0, sold = gross > 0 && sr > 0 && R > 0;
  const netU = dollars - billU, totalPk = netU * R, net = totalPk - billP, rev = dollars * R, gPk = sr > 0 ? gross / sr * R : 0;
  const hasCost = load > 0, profit = sold && hasCost ? net - load : null;
  const rcv = s.pay.reduce((t, p) => t + num(p.amt), 0);
  return { qty, goods, load, pk, tr, cu, trU, cuU, cost, billU, billP, gross, comm, bal, sr, R, dollars, netU, totalPk, net, rev, gPk, sold, hasCost, profit, rcv, due: sold ? net - rcv : null,
    margin: profit != null && gPk ? profit / gPk : null, per: profit != null && qty ? profit / qty : null, usdMissing: !R && (trU + cuU + ex(0, 1, 'USD')) > 0 };
}
const stageOf = s => { const i = s.done.findIndex(d => !d); return i < 0 ? 6 : i; };
const stageName = k => k > 5 ? 'Settled' : ST[k].en;
const plate = v => v ? `<span class="plate">${esc(v)}</span>` : '<span class="plate none">No vehicle</span>';

let sfilt = null, sq = '';
function viewShips() {
  view(`<div class="ph"><div><h1>Shipments</h1><p class="dim">Internal costing for each truck, stage by stage. Customers never see this.</p></div><button type="button" class="btn gold" data-act="newship">+ New shipment</button></div>
<div class="filters"><input type="search" id="sq" placeholder="Search truck number, product, party or destination" value="${esc(sq)}" aria-label="Search shipments" autocomplete="off"><div class="pills" id="spills"></div></div><div id="slist"></div>`);
  $('#sq').addEventListener('input', e => { sq = e.target.value; shipList(); });
  shipList();
}
function shipList() {
  const all = S.ships.map(s => ({ s, c: calc(s), k: stageOf(s) }));
  $('#spills').innerHTML = `<button type="button" data-sf="all" class="${sfilt == null ? 'on' : ''}">All · ${all.length}</button>` + [0, 1, 2, 3, 4, 5, 6].map(i => `<button type="button" data-sf="${i}" class="${sfilt === i ? 'on' : ''}">${stageName(i)} · ${all.filter(x => x.k === i).length}</button>`).join('');
  const q = sq.trim().toLowerCase();
  const rows = all.filter(x => (sfilt == null || x.k === sfilt) && (!q || [x.s.name, x.s.vehicle, x.s.product, x.s.party, x.s.dest, x.s.code].join(' ').toLowerCase().includes(q)));
  $('#slist').innerHTML = rows.length ? `<div class="sgrid">${rows.map(({ s, c, k }) => `<a class="scard" href="#/shipment/${esc(s.id)}"><div class="sch"><h3>${esc(s.name || 'Untitled shipment')}</h3>${plate(s.vehicle)}</div>
<p class="dim" style="margin:0;font-size:14px">${esc(s.product || 'No product yet')} · ${f0(c.qty)} ${un(s)[1]}${s.dest ? ' · ' + esc(s.dest) : ''}</p>
<div class="segs" aria-hidden="true">${ST.map((t, i) => `<i class="${s.done[i] ? 'd' : i === k ? 'c' : ''}"></i>`).join('')}</div>
<div class="scf"><span>${k > 5 ? 'Settled' : 'At: ' + ST[k].en}</span>${c.profit != null && k > 4 ? `<b class="${c.profit < 0 ? 'neg' : 'pos'}">${c.profit < 0 ? 'Loss' : 'Profit'} ${rs(Math.abs(c.profit))}</b>` : `<b>Cost so far ${rs(c.cost)}</b>`}</div>
<small>${esc(s.code)} · saved ${esc(when(s.updated_at))}${s.updated_by ? ' by ' + esc(s.updated_by) : ''}</small></a>`).join('')}</div>`
    : `<div class="panel empty">${S.ships.length ? 'No shipments match.' : 'No shipments yet. Press <b>New shipment</b> to start a truck file.'}</div>`;
}
async function newShip(base) {
  const n = Math.max(100, ...S.ships.map(s => +(String(s.code).match(/\d+/) || [0])[0])) + 1, P0 = P();
  const s = Object.assign({ code: 'SH-' + n, name: '', vehicle: '', product: '', unit: 'Carton', party: '', dest: '', date: today(), done: [false, false, false, false, false, false], tab: 0, extra: [], pay: [], f: { kg: '10', comm: P0.comm || '5', usdRate: P0.usdRate || '', somRate: P0.somRate || '' } }, base || {});
  const r = await api.insert('taha_shipments', shipPatch(s));
  if (r.error) { toast('Could not create the shipment: ' + errMsg(r.error)); return; }
  touchLocal(); S.ships.unshift(shipFromRow(r.data)); location.hash = '#/shipment/' + r.data.id;
}
function viewShip(id) {
  const s = S.ships.find(x => x.id === id);
  if (!s) { view(`<div class="panel empty">This shipment was not found. <a href="#/shipments">Back to shipments</a></div>`); return; }
  S.ship = s;
  view(`<div class="ed-top"><div class="t"><a class="btn" href="#/shipments" aria-label="Back to shipments">←</a><span class="saved" id="saved">Saved to cloud · ${esc(when(s.updated_at))}</span></div></div>
<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><input id="sName" class="inl" data-d="name" aria-label="Shipment name" placeholder="Shipment name, for example: Kinnow, truck 4845" value="${esc(s.name)}" autocomplete="off" style="flex:1 1 260px;font:700 22px 'Libre Baskerville',Georgia,serif;color:var(--n);border-color:transparent;background:transparent;padding-left:0"><span id="sPlate"></span></div>
<p class="dim" id="sMeta" style="margin:2px 0 0"></p>
<nav class="steps" id="steps" aria-label="Shipment stages"></nav>
<div class="work" id="work"><section id="stage"></section><aside id="sum"></aside></div>
<div class="sfoot"><button type="button" class="btn" data-act="ship2inv">Create customer invoice</button><button type="button" class="btn" data-act="dupship">Duplicate as a new truck</button><button type="button" class="btn danger" data-act="delship">Delete shipment</button></div>`);
  renderSteps(s); renderStage(s); shipRefresh();
}
function renderSteps(s) {
  $('#steps').innerHTML = ST.map((t, i) => `<button type="button" class="step${s.done[i] ? ' ok' : ''}${i === s.tab ? ' on' : ''}" data-tab="${i}"${i === s.tab ? ' aria-current="step"' : ''}><i>${s.done[i] ? '✓' : i + 1}</i><span>${t.en}<small class="ur">${t.ur}</small></span></button>`).join('');
}
const fld = (s, [id, en, ur, cu]) => `<label class="fld"><span class="lab"><span>${esc(L(s, en))}</span><span class="ur">${esc(L(s, ur))}</span></span><span class="inp${badNum(s.f[id]) ? ' bad' : ''}"><input id="f-${id}" data-f="${id}" inputmode="decimal" autocomplete="off" value="${esc(s.f[id] ?? '')}"${id === 'saleCartons' && num(s.f.cartons) ? ` placeholder="${f0(num(s.f.cartons))}"` : ''}>${cu ? `<em>${esc(L(s, cu))}</em>` : ''}</span></label>`;
const dfl = (s, id, en, ur, type = 'text', list = '') => `<label class="fld"><span class="lab"><span>${en}</span><span class="ur">${ur}</span></span><span class="inp"><input id="d-${id}" data-d="${id}" type="${type}"${list ? ` list="${list}"` : ''} autocomplete="off" value="${esc(s[id])}"></span></label>`;
const exRow = x => `<div class="ex" data-x="${esc(x.id)}"><input data-xl value="${esc(x.label)}" placeholder="What was it for?" aria-label="Cost name" autocomplete="off"><input data-xa inputmode="decimal" value="${esc(x.amt)}" placeholder="Amount" aria-label="Amount" autocomplete="off" class="${badNum(x.amt) ? 'bad' : ''}"><select data-xc aria-label="Currency"><option${x.cur === 'PKR' ? ' selected' : ''}>PKR</option><option${x.cur === 'USD' ? ' selected' : ''}>USD</option></select><button type="button" class="xb" data-xdel aria-label="Remove this cost">×</button></div>`;
const payRow = p => `<div class="ex pay" data-pay="${esc(p.id)}"><input data-pd type="date" value="${esc(p.date)}" aria-label="Payment date"><input data-pa inputmode="decimal" value="${esc(p.amt)}" placeholder="Amount in rupees" aria-label="Amount in rupees" autocomplete="off" class="${badNum(p.amt) ? 'bad' : ''}"><input data-pn value="${esc(p.note)}" placeholder="Note, e.g. bank transfer" aria-label="Note" autocomplete="off"><button type="button" class="xb" data-pdel aria-label="Remove this payment">×</button></div>`;
function renderStage(s) {
  const i = s.tab, t = ST[i];
  $('#work').classList.toggle('isbill', i === 5);
  if (i === 5) { $('#stage').innerHTML = profitStage(s); shipRefresh(); return; }
  let h = `<div class="sth"><h2>${t.en}</h2><span class="ur">${t.ur}</span></div><p class="tip">${t.tip}</p>`;
  if (i === 0) h += `<div class="ssec"><h3 class="sm">Truck details <span class="ur">گاڑی کی تفصیل</span></h3><div class="flds">${dfl(s, 'vehicle', 'Vehicle number', 'گاڑی نمبر')}${dfl(s, 'product', 'Product', 'مال', 'text', 'prods')}<label class="fld"><span class="lab"><span>Packed in</span><span class="ur">پیکنگ</span></span><span class="inp"><select data-d="unit" aria-label="Packed in">${Object.keys(UN).map(k => `<option${k === s.unit ? ' selected' : ''}>${k}</option>`).join('')}</select></span></label>${dfl(s, 'party', 'Party, account of', 'جناب')}${dfl(s, 'dest', 'Destination', 'منزل')}${dfl(s, 'date', 'Loading date', 'تاریخ', 'date')}</div></div><h3 class="sm">Goods loaded <span class="ur">مال کی تفصیل</span></h3>`;
  h += `<div class="flds">${t.f.map(x => fld(s, x)).join('')}</div>`;
  if (i === 0) h += `<div class="slip"><div class="sl"><span>Loading slip</span><span class="ur">لوڈنگ پرچی</span></div><div class="eq"><div><small>Vehicle no.</small><b data-o="slipV"></b></div><i>·</i><div><small data-o="slipQl"></small><b data-o="slipQ"></b></div><i>×</i><div><small data-o="slipRl"></small><b data-o="slipR"></b></div><i>=</i><div><small>Goods total</small><b data-o="goods"></b></div></div></div>`;
  h += `<div class="outs">${OUT[i].map(([k, en, ur, big]) => `<div class="out${big ? ' big' : ''}"><span>${en}<span class="ur">${ur}</span></span><b data-o="${k}"></b></div>`).join('')}</div>`;
  if (i < 4) h += `<div class="exs"><h3 class="sm">Other costs at this stage <span class="ur">دیگر اخراجات</span></h3>${s.extra.filter(x => x.st === i).map(exRow).join('')}<button type="button" class="btn" data-add>+ Add a cost</button></div>`;
  h += `<div class="acts">${i > 0 ? `<button type="button" class="btn" data-go="${i - 1}">← ${ST[i - 1].en}</button>` : ''}<span class="sp"></span>${i === 0 ? '<button type="button" class="btn" data-pslip>Print loading slip</button>' : ''}${s.done[i] ? `<span class="ok">✓ Done</span><button type="button" class="btn" data-reopen>Reopen</button><button type="button" class="btn pri" data-go="${i + 1}">${ST[i + 1].en} →</button>` : `<button type="button" class="btn pri" data-done>${t.cta} →</button>`}</div>`;
  $('#stage').innerHTML = h;
}
function agentRows(s, c) {
  const f = s.f, u = un(s), p = P(), q = num(f.saleCartons) || c.qty, R = [], add = (en, ur, v, k = '') => R.push({ en, ur, v, k });
  add(`${f0(q)} ${u[1]} × ${f2(num(f.saleRate))} ${p.saleCurName || 'somoni'}`, `${u[2]} · فی ${u[2]} ریٹ ${p.saleCurUr || 'سمن'}`, f2(c.gross) + ' ' + (p.saleCur || 'SOM'));
  add(`Commission ${f2(num(f.comm))}%`, 'کمشن', '− ' + f2(c.comm));
  add('Balance', 'بقایا', f2(c.bal) + ' ' + (p.saleCur || 'SOM'), 'sub');
  add('Dollar rate', 'تبادلہ ریٹ ڈالر', '÷ ' + f2(c.sr));
  add('Total dollars', 'ٹوٹل ڈالر', usd(c.dollars), 'sub');
  BU.forEach(([k, en, ur]) => { if (num(f[k])) add(en, ur, '− ' + usd(num(f[k]))); });
  s.extra.forEach(x => { if (x.st >= 1 && x.st <= 3 && x.cur === 'USD' && num(x.amt)) add(x.label || 'Other cost', '', '− ' + usd(num(x.amt))); });
  add('Balance in dollars', 'بقایا ڈالر', usd(c.netU), 'sub');
  add('Pakistani rate', 'تبادلہ پاکستانی ریٹ', '× ' + f2(c.R));
  add('Total in rupees', 'ٹوٹل پاکستانی', rs(c.totalPk), 'sub');
  BP.forEach(([k, en, ur]) => { if (num(f[k])) add(en, ur, '− ' + rs(num(f[k]))); });
  s.extra.forEach(x => { if (x.st >= 1 && x.st <= 3 && x.cur === 'PKR' && num(x.amt)) add(x.label || 'Other cost', '', '− ' + rs(num(x.amt))); });
  add('Total', 'ٹوٹل', rs(c.net), 'tot');
  return R;
}
const docMeta = s => `<div class="bmeta">${s.party ? `<span>Account of <b>${esc(s.party)}</b></span>` : ''}<span>Vehicle no. <b>${esc(s.vehicle || '—')}</b></span><span>Product <b>${esc(s.product || '—')}</b></span>${s.dest ? `<span>To <b>${esc(s.dest)}</b></span>` : ''}<span>${esc(s.code)} · ${esc(fd(s.date || today()))}</span></div>`;
const rowsHtml = R => R.map(r => `<div class="br ${r.k}"><span class="bl"><span>${esc(r.en)}</span>${r.ur ? `<span class="ur">${esc(r.ur)}</span>` : ''}</span><b>${esc(r.v)}</b></div>`).join('');
const agentDoc = (s, c) => `<article class="sdoc"><img src="taha/header.jpg" alt=""><div class="bt"><b>Vehicle account</b><span class="ur">گاڑی حساب</span></div>${docMeta(s)}${rowsHtml(agentRows(s, c))}<p class="bf">Internal statement · Taha General Trading Corporation</p></article>`;
function slipDoc(s, c) {
  const u = un(s), R = [], add = (en, ur, v, k = '') => R.push({ en, ur, v, k });
  add('Vehicle number', 'گاڑی نمبر', s.vehicle || '—'); add('Number of ' + u[1], 'تعداد ' + u[2], f0(c.qty)); add('Weight per ' + u[0], 'وزن فی ' + u[2], (num(s.f.kg) || '—') + ' kg'); add('Purchase rate per ' + u[0], 'فی ' + u[2] + ' ریٹ', rs(num(s.f.rate)));
  const more = num(s.f.labour) || s.extra.some(x => x.st === 0 && num(x.amt));
  if (more) { add('Goods total', 'مال کی قیمت', rs(c.goods), 'sub'); if (num(s.f.labour)) add('Loading, packing and labour', 'لوڈنگ اور مزدوری', rs(num(s.f.labour))); s.extra.forEach(x => { if (x.st === 0 && num(x.amt)) add(x.label || 'Other cost', '', x.cur === 'USD' ? usd(num(x.amt)) : rs(num(x.amt))); }); add('Loading total', 'ٹوٹل', rs(c.load), 'tot'); }
  else add('Total', 'ٹوٹل', rs(c.goods), 'tot');
  return `<article class="sdoc"><img src="taha/header.jpg" alt=""><div class="bt"><b>Loading slip</b><span class="ur">لوڈنگ پرچی</span></div>${docMeta(s)}${rowsHtml(R)}<p class="bf" style="font-weight:600;color:#333">Amount in words: ${esc(T.words(c.load, 'PKR'))}</p><p class="bf">Taha General Trading Corporation</p></article>`;
}
function profitStage(s) {
  const c = calc(s), head = `<div class="sth"><h2>Profit and agent account</h2><span class="ur">حساب</span></div>`;
  if (!c.sold) { const miss = [!num(s.f.saleTotal) && 'the total sale', !c.sr && 'the dollar rate in sale currency', !c.R && 'the dollar rate in Transit'].filter(Boolean);
    return head + `<p class="tip">This fills in once the sale is entered. Still needed: ${miss.join(', ')}.</p><div class="acts"><button type="button" class="btn pri" data-go="${c.R ? 4 : 2}">Fill it in →</button></div>`; }
  const p = c.profit, ng = p < 0, cm = c.comm / c.sr * c.R;
  let pnl;
  if (p == null) pnl = `<h3>Profit on this truck</h3><p class="dim" style="margin-top:10px">Add the purchase rate in Loading to see the profit.</p><div class="acts" style="margin-top:12px"><button type="button" class="btn" data-go="0">Go to loading →</button></div>`;
  else { const bars = [['Agent commission', cm], ['Goods and loading', c.load], ['Pakistan side', c.pk], ['Transit freight', c.tr], ['Destination customs', c.cu], [ng ? 'Loss' : 'Profit', Math.abs(p), ng ? 'l' : 'p']];
    const mx = Math.max(c.gPk, ...bars.map(b => b[1])) || 1;
    pnl = `<h3>${ng ? 'Loss' : 'Profit'} on this truck</h3><p class="bnum ${ng ? 'neg' : 'pos'}">${rs(Math.abs(p))}</p><p class="dim">${pct(Math.abs(c.margin))} of the gross sale · ${rs(Math.abs(c.per))} per ${un(s)[0]}</p>
<div class="outs"><div class="out"><span>Agent bill total</span><b>${rs(c.net)}</b></div><div class="out"><span>Goods and loading cost</span><b>− ${rs(c.load)}</b></div><div class="out big"><span>${ng ? 'Loss' : 'Profit'}</span><b class="${ng ? 'neg' : 'pos'}">${rs(p)}</b></div></div>
<h4>Where the sale money went</h4><p class="dim" style="margin:0 0 10px">Gross sale, about ${rs(c.gPk)}</p>${bars.map(([l, v, k]) => `<div class="sbar ${k || ''}"><div><span>${l}</span><b>${rs(v)} · ${Math.round(v / (c.gPk || 1) * 100)}%</b></div><span class="tr"><span style="width:${(v / mx * 100).toFixed(1)}%"></span></span></div>`).join('')}`; }
  return head + `<p class="tip">Private to your team. The agent's vehicle account on the left, your profit on the right.</p>
<div class="billwrap">${agentDoc(s, c)}<section class="pnl panel">${pnl}</section></div>
<div class="exs"><h3 class="sm">Payments received from the agent <span class="ur">وصولی</span></h3>${s.pay.map(payRow).join('')}<button type="button" class="btn" data-addpay>+ Add a payment</button>
<div class="outs"><div class="out"><span>Received so far</span><b data-o="rcv"></b></div><div class="out big"><span>Still due from agent</span><b data-o="due"></b></div></div></div>
<div class="acts"><button type="button" class="btn" data-go="4">← Sale</button><span class="sp"></span><button type="button" class="btn" data-pbill>Print agent account</button>${s.done[5] ? `<span class="ok">✓ Settled</span><button type="button" class="btn" data-reopen>Reopen</button>` : `<button type="button" class="btn pri" data-settle>Mark shipment settled</button>`}</div>`;
}
function renderSum(s, c) {
  const rows = [['Goods and loading', c.load], ['Pakistan side', c.pk], ['Transit freight', c.tr], ['Destination customs', c.cu]], mx = Math.max(...rows.map(r => r[1]), 1);
  let h = `<h3>Cost so far</h3><p class="tot">${rs(c.cost)}</p>` + rows.map(([l, v]) => `<div class="sbar"><div><span>${l}</span><b>${rs(v)}</b></div><span class="tr"><span style="width:${(v / mx * 100).toFixed(1)}%"></span></span></div>`).join('');
  if (c.usdMissing) h += `<p class="warn">Dollar costs are not counted yet. Add the dollar rate in Transit.</p>`;
  h += `<div class="blk">` + (c.profit != null ? `<h3>${c.profit < 0 ? 'Loss' : 'Profit'} on this truck</h3><p class="tot ${c.profit < 0 ? 'neg' : 'pos'}">${rs(Math.abs(c.profit))}</p><p class="dim">Agent bill ${rs(c.net)} · ${pct(Math.abs(c.margin))} of the gross sale</p>` : c.sold ? `<h3>Agent bill total</h3><p class="tot">${rs(c.net)}</p><p class="dim">Add the purchase rate in Loading to see profit.</p>` : `<h3>Profit</h3><p class="dim">Shows up here once the sale is entered.</p>`) + `</div>`;
  $('#sum').innerHTML = h;
}
const shipOuts = (s, c) => ({ goods: rs(c.goods), load: rs(c.load), pk: rs(c.pk), trU: usd(c.trU), tr: c.R ? rs(c.tr) : 'Add the dollar rate', cuU: usd(c.cuU), cu: c.R ? rs(c.cu) : 'Add the dollar rate in Transit',
  slipV: s.vehicle || '—', slipQl: cap(un(s)[1]), slipQ: f0(c.qty), slipRl: `Rate per ${un(s)[0]}, ${num(s.f.kg) || '—'} kg`, slipR: 'Rs ' + f2(num(s.f.rate)),
  gross: f2(c.gross) + ' ' + (P().saleCur || 'SOM'), comm: '− ' + f2(c.comm) + ' ' + (P().saleCur || 'SOM'), bal: f2(c.bal) + ' ' + (P().saleCur || 'SOM'), dollars: usd(c.dollars), rev: c.R ? rs(c.rev) : 'Add the dollar rate in Transit',
  rcv: rs(c.rcv), due: c.due == null ? '—' : c.due <= 0.5 ? 'Fully paid' : rs(c.due) });
function shipRefresh() {
  const s = S.ship; if (!s || !$('#stage')) return; const c = calc(s), o = shipOuts(s, c);
  $$('[data-o]').forEach(e => { e.textContent = o[e.dataset.o] ?? ''; });
  const p = $('#sPlate'); if (p) p.innerHTML = plate(s.vehicle);
  const m = $('#sMeta'); if (m) m.textContent = [s.code, s.product, f0(c.qty) + ' ' + un(s)[1], s.dest, s.date && 'loaded ' + fd(s.date)].filter(Boolean).join(' · ');
  if (s.tab < 5) renderSum(s, c);
}
function shipTouched(s) { shipRefresh(); scheduleSave('ship', s); }
function onShipInput(el) {
  const s = S.ship; if (!s) return;
  if (el.dataset.f) {
    const k = el.dataset.f, q = () => num(s.f.saleCartons) || num(s.f.cartons), put = x => { const i = $('#f-' + x); if (i) i.value = s.f[x]; };
    s.f[k] = el.value; el.closest('.inp').classList.toggle('bad', badNum(el.value));
    if (k === 'saleRate') { s.f.saleTotal = el.value !== '' && q() ? String(+(q() * num(el.value)).toFixed(2)) : ''; put('saleTotal'); }
    else if (k === 'saleTotal') { s.f.saleRate = el.value !== '' && q() ? String(+(num(el.value) / q()).toFixed(2)) : ''; put('saleRate'); }
    else if (k === 'saleCartons' && s.f.saleRate) { s.f.saleTotal = String(+(q() * num(s.f.saleRate)).toFixed(2)); put('saleTotal'); }
  } else if (el.dataset.d) s[el.dataset.d] = el.value;
  else {
    const r = el.closest('[data-x]'), pr = el.closest('[data-pay]');
    if (r) { const x = s.extra.find(y => y.id === r.dataset.x); if (!x) return; if ('xl' in el.dataset) x.label = el.value; else if ('xa' in el.dataset) { x.amt = el.value; el.classList.toggle('bad', badNum(el.value)); } else if ('xc' in el.dataset) x.cur = el.value; else return; }
    else if (pr) { const p = s.pay.find(y => y.id === pr.dataset.pay); if (!p) return; if ('pd' in el.dataset) p.date = el.value; else if ('pa' in el.dataset) { p.amt = el.value; el.classList.toggle('bad', badNum(el.value)); } else if ('pn' in el.dataset) p.note = el.value; else return; }
    else return;
  }
  shipTouched(s);
  if (el.dataset.d === 'unit') renderStage(s), shipRefresh();
}
function shipClick(b) {
  const s = S.ship; if (!s) return; const d = b.dataset;
  const redraw = () => { renderSteps(s); renderStage(s); shipRefresh(); };
  const toTop = () => { const y = $('#steps').getBoundingClientRect().top; if (y < 70) window.scrollBy(0, y - 80); };
  if (d.tab != null || d.go != null) { s.tab = +(d.tab ?? d.go); scheduleSave('ship', s); redraw(); toTop(); return; }
  if ('done' in d) { const i = s.tab; s.done[i] = true; if (i < 5) s.tab = i + 1; shipTouched(s); redraw(); toTop(); toast(ST[i].en + ' marked done'); return; }
  if ('reopen' in d) { s.done[s.tab] = false; shipTouched(s); redraw(); return; }
  if ('settle' in d) { s.done = s.done.map(() => true); shipTouched(s); redraw(); toast('Shipment settled'); return; }
  if ('add' in d) { const x = { id: uid(), st: s.tab, label: '', amt: '', cur: s.tab >= 2 ? 'USD' : 'PKR' }; s.extra.push(x); shipTouched(s); renderStage(s); shipRefresh(); const el = $(`[data-x="${x.id}"] input`); if (el) el.focus(); return; }
  if ('xdel' in d) { const r = b.closest('[data-x]'); s.extra = s.extra.filter(y => y.id !== r.dataset.x); shipTouched(s); renderStage(s); shipRefresh(); return; }
  if ('addpay' in d) { const p = { id: uid(), date: today(), amt: '', note: '' }; s.pay.push(p); shipTouched(s); renderStage(s); const el = $(`[data-pay="${p.id}"] [data-pa]`); if (el) el.focus(); return; }
  if ('pdel' in d) { const r = b.closest('[data-pay]'); s.pay = s.pay.filter(y => y.id !== r.dataset.pay); shipTouched(s); renderStage(s); return; }
  if ('pbill' in d) { $('#printArea').innerHTML = agentDoc(s, calc(s)); setTimeout(() => window.print(), 80); return; }
  if ('pslip' in d) { $('#printArea').innerHTML = slipDoc(s, calc(s)); setTimeout(() => window.print(), 80); }
}

/* ---------- reports ---------- */
function viewReports() {
  const months = [...new Set([...S.inv.map(i => (i.inv_date || '').slice(0, 7)), ...S.ships.map(s => (s.date || '').slice(0, 7))].filter(x => /^\d{4}-\d{2}$/.test(x)))].sort().reverse();
  view(`<div class="ph"><div><h1>Reports</h1><p class="dim">Invoices and shipment profit by month.</p></div><div class="row"><select id="rMonth" class="inl" aria-label="Month" style="width:auto"><option value="">All months</option>${months.map(m => { const [y, mo] = m.split('-').map(Number); return `<option value="${m}">${new Date(y, mo - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</option>`; }).join('')}</select><button type="button" class="btn" data-act="csvinv">Invoices to Excel</button><button type="button" class="btn" data-act="csvship">Shipments to Excel</button></div></div><div id="rbody"></div>`);
  $('#rMonth').addEventListener('change', reportBody); reportBody();
}
function reportBody() {
  const m = $('#rMonth').value, inv = S.inv.filter(i => i.status !== 'cancelled' && i.status !== 'draft' && (!m || (i.inv_date || '').startsWith(m)));
  const ships = S.ships.filter(s => !m || (s.date || '').startsWith(m)).map(s => ({ s, c: calc(s), k: stageOf(s) }));
  const a = curLine(byCur(inv, i => invT(i).total)), r = curLine(byCur(inv, i => invT(i).rec)), o = curLine(byCur(inv, i => Math.max(0, invBal(i))));
  const prof = ships.reduce((t, x) => t + (x.c.profit || 0), 0);
  const allInv = S.inv.filter(i => !m || (i.inv_date || '').startsWith(m)).sort((x, y) => (y.inv_date || '').localeCompare(x.inv_date || ''));
  $('#rbody').innerHTML = `<div class="kpis"><div class="kpi"><span>Invoiced</span><b>${a.big}</b><small>${a.small || inv.length + ' issued or paid'}</small></div><div class="kpi"><span>Received</span><b>${r.big}</b><small>${r.small || '&nbsp;'}</small></div><div class="kpi"><span>Still due</span><b>${o.big}</b><small>${o.small || '&nbsp;'}</small></div><div class="kpi"><span>Shipment profit</span><b class="${prof < 0 ? 'neg' : ''}">${lakh(prof)}</b><small>${ships.filter(x => x.c.profit != null).length} of ${ships.length} trucks sold</small></div></div>
<div class="panel" style="margin-bottom:16px"><h3>Invoices</h3><div class="scroll">${allInv.length ? `<table class="rt"><thead><tr><th>Invoice no.</th><th>Date</th><th>Customer</th><th>Vehicle</th><th>Status</th><th class="n">Total</th><th class="n">Received</th><th class="n">Balance</th></tr></thead><tbody>${allInv.map(i => { const t = invT(i); return `<tr><td><a href="#/invoice/${esc(i.id)}">${esc(i.number)}</a></td><td>${esc(fd(i.inv_date))}</td><td>${esc(i.data.customer.name || '')}</td><td>${esc(i.data.ship.vehicle || '')}</td><td>${chip(i)}</td><td class="n">${money(t.total, i.currency)}</td><td class="n">${money(t.rec, i.currency)}</td><td class="n">${i.status === 'cancelled' ? '—' : money(Math.max(0, t.bal), i.currency)}</td></tr>`; }).join('')}</tbody></table>` : '<p class="empty">No invoices in this period.</p>'}</div></div>
<div class="panel"><h3>Shipments</h3><div class="scroll">${ships.length ? `<table class="rt"><thead><tr><th>Code</th><th>Loading date</th><th>Shipment</th><th>Vehicle</th><th>Stage</th><th class="n">Total cost</th><th class="n">Agent bill</th><th class="n">Profit</th></tr></thead><tbody>${ships.map(({ s, c, k }) => `<tr><td><a href="#/shipment/${esc(s.id)}">${esc(s.code)}</a></td><td>${esc(fd(s.date))}</td><td>${esc(s.name || 'Untitled')}</td><td>${esc(s.vehicle || '')}</td><td>${stageName(k)}</td><td class="n">${f0(c.cost)}</td><td class="n">${c.sold ? f0(c.net) : '—'}</td><td class="n ${c.profit < 0 ? 'neg' : c.profit > 0 ? 'pos' : ''}">${c.profit == null ? '—' : f0(c.profit)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="5">Total, ${ships.length} shipment${ships.length === 1 ? '' : 's'} (rupees)</td><td class="n">${f0(ships.reduce((t, x) => t + x.c.cost, 0))}</td><td class="n">${f0(ships.reduce((t, x) => t + (x.c.sold ? x.c.net : 0), 0))}</td><td class="n">${f0(prof)}</td></tr></tfoot></table>` : '<p class="empty">No shipments in this period.</p>'}</div></div>`;
}
const csvQ = v => { v = String(v ?? ''); if (/^[=+@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const csv = rows => '\ufeff' + rows.map(r => r.map(csvQ).join(',')).join('\r\n');
function csvInvoices() {
  const H = ['Invoice no.', 'Date', 'Due date', 'Status', 'Customer', 'Firm', 'Phone', 'Vehicle', 'Product', 'From', 'To', 'Currency', 'Subtotal', 'Charges', 'Deductions', 'Total', 'Received', 'Balance', 'Private note'];
  download(`taha-invoices-${today()}.csv`, csv([H, ...S.inv.map(i => { const t = invT(i), d = i.data; return [i.number, i.inv_date, d.due, ST_LABEL[i.status], d.customer.name, d.customer.firm, d.customer.phone, d.ship.vehicle, d.ship.product, d.ship.from, d.ship.to, i.currency, t.sub, t.add, t.less, t.total, t.rec, t.bal, i.internal_note]; })]), 'text/csv;charset=utf-8');
}
function csvShips() {
  const H = ['Code', 'Loading date', 'Shipment', 'Vehicle', 'Party', 'Product', 'Quantity', 'Unit', 'Destination', 'Stage', 'Goods value (PKR)', 'Loading total (PKR)', 'Pakistan side (PKR)', 'Transit (PKR)', 'Destination customs (PKR)', 'Total cost (PKR)', 'Gross sale', 'Total dollars', 'Agent bill (PKR)', 'Profit (PKR)', 'Received from agent (PKR)', 'Due from agent (PKR)'];
  const r = Math.round;
  download(`taha-shipments-${today()}.csv`, csv([H, ...S.ships.map(s => { const c = calc(s); return [s.code, s.date, s.name, s.vehicle, s.party, s.product, c.qty, s.unit, s.dest, stageName(stageOf(s)), r(c.goods), r(c.load), r(c.pk), r(c.tr), r(c.cu), r(c.cost), c.gross || '', c.dollars || '', c.sold ? r(c.net) : '', c.profit == null ? '' : r(c.profit), r(c.rcv), c.due == null ? '' : r(c.due)]; })]), 'text/csv;charset=utf-8');
}

/* ---------- settings, team, backups ---------- */
const sf = (grp, k, label, mode = '') => `<label class="f"><span>${label}</span><input data-s="${grp}.${k}" value="${esc((S.settings[grp] || {})[k] ?? '')}"${mode ? ` inputmode="${mode}"` : ''} autocomplete="off"></label>`;
function viewSettings() {
  const owner = S.me.role === 'owner', p = P();
  const curOpts = [...new Set([...Object.keys(T.CUR), p.currency || 'PKR'])].map(c => `<option${c === (p.currency || 'PKR') ? ' selected' : ''}>${esc(c)}</option>`).join('');
  view(`<div class="ph"><div><h1>Settings</h1><p class="dim">Company details print on every invoice. Changes save automatically.</p></div><span class="saved" id="ssaved"></span></div>
<section class="sec"><h3>Company details</h3><div class="grid">${sf('company', 'name', 'Company name')}${sf('company', 'tagline', 'Tagline')}${sf('company', 'phone', 'Phone or WhatsApp')}${sf('company', 'email', 'Email')}${sf('company', 'website', 'Website')}${sf('company', 'ntn', 'NTN')}</div><div style="margin-top:12px">${sf('company', 'address', 'Address')}</div></section>
<section class="sec"><h3>Bank details for invoices</h3><div class="grid">${sf('company', 'bank_title', 'Account title')}${sf('company', 'bank_name', 'Bank name')}${sf('company', 'bank_account', 'Account number')}${sf('company', 'bank_iban', 'IBAN')}</div></section>
<section class="sec"><h3>Invoice defaults</h3><div class="grid">${sf('prefs', 'prefix', 'Invoice number prefix')}<label class="f"><span>Default currency</span><select data-s="prefs.currency">${curOpts}</select></label></div><label class="f" style="margin-top:12px"><span>Default terms for new invoices</span><textarea data-s="company.terms" rows="2">${esc(C().terms)}</textarea></label></section>
<section class="sec"><h3>Shipment costing defaults</h3><div class="grid">${sf('prefs', 'usdRate', 'Dollar rate, rupees for $1', 'decimal')}${sf('prefs', 'somRate', 'Dollar rate, sale currency for $1', 'decimal')}${sf('prefs', 'comm', 'Agent commission %', 'decimal')}${sf('prefs', 'saleCur', 'Sale currency code')}${sf('prefs', 'saleCurName', 'Sale currency name')}${sf('prefs', 'saleCurUr', 'Sale currency in Urdu')}</div></section>
<section class="sec"><h3>Team</h3><p class="dim" style="margin:-4px 0 12px">${owner ? 'Invite people by email. Each person creates their own password and enters the code you send them.' : 'Only an owner can invite or remove people.'}</p><div class="team" id="team"><p class="dim">Loading…</p></div>
${owner ? `<form id="invForm" class="grid" style="margin-top:14px;align-items:end"><label class="f"><span>Email to invite</span><input type="email" id="invEmail" required autocomplete="off"></label><label class="f"><span>Role</span><select id="invRole"><option value="staff">Staff</option><option value="owner">Owner (can manage team and backups)</option></select></label><button class="btn pri" type="submit">Invite</button></form>` : ''}</section>
${owner ? `<section class="sec"><h3>Backups</h3><p class="dim" style="margin:-4px 0 10px">A copy of everything is saved in the cloud automatically every night at 2:30 am, and the last 45 copies are kept. You can make one now, or download a copy to keep on your computer.</p><div class="acts" style="margin-top:0"><button type="button" class="btn pri" data-act="bknow">Back up now</button><button type="button" class="btn" data-act="bkdl">Download all data</button></div><div id="bks" style="margin-top:12px"></div></section>` : ''}`);
  if (owner) $('#invForm').addEventListener('submit', invite);
  loadTeam(); if (owner) loadBackups();
}
let setT = null;
function onSettingInput(el) {
  const [grp, k] = el.dataset.s.split('.'); S.settings[grp] = S.settings[grp] || {}; S.settings[grp][k] = el.value;
  const sv = $('#ssaved'); if (sv) { sv.className = 'saved ing'; sv.textContent = 'Saving…'; }
  pending.add('settings'); clearTimeout(setT);
  setT = setTimeout(async () => {
    const r = await api.saveSettings({ company: S.settings.company, prefs: S.settings.prefs });
    pending.delete('settings'); const v = $('#ssaved');
    if (v) { v.className = 'saved' + (r.error ? ' bad' : ''); v.textContent = r.error ? 'Not saved: ' + errMsg(r.error) : 'Saved to cloud'; }
  }, 700);
}
const fmtCode = c => (c || '').replace(/(.{4})(?=.)/g, '$1-');
async function loadTeam() {
  const r = await api.members(), el = $('#team'); if (!el) return;
  if (r.error) { el.innerHTML = `<p class="neg">${esc(errMsg(r.error))}</p>`; return; }
  const owner = S.me.role === 'owner';
  el.innerHTML = (r.data || []).map(m => `<div class="mem"><div><b>${esc(m.email)}</b><small>${m.user_id ? 'Joined ' + esc(when(m.joined_at)) : 'Invited, not joined yet' + (owner && m.invite_code ? ' · code ' + esc(fmtCode(m.invite_code)) : '')}</small></div><span class="chip ${m.role === 'owner' ? 'issued' : ''}">${m.role === 'owner' ? 'Owner' : 'Staff'}</span>${owner && m.email !== S.me.email ? `<span>${!m.user_id && m.invite_code ? `<button type="button" class="btn" data-act="reinvite" data-email="${esc(m.email)}" data-code="${esc(m.invite_code)}">Send code</button> ` : ''}<button type="button" class="btn danger" data-act="rmmem" data-email="${esc(m.email)}">Remove</button></span>` : '<span></span>'}</div>`).join('');
}
function inviteMsg(email, code) {
  return `Assalam o Alaikum,\nYou have been added to the ${C().name || 'Taha General Trading Corporation'} office system.\n\n1. Open ${location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '')}app.html\n2. Tap "Create your account" and sign up with this email: ${email}\n3. After signing in, enter this invite code: ${fmtCode(code)}`;
}
function showInvite(email, code) {
  const msg = inviteMsg(email, code);
  dialog('Invite ready', `<p class="dim">Send this message to <b>${esc(email)}</b>. The code only works for that email address.</p><div class="invmsg">${esc(msg)}</div>`,
    [{ label: 'Copy message', fn: () => { copyText(msg, 'Invite copied'); return false; } }, { label: 'Send on WhatsApp', cls: 'wa', fn: () => { window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener'); return false; } }, { label: 'Done', cls: 'pri' }]);
}
async function invite(e) {
  e.preventDefault(); const em = $('#invEmail').value.trim().toLowerCase(), role = $('#invRole').value;
  const r = await api.rpc('taha_invite', { p_email: em, p_role: role });
  if (r.error) { toast(errMsg(r.error)); return; }
  $('#invEmail').value = ''; loadTeam();
  if (r.data) showInvite(em, r.data); else toast('Role updated');
}
async function loadBackups() {
  const r = await api.backups(), el = $('#bks'); if (!el) return;
  if (r.error) { el.innerHTML = `<p class="neg">${esc(errMsg(r.error))}</p>`; return; }
  el.innerHTML = (r.data || []).length ? `<div class="scroll"><table class="rt" style="min-width:520px"><thead><tr><th>Taken</th><th>Type</th><th class="n">Invoices</th><th class="n">Shipments</th><th></th></tr></thead><tbody>${r.data.map(b => `<tr><td>${esc(new Date(b.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }))}</td><td>${b.kind === 'manual' ? 'Made by hand' : 'Nightly'}</td><td class="n">${esc((b.counts || {}).invoices ?? '')}</td><td class="n">${esc((b.counts || {}).shipments ?? '')}</td><td class="n"><button type="button" class="btn" data-act="bkget" data-id="${esc(b.id)}">Download</button></td></tr>`).join('')}</tbody></table></div>`
    : '<p class="dim">No cloud copies yet. The first nightly copy is made tonight, or press Back up now.</p>';
}

/* ---------- events ---------- */
document.addEventListener('input', e => {
  const el = e.target; if (!S.me || el.tagName === 'SELECT' || el.type === 'checkbox') return;
  if (el.dataset.s) onSettingInput(el);
  else if (S.view === 'invoice' && el.dataset.k) onInvInput(el);
  else if (S.view === 'shipment' && el.closest('#view')) onShipInput(el);
});
document.addEventListener('change', e => {
  const el = e.target; if (!S.me || (el.tagName !== 'SELECT' && el.type !== 'checkbox')) return;
  if (el.dataset.s) onSettingInput(el);
  else if (S.view === 'invoice' && el.dataset.k) { if (el.dataset.k === 'currency' || el.dataset.k === 'status') { setPath(S.cur, el.dataset.k, el.value); invRefresh(); scheduleSave('inv', S.cur); } else onInvInput(el); }
  else if (S.view === 'shipment' && el.closest('#view')) onShipInput(el);
});
document.addEventListener('click', async e => {
  if (!S.me) return;
  const share = e.target.closest('[data-share]'); if (share && S.cur) markIssued(S.cur);
  const mt = e.target.closest('[data-mt]');
  if (mt) { mtab = mt.dataset.mt; const ed = $('#ed'); if (ed) ed.className = 'ed m-' + mtab; $$('[data-mt]').forEach(b => b.classList.toggle('on', b === mt)); prevFit(); return; }
  const pf = e.target.closest('[data-if]'); if (pf) { ifilt = pf.dataset.if; invList(); return; }
  const ps = e.target.closest('[data-sf]'); if (ps) { sfilt = ps.dataset.sf === 'all' ? null : +ps.dataset.sf; shipList(); return; }
  const a = e.target.closest('[data-act]');
  if (!a) { const b = e.target.closest('#view button'); if (b && S.view === 'shipment') shipClick(b); return; }
  const act = a.dataset.act, i = S.cur, s = S.ship;
  if (act === 'newinv') { const t0 = a.textContent; a.disabled = true; a.textContent = 'Creating…'; await newInvoice(); a.disabled = false; a.textContent = t0; }
  else if (act === 'newship') { const t0 = a.textContent; a.disabled = true; a.textContent = 'Creating…'; await newShip(); a.disabled = false; a.textContent = t0; }
  else if (act === 'additem' && i) { i.data.items.push({ d: '', q: '', u: (i.data.items[i.data.items.length - 1] || {}).u || '', r: '' }); renderItems(); invRefresh(); scheduleSave('inv', i); const ds = $$('.it .i-d'); if (ds.length) ds[ds.length - 1].focus(); }
  else if (act === 'delitem' && i) { i.data.items.splice(+a.dataset.n, 1); renderItems(); invRefresh(); scheduleSave('inv', i); }
  else if (act === 'addadj' && i) { i.data.adj.push({ l: '', t: '+', a: '' }); renderAdj(); invRefresh(); scheduleSave('inv', i); const ls = $$('.aj .a-l'); if (ls.length) ls[ls.length - 1].focus(); }
  else if (act === 'deladj' && i) { i.data.adj.splice(+a.dataset.n, 1); renderAdj(); invRefresh(); scheduleSave('inv', i); }
  else if (act === 'copylink' && i) { markIssued(i); copyText(pubLink(i), 'Invoice link copied'); }
  else if (act === 'dupinv' && i) { a.disabled = true; await newInvoice({ currency: i.currency, shipment_id: i.shipment_id, data: Object.assign(clone(i.data), { received: '', due: '' }) }); toast('Copy made as a new draft'); }
  else if (act === 'delinv' && i) confirmD('Delete this invoice?', `${i.number} will be removed. Anyone with its link will no longer be able to open it.`, 'Delete', async () => {
    const keep = clone(i); const r = await api.remove('taha_invoices', i.id); if (r.error) { toast(errMsg(r.error)); return false; }
    touchLocal(); pending.delete('inv:' + i.id); clearTimeout(timers[i.id]); S.inv = S.inv.filter(x => x.id !== i.id); location.hash = '#/invoices';
    toast('Invoice deleted', 'Undo', async () => { delete keep.updated_at; delete keep.updated_by; const u = await api.insert('taha_invoices', keep); if (u.error) toast(errMsg(u.error)); else { touchLocal(); S.inv.unshift(normInv(u.data)); location.hash = '#/invoice/' + u.data.id; } });
  }, 'danger');
  else if (act === 'ship2inv' && s) { const c = calc(s); a.disabled = true;
    await newInvoice({ shipment_id: s.id, data: { customer: { name: s.party || '', firm: '', phone: '', address: '', ntn: '' }, ship: { vehicle: s.vehicle || '', product: s.product || '', from: '', to: s.dest || '', date: s.date || '' }, items: [{ d: (s.product || 'Goods') + (num(s.f.kg) ? `, ${num(s.f.kg)} kg per ${un(s)[0]}` : ''), q: c.qty ? String(c.qty) : '', u: cap(un(s)[0]), r: '' }] } }); }
  else if (act === 'dupship' && s) { a.disabled = true; const f = {}; ['kg', 'rate', 'usdRate', 'comm', 'somRate'].forEach(k => { f[k] = s.f[k] ?? ''; }); await newShip({ name: (s.name || 'Shipment') + ', next truck', product: s.product, unit: s.unit, party: s.party, dest: s.dest, f }); toast('New truck file made from this one'); }
  else if (act === 'delship' && s) confirmD('Delete this shipment?', `${s.code} "${s.name || 'Untitled shipment'}" and all its figures will be removed. Invoices made from it stay.`, 'Delete', async () => {
    const r = await api.remove('taha_shipments', s.id); if (r.error) { toast(errMsg(r.error)); return false; }
    touchLocal(); pending.delete('ship:' + s.id); clearTimeout(timers[s.id]); S.ships = S.ships.filter(x => x.id !== s.id); location.hash = '#/shipments'; toast('Shipment deleted');
  }, 'danger');
  else if (act === 'csvinv') S.inv.length ? csvInvoices() : toast('No invoices to export yet');
  else if (act === 'csvship') S.ships.length ? csvShips() : toast('No shipments to export yet');
  else if (act === 'rmmem') { const em = a.dataset.email; confirmD('Remove this person?', `${em} will lose access straight away.`, 'Remove', async () => { const r = await api.removeMember(em); if (r.error) { toast(errMsg(r.error)); return false; } loadTeam(); toast('Removed'); }, 'danger'); }
  else if (act === 'reinvite') showInvite(a.dataset.email, a.dataset.code);
  else if (act === 'bknow') { a.disabled = true; const r = await api.rpc('taha_backup_now'); a.disabled = false; if (r.error) toast(errMsg(r.error)); else { toast('Cloud backup made'); loadBackups(); } }
  else if (act === 'bkdl') download(`taha-backup-${today()}.json`, JSON.stringify({ exported_at: new Date().toISOString(), settings: S.settings, invoices: S.inv, shipments: S.ships }, null, 1), 'application/json');
  else if (act === 'bkget') { const r = await api.backup(+a.dataset.id); if (r.error) toast(errMsg(r.error)); else download(`taha-cloud-backup-${a.dataset.id}.json`, JSON.stringify(r.data.snapshot, null, 1), 'application/json'); }
});

/* ---------- start ---------- */
(async function boot() {
  try {
    api.onAuth(ev => { if (ev === 'PASSWORD_RECOVERY') { recovery = true; showAuth('newpass'); } else if (ev === 'SIGNED_OUT') showAuth('in'); });
    const s = await api.session();
    if (!s) { showAuth('in'); return; }
    await enter();
  } catch (e) { showAuth('in'); toast('Could not reach the server. Check the internet connection.'); }
})();
})();
