// ===================================================================
// index.js: home page
// Logged out: a welcome banner. Logged in: stat boxes + latest posts
// from the server (GET /api/home).
// ===================================================================

function render() {}

(async () => {
  const u = await boot('index.html', { pub: true }), v = $('view');

  // Admins have no Home page: send them to the Admin page.
  if (u && u.role === 'admin') {
    location.href = 'admin.html';
    return;
  }

  // Visitors who are not logged in
  if (!u) {
    v.innerHTML = `<div class="homewrap">
      <section class="hero">
        <div>
          <h1>Isko Market</h1>
          <p>The trading platform for PUP Lopez Campus students. Barter, buy, sell, and showcase your class products in one safe place.</p>
          <div class="hbtn">
            <a class="btn alt" href="signup.html">Create account</a>
            <a class="tl" href="login.html">Log in</a>
          </div>
        </div>
        ${ic('store', 88)}
      </section>
      <div class="hstats">
        ${stat('shield', 'Verified', 'Only real PUP Lopez students')}
        ${stat('repeat', 'Barter', 'Trade items one on one')}
        ${stat('store', 'Showcase', 'Show off class projects')}
        ${stat('mail', 'Private', 'Chat directly and safely')}
      </div>
    </div>`;
    return;
  }

  // Logged in: ask the server for the numbers and latest posts
  let h;
  try {
    h = await api('/api/home');
  } catch (err) {
    v.innerHTML = `<div class="homewrap">${emp('tag', 'Could not load the home page.')}</div>`;
    return;
  }

  const s = h.stats;
  const st = [
    ['tag', s.posts, 'My active posts'],
    ['repeat', s.offers, 'Offers waiting'],
    ['pin', s.open, 'Open trades'],
    ['star', s.rating === null ? '-' : s.rating.toFixed(1), 'My rating']
  ];

  const latest = h.latest.length
    ? `<div class="hgrid">${h.latest.map(p => `<article class="hcard">
        ${thumb(p)}
        <div class="hcard-body">
          <h3>${esc(p.title)}</h3>
          ${p.description ? `<p class="hcard-desc">${esc(p.description)}</p>` : ''}
          <div class="hcard-meta">
            <span class="bdg ${p.type}">${TL[p.type]}</span>
            <span class="price">${peso(p.ask)}</span>
          </div>
          <div class="hcard-foot">
            <span class="mut">by ${esc(p.owner_name)}</span>
            <a href="showcase.html#post-${p.id}">View →</a>
          </div>
        </div>
      </article>`).join('')}</div>`
    : emp('tag', 'No posts yet.');

  v.innerHTML = `<div class="homewrap">
    <section class="hero">
      <div>
        <h1>Hello, ${esc(u.name.split(' ')[0])}</h1>
        <p>Trade, sell, and showcase with verified PUP Lopez students.</p>
        <div class="hbtn">
          <a class="btn alt" href="showcase.html">Go to Showcase</a>
          <a class="tl" href="offers.html">My Offers</a>
        </div>
      </div>
      ${ic('store', 80)}
    </section>
    <div class="hstats">${st.map(x => stat(...x)).join('')}</div>
    <div class="hsec-head">
      <h2>Latest posts</h2>
      <a class="hsec-link" href="showcase.html">See all →</a>
    </div>
    ${latest}
  </div>`;
})();