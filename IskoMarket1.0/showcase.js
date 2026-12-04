// ===================================================================
// showcase.js: the feed of posts (Facebook-style)
// Everything comes from the server: GET /api/posts
// ===================================================================

const CATS = Object.keys(CAT);
const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 1.5 * 1024 * 1024;

let POSTS = [];             // posts from the server
let q = '', ft = 'all', sort = 'new';   // ft = one filter: all, saved, a post type or a category
let composeOpen = false;   // is the "new post" form open?
let photoFiles = [];        // photos chosen in the "Create a post" form (up to 5)
const opened = new Set();   // ids of posts whose comments are showing
const slideIdx = new Map(); // active gallery slide index per post id

const isNum = s => /^\d+(\.\d+)?$/.test(String(s).trim());

const CHEV_L = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
const CHEV_R = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>';


// ---------- Loading ----------

// Ask the server for the posts, then draw the page.
async function load() {
  try {
    POSTS = await api('/api/posts');
  } catch (err) {
    $('view').innerHTML = emp('search', 'Could not load posts.');
    return;
  }
  $('feed') ? refeed() : render();   // after the first draw, only the feed changes
}

// Run a server action, reload the posts, and show a message.
async function act(fn, msg) {
  try {
    await fn();
    await load();
    if (msg) toast(msg);
  } catch (err) {
    toast(err.message);
  }
}


// ---------- Post image gallery ----------

function galleryHtml(p) {
  const imgs = Array.isArray(p.images) && p.images.length
    ? p.images
    : (p.photo ? [p.photo] : []);

  if (!imgs.length) return thumb(p, 'pimg');
  if (imgs.length === 1) {
    return `<img class="pimg" src="${esc(imgs[0])}" alt="${esc(p.title)}">`;
  }

  const cur = Math.min(slideIdx.get(p.id) || 0, imgs.length - 1);
  return `<div class="gal" data-post="${p.id}" data-total="${imgs.length}">
    <span class="gal-count">${cur + 1} / ${imgs.length}</span>
    <button type="button" class="gal-nav gal-prev" onclick="galStep(this,-1)" aria-label="Previous photo" ${cur === 0 ? 'hidden' : ''}>${CHEV_L}</button>
    <div class="gal-track" onscroll="galScroll(this)">
      ${imgs.map((src, i) => `<div class="gal-slide"><img class="pimg" src="${esc(src)}" alt="${esc(p.title)} (${i + 1} of ${imgs.length})" loading="lazy"></div>`).join('')}
    </div>
    <button type="button" class="gal-nav gal-next" onclick="galStep(this,1)" aria-label="Next photo" ${cur === imgs.length - 1 ? 'hidden' : ''}>${CHEV_R}</button>
    <div class="gal-dots" role="tablist" aria-label="Post photos">
      ${imgs.map((_, i) => `<button type="button" class="${i === cur ? 'on' : ''}" onclick="galGo(this,${i})" aria-label="Photo ${i + 1}"></button>`).join('')}
    </div>
  </div>`;
}

function syncGalleryUI(gal, idx) {
  const total = Number(gal.dataset.total || 1);
  const clamped = Math.max(0, Math.min(total - 1, idx));
  const pid = Number(gal.dataset.post);
  if (pid) slideIdx.set(pid, clamped);

  const count = gal.querySelector('.gal-count');
  if (count) count.textContent = `${clamped + 1} / ${total}`;

  const prev = gal.querySelector('.gal-prev');
  const next = gal.querySelector('.gal-next');
  if (prev) prev.hidden = clamped === 0;
  if (next) next.hidden = clamped === total - 1;

  gal.querySelectorAll('.gal-dots button').forEach((d, i) => d.classList.toggle('on', i === clamped));
}

function galScroll(track) {
  if (!track.clientWidth) return;
  const idx = Math.round(track.scrollLeft / track.clientWidth);
  syncGalleryUI(track.closest('.gal'), idx);
}

function galGo(el, idx) {
  const gal = el.closest('.gal');
  const track = gal.querySelector('.gal-track');
  track.scrollTo({ left: idx * track.clientWidth, behavior: 'smooth' });
  syncGalleryUI(gal, idx);
}

