const $app = document.getElementById('app');
let S = null;            // hali kutoka kwenye server
let people = [];         // watu wa tukio lililochaguliwa
let eventId = null;
let tab = 'orodha';
let find = '';
const openGroups = new Set();

// ---------- msaada ----------
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
async function api(action, body) {
  let r, j;
  try {
    r = await fetch('/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, action }) });
    j = await r.json();
  } catch { throw new Error('Mtandao haupatikani. Angalia intaneti kisha jaribu tena.'); }
  if (!r.ok) {
    if (r.status === 401 && action !== 'login' && S) { S = null; document.querySelectorAll('dialog').forEach((d) => d.remove()); gate('Muda wa kuingia umeisha au namba ya siri imebadilishwa. Ingia tena.'); }
    throw Object.assign(new Error(j.error || 'Hitilafu. Jaribu tena.'), { status: r.status });
  }
  return j.data;
}
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'on';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = ''), 3500);
}
const MONTHS = ['Januari', 'Februari', 'Machi', 'Aprili', 'Mei', 'Juni', 'Julai', 'Agosti', 'Septemba', 'Oktoba', 'Novemba', 'Desemba'];
const DAYS = ['Jumapili', 'Jumatatu', 'Jumanne', 'Jumatano', 'Alhamisi', 'Ijumaa', 'Jumamosi'];
const day = (d, long) => { const [y, m, n] = d.split('-').map(Number); return `${long ? DAYS[new Date(y, m - 1, n).getDay()] + ', ' : ''}${n} ${MONTHS[m - 1]} ${y}`; };
const tel = (p) => (/^0\d{9}$/.test(p) ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : p);
const count = (n) => (n === 1 ? 'mtu 1' : `watu ${n}`);
const current = () => S.events.find((e) => e.id === eventId);
const match = (p) => !find || [p.name, p.phone, tel(p.phone), p.course, p.block].join(' ').toLowerCase().includes(find.toLowerCase());

