import { q } from './db.js';
import { hashCode, newCode } from './auth.js';

export class Fail extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}
export const fail = (status, msg) => { throw new Fail(status, msg); };

const text = (v, label, min, max) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (s.length < min) fail(400, min > 1 && s ? `${label}: andika angalau herufi ${min}.` : `Jaza ${label}.`);
  if (s.length > max) fail(400, `${label}: ni ndefu mno (mwisho herufi ${max}).`);
  return s;
};
const int = (v, label) => (Number.isInteger(v) && v > 0 && v < 2 ** 31 ? v : fail(400, `${label} si sahihi.`));
const uuid = (v) => (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v) ? v : fail(400, 'Mtu huyo si sahihi.'));

export function phone(v) {
  const raw = String(v ?? '').trim();
  let d = raw.replace(/\D/g, '');
  if (!d) fail(400, 'Jaza namba ya simu.');
  if (d.startsWith('00')) d = d.slice(2);
  if (/^2550?\d{9}$/.test(d)) return '0' + d.slice(-9);
  if (/^0\d{9}$/.test(d)) return d;
  if (/^[67]\d{8}$/.test(d)) return '0' + d;
  if (/^(\+|00)/.test(raw) && d.length >= 10 && d.length <= 15) return '+' + d;
  return fail(400, 'Namba ya simu si sahihi. Mfano: 0712 345 678.');
}

const person = (b) => [
  text(b.name, 'jina kamili', 2, 120), phone(b.phone),
  text(b.course, 'course', 1, 120), text(b.block, 'block', 1, 120),
];
const duplicate = (e) => {
  if (e.code === '23505') fail(409, 'Namba hii ya simu tayari ipo kwenye orodha hii.');
  if (e.code === '23503') fail(400, 'Tukio au mhusika hayupo.');
  throw e;
};
const CLOSED = 'Tukio hili limefungwa, orodha haiwezi kubadilishwa. Wasiliana na admin.';

// Kila kitendo hupokea (me, body). "me" hutoka kwenye session, kamwe si kwenye ombi la browser.
export const userActions = {
  async state(me) {
    const events = await q(
      `select e.id, e.name, e.event_date as date, e.venue, e.is_open,
              count(p.id)::int as people
       from kikosi.events e
       left join kikosi.people p on p.event_id = e.id and ($1 or p.leader_id = $2)
       group by e.id order by e.event_date desc, e.id desc`, [me.admin, me.leaderId]);
    const out = { me: { admin: me.admin, name: me.name }, events };
    if (me.admin) out.leaders = await q('select id, name, active, code_hash is not null as has_code from kikosi.leaders order by id');
    return out;
  },

  async 'people.list'(me, b) {
    return q(
      `select id, name, phone, course, block${me.admin ? ', leader_id' : ''} from kikosi.people
       where event_id = $1 and ($2 or leader_id = $3) order by created_at, name`,
      [int(b.event_id, 'Tukio'), me.admin, me.leaderId]);
  },

  async 'person.add'(me, b) {
    const leader = me.admin ? int(b.leader_id, 'Mhusika') : me.leaderId;
    const rows = await q(
      `insert into kikosi.people (event_id, leader_id, name, phone, course, block)
       select id, $2, $3, $4, $5, $6 from kikosi.events where id = $1 and (is_open or $7) returning id`,
      [int(b.event_id, 'Tukio'), leader, ...person(b), me.admin]).catch(duplicate);
    return rows[0] || fail(403, CLOSED);
  },

  async 'person.update'(me, b) {
    const rows = await q(
      `update kikosi.people p set name = $2, phone = $3, course = $4, block = $5, updated_at = now()
       from kikosi.events e where p.id = $1 and e.id = p.event_id and ($6 or (p.leader_id = $7 and e.is_open)) returning p.id`,
      [uuid(b.id), ...person(b), me.admin, me.leaderId]).catch(duplicate);
    return rows[0] || fail(403, 'Mtu huyu hayupo kwenye orodha yako, au tukio limefungwa.');
  },

  async 'person.delete'(me, b) {
    const rows = await q(
      `delete from kikosi.people p using kikosi.events e
       where p.id = $1 and e.id = p.event_id and ($2 or (p.leader_id = $3 and e.is_open)) returning p.id`,
      [uuid(b.id), me.admin, me.leaderId]);
    return rows[0] || fail(403, 'Mtu huyu hayupo kwenye orodha yako, au tukio limefungwa.');
  },

  // Rudisha watu wa tukio lililopita kwenye tukio jipya. Kila mtu hubaki chini ya mhusika wake.
  async 'people.copy'(me, b) {
    if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 1000) fail(400, 'Chagua angalau mtu mmoja.');
    const ev = int(b.event_id, 'Tukio');
    const [e] = await q('select is_open from kikosi.events where id = $1', [ev]);
    if (!e || !(e.is_open || me.admin)) fail(403, CLOSED);
    const rows = await q(
      `insert into kikosi.people (event_id, leader_id, name, phone, course, block)
       select $1, leader_id, name, phone, course, block from kikosi.people
       where id = any($2::uuid[]) and ($3 or leader_id = $4)
       on conflict do nothing returning id`, [ev, b.ids.map(uuid), me.admin, me.leaderId]);
    return { added: rows.length };
  },
};