function galStep(btnEl, dir) {
  const gal = btnEl.closest('.gal');
  const track = gal.querySelector('.gal-track');
  const cur = track.clientWidth ? Math.round(track.scrollLeft / track.clientWidth) : 0;
  galGo(btnEl, cur + dir);
}

function restoreGalleries() {
  document.querySelectorAll('#feed .gal').forEach(gal => {
    const pid = Number(gal.dataset.post);
    const idx = slideIdx.get(pid) || 0;
    if (idx > 0) {
      const track = gal.querySelector('.gal-track');
      track.scrollLeft = idx * track.clientWidth;
      syncGalleryUI(gal, idx);
    }
  });
}


// ---------- Drawing one post ----------

function postHtml(p) {
  const u = me(), adm = u.role === 'admin', live = p.status === 'active', isOpen = opened.has(p.id);
  const gone = p.status === 'sold' || p.status === 'traded';
  const rate = p.owner_reviews
    ? `${stars(p.owner_rating)} <small class="mut">${p.owner_rating.toFixed(1)} (${p.owner_reviews})</small>`
    : '<small class="mut">No reviews yet</small>';

  return `<article class="post" id="post-${p.id}">
  <div class="ph">${avatar({ name: p.owner_name, avatar_path: p.owner_avatar })}<div><b><a class="owner" href="profile.html?u=${p.owner}">${esc(p.owner_name)}</a></b><small>${rate} · ${fmt(p.ts)}</small></div><div class="ph-tools"><span class="bdg ${p.type}">${TL[p.type]}</span>${p.status !== 'active' ? bd(p.status) : ''}${moreMenu(p, u, adm, live)}</div></div>
  <div class="pb"><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p><p class="ask">${ic(p.type === 'barter' ? 'repeat' : 'tag', 14)} <span class="price">${peso(p.ask)}</span>${p.qty > 1 && live ? ` <small class="mut">· ${p.qty} available</small>` : ''}${p.qty === 1 && live && p.type !== 'barter' ? ' <small class="low">Last one!</small>' : ''}</p></div>
  <div class="imgwrap ${gone ? 'dim' : ''}">${gone ? `<span class="soldmark">${p.status === 'sold' ? 'SOLD' : 'TRADED'}</span>` : ''}${galleryHtml(p)}</div>
  <div class="pc"><span>${ic('thumb', 14)} ${p.likes}</span><span class="lnk" onclick="tg(${p.id})">${p.comments.length} comment${p.comments.length === 1 ? '' : 's'}</span></div>
 <div class="pbar">${adm ? '' : `<button class="${p.liked ? 'on' : ''}" onclick="like(${p.id})">${ic('thumb')} Like</button><button onclick="tg(${p.id})">${ic('chat')} Comment</button><button onclick="share(${p.id})">${ic('share')} Share</button>`}${adm || p.owner == u.id ? '' : `<button class="${p.saved ? 'saved' : ''}" onclick="save(${p.id})">${ic('bookmark')} ${p.saved ? 'Saved' : 'Save'}</button>`}</div>
  ${isOpen ? `<div class="cmts">${p.comments.map(c => `<div class="cm2">${avatar({ name: c.by_name, avatar_path: c.by_avatar })}<div class="cb2"><b>${esc(c.by_name)}</b> ${esc(c.text)}<small>${fmt(c.created_at)}${c.by_id == u.id || adm ? `<a onclick="delC(${c.id})">Delete</a>` : ''}</small></div></div>`).join('')}${adm ? '' : `<form class="cform" onsubmit="addC(event,${p.id})">${avatar(u)}<input name="v" autocomplete="off" placeholder="Write a comment..." required></form>`}</div>` : ''}
  ${acts(p, u, adm, live)}
  <div class="inl" id="inl-p${p.id}"></div></article>`;
}