// Kitufe/fomu isibonyezwe mara mbili; kosa lionekane panapohusika
async function busy(btn, errEl, fn) {
  if (btn.disabled) return;
  btn.disabled = true; if (errEl) errEl.textContent = '';
  try { await fn(); } catch (e) { errEl?.isConnected ? (errEl.textContent = e.message) : toast(e.message); }
  btn.disabled = false;
}
function sure(btn, word, fn) { // kubonyeza mara ya pili ndiyo kuthibitisha
  let t;
  btn.addEventListener('click', () => {
    if (!btn.classList.contains('sure')) {
      const old = btn.textContent;
      btn.classList.add('sure'); btn.textContent = word;
      t = setTimeout(() => { btn.classList.remove('sure'); btn.textContent = old; }, 4000);
      return;
    }
    clearTimeout(t); busy(btn, null, fn);
  });
  return btn;
}
function dialog(title, ...kids) {
  const d = h('dialog', { 'aria-label': title }, h('div', { class: 'stack' }, h('h2', null, title), ...kids));
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
function formDialog(title, fields, saveLabel, onSave) {
  const err = h('p', { class: 'error', role: 'alert' }), ok = h('button', { class: 'main' }, saveLabel);
  const form = h('form', { novalidate: true, onsubmit: (ev) => {
    ev.preventDefault();
    busy(ok, err, async () => { await onSave(Object.fromEntries(new FormData(form))); d.close(); });
  } }, fields, err, h('div', { class: 'row' }, ok, h('button', { type: 'button', onclick: () => d.close() }, 'Ghairi')));
  const d = dialog(title, form);
  return d;
}
const field = (label, name, props) => h('label', null, label, h('input', { name, autocomplete: 'off', ...props }));

function download(name, rows) {
  // Alama za mwanzo =,+,-,@ zisigeuke fomula kwenye Excel
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = h('a', { href: url, download: name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() + '.csv' });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---------- kuingia ----------
function gate(msg) {
  const err = h('p', { class: 'error', role: 'alert' }, msg || ''), btn = h('button', null, 'Ingia');
  const input = h('input', { name: 'secret', type: 'password', autocomplete: 'current-password', autocapitalize: 'off', spellcheck: false, required: true });
  const show = h('input', { type: 'checkbox', onchange: () => (input.type = show.checked ? 'text' : 'password') });
  $app.replaceChildren(h('main', { class: 'gate' }, h('div', { class: 'gate-in' },
    h('img', { src: '/logo.png', alt: 'Nembo ya Umoja wa Vijana wa CCM' }),
    h('h1', null, 'Kikosi Kazi UVCCM CIVE'),
    h('form', { onsubmit: (ev) => {
      ev.preventDefault();
      if (!input.value.trim()) { err.textContent = 'Andika namba yako ya siri.'; return input.focus(); }
      busy(btn, err, async () => { await api('login', { secret: input.value }); await start(); });
    } },
    h('label', null, 'Namba yako ya siri', input),
    h('label', { class: 'row check' }, show, 'Onyesha namba'),
    err, btn),
    h('p', { class: 'small' }, 'Huna namba ya siri? Muombe admin wa Kikosi Kazi akutumie.'))));
  input.focus();
}

// ---------- data ----------
async function load() {
  const s = await api('state');
  let id = eventId;
  if (!s.events.some((e) => e.id === id)) {
    // Tukio la karibu zaidi ambalo bado liko wazi; kama hakuna, la mwisho
    const now = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const open = s.events.filter((e) => e.is_open);
    id = (open.filter((e) => e.date >= now).pop() || open[0] || s.events[0])?.id ?? null;
  }
  const list = id ? await api('people.list', { event_id: id }) : [];
  S = s; eventId = id; people = list;
}
async function start() {
  try { await load(); } catch (e) { return S === null && e.status === 401 ? gate() : gate(e.message); }
  render();
}
async function refresh() { await load(); render(true); }

// ---------- ukurasa ----------
function render(keepForm) {
  const form = keepForm && document.getElementById('add-form');
  const focus = document.activeElement?.id === 'find' ? document.activeElement.selectionStart : null;
  const inForm = form && form.contains(document.activeElement) ? document.activeElement : null;
  const e = current();
  const admin = S.me.admin;
  const tabs = admin && h('nav', { class: 'tabs', 'aria-label': 'Sehemu za admin' },
    [['orodha', 'Orodha ya watu'], ['matukio', 'Matukio'], ['wahusika', 'Wahusika']].map(([k, t]) =>
      h('button', { 'aria-current': tab === k && 'page', onclick: () => { tab = k; render(); scrollTo(0, 0); } }, t)));
  const picker = (!admin || tab === 'orodha') && S.events.length > 1 && h('label', null, 'Badilisha tukio',
    h('select', { onchange: (ev) => {
      eventId = Number(ev.target.value); find = ''; openGroups.clear();
      load().then(() => render()).catch((x) => toast(x.message));
    } }, S.events.map((x) => h('option', { value: x.id, selected: x.id === eventId }, `${x.name}, ${day(x.date)}`))));
  const title = admin && tab !== 'orodha' ? [h('h1', null, tab === 'matukio' ? 'Matukio na vikao' : 'Wahusika')]
    : e ? [h('h1', null, e.name), h('p', { class: 'when' }, day(e.date, true) + (e.venue ? `, ${e.venue}` : '')), picker]
      : [h('h1', null, 'Hakuna tukio bado')];

  $app.replaceChildren(
    h('header', { class: 'head' },
      h('div', { class: 'bar' }, h('img', { src: '/logo.png', alt: '' }),
        h('b', null, S.me.name, h('span', null, 'Kikosi Kazi UVCCM CIVE')),
        h('button', { class: 'plain', onclick: async (ev) => busy(ev.target, null, async () => { await api('logout'); S = null; eventId = null; people = []; find = ''; tab = 'orodha'; openGroups.clear(); gate(); }) }, 'Toka')),
      tabs, h('div', { class: 'head-main' }, title)),
    h('main', { class: 'body' }, !admin ? leaderView(e, form) : tab === 'orodha' ? adminList(e) : tab === 'matukio' ? adminEvents() : adminLeaders()));
  if (focus != null) { const f = document.getElementById('find'); f?.focus(); f?.setSelectionRange(focus, focus); }
  inForm?.focus();
}

const suggestions = () => ['course', 'block'].map((k) =>
  h('datalist', { id: 'dl-' + k }, [...new Set(people.map((p) => p[k]))].map((v) => h('option', { value: v }))));

const personFields = (p = {}) => [
  h('label', { class: 'wide' }, 'Jina kamili', h('input', { name: 'name', value: p.name || '', maxLength: 120, autocomplete: 'off' })),
  h('label', { class: 'wide' }, 'Namba ya simu', h('input', { name: 'phone', value: p.phone ? tel(p.phone) : '', type: 'tel', maxLength: 24, autocomplete: 'off', placeholder: '0712 345 678' })),
  h('label', null, 'Course', h('input', { name: 'course', value: p.course || '', maxLength: 120, list: 'dl-course', autocomplete: 'off' })),
  h('label', null, 'Block anayoishi', h('input', { name: 'block', value: p.block || '', maxLength: 120, list: 'dl-block', autocomplete: 'off' })),
];

function addForm(e) {
  const err = h('p', { class: 'error', role: 'alert' }), btn = h('button', { class: 'main wide' }, 'Ongeza');
  const form = h('form', { class: 'add', id: 'add-form', novalidate: true, onsubmit: (ev) => {
    ev.preventDefault();
    busy(btn, err, async () => {
      const v = Object.fromEntries(new FormData(form));
      await api('person.add', { ...v, event_id: Number(form.dataset.event) });
      form.reset(); form.elements.name.focus();
      toast(`${v.name.trim()} ameongezwa`);
      await refresh();
    });
  } }, h('h2', null, 'Andika mtu uliyemleta'), personFields(), btn, err);
  form.dataset.event = e.id;
  return form;
}

function personRow(p, i, dup, editable) {
  const acts = editable && h('div', { class: 'acts' },
    h('button', { class: 'plain', 'aria-label': `Hariri ${p.name}`, onclick: () => formDialog('Hariri taarifa', personFields(p), 'Hifadhi', async (v) => { await api('person.update', { ...v, id: p.id }); toast('Imehifadhiwa'); await refresh(); }) }, 'Hariri'),
    sure(h('button', { class: 'plain red', 'aria-label': `Futa ${p.name}` }, 'Futa'), 'Thibitisha', async () => { await api('person.delete', { id: p.id }); toast(`${p.name} amefutwa`); await refresh(); }));
  const dd = (t, v) => h('div', null, h('dt', null, t), h('dd', null, v));
  return h('li', null, h('span', { class: 'no' }, i + 1),
    h('div', { class: 'who' }, h('b', null, p.name),
      h('dl', null, dd('Simu', h('a', { href: 'tel:' + p.phone }, tel(p.phone))), dd('Course', p.course), dd('Block', p.block)),
      dup && h('span', { class: 'twice' }, dup)), acts);
}
const numbered = (list) => list.map((p, i) => [p, i]).filter(([p]) => match(p));
const findBox = () => h('input', { id: 'find', type: 'search', value: find, placeholder: 'Tafuta jina, simu, course au block', 'aria-label': 'Tafuta mtu', oninput: (ev) => { find = ev.target.value; render(true); } });

function leaderView(e, oldForm) {
  if (!e) return h('p', { class: 'empty' }, 'Admin akishaweka tukio au kikao, litaonekana hapa na utaweza kuandika watu wako.');
  const before = S.events.filter((x) => x.id !== e.id && x.people > 0);
  const rows = numbered(people);
  return [
    ...suggestions(),
    e.is_open ? (oldForm && Number(oldForm.dataset.event) === e.id ? oldForm : addForm(e)) : h('p', { class: 'closed' }, 'Tukio hili limefungwa. Unaweza kuona orodha yako lakini huwezi kuibadilisha.'),
    h('section', null,
      h('div', { class: 'tools' }, h('h2', null, people.length ? `Umeleta ${count(people.length)}` : 'Watu wako'),
        h('div', { class: 'row' },
          e.is_open && before.length > 0 && h('button', { onclick: () => copyDialog(e, before) }, 'Chagua kutoka tukio lingine'),
          people.length > 0 && h('button', { onclick: () => download(`${e.name} - ${S.me.name}`, [['Na.', 'Jina', 'Simu', 'Course', 'Block'], ...people.map((p, i) => [i + 1, p.name, tel(p.phone), p.course, p.block])]) }, 'Pakua orodha'))),
      people.length > 5 && h('div', { class: 'tools' }, findBox()),
      !people.length ? h('p', { class: 'empty' }, e.is_open ? 'Bado hujaandika mtu kwenye tukio hili. Jaza taarifa za mtu wa kwanza hapo juu.' : 'Hukuandika mtu kwenye tukio hili.')
        : rows.length ? h('ol', { class: 'roll' }, rows.map(([p, i]) => personRow(p, i, null, e.is_open)))
          : h('p', { class: 'empty' }, `Hakuna mtu anayelingana na "${find}".`),
      h('p', { class: 'small muted no-print' }, 'Orodha hii unaiona wewe na admin tu.')),
  ];
}

function copyDialog(e, sources) {
  const box = h('div', { class: 'pick' }), err = h('p', { class: 'error', role: 'alert' }), ok = h('button', { class: 'main' }, 'Ongeza waliochaguliwa');
  const here = new Set(people.map((p) => p.phone));
  const fill = async (id) => {
    box.replaceChildren(h('p', { class: 'muted' }, 'Inapakia...'));
    try {
      const list = (await api('people.list', { event_id: id })).filter((p) => !here.has(p.phone));
      box.replaceChildren(...(list.length ? list.map((p) => h('label', null, h('input', { type: 'checkbox', value: p.id }), `${p.name}, ${tel(p.phone)}`)) : [h('p', { class: 'muted' }, 'Watu wote wa tukio hilo tayari wapo kwenye orodha hii.')]));
    } catch (x) { err.textContent = x.message; }
  };
  const sel = h('select', { onchange: () => fill(Number(sel.value)) }, sources.map((x) => h('option', { value: x.id }, `${x.name}, ${day(x.date)}`)));
  ok.onclick = () => busy(ok, err, async () => {
    const ids = [...box.querySelectorAll('input:checked')].map((x) => x.value);
    const r = await api('people.copy', { event_id: e.id, ids });
    d.close(); toast(`Umeongeza ${count(r.added)}`); await refresh();
  });
  const d = dialog('Chagua watu waliokuja tukio lingine', h('label', null, 'Tukio', sel), box, err,
    h('div', { class: 'row' }, ok, h('button', { onclick: () => d.close() }, 'Ghairi'),
      h('button', { class: 'plain', onclick: () => box.querySelectorAll('input').forEach((x) => (x.checked = true)) }, 'Chagua wote')));
  fill(sources[0].id);
}

// ---------- admin ----------
function adminList(e) {
  if (!e) return h('div', null, h('p', { class: 'empty' }, 'Anza kwa kuweka tukio au kikao cha kwanza. Baada ya hapo wahusika wataweza kuandika watu wao.'), h('button', { class: 'main', onclick: () => eventDialog() }, 'Weka tukio'));
  const names = new Map(S.leaders.map((l) => [l.id, l.name]));
  const byPhone = Map.groupBy ? Map.groupBy(people, (p) => p.phone) : people.reduce((m, p) => m.set(p.phone, [...(m.get(p.phone) || []), p]), new Map());
  const dup = (p) => { const o = byPhone.get(p.phone).filter((x) => x.id !== p.id); return o.length ? `Simu hii pia ipo kwa ${o.map((x) => names.get(x.leader_id)).join(', ')}` : null; };
  const groups = S.leaders.map((l) => ({ l, list: people.filter((p) => p.leader_id === l.id) })).filter((g) => g.l.active || g.list.length);
  const wrote = groups.filter((g) => g.list.length).length, unique = byPhone.size;
  const shown = groups.map((g) => ({ ...g, rows: numbered(g.list) })).filter((g) => !find || g.rows.length);
  return [
    ...suggestions(),
    h('section', null,
      h('div', { class: 'tools' },
        h('div', null, h('h2', null, `Jumla ${count(people.length)}`),
          h('p', { class: 'muted' }, `Wahusika ${wrote} kati ya ${groups.length} wameandika.` + (unique < people.length ? ` Namba ${unique} za simu tofauti, baadhi zimeandikwa na zaidi ya mhusika mmoja.` : ''))),
        h('div', { class: 'row' },
          h('button', { disabled: !people.length, onclick: () => download(e.name, [['Mhusika', 'Jina', 'Simu', 'Course', 'Block'], ...groups.flatMap((g) => g.list.map((p) => [g.l.name, p.name, tel(p.phone), p.course, p.block]))]) }, 'Pakua (Excel/CSV)'),
          h('button', { disabled: !people.length, onclick: () => { document.querySelectorAll('details.group').forEach((d) => (d.open = true)); setTimeout(print, 50); } }, 'Chapisha'))),
      !e.is_open && h('p', { class: 'closed' }, 'Tukio limefungwa kwa wahusika. Wewe kama admin bado unaweza kurekebisha.'),
      people.length > 0 && h('div', { class: 'tools' }, findBox()),
      shown.map(({ l, list, rows }) => {
        const d = h('details', { class: 'group', open: !!find || openGroups.has(l.id) },
          h('summary', { onclick: () => { if (!find) d.open ? openGroups.delete(l.id) : openGroups.add(l.id); } }, l.name, h('span', { class: list.length ? '' : 'zero' }, list.length ? count(list.length) : 'Hajaandika')),
          h('div', { class: 'group-in' },
            rows.length > 0 && h('ol', { class: 'roll' }, rows.map(([p, i]) => personRow(p, i, dup(p), true))),
            h('button', { onclick: () => formDialog(`Ongeza mtu wa ${l.name}`, personFields(), 'Ongeza', async (v) => { await api('person.add', { ...v, event_id: e.id, leader_id: l.id }); openGroups.add(l.id); toast(`${v.name.trim()} ameongezwa`); await refresh(); }) }, 'Ongeza mtu')));
        return d;
      }),
      find && !shown.length && h('p', { class: 'empty' }, `Hakuna mtu anayelingana na "${find}".`)),
  ];
}

function eventDialog(e = {}) {
  formDialog(e.id ? 'Hariri tukio' : 'Weka tukio jipya', [
    field('Jina la tukio au kikao', 'name', { value: e.name || '', maxLength: 160 }),
    field('Tarehe', 'date', { type: 'date', value: e.date || '' }),
    field('Mahali (si lazima)', 'venue', { value: e.venue || '', maxLength: 160 }),
  ], 'Hifadhi tukio', async (v) => {
    const r = await api('event.save', { ...v, id: e.id });
    if (!e.id) { eventId = r.id; find = ''; openGroups.clear(); }
    toast('Tukio limehifadhiwa'); await refresh();
  });
}

function adminEvents() {
  return [
    h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => eventDialog() }, 'Weka tukio jipya'),
      S.events.length > 0 && h('button', { onclick: importDialog }, 'Leta data ya mfumo wa zamani')),
    S.events.length ? h('div', { class: 'lines' }, S.events.map((e) => h('div', { class: 'line' },
      h('div', null, h('b', null, e.name), h('p', { class: 'small muted' }, day(e.date) + (e.venue ? `, ${e.venue}` : '')),
        h('p', { class: 'small' }, `${count(e.people)}, `, h('span', { class: e.is_open ? '' : 'off' }, e.is_open ? 'wahusika wanaweza kuandika' : 'limefungwa'))),
      h('div', { class: 'row' },
        h('button', { class: 'plain', onclick: () => { eventId = e.id; tab = 'orodha'; find = ''; openGroups.clear(); refresh().catch((x) => toast(x.message)); } }, 'Ona watu'),
        h('button', { class: 'plain', onclick: () => eventDialog(e) }, 'Hariri'),
        h('button', { class: 'plain', onclick: (ev) => busy(ev.target, null, async () => { await api('event.open', { id: e.id, open: !e.is_open }); toast(e.is_open ? 'Tukio limefungwa' : 'Tukio limefunguliwa'); await refresh(); }) }, e.is_open ? 'Funga' : 'Fungua'),
        !e.people && sure(h('button', { class: 'plain red' }, 'Futa'), 'Thibitisha', async () => { await api('event.delete', { id: e.id }); toast('Tukio limefutwa'); await refresh(); })))))
      : h('p', { class: 'empty' }, 'Hakuna tukio bado. Weka la kwanza ili wahusika waanze kuandika watu wao.'),
  ];
}

