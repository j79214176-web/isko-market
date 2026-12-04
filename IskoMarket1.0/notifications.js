// ===================================================================
// notifications.js: the person's notifications
// Everything comes from the server: GET /api/notifications
// ===================================================================

let NOTES = [];

// Ask the server, refresh the dot in the menu, then draw the page.
async function load() {
  try {
    NOTES = await api('/api/notifications');
  } catch (err) {
    NOTES = [];
    toast(err.message);
  }
  await loadUnread();
  drawNav();
  render();
}

function render() {
  const unread = NOTES.filter(n => !n.is_read).length;

  const list = NOTES.length
    ? `<div class="nlist">${NOTES.map(n => `<div class="note ${n.is_read ? '' : 'new'}" onclick="openNote(${n.id})">
        <span class="note-ic">${ic('bell', 16)}</span>
        <div class="note-body">
          <p>${esc(n.text)}</p>
          <small class="mut">${fmt(n.created_at)}</small>
        </div>
        ${n.is_read ? '' : '<span class="ndot" title="Unread"></span>'}
      </div>`).join('')}</div>`
    : emp('bell', 'No notifications yet.');

  $('view').innerHTML = `<div class="nwrap">
    <div class="nhead">
      <div class="nhead-title">
        <h2>Notifications</h2>
        ${unread ? `<span class="bdg pending">${unread} unread</span>` : ''}
      </div>
      <div class="nbtns">
        ${unread ? '<button type="button" class="ghost" onclick="readAll()">Mark all read</button>' : ''}
        ${NOTES.length ? '<button type="button" class="ghost" onclick="clearAll()">Clear all</button>' : ''}
      </div>
    </div>
    ${list}
  </div>`;
}


// ---------- Actions ----------

// Click a notification: mark it as read, then go to the page it is about.
async function openNote(id) {
  const n = NOTES.find(x => x.id == id);
  if (!n) return;
  try {
    if (!n.is_read) await api(`/api/notifications/${id}/read`, { method: 'POST' });
  } catch (err) { /* opening the page matters more than the mark */ }
  if (n.link) location.href = n.link;
  else load();
}

async function readAll() {
  try {
    await api('/api/notifications/read', { method: 'POST' });
    await load();
  } catch (err) {
    toast(err.message);
  }
}

async function clearAll() {
  try {
    await api('/api/notifications', { method: 'DELETE' });
    await load();
    toast('Notifications cleared.');
  } catch (err) {
    toast(err.message);
  }
}

(async () => {
  const u = await boot('notifications.html');
  if (!u) return;
  if (u.role === 'admin') {   
    location.href = 'admin.html';
    return;
  }
  load();
})();