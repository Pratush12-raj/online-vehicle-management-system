const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const { db, initDb, hashPassword, verifyPassword, UPLOADS_DIR } = require('./db');

initDb();

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.VMS_SECRET || 'vms-dev-secret-key-2026-techno-main';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
};

const ALLOWED_DOC_MIMES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
const VALID_VEHICLE_TYPES = new Set(['Two-wheeler', 'Car', 'Bus', 'Truck', 'Other']);
const VALID_DOC_TYPES = new Set([
  'Registration Certificate',
  'Driving Licence',
  'Pollution Certificate',
  'Insurance Document',
]);

// --- Session Helpers ---
function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function getAuthUser(req) {
  const cookies = parseCookies(req);
  const payload = verifyToken(cookies.vms_session);
  if (!payload) return null;
  const user = db
    .prepare('SELECT id, name, email, phone, username, role, status FROM users WHERE id = ?')
    .get(payload.id);
  if (!user || user.status !== 'active') return null;
  return user;
}

// --- Response & Body Helpers ---
function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function readRawBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readRawBody(req, 1024 * 1024);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw new Error('INVALID_JSON');
  }
}

/**
 * Minimal multipart/form-data parser for document uploads (no external deps).
 */
function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!match) throw new Error('INVALID_MULTIPART');
  const boundary = '--' + (match[1] || match[2]).trim();
  const boundaryBuf = Buffer.from(boundary);

  const fields = {};
  const files = [];

  let start = buffer.indexOf(boundaryBuf);
  while (start !== -1) {
    start += boundaryBuf.length;
    if (buffer.slice(start, start + 2).toString() === '--') break;
    if (buffer.slice(start, start + 2).toString() === '\r\n') start += 2;

    const next = buffer.indexOf(boundaryBuf, start);
    if (next === -1) break;

    const part = buffer.slice(start, next - 2); // strip trailing \r\n
    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd === -1) {
      start = next;
      continue;
    }

    const headerStr = part.slice(0, headerEnd).toString('utf8');
    const bodyBuf = part.slice(headerEnd + 4);

    const dispMatch = /name="([^"]+)"/i.exec(headerStr);
    const fileMatch = /filename="([^"]*)"/i.exec(headerStr);
    const typeMatch = /Content-Type:\s*([^\r\n]+)/i.exec(headerStr);

    if (dispMatch) {
      const fieldName = dispMatch[1];
      if (fileMatch && fileMatch[1]) {
        files.push({
          fieldName,
          filename: path.basename(fileMatch[1]),
          mimeType: (typeMatch ? typeMatch[1].trim() : 'application/octet-stream').toLowerCase(),
          data: bodyBuf,
        });
      } else {
        fields[fieldName] = bodyBuf.toString('utf8');
      }
    }
    start = next;
  }

  return { fields, files };
}

function isValidDateStr(str) {
  if (!str) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(str) && !Number.isNaN(Date.parse(str));
}

