const DB = (() => {
  const KEY = 'isko-market-v1';
  let data = null;

  // SHA-256 when available, simple fallback otherwise (demo only, not real security)
  async function hash(s) {
    try {
      if (window.crypto && crypto.subtle) {
        const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('isko:' + s));
        return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, '0')).join('');
      }
    } catch (e) { /* fall through */ }
    let h = 5381; for (const c of 'isko:' + s) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
    return 'f' + (h >>> 0).toString(16);
  }

  async function seed() {
    const ago = h => Date.now() - h * 36e5;
    const ph = await hash('password123'), ah = await hash('admin1234');
    const mk = (id, name, email, sid, program, extra = {}) =>
      ({ id, name, email, sid, program, proof: null, hash: ph, role: 'user', status: 'verified', bio: '', saved: [], joined: ago(500), ...extra });
    return {
      seq: 100,
      users: [
        { id: 1, name: 'Admin', email: 'admin@pup.edu.ph', sid: '-', program: '-', proof: null, hash: ah, role: 'admin', status: 'verified', bio: '', saved: [], joined: ago(900) },
        mk(2, 'Maria Santos', 'maria@pup.edu.ph', '2023-00123-LO-0', 'BSIT', { bio: 'I bake and sell brownies between classes.' }),
        mk(3, 'Juan Dela Cruz', 'juan@pup.edu.ph', '2022-00456-LO-0', 'BSBA', { bio: 'Selling used books and trading gadgets.' }),
        mk(4, 'Ana Reyes', 'ana@pup.edu.ph', '2024-00789-LO-0', 'BSED', { bio: 'Handmade crafts and class projects.' })
      ],
      posts: [
        { id: 10, owner: 2, title: 'Fudgy Brownies (box of 6)', desc: 'Freshly baked every Friday. Pick up at the canteen.', type: 'sell', ask: '120', cat: 'Food', photo: '', status: 'active', likes: [3], comments: [], ts: ago(5), qty: 10 },
        { id: 11, owner: 3, title: 'Calculus textbook (2nd ed.)', desc: 'Good condition, light highlights. Looking to trade for a Physics book.', type: 'barter', ask: 'Physics textbook', cat: 'Books', photo: '', status: 'active', likes: [], comments: [], ts: ago(20), qty: 1 },
        { id: 12, owner: 4, title: 'Handmade bracelets', desc: 'Class project on local crafts. Many colors available.', type: 'project', ask: '50', cat: 'Crafts', photo: '', status: 'active', likes: [2, 3], comments: [], ts: ago(30), qty: 15 }
      ],
      offers: [], txs: [], messages: [], reviews: [], reports: []
    };
  }

  return {
    KEY,
    async init() {
      if (data) return;
      try { data = JSON.parse(localStorage.getItem(KEY)); } catch (e) { data = null; }
      if (!data || !data.users) { data = await seed(); this.save(data); }
      // migrate older saves that lack newer fields
      data.users.forEach(u => { u.saved = u.saved || []; u.bio = u.bio || ''; u.joined = u.joined || Date.now(); u.avatar = u.avatar || ''; });
      data.notifs = data.notifs || [];
    },
    get() { try { return JSON.parse(localStorage.getItem(KEY)) || data; } catch (e) { return data; } },
    save(d) { localStorage.setItem(KEY, JSON.stringify(d)); data = d; },
    nid(d) { d.seq = (d.seq || 100) + 1; return d.seq; },
    hash,
    reset() { localStorage.removeItem(KEY); data = null; }
  };
})();
