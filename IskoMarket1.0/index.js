// ===================================================================
// index.js: home page
// Logged out: full landing page. Logged in: stat boxes + latest posts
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

  // Visitors who are not logged in: full landing page
  if (!u) {
    document.body.classList.add('landing');
    const feats = [
      ['shield', 'Verified students', 'Every account is checked against a proof of enrollment, so you only trade with real PUP Lopez students.'],
      ['repeat', 'Barter or buy', 'Swap items one on one, or sell at a price you set. You decide what works for you.'],
      ['store', 'Showcase', 'Show off your class projects and products to the whole campus.'],
      ['mail', 'Private chat', 'Message other students directly to agree on a meet-up.']
    ];
    const steps = [
      ['Create an account', 'Sign up with your student ID and upload your proof of enrollment.'],
      ['Get verified', 'An admin checks your details. You can log in once you are approved.'],
      ['Post or browse', 'List something to barter or sell, or look through what others posted.'],
      ['Trade safely', 'Send an offer, chat, meet on campus, then rate each other.']
    ];
    v.innerHTML = `<div class="land">
      <section class="lhero">
        <div class="lwrap lhero-in">
          <div class="lhero-text">
            <span class="lbadge">${ic('pin', 14)} PUP Lopez Campus</span>
            <h1>Trade, sell, and showcase with fellow students.</h1>
            <p>Isko Market is the campus trading platform made for PUP Lopez students. Barter, buy, sell, and show off your class products in one safe place.</p>
            <div class="lbtns">
              <a class="btn alt lbig" href="signup.html">Create account</a>
              <a class="lghost lbig" href="login.html">Log in</a>
            </div>
          </div>
        </div>
      </section>

      <section class="lwrap lsec">
        <h2 class="lh2">Why Isko Market?</h2>
        <div class="lfeats">${feats.map(([i, t, d]) => `<article class="lfeat">
          <span class="lic">${ic(i, 26)}</span>
          <h3>${t}</h3>
          <p>${d}</p>
        </article>`).join('')}</div>
      </section>

      <section class="lwrap lsec">
        <h2 class="lh2">How it works</h2>
        <ol class="lsteps">${steps.map(([t, d], n) => `<li>
          <span class="lnum">${n + 1}</span>
          <div><h3>${t}</h3><p>${d}</p></div>
        </li>`).join('')}</ol>
      </section>

      <section class="lwrap">
        <div class="lcta">
          <div>
            <h2>Ready to join the marketplace?</h2>
            <p>Create your free account and start trading today.</p>
          </div>
          <a class="btn alt lbig" href="signup.html">Create account</a>
        </div>
      </section>

      <footer class="lfoot">Isko Market · PUP Lopez Campus</footer>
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