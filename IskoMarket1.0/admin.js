// ===================================================================
// admin.js: verify students, manage users, posts, reviews and reports
// Each tab loads its data from the server: GET /api/admin/...
// ===================================================================

const TABS = ['Verify', 'Users', 'Posts', 'Reviews', 'Reports'];
const URLS = { Verify: 'users', Users: 'users', Posts: 'posts', Reviews: 'reviews', Reports: 'reports' };

let tab = 'Verify';
let query = '';    // search filter on Users and Posts tabs
let DATA = [];     // rows of the open tab
let STATS = null;  // numbers for the stat boxes


// ---------- Loading ----------

// Ask the server for the open tab's rows, then draw the page.
async function load() {
  try {
    const [rows, home] = await Promise.all([api('/api/admin/' + URLS[tab]), api('/api/home')]);
    DATA = rows;
    STATS = home.stats;
  } catch (err) {
    DATA = [];
    toast(err.message);
  }
  render();
}

// Run a server action, reload the tab, and show a message.
async function act(fn, msg) {
  try {
    await fn();
    await load();
    if (msg) toast(msg);
  } catch (err) {
    toast(err.message);
  }
}


// ---------- Drawing the tabs ----------

const corBtn = u => u.cor ? btn('View COR', `viewCOR(${u.id})`) : '';
const delBtn = (label, fn) => `<button type="button" class="danger" onclick="${fn}">${label}</button>`;

function listHtml(items, emptyIcon, emptyMsg) {
  return items.length ? `<div class="alist">${items.join('')}</div>` : emp(emptyIcon, emptyMsg);
}

