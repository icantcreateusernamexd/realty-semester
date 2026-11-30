const encoder = new TextEncoder();
const sessionAge = 7 * 24 * 60 * 60; // seconds
const attemptWindow = 10 * 60 * 1000;
const hashIterations = 100000;

const asHex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const fromHex = hex => Uint8Array.from(hex.match(/../g), byte => Number.parseInt(byte, 16));
const randomHex = size => asHex(crypto.getRandomValues(new Uint8Array(size)));
export const hash = async value => asHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));

export function sameHash(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

export function readCredentials(form) {
  const email = (form.get('email') || '').trim().toLowerCase();
  const password = form.get('password') || '';
  if (email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (password.length < 12 || password.length > 128) return null;
  return { email, password };
}

async function passwordHash(password, salt, pepper) {
  const signingKey = await crypto.subtle.importKey('raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const input = await crypto.subtle.sign('HMAC', signingKey, encoder.encode(password));
  const key = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(salt), iterations: hashIterations
  }, key, 256);
  return asHex(new Uint8Array(bits));
}

export async function register(s, { email, password }, pepper) {
  const id = 'user:' + crypto.randomUUID();
  const salt = randomHex(16);
  const digest = await passwordHash(password, salt, pepper);
  const inserted = await s.first(
    'INSERT INTO users (id,email,password_hash,password_salt) VALUES (?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id',
    id, email, digest, salt
  );
  return inserted ? id : null;
}

export async function verifyCredentials(s, { email, password }, pepper) {
  const user = await s.first('SELECT id,password_hash,password_salt FROM users WHERE email=?', email);
  const digest = await passwordHash(password, user?.password_salt ?? '0'.repeat(32), pepper);
  return sameHash(digest, user?.password_hash ?? '0'.repeat(64)) ? user?.id : null;
}

export function cookie(req, name, value, path, maxAge) {
  const url = new URL(req.url);
  const loopback = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  return name + '=' + value + '; Path=' + path + '; Max-Age=' + maxAge + '; HttpOnly; SameSite=Lax' + (loopback ? '' : '; Secure');
}

export function readToken(req, name) {
  const pair = (req.headers.get('cookie') || '').split(';').map(item => item.trim()).find(item => item.startsWith(name + '='));
  return pair?.slice(name.length + 1) || '';
}

export async function getUserSession(s, req) {
  const token = readToken(req, 'realty_session');
  if (!/^[a-f\d]{64}$/.test(token)) return null;
  const tokenHash = await hash(token);
  const account = await s.first(
    'SELECT u.id,u.email FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>?',
    tokenHash, Date.now()
  );
  return account ? { ...account, tokenHash } : null;
}

export async function startUserSession(db, s, req, userId, oldSession) {
  const now = Date.now();
  const token = randomHex(32);
  const statements = [s.statement('DELETE FROM user_sessions WHERE expires<=?', now)];
  if (oldSession) statements.push(s.statement('DELETE FROM user_sessions WHERE token_hash=?', oldSession.tokenHash));
  statements.push(s.statement('INSERT INTO user_sessions (token_hash,user_id,expires) VALUES (?,?,?)', await hash(token), userId, now + sessionAge * 1000));
  await db.batch(statements);
  return cookie(req, 'realty_session', token, '/', sessionAge);
}

export async function allowAuthAttempt(db, s, req, action, limit) {
  const now = Date.now();
  const address = req.headers.get('CF-Connecting-IP') || 'local';
  const key = await hash(action + ':' + address);
  const [, count] = await db.batch([
    s.statement('DELETE FROM auth_attempts WHERE reset_at<=?', now),
    s.statement(
      'INSERT INTO auth_attempts (key,reset_at,attempts) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET attempts=min(attempts+1,?) RETURNING attempts',
      key, now + attemptWindow, limit + 1
    )
  ]);
  return count.results[0].attempts <= limit;
}