function daysBetweenToday(dateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

// --- Route Handler ---
async function handleRequest(req, res) {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname;
  const method = req.method.toUpperCase();

  // Serve static frontend files
  if (!pathname.startsWith('/api/')) {
    let filePath = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    return fs.createReadStream(filePath).pipe(res);
  }

  try {
    // ==========================================
    // 1. AUTHENTICATION (SRS 3.2.1, 3.2.2 & DFD 0.1)
    // ==========================================
    if (pathname === '/api/auth/register' && method === 'POST') {
      const { name, email, phone, username, password } = await readJson(req);
      if (!name?.trim() || !email?.trim() || !phone?.trim() || !username?.trim() || !password) {
        return sendJson(res, 400, { error: 'All registration fields are required.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        return sendJson(res, 400, { error: 'Please enter a valid email address.' });
      }
      if (password.length < 6) {
        return sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
      }
      const existing = db
        .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)')
        .get(email.trim(), username.trim());
      if (existing) {
        return sendJson(res, 409, { error: 'Email address or username is already registered.' });
      }
      const result = db
        .prepare(
          `INSERT INTO users (name, email, phone, username, password_hash, role, status)
           VALUES (?, ?, ?, ?, ?, 'user', 'active')`
        )
        .run(name.trim(), email.trim(), phone.trim(), username.trim(), hashPassword(password));

      return sendJson(res, 201, {
        message: 'Account created successfully! You can now log in.',
        userId: Number(result.lastInsertRowid),
      });
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const { identifier, password } = await readJson(req);
      if (!identifier?.trim() || !password) {
        return sendJson(res, 400, { error: 'Username/email and password are required.' });
      }
      const user = db
        .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)')
        .get(identifier.trim(), identifier.trim());
      if (!user || !verifyPassword(password, user.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid username/email or password.' });
      }
      if (user.status !== 'active') {
        return sendJson(res, 403, { error: 'Your account has been disabled by the administrator.' });
      }
      const token = signToken({ id: user.id, role: user.role, exp: Date.now() + 7 * 24 * 3600 * 1000 });
      return sendJson(
        res,
        200,
        {
          message: 'Login successful.',
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            username: user.username,
            role: user.role,
          },
        },
        { 'Set-Cookie': `vms_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax` }
      );
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      return sendJson(
        res,
        200,
        { message: 'Logged out.' },
        { 'Set-Cookie': 'vms_session=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax' }
      );
    }

    if (pathname === '/api/auth/me' && method === 'GET') {
      const user = getAuthUser(req);
      if (!user) return sendJson(res, 401, { error: 'Not authenticated.' });
      return sendJson(res, 200, { user });
    }

    // ==========================================
    // PUBLIC INVENTORY SEARCH (DFD 0.2 Search Vehicles & Check Availability)
    // ==========================================
    if (pathname === '/api/inventory' && method === 'GET') {
      const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();
      const type = (urlObj.searchParams.get('type') || '').trim();
      const onlyAvailable = urlObj.searchParams.get('available') === 'true';

      let sql = 'SELECT * FROM inventory_vehicles WHERE 1=1';
      const params = [];
      if (type && VALID_VEHICLE_TYPES.has(type)) {
        sql += ' AND vehicle_type = ?';
        params.push(type);
      }
      if (onlyAvailable) {
        sql += ' AND stock_count > 0';
      }
      if (q) {
        sql += ' AND (LOWER(brand) LIKE ? OR LOWER(model) LIKE ? OR LOWER(description) LIKE ?)';
        params.push(`%${q}%`, `%${q}%`, `%${q}%`);
      }
      sql += ' ORDER BY id DESC';
      const items = db.prepare(sql).all(...params).map((item) => ({
        ...item,
        availability_status: item.stock_count > 0 ? 'Available' : 'Out of Stock',
      }));
      return sendJson(res, 200, { inventory: items });
    }

    // Require login for all remaining endpoints
    const user = getAuthUser(req);
    if (!user) {
      return sendJson(res, 401, { error: 'Authentication required. Please log in.' });
    }

    // ==========================================
    // 2. VEHICLE MANAGEMENT (SRS 3.2.3)
    // ==========================================
    if (pathname === '/api/vehicles' && method === 'GET') {
      const rows =
        user.role === 'admin'
          ? db.prepare('SELECT * FROM vehicles ORDER BY id DESC').all()
          : db.prepare('SELECT * FROM vehicles WHERE user_id = ? ORDER BY id DESC').all(user.id);
      return sendJson(res, 200, { vehicles: rows });
    }

    if (pathname === '/api/vehicles' && method === 'POST') {
      const { vehicle_number, vehicle_type, brand, model, manufacturing_year } = await readJson(req);
      const yr = Number(manufacturing_year);
      if (
        !vehicle_number?.trim() ||
        !VALID_VEHICLE_TYPES.has(vehicle_type) ||
        !brand?.trim() ||
        !model?.trim() ||
        !Number.isInteger(yr) ||
        yr < 1950 ||
        yr > 2030
      ) {
        return sendJson(res, 400, { error: 'Missing or invalid vehicle information.' });
      }
      const dup = db
        .prepare('SELECT id FROM vehicles WHERE UPPER(vehicle_number) = UPPER(?)')
        .get(vehicle_number.trim());
      if (dup) {
        return sendJson(res, 409, { error: 'A vehicle with this registration number already exists.' });
      }
      const resDb = db
        .prepare(
          `INSERT INTO vehicles (user_id, vehicle_number, vehicle_type, brand, model, manufacturing_year)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(user.id, vehicle_number.trim().toUpperCase(), vehicle_type, brand.trim(), model.trim(), yr);
      const created = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(resDb.lastInsertRowid));
      return sendJson(res, 201, { message: 'Vehicle details saved successfully.', vehicle: created });
    }

    const vehicleIdMatch = /^\/api\/vehicles\/(\d+)$/.exec(pathname);
    if (vehicleIdMatch) {
      const vid = Number(vehicleIdMatch[1]);
      const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vid);
      if (!existing || (existing.user_id !== user.id && user.role !== 'admin')) {
        return sendJson(res, 404, { error: 'Vehicle record not found.' });
      }
      if (method === 'PUT') {
        const { vehicle_number, vehicle_type, brand, model, manufacturing_year } = await readJson(req);
        const yr = Number(manufacturing_year);
        if (
          !vehicle_number?.trim() ||
          !VALID_VEHICLE_TYPES.has(vehicle_type) ||
          !brand?.trim() ||
          !model?.trim() ||
          !Number.isInteger(yr) ||
          yr < 1950 ||
          yr > 2030
        ) {
          return sendJson(res, 400, { error: 'Missing or invalid vehicle information.' });
        }
        db.prepare(
          `UPDATE vehicles SET vehicle_number = ?, vehicle_type = ?, brand = ?, model = ?, manufacturing_year = ?
           WHERE id = ?`
        ).run(vehicle_number.trim().toUpperCase(), vehicle_type, brand.trim(), model.trim(), yr, vid);
        const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vid);
        return sendJson(res, 200, { message: 'Vehicle updated successfully.', vehicle: updated });
      }
      if (method === 'DELETE') {
        db.prepare('DELETE FROM vehicles WHERE id = ?').run(vid);
        return sendJson(res, 200, { message: 'Vehicle deleted successfully.' });
      }
    }

    // ==========================================
    // 3. DRIVER MANAGEMENT (SRS 3.2.4)
    // ==========================================
    if (pathname === '/api/drivers' && method === 'GET') {
      const rows =
        user.role === 'admin'
          ? db
              .prepare(
                `SELECT d.*, v.vehicle_number FROM drivers d
                 LEFT JOIN vehicles v ON d.vehicle_id = v.id
                 ORDER BY d.id DESC`
              )
              .all()
          : db
              .prepare(
                `SELECT d.*, v.vehicle_number FROM drivers d
                 LEFT JOIN vehicles v ON d.vehicle_id = v.id
                 WHERE d.user_id = ? ORDER BY d.id DESC`
              )
              .all(user.id);
      return sendJson(res, 200, { drivers: rows });
    }

    if (pathname === '/api/drivers' && method === 'POST') {
      const { name, contact_number, licence_number, licence_expiry, vehicle_id } = await readJson(req);
      if (!name?.trim() || !contact_number?.trim() || !licence_number?.trim() || !isValidDateStr(licence_expiry)) {
        return sendJson(res, 400, { error: 'Invalid or incomplete driver details.' });
      }
      let assignedVid = null;
      if (vehicle_id) {
        const v = db.prepare('SELECT id FROM vehicles WHERE id = ? AND user_id = ?').get(Number(vehicle_id), user.id);
        if (!v) return sendJson(res, 400, { error: 'Selected vehicle not found.' });
        assignedVid = v.id;
      }
      const r = db
        .prepare(
          `INSERT INTO drivers (user_id, vehicle_id, name, contact_number, licence_number, licence_expiry)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(user.id, assignedVid, name.trim(), contact_number.trim(), licence_number.trim().toUpperCase(), licence_expiry);
      return sendJson(res, 201, { message: 'Driver added successfully.', id: Number(r.lastInsertRowid) });
    }

    const driverIdMatch = /^\/api\/drivers\/(\d+)$/.exec(pathname);
    if (driverIdMatch) {
      const did = Number(driverIdMatch[1]);
      const existing = db.prepare('SELECT * FROM drivers WHERE id = ? AND user_id = ?').get(did, user.id);
      if (!existing) return sendJson(res, 404, { error: 'Driver not found.' });
      if (method === 'PUT') {
        const { name, contact_number, licence_number, licence_expiry, vehicle_id } = await readJson(req);
        if (!name?.trim() || !contact_number?.trim() || !licence_number?.trim() || !isValidDateStr(licence_expiry)) {
          return sendJson(res, 400, { error: 'Invalid or incomplete driver details.' });
        }
        const assignedVid = vehicle_id ? Number(vehicle_id) : null;
        db.prepare(
          `UPDATE drivers SET name = ?, contact_number = ?, licence_number = ?, licence_expiry = ?, vehicle_id = ?
           WHERE id = ?`
        ).run(name.trim(), contact_number.trim(), licence_number.trim().toUpperCase(), licence_expiry, assignedVid, did);
        return sendJson(res, 200, { message: 'Driver updated successfully.' });
      }
      if (method === 'DELETE') {
        db.prepare('DELETE FROM drivers WHERE id = ?').run(did);
        return sendJson(res, 200, { message: 'Driver removed.' });
      }
    }

    // ==========================================
    // 4. DOCUMENT MANAGEMENT (SRS 3.2.5)
    // ==========================================
    if (pathname === '/api/documents' && method === 'GET') {
      const rows =
        user.role === 'admin'
          ? db
              .prepare(
                `SELECT d.*, v.vehicle_number FROM documents d
                 JOIN vehicles v ON d.vehicle_id = v.id
                 ORDER BY d.id DESC`
              )
              .all()
          : db
              .prepare(
                `SELECT d.*, v.vehicle_number FROM documents d
                 JOIN vehicles v ON d.vehicle_id = v.id
                 WHERE d.user_id = ? ORDER BY d.id DESC`
              )
              .all(user.id);
      return sendJson(res, 200, { documents: rows });
    }

    if (pathname === '/api/documents' && method === 'POST') {
      const raw = await readRawBody(req, 6 * 1024 * 1024);
      const { fields, files } = parseMultipart(raw, req.headers['content-type']);
      const { vehicle_id, doc_type, doc_number, expiry_date } = fields;
      const file = files[0];

      if (!vehicle_id || !VALID_DOC_TYPES.has(doc_type) || !doc_number?.trim() || !file) {
        return sendJson(res, 400, { error: 'Missing document details or file upload.' });
      }
      if (expiry_date && !isValidDateStr(expiry_date)) {
        return sendJson(res, 400, { error: 'Invalid expiry date format.' });
      }
      if (!ALLOWED_DOC_MIMES.has(file.mimeType)) {
        return sendJson(res, 400, { error: 'Invalid document format. Allowed: PDF, PNG, JPG, WEBP.' });
      }
      const vehicle = db.prepare('SELECT id FROM vehicles WHERE id = ? AND user_id = ?').get(Number(vehicle_id), user.id);
      if (!vehicle) return sendJson(res, 404, { error: 'Vehicle not found.' });

      const ext = path.extname(file.filename) || '.bin';
      const storedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, storedName), file.data);

      const r = db
        .prepare(
          `INSERT INTO documents (user_id, vehicle_id, doc_type, doc_number, expiry_date, file_name, stored_name, mime_type)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          user.id,
          vehicle.id,
          doc_type,
          doc_number.trim(),
          expiry_date || null,
          file.filename,
          storedName,
          file.mimeType
        );
      return sendJson(res, 201, { message: 'Document uploaded and stored.', id: Number(r.lastInsertRowid) });
    }

    const docFileMatch = /^\/api\/documents\/(\d+)\/file$/.exec(pathname);
    if (docFileMatch && method === 'GET') {
      const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(docFileMatch[1]));
      if (!doc || (doc.user_id !== user.id && user.role !== 'admin')) {
        return sendJson(res, 404, { error: 'Document not found.' });
      }
      const fullPath = path.join(UPLOADS_DIR, doc.stored_name);
      if (!fs.existsSync(fullPath)) return sendJson(res, 404, { error: 'File missing on disk.' });
      res.writeHead(200, {
        'Content-Type': doc.mime_type,
        'Content-Disposition': `inline; filename="${doc.file_name.replace(/"/g, '')}"`,
      });
      return fs.createReadStream(fullPath).pipe(res);
    }

    const docDelMatch = /^\/api\/documents\/(\d+)$/.exec(pathname);
    if (docDelMatch && method === 'DELETE') {
      const doc = db.prepare('SELECT * FROM documents WHERE id = ? AND user_id = ?').get(Number(docDelMatch[1]), user.id);
      if (!doc) return sendJson(res, 404, { error: 'Document not found.' });
      const fullPath = path.join(UPLOADS_DIR, doc.stored_name);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      db.prepare('DELETE FROM documents WHERE id = ?').run(doc.id);
      return sendJson(res, 200, { message: 'Document deleted.' });
    }

    // ==========================================
    // 5. INSURANCE MANAGEMENT (SRS 3.2.6)
    // ==========================================
    if (pathname === '/api/insurance' && method === 'GET') {
      const rows =
        user.role === 'admin'
          ? db
              .prepare(
                `SELECT i.*, v.vehicle_number, v.brand, v.model FROM insurances i
                 JOIN vehicles v ON i.vehicle_id = v.id
                 ORDER BY i.expiry_date ASC`
              )
              .all()
          : db
              .prepare(
                `SELECT i.*, v.vehicle_number, v.brand, v.model FROM insurances i
                 JOIN vehicles v ON i.vehicle_id = v.id
                 WHERE i.user_id = ? ORDER BY i.expiry_date ASC`
              )
              .all(user.id);
      return sendJson(res, 200, { insurances: rows });
    }

    if (pathname === '/api/insurance' && method === 'POST') {
      const { vehicle_id, company, policy_number, start_date, expiry_date, premium_amount } = await readJson(req);
      if (
        !vehicle_id ||
        !company?.trim() ||
        !policy_number?.trim() ||
        !isValidDateStr(start_date) ||
        !isValidDateStr(expiry_date)
      ) {
        return sendJson(res, 400, { error: 'Invalid policy details.' });
      }
      const v = db.prepare('SELECT id FROM vehicles WHERE id = ? AND user_id = ?').get(Number(vehicle_id), user.id);
      if (!v) return sendJson(res, 404, { error: 'Vehicle not found.' });

      const dup = db.prepare('SELECT id FROM insurances WHERE policy_number = ?').get(policy_number.trim());
      if (dup) return sendJson(res, 409, { error: 'Policy number already exists.' });

      db.prepare(
        `INSERT INTO insurances (user_id, vehicle_id, company, policy_number, start_date, expiry_date, premium_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(user.id, v.id, company.trim(), policy_number.trim(), start_date, expiry_date, Number(premium_amount) || 0);
      return sendJson(res, 201, { message: 'Insurance policy saved.' });
    }

    const insDelMatch = /^\/api\/insurance\/(\d+)$/.exec(pathname);
    if (insDelMatch && method === 'DELETE') {
      const ins = db.prepare('SELECT id FROM insurances WHERE id = ? AND user_id = ?').get(Number(insDelMatch[1]), user.id);
      if (!ins) return sendJson(res, 404, { error: 'Insurance record not found.' });
      db.prepare('DELETE FROM insurances WHERE id = ?').run(ins.id);
      return sendJson(res, 200, { message: 'Insurance record deleted.' });
    }

    // ==========================================
    // 6. MAINTENANCE MANAGEMENT (SRS 3.2.7)
    // ==========================================
    if (pathname === '/api/maintenance' && method === 'GET') {
      const rows =
        user.role === 'admin'
          ? db
              .prepare(
                `SELECT m.*, v.vehicle_number, v.brand, v.model FROM maintenance_records m
                 JOIN vehicles v ON m.vehicle_id = v.id
                 ORDER BY m.service_date DESC`
              )
              .all()
          : db
              .prepare(
                `SELECT m.*, v.vehicle_number, v.brand, v.model FROM maintenance_records m
                 JOIN vehicles v ON m.vehicle_id = v.id
                 WHERE m.user_id = ? ORDER BY m.service_date DESC`
              )
              .all(user.id);
      return sendJson(res, 200, { maintenance: rows });
    }

    if (pathname === '/api/maintenance' && method === 'POST') {
      const { vehicle_id, service_date, service_type, service_cost, next_service_date, notes } = await readJson(req);
      if (!vehicle_id || !isValidDateStr(service_date) || !service_type?.trim() || Number(service_cost) < 0) {
        return sendJson(res, 400, { error: 'Invalid service information.' });
      }
      if (next_service_date && !isValidDateStr(next_service_date)) {
        return sendJson(res, 400, { error: 'Invalid next service date.' });
      }
      const v = db.prepare('SELECT id FROM vehicles WHERE id = ? AND user_id = ?').get(Number(vehicle_id), user.id);
      if (!v) return sendJson(res, 404, { error: 'Vehicle not found.' });

      db.prepare(
        `INSERT INTO maintenance_records (user_id, vehicle_id, service_date, service_type, service_cost, next_service_date, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(user.id, v.id, service_date, service_type.trim(), Number(service_cost) || 0, next_service_date || null, notes?.trim() || null);
      return sendJson(res, 201, { message: 'Maintenance record added.' });
    }

    const maintDelMatch = /^\/api\/maintenance\/(\d+)$/.exec(pathname);
    if (maintDelMatch && method === 'DELETE') {
      const m = db.prepare('SELECT id FROM maintenance_records WHERE id = ? AND user_id = ?').get(Number(maintDelMatch[1]), user.id);
      if (!m) return sendJson(res, 404, { error: 'Maintenance record not found.' });
      db.prepare('DELETE FROM maintenance_records WHERE id = ?').run(m.id);
      return sendJson(res, 200, { message: 'Maintenance record deleted.' });
    }

    // ==========================================
    // 7. FUEL EXPENSE MANAGEMENT (SRS 3.2.8)
    // ==========================================
    if (pathname === '/api/fuel' && method === 'GET') {
      const rows =
        user.role === 'admin'
          ? db
              .prepare(
                `SELECT f.*, v.vehicle_number, v.brand, v.model FROM fuel_expenses f
                 JOIN vehicles v ON f.vehicle_id = v.id
                 ORDER BY f.date DESC`
              )
              .all()
          : db
              .prepare(
                `SELECT f.*, v.vehicle_number, v.brand, v.model FROM fuel_expenses f
                 JOIN vehicles v ON f.vehicle_id = v.id
                 WHERE f.user_id = ? ORDER BY f.date DESC`
              )
              .all(user.id);
      const totalCost = rows.reduce((sum, r) => sum + Number(r.fuel_cost || 0), 0);
      const totalLitres = rows.reduce((sum, r) => sum + Number(r.fuel_quantity || 0), 0);
      return sendJson(res, 200, { fuel: rows, summary: { totalCost, totalLitres } });
    }

    if (pathname === '/api/fuel' && method === 'POST') {
      const { vehicle_id, fuel_quantity, fuel_cost, date, notes } = await readJson(req);
      if (!vehicle_id || !(Number(fuel_quantity) > 0) || !(Number(fuel_cost) > 0) || !isValidDateStr(date)) {
        return sendJson(res, 400, { error: 'Invalid fuel quantity or expense details.' });
      }
      const v = db.prepare('SELECT id FROM vehicles WHERE id = ? AND user_id = ?').get(Number(vehicle_id), user.id);
      if (!v) return sendJson(res, 404, { error: 'Vehicle not found.' });

      db.prepare(
        `INSERT INTO fuel_expenses (user_id, vehicle_id, fuel_quantity, fuel_cost, date, notes)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(user.id, v.id, Number(fuel_quantity), Number(fuel_cost), date, notes?.trim() || null);
      return sendJson(res, 201, { message: 'Fuel expense recorded.' });
    }

    const fuelDelMatch = /^\/api\/fuel\/(\d+)$/.exec(pathname);
    if (fuelDelMatch && method === 'DELETE') {
      const f = db.prepare('SELECT id FROM fuel_expenses WHERE id = ? AND user_id = ?').get(Number(fuelDelMatch[1]), user.id);
      if (!f) return sendJson(res, 404, { error: 'Fuel expense not found.' });
      db.prepare('DELETE FROM fuel_expenses WHERE id = ?').run(f.id);
      return sendJson(res, 200, { message: 'Fuel expense deleted.' });
    }

    // ==========================================
    // 8. REMINDERS & NOTIFICATIONS (SRS 3.2.9)
    // ==========================================
    if (pathname === '/api/reminders' && method === 'GET') {
      const reminders = [];
      const isAdmin = user.role === 'admin';

      const insRows = isAdmin
        ? db
            .prepare(
              `SELECT i.*, v.vehicle_number FROM insurances i
               JOIN vehicles v ON i.vehicle_id = v.id`
            )
            .all()
        : db
            .prepare(
              `SELECT i.*, v.vehicle_number FROM insurances i
               JOIN vehicles v ON i.vehicle_id = v.id WHERE i.user_id = ?`
            )
            .all(user.id);
      for (const i of insRows) {
        const days = daysBetweenToday(i.expiry_date);
        if (days <= 30) {
          reminders.push({
            category: 'Insurance',
            title: `Insurance ${days < 0 ? 'Expired' : 'Expiring Soon'} (${i.vehicle_number})`,
            detail: `${i.company} • Policy ${i.policy_number}`,
            due_date: i.expiry_date,
            days_remaining: days,
            severity: days < 0 ? 'expired' : 'warning',
          });
        }
      }

      const docRows = isAdmin
        ? db
            .prepare(
              `SELECT d.*, v.vehicle_number FROM documents d
               JOIN vehicles v ON d.vehicle_id = v.id WHERE d.expiry_date IS NOT NULL`
            )
            .all()
        : db
            .prepare(
              `SELECT d.*, v.vehicle_number FROM documents d
               JOIN vehicles v ON d.vehicle_id = v.id WHERE d.user_id = ? AND d.expiry_date IS NOT NULL`
            )
            .all(user.id);
      for (const d of docRows) {
        const days = daysBetweenToday(d.expiry_date);
        if (days <= 30) {
          reminders.push({
            category: 'Document',
            title: `${d.doc_type} ${days < 0 ? 'Expired' : 'Expiring'} (${d.vehicle_number})`,
            detail: `Doc #${d.doc_number}`,
            due_date: d.expiry_date,
            days_remaining: days,
            severity: days < 0 ? 'expired' : 'warning',
          });
        }
      }

      const drvRows = isAdmin
        ? db.prepare('SELECT * FROM drivers').all()
        : db.prepare('SELECT * FROM drivers WHERE user_id = ?').all(user.id);
      for (const dr of drvRows) {
        const days = daysBetweenToday(dr.licence_expiry);
        if (days <= 30) {
          reminders.push({
            category: 'Driver Licence',
            title: `Driver Licence ${days < 0 ? 'Expired' : 'Expiring'}: ${dr.name}`,
            detail: `Licence ${dr.licence_number}`,
            due_date: dr.licence_expiry,
            days_remaining: days,
            severity: days < 0 ? 'expired' : 'warning',
          });
        }
      }

      const maintRows = isAdmin
        ? db
            .prepare(
              `SELECT m.*, v.vehicle_number FROM maintenance_records m
               JOIN vehicles v ON m.vehicle_id = v.id WHERE m.next_service_date IS NOT NULL`
            )
            .all()
        : db
            .prepare(
              `SELECT m.*, v.vehicle_number FROM maintenance_records m
               JOIN vehicles v ON m.vehicle_id = v.id WHERE m.user_id = ? AND m.next_service_date IS NOT NULL`
            )
            .all(user.id);
      for (const m of maintRows) {
        const days = daysBetweenToday(m.next_service_date);
        if (days <= 30) {
          reminders.push({
            category: 'Service',
            title: `Service ${days < 0 ? 'Overdue' : 'Due Soon'} (${m.vehicle_number})`,
            detail: m.service_type,
            due_date: m.next_service_date,
            days_remaining: days,
            severity: days < 0 ? 'expired' : 'warning',
          });
        }
      }

      reminders.sort((a, b) => a.days_remaining - b.days_remaining);
      return sendJson(res, 200, { reminders });
    }

    // ==========================================
    // 9. BOOKING / PURCHASE / PAYMENT FLOW (DFD Level 1: 0.3, 0.4 & Level 2: 0.3.1, 0.3.2, 0.3.3)
    // ==========================================
    if (pathname === '/api/bookings' && method === 'GET') {
      const baseSql = `SELECT b.*, iv.brand, iv.model, iv.vehicle_type, iv.year, iv.color, iv.fuel_type,
                  p.transaction_id, p.payment_method, p.status AS payment_status, p.paid_at,
                  del.delivery_status, del.assigned_driver, del.expected_date
           FROM bookings b
           JOIN inventory_vehicles iv ON b.inventory_vehicle_id = iv.id
           LEFT JOIN payments p ON p.booking_id = b.id AND p.id = (SELECT MAX(id) FROM payments WHERE booking_id = b.id)
           LEFT JOIN deliveries del ON del.booking_id = b.id`;
      const rows =
        user.role === 'admin'
          ? db.prepare(`${baseSql} ORDER BY b.id DESC`).all()
          : db.prepare(`${baseSql} WHERE b.user_id = ? ORDER BY b.id DESC`).all(user.id);
      return sendJson(res, 200, { bookings: rows });
    }

    // DFD 0.3.1 Select Vehicle -> writes Booking Record to D3
    if (pathname === '/api/bookings/select' && method === 'POST') {
      const { inventory_vehicle_id } = await readJson(req);
      const item = db.prepare('SELECT * FROM inventory_vehicles WHERE id = ?').get(Number(inventory_vehicle_id));
      if (!item) return sendJson(res, 404, { error: 'Vehicle not found in inventory.' });
      if (item.stock_count <= 0) {
        return sendJson(res, 400, { error: 'Selected vehicle is currently out of stock.' });
      }
      const orderCode = `ORD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const today = new Date().toISOString().slice(0, 10);
      const r = db
        .prepare(
          `INSERT INTO bookings (order_code, user_id, inventory_vehicle_id, booking_date, total_amount, status)
           VALUES (?, ?, ?, ?, ?, 'Selected')`
        )
        .run(orderCode, user.id, item.id, today, item.price);
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(Number(r.lastInsertRowid));
      return sendJson(res, 201, {
        message: 'Vehicle selected. Proceed to create booking.',
        booking,
        vehicle: item,
      });
    }

    // DFD 0.3.2 Create Booking -> updates Order Record in D3
    const bookingCreateMatch = /^\/api\/bookings\/(\d+)\/create$/.exec(pathname);
    if (bookingCreateMatch && method === 'PUT') {
      const bid = Number(bookingCreateMatch[1]);
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ? AND user_id = ?').get(bid, user.id);
      if (!booking) return sendJson(res, 404, { error: 'Booking record not found.' });
      const { booking_date, delivery_address } = await readJson(req);
      if (!isValidDateStr(booking_date) || !delivery_address?.trim()) {
        return sendJson(res, 400, { error: 'Booking date and delivery address are required.' });
      }
      db.prepare(
        `UPDATE bookings SET booking_date = ?, delivery_address = ?, status = 'Pending Payment' WHERE id = ?`
      ).run(booking_date, delivery_address.trim(), bid);
      const updated = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bid);
      return sendJson(res, 200, {
        message: 'Booking created. Proceed to Payment Gateway.',
        booking: updated,
      });
    }

    // DFD 0.3.3 Confirm Order + 0.4 Payment Gateway
    const bookingPayMatch = /^\/api\/bookings\/(\d+)\/pay$/.exec(pathname);
    if (bookingPayMatch && method === 'POST') {
      const bid = Number(bookingPayMatch[1]);
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ? AND user_id = ?').get(bid, user.id);
      if (!booking) return sendJson(res, 404, { error: 'Booking not found.' });
      if (booking.status === 'Confirmed') {
        return sendJson(res, 400, { error: 'Order is already confirmed.' });
      }
      const { payment_method, simulate_result } = await readJson(req);
      const methodUsed = payment_method || 'UPI';
      const approved = simulate_result !== 'Declined';
      const txnId = `TXN-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 89)}`;

      if (!approved) {
        db.prepare(
          `INSERT INTO payments (booking_id, transaction_id, payment_method, amount, status)
           VALUES (?, ?, ?, ?, 'Declined')`
        ).run(bid, txnId, methodUsed, booking.total_amount);
        return sendJson(res, 402, {
          error: 'Payment declined by Payment Gateway. Please retry.',
          transaction_id: txnId,
          status: 'Declined',
        });
      }

      // Atomic stock check & confirmation
      const item = db.prepare('SELECT * FROM inventory_vehicles WHERE id = ?').get(booking.inventory_vehicle_id);
      if (!item || item.stock_count <= 0) {
        return sendJson(res, 400, { error: 'Vehicle is no longer in stock.' });
      }

      db.exec('BEGIN');
      try {
        db.prepare('UPDATE inventory_vehicles SET stock_count = stock_count - 1 WHERE id = ?').run(item.id);
        db.prepare(`UPDATE bookings SET status = 'Confirmed' WHERE id = ?`).run(bid);
        db.prepare(
          `INSERT INTO payments (booking_id, transaction_id, payment_method, amount, status)
           VALUES (?, ?, ?, ?, 'Approved')`
        ).run(bid, txnId, methodUsed, booking.total_amount);
        const expectedDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
        db.prepare(
          `INSERT OR IGNORE INTO deliveries (booking_id, delivery_status, expected_date, notes)
           VALUES (?, 'Processing', ?, 'Order confirmed via Payment Gateway')`
        ).run(bid, expectedDate);
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      return sendJson(res, 200, {
        message: 'Payment Approved & Order Confirmed!',
        transaction_id: txnId,
        order_code: booking.order_code,
        status: 'Confirmed',
      });
    }

    // ==========================================
    // 10. ADMIN MANAGEMENT (SRS 3.2.10 & DFD 0.5 Vehicle Delivery & Admin Management)
    // ==========================================
    if (pathname.startsWith('/api/admin/')) {
      if (user.role !== 'admin') {
        return sendJson(res, 403, { error: 'Unauthorized access. Administrator privileges required.' });
      }

      if (pathname === '/api/admin/overview' && method === 'GET') {
        const users = db
          .prepare('SELECT id, name, email, phone, username, role, status, created_at FROM users ORDER BY id DESC')
          .all();
        const vehicles = db
          .prepare(
            `SELECT v.*, u.name AS owner_name, u.username AS owner_username FROM vehicles v
             JOIN users u ON v.user_id = u.id ORDER BY v.id DESC`
          )
          .all();
        const orders = db
          .prepare(
            `SELECT b.*, u.name AS customer_name, u.email AS customer_email,
                    iv.brand, iv.model, iv.vehicle_type,
                    p.transaction_id, p.payment_method, p.status AS payment_status,
                    del.delivery_status, del.assigned_driver, del.expected_date, del.notes AS delivery_notes
             FROM bookings b
             JOIN users u ON b.user_id = u.id
             JOIN inventory_vehicles iv ON b.inventory_vehicle_id = iv.id
             LEFT JOIN payments p ON p.booking_id = b.id AND p.id = (SELECT MAX(id) FROM payments WHERE booking_id = b.id)
             LEFT JOIN deliveries del ON del.booking_id = b.id
             ORDER BY b.id DESC`
          )
          .all();
        const totalSales = orders
          .filter((o) => o.status === 'Confirmed')
          .reduce((s, o) => s + Number(o.total_amount || 0), 0);

        return sendJson(res, 200, {
          users,
          vehicles,
          orders,
          stats: {
            totalUsers: users.length,
            totalVehicles: vehicles.length,
            totalOrders: orders.length,
            totalSales,
          },
        });
      }

      const adminUserMatch = /^\/api\/admin\/users\/(\d+)$/.exec(pathname);
      if (adminUserMatch && method === 'PATCH') {
        const targetId = Number(adminUserMatch[1]);
        if (targetId === user.id) {
          return sendJson(res, 400, { error: 'You cannot disable your own admin account.' });
        }
        const { status, role } = await readJson(req);
        if (status && !['active', 'disabled'].includes(status)) {
          return sendJson(res, 400, { error: 'Invalid status.' });
        }
        if (role && !['user', 'admin'].includes(role)) {
          return sendJson(res, 400, { error: 'Invalid role.' });
        }
        if (status) db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, targetId);
        if (role) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, targetId);
        return sendJson(res, 200, { message: 'User account updated.' });
      }

      if (pathname === '/api/admin/inventory' && method === 'POST') {
        const { vehicle_type, brand, model, year, price, color, fuel_type, transmission, stock_count, description } =
          await readJson(req);
        if (
          !VALID_VEHICLE_TYPES.has(vehicle_type) ||
          !brand?.trim() ||
          !model?.trim() ||
          !Number(year) ||
          !(Number(price) > 0)
        ) {
          return sendJson(res, 400, { error: 'Invalid inventory vehicle details.' });
        }
        db.prepare(
          `INSERT INTO inventory_vehicles (vehicle_type, brand, model, year, price, color, fuel_type, transmission, stock_count, description)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          vehicle_type,
          brand.trim(),
          model.trim(),
          Number(year),
          Number(price),
          color?.trim() || 'White',
          fuel_type?.trim() || 'Petrol',
          transmission?.trim() || 'Manual',
          Math.max(0, Number(stock_count) || 0),
          description?.trim() || ''
        );
        return sendJson(res, 201, { message: 'Inventory vehicle added.' });
      }

      const adminInvDelMatch = /^\/api\/admin\/inventory\/(\d+)$/.exec(pathname);
      if (adminInvDelMatch && method === 'DELETE') {
        db.prepare('DELETE FROM inventory_vehicles WHERE id = ?').run(Number(adminInvDelMatch[1]));
        return sendJson(res, 200, { message: 'Inventory item removed.' });
      }

      const adminDelivMatch = /^\/api\/admin\/deliveries\/(\d+)$/.exec(pathname);
      if (adminDelivMatch && method === 'PATCH') {
        const bookingId = Number(adminDelivMatch[1]);
        const { delivery_status, assigned_driver, expected_date, notes } = await readJson(req);
        if (!['Processing', 'Dispatched', 'Delivered'].includes(delivery_status)) {
          return sendJson(res, 400, { error: 'Invalid delivery status.' });
        }
        const deliveredAt = delivery_status === 'Delivered' ? new Date().toISOString() : null;
        db.prepare(
          `INSERT INTO deliveries (booking_id, delivery_status, assigned_driver, expected_date, delivered_at, notes, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(booking_id) DO UPDATE SET
             delivery_status = excluded.delivery_status,
             assigned_driver = excluded.assigned_driver,
             expected_date = excluded.expected_date,
             delivered_at = COALESCE(excluded.delivered_at, deliveries.delivered_at),
             notes = excluded.notes,
             updated_at = datetime('now')`
        ).run(bookingId, delivery_status, assigned_driver?.trim() || null, expected_date || null, deliveredAt, notes?.trim() || null);
        return sendJson(res, 200, { message: 'Delivery status updated.' });
      }
    }

    return sendJson(res, 404, { error: 'API endpoint not found.' });
  } catch (err) {
    if (err.message === 'PAYLOAD_TOO_LARGE') {
      return sendJson(res, 413, { error: 'File or request payload is too large (max 6 MB).' });
    }
    if (err.message === 'INVALID_JSON' || err.message === 'INVALID_MULTIPART') {
      return sendJson(res, 400, { error: 'Malformed request payload.' });
    }
    console.error('Server error:', err);
    return sendJson(res, 500, { error: 'Internal server error.' });
  }
}

const server = http.createServer(handleRequest);
server.listen(PORT, () => {
  console.log(`Online Vehicle Management System running at http://localhost:${PORT}`);
});
