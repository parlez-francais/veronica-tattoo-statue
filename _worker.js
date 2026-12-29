// Cloudflare Pages advanced-mode Worker for Veronica Tattoo.
// File: _worker.js (uploaded at the root of the Pages direct upload / zip).
//
// Bindings:
//   VERONICA_KV     KV namespace for users, reservations, sessions and gallery overrides
//   ADMIN_PASSWORD  required for admin login; set it as a secret, never in code
//   ADMIN_EMAIL     admin login email (default: Shakarishviliveronica09@gmail.com)
//   ASSETS          built-in Pages static assets binding (serves the public files)
//
// /api/* is handled by the API below. All other requests are served from
// env.ASSETS; app routes (/ , /statue, /versions, /admin, /a-/e) fall back to
// /index.html. Static files such as /images/t1.jpg pass through unchanged.
// Without VERONICA_KV the API runs with an in-memory fallback for the lifetime
// of the isolate. The gallery is seeded from /images/t1.jpg ... /images/t13.jpg.

const SLOT_COUNT = 13;
const STYLE_KEYS = ['blackwork', 'fineline', 'ornamental', 'abstract', 'custom'];
const SESSION_COOKIE = 'vt_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const MAX_JSON_BYTES = 64 * 1024;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

const STORE_KEY = 'veronica:store:v1';
const GALLERY_KEY = 'veronica:gallery:v1';
const SESSION_PREFIX = 'veronica:session:';
const IMAGE_PREFIX = 'veronica:image:';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

const memory =
  globalThis.__vtPagesState ||
  (globalThis.__vtPagesState = {
    store: { users: [], reservations: [] },
    sessions: new Map(),
    images: new Map(),
    gallery: { overrides: {} },
    queue: Promise.resolve()
  });

const encoder = new TextEncoder();
const decoder = new TextDecoder();

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function fail(status, code) {
  throw new HttpError(status, code);
}

// ---------- KV / memory storage ----------

function getKv(env) {
  const kv = env && env.VERONICA_KV;
  if (kv && typeof kv.get === 'function' && typeof kv.put === 'function') return kv;
  return null;
}

function emptyStore() {
  return { users: [], reservations: [] };
}

function normalizeStore(value) {
  if (!value || typeof value !== 'object') return emptyStore();
  return {
    users: Array.isArray(value.users) ? value.users : [],
    reservations: Array.isArray(value.reservations) ? value.reservations : []
  };
}

async function loadStore(env) {
  const kv = getKv(env);
  if (kv) {
    try {
      const data = await kv.get(STORE_KEY, 'json');
      if (data && typeof data === 'object' && Array.isArray(data.users) && Array.isArray(data.reservations)) {
        return normalizeStore(data);
      }
    } catch (err) {
      console.error('VERONICA_KV store read failed', err);
    }
  }
  return normalizeStore(memory.store);
}

async function saveStore(env, store) {
  memory.store = normalizeStore(store);
  const kv = getKv(env);
  if (kv) {
    try {
      await kv.put(STORE_KEY, JSON.stringify(memory.store));
    } catch (err) {
      console.error('VERONICA_KV store write failed', err);
    }
  }
}

