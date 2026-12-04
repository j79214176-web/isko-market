const EYE_OPEN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF  = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

document.querySelectorAll('.pw-eye').forEach(btn => {
  btn.addEventListener('click', () => {
    const inp = $(btn.dataset.target);
    if (!inp) return;
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(show));
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    btn.title = show ? 'Hide password' : 'Show password';
    btn.innerHTML = show ? EYE_OFF : EYE_OPEN;
  });
});

(async () => {
  try {
    const res = await fetch('/api/me');
    if (res.ok) location.href = (await res.json()).role === 'admin' ? 'admin.html' : 'index.html';
  } catch (e) {}
})();

$('f').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('email').value.trim().toLowerCase();
  const pass = $('pass').value;

  if (!email || !pass) {
    setMsg('msg', 'Enter your email and password.');
    (!email ? $('email') : $('pass')).focus();
    return;
  }

  const submit = e.submitter;
  if (submit) submit.disabled = true;
  setMsg('msg', '');

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: pass })
    });
    const out = await res.json();
    if (!res.ok) {
      if (submit) submit.disabled = false;
      return setMsg('msg', out.error || 'Could not log in.');
    }
    location.href = out.role === 'admin' ? 'admin.html' : 'index.html';
  } catch (err) {
    if (submit) submit.disabled = false;
    setMsg('msg', 'Could not reach the server.');
  }
});

if (new URLSearchParams(location.search).get('deleted')) {
  setMsg('msg', 'Your account was deleted.', true);
}