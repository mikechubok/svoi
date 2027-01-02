(function () {
  const core = Svoi.createCore({ fetch: (...a) => fetch(...a), storage: localStorage });
  window.svoi = core;
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MIN = 60000;
  const SIDE = { left: 'Ліва', right: 'Права', formula: 'Суміш', pumped: 'Зціджене' };
  const KIND = { wet: 'Мокрий', dirty: 'Брудний', mixed: 'Змішаний' };
  const t = s => Date.parse(s);
  const dur = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const human = ms => { const m = Math.max(0, Math.floor(ms / MIN)); return m < 60 ? `${m} хв` : `${Math.floor(m / 60)} год${m % 60 ? ` ${m % 60} хв` : ''}`; };
  const card = html => `<div class="c">${html}</div>`;
  const btn = (label, act, arg = '', cls = '') => `<button type="button" class="${cls}" data-a="${act}" data-v="${esc(arg)}">${label}</button>`;
  const live = since => `<span data-since="${since}">${dur(Date.now() - t(since))}</span>`;
  let tab = 'baby', online = true, undo = null, toastTimer;

  function toast(text, undoFn) {
    undo = undoFn || null;
    $('#toast').innerHTML = `<span>${esc(text)}</span>${undo ? '<button type="button" data-a="undo">Скасувати</button>' : ''}`;
    $('#toast').hidden = false; clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('#toast').hidden = true, 6000);
  }
  async function sync() {
    try { await core.sync(); online = true; }
    catch (e) {
      if (e.stale) return;
      online = !e.offline;
      if (e.status === 400 || e.status === 401) toast('Увійдіть ще раз');
      else if (!e.offline) toast(e.message);
    }
    const n = core.takeNotice(); if (n) toast(n);
    if ($('#sheet').hidden) render();
  }
  // Спершу показуємо на екрані, потім відправляємо.
  function act(text, fn) { const back = fn(); render(); toast(text, back); sync(); }

  function form(title, fields, done) {
    const sh = $('#sheet');
    $('#toast').hidden = true;   // щоб не закривала кнопки форми
    sh.innerHTML = `<div><h1>${title}</h1><form>${fields.map(([k, label, type, val, opts]) => `<label for="f-${k}">${label}</label>` + (opts ? `<select id="f-${k}" name="${k}">${opts.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select>` : `<input id="f-${k}" name="${k}" type="${type}" value="${esc(val)}" ${type === 'number' ? 'min="0" inputmode="numeric"' : ''} required>`)).join('')}<p class="mut" id="err"></p><button>Далі</button></form><div style="margin-top:8px">${btn('Закрити', 'close', '', 's')}</div></div>`;
    sh.hidden = false;
    sh.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const submit = e.target.querySelector('button');
      submit.disabled = true;
      try { await done(Object.fromEntries(new FormData(e.target))); sh.hidden = true; render(); sync(); }
      catch (err) { $('#err').textContent = err.message; submit.disabled = false; }
    };
  }

  const hm = s => new Date(s).toLocaleTimeString('uk', { hour: '2-digit', minute: '2-digit' });
  const ago = since => `<span data-ago="${since}">${human(Date.now() - t(since))}</span>`;
  const dayName = s => {
    const d = new Date(s).toDateString(), now = Date.now();
    return d === new Date(now).toDateString() ? 'Сьогодні' : d === new Date(now - 86400000).toDateString() ? 'Вчора' : new Date(s).toLocaleDateString('uk', { day: 'numeric', month: 'long' });
  };
  const eventLabel = e => e.type === 'sleep' ? `😴 Сон ${e.ended_at ? human(t(e.ended_at) - t(e.started_at)) : 'триває'}`
    : e.type === 'diaper' ? `🧷 ${KIND[e.kind]}` : `🍼 ${SIDE[e.side]}${e.ml ? `, ${e.ml} мл` : e.ended_at ? `, ${human(t(e.ended_at) - t(e.started_at))}` : ', триває'}`;
  let allHistory = false, selectedDay = '';
  // «ГГ:ХХ» з форми → момент часу. 23:40, записане після півночі, це вчора.
  const timeOf = v => { const [h, m] = v.split(':').map(Number), d = new Date(); d.setHours(h, m, 0, 0); if (d > Date.now()) d.setDate(d.getDate() - 1); return d.getTime(); };

  function tracker() {
    const events = core.events(), now = Date.now(), d = Svoi.daily(events, now, selectedDay);
    const sleep = events.find(e => e.type === 'sleep' && !e.ended_at);
    const woke = events.filter(e => e.type === 'sleep' && e.ended_at).map(e => e.ended_at).sort().pop();
    const run = events.find(e => e.type === 'feed' && !e.ended_at);
    const feed = events.find(e => e.type === 'feed');
    const breast = events.find(e => e.side === 'left' || e.side === 'right');
    const next = breast ? (breast.side === 'left' ? 'right' : 'left') : null;   // з якої груді почати наступного разу
    const diaper = events.find(e => e.type === 'diaper');
    const total = d.sleeps.reduce((sum,[start,end]) => sum + end-start,0);
    const pct = x => 100*(x-d.from)/(d.until-d.from);
    const date = new Date(d.key+'T12:00Z').toLocaleDateString('uk',{timeZone:'Europe/Kyiv',day:'numeric',month:'long'});
    const time = e => new Date(e.started_at).toLocaleTimeString('uk',{timeZone:'Europe/Kyiv',hour:'2-digit',minute:'2-digit'});
    const pending = core.state.queue.length;
    const head = (title, right) => `<div class="row head"><b>${title}</b><span class="mut">${right}</span></div>`;

    const feedCard = run
      ? card(`${head('🍼 Годування триває', SIDE[run.side].toLowerCase())}<div class="big">${live(run.started_at)}</div><div class="grid two">${btn('⇄ Інша грудь', 'side', '', 'soft')}${btn('Закінчити', 'feedEnd')}</div>`)
      : card(`${head('🍼 Годування', feed ? `${ago(feed.started_at)} тому` : 'ще не було')}
        ${feed ? `<div class="mut">${SIDE[feed.side].toLowerCase()}${feed.ml ? `, ${feed.ml} мл` : feed.ended_at ? `, ${human(t(feed.ended_at) - t(feed.started_at))}` : ''}${next ? ` · наступна: ${SIDE[next].toLowerCase()} грудь` : ''}</div>` : ''}
        <div class="grid two">${['left', 'right'].map(k => btn(`${SIDE[k]} грудь`, 'feed', k, next === k ? '' : 'soft')).join('')}${btn('Суміш', 'ml', 'formula', 'soft')}${btn('Зціджене', 'ml', 'pumped', 'soft')}</div>`);

    let shown = allHistory ? events.slice(0, 80) : events.slice(0, 8), last = '';
    const history = shown.map(e => {
      const name = dayName(e.started_at), title = name === last ? '' : `<h2>${name}</h2>`;
      last = name;
      return `${title}<button type="button" class="line" data-a="edit" data-v="${esc(e.id)}"><span class="mut">${hm(e.started_at)}</span><span>${eventLabel(e)}</span><span class="mut">›</span></button>`;
    }).join('');

    return `<div class="row"><h1>${esc(core.baby().name)}</h1>${btn('📏 Ріст', 'tab', 'growth', 's m')}</div>
    ${!online || pending ? `<p class="mut">${online ? 'Відправляю' : 'Без зв’язку, збережено на телефоні'}${pending ? `: ${pending}` : ''}</p>` : ''}
    ${card(`<div class="state"><div>${sleep ? '😴 Спить' : '👀 Не спить'}</div><div class="big">${sleep ? ago(sleep.started_at) : woke ? ago(woke) : '—'}</div><div class="mut">${sleep ? `заснув о ${hm(sleep.started_at)}` : woke ? `прокинувся о ${hm(woke)}` : 'сон ще не записували'}</div></div>
      ${btn(sleep ? '☀️ Прокинувся' : '🌙 Заснув', 'sleep')}${btn(sleep ? '🕒 Прокинувся раніше: вказати час' : '🕒 Заснув раніше: вказати час', 'sleepAt', '', 'link')}`)}
    ${feedCard}
    ${card(`${head('🧷 Підгузок', diaper ? `${ago(diaper.started_at)} тому · ${KIND[diaper.kind].toLowerCase()}` : 'ще не було')}<div class="grid three">${Object.entries(KIND).map(([k, v]) => btn(v, 'diaper', k, 'soft')).join('')}</div>`)}
    <h2>Підсумок дня</h2>
    ${card(`<div class="row">${d.prev ? btn('‹','summaryDay',d.prev,'m soft') : '<span></span>'}<b>${d.key===d.today?'Сьогодні · ':''}${date}</b>${d.next ? btn('›','summaryDay',d.next,'m soft') : '<span></span>'}</div>
      <div class="mut">00:00 – 00:00 · Київ · останні 30 днів</div>
      ${d.next ? btn('До сьогодні','summaryDay','','link') : ''}
      <div class="big">${d.formula} мл суміші</div>
      ${head('Усього годувань',d.feeds.length)}
      ${head('Суміш',d.bottles+' × · '+d.formula+' мл')}
      ${head('Зціджене',d.expressed+' × · '+d.pumped+' мл')}
      ${head('Грудне годування',d.breast+' ×')}
      ${head('Разом із пляшечки',(d.formula+d.pumped)+' мл')}
      ${d.feeds.map(e=>`<div class="row mut"><span>${time(e)}</span><span>${e.ml?SIDE[e.side]+' · '+e.ml+' мл':'Грудне годування'}</span></div>`).join('')}
      <div class="mut">За часом початку. Об’єм грудного годування не враховується.</div>`)}
    ${card(`${head('Сон · '+human(total),'Підгузки · '+d.diapers)}
      <div class="day">${d.sleeps.map(([a,b])=>`<i style="left:${pct(a)}%;width:${pct(b)-pct(a)}%"></i>`).join('')}</div>
      <div class="row mut"><span>00:00</span><span>12:00</span><span>00:00</span></div>`)}
    <h2>Останні записи</h2>
    ${history || card('<span class="mut">Записів ще немає</span>')}
    ${events.length > 8 ? btn(allHistory ? 'Згорнути' : 'Показати ще', 'history', '', 'link') : ''}
    ${btn('＋ Додати пропущений запис', 'manual', '', 's')}`;
  }
  function family() {
    const { members, me } = core.state;
    const ROLE = { parent: 'дорослий', child: 'дитина', baby: 'немовля' };
    return `<h1>Сім’я</h1><div class="grid">${btn('✨ Бажання', 'tab', 'wishes', 's')}${btn('🤝 Домовленості', 'tab', 'rules', 's')}</div>${members.map(m => card(`<div class="row"><div>${esc(m.name)}<div class="mut">${ROLE[m.role]}${m.role !== 'baby' ? (m.user_id ? ' · телефон під’єднано' : ' · ще не під’єднано') : ''}</div></div>${m.role === 'baby' || m.id === me.id ? '' : m.user_id ? btn('Відключити', 'revoke', m.id, 's m') : btn('Код', 'invite', m.id, 'm')}</div>`)).join('')}
    ${btn('＋ Додати члена сім’ї', 'addMember', '', 's wide')}${btn('Вийти з цього телефона', 'signOut', '', 's')}`;
  }
  function welcome() {
    return `<h1>SVOI</h1>${card('Свої: сімейний застосунок.')}<div class="wide">${btn('Я тато або мама', 'signIn')}</div>${btn('У мене є код', 'join', '', 's')}`;
  }

  const island = SvoiIsland({ core, esc, card, btn, form, toast, sync });
  const bank = SvoiBank({ core, esc, card, btn, form, run: island.run, explain: island.explain });
  const fam = SvoiFamily({ core, esc, card, btn, form, run: island.run, explain: island.explain });
  const kids = () => core.state.members.filter(m => m.role === 'child');

  function render() {
    const { session, me } = core.state;
    let html, nav = false;
    if (!session) html = welcome();
    else if (!me) html = `<h1>Ще один крок</h1><div class="wide">${btn('Створити нашу сім’ю', 'createFamily')}</div><div class="wide">${btn('У мене є код', 'join', '', 's')}</div>${btn('Вийти', 'signOut', '', 's')}`;
    else if (me.role === 'child') {
      nav = [['home', '🏝️ Острів'], ['quests', '⭐ Квести'], ['shop', '🎁 Крамничка'], ['bank', '🏦 Банк']];
      const page = tab === 'wishes' || tab === 'rules';
      if (!page && !nav.some(([k]) => k === tab)) tab = 'home';
      html = page ? fam.pages[tab]() : tab === 'bank' ? bank.kid(me) : island.kid(tab, me);
      if (tab === 'home') html += `<div class="grid">${btn('✨ Бажання', 'tab', 'wishes', 's')}${btn('🤝 Домовленості', 'tab', 'rules', 's')}</div>`;
    }
    else {
      // Число біля імені дитини: скільки чекає на батьків (замість сповіщень).
      const waits = k => core.child(k.id).waiting.length + core.child(k.id).requests.filter(r => r.status === 'wait').length + core.bankOf(k.id).pending.length;
      nav = [['baby', '👶 Трекер'], ...kids().map(k => [k.id, '🏝️ ' + esc(k.name) + (waits(k) ? ` (${waits(k)})` : '')]), ['family', '👨‍👩‍👧‍👦 Сім’я']];
      const page = tab === 'wishes' || tab === 'rules' || tab === 'growth';
      if (!page && !nav.some(([k]) => k === tab)) tab = 'baby';
      const kid = kids().find(k => k.id === tab);
      if (page) html = fam.pages[tab]();
      else if (kid) html = island.parent(kid) + bank.parent(kid);
      else if (!core.baby() && tab === 'baby') html = `<h1>Додайте немовля</h1>${btn('Додати', 'addBaby')}`;
      else html = tab === 'baby' ? tracker() : family();
    }
    $('#app').innerHTML = html;
    $('#nav').hidden = !nav;
    $('#nav').innerHTML = (nav || []).map(([k, v]) => btn(v, 'tab', k, tab === k ? 'on' : '')).join('');
  }

  const iso = ms => new Date(ms).toISOString();
  const A = {
    tab: v => { tab = v; render(); },
    summaryDay: v => { selectedDay = v === Svoi.daily([], Date.now()).today ? '' : v; render(); },
    history: () => { allHistory = !allHistory; render(); },
    close: () => { $('#sheet').hidden = true; render(); },
    undo: () => { if (undo) { undo(); undo = null; render(); toast('Повернуто'); sync(); } },
    signIn: () => form('Вхід', [['email', 'Пошта', 'email', ''], ['password', 'Пароль', 'password', '']], d => core.signIn(d.email, d.password)),
    join: () => form('Код від батьків', [['code', 'Код', 'text', '']], d => core.join(d.code)),
    createFamily: () => form('Наша сім’я', [['family', 'Назва сім’ї', 'text', ''], ['name', 'Як вас звати в застосунку', 'text', '']], d => core.createFamily(d.family, d.name)),
    addBaby: () => form('Немовля', [['name', 'Ім’я', 'text', '']], d => core.addMember(d.name, 'baby')),
    addMember: () => form('Член сім’ї', [['name', 'Ім’я', 'text', ''], ['role', 'Хто це', '', '', [['parent', 'Дорослий'], ['child', 'Дитина'], ['baby', 'Немовля']]]], d => core.addMember(d.name, d.role)),
    invite: async id => {
      try {
        const code = await core.invite(id);
        $('#sheet').innerHTML = `<div><h1>Код для телефона</h1>${card(`<div class="big" style="font-size:28px">${esc(code)}</div><div class="mut">Одноразовий, діє добу.</div>`)}${btn('Готово', 'close')}</div>`;
        $('#sheet').hidden = false;
      } catch (e) { toast(e.message); }
    },
    revoke: id => form('Відключити телефон', [['ok', 'Що зробити', '', '', [['no', 'Залишити'], ['yes', 'Відключити']]]], async d => { if (d.ok === 'yes') await core.revoke(id); }),
    signOut: () => {
      const n = core.state.queue.length;
      const out = () => { core.signOut(); tab = 'baby'; };
      if (!n) { out(); return render(); }
      form(`Не відправлено записів: ${n}`, [['ok', 'Вийти і втратити їх?', '', '', [['no', 'Залишитися'], ['yes', 'Вийти']]]], async d => { if (d.ok === 'yes') out(); });
    },
    sleep: v => core.open('sleep') ? act('Прокинувся', () => core.stop('sleep')) : act('Заснув', () => core.insert({ type: 'sleep', started_at: iso(Date.now() - (Number(v) || 0) * MIN) })),
    sleepAt: () => {
      const asleep = core.open('sleep');
      form(asleep ? 'Коли прокинувся' : 'Коли заснув', [['at', 'Час', 'time', hm(Date.now())]], v => {
        const at = timeOf(v.at), now = core.open('sleep');
        if (Boolean(now) !== Boolean(asleep)) throw new Error('Сон щойно змінив інший з батьків');
        if (now && at < t(now.started_at)) throw new Error(`Заснув о ${hm(now.started_at)}, прокинутися раніше не міг`);
        toast(`${now ? 'Прокинувся' : 'Заснув'} о ${hm(at)}`, now ? core.patch(now.id, { ended_at: iso(at) }) : core.insert({ type: 'sleep', started_at: iso(at) }));
      });
    },
    feed: side => { if (!core.open('feed')) act('Годування: ' + SIDE[side].toLowerCase(), () => core.insert({ type: 'feed', side })); },
    side: () => { const f = core.open('feed'); if (f) act('Змінено грудь', () => { const back = core.stop('feed'); const drop = core.insert({ type: 'feed', side: f.side === 'left' ? 'right' : 'left' }); return () => { drop(); back(); }; }); },
    feedEnd: () => { if (core.open('feed')) act('Годування записано', () => core.stop('feed')); },
    ml: side => form(SIDE[side], [['ml', 'Мілілітри (1–500)', 'number', 60], ['at', 'Коли', 'time', hm(Date.now())]], async d => {
      const ml = Math.round(+d.ml);
      if (ml < 1 || ml > 500) throw new Error('Від 1 до 500 мл');
      // Незмінений час означає «зараз», із секундами.
      const at = d.at === hm(Date.now()) ? Date.now() : timeOf(d.at);
      toast(`${SIDE[side]}: ${ml} мл о ${hm(at)}`, core.insert({ type: 'feed', side, ml, started_at: iso(at), ended_at: iso(at) }));
    }),
    diaper: kind => act('Підгузок: ' + KIND[kind].toLowerCase(), () => core.insert({ type: 'diaper', kind, ended_at: iso(Date.now()) })),
    manual: () => form('Пропущений запис', [['type', 'Що', '', '', [['sleep', 'Сон'], ['left', 'Годування: ліва'], ['right', 'Годування: права'], ['wet', 'Підгузок мокрий'], ['dirty', 'Підгузок брудний']]], ['ago', 'Почалося хвилин тому', 'number', 60], ['len', 'Тривало хвилин', 'number', 30]], async d => {
      const start = Date.now() - d.ago * MIN, end = Math.max(start, Math.min(Date.now(), start + d.len * MIN));
      const fields = d.type === 'sleep' ? { type: 'sleep' } : KIND[d.type] ? { type: 'diaper', kind: d.type } : { type: 'feed', side: d.type };
      toast('Запис додано', core.insert({ ...fields, started_at: iso(start), ended_at: iso(KIND[d.type] ? start : end) }));
    }),
    edit: id => {
      const e = core.events().find(x => x.id === id);
      if (!e) return;
      const fields = [['ago', 'Почалося хвилин тому', 'number', Math.round((Date.now() - t(e.started_at)) / MIN)]];
      if (e.ended_at && e.type !== 'diaper') fields.push(['len', 'Тривало хвилин', 'number', Math.round((t(e.ended_at) - t(e.started_at)) / MIN)]);
      fields.push(['do', 'Дія', '', '', [['save', 'Зберегти'], ['del', 'Видалити запис']]]);
      form('Змінити запис', fields, async d => {
        if (d.do === 'del') return toast('Видалено', core.patch(id, { deleted_at: iso(Date.now()) }));
        // Незмінені значення не чіпаємо, щоб не губити секунди.
        const changes = {};
        const ago = Number(d.ago), moved = ago !== Math.round((Date.now() - t(e.started_at)) / MIN);
        const start = moved ? Date.now() - ago * MIN : t(e.started_at);
        if (moved) changes.started_at = iso(start);
        if (e.ended_at) {
          const len = e.type === 'diaper' ? 0 : Number(d.len) * MIN;
          const same = e.type !== 'diaper' && Number(d.len) === Math.round((t(e.ended_at) - t(e.started_at)) / MIN);
          if (moved || !same) changes.ended_at = iso(Math.max(start, start + (same ? t(e.ended_at) - t(e.started_at) : len)));
        }
        if (Object.keys(changes).length) toast('Змінено', core.patch(id, changes));
      });
    }
  };

  Object.assign(A, island.actions, bank.actions, fam.actions);
  document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if (b) A[b.dataset.a](b.dataset.v); });
  setInterval(() => { document.querySelectorAll('[data-since]').forEach(el => el.textContent = dur(Date.now() - t(el.dataset.since))); document.querySelectorAll('[data-ago]').forEach(el => el.textContent = human(Date.now() - t(el.dataset.ago))); }, 1000);
  setInterval(() => { if (!document.hidden) sync(); }, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  window.addEventListener('online', sync);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  render(); sync();
})();