function adminLeaders() {
  const nameForm = (l = {}) => formDialog(l.id ? 'Badilisha jina' : 'Ongeza mhusika', [field('Jina la mhusika', 'name', { value: l.name || '', maxLength: 120 })], 'Hifadhi jina',
    async (v) => { await api('leader.save', { ...v, id: l.id }); toast('Imehifadhiwa'); await refresh(); });
  return [
    h('p', { class: 'muted' }, 'Kila mhusika anaingia kwa namba yake ya siri na kuona watu wake tu. Tengeneza namba, kisha mtumie yeye mwenyewe.'),
    h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => nameForm() }, 'Ongeza mhusika')),
    h('div', { class: 'lines' }, S.leaders.map((l) => {
      const make = async () => { const r = await api('leader.code', { id: l.id }); await refresh(); codeDialog(l, r.code); };
      const codeBtn = l.has_code ? sure(h('button', { class: 'plain' }, 'Namba mpya ya siri'), 'Ya zamani itaacha kufanya kazi', make)
        : h('button', { onclick: (ev) => busy(ev.target, null, make) }, 'Tengeneza namba ya siri');
      return h('div', { class: 'line' },
        h('div', null, h('b', null, l.name), h('p', { class: 'small ' + (l.active ? 'muted' : 'off') }, !l.active ? 'Amezuiwa kuingia' : l.has_code ? 'Ana namba ya siri' : 'Hana namba ya siri bado')),
        h('div', { class: 'row' }, l.active && codeBtn, h('button', { class: 'plain', onclick: () => nameForm(l) }, 'Badilisha jina'),
          h('button', { class: 'plain' + (l.active ? ' red' : ''), onclick: (ev) => busy(ev.target, null, async () => { await api('leader.active', { id: l.id, active: !l.active }); toast(l.active ? `${l.name} amezuiwa` : `${l.name} amerudishwa`); await refresh(); }) }, l.active ? 'Zuia' : 'Rudisha')));
    })),
  ];
}

