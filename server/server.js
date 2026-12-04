require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const multer = require('multer');
const db = require('./db');


// ---------- File uploads ----------
// CORs are private (the server never serves them). Avatars are public.
const COR_DIR = path.join(__dirname, 'uploads', 'cor');
const AVATAR_DIR = path.join(__dirname, 'uploads', 'avatars');
fs.mkdirSync(COR_DIR, { recursive: true });
fs.mkdirSync(AVATAR_DIR, { recursive: true });

const POST_DIR = path.join(__dirname, 'uploads', 'posts');
fs.mkdirSync(POST_DIR, { recursive: true });

// Allowed file types. The extension comes from this list,
// never from the name the user uploaded.
const EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/pdf': '.pdf'
};

// Uploaded files are kept in the database (table stored_files), not on the server's disk.
// Render's free plan erases the disk on every deploy or restart, so files saved there disappear.
// Each file still gets a random name, and photos are still served from /avatars/... and /posts/...
const KIND = file =>
  file.fieldname === 'proof' ? 'cor'
    : (file.fieldname === 'image' || file.fieldname === 'images') ? 'post'
      : 'avatar';

const dbStorage = {
  _handleFile(req, file, cb) {
    const chunks = [];
    file.stream.on('data', c => chunks.push(c));
    file.stream.on('error', cb);
    file.stream.on('end', async () => {
      if (file.stream.truncated) return cb(new Error('File too large'));   // multer reports LIMIT_FILE_SIZE itself
      try {
        const name = crypto.randomUUID() + EXT[file.mimetype];
        const data = Buffer.concat(chunks);
        await db.query('INSERT INTO stored_files (name, kind, mime, data) VALUES (?, ?, ?, ?)',
          [name, KIND(file), file.mimetype, data]);
        cb(null, { filename: name, size: data.length });
      } catch (e) { cb(e); }
    });
  },
  _removeFile(req, file, cb) {
    db.query('DELETE FROM stored_files WHERE name = ?', [file.filename]).then(() => cb(null), cb);
  }
};

const upload = multer({
  storage: dbStorage,
  limits: { fileSize: 1.5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = file.fieldname === 'proof'
      ? file.mimetype in EXT                                   // COR: image or PDF
      : file.mimetype in EXT && file.mimetype !== 'application/pdf';   // avatar/post: image only
    cb(null, allowed);
  }
});

// Delete an avatar, post photo, or COR file (ignores errors and empty names).
// The first argument is kept so the calls elsewhere in this file did not need to change.
function removeFile(dir, name) {
  if (name) db.query('DELETE FROM stored_files WHERE name = ?', [path.basename(name)]).catch(() => {});
}

// Send a stored file. Returns false if it does not exist.
async function sendStored(res, kind, name, isPrivate) {
  const [[f]] = await db.query('SELECT mime, data FROM stored_files WHERE name = ? AND kind = ?',
    [path.basename(String(name)), kind]);
  if (!f) return false;
  res.set('Content-Type', f.mime);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', isPrivate ? 'private, no-store' : 'public, max-age=31536000, immutable');
  res.send(f.data);
  return true;
}


// ---------- App setup ----------
const app = express();
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false
}));

// Blocks a route unless someone is logged in
function requireLogin(req, res, next) {
  if (!req.session.uid) return res.status(401).json({ error: 'Not logged in' });
  next();
}


// ---------- Notifications helpers ----------

// Save a notification for a user. It never breaks the action that called it.
// An identical unread notification is not added twice (stops like/unlike spam).
async function notify(userId, text, link) {
  try {
    text = String(text).slice(0, 255);
    const [[dup]] = await db.query(
      'SELECT id FROM notifications WHERE user_id = ? AND text = ? AND is_read = FALSE LIMIT 1', [userId, text]);
    if (dup) return;
    await db.query('INSERT INTO notifications (user_id, text, link) VALUES (?, ?, ?)',
      [userId, text, link || null]);
  } catch (err) {
    console.error('notify failed:', err.message);
  }
}

// A user's name (for the text of a notification).
async function nameOf(id) {
  const [[u]] = await db.query('SELECT name FROM users WHERE id = ?', [id]);
  return u ? u.name : 'Someone';
}


// ---------- Test route ----------
app.get('/api/ping', async (req, res) => {
  const [rows] = await db.query('SELECT COUNT(*) AS n FROM categories');
  res.json(rows[0]);
});


