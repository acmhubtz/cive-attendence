import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { boot, q } from './db.js';

const kdf = promisify(scrypt);
const sha = (s) => createHash('sha256').update(s).digest();
const COOKIE = 'kk_sid';
const DAYS = 30;
// Bila herufi zinazochanganya (0/O, 1/I/L)
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const slowHash = async (s) => (await kdf(s, (await boot()).salt, 32)).toString('hex');
export const normCode = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
export const hashCode = (code) => slowHash('code:' + normCode(code));
export const newCode = () => {
  const c = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return c.slice(0, 4) + '-' + c.slice(4);
};

const adminPassword = () => {
  const p = process.env.ADMIN_PASSWORD || '';
  return p.length >= 10 ? p : null;
};
let tag; // hukumbukwa ili scrypt isirudiwe kila ombi
async function adminTag() {
  const p = adminPassword();
  if (!p) return null;
  if (tag?.p !== p) tag = { p, v: await slowHash('admin:' + p) };
  return tag.v;
}

const cookie = (value, maxAge) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${process.env.VERCEL ? '; Secure' : ''}`;
const readToken = (req) => (req.headers.cookie || '').match(/(?:^|;\s*)kk_sid=([a-f0-9]{64})/)?.[1];

export async function login(req, res, secret, fail) {
  const ip = String(req.headers['x-real-ip'] || req.socket?.remoteAddress || '-').slice(0, 64);
  await q("delete from kikosi.login_attempts where at < now() - interval '15 minutes'");
  const [attempt] = await q('insert into kikosi.login_attempts (ip) values ($1) returning id', [ip]);
  const [{ n }] = await q("select count(*)::int as n from kikosi.login_attempts where ip = $1 and at > now() - interval '15 minutes'", [ip]);
  if (n > 30) fail(429, 'Majaribio ni mengi mno. Subiri dakika 15 kisha jaribu tena.');

  const s = String(secret || '').trim().slice(0, 200);
  const pw = adminPassword();
  let leaderId = null, aTag = null;
  if (pw && timingSafeEqual(sha(s), sha(pw))) aTag = await adminTag();
  else {
    const [l] = normCode(s).length === 8
      ? await q('select id from kikosi.leaders where code_hash = $1 and active', [await hashCode(s)]) : [];
    if (!l) {
      if (!pw) fail(503, 'ADMIN_PASSWORD haijawekwa kwenye Vercel, au ina herufi chini ya 10.');
      fail(401, 'Namba ya siri si sahihi. Iangalie tena au muulize admin akupe mpya.');
    }
    leaderId = l.id;
  }
  await q('delete from kikosi.login_attempts where id = $1', [attempt.id]);
  await q('delete from kikosi.sessions where expires_at < now()');
  const token = randomBytes(32).toString('hex');
  await q(`insert into kikosi.sessions values ($1, $2, $3, now() + interval '${DAYS} days')`, [sha(token).toString('hex'), leaderId, aTag]);
  res.setHeader('Set-Cookie', cookie(token, DAYS * 86400));
}

export async function logout(req, res) {
  const t = readToken(req);
  if (t) await q('delete from kikosi.sessions where token_hash = $1', [sha(t).toString('hex')]);
  res.setHeader('Set-Cookie', cookie('', 0));
}

// Hurudisha { admin: true } au { admin: false, leaderId, name } au null
export async function whoami(req) {
  const t = readToken(req);
  if (!t) return null;
  const [s] = await q(
    `select s.leader_id, s.admin_tag, l.name, l.active from kikosi.sessions s
     left join kikosi.leaders l on l.id = s.leader_id
     where s.token_hash = $1 and s.expires_at > now()`, [sha(t).toString('hex')]);
  if (!s) return null;
  if (s.admin_tag) return s.admin_tag === (await adminTag()) ? { admin: true, leaderId: null, name: 'Admin' } : null;
  return s.active ? { admin: false, leaderId: s.leader_id, name: s.name } : null;
}