const V = {
  Verify: () => {
    const pending = DATA.filter(u => u.status === 'pending');
    return `<div class="adm-toolbar">
      <h2>Pending verifications</h2>
      <small class="mut">${pending.length} waiting</small>
    </div>` + listHtml(pending.map(u => `<article class="acard">
      <div class="acard-top">
        <div class="acard-title">${esc(u.name)}</div>
        <div class="acard-badges">${bd(u.status)}</div>
      </div>
      <div class="acard-meta">
        <span><b>${esc(u.student_id)}</b></span>
        <span>${esc(u.program)}</span>
        <span>${esc(u.email)}</span>
      </div>
      <div class="acard-acts acts">
        ${corBtn(u)}
        ${btn('Approve', `setU(${u.id},'verified')`)}
        ${delBtn('Reject', `setU(${u.id},'rejected')`)}
      </div>
    </article>`), 'shield', 'No pending student verifications.');
  },

  Users: () => {
    const q = query.toLowerCase();
    const list = DATA.filter(u => !q || (u.name + u.email + u.student_id + u.program).toLowerCase().includes(q));
    return `<div class="adm-toolbar">
      <h2>All users (${list.length})</h2>
      <label class="search">${ic('search')}<input type="search" placeholder="Filter by name, ID, or program" aria-label="Filter users" value="${esc(query)}" oninput="query=this.value;renderTab()"></label>
    </div>` + listHtml(list.map(u => `<article class="acard">
      <div class="acard-top">
        <div class="acard-title">${esc(u.name)}</div>
        <div class="acard-badges">${bd(u.status)}</div>
      </div>
      <div class="acard-meta">
        <span><b>${esc(u.student_id)}</b></span>
        <span>${esc(u.program)}</span>
        <span>${esc(u.email)}</span>
      </div>
      <div class="acard-acts acts">
        ${corBtn(u)}
        ${u.status === 'suspended' ? btn('Reactivate', `setU(${u.id},'verified')`) : btn('Suspend', `setU(${u.id},'suspended')`)}
        ${delBtn('Delete', `delU(${u.id})`)}
      </div>
    </article>`), 'users', 'No matching users.');
  },

  Posts: () => {
    const q = query.toLowerCase();
    const list = DATA.filter(p => !q || (p.title + p.owner_name + p.ask).toLowerCase().includes(q));
    return `<div class="adm-toolbar">
      <h2>All posts (${list.length})</h2>
      <label class="search">${ic('search')}<input type="search" placeholder="Filter by title or seller" aria-label="Filter posts" value="${esc(query)}" oninput="query=this.value;renderTab()"></label>
    </div>` + listHtml(list.map(p => `<article class="acard">
      <div class="acard-top">
        <div class="acard-title"><a href="showcase.html#post-${p.id}">${esc(p.title)}</a></div>
        <div class="acard-badges">
          <span class="bdg ${p.type}">${TL[p.type]}</span>
          ${bd(p.status)}
        </div>
      </div>
      <div class="acard-meta">
        <span>By <b>${esc(p.owner_name)}</b></span>
        <span>Ask: <b>${peso(p.ask)}</b></span>
        <span>${p.likes} like${p.likes === 1 ? '' : 's'} · ${p.comments} comment${p.comments === 1 ? '' : 's'}</span>
      </div>
      <div class="acard-acts acts">
        ${btn(p.status === 'hidden' ? 'Unhide' : 'Hide', `hideP(${p.id})`)}
        ${delBtn('Delete', `delP(${p.id})`)}
      </div>
    </article>`), 'tag', 'No matching posts.');
  },

  Reviews: () => `<div class="adm-toolbar">
    <h2>All reviews</h2>
    <small class="mut">${DATA.length} total</small>
  </div>` + listHtml(DATA.map(r => `<article class="acard">
    <div class="acard-top">
      <div class="acard-title">${esc(r.from_name)} → ${esc(r.to_name)}</div>
      <div class="acard-badges">
        <span class="stars" aria-label="${r.rating} out of 5 stars">${'★'.repeat(r.rating)}<span class="off">${'★'.repeat(5 - r.rating)}</span></span>
        ${r.hidden ? bd('hidden') : ''}
      </div>
    </div>
    ${r.comment ? `<p class="acard-quote">${esc(r.comment)}</p>` : '<p class="mut" style="margin:0;font-size:.88rem;">No written comment.</p>'}
    <div class="acard-acts acts">
      ${btn(r.hidden ? 'Unhide' : 'Hide', `hideR(${r.id})`)}
      ${delBtn('Delete', `delR(${r.id})`)}
    </div>
  </article>`), 'star', 'No reviews yet.'),

  Reports: () => `<div class="adm-toolbar">
    <h2>Reports</h2>
    <small class="mut">${DATA.filter(r => r.status === 'open').length} open</small>
  </div>` + listHtml(DATA.map(r => `<article class="acard">
    <div class="acard-top">
      <div class="acard-title">
        ${r.reported_post_id
          ? `Post: <a href="showcase.html#post-${r.reported_post_id}">${esc(r.post_title)}</a>`
          : `User: ${esc(r.user_name || 'Deleted user')}`}
      </div>
      <div class="acard-badges">${bd(r.status)}</div>
    </div>
    <div class="acard-meta">
      <span>Reported by <b>${esc(r.by_name)}</b></span>
    </div>
    <p class="acard-quote">${esc(r.reason)}</p>
    ${r.status === 'open' ? `<div class="acard-acts acts">
      ${btn('Take action', `takeAct(${r.id})`)}
      ${btn('Dismiss', `dismissR(${r.id})`)}
    </div>` : ''}
  </article>`), 'flag', 'No reports yet.')
};

function renderTab() {
  const box = $('adm-tab');
  if (box) box.innerHTML = V[tab]();
}

