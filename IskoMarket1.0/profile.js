// ===================================================================
// profile.js: a student's profile page
// Everything comes from the server: GET /api/users/:id/profile
// ===================================================================

let pid = 0;          // id of the profile being viewed
let prof = null;      // the profile data from the server (null = not found)
let editing = false;  // true while the bio form is open


// ---------- Loading ----------

// Ask the server for the profile, then draw the page.
async function load() {
  try {
    prof = await api(`/api/users/${pid}/profile`);
  } catch (err) {
    prof = null;
  }
  render();
}


// ---------- Drawing the page ----------

function render() {
  if (!prof) {
    $('view').innerHTML = `<div class="profwrap">${emp('users', 'That profile does not exist.')}</div>`;
    return;
  }

  const mine = prof.id == me().id;
  const count = prof.reviews.length;
  const avg = count ? prof.reviews.reduce((sum, r) => sum + r.rating, 0) / count : 0;
  const joined = new Date(prof.created_at).toLocaleDateString([], { month: 'short', year: 'numeric' });

  // Star rating line
  const rating = count
    ? `${stars(avg)} <small class="mut">${avg.toFixed(1)} (${count} review${count === 1 ? '' : 's'})</small>`
    : '<small class="mut">No reviews yet</small>';

  // Bio: either the edit form or plain text
  const bio = editing && mine
    ? `<form class="inlf" onsubmit="saveBio(event)">
         <input name="v" maxlength="160" value="${esc(prof.bio)}" placeholder="Short bio (max 160 characters)">
         <button class="btn sm">Save</button>
         <button type="button" class="ghost" onclick="editing=false;render()">Cancel</button>
       </form>`
    : `<p class="pcard-bio">${prof.bio ? esc(prof.bio) : '<span class="mut">No bio yet.</span>'}</p>`;

  // The ⋮ menu (only on my own profile)
  const kebab = `<div class="more">
      <button type="button" aria-haspopup="true" aria-expanded="false" aria-label="More options" onclick="menu(event,'prof')">${ic('more', 18)}</button>
      <div class="mmenu" id="mm-prof" hidden>
        ${btn('Change photo', "$('av-f').click()")}
        ${prof.avatar_path ? btn('Remove photo', 'rmAv()') : ''}
        <hr>
        <button type="button" class="danger" onclick="delAcct()">${ic('trash', 14)} Delete account</button>
      </div>
    </div>`;

  // Actions in the header (and a full-width row on narrow phones for other students)
  let headActions = '';
  let mobileBar = '';
  if (mine) {
    headActions = editing ? kebab : `<div class="acts">${btn('Edit bio', 'editing=true;render()')}</div>${kebab}`;
  } else if (me().role !== 'admin') {
    const btns = btn('Message', `location.href='inbox.html?to=${prof.id}'`) + btn('Report user', `repForm(${prof.id})`);
    headActions = `<div class="pcard-acts other acts">${btns}</div>`;
    mobileBar = `<div class="pcard-bar acts">${btns}</div>`;
  }

  // Listings grid
  const listings = prof.posts.length
    ? `<div class="pgrid">${prof.posts.map(p => `<article class="lcard">
        ${thumb(p)}
        <div class="lcard-body">
          <h3>${esc(p.title)}</h3>
          <div class="lcard-row">
            <span class="bdg ${p.type}">${TL[p.type]}</span>
            <span class="price">${peso(p.ask)}</span>
          </div>
          <a class="lcard-link" href="showcase.html#post-${p.id}">View in Showcase →</a>
        </div>
      </article>`).join('')}</div>`
    : emp('tag', 'No active listings.');

  // Reviews cards
  const reviews = count
    ? `<div class="revlist">${prof.reviews.map(r => `<article class="rcard">
        <div class="rcard-top">
          <b>${esc(r.from_name)}</b>
          <span class="stars" aria-label="${r.rating} out of 5 stars">${'★'.repeat(r.rating)}<span class="off">${'★'.repeat(5 - r.rating)}</span></span>
        </div>
        ${r.comment ? `<p>${esc(r.comment)}</p>` : '<p class="mut">No written comment.</p>'}
      </article>`).join('')}</div>`
    : emp('star', 'No reviews yet.');

  $('view').innerHTML = `<div class="profwrap">
    <section class="pcard">
      <div class="pcard-top">
        ${avatar(prof, 'big')}
        <div class="pcard-head">
          <div class="pcard-name">
            <h1>${esc(prof.name)}</h1>
            <span class="tick" title="Verified PUP Lopez student">${ic('shield', 18)}</span>
          </div>
          <div class="pcard-rate">${rating}</div>
        </div>
        <div class="pcard-acts">${headActions}</div>
      </div>
      ${bio}
      <div class="pcard-meta">
        <span><b>${esc(prof.program)}</b></span>
        <span>Joined ${joined}</span>
        <span><b>${prof.completed}</b> completed trade${prof.completed === 1 ? '' : 's'}</span>
        <span><b>${prof.posts.length}</b> active post${prof.posts.length === 1 ? '' : 's'}</span>
      </div>
      ${mobileBar}
    </section>

    <input id="av-f" type="file" accept="image/*" hidden onchange="setAv(this)">
    <div class="inl" id="inl-u${prof.id}"></div>

    <div class="psec-head">
      <h2>${mine ? 'My listings' : esc(prof.name.split(' ')[0]) + "'s listings"}</h2>
      <small class="mut">${prof.posts.length} active</small>
    </div>
    ${listings}

    <div class="psec-head">
      <h2>Reviews</h2>
      <small class="mut">${count} total</small>
    </div>
    ${reviews}
  </div>`;
}


