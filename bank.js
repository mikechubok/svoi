// «Банк тата»: екран дитини й фінансовий кабінет батьків. Суми з сервера в копійках.
globalThis.SvoiBank = function ({ core, esc, card, btn, form, run, explain }) {
  const uah = kop => (kop / 100).toLocaleString('uk', { maximumFractionDigits: 2 }) + ' грн';
  const kopOf = v => { const n = Math.round(Number(String(v).replace(',', '.').replace(/\s/g, '')) * 100); if (!(n > 0 && n <= 100000000)) throw new Error('Введіть суму в гривнях'); return n; };
  const date = t => new Date(t).toLocaleDateString('uk', { day: 'numeric', month: 'long' });
  const row = (left, right = '') => `<div class="row"><div>${left}</div>${right}</div>`;
  const mut = t => `<div class="mut">${t}</div>`;
  const bar = p => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, Math.round(p * 100)))}%"></i></div>`;
  const COLORS = { teal: ['Морський', '#1f7a6c', '#5cc2a5'], violet: ['Фіолетовий', '#5b3f9e', '#a98bea'], coral: ['Кораловий', '#c4523f', '#f4a06e'], night: ['Нічне небо', '#1d2150', '#5560c0'] };
  const WHAT = { exchange: 'Обмін зірок', move: 'Переказ', deposit: 'На депозит', return: 'Повернення з депозиту', bonus: '💝 Відсотки від тата', payout: 'Виплата', refund: 'Виплату скасовано', gift: '🎁 Подарунок', fix: 'Виправлення' };
  const STATUS = { requested: 'чекає батьків', approved: 'погоджено, ще не віддали', paid: 'віддано', rejected: 'відхилено', cancelled: 'скасовано' };
  const say = p => p.catch(e => { throw new Error(explain(e)); });   // помилка показується у формі
  const options = accounts => accounts.map(a => [a.id, `${esc(a.name)} · ${uah(a.balance)}`]);
  // Обраний рахунок першим.
  const first = (accounts, id) => [...accounts].sort((a, b) => (b.id === id) - (a.id === id));
  const mine = () => core.bankOf(core.state.me.id);
  const bonusOf = d => Math.min(Math.round(d.kop * d.rate_bp / 10000), d.cap_kop);

  const history = (b, n) => b.entries.slice(0, n).map(e => `<div class="row mut"><span>${WHAT[e.kind]}${e.note ? `: ${esc(e.note)}` : ''} · ${esc(b.name(e.account_id))}</span><span>${e.kop > 0 ? '+' : ''}${uah(e.kop)}</span></div>`).join('') || mut('Операцій ще не було');

  function kid(me) {
    const b = core.bankOf(me.id), d = core.child(me.id), c = COLORS[me.card_color || 'teal'];
    const spend = b.accounts.find(a => a.kind === 'spend');
    if (!spend) return `<h1>Банк тата</h1>${card('Відкриваємо рахунки…')}`;
    const jars = b.accounts.filter(a => a.kind === 'jar');
    return `<h1>Банк тата</h1>
    <div class="bankcard" style="background:linear-gradient(135deg,${c[1]},${c[2]})">
      <div class="row"><b>${esc(me.name)}</b><span>${{ lantern: '🏮', leaf: '🍃', cloud: '☁️' }[me.pet_kind || 'lantern']}</span></div>
      <div class="sum">${uah(spend.balance)}</div><div>доступно витратити</div>
      <div class="row"><span>відкладено ${uah(b.total - spend.balance)}</span>${btn('Колір', 'cardColor', '', 's m')}</div>
    </div>
    ${card(row(`<b>★ ${d.free}</b>${mut(`це ${uah(d.free * d.rate * 1)}`)}`, d.free > 0 ? btn('Обміняти', 'exchange', '', 'm') : ''))}
    <div class="grid">${btn('Попросити гроші', 'payout')}${btn('Переказати', 'move', '', 's')}</div>
    ${b.pending.map(p => card(row(`${uah(p.kop)}${mut(STATUS[p.status])}`, btn('Скасувати', 'cancelPayout', p.id, 's m')))).join('')}
    <h2>Скарбнички</h2>
    ${card(row(`<b>${esc(spend.name)}</b>${mut(`${100 - jars.reduce((s, a) => s + a.share, 0)}% з кожного обміну`)}`, `<b>${uah(spend.balance)}</b>`))}
    ${jars.map(a => card(`${row(`<b>${esc(a.name)}</b>${mut(`${a.share}% з кожного обміну`)}`, `<b>${uah(a.balance)}</b>`)}
      ${a.goal_kop ? `${bar(a.balance / a.goal_kop)}${mut(a.balance >= a.goal_kop ? 'Ціль досягнута! 🎉' : `${Math.floor(a.balance * 100 / a.goal_kop)}% · залишилося ${uah(a.goal_kop - a.balance)}${b.weeks(a) ? ` · приблизно ${b.weeks(a)} тиж.` : ''}`)}` : ''}
      <div style="margin-top:8px">${btn('Змінити', 'jar', a.id, 's m')}</div>`)).join('')}
    <div class="wide">${btn('＋ Нова скарбничка', 'jar', '', 's')}</div>
    <h2>Депозити</h2>
    ${b.active.map(x => card(row(`<b>${uah(x.kop)}</b>${mut(`до ${date(x.matures_at)} · +${uah(bonusOf(x))} від тата`)}`, btn('Забрати', 'closeDeposit', x.id, 's m')))).join('')}
    ${b.rules.deposit_on ? btn('＋ Покласти на депозит', 'deposit', '', 's wide') : card(mut('Депозити зараз вимкнені'))}
    <h2>Мої підсумки</h2>${card([['Зароблено цього тижня', `${d.earned} з ${d.cap} ★`], ['Зароблено за місяць', `${b.stats.stars_month} ★`], ['Отримано за місяць', uah(b.stats.paid_month)], ['Відсотків за весь час', uah(b.stats.interest)], ['Усього в банку', uah(b.total)]].map(([k, v]) => `<div class="row"><span>${k}</span><b>${v}</b></div>`).join(''))}
    <h2>Операції</h2>${card(history(b, 12))}`;
  }

  function parent(m) {
    const b = core.bankOf(m.id);
    if (!b.accounts.length) return '';
    return `<h2>Банк тата</h2>
    ${card(`${mut(`Скільки відкласти для: ${esc(m.name)}`)}<div class="big">${uah(b.owed.all)}</div>${mut(`незамінені зірки ${uah(b.owed.stars)} · у банку ${uah(b.total)}${b.owed.requests ? ` · обіцяні виплати ${uah(b.owed.requests)}` : ''}`)}${b.owed.bonus ? mut(`окремо можливі відсотки: до ${uah(b.owed.bonus)}`) : ''}`)}
    ${b.pending.map(p => card(`${row(`<b>Просить ${uah(p.kop)}</b>${mut(STATUS[p.status])}`)}<div class="grid" style="margin:8px 0 0">${btn('Ні', 'rejectPayout', p.id, 's m')}${p.status === 'approved' ? btn('Гроші віддано', 'payPayout', p.id, 'm') : btn('Погоджую', 'approvePayout', p.id, 'm')}</div>`)).join('')}
    ${card(b.accounts.map(a => `<div class="row"><span>${esc(a.name)}</span><b>${uah(a.balance)}</b></div>`).join('') + b.active.map(x => `<div class="row"><span>Депозит до ${date(x.matures_at)}</span><b>${uah(x.kop)}</b></div>`).join(''))}
    ${card(history(b, 8))}
    <div class="grid">${btn('Подарунок чи виправлення', 'adjust', m.id, 's')}${btn('Правила банку', 'bankRules', m.id, 's')}</div>`;
  }

  const actions = {
    exchange: () => {
      const d = core.child(core.state.me.id);
      form('Обмін зірок на гривні', [['stars', `Скільки зірок (маєш ${d.free}, 1 ★ = ${uah(d.rate)})`, 'number', d.free]], v => {
        const n = Math.round(Number(v.stars));
        if (!(n > 0 && n <= d.free)) throw new Error(`Число від 1 до ${d.free}`);
        return say(core.exchange(n));
      });
    },
    move: () => {
      const a = mine().accounts;
      form('Переказ', [['from', 'Звідки', '', '', options(a)], ['to', 'Куди', '', '', options(a.slice(1).concat(a[0]))], ['sum', 'Скільки, грн', 'text', '']], v => {
        if (v.from === v.to) throw new Error('Обери два різні рахунки');
        return say(core.move(v.from, v.to, kopOf(v.sum)));
      });
    },
    jar: id => {
      const a = mine().accounts.find(x => x.id === id);
      const fields = [['name', 'Назва (можна з емодзі)', 'text', a?.name || ''], ['goal', 'Ціль, грн (0 — без цілі)', 'text', a?.goal_kop ? a.goal_kop / 100 : 0], ['share', 'Скільки % з кожного обміну', 'number', a?.share ?? 0]];
      if (a) fields.push(['do', 'Дія', '', '', [['save', 'Зберегти'], ['del', 'Прибрати (лише порожню)']]]);
      form(a ? 'Скарбничка' : 'Нова скарбничка', fields, v => {
        if (v.do === 'del') return say(core.removeJar(id));
        const share = Math.round(Number(v.share));
        if (!(share >= 0 && share <= 100)) throw new Error('Відсоток від 0 до 100');
        return say(core.saveJar(a?.id || null, v.name.trim(), Number(String(v.goal).replace(',', '.')) > 0 ? kopOf(v.goal) : null, share));
      });
    },
    deposit: () => {
      const b = mine(), r = b.rules;
      form('Депозит', [['from', 'Звідки', '', '', options(b.accounts)], ['sum', `Сума, грн (від ${uah(r.deposit_min_kop)})`, 'text', r.deposit_min_kop / 100]], v => {
        const kop = kopOf(v.sum), busy = b.active.reduce((s, x) => s + x.kop, 0);
        if (kop < r.deposit_min_kop) throw new Error(`Найменше ${uah(r.deposit_min_kop)}`);
        if (kop + busy > r.deposit_max_kop) throw new Error(`Разом на депозитах не більше ${uah(r.deposit_max_kop)}`);
        if (kop > b.accounts.find(a => a.id === v.from).balance) throw new Error('Стільки на рахунку немає');
        // Спершу показуємо умови, відкриваємо лише після «Так».
        const until = Date.now() + r.deposit_days * 86400000;
        const bonus = Math.max(0, Math.min(Math.round(kop * r.deposit_rate_bp / 10000), r.bonus_cap_kop - b.active.filter(x => new Date(x.matures_at).getMonth() === new Date(until).getMonth()).reduce((s, x) => s + bonusOf(x), 0)));
        setTimeout(() => form('Перевір умови', [['ok', `Кладеш ${uah(kop)} сьогодні, ${date(Date.now())}. ${date(until)} отримаєш ${uah(kop + bonus)}, з них ${uah(bonus)} від тата. Забрати раніше можна: повернеться вся сума, але без відсотків.`, '', '', [['yes', 'Так, відкрити'], ['no', 'Не зараз']]]], c => c.ok === 'yes' ? say(core.openDeposit(v.from, kop)) : null));
      });
    },
    closeDeposit: id => form('Забрати з депозиту', [['ok', 'Повернеться вся сума, але без відсотків', '', '', [['no', 'Залишити'], ['yes', 'Забрати зараз']]]], v => v.ok === 'yes' ? say(core.closeDeposit(id)) : null),
    payout: () => {
      const b = mine();
      form('Попросити гроші', [['from', 'З якого рахунку', '', '', options(b.accounts)], ['sum', 'Скільки, грн (зазвичай видають у неділю)', 'text', '']], v => say(core.payout(v.from, kopOf(v.sum))));
    },
    cancelPayout: id => run('Скасовано, гроші повернулися', core.decidePayout(id, 'cancel')),
    approvePayout: id => run('Погоджено. Коли віддасте, натисніть «Гроші віддано»', core.decidePayout(id, 'approve')),
    payPayout: id => run('Записано як віддане', core.decidePayout(id, 'pay')),
    rejectPayout: id => run('Відхилено, гроші повернулися', core.decidePayout(id, 'reject')),
    cardColor: () => {
      const now = core.state.me.card_color || 'teal';
      form('Колір картки', [['color', 'Колір', '', '', Object.entries(COLORS).map(([k, v]) => [k, v[0]]).sort((a, b) => (b[0] === now) - (a[0] === now))]], v => say(core.setCard(v.color)));
    },
    adjust: id => {
      const b = core.bankOf(id);
      form('Подарунок чи виправлення', [['acc', 'Рахунок', '', '', options(b.accounts)], ['dir', 'Дія', '', '', [['add', 'Додати (подарунок, бонус)'], ['sub', 'Зняти (виправити помилку)']]], ['sum', 'Сума, грн', 'text', ''], ['why', 'Причина (дитина її бачить)', 'text', '']], v => {
        if (v.why.trim().length < 3) throw new Error('Напишіть причину');
        return say(core.adjust(v.acc, kopOf(v.sum) * (v.dir === 'sub' ? -1 : 1), v.why.trim()));
      });
    },
    bankRules: id => {
      const r = core.bankOf(id).rules;
      form('Правила банку', [['on', 'Депозити', '', '', [['yes', 'Увімкнені'], ['no', 'Вимкнені']].sort((a, b) => (b[0] === 'yes') === r.deposit_on ? 1 : -1)], ['rate', 'Відсоток за строк', 'text', r.deposit_rate_bp / 100], ['days', 'Строк, днів', 'number', r.deposit_days], ['min', 'Найменший депозит, грн', 'text', r.deposit_min_kop / 100], ['max', 'Найбільше на депозитах, грн', 'text', r.deposit_max_kop / 100], ['cap', 'Відсотків не більше за місяць, грн', 'text', r.bonus_cap_kop / 100]], v => {
        const rate = Math.round(Number(String(v.rate).replace(',', '.')) * 100), days = Math.round(Number(v.days));
        if (!(rate >= 0 && rate <= 5000 && days >= 1 && days <= 366)) throw new Error('Відсоток 0–50, строк 1–366 днів');
        return say(core.bankRules({ deposit_on: v.on === 'yes', deposit_rate_bp: rate, deposit_days: days, deposit_min_kop: kopOf(v.min), deposit_max_kop: kopOf(v.max), bonus_cap_kop: kopOf(v.cap) }));
      });
    }
  };

  return { kid, parent, actions };
};
