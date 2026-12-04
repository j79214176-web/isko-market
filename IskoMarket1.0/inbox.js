// ===================================================================
// inbox.js: private messages between students
//   - Left side: your chats (one row per person you talked to).
//   - Right side: the open conversation and a reply box.
//   - Chats are started from a post, a profile, or a trade
//     (those pages link to inbox.html?to=ID).
// Data comes from the server: /api/conversations and /api/messages/:id
// ===================================================================

let chatWith = 0;    // id of the user whose chat is open (0 = none)
let prefill = '';    // starter text for the reply box (when coming from a post)
let chats = [];      // the chat list from the server
let thread = null;   // the open conversation: { user, messages }


// ---------- Loading ----------

// Reload the open conversation (this also marks it as read), the chat list,
// and the unread dot in the top menu. Then redraw.
async function refresh() {
  if (chatWith) {
    try {
      thread = await api(`/api/messages/${chatWith}`);
    } catch (err) {
      thread = null;
      chatWith = 0;
      toast(err.message);
    }
  } else {
    thread = null;
  }
  try {
    chats = await api('/api/conversations');
  } catch (err) {
    chats = [];
  }
  await loadUnread();
  drawNav();
  render();
}

// Open the chat with user `uid`.
function chat(uid) {
  chatWith = +uid;
  refresh();
}


// ---------- Drawing the page ----------

function render() {
  const u = me();

  // A chat opened from a post or profile has no messages yet.
  // Add a placeholder so it still shows up in the list.
  const list = chats.slice();
  if (thread && !list.some(c => c.id == chatWith)) {
    list.unshift({ id: thread.user.id, name: thread.user.name, avatar_path: thread.user.avatar_path, text: 'No messages yet', mine: 0, unread: 0 });
  }

  // Left side: the list of chats
  const chatItems = list.length
    ? list.map(c => `<div class="ci ${c.id == chatWith ? 'on' : ''}" onclick="chat(${c.id})">
        ${avatar(c)}
        <div class="cm">
          <div class="cm-top">
            <b>${esc(c.name)}</b>
            ${c.unread ? `<i class="dot">${c.unread}</i>` : ''}
          </div>
          <p class="${c.unread ? 'unr' : ''}">${c.mine ? 'You: ' : ''}${esc(c.text)}</p>
        </div>
      </div>`).join('')
    : emp('mail', 'No chats yet. Tap "Message" on a post or profile to start one.');

  // Right side: the messages in the open chat
  let threadPanel = emp('mail', 'Select a chat to start messaging.');
  if (thread) {
    const messages = thread.messages.length
      ? thread.messages.map(m => `<div class="bub ${m.sender_id == u.id ? 'me' : ''}">${esc(m.text)}<small>${fmt(m.created_at)}</small></div>`).join('')
      : '<p class="empty">Say hi to start the conversation.</p>';

    threadPanel = `<div class="chead">
         <button type="button" class="backb" aria-label="Back to chats" onclick="chatWith=0;thread=null;render()">${ic('back')}</button>
         ${avatar(thread.user)}
         <div>
           <a href="profile.html?u=${thread.user.id}">${esc(thread.user.name)}</a>
           <small>${ic('shield', 12)} Private · Only you two can see this chat</small>
         </div>
       </div>
       <div class="cbody" id="cb">${messages}</div>
       <form class="reply" onsubmit="reply(event)"><input id="rt" autocomplete="off" placeholder="Write a message..." aria-label="Write a message" required><button class="btn sm" aria-label="Send message" title="Send">${ic('send', 16)}</button></form>`;
  }

  $('view').innerHTML = `<div class="chatwrap ${chatWith ? 'has' : ''}">
    <aside class="clist">
      <div class="clist-head">
        <h3>Chats</h3>
        <small class="mut">${list.length}</small>
      </div>
      ${chatItems}
    </aside>
    <section class="cthread">${threadPanel}</section>
  </div>`;

  // Scroll to the newest message.
  const cb = $('cb');
  if (cb) cb.scrollTop = cb.scrollHeight;

  // Put the cursor in the reply box. If we came from a post, fill in the
  // starter text once, then clear it so it is not reused.
  const rt = $('rt');
  if (rt) {
    if (prefill) {
      rt.value = prefill;
      prefill = '';
    }
    rt.focus();
  }
}


// ---------- Actions ----------

// Send the text in the reply box to the person whose chat is open.
async function reply(e) {
  e.preventDefault();
  const t = $('rt').value.trim();
  if (!t) return;
  try {
    await api('/api/messages', { method: 'POST', body: { to: chatWith, text: t } });
    await refresh();
  } catch (err) {
    toast(err.message);
  }
}


// ---------- Startup ----------

(async () => {
  const u = await boot('inbox.html');   // checks login and draws the top bar
  if (!u) return;

  // Admins have no inbox, so send them to the Admin page.
  if (u.role === 'admin') {
    location.href = 'admin.html';
    return;
  }

  // Links like inbox.html?to=3&post=10 open a chat directly.
  //   to   = the person to message
  //   post = the post the message is about (optional)
  const p = new URLSearchParams(location.search);
  const to = +p.get('to');

  if (to) {
    chatWith = to;
    if (p.get('post')) {
      try {
        const post = await api(`/api/posts/${+p.get('post')}`);
        prefill = `Hi! I'm interested in your post "${post.title}".`;
      } catch (err) { /* the post is gone, so no starter text */ }
    }
    history.replaceState(null, '', 'inbox.html');   // clean the ?to=... out of the address bar
  }

  refresh();
})();