function enqueue(task) {
  const run = memory.queue.then(task, task);
  memory.queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function mutateStore(env, mutator) {
  return enqueue(async () => {
    const store = await loadStore(env);
    const result = await mutator(store);
    await saveStore(env, store);
    return result;
  });
}

// ---------- sessions ----------

function randomHex(bytes) {
  const array = new Uint8Array(bytes);
  crypto.getRandomValues(array);
  let out = '';
  for (const byte of array) out += byte.toString(16).padStart(2, '0');
  return out;
}

function newId(prefix) {
  return `${prefix}_${randomHex(9)}`;
}

async function createSession(env, data) {
  const token = randomHex(32);
  const session = { ...data, createdAt: Date.now() };
  const kv = getKv(env);
  if (kv) {
    try {
      await kv.put(`${SESSION_PREFIX}${token}`, JSON.stringify(session), {
        expirationTtl: SESSION_TTL_SECONDS
      });
      memory.sessions.delete(token);
      return token;
    } catch (err) {
      console.error('VERONICA_KV session write failed', err);
    }
  }
  memory.sessions.set(token, session);
  return token;
}

async function getSession(env, token) {
  if (!token) return null;
  const kv = getKv(env);
  if (kv) {
    try {
      const session = await kv.get(`${SESSION_PREFIX}${token}`, 'json');
      if (session) return session;
    } catch (err) {
      console.error('VERONICA_KV session read failed', err);
    }
  }
  return memory.sessions.get(token) || null;
}

async function deleteSession(env, token) {
  if (!token) return;
  memory.sessions.delete(token);
  const kv = getKv(env);
  if (kv) {
    try {
      await kv.delete(`${SESSION_PREFIX}${token}`);
    } catch (err) {
      console.error('VERONICA_KV session delete failed', err);
    }
  }
}

async function deleteSessionsForUser(env, userId) {
  for (const [token, session] of [...memory.sessions.entries()]) {
    if (session && session.role === 'customer' && session.userId === userId) memory.sessions.delete(token);
  }
  const kv = getKv(env);
  if (!kv) return;
  try {
    let cursor;
    for (;;) {
      const options = cursor ? { prefix: SESSION_PREFIX, cursor } : { prefix: SESSION_PREFIX };
      const page = await kv.list(options);
      for (const key of page.keys || []) {
        const session = await kv.get(key.name, 'json');
        if (session && session.role === 'customer' && session.userId === userId) {
          await kv.delete(key.name);
        }
      }
      if (page.list_complete) break;
      cursor = page.cursor;
    }
  } catch (err) {
    console.error('VERONICA_KV session list failed', err);
  }
}

// ---------- gallery state ----------

async function loadGalleryState(env) {
  const kv = getKv(env);
  if (kv) {
    try {
      const data = await kv.get(GALLERY_KEY, 'json');
      if (data && data.overrides && typeof data.overrides === 'object' && !Array.isArray(data.overrides)) {
        return { overrides: { ...data.overrides } };
      }
    } catch (err) {
      console.error('VERONICA_KV gallery read failed', err);
    }
  }
  return { overrides: { ...memory.gallery.overrides } };
}

async function saveGalleryState(env, state) {
  memory.gallery = { overrides: { ...state.overrides } };
  const kv = getKv(env);
  if (kv) {
    try {
      await kv.put(GALLERY_KEY, JSON.stringify(memory.gallery));
    } catch (err) {
      console.error('VERONICA_KV gallery write failed', err);
    }
  }
}

async function putGalleryImage(env, slot, buffer) {
  return enqueue(async () => {
    const updatedAt = Date.now();
    const bytes = new Uint8Array(buffer);
    memory.images.set(slot, { bytes, updatedAt });
    const kv = getKv(env);
    if (kv) {
      try {
        await kv.put(`${IMAGE_PREFIX}${slot}`, bytes);
      } catch (err) {
        console.error('VERONICA_KV image write failed', err);
      }
    }
    const state = await loadGalleryState(env);
    state.overrides[String(slot)] = { updatedAt };
    await saveGalleryState(env, state);
    return updatedAt;
  });
}

async function getGalleryImage(env, slot) {
  const kv = getKv(env);
  if (kv) {
    try {
      const buffer = await kv.get(`${IMAGE_PREFIX}${slot}`, 'arraybuffer');
      if (buffer && buffer.byteLength) return new Uint8Array(buffer);
    } catch (err) {
      console.error('VERONICA_KV image read failed', err);
    }
  }
  const local = memory.images.get(slot);
  return local ? local.bytes : null;
}

async function galleryItems(env) {
  const state = await loadGalleryState(env);
  const items = [];
  for (let slot = 1; slot <= SLOT_COUNT; slot += 1) {
    const override = state.overrides[String(slot)];
    if (override && override.updatedAt) {
      items.push({ slot, exists: true, src: `/api/images/${slot}?v=${encodeURIComponent(override.updatedAt)}` });
    } else {
      items.push({ slot, exists: true, src: `/images/t${slot}.jpg` });
    }
  }
  return items;
}

// ---------- passwords / validation ----------

function bufferToHex(buffer) {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

function hexToBytes(hex) {
  const clean = String(hex || '');
  if (clean.length % 2 !== 0 || /[^0-9a-f]/i.test(clean)) fail(400, 'bad_request');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function derivePassword(password, saltHex) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );
  return bufferToHex(bits);
}

async function hashPassword(password, salt) {
  const useSalt = salt || randomHex(16);
  const hash = await derivePassword(password, useSalt);
  return { salt: useSalt, hash };
}

async function verifyPassword(password, salt, expectedHash) {
  const actual = await derivePassword(password, salt);
  return safeEqual(actual, expectedHash);
}

function safeEqual(a, b) {
  const left = String(a == null ? '' : a);
  const right = String(b == null ? '' : b);
  let diff = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function isValidEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function tbilisiToday() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tbilisi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const pick = (type) => (parts.find((part) => part.type === type) || {}).value || '';
  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

// ---------- HTTP helpers ----------

function jsonResponse(status, payload, cookies = []) {
  const headers = new Headers({
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(JSON.stringify(payload), { status, headers });
}

function sessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function parseCookies(header) {
  const out = {};
  String(header || '')
    .split(';')
    .forEach((part) => {
      const eq = part.indexOf('=');
      if (eq === -1) return;
      const key = part.slice(0, eq).trim();
      if (!key) return;
      const raw = part.slice(eq + 1).trim();
      try {
        out[key] = decodeURIComponent(raw);
      } catch {
        out[key] = raw;
      }
    });
  return out;
}

async function readJson(request, limit = MAX_JSON_BYTES) {
  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > limit) fail(413, 'too_large');
  if (!buffer.byteLength) return {};
  try {
    const parsed = JSON.parse(decoder.decode(buffer));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail(400, 'bad_request');
    return parsed;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    fail(400, 'bad_json');
  }
}

async function getAuth(env, request) {
  const token = parseCookies(request.headers.get('cookie'))[SESSION_COOKIE] || null;
  if (!token) return { token: null };
  const session = await getSession(env, token);
  if (!session) return { token: null };
  if (session.role === 'admin') return { token, admin: true, session };
  const store = await loadStore(env);
  const user = store.users.find((item) => item.id === session.userId);
  if (!user || user.blocked) {
    await deleteSession(env, token);
    return { token: null };
  }
  return { token, user, store };
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    blocked: Boolean(user.blocked),
    createdAt: user.createdAt
  };
}

function reservationSort(a, b) {
  return String(b.createdAt).localeCompare(String(a.createdAt));
}

// ---------- API ----------

async function handleApi(request, env) {
  const method = request.method || 'GET';
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    fail(400, 'bad_request');
  }

  const auth = await getAuth(env, request);

  if (pathname === '/api/health' && method === 'GET') {
    return jsonResponse(200, { ok: true });
  }

  if ((pathname === '/api/gallery' && method === 'GET') || pathname.startsWith('/api/admin/gallery-') || pathname === '/api/admin/reset-request' || pathname === '/api/admin/reset') { const delRaw = await env.VERONICA_KV.get('gallery:deleted'); let deleted = delRaw ? JSON.parse(delRaw) : [8,11,12]; if (pathname === '/api/admin/reset-request' && method === 'POST') { const code = String(Math.floor(100000 + Math.random()*900000)); await env.VERONICA_KV.put('admin:reset', JSON.stringify({code, exp: Date.now()+900000})); if (env.RESEND_API_KEY) { await fetch('https://api.resend.com/emails', {method:'POST', headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'}, body: JSON.stringify({from: env.MAIL_FROM || 'Veronica Tattoo <onboarding@resend.dev>', to:['Shakarishviliveronica09@gmail.com'], subject:'Veronica Tattoo admin password reset code', text:'Your admin reset code is '+code+'. It expires in 15 minutes.'})}); return jsonResponse(200,{ok:true,sent:true}); } return jsonResponse(503,{ok:false,error:'email_not_configured'}); } if (pathname === '/api/admin/reset' && method === 'POST') { const body = await readJson(request); const raw = await env.VERONICA_KV.get('admin:reset'); const rec = raw ? JSON.parse(raw) : null; if (!rec || rec.exp < Date.now() || String(body.code) !== rec.code || !body.password || String(body.password).length < 8) fail(400,'bad_reset'); const hp = await hashPassword(String(body.password)); await env.VERONICA_KV.put('admin:passwordHash', JSON.stringify(hp)); await env.VERONICA_KV.delete('admin:reset'); return jsonResponse(200,{ok:true}); } if (pathname.startsWith('/api/admin/gallery-')) { if (!auth.admin) fail(401,'unauthorized'); const body = await readJson(request); const slot = Number(body.slot); if (!Number.isInteger(slot)||slot<1||slot>SLOT_COUNT) fail(400,'bad_slot'); if (pathname.endsWith('delete')) { if(!deleted.includes(slot)) deleted.push(slot); } else if (pathname.endsWith('add')) { deleted = deleted.filter(s=>s!==slot); } else fail(404,'not_found'); await env.VERONICA_KV.put('gallery:deleted', JSON.stringify(deleted)); return jsonResponse(200,{ok:true,deleted}); }
    return jsonResponse(200, { items: (await galleryItems(env)).filter(i=>!deleted.includes(i.slot)), deleted });
    
  }

  const imageMatch = pathname.match(/^\/api\/images\/(\d{1,2})$/);
  if (imageMatch && method === 'GET') {
    const slot = Number(imageMatch[1]);
    if (!Number.isInteger(slot) || slot < 1 || slot > SLOT_COUNT) fail(404, 'not_found');
    const bytes = await getGalleryImage(env, slot);
    if (!bytes) fail(404, 'not_found');
    const headers = new Headers({
      ...SECURITY_HEADERS,
      'Content-Type': 'image/jpeg',
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': 'no-store'
    });
    return new Response(bytes, { status: 200, headers });
  }

  if (pathname === '/api/me' && method === 'GET') {
    return jsonResponse(200, {
      customer: auth.user ? publicUser(auth.user) : null,
      admin: Boolean(auth.admin)
    });
  }

  if (pathname === '/api/register' && method === 'POST') {
    const body = await readJson(request);
    const name = cleanText(body.name, 80);
    const email = cleanText(body.email, 254).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    if (name.length < 2) fail(400, 'invalid_name');
    if (!isValidEmail(email)) fail(400, 'invalid_email');
    if (password.length < 8 || password.length > 200) fail(400, 'weak_password');

    const { salt, hash } = await hashPassword(password);
    const user = await mutateStore(env, (store) => {
      if (store.users.some((item) => item.email === email)) fail(409, 'email_taken');
      const created = {
        id: newId('usr'),
        name,
        email,
        salt,
        hash,
        algo: 'pbkdf2-sha256-100000',
        blocked: false,
        createdAt: new Date().toISOString()
      };
      store.users.push(created);
      return created;
    });
    const token = await createSession(env, { role: 'customer', userId: user.id });
    return jsonResponse(201, { customer: publicUser(user) }, [sessionCookie(token, SESSION_TTL_SECONDS)]);
  }

  if (pathname === '/api/login' && method === 'POST') {
    const body = await readJson(request);
    const email = cleanText(body.email, 254).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const store = await loadStore(env);
    const user = store.users.find((item) => item.email === email);
    if (!user || !(await verifyPassword(password, user.salt, user.hash))) fail(401, 'invalid_credentials');
    if (user.blocked) fail(403, 'blocked');
    const token = await createSession(env, { role: 'customer', userId: user.id });
    return jsonResponse(200, { customer: publicUser(user) }, [sessionCookie(token, SESSION_TTL_SECONDS)]);
  }

  if (pathname === '/api/admin/login' && method === 'POST') {
    const body = await readJson(request);
    const email = cleanText(body.email || body.username, 254).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const adminPassword = typeof env.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD : '';
    /* admin password from secret or KV reset hash */
    const adminEmail = cleanText(env.ADMIN_EMAIL || 'Shakarishviliveronica09@gmail.com', 254).toLowerCase();
    let ok=safeEqual(email,adminEmail)&&adminPassword&&safeEqual(password,adminPassword); if(!ok&&safeEqual(email,adminEmail)&&env.VERONICA_KV){try{const h=JSON.parse(await env.VERONICA_KV.get('admin:passwordHash')||'null'); if(h) ok=await verifyPassword(password,h.salt,h.hash);}catch(e){}}
    if (!ok) fail(401, 'invalid_admin');
    const token = await createSession(env, { role: 'admin' });
    return jsonResponse(200, { admin: true }, [sessionCookie(token, SESSION_TTL_SECONDS)]);
  }

  if (pathname === '/api/logout' && method === 'POST') {
    if (auth.token) await deleteSession(env, auth.token);
    return jsonResponse(200, { ok: true }, [sessionCookie('', 0)]);
  }

  if (pathname === '/api/reservations' && method === 'GET') {
    if (auth.admin) {
      const store = await loadStore(env);
      return jsonResponse(200, { reservations: [...store.reservations].sort(reservationSort) });
    }
    if (auth.user) {
      const store = auth.store || (await loadStore(env));
      return jsonResponse(200, {
        reservations: store.reservations
          .filter((reservation) => reservation.userId === auth.user.id)
          .sort(reservationSort)
      });
    }
    fail(401, 'unauthorized');
  }

  if (pathname === '/api/reservations' && method === 'POST') {
    if (!auth.user) fail(401, 'unauthorized');
    const body = await readJson(request);
    const date = cleanText(body.date, 10);
    const time = cleanText(body.time, 5);
    const placement = cleanText(body.placement, 120);
    const style = cleanText(body.style, 20);
    const size = cleanText(body.size, 60);
    const notes = cleanText(body.notes, 1000);

    if (!isValidDate(date)) fail(400, 'invalid_date');
    if (date < tbilisiToday()) fail(400, 'date_past');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail(400, 'invalid_time');
    if (placement.length < 2) fail(400, 'missing_placement');
    if (!STYLE_KEYS.includes(style)) fail(400, 'invalid_style');

    const reservation = await mutateStore(env, (store) => {
      const clash = store.reservations.some(
        (item) =>
          item.date === date &&
          item.time === time &&
          (item.status === 'pending' || item.status === 'confirmed')
      );
      if (clash) fail(409, 'slot_taken');
      const created = {
        id: newId('res'),
        userId: auth.user.id,
        name: auth.user.name,
        email: auth.user.email,
        date,
        time,
        placement,
        style,
        size,
        notes,
        status: 'pending',
        cancelledBy: null,
        createdAt: new Date().toISOString(),
        cancelledAt: null,
        confirmedAt: null
      };
      store.reservations.push(created);
      return created;
    });
    return jsonResponse(201, { reservation });
  }

  const cancelMatch = pathname.match(/^\/api\/reservations\/([^/]+)\/cancel$/);
  if (cancelMatch && method === 'POST') {
    const id = decodeURIComponent(cancelMatch[1]);
    const reservation = await mutateStore(env, (store) => {
      const found = store.reservations.find((item) => item.id === id);
      if (!found) fail(404, 'not_found');
      let actor = null;
      if (auth.admin) actor = 'admin';
      else if (!auth.user) fail(401, 'unauthorized');
      else if (found.userId !== auth.user.id) fail(403, 'forbidden');
      else actor = 'customer';
      if (found.status === 'cancelled') fail(409, 'already_cancelled');
      found.status = 'cancelled';
      found.cancelledBy = actor;
      found.cancelledAt = new Date().toISOString();
      return found;
    });
    return jsonResponse(200, { reservation });
  }

  if (pathname === '/api/admin/overview' && method === 'GET') {
    if (!auth.admin) fail(401, 'forbidden');
    const store = await loadStore(env);
    return jsonResponse(200, {
      customers: store.users.map(publicUser),
      reservations: [...store.reservations].sort(reservationSort)
    });
  }

  const confirmMatch = pathname.match(/^\/api\/admin\/reservations\/([^/]+)\/confirm$/);
  if (confirmMatch && method === 'POST') {
    if (!auth.admin) fail(401, 'forbidden');
    const id = decodeURIComponent(confirmMatch[1]);
    const reservation = await mutateStore(env, (store) => {
      const found = store.reservations.find((item) => item.id === id);
      if (!found) fail(404, 'not_found');
      if (found.status === 'cancelled') fail(409, 'already_cancelled');
      if (found.status === 'confirmed') return found;
      found.status = 'confirmed';
      found.confirmedAt = new Date().toISOString();
      return found;
    });
    return jsonResponse(200, { reservation });
  }

  const adminCancelMatch = pathname.match(/^\/api\/admin\/reservations\/([^/]+)\/cancel$/);
  if (adminCancelMatch && method === 'POST') {
    if (!auth.admin) fail(401, 'forbidden');
    const id = decodeURIComponent(adminCancelMatch[1]);
    const reservation = await mutateStore(env, (store) => {
      const found = store.reservations.find((item) => item.id === id);
      if (!found) fail(404, 'not_found');
      if (found.status === 'cancelled') fail(409, 'already_cancelled');
      found.status = 'cancelled';
      found.cancelledBy = 'admin';
      found.cancelledAt = new Date().toISOString();
      return found;
    });
    return jsonResponse(200, { reservation });
  }

  const adminDeleteMatch = pathname.match(/^\/api\/admin\/reservations\/([^/]+)$/);
  if (adminDeleteMatch && method === 'DELETE') {
    if (!auth.admin) fail(401, 'forbidden');
    const id = decodeURIComponent(adminDeleteMatch[1]);
    const removed = await mutateStore(env, (store) => {
      const index = store.reservations.findIndex((item) => item.id === id);
      if (index === -1) fail(404, 'not_found');
      const [entry] = store.reservations.splice(index, 1);
      return entry;
    });
    return jsonResponse(200, { ok: true, id: removed.id });
  }

  const customerMatch = pathname.match(/^\/api\/admin\/customers\/([^/]+)\/(block|unblock)$/);
  if (customerMatch && method === 'POST') {
    if (!auth.admin) fail(401, 'forbidden');
    const id = decodeURIComponent(customerMatch[1]);
    const action = customerMatch[2];
    const customer = await mutateStore(env, (store) => {
      const user = store.users.find((item) => item.id === id);
      if (!user) fail(404, 'not_found');
      if (action === 'block') {
        user.blocked = true;
        const now = new Date().toISOString();
        store.reservations.forEach((reservation) => {
          if (
            reservation.userId === user.id &&
            (reservation.status === 'pending' || reservation.status === 'confirmed')
          ) {
            reservation.status = 'cancelled';
            reservation.cancelledBy = 'admin';
            reservation.cancelledAt = now;
          }
        });
      } else {
        user.blocked = false;
      }
      return user;
    });
    if (action === 'block') await deleteSessionsForUser(env, customer.id);
    return jsonResponse(200, { customer: publicUser(customer) });
  }

  const uploadMatch = pathname.match(/^\/api\/admin\/images\/(\d{1,2})$/);
  if (uploadMatch && method === 'POST') {
    if (!auth.admin) fail(401, 'forbidden');
    const slot = Number(uploadMatch[1]);
    if (!Number.isInteger(slot) || slot < 1 || slot > SLOT_COUNT) fail(400, 'invalid_slot');
    const buffer = await request.arrayBuffer();
    if (buffer.byteLength > MAX_IMAGE_BYTES) fail(413, 'too_large');
    const bytes = new Uint8Array(buffer);
    if (bytes.byteLength < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8) fail(400, 'invalid_image');
    const updatedAt = await putGalleryImage(env, slot, buffer);
    return jsonResponse(200, { slot, src: `/api/images/${slot}?v=${updatedAt}` });
  }

  if (pathname.startsWith('/api/')) fail(404, 'not_found');
  fail(404, 'not_found');
}

// ---------- fetch handler ----------

const APP_ROUTES = new Set(['/', '/statue', '/versions', '/admin', '/a', '/b', '/c', '/d', '/e']);

function normalizeRoute(pathname) {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.replace(/\/+$/, '') || '/';
  return pathname;
}

function isApiPath(pathname) {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function indexRequestFor(request, url) {
  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';
  return new Request(new URL('/index.html', url).toString(), {
    method,
    headers: request.headers
  });
}

async function handleRequest(request, env) {
  const safeEnv = env || {};
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return new Response('Bad request', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  if (isApiPath(url.pathname)) {
    try {
      return await handleApi(request, safeEnv);
    } catch (err) {
      if (err instanceof HttpError) return jsonResponse(err.status, { error: err.code });
      console.error('Veronica API error', err);
      return jsonResponse(500, { error: 'server_error' });
    }
  }

  const assets = safeEnv.ASSETS;
  if (!assets || typeof assets.fetch !== 'function') {
    return new Response('Static assets binding is not configured.', {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }

  const method = request.method || 'GET';
  const canServeApp = method === 'GET' || method === 'HEAD';
  const route = normalizeRoute(url.pathname);

  if (canServeApp && APP_ROUTES.has(route)) {
    return assets.fetch(indexRequestFor(request, url));
  }

  const response = await assets.fetch(request);

  if (response.status === 404 && canServeApp) {
    const segment = url.pathname.slice(url.pathname.lastIndexOf('/') + 1);
    const hasExtension = /\.[^./]+$/.test(segment);
    if (!hasExtension) return assets.fetch(indexRequestFor(request, url));
  }

  return response;
}

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  }
};
