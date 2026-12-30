// Острів дитини та батьківський екран із квестами й нагородами.
globalThis.SvoiIsland = function ({ core, esc, card, btn, form, toast, sync }) {
  const PETS = { lantern: ['Ліхтарик', '#ffc85c'], leaf: ['Лісовичок', '#8ccf7a'], cloud: ['Хмаринка', '#bcd8ff'] };
  const petOf = m => ({ kind: m.pet_kind || 'lantern', name: m.pet_name || 'Іскрик' });
  const level = xp => { let l = 1; while (xp >= 100 + 40 * (l - 1)) { xp -= 100 + 40 * (l - 1); l++; } return { l, into: xp, need: 100 + 40 * (l - 1) }; };
  const bar = p => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, Math.round(p * 100)))}%"></i></div>`;
  const row = (left, right) => `<div class="row"><div>${left}</div>${right}</div>`;
  const note = t => `<span class="mut">${t}</span>`;
  const ERRORS = { 'not enough stars': 'Ще не вистачає зірок', 'not allowed': 'Це вже не можна зробити', 'not enough money': 'Стільки грошей на рахунку немає', 'over 100': 'Разом скарбнички не можуть брати більше 100%', 'jar not empty': 'Спершу перекажи з неї гроші', 'deposits off': 'Депозити вимкнені', 'below minimum': 'Замала сума для депозиту', 'over maximum': 'Забагато на депозитах', 'too many': 'Забагато скарбничок' };
  const explain = e => e.offline ? 'Немає зв’язку, спробуй ще раз' : ERRORS[e.message] || e.message;

  // Дія на сервері з повідомленням; undo необов’язковий.
  async function run(text, promise, undo) {
    try { await promise; toast(text, undo); }
    catch (e) { toast(explain(e)); }
    sync();
  }

  function isle(pet, lv, done) {
    const night = matchMedia('(prefers-color-scheme: dark)').matches, color = PETS[pet.kind][1];
    const plants = Array.from({ length: Math.min(done, 14) }, (_, i) => { const x = 40 + i * 18, h = 6 + (i % 3) * 4; return `<path d="M${x} 176v-${h}" stroke="#3f8f45" stroke-width="3"/><circle cx="${x}" cy="${174 - h}" r="5" fill="${['#ff8fa3', '#ffd166', '#b79cff'][i % 3]}"/>`; }).join('');
    return `<svg class="isle" viewBox="0 0 320 210" role="img" aria-label="Острів"><rect width="320" height="210" fill="${night ? '#1d1f48' : '#bfe6f5'}"/><circle cx="276" cy="36" r="18" fill="${night ? '#f3f0d0' : '#ffd966'}"/>
    <ellipse cx="160" cy="172" rx="148" ry="34" fill="${night ? '#3d5c70' : '#a8d672'}"/>
    <path d="M44 150v-42l32-24 32 24v42z" fill="#f4d6a0"/><path d="M36 111l40-32 40 32" stroke="#b9573a" stroke-width="9" fill="none" stroke-linecap="round"/><rect x="66" y="122" width="20" height="28" rx="10" fill="#8a5a44"/>
    ${lv >= 3 ? '<rect x="258" y="112" width="8" height="46" fill="#8a5a44"/><circle cx="262" cy="100" r="26" fill="#62b35b"/>' : ''}
    <ellipse cx="185" cy="137" rx="32" ry="30" fill="${color}"/><circle cx="175" cy="131" r="4" fill="#222"/><circle cx="196" cy="131" r="4" fill="#222"/><path d="M178 144q8 8 16 0" stroke="#222" stroke-width="3" fill="none" stroke-linecap="round"/>${plants}</svg>`;
  }

  const KINDS = { daily: 'Щодня', weekly: 'На тиждень', habit: 'Звички' };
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
    return card(row(`${esc(t.name)}<div class="mut">${t.stars ? `+${t.stars} ★` : '🌱 росте сад'}${t.status === 'redo' ? ' · спробуй ще раз' : ''}</div>`, right));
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
    const todo = d.tasks.filter(t => t.status === 'todo' || t.status === 'redo').sort((a, b) => b.stars - a.stars);
    return `<div class="row"><h1>Привіт, ${esc(me.name)}!</h1><b>★ ${d.free}</b></div>${isle(pet, lv.l, d.done)}
    ${card(`${row(`<b>${esc(pet.name)} · рівень ${lv.l}</b>`, btn('Змінити', 'pet', '', 's m'))}${bar(lv.into / lv.need)}<div class="mut">ще ${lv.need - lv.into} XP до нового рівня</div>`)}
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
    ${!d.tasks.length && !d.rewards.length ? `<div class="wide">${btn('Додати стартовий набір', 'starter', m.id)}</div>` : ''}
    ${groups(d.tasks, t => card(row(`${esc(t.name)} <span class="mut">${t.stars ? `${t.stars} ★` : '🌱 звичка'}</span>`, btn('✕', 'delTask', t.id, 's m'))))}
    <div class="wide">${btn('＋ Нове завдання', 'newTask', m.id)}</div>
    <h2>Нагороди</h2>${d.rewards.map(r => card(row(`${esc(r.name)}<div class="mut">${r.price} ★</div>`, btn('✕', 'delReward', r.id, 's m')))).join('')}
    ${btn('＋ Нова нагорода', 'newReward', '', 's wide')}
    <div class="wide">${btn('💌 Записка', 'note', m.id, 's')}</div>
    ${btn(`⚙️ Ліміт ${d.cap} ★, 1 ★ = ${d.rate / 100} грн`, 'settings', m.id, 's')}`;
  }

  const sheet = html => { const s = document.querySelector('#sheet'); s.innerHTML = `<div>${html}${btn('Закрити', 'close')}</div>`; s.hidden = false; };
  const whole = (v, min, max) => { const n = Math.round(Number(v)); if (!(n >= min && n <= max)) throw new Error(`Число від ${min} до ${max}`); return n; };

  const actions = {
    done: id => run('Зроблено!', core.completeTask(id)),
    want: id => run('Запит надіслано', core.want(id)),
    ok: id => run('Зараховано', core.review(id, true)),
    redo: id => run('Повернуто на доробку', core.review(id, false)),
    give: id => run('Погоджено', core.decide(id, true)),
    deny: id => run('Відхилено', core.decide(id, false)),
    paid: id => run('Записано', core.paid(id)),
    delTask: id => run('Завдання прибрано', core.setActive('tasks', id, false), () => run('Повернуто', core.setActive('tasks', id, true))),
    delReward: id => run('Нагороду прибрано', core.setActive('rewards', id, false), () => run('Повернуто', core.setActive('rewards', id, true))),
    newTask: id => form('Нове завдання', [['name', 'Що зробити', 'text', ''], ['kind', 'Вид', '', '', Object.entries(KINDS)], ['stars', 'Зірки (для звички 0)', 'number', 10]], d => core.addTask(id, d.name.trim(), whole(d.stars, 0, 1000), d.kind)),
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