export const adminActions = {
  async 'event.save'(me, b) {
    const name = text(b.name, 'jina la tukio', 2, 160), venue = text(b.venue, 'mahali', 0, 160);
    const date = String(b.date || '');
    if (!/^20\d\d-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) fail(400, 'Chagua tarehe ya tukio.');
    const rows = b.id
      ? await q('update kikosi.events set name = $2, event_date = $3, venue = $4 where id = $1 returning id', [int(b.id, 'Tukio'), name, date, venue])
      : await q('insert into kikosi.events (name, event_date, venue) values ($1, $2, $3) returning id', [name, date, venue]);
    return rows[0] || fail(404, 'Tukio halipo.');
  },
  async 'event.open'(me, b) {
    const rows = await q('update kikosi.events set is_open = $2 where id = $1 returning id', [int(b.id, 'Tukio'), b.open === true]);
    return rows[0] || fail(404, 'Tukio halipo.');
  },
  async 'event.delete'(me, b) {
    const rows = await q('delete from kikosi.events where id = $1 returning id', [int(b.id, 'Tukio')])
      .catch((e) => (e.code === '23503' || e.code === '23001' ? fail(409, 'Tukio hili lina watu, haliwezi kufutwa.') : fail(500, 'Imeshindikana kufuta.')));
    return rows[0] || fail(404, 'Tukio halipo.');
  },
  async 'leader.save'(me, b) {
    const name = text(b.name, 'jina la mhusika', 2, 120);
    const rows = b.id
      ? await q('update kikosi.leaders set name = $2 where id = $1 returning id', [int(b.id, 'Mhusika'), name])
      : await q('insert into kikosi.leaders (name) values ($1) returning id', [name]);
    return rows[0] || fail(404, 'Mhusika hayupo.');
  },
  async 'leader.active'(me, b) {
    const rows = await q('update kikosi.leaders set active = $2 where id = $1 returning id', [int(b.id, 'Mhusika'), b.active === true]);
    return rows[0] || fail(404, 'Mhusika hayupo.');
  },
  // Namba ya siri huonekana mara moja tu; database huhifadhi hash yake.
  async 'leader.code'(me, b) {
    const id = int(b.id, 'Mhusika'), code = newCode();
    const rows = await q('update kikosi.leaders set code_hash = $2 where id = $1 returning id', [id, await hashCode(code)]);
    if (!rows.length) fail(404, 'Mhusika hayupo.');
    await q('delete from kikosi.sessions where leader_id = $1', [id]);
    return { code };
  },
  // Leta data ya mfumo wa zamani (CSV ya jedwali "entries" la Supabase)
  async import(me, b) {
    const ev = int(b.event_id, 'Tukio');
    if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > 2000) fail(400, 'Faili halina watu, au lina zaidi ya watu 2000.');
    const known = new Set((await q('select id from kikosi.leaders')).map((l) => l.id));
    const good = [], skipped = [];
    b.rows.forEach((r, i) => {
      try {
        const leader = Number(r.person_id);
        if (!known.has(leader)) fail(400, 'Mhusika (person_id) hajulikani.');
        const [name, ph, course, block] = person(r);
        good.push({ leader, name, phone: ph, course, block });
      } catch (e) {
        if (!(e instanceof Fail)) throw e;
        skipped.push({ row: i + 2, why: e.message });
      }
    });
    const rows = await q(
      `insert into kikosi.people (event_id, leader_id, name, phone, course, block)
       select e.id, r.leader, r.name, r.phone, r.course, r.block
       from kikosi.events e, jsonb_to_recordset($2::jsonb) as r(leader int, name text, phone text, course text, block text)
       where e.id = $1 on conflict do nothing returning id`, [ev, JSON.stringify(good)]);
    return { added: rows.length, existing: good.length - rows.length, skipped };
  },
};
