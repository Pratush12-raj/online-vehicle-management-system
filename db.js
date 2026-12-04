const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');

const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(__dirname, 'uploads');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'vms.db'));
db.exec('PRAGMA foreign_keys = ON;');

/**
 * Hash a plain password with a random 16-byte salt using scrypt.
 */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verify a plain password against a stored salt:hash string.
 */
function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash).split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

/**
 * Initialize all database tables covering SRS 3.2 and DFD D1-D5.
 */
function initDb() {
  db.exec(`
    -- D1: Customer / User Account File (SRS 3.2.1, 3.2.2, 3.2.10)
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- SRS 3.2.3: Personal/Owned Vehicle Records
    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      vehicle_number TEXT NOT NULL UNIQUE,
      vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('Two-wheeler', 'Car', 'Bus', 'Truck', 'Other')),
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      manufacturing_year INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    -- SRS 3.2.4: Driver Management
    CREATE TABLE IF NOT EXISTS drivers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      vehicle_id INTEGER,
      name TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      licence_number TEXT NOT NULL,
      licence_expiry TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL
    );

    -- SRS 3.2.5: Vehicle Document Management
    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      vehicle_id INTEGER NOT NULL,
      doc_type TEXT NOT NULL CHECK (doc_type IN ('Registration Certificate', 'Driving Licence', 'Pollution Certificate', 'Insurance Document')),
      doc_number TEXT NOT NULL,
      expiry_date TEXT,
      file_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    -- SRS 3.2.6: Insurance Management
    CREATE TABLE IF NOT EXISTS insurances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      vehicle_id INTEGER NOT NULL,
      company TEXT NOT NULL,
      policy_number TEXT NOT NULL UNIQUE,
      start_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      premium_amount REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    -- SRS 3.2.7: Maintenance Management
    CREATE TABLE IF NOT EXISTS maintenance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      vehicle_id INTEGER NOT NULL,
      service_date TEXT NOT NULL,
      service_type TEXT NOT NULL,
      service_cost REAL NOT NULL DEFAULT 0,
      next_service_date TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    -- SRS 3.2.8: Fuel Expense Management
    CREATE TABLE IF NOT EXISTS fuel_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      vehicle_id INTEGER NOT NULL,
      fuel_quantity REAL NOT NULL,
      fuel_cost REAL NOT NULL,
      date TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    -- D2: Vehicle Inventory File (DFD Level 1: 0.2 Search Vehicles & Check Availability)
    CREATE TABLE IF NOT EXISTS inventory_vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('Two-wheeler', 'Car', 'Bus', 'Truck', 'Other')),
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER NOT NULL,
      price REAL NOT NULL,
      color TEXT NOT NULL,
      fuel_type TEXT NOT NULL,
      transmission TEXT NOT NULL,
      stock_count INTEGER NOT NULL DEFAULT 1,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- D3: Booking / Order File (DFD Level 1: 0.3 & Level 2: 0.3.1, 0.3.2, 0.3.3)
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      inventory_vehicle_id INTEGER NOT NULL,
      booking_date TEXT NOT NULL,
      delivery_address TEXT,
      total_amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Selected' CHECK (status IN ('Selected', 'Booking Created', 'Pending Payment', 'Confirmed', 'Cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (inventory_vehicle_id) REFERENCES inventory_vehicles(id) ON DELETE CASCADE
    );

    -- D4: Payment Gateway Log (DFD Level 1: 0.4 & Level 2: 0.3.3)
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL,
      transaction_id TEXT NOT NULL UNIQUE,
      payment_method TEXT NOT NULL,
      amount REAL NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Approved', 'Declined', 'Pending')),
      paid_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    );

    -- D5: Delivery / Sales File (DFD Level 1: 0.5 Vehicle Delivery & Admin Management)
    CREATE TABLE IF NOT EXISTS deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL UNIQUE,
      delivery_status TEXT NOT NULL DEFAULT 'Processing' CHECK (delivery_status IN ('Processing', 'Dispatched', 'Delivered')),
      assigned_driver TEXT,
      expected_date TEXT,
      delivered_at TEXT,
      notes TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE
    );
  `);

  seedInitialData();
}

