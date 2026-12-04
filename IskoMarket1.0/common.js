// Shared by every page: helpers, icons, top bar, login check
const $ = id => document.getElementById(id);
const D = () => DB.get();
const S = d => DB.save(d);

let ME = null;               // filled in by boot() from the server
const me = () => ME;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

const nm = id => (D().users.find(u => u.id == id) || {}).name || 'Deleted user';

const avg = id => {
  const r = D().reviews.filter(x => x.to == id && !x.hidden);
  return r.length ? { n: r.length, v: r.reduce((a, x) => a + x.rating, 0) / r.length } : null;
};

const stars = v => {
  const f = Math.round(v);
  return `<span class="stars" aria-label="${v.toFixed(1)} out of 5">${'★'.repeat(f)}<span class="off">${'★'.repeat(5 - f)}</span></span>`;
};

const rate = id => {
  const a = avg(id);
  return a ? `${stars(a.v)} <small class="mut">${a.v.toFixed(1)} (${a.n})</small>` : '<small class="mut">No reviews yet</small>';
};

// avatar: profile photo if the user has one, otherwise their first initial
// Round profile picture, or the first initial if there is no photo.
// `u` is an object with { name, avatar_path }.
const avatar = (u, cls = '') => u && u.avatar_path
  ? `<img class="av ${cls}" src="/avatars/${esc(u.avatar_path)}" alt="${esc(u.name)}">`
  : `<span class="av ${cls}">${esc(u && u.name ? u.name[0] : '?')}</span>`;

// Old pages still call av(id). It only knows the logged-in user for now.
const av = (id, cls = '') => avatar(ME && ME.id == id ? ME : null, cls);

const plink = id => `<a class="owner" href="profile.html?u=${id}">${esc(nm(id))}</a>`;
const peso = s => /^\d+(\.\d+)?$/.test(String(s).trim()) ? '₱' + Number(s).toLocaleString() : esc(s);
const ttl = id => (D().posts.find(p => p.id == id) || {}).title || '(deleted)';
const fmt = ts => new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const P = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  tag: '<path d="M20 12l-8 8-9-9V3h8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 013-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 01-3 3H3"/>',
  pin: '<path d="M12 22s7-6 7-12a7 7 0 10-14 0c0 6 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  chat: '<path d="M21 15a2 2 0 01-2 2H8l-5 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>',
  store: '<path d="M3 9l2-5h14l2 5"/><path d="M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0"/><path d="M5 12v8h14v-8"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M16 4.5a3.5 3.5 0 010 7"/><path d="M18 15c3 .5 4 2.5 4 6"/>',
  star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  out: '<path d="M9 21H5V3h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  food: '<path d="M5 3v8a3 3 0 003 3v7"/><path d="M9 3v8"/><path d="M19 3c-2 2-3 5-3 8h3v10"/>',
  book: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 21V5"/>',
  shirt: '<path d="M8 3L3 6l2 4 3-1v12h8V9l3 1 2-4-5-3a4 4 0 01-8 0z"/>',
  sparkle: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
  box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18"/><path d="M6.2 6.2A13 13 0 003 12s3.5 7 9 7a9 9 0 004-1M10.6 6.1A9 9 0 0121 12a13 13 0 01-3 3.8"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/>',
  mail: '<path d="M3 5h18v14H3z"/><path d="M3 6l9 7 9-7"/>',
  send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  file: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/>',
  thumb: '<path d="M7 11v9H3v-9z"/><path d="M7 11l4-8c2 0 3 1 3 3v3h5a2 2 0 012 2.3l-1.3 7A2 2 0 0117.7 20H7"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  bell: '<path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21a2 2 0 004 0"/>',
  image: '<path d="M3 5h18v14H3z"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>'
};

