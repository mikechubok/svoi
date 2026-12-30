// Бажання, домовленості, ріст малюка.
globalThis.SvoiFamily = function ({ core, esc, card, btn, form, run, explain }) {
  const row = (left, right = '') => `<div class="row"><div>${left}</div>${right}</div>`;
  const mut = t => `<div class="mut">${t}</div>`;
  const date = t => new Date(t).toLocaleDateString('uk', { day: 'numeric', month: 'long', year: 'numeric' });
  const say = p => p.catch(e => { throw new Error(explain(e)); });
  const num = v => Number(String(v).replace(',', '.'));
  const back = () => btn('← Назад', 'tab', core.state.me.role === 'child' ? 'home' : 'family', 's m');
  const owners = () => core.state.members.filter(m => m.role !== 'baby' || core.state.me.role === 'parent');
  // Свої бажання веде власник; за немовля їх ведуть дорослі.
  const mine = owner => owner.id === core.state.me.id || (owner.role === 'baby' && core.state.me.role === 'parent');

  function wishes() {
    const { wishes: all, reservations } = core.lists(), me = core.state.me;
    const item = (w, owner) => {
      const link = /^https?:\/\//i.test(w.url || '') ? ` · <a href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">посилання</a>` : '';
      const booked = reservations.find(r => r.wish_id === w.id);
      const gift = owner.id === me.id || w.done_at ? '' : !booked ? btn('🤫 Я подарую', 'reserve', w.id, 's m') : booked.by_id === me.id ? btn('Дарую ✓ скасувати', 'unreserve', w.id, 'm') : mut('🎁 вже хтось готує');
      const own = mine(owner) ? `<div class="row" style="justify-content:flex-start;margin-top:8px">${btn(w.done_at ? 'Знову хочу' : 'Збулося', 'wishDone', w.id, 's m')}${btn('Змінити', 'wishEdit', w.id, 's m')}${w.owner_id === me.id && me.role === 'child' && w.price_uah && !w.done_at ? btn('🎯 Накопичити', 'wishGoal', w.id, 'm') : ''}</div>` : '';
      return card(`${row(`<b>${w.priority ? '⭐ ' : ''}${w.done_at ? '✓ ' : ''}${esc(w.name)}</b>${mut(`${w.price_uah ? `${w.price_uah} грн` : 'без ціни'}${link}`)}${w.note ? `<div>${esc(w.note)}</div>` : ''}`, gift)}${own}`);
    };
    return `${back()}<h1>Бажання</h1>${owners().map(o => {
      const list = all.filter(w => w.owner_id === o.id).sort((a, b) => !!a.done_at - !!b.done_at || b.priority - a.priority);
      return `<h2>${esc(o.name)}</h2>${list.map(w => item(w, o)).join('') || card(mut('Поки порожньо'))}${mine(o) ? btn('＋ Бажання', 'wishNew', o.id, 's wide') : ''}`;
    }).join('')}`;
  }

  function rules() {
    const list = core.lists().rules, parent = core.state.me.role === 'parent';
    const open = list.filter(r => !r.done_at), done = list.filter(r => r.done_at).reverse();
    return `${back()}<h1>Наші домовленості</h1>${card(mut('Домовляємось, як виправити. Зірки, гроші та XP ніхто не забирає.'))}
    ${open.map(r => card(`<b>${esc(r.rule)}</b><div>Як виправити: ${esc(r.fix)}</div>${r.child_note ? mut(`💬 ${esc(r.child_note)}`) : ''}<div style="margin-top:8px">${parent ? btn('✓ Виправлено', 'ruleDone', r.id, 'm') : btn('Пояснити', 'ruleNote', r.id, 's m')}</div>`)).join('') || card('Відкритих домовленостей немає 👍')}
    ${parent ? btn('＋ Домовленість', 'ruleNew', '', 's wide') : ''}
    ${done.length ? `<h2>Історія</h2>${done.slice(0, 30).map(r => card(row(`${esc(r.rule)}${mut(`виправлено ${date(r.done_at)}`)}`, parent ? btn('Повернути', 'ruleBack', r.id, 's m') : ''))).join('')}` : ''}`;
  }

  function growth() {
    const baby = core.baby(), list = core.lists().growth.filter(g => g.child_id === baby?.id);
    const chart = (key, title, unit) => {
      const p = list.filter(g => g[key]).map(g => [Date.parse(g.measured_on), Number(g[key])]);
      if (p.length < 2) return '';
      const xs = p.map(a => a[0]), ys = p.map(a => a[1]), span = (v, a) => (v - Math.min(...a)) / (Math.max(...a) - Math.min(...a) || 1);
      return card(`<b>${title}: ${ys.at(-1)} ${unit}</b><svg viewBox="0 0 300 80" style="width:100%"><polyline fill="none" stroke="currentColor" stroke-width="3" points="${p.map(([x, y]) => `${8 + span(x, xs) * 284},${72 - span(y, ys) * 64}`).join(' ')}"/></svg>${mut(`від ${ys[0]} ${unit}`)}`);
    };
    return `${btn('← Назад', 'tab', 'baby', 's m')}<h1>Ріст: ${esc(baby?.name || '')}</h1>
    <div class="wide">${btn('＋ Новий замір', 'growthNew')}</div>
    ${chart('kg', 'Вага', 'кг')}${chart('cm', 'Зріст', 'см')}
    ${[...list].reverse().map(g => card(row(`${date(g.measured_on)}${mut([g.kg ? `${Number(g.kg)} кг` : '', g.cm ? `${Number(g.cm)} см` : ''].filter(Boolean).join(' · '))}${g.note ? `<div>${esc(g.note)}</div>` : ''}`, btn('✕', 'growthDel', g.id, 's m')))).join('') || card(mut('Замірів ще немає'))}`;
  }

  const wishForm = (title, w, done) => {
    const fields = [['name', 'Що хочеться', 'text', w?.name || ''], ['price', 'Ціна, грн (0 — невідомо)', 'number', w?.price_uah || 0], ['url', 'Посилання (або «-»)', 'text', w?.url || '-'], ['note', 'Примітка: розмір, колір (або «-»)', 'text', w?.note || '-'],
      ['priority', 'Наскільки хочеться', '', '', [['0', 'Було б гарно'], ['1', '⭐ Дуже хочу']].sort((a, b) => (b[0] === String(w?.priority || 0)) - (a[0] === String(w?.priority || 0)))]];
    if (w) fields.push(['do', 'Дія', '', '', [['save', 'Зберегти'], ['del', 'Видалити бажання']]]);
    form(title, fields, v => {
      if (v.do === 'del') return say(core.removeWish(w.id));
      const url = v.url.trim();
      if (url !== '-' && !/^https?:\/\/\S+$/i.test(url)) throw new Error('Посилання має починатися з https:// (або «-»)');
      const price = Math.round(num(v.price));
      if (!(price >= 0 && price <= 1000000)) throw new Error('Ціна від 0 до 1000000');
      return say(done({ name: v.name.trim().slice(0, 200), price_uah: price || null, url: url === '-' ? null : url, note: v.note.trim() === '-' ? null : v.note.trim(), priority: Number(v.priority) }));
    });
  };
  const wishBy = id => core.lists().wishes.find(w => w.id === id);

  const actions = {
    wishNew: owner => wishForm('Нове бажання', null, body => core.addWish(owner, body)),
    wishEdit: id => wishForm('Бажання', wishBy(id), body => core.editWish(id, body)),
    wishDone: id => run('Записано', core.editWish(id, { done_at: wishBy(id).done_at ? null : new Date().toISOString() })),
    wishGoal: id => {
      const w = wishBy(id);
      form('Накопичити на це', [['share', 'Скільки % з кожного обміну зірок класти сюди', 'number', 0]], v => {
        const share = Math.round(num(v.share));
        if (!(share >= 0 && share <= 100)) throw new Error('Відсоток від 0 до 100');
        return say(core.saveJar(null, w.name.slice(0, 60), w.price_uah * 100, share));
      });
    },
    reserve: id => run('Таємницю збережено 🤫', core.reserve(id)),
    unreserve: id => run('Скасовано', core.unreserve(id)),
    ruleNew: () => form('Домовленість', [['rule', 'Про що домовляємось', 'text', ''], ['fix', 'Як це виправити', 'text', '']], v => say(core.addRule(v.rule.trim(), v.fix.trim()))),
    ruleDone: id => run('Виправлено, молодці', core.closeRule(id, true)),
    ruleBack: id => run('Повернуто', core.closeRule(id, false)),
    ruleNote: id => form('Поясни, як було', [['note', 'Твої слова', 'text', core.lists().rules.find(r => r.id === id)?.child_note || '']], v => say(core.explainRule(id, v.note.trim()))),
    growthNew: () => form('Замір', [['on', 'Дата', 'date', new Date().toLocaleDateString('sv')], ['kg', 'Вага, кг (0 — не міряли)', 'text', 0], ['cm', 'Зріст, см (0 — не міряли)', 'text', 0], ['note', 'Примітка (або «-»)', 'text', '-']], v => {
      const kg = num(v.kg), cm = num(v.cm);
      if (!(kg >= 0 && kg < 200 && cm >= 0 && cm < 250 && kg + cm > 0)) throw new Error('Вкажіть вагу або зріст');
      return say(core.addGrowth(core.baby().id, { measured_on: v.on, kg: kg || null, cm: cm || null, note: v.note.trim() === '-' ? null : v.note.trim() }));
    }),
    growthDel: id => form('Видалити замір', [['ok', 'Точно?', '', '', [['no', 'Залишити'], ['yes', 'Видалити']]]], v => v.ok === 'yes' ? say(core.removeGrowth(id)) : null)
  };

  return { pages: { wishes, rules, growth }, actions };
};