function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function seedInitialData() {
  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (name, email, phone, username, password_hash, role, status)
      VALUES (?, ?, ?, ?, ?, ?, 'active')
    `);

    insertUser.run('System Admin', 'admin@vms.local', '9876543210', 'admin', hashPassword('admin123'), 'admin');
    insertUser.run('Pratush Raj', 'pratush@vms.local', '9123456780', 'pratush', hashPassword('user123'), 'user');
    insertUser.run('Ananya Sen', 'ananya@vms.local', '9831122334', 'ananya', hashPassword('user123'), 'user');
  }

  const demoUser = db.prepare("SELECT id FROM users WHERE username = 'pratush'").get();
  if (!demoUser) return;
  const demoUserId = demoUser.id;

  // 1. Seed Vehicle Management (4 vehicles)
  if (db.prepare('SELECT COUNT(*) AS cnt FROM vehicles WHERE user_id = ?').get(demoUserId).cnt < 4) {
    const insertVehicle = db.prepare(`
      INSERT OR IGNORE INTO vehicles (user_id, vehicle_number, vehicle_type, brand, model, manufacturing_year)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertVehicle.run(demoUserId, 'WB-02-AB-1234', 'Car', 'Tata', 'Nexon EV', 2024);
    insertVehicle.run(demoUserId, 'WB-06-XY-7890', 'Two-wheeler', 'Royal Enfield', 'Classic 350', 2023);
    insertVehicle.run(demoUserId, 'WB-01-CD-4521', 'Car', 'Hyundai', 'Creta SX', 2025);
    insertVehicle.run(demoUserId, 'WB-11-TR-9088', 'Truck', 'Tata', 'Ultra T.7', 2022);
  }

  const vMap = {};
  for (const v of db.prepare('SELECT id, vehicle_number FROM vehicles WHERE user_id = ?').all(demoUserId)) {
    vMap[v.vehicle_number] = v.id;
  }
  const v1 = vMap['WB-02-AB-1234'];
  const v2 = vMap['WB-06-XY-7890'];
  const v3 = vMap['WB-01-CD-4521'];
  const v4 = vMap['WB-11-TR-9088'];

  // 2. Seed Driver Management (3 drivers)
  if (db.prepare('SELECT COUNT(*) AS cnt FROM drivers WHERE user_id = ?').get(demoUserId).cnt < 2) {
    const insertDriver = db.prepare(`
      INSERT INTO drivers (user_id, vehicle_id, name, contact_number, licence_number, licence_expiry)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertDriver.run(demoUserId, v4, 'Vikram Singh', '9830455667', 'WB11-20190088123', addDaysISO(410));
    insertDriver.run(demoUserId, v3, 'Arjun Das', '9874112299', 'WB01-20220033445', addDaysISO(-5));
  }

  // 3. Seed Document Management (4 sample SVG documents saved in uploads/)
  if (db.prepare('SELECT COUNT(*) AS cnt FROM documents WHERE user_id = ?').get(demoUserId).cnt === 0) {
    const sampleDocs = [
      { vid: v1, type: 'Registration Certificate', num: 'RC-WB02-99812', exp: addDaysISO(900), fname: 'Nexon_RC.svg', label: 'Registration Certificate - WB-02-AB-1234' },
      { vid: v2, type: 'Pollution Certificate', num: 'PUC-2026-4410', exp: addDaysISO(12), fname: 'Classic350_PUC.svg', label: 'Pollution Certificate (PUC) - WB-06-XY-7890' },
      { vid: v3, type: 'Insurance Document', num: 'INS-DOC-7721', exp: addDaysISO(180), fname: 'Creta_Insurance.svg', label: 'Insurance Policy Document - WB-01-CD-4521' },
      { vid: v4, type: 'Driving Licence', num: 'DL-WB11-88123', exp: addDaysISO(410), fname: 'Vikram_DL.svg', label: 'Commercial Driving Licence - Vikram Singh' },
    ];
    const insertDoc = db.prepare(`
      INSERT INTO documents (user_id, vehicle_id, doc_type, doc_number, expiry_date, file_name, stored_name, mime_type)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'image/svg+xml')
    `);
    for (const d of sampleDocs) {
      if (!d.vid) continue;
      const storedName = `seed-${d.fname}`;
      const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="320" viewBox="0 0 640 320">
        <rect width="640" height="320" fill="#f8fafc" stroke="#2563eb" stroke-width="4" rx="12"/>
        <text x="32" y="56" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#1e3a8a">Online Vehicle Management System</text>
        <text x="32" y="105" font-family="Arial, sans-serif" font-size="18" fill="#0f172a">${d.label}</text>
        <text x="32" y="150" font-family="Arial, sans-serif" font-size="15" fill="#475569">Document Number: ${d.num}</text>
        <text x="32" y="185" font-family="Arial, sans-serif" font-size="15" fill="#475569">Expiry Date: ${d.exp}</text>
        <text x="32" y="250" font-family="Arial, sans-serif" font-size="13" fill="#16a34a">Verified Sample Document</text>
      </svg>`;
      fs.writeFileSync(path.join(UPLOADS_DIR, storedName), svgContent, 'utf8');
      insertDoc.run(demoUserId, d.vid, d.type, d.num, d.exp, d.fname, storedName);
    }
  }

  // 4. Seed Insurance Management (4 policies)
  if (db.prepare('SELECT COUNT(*) AS cnt FROM insurances WHERE user_id = ?').get(demoUserId).cnt < 4) {
    const ins = db.prepare(`
      INSERT OR IGNORE INTO insurances (user_id, vehicle_id, company, policy_number, start_date, expiry_date, premium_amount)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    if (v1) ins.run(demoUserId, v1, 'ICICI Lombard', 'POL-ICICI-88412', addDaysISO(-350), addDaysISO(15), 14500);
    if (v2) ins.run(demoUserId, v2, 'HDFC ERGO', 'POL-HDFC-22910', addDaysISO(-100), addDaysISO(265), 4200);
    if (v3) ins.run(demoUserId, v3, 'Bajaj Allianz', 'POL-BAJAJ-55109', addDaysISO(-180), addDaysISO(185), 18900);
    if (v4) ins.run(demoUserId, v4, 'New India Assurance', 'POL-NIA-33018', addDaysISO(-375), addDaysISO(-10), 24000);
  }

  // 5. Seed Maintenance Management (4 service records)
  if (db.prepare('SELECT COUNT(*) AS cnt FROM maintenance_records WHERE user_id = ?').get(demoUserId).cnt < 4) {
    const maint = db.prepare(`
      INSERT INTO maintenance_records (user_id, vehicle_id, service_date, service_type, service_cost, next_service_date, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    if (v3) maint.run(demoUserId, v3, addDaysISO(-90), 'Wheel Alignment & AC Service', 3600, addDaysISO(90), 'Cabin filter replaced');
    if (v4) maint.run(demoUserId, v4, addDaysISO(-190), 'Full Brake & Clutch Overhaul', 12400, addDaysISO(-4), 'Heavy duty brake pads changed');
  }

  // 6. Seed Fuel Expenses (5 records)
  if (db.prepare('SELECT COUNT(*) AS cnt FROM fuel_expenses WHERE user_id = ?').get(demoUserId).cnt < 5) {
    const fuel = db.prepare(`
      INSERT INTO fuel_expenses (user_id, vehicle_id, fuel_quantity, fuel_cost, date, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    if (v3) fuel.run(demoUserId, v3, 35.0, 3710, addDaysISO(-8), 'City commute tank');
    if (v4) fuel.run(demoUserId, v4, 65.0, 6175, addDaysISO(-5), 'Commercial cargo trip Diesel');
    if (v3) fuel.run(demoUserId, v3, 22.4, 2374, addDaysISO(-2), 'Weekend trip refill');
  }

  // 7. Seed Vehicle Inventory (D2) for Search & Booking
  if (db.prepare('SELECT COUNT(*) AS cnt FROM inventory_vehicles').get().cnt === 0) {
    const inv = db.prepare(`
      INSERT INTO inventory_vehicles (vehicle_type, brand, model, year, price, color, fuel_type, transmission, stock_count, description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    inv.run('Car', 'Hyundai', 'Creta SX', 2026, 1540000, 'Abyss Black', 'Petrol', 'Automatic', 4, 'Panoramic sunroof, ADAS Level 2, ventilated seats.');
    inv.run('Car', 'Tata', 'Harrier Fearless', 2026, 2190000, 'Sunlit Yellow', 'Diesel', 'Automatic', 3, '5-star GNCAP safety, 12.3-inch touchscreen, dual-zone climate.');
    inv.run('Two-wheeler', 'Yamaha', 'MT-15 V2', 2026, 172000, 'Racing Blue', 'Petrol', 'Manual', 7, '155cc liquid-cooled VVA engine with traction control.');
    inv.run('Two-wheeler', 'Ather', '450X Pro', 2026, 155000, 'Space Grey', 'Electric', 'Automatic', 5, '150km true range, Warp mode, Google Maps dashboard.');
    inv.run('Truck', 'Tata', 'Ultra T.7', 2025, 1850000, 'Arctic White', 'Diesel', 'Manual', 2, 'Modular commercial cargo carrier with telematics.');
    inv.run('Bus', 'Ashok Leyland', 'Lynx Smart', 2025, 2950000, 'Pearl White', 'Diesel', 'Manual', 2, '32-seater intercity comfort coach with ABS.');
    inv.run('Car', 'Mahindra', 'XUV700 AX7', 2026, 2380000, 'Everest White', 'Diesel', 'Automatic', 0, 'Currently sold out — restocking soon.');
  }

  // 8. Seed Bookings, Payments & Deliveries (D3, D4, D5)
  if (db.prepare('SELECT COUNT(*) AS cnt FROM bookings WHERE user_id = ?').get(demoUserId).cnt < 3) {
    const insertBooking = db.prepare(`
      INSERT OR IGNORE INTO bookings (order_code, user_id, inventory_vehicle_id, booking_date, delivery_address, total_amount, status)
      VALUES (?, ?, ?, ?, ?, ?, 'Confirmed')
    `);
    const insertPayment = db.prepare(`
      INSERT OR IGNORE INTO payments (booking_id, transaction_id, payment_method, amount, status)
      VALUES (?, ?, ?, ?, 'Approved')
    `);
    const insertDelivery = db.prepare(`
      INSERT OR IGNORE INTO deliveries (booking_id, delivery_status, assigned_driver, expected_date, notes)
      VALUES (?, ?, ?, ?, ?)
    `);

    const r2 = insertBooking.run('ORD-2026-1002', demoUserId, 4, addDaysISO(-14), 'New Town Action Area I, Kolkata', 155000);
    if (r2.changes > 0) {
      const b2 = Number(r2.lastInsertRowid);
      insertPayment.run(b2, 'TXN-88310942', 'Credit/Debit Card', 155000);
      insertDelivery.run(b2, 'Delivered', 'Ramesh Kumar', addDaysISO(-9), 'Delivered and signed by customer');
    }

    const r3 = insertBooking.run('ORD-2026-1003', demoUserId, 1, addDaysISO(-1), 'Park Street, Kolkata', 1540000);
    if (r3.changes > 0) {
      const b3 = Number(r3.lastInsertRowid);
      insertPayment.run(b3, 'TXN-77120495', 'NetBanking', 1540000);
      insertDelivery.run(b3, 'Processing', 'Vikram Singh', addDaysISO(5), 'Pre-delivery inspection in progress');
    }
  }
}

module.exports = {
  db,
  initDb,
  hashPassword,
  verifyPassword,
  UPLOADS_DIR,
};