// ---------- AUTH ----------
app.post('/api/signup',
  upload.fields([{ name: 'proof', maxCount: 1 }, { name: 'photo', maxCount: 1 }]),
  async (req, res) => {
    try {
      const { name, email, sid, program, password } = req.body;
      const proof = req.files?.proof?.[0];
      const photo = req.files?.photo?.[0];
      // If signup fails, do not keep the files that were just uploaded.
      const dropUploads = () => { removeFile(null, proof && proof.filename); removeFile(null, photo && photo.filename); };
      if (!name || !email || !sid || !program || !password || !proof) {
        dropUploads();
        return res.status(400).json({ error: 'Fill in all required fields.' });
      }
      if (password.length < 8) {
        dropUploads();
        return res.status(400).json({ error: 'Password must be at least 8 characters.' });
      }

      const hash = await bcrypt.hash(password, 10);
      await db.query(
        `INSERT INTO users (name, email, student_id, program, password_hash, cor_path, avatar_path)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [name, email.toLowerCase(), sid, program, hash, proof.filename, photo ? photo.filename : null]
      );
      res.json({ ok: true });
    } catch (err) {
      removeFile(null, req.files?.proof?.[0]?.filename);
      removeFile(null, req.files?.photo?.[0]?.filename);
      if (err.code === 'ER_DUP_ENTRY')
        return res.status(409).json({ error: 'Email or student ID already registered.' });
      console.error(err);
      res.status(500).json({ error: 'Server error' });
    }
  });

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const [rows] = await db.query('SELECT * FROM users WHERE email = ?', [String(email || '').toLowerCase()]);
    const u = rows[0];
    if (!u || !(await bcrypt.compare(String(password || ''), u.password_hash)))
      return res.status(401).json({ error: 'Wrong email or password.' });
    if (u.status === 'pending')   return res.status(403).json({ error: 'Your account is waiting for admin verification.' });
    if (u.status === 'rejected')  return res.status(403).json({ error: 'Your verification was rejected.' });
    if (u.status === 'suspended') return res.status(403).json({ error: 'Your account is suspended.' });
    req.session.uid = u.id;
    req.session.role = u.role;
    res.json({ ok: true, role: u.role });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/me', requireLogin, async (req, res) => {
  const [rows] = await db.query(
    'SELECT id, name, email, student_id, program, bio, avatar_path, role, status FROM users WHERE id = ?',
    [req.session.uid]);
  if (!rows.length) return res.status(401).json({ error: 'Not logged in' });
  res.json(rows[0]);
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});


// ---------- PROFILE ----------

// Everything the profile page needs, in one request.
app.get('/api/users/:id/profile', requireLogin, async (req, res) => {
  const id = Number(req.params.id);

  const [[user]] = await db.query(
    'SELECT id, name, program, bio, avatar_path, role, status, created_at FROM users WHERE id = ?', [id]);
  // Admins and unverified accounts have no public profile.
  if (!user || user.role === 'admin' || user.status !== 'verified')
    return res.status(404).json({ error: 'That profile does not exist.' });

  const [posts] = await db.query(
    `SELECT p.id, p.title, p.type, p.ask, c.name AS cat
       FROM posts p JOIN categories c ON c.id = p.category_id
      WHERE p.owner_id = ? AND p.status = 'active'
      ORDER BY p.created_at DESC`, [id]);

  const [reviews] = await db.query(
    `SELECT r.id, r.rating, r.comment, u.name AS from_name
       FROM reviews r JOIN users u ON u.id = r.reviewer_id
      WHERE r.reviewed_user_id = ? AND r.hidden = FALSE
      ORDER BY r.id DESC`, [id]);

  const [[done]] = await db.query(
    `SELECT COUNT(*) AS n FROM offers
      WHERE status = 'completed' AND (from_user_id = ? OR to_user_id = ?)`, [id, id]);

  res.json({ ...user, posts, reviews, completed: done.n });
});

// Save my bio.
app.post('/api/me/bio', requireLogin, async (req, res) => {
  const bio = String(req.body.bio || '').trim().slice(0, 160);
  await db.query('UPDATE users SET bio = ? WHERE id = ?', [bio, req.session.uid]);
  res.json({ ok: true });
});

// Change my photo.
app.post('/api/me/avatar', requireLogin, upload.single('photo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose an image (JPG, PNG, GIF or WebP).' });
  const [[old]] = await db.query('SELECT avatar_path FROM users WHERE id = ?', [req.session.uid]);
  await db.query('UPDATE users SET avatar_path = ? WHERE id = ?', [req.file.filename, req.session.uid]);
  removeFile(AVATAR_DIR, old && old.avatar_path);   // delete the previous photo
  res.json({ ok: true, avatar_path: req.file.filename });
});

// Remove my photo.
app.delete('/api/me/avatar', requireLogin, async (req, res) => {
  const [[old]] = await db.query('SELECT avatar_path FROM users WHERE id = ?', [req.session.uid]);
  await db.query('UPDATE users SET avatar_path = NULL WHERE id = ?', [req.session.uid]);
  removeFile(AVATAR_DIR, old && old.avatar_path);
  res.json({ ok: true });
});

// Delete my account (needs my password).
// The database's ON DELETE CASCADE removes my posts, offers, messages, reviews and reports.
app.post('/api/me/delete', requireLogin, async (req, res) => {
  const [[u]] = await db.query(
    'SELECT password_hash, role, avatar_path, cor_path FROM users WHERE id = ?', [req.session.uid]);
  if (!u || u.role === 'admin') return res.status(403).json({ error: 'This account cannot be deleted.' });
  if (!(await bcrypt.compare(String(req.body.password || ''), u.password_hash)))
    return res.status(401).json({ error: 'Wrong password. Your account was not deleted.' });

  const [myPosts] = await db.query('SELECT photo_path FROM posts WHERE owner_id = ?', [req.session.uid]);
  const [myImgs] = await db.query(
    'SELECT pi.image_path FROM post_images pi JOIN posts p ON p.id = pi.post_id WHERE p.owner_id = ?',
    [req.session.uid]);
  await db.query('DELETE FROM users WHERE id = ?', [req.session.uid]);
  removeFile(AVATAR_DIR, u.avatar_path);
  removeFile(COR_DIR, u.cor_path);
  const files = new Set([
    ...myPosts.map(p => p.photo_path).filter(Boolean),
    ...myImgs.map(im => im.image_path).filter(Boolean)
  ]);
  files.forEach(name => removeFile(POST_DIR, name));
  req.session.destroy(() => res.json({ ok: true }));
});

// Report a user (and optionally a post).
app.post('/api/reports', requireLogin, async (req, res) => {
  const { userId, postId, reason } = req.body;
  const text = String(reason || '').trim().slice(0, 300);
  if (!text) return res.status(400).json({ error: 'Please give a reason.' });
  await db.query(
    'INSERT INTO reports (reporter_id, reported_user_id, reported_post_id, reason) VALUES (?, ?, ?, ?)',
    [req.session.uid, userId || null, postId || null, text]);
  res.json({ ok: true });
});

// ---------- HOME ----------

// Numbers for the stat boxes, plus the 3 newest posts.
app.get('/api/home', requireLogin, async (req, res) => {
  const uid = req.session.uid;
  const count = async (sql, params = []) => (await db.query(sql, params))[0][0].n;

  let stats;
  if (req.session.role === 'admin') {
    stats = {
      pending:  await count(`SELECT COUNT(*) AS n FROM users WHERE status = 'pending'`),
      students: await count(`SELECT COUNT(*) AS n FROM users WHERE role = 'user' AND status = 'verified'`),
      posts:    await count(`SELECT COUNT(*) AS n FROM posts WHERE status = 'active'`),
      reports:  await count(`SELECT COUNT(*) AS n FROM reports WHERE status = 'open'`),
      trades:   await count(`SELECT COUNT(*) AS n FROM offers WHERE status = 'completed'`)
    };
  } else {
    const [[r]] = await db.query(
      'SELECT AVG(rating) AS v FROM reviews WHERE reviewed_user_id = ? AND hidden = FALSE', [uid]);
    stats = {
      posts:  await count(`SELECT COUNT(*) AS n FROM posts WHERE owner_id = ? AND status = 'active'`, [uid]),
      offers: await count(`SELECT COUNT(*) AS n FROM offers WHERE to_user_id = ? AND status = 'pending'`, [uid]),
      open:   await count(
        `SELECT COUNT(*) AS n FROM offers
          WHERE status = 'accepted' AND (from_user_id = ? OR to_user_id = ?)`, [uid, uid]),
      rating: r.v === null ? null : Number(r.v)
    };
  }

  const [rows] = await db.query(
    `SELECT p.id, p.title, p.description, p.type, p.ask, p.photo_path,
            c.name AS cat, u.name AS owner_name
       FROM posts p
       JOIN categories c ON c.id = p.category_id
       JOIN users u ON u.id = p.owner_id
      WHERE p.status = 'active'
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT 3`);
  const latest = rows.map(p => ({ ...p, photo: p.photo_path ? '/posts/' + p.photo_path : '' }));

  res.json({ stats, latest });
});

// ---------- POSTS (showcase) ----------

// All posts the person may see, with images, likes, comments and owner info.
app.get('/api/posts', requireLogin, async (req, res) => {
  const uid = req.session.uid;
  const adm = req.session.role === 'admin' ? 1 : 0;

  const [rows] = await db.query(
    `SELECT p.id, p.owner_id, p.title, p.description, p.type, p.ask, p.photo_path,
            p.qty, p.status, p.created_at,
            c.name AS cat, u.name AS owner_name, u.avatar_path AS owner_avatar,
            (SELECT AVG(r.rating) FROM reviews r
              WHERE r.reviewed_user_id = p.owner_id AND r.hidden = FALSE) AS owner_rating,
            (SELECT COUNT(*) FROM reviews r
              WHERE r.reviewed_user_id = p.owner_id AND r.hidden = FALSE) AS owner_reviews,
            (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS likes,
            EXISTS(SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked,
            EXISTS(SELECT 1 FROM saved_posts s WHERE s.post_id = p.id AND s.user_id = ?) AS saved
       FROM posts p
       JOIN categories c ON c.id = p.category_id
       JOIN users u ON u.id = p.owner_id
      WHERE (? = 1 OR p.status IN ('active', 'sold', 'traded'))
      ORDER BY p.created_at DESC, p.id DESC`, [uid, uid, adm]);

  const [imgs] = await db.query(
    'SELECT post_id, image_path FROM post_images ORDER BY sort_order ASC, id ASC'
  );
  const imgsByPost = {};
  imgs.forEach(im => (imgsByPost[im.post_id] = imgsByPost[im.post_id] || []).push('/posts/' + im.image_path));

  const [comments] = await db.query(
    `SELECT c.id, c.post_id, c.user_id AS by_id, c.text, c.created_at,
            u.name AS by_name, u.avatar_path AS by_avatar
       FROM post_comments c JOIN users u ON u.id = c.user_id
      ORDER BY c.id`);
  const byPost = {};
  comments.forEach(c => (byPost[c.post_id] = byPost[c.post_id] || []).push(c));

  res.json(rows.map(p => {
    const images = imgsByPost[p.id] && imgsByPost[p.id].length
      ? imgsByPost[p.id]
      : (p.photo_path ? ['/posts/' + p.photo_path] : []);
    return {
      id: p.id,
      owner: p.owner_id,
      owner_name: p.owner_name,
      owner_avatar: p.owner_avatar,
      owner_rating: p.owner_rating === null ? null : Number(p.owner_rating),
      owner_reviews: p.owner_reviews,
      title: p.title,
      description: p.description || '',
      type: p.type,
      ask: p.ask,
      cat: p.cat,
      qty: p.qty,
      status: p.status,
      photo: images[0] || '',
      images,
      ts: p.created_at,
      likes: p.likes,
      liked: !!p.liked,
      saved: !!p.saved,
      comments: byPost[p.id] || []
    };
  }));
});


// ---------- MESSAGES ----------

// The chat list: one row per person I talked to, with the last message and unread count.
app.get('/api/conversations', requireLogin, async (req, res) => {
  const uid = req.session.uid;
  const [rows] = await db.query(
    `SELECT u.id, u.name, u.avatar_path, m.text, m.created_at,
            (m.sender_id = ?) AS mine,
            (SELECT COUNT(*) FROM messages x
              WHERE x.sender_id = u.id AND x.receiver_id = ? AND x.is_read = FALSE) AS unread
       FROM messages m
       JOIN users u ON u.id = IF(m.sender_id = ?, m.receiver_id, m.sender_id)
      WHERE m.id IN (
        SELECT MAX(id) FROM messages
         WHERE sender_id = ? OR receiver_id = ?
         GROUP BY IF(sender_id = ?, receiver_id, sender_id))
      ORDER BY m.id DESC`,
    [uid, uid, uid, uid, uid, uid]);
  res.json(rows);
});

// One conversation. Opening it marks their messages to me as read.
app.get('/api/messages/:uid', requireLogin, async (req, res) => {
  const me = req.session.uid;
  const other = Number(req.params.uid);
  const [[user]] = await db.query(
    `SELECT id, name, avatar_path FROM users
      WHERE id = ? AND role = 'user' AND status = 'verified'`, [other]);
  if (!user) return res.status(404).json({ error: 'That user does not exist.' });

  await db.query(
    'UPDATE messages SET is_read = TRUE WHERE sender_id = ? AND receiver_id = ?', [other, me]);
  const [messages] = await db.query(
    `SELECT id, sender_id, text, created_at FROM messages
      WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
      ORDER BY id`, [me, other, other, me]);
  res.json({ user, messages });
});

// Send a message.
app.post('/api/messages', requireLogin, async (req, res) => {
  const to = Number(req.body.to);
  const text = String(req.body.text || '').trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Write a message first.' });
  if (to === req.session.uid) return res.status(400).json({ error: 'You cannot message yourself.' });
  const [[user]] = await db.query(
    `SELECT id FROM users WHERE id = ? AND role = 'user' AND status = 'verified'`, [to]);
  if (!user) return res.status(404).json({ error: 'That user does not exist.' });
  await db.query(
    'INSERT INTO messages (sender_id, receiver_id, text) VALUES (?, ?, ?)',
    [req.session.uid, to, text]);
  res.json({ ok: true });
});

// How many unread messages I have (for the dot in the top menu).
app.get('/api/unread', requireLogin, async (req, res) => {
  const [[row]] = await db.query(
    'SELECT COUNT(*) AS n FROM messages WHERE receiver_id = ? AND is_read = FALSE', [req.session.uid]);
  const [[nt]] = await db.query(
    'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = FALSE', [req.session.uid]);
  res.json({ n: row.n, notifs: nt.n });
});

// ---------- POSTS: one post, create, edit, delete ----------

// Finds the post in the URL, or answers 404 and returns null.
async function postRow(req, res) {
  const [[p]] = await db.query('SELECT * FROM posts WHERE id = ?', [Number(req.params.id)]);
  if (!p) res.status(404).json({ error: 'That post no longer exists.' });
  return p || null;
}
// Same, but also checks that the post is mine.
async function ownPost(req, res) {
  const p = await postRow(req, res);
  if (!p) return null;
  if (p.owner_id !== req.session.uid) {
    res.status(403).json({ error: 'This is not your post.' });
    return null;
  }
  return p;
}

// Just the title (used by the inbox to write "I'm interested in your post").
app.get('/api/posts/:id', requireLogin, async (req, res) => {
  const p = await postRow(req, res);
  if (!p) return;
  res.json({ id: p.id, title: p.title });
});

// Create a post (students only). Up to 5 photos, optional.
app.post('/api/posts', requireLogin, upload.array('images', 5), async (req, res) => {
  const files = req.files || [];
  const fail = (code, msg) => {
    files.forEach(f => removeFile(POST_DIR, f.filename));
    return res.status(code).json({ error: msg });
  };
  if (req.session.role !== 'user') return fail(403, 'Only students can post.');

  const title = String(req.body.title || '').trim().slice(0, 120);
  const description = String(req.body.description || '').trim().slice(0, 2000);
  const ask = String(req.body.ask || '').trim().slice(0, 120);
  const type = req.body.type;
  const qty = Math.max(1, parseInt(req.body.qty, 10) || 1);
  const [[cat]] = await db.query('SELECT id FROM categories WHERE name = ?', [req.body.cat]);

  if (!title || !ask || !cat || !['barter', 'sell', 'project'].includes(type))
    return fail(400, 'Fill in the title, category, type and price.');

  const cover = files[0] ? files[0].filename : null;
  const [result] = await db.query(
    `INSERT INTO posts (owner_id, category_id, title, description, type, ask, photo_path, qty)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [req.session.uid, cat.id, title, description, type, ask, cover, qty]);

  const postId = result.insertId;
  for (let i = 0; i < files.length; i++) {
    await db.query(
      'INSERT INTO post_images (post_id, image_path, sort_order) VALUES (?, ?, ?)',
      [postId, files[i].filename, i]
    );
  }

  res.json({ ok: true });
});

// Edit my post.
app.post('/api/posts/:id/edit', requireLogin, async (req, res) => {
  const p = await ownPost(req, res);
  if (!p) return;
  const title = String(req.body.title || '').trim().slice(0, 120);
  const ask = String(req.body.ask || '').trim().slice(0, 120);
  const description = String(req.body.description || '').trim().slice(0, 2000);
  const qty = Math.max(1, parseInt(req.body.qty, 10) || 1);
  if (!title || !ask) return res.status(400).json({ error: 'Title and price cannot be empty.' });
  await db.query('UPDATE posts SET title = ?, ask = ?, description = ?, qty = ? WHERE id = ?',
    [title, ask, description, qty, p.id]);
  res.json({ ok: true });
});

// Mark my post as sold, or make it active again.
app.post('/api/posts/:id/sold', requireLogin, async (req, res) => {
  const p = await ownPost(req, res);
  if (!p) return;
  await db.query(`UPDATE posts SET status = 'sold', qty = 0 WHERE id = ?`, [p.id]);
  res.json({ ok: true });
});
app.post('/api/posts/:id/reopen', requireLogin, async (req, res) => {
  const p = await ownPost(req, res);
  if (!p) return;
  await db.query(`UPDATE posts SET status = 'active', qty = GREATEST(qty, 1) WHERE id = ? AND status = 'sold'`, [p.id]);
  res.json({ ok: true });
});

// Admin: hide or unhide any post.
app.post('/api/posts/:id/hide', requireLogin, async (req, res) => {
  if (req.session.role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
  const p = await postRow(req, res);
  if (!p) return;
  await db.query(`UPDATE posts SET status = IF(status = 'hidden', 'active', 'hidden') WHERE id = ?`, [p.id]);
  // (hidden posts cannot be opened in Showcase, so only "visible again" gets a link)
  const wasHidden = p.status === 'hidden';
  await notify(p.owner_id, wasHidden
    ? `An admin made your post "${p.title}" visible again.`
    : `An admin hid your post "${p.title}".`, wasHidden ? `showcase.html#post-${p.id}` : null);
  res.json({ ok: true });
});

// Delete a post (the owner or an admin).
app.delete('/api/posts/:id', requireLogin, async (req, res) => {
  const p = await postRow(req, res);
  if (!p) return;
  if (p.owner_id !== req.session.uid && req.session.role !== 'admin')
    return res.status(403).json({ error: 'This is not your post.' });
  const [extraImgs] = await db.query('SELECT image_path FROM post_images WHERE post_id = ?', [p.id]);
  await db.query('DELETE FROM posts WHERE id = ?', [p.id]);
  const files = new Set([p.photo_path, ...extraImgs.map(im => im.image_path)].filter(Boolean));
  files.forEach(name => removeFile(POST_DIR, name));
  if (p.owner_id !== req.session.uid)
    await notify(p.owner_id, `An admin removed your post "${p.title}".`, null);
  res.json({ ok: true });
});

// Like / unlike.
app.post('/api/posts/:id/like', requireLogin, async (req, res) => {
  const p = await postRow(req, res);
  if (!p) return;
  const [r] = await db.query('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?', [p.id, req.session.uid]);
  if (!r.affectedRows) {
    await db.query('INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)', [p.id, req.session.uid]);
    if (p.owner_id !== req.session.uid)
      await notify(p.owner_id, `${await nameOf(req.session.uid)} liked your post "${p.title}".`, `showcase.html#post-${p.id}`);
  }
  res.json({ ok: true });
});

// Save / unsave (bookmark).
app.post('/api/posts/:id/save', requireLogin, async (req, res) => {
  const p = await postRow(req, res);
  if (!p) return;
  const [r] = await db.query('DELETE FROM saved_posts WHERE post_id = ? AND user_id = ?', [p.id, req.session.uid]);
  if (!r.affectedRows)
    await db.query('INSERT INTO saved_posts (post_id, user_id) VALUES (?, ?)', [p.id, req.session.uid]);
  res.json({ ok: true });
});

// Comments.
app.post('/api/posts/:id/comments', requireLogin, async (req, res) => {
  const p = await postRow(req, res);
  if (!p) return;
  const text = String(req.body.text || '').trim().slice(0, 500);
  if (!text) return res.status(400).json({ error: 'Write a comment first.' });
  await db.query('INSERT INTO post_comments (post_id, user_id, text) VALUES (?, ?, ?)',
    [p.id, req.session.uid, text]);
  if (p.owner_id !== req.session.uid)
    await notify(p.owner_id, `${await nameOf(req.session.uid)} commented on your post "${p.title}".`, `showcase.html#post-${p.id}`);
  res.json({ ok: true });
});
app.delete('/api/comments/:id', requireLogin, async (req, res) => {
  const [[c]] = await db.query('SELECT user_id FROM post_comments WHERE id = ?', [Number(req.params.id)]);
  if (!c) return res.status(404).json({ error: 'That comment no longer exists.' });
  if (c.user_id !== req.session.uid && req.session.role !== 'admin')
    return res.status(403).json({ error: 'This is not your comment.' });
  await db.query('DELETE FROM post_comments WHERE id = ?', [Number(req.params.id)]);
  res.json({ ok: true });
});


// ---------- OFFERS (an offer is the whole deal, from proposal to rating) ----------
// Statuses: pending -> accepted -> completed   (or rejected / cancelled)

// Send a trade offer on a post. The owner also gets a message about it.
app.post('/api/posts/:id/offers', requireLogin, async (req, res) => {
  if (req.session.role !== 'user') return res.status(403).json({ error: 'Only students can send offers.' });
  const p = await postRow(req, res);
  if (!p) return;
  if (p.status !== 'active') return res.status(400).json({ error: 'That post is no longer available.' });
  if (p.owner_id === req.session.uid) return res.status(400).json({ error: 'This is your own post.' });
  const text = String(req.body.text || '').trim().slice(0, 300);
  if (!text) return res.status(400).json({ error: 'Write your offer first.' });

  await db.query('INSERT INTO offers (post_id, from_user_id, to_user_id, text) VALUES (?, ?, ?, ?)',
    [p.id, req.session.uid, p.owner_id, text]);
  await db.query('INSERT INTO messages (sender_id, receiver_id, text) VALUES (?, ?, ?)',
    [req.session.uid, p.owner_id, `Trade offer for "${p.title}": ${text}`.slice(0, 1000)]);
  await notify(p.owner_id, `${await nameOf(req.session.uid)} sent you an offer on "${p.title}".`, 'offers.html');
  res.json({ ok: true });
});

// My offers (sent and received) and the reviews about me. Admins see all offers.
app.get('/api/offers', requireLogin, async (req, res) => {
  const uid = req.session.uid;
  const adm = req.session.role === 'admin' ? 1 : 0;

  const [offers] = await db.query(
    `SELECT o.id, o.post_id, p.title AS post_title, o.from_user_id, uf.name AS from_name,
            o.to_user_id, ut.name AS to_name, o.text, o.meetup, o.status, o.created_at,
            EXISTS(SELECT 1 FROM reviews r WHERE r.offer_id = o.id AND r.reviewer_id = ?) AS rated
       FROM offers o
       JOIN posts p  ON p.id  = o.post_id
       JOIN users uf ON uf.id = o.from_user_id
       JOIN users ut ON ut.id = o.to_user_id
      WHERE (? = 1 OR o.from_user_id = ? OR o.to_user_id = ?)
      ORDER BY o.id DESC`, [uid, adm, uid, uid]);

  const [reviews] = await db.query(
    `SELECT r.id, r.rating, r.comment, u.name AS from_name
       FROM reviews r JOIN users u ON u.id = r.reviewer_id
      WHERE r.reviewed_user_id = ? AND r.hidden = FALSE
      ORDER BY r.id DESC`, [uid]);

  res.json({ offers: offers.map(o => ({ ...o, rated: !!o.rated })), reviews });
});

// Finds the offer in the URL and works out who is who.
async function offerRow(req, res) {
  const [[o]] = await db.query(
    `SELECT o.*, p.title AS post_title FROM offers o JOIN posts p ON p.id = o.post_id WHERE o.id = ?`,
    [Number(req.params.id)]);
  if (!o) {
    res.status(404).json({ error: 'That offer no longer exists.' });
    return null;
  }
  const me = req.session.uid;
  o.mine = o.from_user_id === me || o.to_user_id === me;   // I am one of the two traders
  o.admin = req.session.role === 'admin';
  o.other = o.from_user_id === me ? o.to_user_id : o.from_user_id;
  if (!o.mine && !o.admin) {
    res.status(403).json({ error: 'This is not your offer.' });
    return null;
  }
  return o;
}

// The person who received the offer accepts it. The post is marked as traded.
app.post('/api/offers/:id/accept', requireLogin, async (req, res) => {
  const o = await offerRow(req, res);
  if (!o) return;
  if (o.to_user_id !== req.session.uid) return res.status(403).json({ error: 'This offer is not for you.' });
  const [r] = await db.query(`UPDATE offers SET status = 'accepted' WHERE id = ? AND status = 'pending'`, [o.id]);
  if (!r.affectedRows) return res.status(400).json({ error: 'This offer is no longer pending.' });

  await db.query(`UPDATE posts SET status = 'traded' WHERE id = ?`, [o.post_id]);
  await db.query('INSERT INTO messages (sender_id, receiver_id, text) VALUES (?, ?, ?)',
    [req.session.uid, o.from_user_id,
     `I accepted your offer for "${o.post_title}". Let's agree on a meet-up here.`.slice(0, 1000)]);
  await notify(o.from_user_id, `${await nameOf(req.session.uid)} accepted your offer on "${o.post_title}". Set a meet-up next.`, 'offers.html');
  res.json({ ok: true });
});

// The person who received the offer rejects it.
app.post('/api/offers/:id/reject', requireLogin, async (req, res) => {
  const o = await offerRow(req, res);
  if (!o) return;
  if (o.to_user_id !== req.session.uid) return res.status(403).json({ error: 'This offer is not for you.' });
  const [r] = await db.query(`UPDATE offers SET status = 'rejected' WHERE id = ? AND status = 'pending'`, [o.id]);
  if (!r.affectedRows) return res.status(400).json({ error: 'This offer is no longer pending.' });
  await notify(o.from_user_id, `${await nameOf(req.session.uid)} rejected your offer on "${o.post_title}".`, 'offers.html');
  res.json({ ok: true });
});

// Cancel. A pending offer: the sender or an admin. An accepted one: either trader or an admin.
app.post('/api/offers/:id/cancel', requireLogin, async (req, res) => {
  const o = await offerRow(req, res);
  if (!o) return;
  const allowed = o.admin
    || (o.status === 'pending' && o.from_user_id === req.session.uid)
    || (o.status === 'accepted' && o.mine);
  if (!allowed) return res.status(403).json({ error: 'You cannot cancel this offer.' });
  const [r] = await db.query(
    `UPDATE offers SET status = 'cancelled' WHERE id = ? AND status IN ('pending', 'accepted')`, [o.id]);
  if (!r.affectedRows) return res.status(400).json({ error: 'This offer is already closed.' });
  // Tell the other trader (both, if an admin cancelled it).
  const who = o.admin ? 'An admin' : await nameOf(req.session.uid);
  for (const id of [o.from_user_id, o.to_user_id].filter(id => id !== req.session.uid))
    await notify(id, `${who} cancelled the offer on "${o.post_title}".`, 'offers.html');
  res.json({ ok: true });
});

// Set the meet-up place and time. The other trader gets a message.
app.post('/api/offers/:id/meetup', requireLogin, async (req, res) => {
  const o = await offerRow(req, res);
  if (!o) return;
  if (!o.mine) return res.status(403).json({ error: 'Only the two traders can set the meet-up.' });
  if (o.status !== 'accepted') return res.status(400).json({ error: 'Accept the offer first.' });
  const meetup = String(req.body.meetup || '').trim().slice(0, 200);
  if (!meetup) return res.status(400).json({ error: 'Enter a place, date and time.' });

  await db.query('UPDATE offers SET meetup = ? WHERE id = ?', [meetup, o.id]);
  await db.query('INSERT INTO messages (sender_id, receiver_id, text) VALUES (?, ?, ?)',
    [req.session.uid, o.other, `Meet-up set for "${o.post_title}": ${meetup}`.slice(0, 1000)]);
  await notify(o.other, `${await nameOf(req.session.uid)} set the meet-up for "${o.post_title}": ${meetup}`, 'offers.html');
  res.json({ ok: true });
});

// Mark as completed (one of the two traders).
app.post('/api/offers/:id/complete', requireLogin, async (req, res) => {
  const o = await offerRow(req, res);
  if (!o) return;
  if (!o.mine) return res.status(403).json({ error: 'Only the two traders can do this.' });
  const [r] = await db.query(`UPDATE offers SET status = 'completed' WHERE id = ? AND status = 'accepted'`, [o.id]);
  if (!r.affectedRows) return res.status(400).json({ error: 'This offer is not in progress.' });
  await notify(o.other, `${await nameOf(req.session.uid)} marked the trade for "${o.post_title}" as completed. You can rate them now.`, 'offers.html');
  res.json({ ok: true });
});

// Rate the other trader (only after the trade is completed, once).
app.post('/api/offers/:id/review', requireLogin, async (req, res) => {
  const o = await offerRow(req, res);
  if (!o) return;
  if (!o.mine) return res.status(403).json({ error: 'Only the two traders can rate each other.' });
  if (o.status !== 'completed') return res.status(400).json({ error: 'You can rate after the trade is completed.' });
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5)
    return res.status(400).json({ error: 'Choose 1 to 5 stars.' });
  const comment = String(req.body.comment || '').trim().slice(0, 300);
  try {
    await db.query(
      'INSERT INTO reviews (offer_id, reviewer_id, reviewed_user_id, rating, comment) VALUES (?, ?, ?, ?, ?)',
      [o.id, req.session.uid, o.other, rating, comment]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'You already rated this trade.' });
    throw err;
  }
  await notify(o.other, `${await nameOf(req.session.uid)} rated you ${rating} star${rating === 1 ? '' : 's'} for "${o.post_title}".`, 'offers.html');
  res.json({ ok: true });
});


// ---------- NOTIFICATIONS ----------

// My latest notifications.
app.get('/api/notifications', requireLogin, async (req, res) => {
  const [rows] = await db.query(
    `SELECT id, text, link, is_read, created_at FROM notifications
      WHERE user_id = ? ORDER BY id DESC LIMIT 50`, [req.session.uid]);
  res.json(rows.map(n => ({ ...n, is_read: !!n.is_read })));
});

// Mark all as read.
app.post('/api/notifications/read', requireLogin, async (req, res) => {
  await db.query('UPDATE notifications SET is_read = TRUE WHERE user_id = ?', [req.session.uid]);
  res.json({ ok: true });
});

// Mark one as read.
app.post('/api/notifications/:id/read', requireLogin, async (req, res) => {
  await db.query('UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?',
    [Number(req.params.id), req.session.uid]);
  res.json({ ok: true });
});

// Clear all of mine.
app.delete('/api/notifications', requireLogin, async (req, res) => {
  await db.query('DELETE FROM notifications WHERE user_id = ?', [req.session.uid]);
  res.json({ ok: true });
});


// ---------- ADMIN ----------

// Blocks a route unless the person is an admin (use after requireLogin).
function requireAdmin(req, res, next) {
  if (req.session.role !== 'admin') return res.status(403).json({ error: 'Admins only.' });
  next();
}

// All student accounts (the Verify and Users tabs).
app.get('/api/admin/users', requireLogin, requireAdmin, async (req, res) => {
  const [rows] = await db.query(
    `SELECT id, name, email, student_id, program, status, cor_path, created_at
       FROM users WHERE role = 'user'
      ORDER BY (status = 'pending') DESC, id DESC`);
  res.json(rows.map(u => ({
    id: u.id, name: u.name, email: u.email, student_id: u.student_id,
    program: u.program, status: u.status, created_at: u.created_at,
    cor: !u.cor_path ? null : u.cor_path.toLowerCase().endsWith('.pdf') ? 'pdf' : 'image'
  })));
});

// Approve, reject, suspend or reactivate an account.
app.post('/api/admin/users/:id/status', requireLogin, requireAdmin, async (req, res) => {
  const status = req.body.status;
  if (!['verified', 'rejected', 'suspended'].includes(status))
    return res.status(400).json({ error: 'Invalid status.' });
  const id = Number(req.params.id);
  const [[u]] = await db.query(`SELECT id FROM users WHERE id = ? AND role = 'user'`, [id]);
  if (!u) return res.status(404).json({ error: 'That user does not exist.' });
  await db.query('UPDATE users SET status = ? WHERE id = ?', [status, id]);
  res.json({ ok: true });
});

// Show a student's COR. The files are private, so only admins can open them.
app.get('/api/admin/users/:id/cor', requireLogin, requireAdmin, async (req, res) => {
  const [[u]] = await db.query('SELECT cor_path FROM users WHERE id = ?', [Number(req.params.id)]);
  if (!u || !u.cor_path) return res.status(404).json({ error: 'No COR on file.' });
  if (!(await sendStored(res, 'cor', u.cor_path, true)))
    res.status(404).json({ error: 'The COR file is missing.' });
});

// Delete an account and everything tied to it (the database cascades the rows).
app.delete('/api/admin/users/:id', requireLogin, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const [[u]] = await db.query(
    `SELECT avatar_path, cor_path FROM users WHERE id = ? AND role = 'user'`, [id]);
  if (!u) return res.status(404).json({ error: 'That user does not exist.' });
  const [posts] = await db.query('SELECT photo_path FROM posts WHERE owner_id = ?', [id]);
  const [postImgs] = await db.query(
    'SELECT pi.image_path FROM post_images pi JOIN posts p ON p.id = pi.post_id WHERE p.owner_id = ?',
    [id]);
  await db.query('DELETE FROM users WHERE id = ?', [id]);
  removeFile(AVATAR_DIR, u.avatar_path);
  removeFile(COR_DIR, u.cor_path);
  const files = new Set([
    ...posts.map(p => p.photo_path).filter(Boolean),
    ...postImgs.map(im => im.image_path).filter(Boolean)
  ]);
  files.forEach(name => removeFile(POST_DIR, name));
  res.json({ ok: true });
});

// All posts, including hidden ones. (Hide and delete use the /api/posts routes.)
app.get('/api/admin/posts', requireLogin, requireAdmin, async (req, res) => {
  const [rows] = await db.query(
    `SELECT p.id, p.title, p.type, p.ask, p.status, u.name AS owner_name,
            (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS likes,
            (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.id) AS comments
       FROM posts p JOIN users u ON u.id = p.owner_id
      ORDER BY p.id DESC`);
  res.json(rows);
});

// All reviews, including hidden ones.
app.get('/api/admin/reviews', requireLogin, requireAdmin, async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.id, r.rating, r.comment, r.hidden, uf.name AS from_name, ut.name AS to_name
       FROM reviews r
       JOIN users uf ON uf.id = r.reviewer_id
       JOIN users ut ON ut.id = r.reviewed_user_id
      ORDER BY r.id DESC`);
  res.json(rows.map(r => ({ ...r, hidden: !!r.hidden })));
});
app.post('/api/admin/reviews/:id/hide', requireLogin, requireAdmin, async (req, res) => {
  await db.query('UPDATE reviews SET hidden = NOT hidden WHERE id = ?', [Number(req.params.id)]);
  res.json({ ok: true });
});
app.delete('/api/admin/reviews/:id', requireLogin, requireAdmin, async (req, res) => {
  await db.query('DELETE FROM reviews WHERE id = ?', [Number(req.params.id)]);
  res.json({ ok: true });
});

// All reports, open ones first.
app.get('/api/admin/reports', requireLogin, requireAdmin, async (req, res) => {
  const [rows] = await db.query(
    `SELECT r.id, r.reason, r.status, r.reported_user_id, r.reported_post_id,
            ur.name AS by_name, uu.name AS user_name, p.title AS post_title
       FROM reports r
       JOIN users ur ON ur.id = r.reporter_id
       LEFT JOIN users uu ON uu.id = r.reported_user_id
       LEFT JOIN posts p  ON p.id  = r.reported_post_id
      ORDER BY (r.status = 'open') DESC, r.id DESC`);
  res.json(rows);
});

// Take action on a report: hide the reported post, or suspend the reported user.
app.post('/api/admin/reports/:id/action', requireLogin, requireAdmin, async (req, res) => {
  const [[r]] = await db.query('SELECT * FROM reports WHERE id = ?', [Number(req.params.id)]);
  if (!r) return res.status(404).json({ error: 'That report no longer exists.' });
  if (r.status !== 'open') return res.status(400).json({ error: 'This report is already closed.' });

  if (r.reported_post_id) {
    const [[rp]] = await db.query('SELECT owner_id, title FROM posts WHERE id = ?', [r.reported_post_id]);
    await db.query(`UPDATE posts SET status = 'hidden' WHERE id = ?`, [r.reported_post_id]);
    if (rp) await notify(rp.owner_id, `An admin hid your post "${rp.title}" after a report.`, null);
  } else if (r.reported_user_id) {
    await db.query(`UPDATE users SET status = 'suspended' WHERE id = ? AND role = 'user'`, [r.reported_user_id]);
  }

  await db.query(`UPDATE reports SET status = 'resolved' WHERE id = ?`, [r.id]);
  res.json({ ok: true });
});

// Dismiss a report.
app.post('/api/admin/reports/:id/dismiss', requireLogin, requireAdmin, async (req, res) => {
  await db.query(`UPDATE reports SET status = 'dismissed' WHERE id = ? AND status = 'open'`, [Number(req.params.id)]);
  res.json({ ok: true });
});


// ---------- Static files (keep these LAST, just before the error handler) ----------
app.get('/avatars/:name', async (req, res) => {                        // public profile photos
  if (!(await sendStored(res, 'avatar', req.params.name, false))) res.status(404).end();
});
app.get('/posts/:name', async (req, res) => {                          // post photos
  if (!(await sendStored(res, 'post', req.params.name, false))) res.status(404).end();
});
app.use(express.static(path.join(__dirname, '..', 'IskoMarket1.0')));  // the website


// ---------- Error handler ----------
app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE')
    return res.status(400).json({ error: 'Each file must be 1.5 MB or smaller.' });
  if (err.code === 'LIMIT_UNEXPECTED_FILE')
    return res.status(400).json({ error: 'Maximum of 5 photos per post.' });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

app.listen(3000, () => console.log('Running on http://localhost:3000'));