// The More menu in the post header.
function moreMenu(p, u, adm, live) {
  const own = p.owner == u.id;
  let items = '';

  if (adm) {
    items = btn(p.status === 'hidden' ? 'Unhide' : 'Hide', `hideP(${p.id})`)
          + btn('Delete', `delP(${p.id})`);
  } else if (own) {
    items = (live
      ? btn('Edit post', `editForm(${p.id})`) + btn('Mark sold', `sold(${p.id})`)
      : p.status === 'sold'
        ? btn('Reactivate', `reopen(${p.id})`)
        : '') + btn('Delete', `delP(${p.id})`);
  } else if (live) {
    items = btn('Message', `location.href='inbox.html?to=${p.owner}&post=${p.id}'`)
          + btn('Report post', `repForm('post',${p.id},'p${p.id}')`)
          + btn('Report user', `repForm('user',${p.owner},'p${p.id}')`);
  }

  return items
    ? `<div class="more"><button aria-haspopup="true" aria-expanded="false" aria-label="More options" title="More options" onclick="menu(event,${p.id})">${ic('more', 18)}</button><div class="mmenu" id="mm-${p.id}" hidden>${items}</div></div>`
    : '';
}

// The main action at the bottom of a post.
function acts(p, u, adm, live) {
  const own = p.owner == u.id;
  const isBarter = p.type === 'barter';
  const isDone = ['sold', 'traded', 'completed'].includes(String(p.status || '').toLowerCase());
  const main = !adm && !own && live && isBarter && !isDone
    ? btn('Send trade offer', `offerForm(${p.id})`)
    : '';
  return main ? `<div class="pacts acts">${main}</div>` : '';
}


// ---------- Drawing the page ----------

// Filter and sort the posts, then build the HTML.
function feed() {
  const l = POSTS.filter(p =>
    (ft === 'all' || ft === 'saved' || p.type === ft || p.cat === ft)
    && (ft !== 'saved' || p.saved)
    && (p.title + p.description).toLowerCase().includes(q.toLowerCase()));

  const price = p => isNum(p.ask) ? Number(p.ask) : Infinity;
  const done = p => p.status === 'active' ? 0 : 1;   // sold items sink to the bottom
  const time = p => new Date(p.ts).getTime();
  const by = {
    new: (a, b) => time(b) - time(a),
    low: (a, b) => price(a) - price(b),
    high: (a, b) => (price(b) === Infinity ? -1 : price(b)) - (price(a) === Infinity ? -1 : price(a)),
    liked: (a, b) => b.likes - a.likes
  };
  l.sort((a, b) => done(a) - done(b) || by[sort](a, b));

  return l.length
    ? l.map(postHtml).join('')
    : emp('search', ft === 'saved' ? 'You have not saved any posts yet.' : 'No posts match your search.');
}

function refeed() {
  $('feed').innerHTML = feed();
  restoreGalleries();
}

