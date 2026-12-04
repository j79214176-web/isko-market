const MIN_PASS = 8;
const MAX_FILE = 1.5 * 1024 * 1024;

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

function checkPassRules() {
  const p1 = $('su-pass').value;
  const p2 = $('su-pass2').value;
  const r1 = $('pass-rule');
  const r2 = $('pass2-rule');

  if (!p1) {
    r1.className = 'rule';
    r1.textContent = `Minimum ${MIN_PASS} characters.`;
  } else if (p1.length < MIN_PASS) {
    const need = MIN_PASS - p1.length;
    r1.className = 'rule bad';
    r1.textContent = `Too short — add ${need} more character${need === 1 ? '' : 's'} (minimum ${MIN_PASS}).`;
  } else {
    r1.className = 'rule ok';
    r1.textContent = `Password length looks good (${MIN_PASS}+ characters).`;
  }

  if (!p2) {
    r2.className = 'rule';
    r2.textContent = '';
  } else if (p1 !== p2) {
    r2.className = 'rule bad';
    r2.textContent = 'Passwords do not match.';
  } else {
    r2.className = 'rule ok';
    r2.textContent = 'Passwords match.';
  }
}

$('su-pass').addEventListener('input', checkPassRules);
$('su-pass2').addEventListener('input', checkPassRules);

$('su-photo').addEventListener('change', e => {
  const f = e.target.files[0];
  const prev = $('su-prev');
  if (!f) {
    prev.hidden = true;
    prev.removeAttribute('src');
    return;
  }
  if (!/^image\//.test(f.type)) {
    e.target.value = '';
    prev.hidden = true;
    return setMsg('msg', 'Profile photo must be an image file.');
  }
  if (f.size > MAX_FILE) {
    e.target.value = '';
    prev.hidden = true;
    return setMsg('msg', 'Profile photo is too large. Maximum is 1.5 MB.');
  }
  setMsg('msg', '');
  prev.src = URL.createObjectURL(f);
  prev.hidden = false;
});

$('su-proof').addEventListener('change', e => {
  const f = e.target.files[0];
  if (!f) return;
  if (!/^(image\/|application\/pdf$)/.test(f.type)) {
    e.target.value = '';
    return setMsg('msg', 'Proof of enrollment (COR) must be an image or PDF.');
  }
  if (f.size > MAX_FILE) {
    e.target.value = '';
    return setMsg('msg', 'Proof of enrollment is too large. Maximum is 1.5 MB.');
  }
  setMsg('msg', '');
});

$('f').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('su-name').value.trim();
  const email = $('su-email').value.trim().toLowerCase();
  const sid = $('su-id').value.trim();
  const program = $('su-program').value.trim();
  const photo = $('su-photo').files[0];
  const proof = $('su-proof').files[0];
  const pass = $('su-pass').value;
  const pass2 = $('su-pass2').value;

  if (!name || !email || !sid || !program || !proof || !pass || !pass2) {
    return setMsg('msg', 'Fill in all required fields.');
  }
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    $('su-email').focus();
    return setMsg('msg', 'Enter a valid email address.');
  }
  if (pass.length < MIN_PASS) {
    checkPassRules();
    $('su-pass').focus();
    return setMsg('msg', `Password must be at least ${MIN_PASS} characters.`);
  }
  if (pass !== pass2) {
    checkPassRules();
    $('su-pass2').focus();
    return setMsg('msg', 'Passwords do not match.');
  }
  if (proof.size > MAX_FILE) {
    return setMsg('msg', 'Proof of enrollment is too large. Maximum is 1.5 MB.');
  }
  if (photo && photo.size > MAX_FILE) {
    return setMsg('msg', 'Profile photo is too large. Maximum is 1.5 MB.');
  }

  const fd = new FormData();
  fd.append('name', name);
  fd.append('email', email);
  fd.append('sid', sid);
  fd.append('program', program);
  fd.append('password', pass);
  fd.append('proof', proof);
  if (photo) fd.append('photo', photo);

  const submit = e.submitter;
  if (submit) submit.disabled = true;
  setMsg('msg', '');

  try {
    const res = await fetch('/api/signup', { method: 'POST', body: fd });
    const out = await res.json();
    if (!res.ok) {
      if (submit) submit.disabled = false;
      return setMsg('msg', out.error || 'Could not create account.');
    }
    $('f').reset();
    $('su-prev').hidden = true;
    $('su-prev').removeAttribute('src');
    checkPassRules();
    if (submit) submit.disabled = false;
    setMsg('msg', 'Account created! Please wait for admin verification before logging in.', true);
  } catch (err) {
    if (submit) submit.disabled = false;
    setMsg('msg', 'Could not reach the server.');
  }
});