// Дані: вхід, запити до Supabase, черга без інтернету. Без сторонніх бібліотек.
(function () {
  const CONFIG = {
    url: 'https://ughxljibhtxvdflvrjgo.supabase.co',
    // Відкритий (publishable) ключ: призначений для браузера, доступ обмежує RLS.
    key: 'sb_publishable_GlSWHvnb1KVhmVX_rGtoEA_7xZuy0EF'
  };

  function createCore({ fetch, storage, config = CONFIG, now = () => Date.now(), uuid = () => crypto.randomUUID() }) {
    const load = () => { try { return JSON.parse(storage.getItem('svoi')) || {}; } catch (e) { return {}; } };
    let db = Object.assign({ session: null, me: null, members: [], events: [], queue: [], notice: '' }, load());
    const save = () => storage.setItem('svoi', JSON.stringify(db));
    const iso = t => new Date(t).toISOString();

    async function http(path, { method = 'GET', body, headers = {}, auth = true } = {}) {
      const h = { apikey: config.key, 'Content-Type': 'application/json', ...headers };
      if (auth && db.session) h.Authorization = 'Bearer ' + db.session.access_token;
      let res;
      try { res = await fetch(config.url + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); }
      catch (e) { throw Object.assign(new Error('Немає зв’язку'), { offline: true }); }
      const text = await res.text();
      const data = text ? JSON.parse(text) : null;
      if (!res.ok) throw Object.assign(new Error(data?.message || data?.msg || data?.error_description || 'Помилка ' + res.status), { status: res.status, code: data?.code });
      return data;
    }
    function keep(s) {
      db.session = { access_token: s.access_token, refresh_token: s.refresh_token, expires: now() + (s.expires_in || 3600) * 1000 };
      save();
    }
    async function fresh() {
      if (!db.session || db.session.expires - now() > 60000) return;
      keep(await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: db.session.refresh_token } }));
    }
    const api = async (path, options) => { await fresh(); return http(path, options); };
    const rpc = (name, args = {}) => api('/rest/v1/rpc/' + name, { method: 'POST', body: args });

    async function loadFamily() {
      const members = await api('/rest/v1/members?select=id,family_id,user_id,role,name,birthday');
      const userId = JSON.parse(atob(db.session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
      db.members = members;
      db.me = members.find(m => m.user_id === userId) || null;
      save();
    }

    // Локальний вигляд: те, що на сервері, плюс ще не відправлені зміни.
    function events() {
      const map = new Map(db.events.map(e => [e.id, { ...e }]));
      for (const op of db.queue) {
        if (op.insert) map.set(op.id, { ...op.body, pending: true });
        else if (map.has(op.id)) Object.assign(map.get(op.id), op.body, { pending: true });
      }
      return [...map.values()].filter(e => !e.deleted_at).sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
    }
    const open = type => events().find(e => e.type === type && !e.ended_at);
    const baby = () => db.members.find(m => m.role === 'baby');

    async function send(op) {
      if (op.insert) {
        await api('/rest/v1/events?on_conflict=id', { method: 'POST', body: op.body, headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } });
      } else {
        await api('/rest/v1/events?id=eq.' + op.id, { method: 'PATCH', body: op.body, headers: { Prefer: 'return=minimal' } });
      }
    }
    // Другий з батьків уже запустив такий самий таймер: наші подальші дії переносимо на його запис.
    async function adopt(op) {
      const found = await api(`/rest/v1/events?select=*&child_id=eq.${op.body.child_id}&type=eq.${op.body.type}&ended_at=is.null&deleted_at=is.null`);
      db.queue.forEach(q => { if (!q.insert && q.id === op.id && found[0]) q.id = found[0].id; });
      db.notice = op.body.type === 'sleep' ? 'Сон уже записав інший з батьків' : 'Годування вже записав інший з батьків';
    }

    let running = null;
    async function flush() {
      while (db.queue.length) {
        const op = db.queue[0];
        try { await send(op); }
        catch (e) {
          if (e.offline || e.status >= 500 || e.status === 401 || e.status === 429) throw e;   // спробуємо пізніше
          if (e.code === '23505' && op.insert) await adopt(op);
          else db.notice = 'Запис не прийнято: ' + e.message;
        }
        db.queue.splice(db.queue.indexOf(op), 1);
        // Щоб запис не зник з екрана до наступного завантаження.
        const local = db.events.find(x => x.id === op.id);
        if (local) Object.assign(local, op.body); else if (op.insert) db.events.push(op.body);
        save();
      }
    }
    async function pull() {
      const since = iso(now() - 31 * 86400000);
      db.events = await api(`/rest/v1/events?select=*&or=(started_at.gte.${since},ended_at.is.null)&order=started_at.desc&limit=2000`);
      save();
    }
    // Одночасно працює лише одна синхронізація.
    function sync() {
      if (!db.me || db.me.role !== 'parent') return Promise.resolve();
      return running || (running = (async () => {
        try { await flush(); await pull(); } finally { running = null; }
      })());
    }

    function push(op) { db.queue.push(op); save(); }
    function insert(fields) {
      const body = { id: uuid(), family_id: db.me.family_id, child_id: baby().id, created_by: db.me.id, started_at: iso(now()), ended_at: null, side: null, ml: null, kind: null, deleted_at: null, ...fields };
      push({ insert: true, id: body.id, body });
      return () => patch(body.id, { deleted_at: iso(now()) });   // скасування
    }
    function patch(id, changes) {
      const before = events().find(e => e.id === id) || db.events.find(e => e.id === id);
      const back = Object.fromEntries(Object.keys(changes).map(k => [k, before?.[k] ?? null]));
      push({ insert: false, id, body: { ...changes, updated_at: iso(now()) } });
      return () => patch(id, back);
    }

    return {
      get state() { return db; },
      events, open, baby, sync, patch, insert,
      takeNotice() { const n = db.notice; db.notice = ''; save(); return n; },
      async signIn(email, password) {
        keep(await http('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: { email, password } }));
        await loadFamily();
      },
      async join(code) {
        if (!db.session) keep(await http('/auth/v1/signup', { method: 'POST', auth: false, body: {} }));
        else await fresh();
        await rpc('claim_invite', { invite: code.trim() });
        await loadFamily();
      },
      loadFamily,
      async createFamily(familyName, myName) { await rpc('create_family', { family_name: familyName, my_name: myName }); await loadFamily(); },
      async addMember(name, role) { await rpc('add_member', { member_name: name, member_role: role }); await loadFamily(); },
      invite: memberId => rpc('create_invite', { member: memberId }),
      async revoke(memberId) { await rpc('revoke_access', { member: memberId }); await loadFamily(); },
      // Виходячи, стираємо все з телефона.
      signOut() { db = { session: null, me: null, members: [], events: [], queue: [], notice: '' }; save(); },
      // Зробити одним кроком: закрити поточний таймер, якщо є.
      stop(type) { const e = open(type); return e ? patch(e.id, { ended_at: iso(Math.max(now(), Date.parse(e.started_at))) }) : null; }
    };
  }

  globalThis.Svoi = { createCore, CONFIG };
})();