// Search, one filter and sort, all in one row.
function toolbar(u) {
  const opt = (v, label) => `<option value="${v}" ${ft === v ? 'selected' : ''}>${label}</option>`;
  const sorts = [['new', 'Newest'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['liked', 'Most liked']];
  return `<div class="bar">
    <label class="search">${ic('search')}<input type="search" placeholder="Search posts" aria-label="Search posts" value="${esc(q)}" oninput="q=this.value;refeed()"></label>
    <select aria-label="Filter posts" onchange="ft=this.value;refeed()">
      ${opt('all', 'All posts')}${u.role === 'user' ? opt('saved', 'Saved posts') : ''}
      <optgroup label="Type">${Object.keys(TL).map(t => opt(t, TL[t])).join('')}</optgroup>
      <optgroup label="Category">${CATS.map(c => opt(c, c)).join('')}</optgroup>
    </select>
    <select aria-label="Sort posts" onchange="sort=this.value;refeed()">${sorts.map(([v, l]) => `<option value="${v}" ${sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
  </div>`;
}

// The hint inside the price box changes with the post type.
const ASK = { barter: 'Item you want', sell: 'Price in PHP', project: 'Price or item wanted' };
const askHint = sel => { $('p-p').placeholder = ASK[sel.value]; };

// New post: one line until it is clicked, then the full form.
function composeHtml(u) {
  if (!composeOpen) {
    return `<button type="button" class="cprompt" onclick="openCompose()">${avatar(u)}<span>What are you selling or trading?</span></button>`;
  }
  const first = Object.keys(TL)[0];
  return `<form class="cnew" onsubmit="addPost(event)">
    <div class="chead2">${avatar(u)}<input id="p-t" class="bare ctitle" placeholder="Item or product name" aria-label="Item or product name" required></div>
    <textarea id="p-d" class="bare" rows="2" placeholder="Add details (optional)" aria-label="Details"></textarea>
    <div id="p-prev"></div>
    <div class="cmeta">
      <select id="p-y" aria-label="Post type" onchange="askHint(this)">${Object.keys(TL).map(t => `<option value="${t}">${TL[t]}</option>`).join('')}</select>
      <select id="p-c" aria-label="Category">${CATS.map(c => `<option>${c}</option>`).join('')}</select>
      <input id="p-p" class="cask" placeholder="${ASK[first]}" aria-label="Price or item wanted" required>
      <input id="p-q" class="cqty" type="number" min="1" value="1" aria-label="Quantity available" title="Quantity available">
    </div>
    <div class="cfoot">
      <label class="photobtn">${ic('image')} <span id="p-flabel">Photos <small>(up to ${MAX_PHOTOS})</small></span><input id="p-f" type="file" accept="image/*" multiple hidden onchange="pick(this)"></label>
      <span class="cbtns"><button type="button" class="ghost" onclick="closeCompose()">Cancel</button><button class="btn sm">Post</button></span>
    </div>
  </form>`;
}
function openCompose() {
  composeOpen = true;
  $('compose').innerHTML = composeHtml(me());
  $('p-t').focus();
}
function closeCompose() {
  composeOpen = false;
  photoFiles = [];
  $('compose').innerHTML = composeHtml(me());
}

function render() {
  photoFiles = [];
  composeOpen = false;
  const u = me();
  $('view').innerHTML = `<div class="feedwrap">${u.role === 'user' ? `<div class="compose" id="compose">${composeHtml(u)}</div>` : ''}
    ${toolbar(u)}
    <div id="feed">${feed()}</div></div>`;
  restoreGalleries();
}


// ---------- Creating and editing posts ----------

function renderPreviews() {
  const box = $('p-prev');
  const lbl = $('p-flabel');
  if (lbl) {
    lbl.innerHTML = photoFiles.length
      ? `Photos <small>(${photoFiles.length}/${MAX_PHOTOS})</small>`
      : `Photos <small>(up to ${MAX_PHOTOS})</small>`;
  }
  if (!box) return;
  if (!photoFiles.length) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = `<div class="prev-grid">${photoFiles.map((f, i) => `
    <div class="prev">
      <img src="${URL.createObjectURL(f)}" alt="Preview ${i + 1}">
      ${i === 0 ? '<span class="cover-tag">Cover</span>' : ''}
      <button type="button" onclick="removePhoto(${i})" aria-label="Remove photo ${i + 1}">${ic('x', 14)}</button>
    </div>`).join('')}</div>`;
}

function removePhoto(idx) {
  photoFiles.splice(idx, 1);
  renderPreviews();
}

// Photos chosen in the form: validate and add up to 5 previews.
function pick(inp) {
  const picked = Array.from(inp.files || []);
  inp.value = '';
  if (!picked.length) return;

  const valid = [];
  for (const f of picked) {
    if (!/^image\//.test(f.type)) {
      toast('Only image files are allowed.');
      continue;
    }
    if (f.size > MAX_PHOTO_BYTES) {
      toast(`"${f.name}" is too large (max 1.5 MB per photo).`);
      continue;
    }
    valid.push(f);
  }

  const slots = MAX_PHOTOS - photoFiles.length;
  if (slots <= 0) {
    return toast(`Maximum of ${MAX_PHOTOS} photos per post.`);
  }
  if (valid.length > slots) {
    toast(`Only ${MAX_PHOTOS} photos are allowed per post.`);
  }
  photoFiles.push(...valid.slice(0, slots));
  renderPreviews();
}

async function addPost(e) {
  e.preventDefault();
  const submit = e.submitter;
  if (submit) submit.disabled = true;   // stops a double click from posting twice
  const fd = new FormData();
  fd.append('title', $('p-t').value);
  fd.append('description', $('p-d').value);
  fd.append('cat', $('p-c').value);
  fd.append('type', $('p-y').value);
  fd.append('ask', $('p-p').value);
  fd.append('qty', $('p-q').value);
  photoFiles.forEach(f => fd.append('images', f));   // photos go last so text fields arrive first
  try {
    await api('/api/posts', { method: 'POST', body: fd });
    closeCompose();
    await load();
    toast('Posted.');
  } catch (err) {
    if (submit) submit.disabled = false;
    toast(err.message);
  }
}

function editForm(id) {
  const p = POSTS.find(x => x.id == id);
  inl('p' + id, 'e', fm(`editGo(event,${id})`,
    `<input name="v" value="${esc(p.title)}" placeholder="Title" required>` +
    `<input name="a" value="${esc(p.ask)}" placeholder="Price or item wanted" required>` +
    `<input name="q" type="number" min="1" value="${p.qty || 1}" title="Quantity available">` +
    `<input name="d" value="${esc(p.description)}" placeholder="Description">`,
    'Save changes'));
}
function editGo(e, id) {
  e.preventDefault();
  const f = e.target.elements;
  act(() => api(`/api/posts/${id}/edit`, {
    method: 'POST',
    body: { title: f.v.value, ask: f.a.value, qty: f.q.value, description: f.d.value }
  }), 'Post updated.');
}


// ---------- Actions on posts ----------

const like = id => {
  if (me().role === 'admin') return;
  return act(() => api(`/api/posts/${id}/like`, { method: 'POST' }));
};
const save   = id => act(() => api(`/api/posts/${id}/save`, { method: 'POST' }));
const sold   = id => act(() => api(`/api/posts/${id}/sold`, { method: 'POST' }), 'Marked as sold.');
const reopen = id => act(() => api(`/api/posts/${id}/reopen`, { method: 'POST' }), 'Post is active again.');
const hideP  = id => act(() => api(`/api/posts/${id}/hide`, { method: 'POST' }));
const delP   = id => act(() => api(`/api/posts/${id}`, { method: 'DELETE' }), 'Post deleted.');

// Show or hide the comments of a post.
function tg(id) {
  opened.has(id) ? opened.delete(id) : opened.add(id);
  refeed();
}
function addC(e, id) {
  const v = val(e);
  if (!v) return;
  opened.add(id);
  act(() => api(`/api/posts/${id}/comments`, { method: 'POST', body: { text: v } }));
}
const delC = cid => act(() => api(`/api/comments/${cid}`, { method: 'DELETE' }));

// Share = copy the link to the post.
function share(id) {
  const url = location.href.split('#')[0] + '#post-' + id;
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(() => toast('Link copied.'), () => copyOld(url));
  else copyOld(url);
}
function copyOld(url) {
  const t = document.createElement('textarea');
  t.value = url;
  document.body.appendChild(t);
  t.select();
  try { document.execCommand('copy'); toast('Link copied.'); } catch (err) { toast('Copy this link: ' + url); }
  t.remove();
}

// Trade offer.
function offerForm(id) {
  inl('p' + id, 'o', fm(`offerGo(event,${id})`,
    '<input name="v" placeholder="What do you offer? (an item or a PHP amount)" required>', 'Send offer'));
}
function offerGo(e, id) {
  const v = val(e);
  if (!v) return;
  act(() => api(`/api/posts/${id}/offers`, { method: 'POST', body: { text: v } }),
    'Trade offer sent. Follow up in your Inbox.');
}

// Reports.
function repForm(type, target, cid) {
  inl(cid, 'r' + type, fm(`repGo(event,'${type}',${target})`,
    '<input name="v" placeholder="Why are you reporting this?" required>', 'Send report'));
}
function repGo(e, type, target) {
  const v = val(e);
  if (!v) return;
  const body = type === 'post'
    ? { postId: target, userId: (POSTS.find(x => x.id == target) || {}).owner, reason: v }
    : { userId: target, reason: v };
  act(() => api('/api/reports', { method: 'POST', body }), 'Report sent to the admins.');
}


// ---------- Startup ----------

(async () => {
  if (!await boot('showcase.html')) return;
  await load();

  // Links like showcase.html#post-10 jump to that post.
  const m = location.hash.match(/^#post-(\d+)/), el = m && $('post-' + m[1]);
  if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('hl'); }
  else if (m) toast('That post is no longer available.');
})();