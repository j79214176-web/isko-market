// ===================================================================
// offers.js: trade offers, from proposal to rating
// Everything comes from the server: GET /api/offers
//   pending -> accepted -> completed   (or rejected / cancelled)
// ===================================================================

// Safe, public places on campus suggested for meet-ups
const SPOTS = ['Canteen', 'Library entrance', 'Main gate guard post', 'Student lounge', 'Admin building lobby'];

let OFFERS = [];    // offers I sent or received
let REVIEWS = [];   // reviews about me
let tab = 'all';    // active status filter chip

// Ask the server, then draw the page.
async function load() {
  try {
    const data = await api('/api/offers');
    OFFERS = data.offers;
    REVIEWS = data.reviews;
  } catch (err) {
    OFFERS = [];
    REVIEWS = [];
    toast(err.message);
  }
  render();
}

// Run a server action, then reload.
async function act(fn, msg) {
  try {
    await fn();
    await load();
    if (msg) toast(msg);
  } catch (err) {
    toast(err.message);
  }
}


// ---------- Drawing the page ----------

function offerCard(o, u, adm) {
  const sentByMe = o.from_user_id == u.id;
  const otherId = sentByMe ? o.to_user_id : o.from_user_id;
  const otherName = sentByMe ? o.to_name : o.from_name;
  const mine = sentByMe || o.to_user_id == u.id;

  const whoLine = adm
    ? `From <b>${esc(o.from_name)}</b> to <b>${esc(o.to_name)}</b>`
    : sentByMe
      ? `Sent to <a href="profile.html?u=${otherId}"><b>${esc(otherName)}</b></a>`
      : `Incoming from <a href="profile.html?u=${otherId}"><b>${esc(otherName)}</b></a>`;

  let buttons = '';
  if (o.status === 'pending') {
    if (o.to_user_id == u.id) buttons += btn('Accept', `accept(${o.id})`) + btn('Reject', `setO(${o.id},'reject')`);
    if (sentByMe || adm) buttons += btn('Cancel', `setO(${o.id},'cancel')`);
  } else if (o.status === 'accepted') {
    if (mine) buttons += btn('Set meet-up', `meetForm(${o.id})`) + btn('Mark completed', `doneForm(${o.id})`);
    if (mine || adm) buttons += btn('Cancel', `setO(${o.id},'cancel')`);
  } else if (o.status === 'completed' && mine && !o.rated) {
    buttons += btn('Rate trader', `rateForm(${o.id})`);
  }
  if (mine && (o.status === 'accepted' || o.status === 'completed')) {
    buttons += btn('Message', `location.href='inbox.html?to=${otherId}'`);
  }

  const showMeet = o.meetup || o.status === 'accepted';
  const meetText = o.meetup ? `<b>${esc(o.meetup)}</b>` : 'Not set yet';

  return `<article class="ocard">
    <div class="ocard-top">
      <div>
        <a class="ocard-title" href="showcase.html#post-${o.post_id}">${esc(o.post_title)}</a>
        <span class="ocard-sub">${whoLine} · ${fmt(o.created_at)}</span>
      </div>
      ${bd(o.status)}
    </div>
    <p class="ocard-quote">${esc(o.text)}</p>
    ${showMeet ? `<div class="ocard-meet">${ic('repeat', 14)} <span>Meet-up: ${meetText}</span></div>` : ''}
    ${buttons ? `<div class="ocard-acts acts">${buttons}</div>` : ''}
    <div class="inl" id="inl-o${o.id}"></div>
  </article>`;
}

