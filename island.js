// Острів дитини та батьківський екран із квестами й нагородами.
globalThis.SvoiIsland = function ({ core, esc, card, btn, form, toast, sync }) {
  const PETS = { lantern: ['Ліхтарик', '#ffc85c'], leaf: ['Лісовичок', '#8ccf7a'], cloud: ['Хмаринка', '#bcd8ff'] };
  const petOf = m => ({ kind: m.pet_kind || 'lantern', name: m.pet_name || 'Іскрик' });
  const W = SvoiWorld, level = W.level;
  const bar = p => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, Math.round(p * 100)))}%"></i></div>`;
  const row = (left, right) => `<div class="row"><div>${left}</div>${right}</div>`;
  const note = t => `<span class="mut">${t}</span>`;
  const ERRORS = { 'not enough stars': 'Ще не вистачає зірок', 'not allowed': 'Це вже не можна зробити', 'not enough money': 'Стільки грошей на рахунку немає', 'over 100': 'Разом скарбнички не можуть брати більше 100%', 'jar not empty': 'Спершу перекажи з неї гроші', 'deposits off': 'Депозити вимкнені', 'below minimum': 'Замала сума для депозиту', 'over maximum': 'Забагато на депозитах', 'too many': 'Забагато скарбничок', 'no more swaps': 'Сьогодні вже двічі міняла квест' };
  const explain = e => e.offline ? 'Немає зв’язку, спробуй ще раз' : ERRORS[e.message] || e.message;

  // Дія на сервері з повідомленням; undo необов’язковий.
  async function run(text, promise, undo) {
    try { await promise; toast(text, undo); }
    catch (e) { toast(explain(e)); }
    sync();
  }

  function isle(pet, lv, done, look) {
    const night = matchMedia('(prefers-color-scheme: dark)').matches, color = PETS[pet.kind][1], st = Math.min(W.stage(lv), 6);
    const plants = Array.from({ length: Math.min(done, 14) }, (_, i) => { const x = 40 + i * 18, h = 6 + (i % 3) * 4; return `<path d="M${x} 176v-${h}" stroke="#3f8f45" stroke-width="3"/><circle cx="${x}" cy="${174 - h}" r="5" fill="${['#ff8fa3', '#ffd166', '#b79cff'][i % 3]}"/>`; }).join('');
    const forest = lv >= 10 ? [[124, 92], [232, 118], [292, 130]].map(([x, y]) => `<path d="M${x} ${y}l16 38h-32z" fill="#2f7d55"/><rect x="${x - 3}" y="${y + 38}" width="6" height="10" fill="#8a5a44"/>`).join('')
      + [[136, 70], [222, 84], [300, 104], [110, 100]].map(([x, y], i) => `<circle class="fly" style="animation-delay:${i * .7}s" cx="${x}" cy="${y}" r="3" fill="#ffe66d"/>`).join('') : '';
    // Вушка, крильця й зірочки з'являються зі стадіями.
    const grow = (st >= 1 ? `<path d="M160 116l6-18 12 12zM192 110l12-12 6 18z" fill="${color}"/>` : '')
      + (st >= 2 ? `<ellipse cx="148" cy="136" rx="12" ry="7" fill="${color}" opacity=".8"/><ellipse cx="222" cy="136" rx="12" ry="7" fill="${color}" opacity=".8"/>` : '')
      + (st >= 3 ? [[140, 100], [228, 96], [232, 160]].slice(0, st - 2).map(([x, y]) => `<text x="${x}" y="${y}" font-size="14">✨</text>`).join('') : '');
    return `<svg class="isle" viewBox="0 0 320 210" role="img" aria-label="Острів"><rect width="320" height="210" fill="${night ? '#1d1f48' : '#bfe6f5'}"/><circle cx="276" cy="36" r="18" fill="${night ? '#f3f0d0' : '#ffd966'}"/>
    <ellipse cx="160" cy="172" rx="148" ry="34" fill="${night ? '#3d5c70' : '#a8d672'}"/>${forest}
    <path d="M44 150v-42l32-24 32 24v42z" fill="${(W.HOUSES[look.house] || W.HOUSES.sand)[1]}"/><path d="M36 111l40-32 40 32" stroke="#b9573a" stroke-width="9" fill="none" stroke-linecap="round"/><rect x="66" y="122" width="20" height="28" rx="10" fill="#8a5a44"/>
    ${lv >= 3 ? '<rect x="258" y="112" width="8" height="46" fill="#8a5a44"/><circle cx="262" cy="100" r="26" fill="#62b35b"/>' : ''}
    <g data-a="petTap" class="petbox"><g class="pet">${grow}<ellipse cx="185" cy="137" rx="32" ry="30" fill="${color}"/><circle cx="175" cy="131" r="4" fill="#222"/><circle cx="196" cy="131" r="4" fill="#222"/><path d="M178 144q8 8 16 0" stroke="#222" stroke-width="3" fill="none" stroke-linecap="round"/>${look.hat ? `<text x="185" y="112" font-size="24" text-anchor="middle">${esc(look.hat)}</text>` : ''}</g></g>${plants}</svg>`;
  }

  const KINDS = { quest: 'Квест дня', daily: 'Щодня', weekly: 'На тиждень', habit: 'Звички' };
  const groups = (tasks, item) => Object.entries(KINDS).map(([k, title]) => {
    const list = tasks.filter(t => (t.kind || 'daily') === k);
    return list.length ? `<h2>${title}</h2>${list.map(item).join('')}` : '';
  }).join('');
  const weekCard = d => card(`Цього тижня: <b>${d.earned} з ${d.cap} ★</b>${bar(d.cap ? d.earned / d.cap : 1)}<div class="mut">${d.left ? `можна заробити ще ${d.left} ★` : 'тижневий ліміт набрано, далі квести дають лише XP'}${d.pending ? `<br>${d.pending} ★ чекають підтвердження${d.pending > d.left ? `, із них зарахується ${d.left}` : ''}` : ''}</div>`);
  const TIERS = [[100, 'Маленькі'], [500, 'Середні'], [1500, 'Великі'], [Infinity, 'Великі цілі']];
  const tiers = (rewards, item) => TIERS.map(([max, title], i) => {
    const list = rewards.filter(r => r.price <= max && r.price > (i ? TIERS[i - 1][0] : 0));
    return list.length ? `<h2>${title}</h2>${list.map(item).join('')}` : '';
  }).join('');

  function quest(t) {
    const right = t.status === 'todo' ? btn('Готово', 'done', t.id, 'm') : t.status === 'redo' ? btn('Ще раз', 'done', t.id, 'm') : note(t.status === 'wait' ? '⏳ чекає' : '✓ зроблено');
    const gain = t.kind === 'quest' ? `${t.stars ? `+${t.stars} ★ · ` : ''}+${t.xp} XP${t.adult ? ' · разом з дорослим' : ''}` : t.stars ? `+${t.stars} ★` : '🌱 росте сад';
    return card(row(`${t.kind === 'quest' ? '🧭 ' : ''}${esc(t.name)}${t.how ? `<div>${esc(t.how)}</div>` : ''}<div class="mut">${gain}${t.status === 'redo' ? ' · спробуй ще раз' : ''}</div>`, right)
      + (t.kind === 'quest' && t.status === 'todo' ? btn('Інший квест', 'swap', t.id, 's m') : ''));
  }

  function kid(tab, me) {
    const d = core.child(me.id), pet = petOf(me), lv = level(d.xp);
    if (tab === 'quests') return `<h1>Квести</h1>${weekCard(d)}${groups(d.tasks, quest) || card('Квестів поки немає')}`;
    if (tab === 'shop') {
      return `<h1>Крамничка</h1>${card(`<b>★ ${d.free}</b> можна витратити${d.reserved ? `<div class="mut">${d.reserved} ★ чекають рішення батьків</div>` : ''}`)}
      ${tiers(d.rewards, r => card(row(`${esc(r.name)}<div class="mut">${r.price} ★</div>`, d.requests.some(q => q.status === 'wait' && q.reward_id === r.id) ? note('⏳ попросила') : d.free >= r.price ? btn('Хочу', 'want', r.id, 'm') : note(`ще ${r.price - d.free} ★`)))) || card('Нагород поки немає')}
      ${d.requests.filter(q => q.status !== 'wait').slice(0, 5).map(q => card(row(esc(q.name), note(q.status === 'yes' ? '✓ погоджено' : 'не цього разу')))).join('')}`;
    }
    const fresh = d.note && localStorage.getItem('svoi-read') !== d.note.id;
    const goal = d.rewards.find(r => r.price > d.free) || d.rewards[0];
    const todo = d.tasks.filter(t => t.status === 'todo' || t.status === 'redo').sort((a, b) => (b.kind === 'quest') - (a.kind === 'quest') || b.stars - a.stars);
    const got = d.finds.find(f => f.week === d.week), next = W.UNLOCKS[lv.l - 1];
    return `<div class="row"><h1>Привіт, ${esc(me.name)}!</h1><b>★ ${d.free}</b></div>${isle(pet, lv.l, d.done, me.look || {})}
    ${card(`${row(`<b>${esc(pet.name)} · рівень ${lv.l}</b><div class="mut">${W.stageName(lv.l)}</div>`, btn('Змінити', 'pet', '', 's m'))}${bar(lv.into / lv.need)}<div class="mut">ще ${lv.need - lv.into} XP${next ? `, і відкриється: ${next[2]}` : ''}</div>`)}
    <div class="grid">${btn('🏠 Будиночок', 'house', '', 's')}${btn('🏅 Досягнення', 'wins', '', 's')}</div>
    ${got ? card(`🎁 Знахідка тижня: ${W.CHEST[got.item - 1].join(' ')}`) : d.finds.length < W.CHEST.length ? `<div class="wide">${btn('🎁 Відкрити скриню тижня', 'chest')}</div>` : ''}
    ${d.note ? card(row(`💌 Лист${fresh ? ' (новий)' : ''}`, btn('Відкрити', 'letter', '', 's m'))) : ''}
    ${weekCard(d)}
    <h2>Сьогодні</h2>${todo.slice(0, 3).map(quest).join('') || card(d.tasks.length ? 'Усе зроблено! 🎉' : 'Квестів поки немає')}
    ${goal ? card(`🎯 ${esc(goal.name)}: ${Math.max(0, Math.min(d.free, goal.price))} з ${goal.price} ★${bar(d.free / goal.price)}`) : ''}`;
  }

  function parent(m) {
    const d = core.child(m.id), done = d.tasks.filter(t => t.status === 'done').length;
    const ask = (title, sub, no, yes) => card(row(`${title}<div class="mut">${sub}</div>`, `<div class="row">${no}${yes}</div>`));
    const waiting = d.waiting.map(c => ask(`✅ ${esc(c.name)}`, `+${c.stars} ★`, btn('Ще раз', 'redo', c.id, 's m'), btn('Так', 'ok', c.id, 'm'))).join('')
      + d.requests.filter(r => r.status === 'wait').map(r => ask(`🎁 ${esc(r.name)}`, `${r.price} ★`, btn('Ні', 'deny', r.id, 's m'), btn('Так', 'give', r.id, 'm'))).join('');
    const unpaid = d.requests.filter(r => r.status === 'yes' && r.money_uah && !r.paid_at);
    return `<h1>${esc(m.name)}</h1>${card(`${done} з ${d.tasks.length} сьогодні · ${d.stars} ★ · рівень ${level(d.xp).l}${d.tasks.length ? bar(done / d.tasks.length) : ''}`)}
    ${weekCard(d)}
    ${waiting ? `<h2>Чекають на тебе</h2>${waiting}` : ''}
    ${unpaid.length ? `<h2>Кишенькові</h2>${unpaid.map(r => card(row(`${r.money_uah} грн`, btn('Віддано', 'paid', r.id, 'm')))).join('')}` : ''}
    ${!d.tasks.some(t => t.kind !== 'quest') ? `<div class="wide">${btn('Додати стартовий набір', 'starter', m.id)}</div>` : ''}
    ${groups(d.tasks, t => card(row(`${esc(t.name)} <span class="mut">${t.stars ? `${t.stars} ★` : '🌱 звичка'}</span>`, btn('✕', 'delTask', t.id, 's m'))))}
    <div class="wide">${btn('＋ Нове завдання', 'newTask', m.id)}</div>
    <div class="wide">${btn('🧭 Налаштування квестів дня', 'quests', m.id, 's')}</div>
    <h2>Нагороди</h2>${d.rewards.map(r => card(row(`${esc(r.name)}<div class="mut">${r.price} ★</div>`, btn('✕', 'delReward', r.id, 's m')))).join('')}
    ${btn('＋ Нова нагорода', 'newReward', '', 's wide')}
    <div class="wide">${btn('💌 Записка', 'note', m.id, 's')}</div>
    ${btn(`⚙️ Ліміт ${d.cap} ★, 1 ★ = ${d.rate / 100} грн`, 'settings', m.id, 's')}`;
  }

  const sheet = html => { const s = document.querySelector('#sheet'); s.innerHTML = `<div>${html}${btn('Закрити', 'close')}</div>`; s.hidden = false; };
  const whole = (v, min, max) => { const n = Math.round(Number(v)); if (!(n >= min && n <= max)) throw new Error(`Число від ${min} до ${max}`); return n; };

  // Екран налаштувань квестів перемальовується після кожного натискання.
  function questSheet(id) {
    const m = core.state.members.find(x => x.id === id), off = m.quest_off || [], min = m.quest_minutes || 30, lvl = m.quest_level || 3;
    const pick = (label, key, val, now) => btn(label, 'quest', `${id}|${key}|${val}`, val === now ? 'm' : 's m');
    sheet(`<h1>Квести дня</h1>
    <h2>Скільки часу</h2><div class="row">${[10, 20, 30].map(v => pick(`до ${v} хв`, 'min', v, min)).join('')}</div>
    <h2>Складність</h2><div class="row">${[[1, 'Легкі'], [2, 'Середні'], [3, 'Усі']].map(([v, t]) => pick(t, 'lvl', v, lvl)).join('')}</div>
    <h2>Теми (натисни, щоб вимкнути)</h2><div class="grid">${Object.entries(W.CATEGORIES).map(([k, t]) => btn(`${off.includes(k) ? '✕' : '✓'} ${t}`, 'quest', `${id}|cat|${k}`, off.includes(k) ? 's' : '')).join('')}</div>`);
  }
  const house = () => {
    const me = core.state.me, look = me.look || {}, lv = level(core.child(me.id).xp), mine = W.opened(lv.l);
    const things = mine.filter(u => u[0] === 'item'), finds = core.child(me.id).finds;
    sheet(`<h1>🏠 Будиночок</h1>${card(things.length ? `<div class="shelf">${things.map(u => `<span title="${u[2]}">${u[1]}</span>`).join('')}</div>` : 'Меблі з’являться з новими рівнями')}
    <h2>Колекція зі скрині (${finds.length} з ${W.CHEST.length})</h2>${card(finds.length ? `<div class="shelf">${finds.map(f => `<span title="${W.CHEST[f.item - 1][1]}">${W.CHEST[f.item - 1][0]}</span>`).join('')}</div>` : 'Тут буде те, що знайдеш у скрині')}
    <div class="wide">${btn('🎨 Колір дому й прикраса', 'look')}</div>`);
  };

  const actions = {
    swap: id => run('Ось інший квест', core.swapQuest(id)),
    quests: id => questSheet(id),
    quest: async v => {
      const [id, key, val] = v.split('|'), m = core.state.members.find(x => x.id === id);
      const off = new Set(m.quest_off || []);
      if (key === 'cat') off.has(val) ? off.delete(val) : off.add(val);
      try { await core.setQuests(id, [...off], key === 'min' ? Number(val) : m.quest_minutes || 30, key === 'lvl' ? Number(val) : m.quest_level || 3); await core.sync(); questSheet(id); }
      catch (e) { toast(explain(e)); }
    },
    chest: async () => {
      try {
        const n = await core.openChest();
        if (n) sheet(`<h1>🎁 Скриня тижня</h1>${card(`<div class="big">${W.CHEST[n - 1][0]}</div><div style="text-align:center">${W.CHEST[n - 1][1]}</div>`)}`);
        sync();
      } catch (e) { toast(explain(e)); }
    },
    house,
    look: () => {
      const me = core.state.me, look = me.look || {}, mine = W.opened(level(core.child(me.id).xp).l);
      const first = (list, now) => [...list].sort((a, b) => (b[0] === now) - (a[0] === now));
      form('Вигляд', [['house', 'Колір дому', '', '', first([['sand', W.HOUSES.sand[0]], ...mine.filter(u => u[0] === 'house').map(u => [u[1], W.HOUSES[u[1]][0]])], look.house || 'sand')],
        ['hat', 'Прикраса улюбленця', '', '', first([['', 'Без прикраси'], ...mine.filter(u => u[0] === 'hat').map(u => [u[1], `${u[1]} ${u[2]}`])], look.hat || '')]], v => core.setLook({ house: v.house, hat: v.hat }));
    },
    wins: () => {
      const d = core.child(core.state.me.id), lv = level(d.xp).l, have = { done: d.done, level: lv, finds: d.finds.length };
      sheet(`<h1>🏅 Досягнення</h1>${card(W.WINS.map(([k, n, t]) => `<div class="row"><span>${have[k] >= n ? t : `🔒 ${t.slice(t.indexOf(' ') + 1)}`}</span><span class="mut">${Math.min(have[k], n)} з ${n}</span></div>`).join(''))}
      <h2>Землі</h2>${card(W.LANDS.map(([n, t]) => `<div class="row"><span>${lv >= n ? '🏝️' : '🔒'} ${t}</span><span class="mut">рівень ${n}</span></div>`).join(''))}
      <h2>Далі відкриється</h2>${card(W.UNLOCKS.slice(lv - 1, lv + 4).map((u, i) => `<div class="row"><span>${u[2]}</span><span class="mut">рівень ${lv + 1 + i}</span></div>`).join('') || 'Відкрито все!')}`);
    },
    petTap: () => {
      const me = core.state.me, d = core.child(me.id), name = petOf(me).name;
      const left = d.tasks.filter(t => t.status === 'todo' || t.status === 'redo').length;
      const says = new Date().getHours() >= 21 ? ['Я вже позіхаю… 😴', 'Добраніч! 🌙'] : !left && d.tasks.length ? ['Ми все встигли! 🎉', 'Пишаюся тобою! 🌟'] : ['Привіт! 👋', 'Обійми! 🤗', 'Ходімо на пригоду? 🧭', 'Хі-хі, лоскотно! 😄'];
      toast(`${name}: ${says[Math.floor(Math.random() * says.length)]}`);
      const g = document.querySelector('.petbox'); if (g) { g.classList.remove('jump'); void g.getBoundingClientRect(); g.classList.add('jump'); }
    },
    done: id => run('Зроблено!', core.completeTask(id)),
    want: id => run('Запит надіслано', core.want(id)),
    ok: id => run('Зараховано', core.review(id, true)),
    redo: id => run('Повернуто на доробку', core.review(id, false)),
    give: id => run('Погоджено', core.decide(id, true)),
    deny: id => run('Відхилено', core.decide(id, false)),
    paid: id => run('Записано', core.paid(id)),
    delTask: id => run('Завдання прибрано', core.setActive('tasks', id, false), () => run('Повернуто', core.setActive('tasks', id, true))),
    delReward: id => run('Нагороду прибрано', core.setActive('rewards', id, false), () => run('Повернуто', core.setActive('rewards', id, true))),
    newTask: id => form('Нове завдання', [['name', 'Що зробити', 'text', ''], ['kind', 'Вид', '', '', Object.entries(KINDS).filter(([k]) => k !== 'quest')], ['stars', 'Зірки (для звички 0)', 'number', 10]], d => core.addTask(id, d.name.trim(), whole(d.stars, 0, 1000), d.kind)),
    newReward: () => form('Нова нагорода', [['name', 'Нагорода', 'text', ''], ['kind', 'Вид', '', '', [['thing', 'Річ'], ['fun', 'Розвага'], ['privilege', 'Привілей'], ['together', 'Разом']]], ['price', 'Ціна в зірках', 'number', 100]], d => core.addReward(d.name.trim(), whole(d.price, 1, 100000), 0, d.kind)),
    settings: id => {
      const d = core.child(id);
      form('Правила заробітку', [['cap', 'Максимум зірок на тиждень', 'number', d.cap], ['rate', 'Скільки гривень за 1 зірку', 'text', d.rate / 100]], v => core.settings(whole(v.cap, 0, 100000), whole(Number(String(v.rate).replace(',', '.')) * 100, 1, 100000)));
    },
    starter: id => run('Додано. Зайве прибери хрестиком', core.addStarter(id)),
    note: id => form('Записка', [['text', 'Текст', 'text', '']], d => core.addNote(id, d.text.trim())),
    letter: () => {
      const me = core.state.me, n = core.child(me.id).note;
      if (!n) return;
      localStorage.setItem('svoi-read', n.id);
      const from = core.state.members.find(m => m.id === n.from_id);
      sheet(`<h1>💌 Тобі лист</h1>${card(`${esc(n.body)}<div class="mut">${esc(from?.name || '')}</div>`)}`);
    },
    pet: () => {
      const p = petOf(core.state.me);
      const options = Object.entries(PETS).map(([k, v]) => [k, v[0]]).sort((a, b) => (b[0] === p.kind) - (a[0] === p.kind));
      form('Твій улюбленець', [['name', 'Ім’я', 'text', p.name], ['kind', 'Хто це', '', '', options]], d => core.setPet(d.kind, d.name.trim().slice(0, 30)));
    }
  };

  return { kid, parent, actions, run, explain };
};
