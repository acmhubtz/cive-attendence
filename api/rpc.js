import { boot } from '../lib/db.js';
import { login, logout, whoami } from '../lib/auth.js';
import { userActions, adminActions, Fail, fail } from '../lib/actions.js';

const own = (o, k) => Object.hasOwn(o, k) && o[k];

export default async function handler(req, res) {
  const send = (status, body) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(body));
  };
  try {
    if (req.method !== 'POST' || !/^application\/json/i.test(req.headers['content-type'] || '')) fail(405, 'Ombi halikubaliki.');
    let body;
    try { body = req.body; } catch { fail(400, 'Ombi si sahihi.'); }
    if (!body || typeof body !== 'object') fail(400, 'Ombi si sahihi.');
    const action = String(body.action || '');
    await boot();

    if (action === 'login') { await login(req, res, body.secret, fail); return send(200, { data: true }); }
    if (action === 'logout') { await logout(req, res); return send(200, { data: true }); }

    const me = await whoami(req);
    if (!me) fail(401, 'Ingia kwanza.');
    const fn = own(userActions, action) || (own(adminActions, action) && (me.admin ? adminActions[action] : fail(403, 'Ni admin pekee anayeruhusiwa.')));
    if (!fn) fail(404, 'Kitendo hakipo.');
    return send(200, { data: await fn(me, body) });
  } catch (e) {
    if (e instanceof Fail) return send(e.status, { error: e.message });
    console.error(e);
    return send(e.setup ? 503 : 500, { error: e.setup || 'Hitilafu ya mfumo. Jaribu tena baada ya muda mfupi.' });
  }
}