// ---------- Actions ----------

// Save the bio.
async function saveBio(e) {
  const text = val(e).slice(0, 160);   // val() stops the page reload and returns the typed text
  try {
    await api('/api/me/bio', { method: 'POST', body: { bio: text } });
    editing = false;
    toast('Profile updated.');
    load();
  } catch (err) {
    toast(err.message);
  }
}

// Upload a new profile photo.
async function setAv(inp) {
  const f = inp.files[0];
  if (!f) return;
  if (!/^image\//.test(f.type)) return toast('Choose an image file.');
  if (f.size > 1.5 * 1024 * 1024) return toast('Photo is too large. Maximum is 1.5 MB.');

  const fd = new FormData();
  fd.append('photo', f);
  try {
    await api('/api/me/avatar', { method: 'POST', body: fd });
    location.reload();   // reload so the top bar shows the new photo too
  } catch (err) {
    toast(err.message);
  }
}

// Remove the profile photo.
async function rmAv() {
  try {
    await api('/api/me/avatar', { method: 'DELETE' });
    location.reload();
  } catch (err) {
    toast(err.message);
  }
}

// Delete my account: ask for the password first.
function delAcct() {
  inl('u' + prof.id, 'del', fm('delGo(event)',
    '<span>This permanently deletes your account, posts, offers, messages and reviews. Enter your password to confirm.</span>' +
    '<input name="v" type="password" autocomplete="current-password" placeholder="Password" required>',
    'Delete permanently'));
}
async function delGo(e) {
  e.preventDefault();
  const password = e.target.elements.v.value;
  try {
    await api('/api/me/delete', { method: 'POST', body: { password } });
    location.href = 'login.html?deleted=1';
  } catch (err) {
    toast(err.message);
  }
}

// Report this user.
function repForm(id) {
  inl('u' + id, 'r', fm(`repGo(event,${id})`,
    '<input name="v" placeholder="Why are you reporting this user?" required>', 'Send report'));
}
async function repGo(e, id) {
  const reason = val(e);
  if (!reason) return;
  try {
    await api('/api/reports', { method: 'POST', body: { userId: id, reason } });
    toast('Report sent to the admins.');
    load();   // redraw, which closes the form
  } catch (err) {
    toast(err.message);
  }
}


// ---------- Startup ----------

(async () => {
  const u = await boot('profile.html');   // checks login and draws the top bar
  if (!u) return;
  pid = +new URLSearchParams(location.search).get('u') || u.id;   // ?u=ID, or my own profile
  load();
})();