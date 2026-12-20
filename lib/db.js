import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { SCHEMA, LEADERS } from './schema.js';

pg.types.setTypeParser(1082, (v) => v); // date ibaki "YYYY-MM-DD"

let pool, ready;

function getPool() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) throw Object.assign(new Error('DATABASE_URL haipo'), { setup: 'Database haijaunganishwa. Admin aunganishe Postgres (Neon) kwenye Vercel, kisha afanye Redeploy.' });
  if (!pool) {
    pool = new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10000 });
    pool.on('error', (e) => console.error('pg pool', e.message));
  }
  return pool;
}

async function init() {
  const c = await getPool().connect();
  try {
    await c.query('begin');
    await c.query('select pg_advisory_xact_lock(728411)');
    const { rows } = await c.query("select to_regclass('kikosi.settings') is not null as ok");
    if (!rows[0].ok) {
      await c.query(SCHEMA);
      await c.query("insert into kikosi.settings values ('salt', $1)", [randomBytes(24).toString('hex')]);
      for (let i = 0; i < LEADERS.length; i++) await c.query('insert into kikosi.leaders (id, name) values ($1, $2)', [i + 1, LEADERS[i]]);
      await c.query("select setval(pg_get_serial_sequence('kikosi.leaders', 'id'), $1)", [LEADERS.length]);
    }
    const salt = (await c.query("select value from kikosi.settings where key = 'salt'")).rows[0].value;
    await c.query('commit');
    return { salt };
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export function boot() {
  if (!ready) ready = init().catch((e) => { ready = null; throw e; });
  return ready;
}

export async function q(text, params) {
  return (await getPool().query(text, params)).rows;
}

export const closePool = () => pool?.end();