function render() {
  const st = STATS ? `<div class="stats">${[
    ['shield', STATS.pending, 'Pending verifications'],
    ['users', STATS.students, 'Verified students'],
    ['tag', STATS.posts, 'Active posts'],
    ['flag', STATS.reports, 'Open reports'],
    ['check', STATS.trades, 'Completed trades']
  ].map(x => stat(...x)).join('')}</div>` : '';

  const badgeCount = t => {
    if (!STATS) return '';
    if (t === 'Verify' && STATS.pending) return ` (${STATS.pending})`;
    if (t === 'Reports' && STATS.reports) return ` (${STATS.reports})`;
    return '';
  };

  $('view').innerHTML = `<div class="admwrap">
    ${st}
    <div class="chips" role="tablist" aria-label="Admin sections">
      ${TABS.map(t => `<button type="button" class="${t === tab ? 'on' : ''}" onclick="tab='${t}';query='';load()">${t}${badgeCount(t)}</button>`).join('')}
    </div>
    <div id="adm-tab">${V[tab]()}</div>
  </div>`;
}


// ---------- Actions ----------

// Approve, reject, suspend or reactivate a user.
function setU(id, status) {
  act(() => api(`/api/admin/users/${id}/status`, { method: 'POST', body: { status } }),
    'User marked as ' + status + '.');
}

// Posts (these routes are shared with the Showcase page)
const hideP = id => act(() => api(`/api/posts/${id}/hide`, { method: 'POST' }));
const delP  = id => act(() => api(`/api/posts/${id}`, { method: 'DELETE' }), 'Post deleted.');

// Reviews
const hideR = id => act(() => api(`/api/admin/reviews/${id}/hide`, { method: 'POST' }));
const delR  = id => act(() => api(`/api/admin/reviews/${id}`, { method: 'DELETE' }), 'Review deleted.');

// Reports
const takeAct   = id => act(() => api(`/api/admin/reports/${id}/action`, { method: 'POST' }), 'Action taken.');
const dismissR  = id => act(() => api(`/api/admin/reports/${id}/dismiss`, { method: 'POST' }), 'Report dismissed.');

// Delete a user: ask first.
function delU(id) {
  const u = DATA.find(x => x.id == id);
  if (!u) return;
  $('ov').innerHTML = `<div class="vbox" style="width:min(460px,100%)"><div class="vh"><b>${ic('trash')} Delete ${esc(u.name)}?</b><small></small><button onclick="closeV()" aria-label="Close">${ic('x')}</button></div>
  <div class="vb" style="min-height:0;padding:1rem"><p>This permanently removes the account and its posts, comments, offers, messages, reviews and COR. It cannot be undone.</p><p class="hint">To block someone but keep the records, use Suspend instead.</p></div>
  <div class="vf">${btn('Delete permanently', `purgeGo(${u.id})`)}<button onclick="closeV()">Cancel</button></div></div>`;
  $('ov').classList.add('on');
}
function purgeGo(id) {
  closeV();
  act(() => api(`/api/admin/users/${id}`, { method: 'DELETE' }), 'Account deleted.');
}


// ---------- COR viewer ----------

function viewCOR(id) {
  const u = DATA.find(x => x.id == id);
  if (!u) return;
  const url = `/api/admin/users/${u.id}/cor`;   // only admins can open this address
  $('ov').innerHTML = `<div class="vbox"><div class="vh"><b>${ic('file')} COR of ${esc(u.name)}</b><small>${esc(u.student_id)}</small><a href="${url}" target="_blank">Open in new tab</a><button onclick="closeV()" aria-label="Close">${ic('x')}</button></div>
  <div class="vb">${u.cor === 'image' ? `<img src="${url}" alt="COR">` : `<iframe src="${url}" title="COR"></iframe>`}</div>
  ${u.status === 'pending' ? `<div class="vf">${btn('Approve', `setU(${u.id},'verified');closeV()`)}${btn('Reject', `setU(${u.id},'rejected');closeV()`)}</div>` : ''}</div>`;
  $('ov').classList.add('on');
}

function closeV() {
  $('ov').classList.remove('on');
  $('ov').innerHTML = '';
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeV();
});


// ---------- Startup ----------

(async () => {
  const u = await boot('admin.html');
  if (!u) return;
  if (u.role !== 'admin') {
    location.href = 'index.html';
    return;
  }
  load();
})();