function codeDialog(l, code) {
  const msg = `Habari ${l.name}. Ingia hapa uandike watu uliowaleta kwenye tukio: ${location.origin}\nNamba yako ya siri: ${code}\nUsimpe mtu mwingine namba hii.`;
  const d = dialog(`Namba ya siri ya ${l.name}`, h('p', { class: 'code' }, code),
    h('p', null, 'Namba hii inaonekana mara hii moja tu. Itume sasa kabla hujafunga.'),
    h('div', { class: 'row' },
      h('a', { class: 'btn', href: 'https://wa.me/?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener noreferrer' }, 'Tuma WhatsApp'),
      h('button', { onclick: async () => { try { await navigator.clipboard.writeText(msg); toast('Ujumbe umenakiliwa'); } catch { toast('Imeshindikana kunakili. Iandike namba hii.'); } } }, 'Nakili ujumbe'),
      h('button', { class: 'plain', onclick: () => d.close() }, 'Funga')));
}

function parseCSV(text) {
  const rows = [[]]; let cell = '', quoted = false;
  text = text.replace(/^\ufeff/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell.replace(/\r$/, ''));
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  return (body || []).map((r) => Object.fromEntries(head.map((k, i) => [k.trim(), r[i] ?? ''])));
}
function importDialog() {
  const result = h('div');
  const d = formDialog('Leta data ya mfumo wa zamani', [
    h('p', { class: 'small' }, 'Pakua CSV ya jedwali "entries" kutoka Supabase, kisha ichague hapa. Kila mtu ataenda kwa mhusika wake wa awali.'),
    h('label', null, 'Waweke kwenye tukio', h('select', { name: 'event' }, S.events.map((e) => h('option', { value: e.id }, `${e.name}, ${day(e.date)}`)))),
    h('label', null, 'Faili la CSV', h('input', { type: 'file', name: 'file', accept: '.csv,text/csv' })), result,
  ], 'Leta watu', async (v) => {
    if (!v.file?.size) throw new Error('Chagua faili la CSV.');
    const rows = parseCSV(await v.file.text());
    if (!rows.length || !('person_id' in rows[0])) throw new Error('Faili hili halina safu ya "person_id". Hakikisha ni CSV ya jedwali "entries".');
    const r = await api('import', { event_id: Number(v.event), rows: rows.map(({ person_id, name, phone, course, block }) => ({ person_id, name, phone, course, block })) });
    eventId = Number(v.event); await refresh();
    toast(`Wameongezwa ${count(r.added)}`);
    if (r.skipped.length || r.existing) dialog('Matokeo', h('p', null, `Wameongezwa ${count(r.added)}. Waliokuwepo tayari: ${r.existing}. Walioshindikana: ${r.skipped.length}.`),
      r.skipped.length > 0 && h('div', { class: 'pick' }, r.skipped.map((s) => h('p', { class: 'small' }, `Mstari ${s.row}: ${s.why}`))),
      h('button', { onclick: (ev) => ev.target.closest('dialog').close() }, 'Sawa'));
  });
  return d;
}

// Orodha ijisasishe mtu anaporudi kwenye ukurasa, na kila dakika moja
const quiet = () => { if (S && !document.hidden && !document.querySelector('dialog,.sure')) load().then(() => { if (S && !document.querySelector('dialog,.sure')) render(true); }).catch(() => {}); };
document.addEventListener('visibilitychange', quiet);
setInterval(quiet, 60000);
start();
