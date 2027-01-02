// Дані: вхід, запити до Supabase, черга без інтернету. Без сторонніх бібліотек.
(function () {
  const CONFIG = {
    url: 'https://ughxljibhtxvdflvrjgo.supabase.co',
    // Відкритий (publishable) ключ: призначений для браузера, доступ обмежує RLS.
    key: 'sb_publishable_GlSWHvnb1KVhmVX_rGtoEA_7xZuy0EF'
  };

  function createCore({ fetch, storage, config = CONFIG, now = () => Date.now(), uuid = () => crypto.randomUUID() }) {
    const load = () => { try { return JSON.parse(storage.getItem('svoi')) || {}; } catch (e) { return {}; } };
    let db = Object.assign({ session: null, me: null, members: [], events: [], queue: [], notice: '', kid: null, owner: null, parked: {} }, load());
    const save = () => storage.setItem('svoi', JSON.stringify(db));
    const iso = t => new Date(t).toISOString();

    // Росте при виході: відповіді на старі запити вже нікуди не записуються.
    let generation = 0;
    const userOf = token => JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;

    const stale = () => Object.assign(new Error('Сеанс завершено'), { stale: true });

    async function http(path, { method = 'GET', body, headers = {}, auth = true } = {}) {
      const h = { apikey: config.key, 'Content-Type': 'application/json', ...headers };
      if (auth && db.session) h.Authorization = 'Bearer ' + db.session.access_token;
      const started = generation;
      let res;
      try { res = await fetch(config.url + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); }
      catch (e) { throw Object.assign(new Error('Немає зв’язку'), { offline: true }); }
      const text = await res.text();
      if (started !== generation) throw stale();
      const data = text ? JSON.parse(text) : null;
      if (!res.ok) throw Object.assign(new Error(data?.message || data?.msg || data?.error_description || 'Помилка ' + res.status), { status: res.status, code: data?.code });
      return data;
    }
    function keep(s) {
      // Інший акаунт на тому ж телефоні: чужі записи не показуємо й не відправляємо, але й не губимо.
      const user = userOf(s.access_token);
      if (db.owner && db.owner !== user) {
        if (db.queue.length) db.parked[db.owner] = db.queue;
        Object.assign(db, { me: null, members: [], events: [], kid: null, queue: db.parked[user] || [] });
        delete db.parked[user];
      }
      db.owner = user;
      db.session = { access_token: s.access_token, refresh_token: s.refresh_token, expires: now() + (s.expires_in || 3600) * 1000 };
      save();
    }
    // Паралельні запити чекають одне спільне оновлення сесії.
    let refreshing = null;
    function fresh() {
      if (!db.session || db.session.expires - now() > 60000) return Promise.resolve();
      return refreshing || (refreshing = (async () => {
        try { keep(await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: db.session.refresh_token } })); }
        catch (e) {
          // Сесія більше не дійсна: просимо увійти знову, невідправлені записи лишаються.
          if (e.status >= 400 && e.status < 500 && e.status !== 429) { db.session = null; e.auth = true; save(); }
          throw e;
        } finally { refreshing = null; }
      })());
    }
    const api = async (path, options) => {
      const started = generation;
      await fresh();
      if (started !== generation || !db.session) throw stale();
      return http(path, options);
    };
    const rpc = (name, args = {}) => api('/rest/v1/rpc/' + name, { method: 'POST', body: args });

    async function loadFamily() {
      const members = await api('/rest/v1/members?select=*&order=name');
      const userId = userOf(db.session.access_token);
      db.members = members;
      db.me = members.find(m => m.user_id === userId) || null;
      // Відключений телефон не тримає чужих записів.
      if (!db.me) Object.assign(db, { events: [], queue: [], kid: null });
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
          if (e.offline || e.stale || e.auth || e.status >= 500 || e.status === 401 || e.status === 429) throw e;   // спробуємо пізніше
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
    // Завдання, нагороди, зірки та записки. Що саме видно, вирішує RLS.
    async function pullKid() {
      const get = q => api('/rest/v1/' + q);
      await rpc('bank_sync');   // рахунки та строки депозитів, за годинником сервера
      await rpc('day_quest');   // квест дня, теж за сервером
      const [families, tasks, rewards, completions, requests, notes, balances, bank, finds, wishes, reservations, rules, growth] = await Promise.all([
        get('families?select=*'),
        get('tasks?select=*&active=eq.true&order=name'),
        get('rewards?select=*&active=eq.true&order=price'),
        get('completions?select=*&order=day.desc&limit=300'),
        get('requests?select=*&order=created_at.desc&limit=100'),
        get('notes?select=*&order=show_from.desc&limit=20'),
        rpc('balances'),
        rpc('bank'),
        get('finds?select=*&order=week'),
        get('wishes?select=*&order=created_at'),
        get('reservations?select=*'),       // власник бажання своїх бронювань не отримує: так вирішує база
        get('rules?select=*&order=created_at'),
        get('growth?select=*&order=measured_on')
      ]);
      db.kid = { family: families[0], tasks, rewards, completions, requests, notes, balances, bank, finds, wishes, reservations, rules, growth };
      save();
    }
    // Одночасно працює лише одна синхронізація.
    function sync() {
      if (!db.me || !db.session) return Promise.resolve();
      if (running) return running;
      const mine = generation;
      return (running = (async () => {
        try {
          // Після кожного кроку перевіряємо, чи за цей час не вийшли з акаунта.
          const same = () => { if (mine !== generation) throw stale(); };
          if (db.me.role === 'parent') await flush();
          same();
          await loadFamily();
          if (!db.me) return;
          if (db.me.role === 'parent') await pull();
          same();
          await pullKid();
        } finally { if (mine === generation) running = null; }
      })());
    }
    // Дії з квестами йдуть одразу на сервер (без черги). Після дії чекаємо свіжих даних.
    async function change(path, options) {
      await api(path, options);
      if (running) await running.catch(() => {});
      await sync();
    }
    const call = (name, args) => change('/rest/v1/rpc/' + name, { method: 'POST', body: args });
    const add = (table, body) => change('/rest/v1/' + table, { method: 'POST', body: { id: uuid(), family_id: db.me.family_id, ...body }, headers: { Prefer: 'return=minimal' } });
    const setActive = (table, id, active) => change(`/rest/v1/${table}?id=eq.${id}`, { method: 'PATCH', body: { active }, headers: { Prefer: 'return=minimal' } });
    const today = () => new Date(now()).toLocaleDateString('sv', { timeZone: 'Europe/Kyiv' });
    // Усе, що треба для екранів однієї дитини.
    function child(id) {
      const k = db.kid || { tasks: [], rewards: [], completions: [], requests: [], notes: [], balances: {} };
      const b = k.balances[id] || { stars: 0, xp: 0, done: 0 };
      const requests = k.requests.filter(r => r.child_id === id);
      const reserved = requests.filter(r => r.status === 'wait').reduce((a, r) => a + r.price, 0);
      const day = today();
      const monday = new Date(day + 'T12:00:00Z');
      monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
      const week = monday.toISOString().slice(0, 10);
      const cap = k.family?.weekly_cap ?? 500, rate = k.family?.kop_per_star ?? 100;
      const earned = b.week || 0;
      const tasks = k.tasks.filter(t => t.child_id === id && (t.kind !== 'quest' || t.for_day === day)).map(t => {
        const c = k.completions.find(x => x.task_id === t.id && x.day === (t.kind === 'weekly' ? week : day));
        return { ...t, status: c ? c.status : 'todo' };
      });
      return {
        stars: b.stars, xp: b.xp, done: b.done, reserved, free: b.stars - reserved, tasks, requests, cap, rate, earned, left: Math.max(0, cap - earned),
        pending: k.completions.filter(c => c.child_id === id && c.status === 'wait' && c.day >= week).reduce((a, c) => a + c.stars, 0),
        rewards: k.rewards.map(r => r.money_uah ? { ...r, price: Math.ceil(r.money_uah * 100 / rate) } : r).sort((a, b) => a.price - b.price),
        // Непідтверджене за попередні дні теж чекає на батьків.
        waiting: k.completions.filter(c => c.child_id === id && c.status === 'wait').map(c => ({ ...c, name: k.tasks.find(t => t.id === c.task_id)?.name || 'Завдання' })),
        note: k.notes.find(n => n.to_id === id),
        finds: (k.finds || []).filter(f => f.child_id === id), week
      };
    }

    const lists = () => ({ wishes: db.kid?.wishes || [], reservations: db.kid?.reservations || [], rules: db.kid?.rules || [], growth: db.kid?.growth || [] });
    const remove = query => change('/rest/v1/' + query, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    const patchRow = (table, id, body) => change(`/rest/v1/${table}?id=eq.${id}`, { method: 'PATCH', body, headers: { Prefer: 'return=minimal' } });

    function bankOf(id) {
      const b = db.kid?.bank || { accounts: [], deposits: [], payouts: [], entries: [], stats: {} };
      const rules = db.kid?.family || {};
      const accounts = b.accounts.filter(a => a.child_id === id).map(a => ({ ...a, balance: Number(a.balance) }));
      const active = b.deposits.filter(d => d.child_id === id && d.status === 'active');
      const pending = b.payouts.filter(p => p.child_id === id && (p.status === 'requested' || p.status === 'approved'));
      const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
      const stats = b.stats[id] || { interest: 0, paid_month: 0, stars_month: 0, in_month: 0 };
      // Кожна копійка порахована один раз: на рахунку, на депозиті або в очікуваній виплаті.
      const total = sum(accounts, a => a.balance) + sum(active, d => d.kop) + sum(pending, p => p.kop);
      const c = child(id);
      const stars = c.stars * c.rate;
      const requests = sum(c.requests.filter(r => r.status === 'yes' && r.money_uah && !r.paid_at), r => r.money_uah * 100);
      const bonus = sum(active, d => Math.min(Math.round(d.kop * d.rate_bp / 10000), d.cap_kop));
      return {
        accounts, active, pending, stats, total, rules,
        entries: b.entries.filter(e => e.child_id === id),
        name: acc => accounts.find(a => a.id === acc)?.name || '',
        weeks: a => { const week = stats.in_month * a.share / 100 / 4; return a.goal_kop && week > 0 ? Math.ceil((a.goal_kop - a.balance) / week) : 0; },
        owed: { stars, requests, bonus, all: stars + total + requests }
      };
    }

    function push(op) { db.queue.push(op); save(); }
    function insert(fields) {
      const body = { id: uuid(), family_id: db.me.family_id, child_id: baby().id, created_by: db.me.id, started_at: iso(now()), ended_at: null, side: null, ml: null, kind: null, deleted_at: null, ...fields };
      // Миттєвий запис: екран бере час завершення трохи раніше, ніж тут береться початок.
      if (body.ended_at && Date.parse(body.ended_at) < Date.parse(body.started_at)) body.started_at = body.ended_at;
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
      events, open, baby, sync, patch, insert, child, bankOf, lists,
      addWish: (owner_id, wish) => add('wishes', { owner_id, ...wish }),
      editWish: (id, body) => patchRow('wishes', id, body),
      removeWish: id => remove('wishes?id=eq.' + id),
      reserve: wish_id => change('/rest/v1/reservations', { method: 'POST', body: { wish_id, family_id: db.me.family_id, by_id: db.me.id }, headers: { Prefer: 'return=minimal' } }),
      unreserve: wish_id => remove('reservations?wish_id=eq.' + wish_id),
      addRule: (rule, fix) => add('rules', { rule, fix }),
      closeRule: (id, done) => patchRow('rules', id, { done_at: done ? new Date(now()).toISOString() : null }),
      explainRule: (rule_id, note) => call('explain_rule', { rule_id, note }),
      addGrowth: (child_id, row) => add('growth', { child_id, ...row }),
      removeGrowth: id => remove('growth?id=eq.' + id),
      exchange: stars => call('exchange', { stars, op: uuid() }),
      move: (from_acc, to_acc, kop) => call('move_money', { from_acc, to_acc, kop, op: uuid() }),
      saveJar: (acc, jar_name, goal, part) => call('save_jar', { acc, jar_name, goal, part }),
      removeJar: acc => call('remove_jar', { acc }),
      openDeposit: (acc, kop) => call('open_deposit', { acc, kop, op: uuid() }),
      closeDeposit: deposit => call('close_deposit', { deposit }),
      payout: (acc, kop) => call('request_payout', { acc, kop, op: uuid() }),
      decidePayout: (payout, action) => call('decide_payout', { payout, action }),
      adjust: (acc, kop, reason) => call('parent_adjust', { acc, kop, reason, op: uuid() }),
      setCard: color => call('set_card', { color }),
      bankRules: body => change('/rest/v1/families?id=eq.' + db.me.family_id, { method: 'PATCH', body, headers: { Prefer: 'return=minimal' } }),
      completeTask: task => call('complete_task', { task }),
      review: (completion, approve) => call('review_task', { completion, approve }),
      want: reward => call('request_reward', { reward }),
      decide: (request, approve) => call('decide_request', { request, approve }),
      paid: request => call('mark_paid', { request }),
      setPet: (kind, pet) => call('set_pet', { kind, pet }),
      addTask: (child_id, name, stars, kind = 'daily') => add('tasks', { child_id, name, stars: kind === 'habit' ? 0 : stars, kind }),
      addReward: (name, price, money_uah, kind = 'thing') => add('rewards', { name, price, money_uah: money_uah || null, kind: money_uah ? 'money' : kind }),
      addStarter: child => call('add_starter', { child }),
      swapQuest: task => call('swap_quest', { task }),
      setQuests: (child, off, minutes, level) => call('set_quests', { child, off, minutes, level }),
      openChest: async () => { const item = await rpc('open_chest'); await sync(); return item; },
      setLook: look => call('set_look', { look }),
      settings: (weekly_cap, kop_per_star) => change('/rest/v1/families?id=eq.' + db.me.family_id, { method: 'PATCH', body: { weekly_cap, kop_per_star }, headers: { Prefer: 'return=minimal' } }),
      addNote: (to_id, body) => add('notes', { to_id, from_id: db.me.id, body }),
      setActive,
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
      // Виходячи, стираємо все своє з телефона й закриваємо сесію на сервері.
      signOut() {
        if (db.session) http('/auth/v1/logout?scope=local', { method: 'POST' }).catch(() => {});
        generation++;
        running = null; refreshing = null;
        db = { session: null, me: null, members: [], events: [], queue: [], notice: '', kid: null, owner: null, parked: db.parked };
        save();
      },
      // Зробити одним кроком: закрити поточний таймер, якщо є.
      stop(type) { const e = open(type); return e ? patch(e.id, { ended_at: iso(Math.max(now(), Date.parse(e.started_at))) }) : null; }
    };
  }

  const kyiv = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Kyiv' });
  const dateKey = time => kyiv.format(new Date(time));
  function daily(events, now, selected) {
    const today = dateKey(now);
    const shift = (key,n) => new Date(Date.parse(key+'T00:00Z') + n*86400000).toISOString().slice(0,10);
    const earliest = shift(today,-29);
    const key = selected && selected >= earliest && selected <= today ? selected : today;
    // Find the first instant of a Kyiv date, including short and long clock-change days.
    function midnight(date) {
      let hi = Date.parse(date+'T00:00Z'), lo = hi-86400000;
      while (hi-lo>1) {
        const mid = Math.floor((hi+lo)/2);
        if (dateKey(mid)<date) lo=mid; else hi=mid;
      }
      return hi;
    }
    const from=midnight(key), until=midnight(shift(key,1));
    const result={key, today, from, until, prev:key>earliest && shift(key,-1), next:key<today && shift(key,1),
      formula:0, pumped:0, bottles:0, expressed:0, breast:0, diapers:0, sleeps:[], feeds:[]};
    let last;
    for (const e of [...events].sort((a,b)=>Date.parse(a.started_at)-Date.parse(b.started_at))) {
      const start=Date.parse(e.started_at);
      if (start>=until || start>now || e.deleted_at) continue;
      if (e.type==='sleep') {
        const end=Math.min(until,now,e.ended_at?Date.parse(e.ended_at):now);
        if (end>Math.max(start,from)) result.sleeps.push([Math.max(start,from),end]);
      } else if (e.type==='diaper') {
        if(start>=from) result.diapers++;
      } else if (e.type==='feed') {
        const breast=e.side==='left'||e.side==='right';
        const gap=last && start-Date.parse(last.ended_at);
        const switched=breast && last && last.side!==e.side && gap>=0 && gap<1000;
        last=breast?e:null;
        if(start<from || switched) continue;
        result.feeds.push(e);
        if(breast) result.breast++;
        else if(e.side==='formula') { result.bottles++; result.formula+=Number(e.ml||0); }
        else if(e.side==='pumped') { result.expressed++; result.pumped+=Number(e.ml||0); }
      }
    }
    return result;
  }
  globalThis.Svoi = { createCore, CONFIG, daily };
})();
