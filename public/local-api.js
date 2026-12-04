/**
 * In-browser localStorage API fallback for static hosting (e.g. GitHub Pages).
 * Used automatically when no Node.js /api backend is present.
 */
(function () {
  const STORE_KEY = 'vms_static_db_v1';
  const SESSION_KEY = 'vms_static_session';

  function addDaysISO(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function daysBetweenToday(dateStr) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(dateStr + 'T00:00:00');
    return Math.round((target - today) / (1000 * 60 * 60 * 24));
  }

  function makeSvgDataUrl(label, num, exp) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="320" viewBox="0 0 640 320">
      <rect width="640" height="320" fill="#f8fafc" stroke="#2563eb" stroke-width="4" rx="12"/>
      <text x="32" y="56" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#1e3a8a">Online Vehicle Management System</text>
      <text x="32" y="105" font-family="Arial, sans-serif" font-size="18" fill="#0f172a">${label}</text>
      <text x="32" y="150" font-family="Arial, sans-serif" font-size="15" fill="#475569">Document Number: ${num}</text>
      <text x="32" y="185" font-family="Arial, sans-serif" font-size="15" fill="#475569">Expiry Date: ${exp}</text>
      <text x="32" y="250" font-family="Arial, sans-serif" font-size="13" fill="#16a34a">Verified Sample Document</text>
    </svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function loadDb() {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {}
    }
    const db = {
      seq: 100,
      users: [
        { id: 1, name: 'System Admin', email: 'admin@vms.local', phone: '9876543210', username: 'admin', password: 'admin123', role: 'admin', status: 'active' },
        { id: 2, name: 'Pratush Raj', email: 'pratush@vms.local', phone: '9123456780', username: 'pratush', password: 'user123', role: 'user', status: 'active' },
        { id: 3, name: 'Ananya Sen', email: 'ananya@vms.local', phone: '9831122334', username: 'ananya', password: 'user123', role: 'user', status: 'active' },
      ],
      vehicles: [
        { id: 1, user_id: 2, vehicle_number: 'WB-02-AB-1234', vehicle_type: 'Car', brand: 'Tata', model: 'Nexon EV', manufacturing_year: 2024 },
        { id: 2, user_id: 2, vehicle_number: 'WB-06-XY-7890', vehicle_type: 'Two-wheeler', brand: 'Royal Enfield', model: 'Classic 350', manufacturing_year: 2023 },
        { id: 3, user_id: 2, vehicle_number: 'WB-01-CD-4521', vehicle_type: 'Car', brand: 'Hyundai', model: 'Creta SX', manufacturing_year: 2025 },
        { id: 4, user_id: 2, vehicle_number: 'WB-11-TR-9088', vehicle_type: 'Truck', brand: 'Tata', model: 'Ultra T.7', manufacturing_year: 2022 },
      ],
      drivers: [
        { id: 1, user_id: 2, vehicle_id: 1, name: 'Ramesh Kumar', contact_number: '9830011223', licence_number: 'WB02-20210045612', licence_expiry: addDaysISO(20) },
        { id: 2, user_id: 2, vehicle_id: 4, name: 'Vikram Singh', contact_number: '9830455667', licence_number: 'WB11-20190088123', licence_expiry: addDaysISO(410) },
        { id: 3, user_id: 2, vehicle_id: 3, name: 'Arjun Das', contact_number: '9874112299', licence_number: 'WB01-20220033445', licence_expiry: addDaysISO(-5) },
      ],
      documents: [
        { id: 1, user_id: 2, vehicle_id: 1, doc_type: 'Registration Certificate', doc_number: 'RC-WB02-99812', expiry_date: addDaysISO(900), file_name: 'Nexon_RC.svg', data_url: makeSvgDataUrl('Registration Certificate - WB-02-AB-1234', 'RC-WB02-99812', addDaysISO(900)) },
        { id: 2, user_id: 2, vehicle_id: 2, doc_type: 'Pollution Certificate', doc_number: 'PUC-2026-4410', expiry_date: addDaysISO(12), file_name: 'Classic350_PUC.svg', data_url: makeSvgDataUrl('Pollution Certificate - WB-06-XY-7890', 'PUC-2026-4410', addDaysISO(12)) },
        { id: 3, user_id: 2, vehicle_id: 3, doc_type: 'Insurance Document', doc_number: 'INS-DOC-7721', expiry_date: addDaysISO(180), file_name: 'Creta_Insurance.svg', data_url: makeSvgDataUrl('Insurance Policy - WB-01-CD-4521', 'INS-DOC-7721', addDaysISO(180)) },
        { id: 4, user_id: 2, vehicle_id: 4, doc_type: 'Driving Licence', doc_number: 'DL-WB11-88123', expiry_date: addDaysISO(410), file_name: 'Vikram_DL.svg', data_url: makeSvgDataUrl('Driving Licence - Vikram Singh', 'DL-WB11-88123', addDaysISO(410)) },
      ],
      insurances: [
        { id: 1, user_id: 2, vehicle_id: 1, company: 'ICICI Lombard', policy_number: 'POL-ICICI-88412', start_date: addDaysISO(-350), expiry_date: addDaysISO(15), premium_amount: 14500 },
        { id: 2, user_id: 2, vehicle_id: 2, company: 'HDFC ERGO', policy_number: 'POL-HDFC-22910', start_date: addDaysISO(-100), expiry_date: addDaysISO(265), premium_amount: 4200 },
        { id: 3, user_id: 2, vehicle_id: 3, company: 'Bajaj Allianz', policy_number: 'POL-BAJAJ-55109', start_date: addDaysISO(-180), expiry_date: addDaysISO(185), premium_amount: 18900 },
        { id: 4, user_id: 2, vehicle_id: 4, company: 'New India Assurance', policy_number: 'POL-NIA-33018', start_date: addDaysISO(-375), expiry_date: addDaysISO(-10), premium_amount: 24000 },
      ],
      maintenance: [
        { id: 1, user_id: 2, vehicle_id: 1, service_date: addDaysISO(-170), service_type: 'Periodic General Service', service_cost: 4800, next_service_date: addDaysISO(10), notes: 'Battery coolant & brake inspection' },
        { id: 2, user_id: 2, vehicle_id: 2, service_date: addDaysISO(-45), service_type: 'Oil & Filter Change', service_cost: 1850, next_service_date: addDaysISO(135), notes: 'Engine oil synthetic 15W50' },
        { id: 3, user_id: 2, vehicle_id: 3, service_date: addDaysISO(-90), service_type: 'Wheel Alignment & AC Service', service_cost: 3600, next_service_date: addDaysISO(90), notes: 'Cabin filter replaced' },
        { id: 4, user_id: 2, vehicle_id: 4, service_date: addDaysISO(-190), service_type: 'Full Brake & Clutch Overhaul', service_cost: 12400, next_service_date: addDaysISO(-4), notes: 'Heavy duty brake pads changed' },
      ],
      fuel: [
        { id: 1, user_id: 2, vehicle_id: 2, fuel_quantity: 11.5, fuel_cost: 1219, date: addDaysISO(-20), notes: 'Full tank Petrol' },
        { id: 2, user_id: 2, vehicle_id: 2, fuel_quantity: 8.2, fuel_cost: 870, date: addDaysISO(-12), notes: 'Highway refill' },
        { id: 3, user_id: 2, vehicle_id: 3, fuel_quantity: 35.0, fuel_cost: 3710, date: addDaysISO(-8), notes: 'City commute tank' },
        { id: 4, user_id: 2, vehicle_id: 4, fuel_quantity: 65.0, fuel_cost: 6175, date: addDaysISO(-5), notes: 'Commercial cargo trip Diesel' },
        { id: 5, user_id: 2, vehicle_id: 3, fuel_quantity: 22.4, fuel_cost: 2374, date: addDaysISO(-2), notes: 'Weekend trip refill' },
      ],
      inventory: [
        { id: 1, vehicle_type: 'Car', brand: 'Hyundai', model: 'Creta SX', year: 2026, price: 1540000, color: 'Abyss Black', fuel_type: 'Petrol', transmission: 'Automatic', stock_count: 4, description: 'Panoramic sunroof, ADAS Level 2, ventilated seats.' },
        { id: 2, vehicle_type: 'Car', brand: 'Tata', model: 'Harrier Fearless', year: 2026, price: 2190000, color: 'Sunlit Yellow', fuel_type: 'Diesel', transmission: 'Automatic', stock_count: 3, description: '5-star GNCAP safety, 12.3-inch touchscreen, dual-zone climate.' },
        { id: 3, vehicle_type: 'Two-wheeler', brand: 'Yamaha', model: 'MT-15 V2', year: 2026, price: 172000, color: 'Racing Blue', fuel_type: 'Petrol', transmission: 'Manual', stock_count: 7, description: '155cc liquid-cooled VVA engine with traction control.' },
        { id: 4, vehicle_type: 'Two-wheeler', brand: 'Ather', model: '450X Pro', year: 2026, price: 155000, color: 'Space Grey', fuel_type: 'Electric', transmission: 'Automatic', stock_count: 5, description: '150km true range, Warp mode, Google Maps dashboard.' },
        { id: 5, vehicle_type: 'Truck', brand: 'Tata', model: 'Ultra T.7', year: 2025, price: 1850000, color: 'Arctic White', fuel_type: 'Diesel', transmission: 'Manual', stock_count: 2, description: 'Modular commercial cargo carrier with telematics.' },
        { id: 6, vehicle_type: 'Bus', brand: 'Ashok Leyland', model: 'Lynx Smart', year: 2025, price: 2950000, color: 'Pearl White', fuel_type: 'Diesel', transmission: 'Manual', stock_count: 2, description: '32-seater intercity comfort coach with ABS.' },
        { id: 7, vehicle_type: 'Car', brand: 'Mahindra', model: 'XUV700 AX7', year: 2026, price: 2380000, color: 'Everest White', fuel_type: 'Diesel', transmission: 'Automatic', stock_count: 0, description: 'Currently sold out — restocking soon.' },
      ],
      bookings: [
        { id: 1, order_code: 'ORD-2026-1001', user_id: 2, inventory_vehicle_id: 3, booking_date: addDaysISO(-5), delivery_address: 'Salt Lake Sector V, Kolkata', total_amount: 172000, status: 'Confirmed', transaction_id: 'TXN-99482011', payment_method: 'UPI', payment_status: 'Approved', delivery_status: 'Dispatched', assigned_driver: 'Suresh Verma', expected_date: addDaysISO(2) },
        { id: 2, order_code: 'ORD-2026-1002', user_id: 2, inventory_vehicle_id: 4, booking_date: addDaysISO(-14), delivery_address: 'New Town Action Area I, Kolkata', total_amount: 155000, status: 'Confirmed', transaction_id: 'TXN-88310942', payment_method: 'Credit/Debit Card', payment_status: 'Approved', delivery_status: 'Delivered', assigned_driver: 'Ramesh Kumar', expected_date: addDaysISO(-9) },
        { id: 3, order_code: 'ORD-2026-1003', user_id: 2, inventory_vehicle_id: 1, booking_date: addDaysISO(-1), delivery_address: 'Park Street, Kolkata', total_amount: 1540000, status: 'Confirmed', transaction_id: 'TXN-77120495', payment_method: 'NetBanking', payment_status: 'Approved', delivery_status: 'Processing', assigned_driver: 'Vikram Singh', expected_date: addDaysISO(5) },
      ],
    };
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
    return db;
  }

  function saveDb(db) {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  }

  function getUser(db) {
    const uid = Number(localStorage.getItem(SESSION_KEY));
    if (!uid) return null;
    const u = db.users.find((x) => x.id === uid && x.status === 'active');
    return u ? { id: u.id, name: u.name, email: u.email, phone: u.phone, username: u.username, role: u.role } : null;
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
  }

  window.localApi = async function localApi(url, options = {}) {
    const db = loadDb();
    const method = (options.method || 'GET').toUpperCase();
    const [pathname, queryStr] = url.split('?');
    const params = new URLSearchParams(queryStr || '');
    let body = options.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch {}
    }

    // Auth
    if (pathname === '/api/auth/register' && method === 'POST') {
      if (db.users.some((u) => u.email.toLowerCase() === body.email.toLowerCase() || u.username.toLowerCase() === body.username.toLowerCase())) {
        throw new Error('Email address or username is already registered.');
      }
      const id = ++db.seq;
      db.users.push({ id, name: body.name, email: body.email, phone: body.phone, username: body.username, password: body.password, role: 'user', status: 'active' });
      saveDb(db);
      return { message: 'Account created successfully! You can now log in.', userId: id };
    }
    if (pathname === '/api/auth/login' && method === 'POST') {
      const ident = (body.identifier || '').trim().toLowerCase();
      const u = db.users.find((x) => (x.username.toLowerCase() === ident || x.email.toLowerCase() === ident) && x.password === body.password);
      if (!u) throw new Error('Invalid username/email or password.');
      if (u.status !== 'active') throw new Error('Account disabled.');
      localStorage.setItem(SESSION_KEY, String(u.id));
      return { message: 'Login successful.', user: { id: u.id, name: u.name, email: u.email, phone: u.phone, username: u.username, role: u.role } };
    }
    if (pathname === '/api/auth/logout' && method === 'POST') {
      localStorage.removeItem(SESSION_KEY);
      return { message: 'Logged out.' };
    }
    if (pathname === '/api/auth/me' && method === 'GET') {
      const user = getUser(db);
      if (!user) throw new Error('Not authenticated.');
      return { user };
    }

    // Inventory
    if (pathname === '/api/inventory' && method === 'GET') {
      const q = (params.get('q') || '').trim().toLowerCase();
      const type = params.get('type') || '';
      const onlyAvail = params.get('available') === 'true';
      const list = db.inventory
        .filter((i) => (!type || i.vehicle_type === type) && (!onlyAvail || i.stock_count > 0) && (!q || `${i.brand} ${i.model} ${i.description}`.toLowerCase().includes(q)))
        .slice()
        .reverse();
      return { inventory: list };
    }

    const user = getUser(db);
    if (!user) throw new Error('Authentication required. Please log in.');
    const isAdmin = user.role === 'admin';
    const vMap = Object.fromEntries(db.vehicles.map((v) => [v.id, v]));

    // Vehicles
    if (pathname === '/api/vehicles' && method === 'GET') {
      return { vehicles: (isAdmin ? db.vehicles : db.vehicles.filter((v) => v.user_id === user.id)).slice().reverse() };
    }
    if (pathname === '/api/vehicles' && method === 'POST') {
      const v = { id: ++db.seq, user_id: user.id, vehicle_number: body.vehicle_number.toUpperCase(), vehicle_type: body.vehicle_type, brand: body.brand, model: body.model, manufacturing_year: Number(body.manufacturing_year) };
      db.vehicles.push(v);
      saveDb(db);
      return { message: 'Vehicle details saved successfully.', vehicle: v };
    }
    const vm = /^\/api\/vehicles\/(\d+)$/.exec(pathname);
    if (vm) {
      const id = Number(vm[1]);
      const idx = db.vehicles.findIndex((v) => v.id === id);
      if (idx === -1) throw new Error('Vehicle not found.');
      if (method === 'PUT') {
        db.vehicles[idx] = { ...db.vehicles[idx], ...body, vehicle_number: body.vehicle_number.toUpperCase(), manufacturing_year: Number(body.manufacturing_year) };
        saveDb(db);
        return { message: 'Vehicle updated successfully.', vehicle: db.vehicles[idx] };
      }
      if (method === 'DELETE') {
        db.vehicles.splice(idx, 1);
        saveDb(db);
        return { message: 'Vehicle deleted successfully.' };
      }
    }

    // Drivers
    if (pathname === '/api/drivers' && method === 'GET') {
      const list = (isAdmin ? db.drivers : db.drivers.filter((d) => d.user_id === user.id)).map((d) => ({ ...d, vehicle_number: vMap[d.vehicle_id]?.vehicle_number || null })).reverse();
      return { drivers: list };
    }
    if (pathname === '/api/drivers' && method === 'POST') {
      db.drivers.push({ id: ++db.seq, user_id: user.id, vehicle_id: body.vehicle_id ? Number(body.vehicle_id) : null, name: body.name, contact_number: body.contact_number, licence_number: body.licence_number.toUpperCase(), licence_expiry: body.licence_expiry });
      saveDb(db);
      return { message: 'Driver added successfully.' };
    }
    const drm = /^\/api\/drivers\/(\d+)$/.exec(pathname);
    if (drm && method === 'DELETE') {
      db.drivers = db.drivers.filter((d) => d.id !== Number(drm[1]));
      saveDb(db);
      return { message: 'Driver removed.' };
    }

    // Documents
    if (pathname === '/api/documents' && method === 'GET') {
      const list = (isAdmin ? db.documents : db.documents.filter((d) => d.user_id === user.id)).map((d) => ({ ...d, vehicle_number: vMap[d.vehicle_id]?.vehicle_number || 'N/A' })).reverse();
      return { documents: list };
    }
    if (pathname === '/api/documents' && method === 'POST' && body instanceof FormData) {
      const file = body.get('file');
      const dataUrl = file ? await readFileAsDataUrl(file) : '';
      db.documents.push({
        id: ++db.seq,
        user_id: user.id,
        vehicle_id: Number(body.get('vehicle_id')),
        doc_type: body.get('doc_type'),
        doc_number: body.get('doc_number'),
        expiry_date: body.get('expiry_date') || null,
        file_name: file?.name || 'document',
        data_url: dataUrl,
      });
      saveDb(db);
      return { message: 'Document uploaded and stored.' };
    }
    const docm = /^\/api\/documents\/(\d+)$/.exec(pathname);
    if (docm && method === 'DELETE') {
      db.documents = db.documents.filter((d) => d.id !== Number(docm[1]));
      saveDb(db);
      return { message: 'Document deleted.' };
    }

    // Insurance
    if (pathname === '/api/insurance' && method === 'GET') {
      const list = (isAdmin ? db.insurances : db.insurances.filter((i) => i.user_id === user.id)).map((i) => ({ ...i, vehicle_number: vMap[i.vehicle_id]?.vehicle_number || 'N/A' }));
      return { insurances: list };
    }
    if (pathname === '/api/insurance' && method === 'POST') {
      db.insurances.push({ id: ++db.seq, user_id: user.id, vehicle_id: Number(body.vehicle_id), company: body.company, policy_number: body.policy_number, start_date: body.start_date, expiry_date: body.expiry_date, premium_amount: Number(body.premium_amount) || 0 });
      saveDb(db);
      return { message: 'Insurance policy saved.' };
    }
    const insm = /^\/api\/insurance\/(\d+)$/.exec(pathname);
    if (insm && method === 'DELETE') {
      db.insurances = db.insurances.filter((i) => i.id !== Number(insm[1]));
      saveDb(db);
      return { message: 'Insurance record deleted.' };
    }

    // Maintenance
    if (pathname === '/api/maintenance' && method === 'GET') {
      const list = (isAdmin ? db.maintenance : db.maintenance.filter((m) => m.user_id === user.id)).map((m) => ({ ...m, vehicle_number: vMap[m.vehicle_id]?.vehicle_number || 'N/A' })).reverse();
      return { maintenance: list };
    }
    if (pathname === '/api/maintenance' && method === 'POST') {
      db.maintenance.push({ id: ++db.seq, user_id: user.id, vehicle_id: Number(body.vehicle_id), service_date: body.service_date, service_type: body.service_type, service_cost: Number(body.service_cost) || 0, next_service_date: body.next_service_date || null, notes: body.notes || null });
      saveDb(db);
      return { message: 'Maintenance record added.' };
    }
    const mm = /^\/api\/maintenance\/(\d+)$/.exec(pathname);
    if (mm && method === 'DELETE') {
      db.maintenance = db.maintenance.filter((m) => m.id !== Number(mm[1]));
      saveDb(db);
      return { message: 'Maintenance record deleted.' };
    }

    // Fuel
    if (pathname === '/api/fuel' && method === 'GET') {
      const list = (isAdmin ? db.fuel : db.fuel.filter((f) => f.user_id === user.id)).map((f) => ({ ...f, vehicle_number: vMap[f.vehicle_id]?.vehicle_number || 'N/A' })).reverse();
      return {
        fuel: list,
        summary: {
          totalCost: list.reduce((s, x) => s + Number(x.fuel_cost), 0),
          totalLitres: list.reduce((s, x) => s + Number(x.fuel_quantity), 0),
        },
      };
    }
    if (pathname === '/api/fuel' && method === 'POST') {
      db.fuel.push({ id: ++db.seq, user_id: user.id, vehicle_id: Number(body.vehicle_id), fuel_quantity: Number(body.fuel_quantity), fuel_cost: Number(body.fuel_cost), date: body.date, notes: body.notes || null });
      saveDb(db);
      return { message: 'Fuel expense recorded.' };
    }
    const fm = /^\/api\/fuel\/(\d+)$/.exec(pathname);
    if (fm && method === 'DELETE') {
      db.fuel = db.fuel.filter((f) => f.id !== Number(fm[1]));
      saveDb(db);
      return { message: 'Fuel expense deleted.' };
    }

    // Reminders
    if (pathname === '/api/reminders' && method === 'GET') {
      const reminders = [];
      for (const i of isAdmin ? db.insurances : db.insurances.filter((x) => x.user_id === user.id)) {
        const d = daysBetweenToday(i.expiry_date);
        if (d <= 30) reminders.push({ category: 'Insurance', title: `Insurance ${d < 0 ? 'Expired' : 'Expiring Soon'} (${vMap[i.vehicle_id]?.vehicle_number || ''})`, detail: `${i.company} • Policy ${i.policy_number}`, due_date: i.expiry_date, days_remaining: d, severity: d < 0 ? 'expired' : 'warning' });
      }
      for (const doc of isAdmin ? db.documents : db.documents.filter((x) => x.user_id === user.id)) {
        if (!doc.expiry_date) continue;
        const d = daysBetweenToday(doc.expiry_date);
        if (d <= 30) reminders.push({ category: 'Document', title: `${doc.doc_type} ${d < 0 ? 'Expired' : 'Expiring'} (${vMap[doc.vehicle_id]?.vehicle_number || ''})`, detail: `Doc #${doc.doc_number}`, due_date: doc.expiry_date, days_remaining: d, severity: d < 0 ? 'expired' : 'warning' });
      }
      for (const dr of isAdmin ? db.drivers : db.drivers.filter((x) => x.user_id === user.id)) {
        const d = daysBetweenToday(dr.licence_expiry);
        if (d <= 30) reminders.push({ category: 'Driver Licence', title: `Driver Licence ${d < 0 ? 'Expired' : 'Expiring'}: ${dr.name}`, detail: `Licence ${dr.licence_number}`, due_date: dr.licence_expiry, days_remaining: d, severity: d < 0 ? 'expired' : 'warning' });
      }
      for (const m of isAdmin ? db.maintenance : db.maintenance.filter((x) => x.user_id === user.id)) {
        if (!m.next_service_date) continue;
        const d = daysBetweenToday(m.next_service_date);
        if (d <= 30) reminders.push({ category: 'Service', title: `Service ${d < 0 ? 'Overdue' : 'Due Soon'} (${vMap[m.vehicle_id]?.vehicle_number || ''})`, detail: m.service_type, due_date: m.next_service_date, days_remaining: d, severity: d < 0 ? 'expired' : 'warning' });
      }
      reminders.sort((a, b) => a.days_remaining - b.days_remaining);
      return { reminders };
    }

    // Bookings
    const invMap = Object.fromEntries(db.inventory.map((i) => [i.id, i]));
    if (pathname === '/api/bookings' && method === 'GET') {
      const list = (isAdmin ? db.bookings : db.bookings.filter((b) => b.user_id === user.id)).map((b) => ({
        ...b,
        brand: invMap[b.inventory_vehicle_id]?.brand || '',
        model: invMap[b.inventory_vehicle_id]?.model || '',
        year: invMap[b.inventory_vehicle_id]?.year || '',
      })).reverse();
      return { bookings: list };
    }
    if (pathname === '/api/bookings/select' && method === 'POST') {
      const item = invMap[Number(body.inventory_vehicle_id)];
      if (!item || item.stock_count <= 0) throw new Error('Selected vehicle is out of stock.');
      const b = { id: ++db.seq, order_code: `ORD-2026-${Math.floor(1000 + Math.random() * 9000)}`, user_id: user.id, inventory_vehicle_id: item.id, booking_date: new Date().toISOString().slice(0, 10), total_amount: item.price, status: 'Selected' };
      db.bookings.push(b);
      saveDb(db);
      return { message: 'Vehicle selected.', booking: b, vehicle: item };
    }
    const bcm = /^\/api\/bookings\/(\d+)\/create$/.exec(pathname);
    if (bcm && method === 'PUT') {
      const b = db.bookings.find((x) => x.id === Number(bcm[1]));
      if (!b) throw new Error('Booking not found.');
      b.booking_date = body.booking_date;
      b.delivery_address = body.delivery_address;
      b.status = 'Pending Payment';
      saveDb(db);
      return { message: 'Booking created.', booking: b };
    }
    const bpm = /^\/api\/bookings\/(\d+)\/pay$/.exec(pathname);
    if (bpm && method === 'POST') {
      if (body.simulate_result === 'Declined') throw new Error('Payment declined by Payment Gateway. Please retry.');
      const b = db.bookings.find((x) => x.id === Number(bpm[1]));
      const item = invMap[b.inventory_vehicle_id];
      if (item.stock_count <= 0) throw new Error('Vehicle is no longer in stock.');
      item.stock_count -= 1;
      b.status = 'Confirmed';
      b.payment_method = body.payment_method || 'UPI';
      b.transaction_id = `TXN-${Date.now().toString().slice(-8)}`;
      b.payment_status = 'Approved';
      b.delivery_status = 'Processing';
      saveDb(db);
      return { message: 'Payment Approved & Order Confirmed!', transaction_id: b.transaction_id, order_code: b.order_code, status: 'Confirmed' };
    }

    // Admin
    if (pathname === '/api/admin/overview' && method === 'GET') {
      const uMap = Object.fromEntries(db.users.map((u) => [u.id, u]));
      const orders = db.bookings.map((b) => ({
        ...b,
        customer_name: uMap[b.user_id]?.name || 'Customer',
        brand: invMap[b.inventory_vehicle_id]?.brand || '',
        model: invMap[b.inventory_vehicle_id]?.model || '',
      })).reverse();
      return {
        users: db.users,
        vehicles: db.vehicles,
        orders,
        stats: {
          totalUsers: db.users.length,
          totalVehicles: db.vehicles.length,
          totalOrders: db.bookings.length,
          totalSales: db.bookings.filter((b) => b.status === 'Confirmed').reduce((s, b) => s + Number(b.total_amount), 0),
        },
      };
    }
    const aum = /^\/api\/admin\/users\/(\d+)$/.exec(pathname);
    if (aum && method === 'PATCH') {
      const u = db.users.find((x) => x.id === Number(aum[1]));
      if (u && body.status) u.status = body.status;
      saveDb(db);
      return { message: 'User account updated.' };
    }
    if (pathname === '/api/admin/inventory' && method === 'POST') {
      db.inventory.push({ id: ++db.seq, ...body, year: Number(body.year), price: Number(body.price), stock_count: Number(body.stock_count) });
      saveDb(db);
      return { message: 'Inventory vehicle added.' };
    }
    const aim = /^\/api\/admin\/inventory\/(\d+)$/.exec(pathname);
    if (aim && method === 'DELETE') {
      db.inventory = db.inventory.filter((i) => i.id !== Number(aim[1]));
      saveDb(db);
      return { message: 'Inventory item removed.' };
    }
    const adm = /^\/api\/admin\/deliveries\/(\d+)$/.exec(pathname);
    if (adm && method === 'PATCH') {
      const b = db.bookings.find((x) => x.id === Number(adm[1]));
      if (b) {
        b.delivery_status = body.delivery_status;
        b.assigned_driver = body.assigned_driver;
      }
      saveDb(db);
      return { message: 'Delivery status updated.' };
    }

    throw new Error('Endpoint not found.');
  };
})();
