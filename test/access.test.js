// Huhitaji DATABASE_URL ya database TUPU ya majaribio.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
process.env.ADMIN_PASSWORD = 'siri-ya-majaribio';
const { default: rpc } = await import('../api/rpc.js');
const { closePool, q } = await import('../lib/db.js');
after(closePool);

async function call(jar, action, body = {}, ip = '1.1.1.1') {
  const h = {};
  const res = { setHeader: (k, v) => (h[k] = v), end(b) { this.b = b; } };
  await rpc({ method: 'POST', headers: { 'content-type': 'application/json', cookie: jar.c || '', 'x-real-ip': ip }, body: { action, ...body } }, res);
  if (h['Set-Cookie']) jar.c = h['Set-Cookie'].split(';')[0];
  return { status: res.statusCode, ...JSON.parse(res.b) };
}
const P = (name, phone) => ({ name, phone, course: 'BSc TE', block: 'Block 3' });

test('mhusika huona na kubadilisha watu wake tu; admin huona wote', async () => {
  const admin = {}, a = {}, b = {}, nobody = {};
  // uanzishaji wa pamoja (requests nyingi kwa wakati mmoja)
  const first = await Promise.all([1, 2, 3].map(() => call({}, 'state')));
  first.forEach((r) => assert.equal(r.status, 401));

  assert.equal((await call(admin, 'login', { secret: 'siri-ya-majaribio' })).status, 200);
  const ev = (await call(admin, 'event.save', { name: 'Kikao', date: '2026-12-28', venue: 'LRB' })).data.id;
  const ev2 = (await call(admin, 'event.save', { name: 'Kikao 2', date: '2027-01-08' })).data.id;
  const codeA = (await call(admin, 'leader.code', { id: 1 })).data.code;
  const codeB = (await call(admin, 'leader.code', { id: 2 })).data.code;
  assert.equal((await call(a, 'login', { secret: codeA.toLowerCase().replace('-', ' ') })).status, 200);
  assert.equal((await call(b, 'login', { secret: codeB })).status, 200);

  const pa = (await call(a, 'person.add', { event_id: ev, ...P('Asha Juma', '+255 712 345 678') })).data.id;
  // kujaribu kuandika chini ya mhusika mwingine: leader_id ya browser hupuuzwa
  const pb = (await call(b, 'person.add', { event_id: ev, leader_id: 1, ...P('Baraka Ali', '0755000111') })).data.id;

  const la = (await call(a, 'people.list', { event_id: ev })).data;
  assert.deepEqual(la.map((p) => p.name), ['Asha Juma']);
  assert.equal(la[0].phone, '0712345678');
  assert.deepEqual((await call(b, 'people.list', { event_id: ev, leader_id: 1, admin: true })).data.map((p) => p.name), ['Baraka Ali']);
  assert.equal((await call(admin, 'people.list', { event_id: ev })).data.length, 2);
  const sa = (await call(a, 'state')).data;
  assert.equal(sa.leaders, undefined);
  assert.equal(sa.events.find((e) => e.id === ev).people, 1);

  // kugusa mtu wa mwingine
  assert.equal((await call(a, 'person.update', { id: pb, ...P('X Y', '0700000000') })).status, 403);
  assert.equal((await call(a, 'person.delete', { id: pb })).status, 403);
  assert.equal((await call(a, 'people.copy', { event_id: ev2, ids: [pb] })).data.added, 0);
  assert.equal((await call(a, 'people.copy', { event_id: ev2, ids: [pa, pb] })).data.added, 1);
  for (const x of ['event.save', 'event.open', 'event.delete', 'leader.save', 'leader.active', 'leader.code', 'import'])
    assert.equal((await call(a, x, { id: 1 })).status, 403, x);
  for (const x of ['state', 'people.list', 'person.add', 'person.delete', 'leader.code']) assert.equal((await call(nobody, x)).status, 401, x);
  for (const x of ['constructor', '__proto__', 'toString']) assert.equal((await call(a, x)).status, 404, x);

  // marudio na makosa ya kujaza
  assert.equal((await call(a, 'person.add', { event_id: ev, ...P('Asha', '0712345678') })).status, 409);
  assert.equal((await call(a, 'person.add', { event_id: ev, ...P('Asha', '12') })).status, 400);
  assert.equal((await call(a, 'person.add', { event_id: ev, ...P('', '0712345679') })).status, 400);

  // tukio likifungwa
  await call(admin, 'event.open', { id: ev, open: false });
  assert.equal((await call(a, 'person.add', { event_id: ev, ...P('Mpya Mtu', '0712345679') })).status, 403);
  assert.equal((await call(a, 'person.update', { id: pa, ...P('Mpya', '0712345679') })).status, 403);
  assert.equal((await call(a, 'person.delete', { id: pa })).status, 403);
  assert.equal((await call(admin, 'person.update', { id: pa, ...P('Asha Juma M', '0712345678') })).status, 200);
  assert.equal((await call(admin, 'event.delete', { id: ev })).status, 409);

  // data ya zamani
  const im = (await call(admin, 'import', { event_id: ev, rows: [{ person_id: '3', ...P('Zamani Mtu', '0688111222') }, { person_id: '99', ...P('Hana', '0688111223') }, { person_id: '3', ...P('Z', '0688111224') }] })).data;
  assert.equal(im.added, 1); assert.equal(im.skipped.length, 2);

  // namba mpya huondoa ya zamani na kumtoa aliyeingia; kuzima akaunti vilevile
  await call(admin, 'leader.code', { id: 1 });
  assert.equal((await call(a, 'state')).status, 401);
  assert.equal((await call(a, 'login', { secret: codeA })).status, 401);
  await call(admin, 'leader.active', { id: 2, active: false });
  assert.equal((await call(b, 'state')).status, 401);
  assert.equal((await call(b, 'login', { secret: codeB })).status, 401);

  // kubadilisha ADMIN_PASSWORD huondoa session za admin
  process.env.ADMIN_PASSWORD = 'nyingine-kabisa';
  assert.equal((await call(admin, 'state')).status, 401);
  process.env.ADMIN_PASSWORD = '';
  assert.equal((await call({}, 'login', { secret: '' })).status, 503);
  process.env.ADMIN_PASSWORD = 'siri-ya-majaribio';
  assert.equal((await call(admin, 'logout')).status, 200);
  assert.equal((await call(admin, 'state')).status, 401);
});

test('kubahatisha namba ya siri huzuiwa', async () => {
  const r = [];
  for (let i = 0; i < 31; i++) r.push((await call({}, 'login', { secret: 'kosa' }, '9.9.9.9')).status);
  assert.equal(r[29], 401); assert.equal(r[30], 429);
  const [{ n }] = await q('select count(*)::int n from kikosi.leaders'); assert.equal(n, 11);
});
