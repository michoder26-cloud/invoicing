import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Production (Vercel): Postgres on Neon through DATABASE_URL.
// Local development and tests: an embedded PGlite database under .data/ (or in memory).
const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;

async function openDatabase() {
  if (connectionString) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(connectionString);
    return (text, params = []) => sql.query(text, params);
  }
  const { PGlite } = await import('@electric-sql/pglite');
  let dataDir;
  if (process.env.DB_PATH !== ':memory:') {
    dataDir = process.env.DB_PATH || fileURLToPath(new URL('../.data/pglite', import.meta.url));
    mkdirSync(dataDir, { recursive: true });
  }
  const db = new PGlite(dataDir);
  return async (text, params = []) => (await db.query(text, params)).rows;
}

const schema = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    profile TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS sessions_expiration ON sessions(expires_at)',
  // Guest accounts have no email or password until the person saves the account.
  'ALTER TABLE users ALTER COLUMN email DROP NOT NULL',
  'ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL',
  `CREATE TABLE IF NOT EXISTS invoice_sequences (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    year TEXT NOT NULL,
    serial INTEGER NOT NULL,
    PRIMARY KEY (user_id, year)
  )`,
  `CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (user_id, number)
  )`,
  'CREATE INDEX IF NOT EXISTS invoices_recency ON invoices(user_id, created_at DESC, id DESC)',
  `CREATE TABLE IF NOT EXISTS notes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS notes_recency ON notes(user_id, created_at DESC)',
];

let ready;
function database() {
  ready ??= (async () => {
    const query = await openDatabase();
    // Two cold starts can create the tables at the same moment; the loser retries once the winner is done.
    for (let attempt = 1; ; attempt++) {
      try {
        for (const statement of schema) await query(statement);
        return query;
      } catch (error) {
        if (attempt >= 4) throw error;
        await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
      }
    }
  })().catch((error) => { ready = undefined; throw error; });
  return ready;
}

async function query(text, params) {
  return (await database())(text, params);
}

export const UNIQUE_VIOLATION = '23505';

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function toInvoice(record) {
  if (!record) return undefined;
  return {
    ...JSON.parse(record.payload),
    id: record.id,
    number: record.number,
    createdAt: record.created_at,
    updatedAt: record.updated_at,
  };
}

export async function createUser(name, email, passwordHash) {
  const user = { id: randomUUID(), name, email };
  await query('INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)',
    [user.id, name, email, passwordHash]);
  return { ...user, guest: false };
}

export async function createGuest() {
  const user = { id: randomUUID(), name: '', email: null, guest: true };
  await query('INSERT INTO users (id, name) VALUES ($1, $2)', [user.id, user.name]);
  return user;
}

// Turns a guest into a full account, keeping its invoices, notes and business details.
export async function claimGuest(userId, name, email, passwordHash) {
  const [row] = await query(`UPDATE users SET name = $2, email = $3, password_hash = $4
    WHERE id = $1 AND email IS NULL RETURNING id, name, email`, [userId, name, email, passwordHash]);
  return row && { ...row, guest: false };
}

export async function findUser(email) {
  const [row] = await query('SELECT id, name, email, password_hash FROM users WHERE email = $1', [email]);
  return row;
}

export async function startSession(userId, durationMs) {
  const now = Date.now();
  await query('DELETE FROM sessions WHERE expires_at <= $1', [now]);
  // Guests that nobody can open any more (no live session) are removed after a day.
  await query(`DELETE FROM users WHERE email IS NULL AND created_at < now() - interval '1 day'
    AND NOT EXISTS (SELECT 1 FROM sessions WHERE sessions.user_id = users.id)`);
  const token = randomBytes(32).toString('base64url');
  await query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [hashToken(token), userId, now + durationMs]);
  return token;
}

export async function findSessionUser(token) {
  if (!token) return undefined;
  const [row] = await query(`SELECT users.id, users.name, users.email, users.email IS NULL AS guest FROM sessions
    JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = $1 AND sessions.expires_at > $2`,
  [hashToken(token), Date.now()]);
  return row;
}

export async function endSession(token) {
  if (token) await query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}

export async function readProfile(user) {
  const [row] = await query('SELECT profile FROM users WHERE id = $1', [user.id]);
  return row?.profile ? JSON.parse(row.profile) : {
    businessName: user.name, email: user.email ?? '', address: '', taxId: '', paymentDetails: '',
    logo: '', stamp: '', signature: '',
  };
}

export async function saveProfile(userId, profile) {
  await query('UPDATE users SET profile = $1 WHERE id = $2', [JSON.stringify(profile), userId]);
  return profile;
}

export async function listInvoices(userId) {
  const rows = await query(`SELECT id, number, payload, created_at, updated_at FROM invoices
    WHERE user_id = $1 ORDER BY created_at DESC, id DESC`, [userId]);
  return rows.map(toInvoice);
}

export async function readInvoice(userId, id) {
  const [row] = await query(`SELECT id, number, payload, created_at, updated_at FROM invoices
    WHERE user_id = $1 AND id = $2`, [userId, id]);
  return toInvoice(row);
}

export async function createInvoice(userId, fields, id = randomUUID()) {
  const existing = await readInvoice(userId, id);
  if (existing) return existing;
  const year = fields.issueDate.slice(0, 4);
  const [{ serial }] = await query(`INSERT INTO invoice_sequences (user_id, year, serial) VALUES ($1, $2, 1)
    ON CONFLICT (user_id, year) DO UPDATE SET serial = invoice_sequences.serial + 1 RETURNING serial`, [userId, year]);
  const number = `INV-${year}-${String(serial).padStart(4, '0')}`;
  const timestamp = new Date().toISOString();
  await query(`INSERT INTO invoices (id, user_id, number, payload, created_at, updated_at)
    VALUES ($1, $2, $3, $4, $5, $5)`, [id, userId, number, JSON.stringify(fields), timestamp]);
  return { ...fields, id, number, createdAt: timestamp, updatedAt: timestamp };
}

export async function saveInvoice(userId, id, fields) {
  const timestamp = new Date().toISOString();
  const [row] = await query(`UPDATE invoices SET payload = $1, updated_at = $2 WHERE user_id = $3 AND id = $4
    RETURNING id, number, payload, created_at, updated_at`, [JSON.stringify(fields), timestamp, userId, id]);
  return toInvoice(row);
}

export async function removeInvoice(userId, id) {
  const rows = await query('DELETE FROM invoices WHERE user_id = $1 AND id = $2 RETURNING id', [userId, id]);
  return rows.length > 0;
}

export async function listNotes(userId) {
  return query('SELECT id, body, created_at AS "createdAt" FROM notes WHERE user_id = $1 ORDER BY created_at DESC, id DESC', [userId]);
}

export async function addNote(userId, body) {
  const note = { id: randomUUID(), body, createdAt: new Date().toISOString() };
  await query('INSERT INTO notes (id, user_id, body, created_at) VALUES ($1, $2, $3, $4)', [note.id, userId, body, note.createdAt]);
  return note;
}

export async function removeNote(userId, id) {
  const rows = await query('DELETE FROM notes WHERE user_id = $1 AND id = $2 RETURNING id', [userId, id]);
  return rows.length > 0;
}