function render() {
  const u = me(), adm = u.role === 'admin';

  const filters = [
    ['all', 'All', OFFERS.length],
    ['pending', 'Pending', OFFERS.filter(o => o.status === 'pending').length],
    ['accepted', 'In progress', OFFERS.filter(o => o.status === 'accepted').length],
    ['completed', 'Completed', OFFERS.filter(o => o.status === 'completed').length],
    ['closed', 'Closed', OFFERS.filter(o => o.status === 'rejected' || o.status === 'cancelled').length]
  ];

  const shown = OFFERS.filter(o => {
    if (tab === 'all') return true;
    if (tab === 'closed') return o.status === 'rejected' || o.status === 'cancelled';
    return o.status === tab;
  });

  const chipsHtml = `<div class="chips" role="tablist" aria-label="Filter trade offers">
    ${filters.map(([k, label, n]) => `<button type="button" class="${tab === k ? 'on' : ''}" onclick="tab='${k}';render()">${label}${n ? ` (${n})` : ''}</button>`).join('')}
  </div>`;

  const offersHtml = shown.length
    ? `<div class="offlist">${shown.map(o => offerCard(o, u, adm)).join('')}</div>`
    : emp('repeat', tab === 'all' ? 'No trade offers yet.' : 'No offers in this category.');

  const reviewsHtml = adm ? '' : `
    <div class="offhead" style="margin-top:1.6rem;">
      <h2>Reviews about me</h2>
      <small class="mut">${REVIEWS.length} review${REVIEWS.length === 1 ? '' : 's'}</small>
    </div>
    ${REVIEWS.length
      ? `<div class="revlist">${REVIEWS.map(r => `<article class="rcard">
          <div class="rcard-top">
            <b>${esc(r.from_name)}</b>
            <span class="stars" aria-label="${r.rating} out of 5 stars">${'★'.repeat(r.rating)}<span class="off">${'★'.repeat(5 - r.rating)}</span></span>
          </div>
          ${r.comment ? `<p>${esc(r.comment)}</p>` : '<p class="mut">No written comment.</p>'}
        </article>`).join('')}</div>`
      : emp('star', 'No reviews yet.')}`;

  $('view').innerHTML = `<div class="offwrap">
    <div class="offhead">
      <h2>${adm ? 'All trade offers' : 'My trade offers'}</h2>
      <small class="mut">${OFFERS.length} total</small>
    </div>
    ${chipsHtml}
    ${offersHtml}
    ${reviewsHtml}
  </div>`;
}


// ---------- Actions ----------

const accept = id => act(() => api(`/api/offers/${id}/accept`, { method: 'POST' }),
  'Offer accepted. Set a meet-up next.');

// what = 'reject' or 'cancel'
const setO = (id, what) => act(() => api(`/api/offers/${id}/${what}`, { method: 'POST' }));

// Meet-up
function meetForm(id) {
  inl('o' + id, 'm', fm(`meetGo(event,${id})`,
    '<input name="v" list="spots" placeholder="Place, date, and time" required><datalist id="spots">' +
    SPOTS.map(s => `<option value="${s}">`).join('') + '</datalist>', 'Save meet-up'));
}
function meetGo(e, id) {
  const v = val(e);
  if (!v) return;
  act(() => api(`/api/offers/${id}/meetup`, { method: 'POST', body: { meetup: v } }),
    'Meet-up saved and sent to the other trader.');
}

// Completed
function doneForm(id) {
  inl('o' + id, 'd', `<form class="inlf" onsubmit="doneGo(event,${id})"><span>Mark this trade as completed?</span><button class="btn sm">Yes, completed</button><button type="button" class="ghost" onclick="closeInl(this)">Cancel</button></form>`);
}
function doneGo(e, id) {
  e.preventDefault();
  act(() => api(`/api/offers/${id}/complete`, { method: 'POST' }),
    'Marked as completed. You can now rate the trader.');
}

// Rating
function rateForm(id) {
  inl('o' + id, 'rt', fm(`rateGo(event,${id})`,
    '<select name="r"><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option></select><input name="v" placeholder="Comment (optional)">',
    'Submit review'));
}
function rateGo(e, id) {
  e.preventDefault();
  const f = e.target.elements;
  act(() => api(`/api/offers/${id}/review`, { method: 'POST', body: { rating: f.r.value, comment: f.v.value } }),
    'Review submitted.');
}


// ---------- Startup ----------

(async () => { if (await boot('offers.html')) load(); })();