const ic = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[n]}</svg>`;
const CAT = { Food: 'food', Crafts: 'sparkle', Books: 'book', Merch: 'shirt', Other: 'box' };
const TL = { barter: 'Barter', sell: 'For sale', project: 'Class project' };

const BI = {
  Delete: 'trash',
  Approve: 'check',
  Accept: 'check',
  Mark: 'check',
  Reactivate: 'check',
  Take: 'check',
  Reject: 'x',
  Cancel: 'x',
  Dismiss: 'x',
  Message: 'chat',
  Report: 'flag',
  Rate: 'star',
  Set: 'pin',
  Send: 'repeat',
  Hide: 'eyeoff',
  Unhide: 'eye',
  Suspend: 'ban',
  View: 'file',
  Save: 'bookmark',
  Saved: 'bookmark',
  Edit: 'edit',
  Sold: 'check',
  Change: 'image',
  Remove: 'trash',
  More: 'more'
};

const btn = (label, fn) => `<button onclick="${fn}">${BI[label.split(' ')[0]] ? ic(BI[label.split(' ')[0]], 14) : ''}${label}</button>`;
const bd = s => `<span class="bdg ${s}">${s}</span>`;
const emp = (i, t) => `<div class="empty">${ic(i, 40)}<p>${t}</p></div>`;
const stat = (i, n, l) => `<div class="stat">${ic(i, 26)}<div><b>${n}</b><span>${l}</span></div></div>`;

const tbl = (h, rows) => rows.length
  ? `<div class="tw"><table><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`
  : emp('inbox', 'Nothing here yet.');

const thumb = (p, cls = 'thumb') => p.photo
  ? `<img class="${cls}" src="${p.photo}" alt="${esc(p.title)}">`
  : `<div class="${cls} nophoto c-${p.cat || 'Other'}">${ic(CAT[p.cat] || 'box', 44)}</div>`;

const pm = (d, from, to, text) => d.messages.push({ id: DB.nid(d), from, to, text, ts: Date.now(), read: false });

function toast(t) {
  const el = $('toast');
  el.textContent = t;
  el.classList.add('on');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => el.classList.remove('on'), 2600);
}

function setMsg(id, t, ok) {
  $(id).textContent = t;
  $(id).classList.toggle('ok', !!ok);
}

function upd(fn) {
  const d = D();
  fn(d);
  S(d);
  render(); // each page defines render()
}

// inline forms (open inside the page, no browser pop-ups)
function inl(cid, k, html) {
  const el = $('inl-' + cid);
  if (el.dataset.k === k) {
    el.innerHTML = '';
    el.dataset.k = '';
    return;
  }
  el.dataset.k = k;
  el.innerHTML = html;
  const f = el.querySelector('input,select');
  if (f) f.focus();
}

function closeInl(b) {
  const el = b.closest('.inl');
  el.innerHTML = '';
  el.dataset.k = '';
}

const fm = (call, inputs, label) => `<form class="inlf" onsubmit="${call}">${inputs}<button class="btn sm">${label}</button><button type="button" class="ghost" onclick="closeInl(this)">Cancel</button></form>`;
const val = e => {
  e.preventDefault();
  return e.target.elements.v.value.trim();
};

// shrink a photo so it fits in browser storage
function shrink(file, max = 800) {
  return new Promise((ok, no) => {
    const fr = new FileReader();
    fr.onerror = no;
    fr.onload = () => {
      const im = new Image();
      im.onerror = no;
      im.onload = () => {
        const r = Math.min(1, max / Math.max(im.width, im.height));
        const c = document.createElement('canvas');
        c.width = im.width * r;
        c.height = im.height * r;
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        ok(c.toDataURL('image/jpeg', .75));
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

async function logout() {
  await fetch('/api/logout', { method: 'POST' });
  location.href = 'login.html';
}

let ACTIVE = '';

// Number of unread messages (the dot on Inbox in the top menu)
let UNREAD = 0;   // unread messages
let NOTIFS = 0;   // unread notifications
async function loadUnread() {
  if (!ME || ME.role === 'admin') { UNREAD = 0; NOTIFS = 0; return; }
  try {
    const r = await api('/api/unread');
    UNREAD = r.n;
    NOTIFS = r.notifs;
  } catch (e) { UNREAD = 0; NOTIFS = 0; }
}

function drawNav() {
  const u = me();
  if (!u) {
    $('nav').innerHTML = '';
    return;
  }
  const n = UNREAD;
  const items = u.role === 'admin'
    ? [['admin.html', 'Admin', 'shield'], ['showcase.html', 'Showcase', 'store'], ['offers.html', 'Offers', 'repeat']]
    : [['index.html', 'Home', 'home'], ['showcase.html', 'Showcase', 'store'], ['offers.html', 'Offers', 'repeat'],
       ['inbox.html', 'Inbox', 'mail'], ['notifications.html', 'Notifications', 'bell'], ['profile.html', 'My profile', 'users']];
  $('nav').innerHTML = items.map(([h, l, i]) => `<a href="${h}" class="${h === ACTIVE ? 'on' : ''}" title="${l}" aria-label="${l}"${h === ACTIVE ? ' aria-current="page"' : ''}>${ic(i)}<span class="nl">${l}</span>${h === 'inbox.html' && n ? `<i class="dot">${n}</i>` : ''}${h === 'notifications.html' && NOTIFS ? `<i class="dot">${NOTIFS}</i>` : ''}</a>`).join('');
}

// call at the start of every page. Returns the logged-in user (or null)
async function boot(page, o = {}) {
  ACTIVE = page;
  try {
    const res = await fetch('/api/me');
    ME = res.ok ? await res.json() : null;
  } catch (e) { ME = null; }
  const u = me();
  if ((!u || u.status !== 'verified') && !o.pub) {
    location.href = 'login.html';
    return null;
  }

  $('top').innerHTML = `<a class="logo" href="${u && u.role === 'admin' ? 'admin.html' : 'index.html'}">${ic('store', 22)} Isko Market</a>` + (u
    ? `<span class="who"><a href="profile.html" title="My profile">${av(u.id)}</a> <span class="uname">${esc(u.name)}</span> <small class="role">${u.role}</small><button onclick="logout()" title="Log out" aria-label="Log out">${ic('out', 14)}<span class="lbl"> Log out</span></button></span>`
    : '<span class="who"><a class="tl" href="login.html">Log in</a><a class="tl fill" href="signup.html">Sign up</a></span>');
  await loadUnread();
  drawNav();
  return u;
}

// Permanently remove a user and everything tied to them (used by self-delete and by admin delete)
function purgeUser(d, id) {
  const mine = new Set(d.posts.filter(p => p.owner == id).map(p => p.id));
  d.posts = d.posts.filter(p => p.owner != id);
  d.posts.forEach(p => {
    p.likes = p.likes.filter(x => x != id);
    p.comments = p.comments.filter(c => c.by != id);
  });
  d.users.forEach(u => {
    u.saved = (u.saved || []).filter(x => !mine.has(x));
  });
  d.offers = d.offers.filter(o => o.from != id && o.to != id && !mine.has(o.post));
  d.messages = d.messages.filter(m => m.from != id && m.to != id);
  d.reviews = d.reviews.filter(r => r.from != id && r.to != id);
  d.reports = d.reports.filter(r => r.by != id && !(r.type === 'user' && r.target == id) && !(r.type === 'post' && mine.has(r.target)));
  d.txs.forEach(t => {
    if ((t.a == id || t.b == id) && t.status === 'scheduled') t.status = 'cancelled';
  });
  d.users = d.users.filter(u => u.id != id);
}

// Call the server. Returns the JSON answer, or throws Error(message).
async function api(url, opts = {}) {
  const init = { method: opts.method || 'GET', headers: {} };
  if (opts.body instanceof FormData) {
    init.body = opts.body;                                  // file upload
  } else if (opts.body) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

// Dropdown menus (the ⋮ and More buttons)
function closeMenus() {
  document.querySelectorAll('.mmenu').forEach(m => {
    m.hidden = true;
    if (m.previousElementSibling) m.previousElementSibling.setAttribute('aria-expanded', 'false');
  });
}
function menu(e, id) {
  e.stopPropagation();
  const m = $('mm-' + id), was = !m.hidden;
  closeMenus();
  if (!was) { m.hidden = false; e.currentTarget.setAttribute('aria-expanded', 'true'); }
}
document.addEventListener('click', closeMenus);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });