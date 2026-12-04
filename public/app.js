const state = {
  user: null,
  view: 'home',
  pendingView: null,
  remindersCount: 0,
  vehicles: [],
  inventory: [],
};

// --- Utilities ---
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatINR(num) {
  return '₹' + Number(num || 0).toLocaleString('en-IN');
}

function showToast(msg, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

const isStaticHost = window.location.hostname.endsWith('github.io') || window.location.protocol === 'file:';

async function api(url, options = {}) {
  if (isStaticHost && typeof window.localApi === 'function') {
    return window.localApi(url, options);
  }
  const opts = { ...options };
  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body === 'object') {
    opts.headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }
  try {
    const res = await fetch(url, opts);
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json') && typeof window.localApi === 'function') {
      return window.localApi(url, options);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  } catch (err) {
    if (err.name === 'TypeError' && typeof window.localApi === 'function') {
      return window.localApi(url, options);
    }
    throw err;
  }
}

function openModal(title, html) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = html;
  document.getElementById('modal-backdrop').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
  document.getElementById('modal-body').innerHTML = '';
}

document.getElementById('modal-close').addEventListener('click', closeModal);
document.getElementById('modal-backdrop').addEventListener('click', (e) => {
  if (e.target.id === 'modal-backdrop') closeModal();
});
document.getElementById('menu-toggle').addEventListener('click', () => {
  document.getElementById('sidebar').classList.toggle('open');
});

// --- Navigation & Auth Boot ---
function renderTopbar() {
  const el = document.getElementById('topbar-auth');
  if (state.user) {
    el.innerHTML = `
      <span class="user-pill">
        <span>${escapeHtml(state.user.name)}</span>
        <span class="badge ${state.user.role === 'admin' ? 'badge-warning' : 'badge-info'}">${escapeHtml(state.user.role)}</span>
      </span>
      <button class="btn btn-secondary btn-sm" id="btn-logout">Logout</button>
    `;
    document.getElementById('btn-logout').addEventListener('click', async () => {
      await api('/api/auth/logout', { method: 'POST' });
      state.user = null;
      state.remindersCount = 0;
      showToast('Logged out successfully.', 'success');
      navigate('home');
    });
  } else {
    el.innerHTML = `
      <button class="btn btn-secondary btn-sm" data-nav="login">Login</button>
      <button class="btn btn-primary btn-sm" data-nav="register">Register</button>
    `;
  }
}

function renderSidebar() {
  const nav = document.getElementById('nav-list');
  const items = [
    { section: 'General' },
    { id: 'home', label: 'Welcome / Home', icon: '🏠' },
    { id: 'showroom', label: 'Browse & Book Vehicles', icon: '🛒' },
    { section: 'Vehicle & Fleet Management' },
    { id: 'dashboard', label: 'User Dashboard', icon: '📊' },
    { id: 'vehicles', label: 'Vehicle Management', icon: '🚗' },
    { id: 'drivers', label: 'Driver Management', icon: '🪪' },
    { id: 'documents', label: 'Document Management', icon: '📄' },
    { id: 'insurance', label: 'Insurance Management', icon: '🛡️' },
    { id: 'maintenance', label: 'Maintenance Management', icon: '🔧' },
    { id: 'fuel', label: 'Fuel Expense Management', icon: '⛽' },
    { id: 'reminders', label: 'Reminders & Alerts', icon: '🔔', badge: state.remindersCount },
    { section: 'Booking & Delivery' },
    { id: 'orders', label: 'My Orders & Delivery', icon: '📦' },
  ];

  if (state.user?.role === 'admin') {
    items.push(
      { section: 'Administration' },
      { id: 'admin', label: 'Admin & Delivery Management', icon: '⚙️' }
    );
  } else if (!state.user) {
    items.push(
      { section: 'Account' },
      { id: 'login', label: 'Login', icon: '🔐' },
      { id: 'register', label: 'Register', icon: '📝' }
    );
  }

  nav.innerHTML = items
    .map((item) => {
      if (item.section) return `<div class="nav-section-label">${escapeHtml(item.section)}</div>`;
      const active = state.view === item.id ? 'active' : '';
      const badge = item.badge > 0 ? `<span class="nav-badge">${item.badge}</span>` : '';
      return `<button class="nav-item ${active}" data-nav="${item.id}">
        <span>${item.icon} ${escapeHtml(item.label)}</span>${badge}
      </button>`;
    })
    .join('');
}

document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-nav]');
  if (target) {
    navigate(target.dataset.nav);
    document.getElementById('sidebar').classList.remove('open');
  }
});

async function refreshRemindersBadge() {
  if (!state.user) {
    state.remindersCount = 0;
    return;
  }
  try {
    const data = await api('/api/reminders');
    state.remindersCount = data.reminders.length;
  } catch {
    state.remindersCount = 0;
  }
}

async function navigate(view) {
  const protectedViews = [
    'dashboard',
    'vehicles',
    'drivers',
    'documents',
    'insurance',
    'maintenance',
    'fuel',
    'reminders',
    'orders',
    'admin',
  ];
  if (protectedViews.includes(view) && !state.user) {
    state.pendingView = view;
    showToast('Please log in to open this module.', 'error');
    view = 'login';
  }
  if (view === 'admin' && state.user?.role !== 'admin') {
    showToast('Administrator access required.', 'error');
    view = 'dashboard';
  }

  state.view = view;
  renderTopbar();
  renderSidebar();

  const main = document.getElementById('main-content');
  main.innerHTML = '<div class="card">Loading...</div>';

  try {
    switch (view) {
      case 'home':
        await renderHome(main);
        break;
      case 'login':
        renderLogin(main);
        break;
      case 'register':
        renderRegister(main);
        break;
      case 'dashboard':
        await renderDashboard(main);
        break;
      case 'showroom':
        await renderShowroom(main);
        break;
      case 'orders':
        await renderOrders(main);
        break;
      case 'vehicles':
        await renderVehicles(main);
        break;
      case 'drivers':
        await renderDrivers(main);
        break;
      case 'documents':
        await renderDocuments(main);
        break;
      case 'insurance':
        await renderInsurance(main);
        break;
      case 'maintenance':
        await renderMaintenance(main);
        break;
      case 'fuel':
        await renderFuel(main);
        break;
      case 'reminders':
        await renderReminders(main);
        break;
      case 'admin':
        await renderAdmin(main);
        break;
      default:
        await renderHome(main);
    }
  } catch (err) {
    main.innerHTML = `<div class="card"><p style="color:var(--danger)">${escapeHtml(err.message)}</p></div>`;
  }
}

// --- 1. HOME VIEW ---
async function renderHome(main) {
  const invData = await api('/api/inventory?available=true').catch(() => ({ inventory: [] }));
  const featured = invData.inventory.slice(0, 3);

  main.innerHTML = `
    <section class="hero">
      <div>
        <h1>Online Vehicle Management System</h1>
        <p>Manage your vehicles, drivers, documents, insurance, servicing, fuel expenses, and expiry reminders — plus search, book, and purchase vehicles online with integrated payment &amp; delivery tracking.</p>
        <div class="hero-actions">
          ${
            state.user
              ? `<button class="btn btn-white" data-nav="dashboard">Open My Dashboard</button>
                 <button class="btn btn-secondary" data-nav="showroom">Browse &amp; Book Vehicles</button>`
              : `<button class="btn btn-white" data-nav="login">Login to Account</button>
                 <button class="btn btn-secondary" data-nav="register">Create Free Account</button>
                 <button class="btn btn-secondary" data-nav="showroom">Browse Vehicle Showroom</button>`
          }
        </div>
      </div>
    </section>

    <div class="grid-3">
      <div class="card" style="cursor:pointer" data-nav="vehicles">
        <div class="card-title">🚗 Vehicle Management</div>
        <p class="page-subtitle">Add, view, update, and delete vehicle registration numbers, types, brands, models, and years.</p>
      </div>
      <div class="card" style="cursor:pointer" data-nav="drivers">
        <div class="card-title">🪪 Driver Management</div>
        <p class="page-subtitle">Manage driver profiles, contact numbers, driving licence details, and vehicle assignments.</p>
      </div>
      <div class="card" style="cursor:pointer" data-nav="documents">
        <div class="card-title">📄 Document Management</div>
        <p class="page-subtitle">Upload and store Registration Certificates, Driving Licences, Pollution Certificates, and Insurance docs.</p>
      </div>
      <div class="card" style="cursor:pointer" data-nav="insurance">
        <div class="card-title">🛡️ Insurance Management</div>
        <p class="page-subtitle">Maintain policy numbers, insurance companies, coverage dates, and expiry status.</p>
      </div>
      <div class="card" style="cursor:pointer" data-nav="maintenance">
        <div class="card-title">🔧 Maintenance Management</div>
        <p class="page-subtitle">Track servicing history, service costs, notes, and upcoming next-service dates.</p>
      </div>
      <div class="card" style="cursor:pointer" data-nav="showroom">
        <div class="card-title">🛒 Vehicle Booking &amp; Sales</div>
        <p class="page-subtitle">Search available inventory, select a vehicle, create a booking, pay via Payment Gateway, and track delivery.</p>
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Featured Available Vehicles</span>
        <button class="btn btn-primary btn-sm" data-nav="showroom">View All Vehicles</button>
      </div>
      <div class="grid-3" style="margin-bottom:0">
        ${featured
          .map(
            (v) => `
          <div class="card" style="box-shadow:none;background:var(--surface-alt)">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <span class="badge badge-info">${escapeHtml(v.vehicle_type)}</span>
              <span class="badge badge-success">In Stock (${v.stock_count})</span>
            </div>
            <h4>${escapeHtml(v.brand)} ${escapeHtml(v.model)} (${v.year})</h4>
            <p class="page-subtitle" style="margin:6px 0">${escapeHtml(v.fuel_type)} • ${escapeHtml(v.transmission)} • ${escapeHtml(v.color)}</p>
            <div style="font-size:18px;font-weight:700;color:var(--primary);margin-top:8px">${formatINR(v.price)}</div>
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;
}

// --- 2. LOGIN & REGISTER ---
function renderLogin(main) {
  main.innerHTML = `
    <div class="card auth-card">
      <div class="card-title">🔐 User Login</div>
      <form id="login-form">
        <div class="form-group">
          <label>Username or Email</label>
          <input class="form-control" name="identifier" required placeholder="e.g. pratush or admin" />
        </div>
        <div class="form-group">
          <label>Password</label>
          <input class="form-control" type="password" name="password" required placeholder="Enter password" />
        </div>
        <button class="btn btn-primary" style="width:100%" type="submit">Login</button>
      </form>
      <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);font-size:12px;color:var(--text-muted)">
        <div style="margin-bottom:6px"><strong>Quick Demo Credentials:</strong></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary btn-sm" id="fill-user">Demo User (pratush)</button>
          <button type="button" class="btn btn-secondary btn-sm" id="fill-admin">Demo Admin (admin)</button>
        </div>
        <div style="margin-top:10px">New user? <a href="#" data-nav="register">Register here</a></div>
      </div>
    </div>
  `;

  document.getElementById('fill-user').onclick = () => {
    const f = document.getElementById('login-form');
    f.identifier.value = 'pratush';
    f.password.value = 'user123';
  };
  document.getElementById('fill-admin').onclick = () => {
    const f = document.getElementById('login-form');
    f.identifier.value = 'admin';
    f.password.value = 'admin123';
  };

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: { identifier: fd.get('identifier'), password: fd.get('password') },
      });
      state.user = res.user;
      await refreshRemindersBadge();
      showToast(`Welcome back, ${res.user.name}!`, 'success');
      const nextView = state.pendingView || (res.user.role === 'admin' ? 'admin' : 'dashboard');
      state.pendingView = null;
      navigate(nextView);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

function renderRegister(main) {
  main.innerHTML = `
    <div class="card auth-card">
      <div class="card-title">📝 User Registration</div>
      <form id="register-form">
        <div class="form-group">
          <label>Full Name</label>
          <input class="form-control" name="name" required placeholder="e.g. Pratush Raj" />
        </div>
        <div class="form-group">
          <label>Email Address</label>
          <input class="form-control" type="email" name="email" required placeholder="name@example.com" />
        </div>
        <div class="form-group">
          <label>Phone Number</label>
          <input class="form-control" name="phone" required placeholder="10-digit mobile number" />
        </div>
        <div class="form-group">
          <label>Username</label>
          <input class="form-control" name="username" required placeholder="Choose a username" />
        </div>
        <div class="form-group">
          <label>Password (min 6 characters)</label>
          <input class="form-control" type="password" name="password" required minlength="6" />
        </div>
        <button class="btn btn-primary" style="width:100%" type="submit">Create Account</button>
      </form>
      <div style="margin-top:12px;font-size:12px;color:var(--text-muted)">
        Already registered? <a href="#" data-nav="login">Login here</a>
      </div>
    </div>
  `;

  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api('/api/auth/register', {
        method: 'POST',
        body: Object.fromEntries(fd.entries()),
      });
      showToast(res.message, 'success');
      navigate('login');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// --- 3. USER DASHBOARD ---
async function renderDashboard(main) {
  const [vRes, iRes, fRes, rRes, bRes] = await Promise.all([
    api('/api/vehicles'),
    api('/api/insurance'),
    api('/api/fuel'),
    api('/api/reminders'),
    api('/api/bookings'),
  ]);
  state.remindersCount = rRes.reminders.length;
  renderSidebar();

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">User Dashboard</h2>
        <p class="page-subtitle">Overview of your vehicles, expenses, reminders, and vehicle bookings.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary" data-nav="vehicles">+ Manage Vehicles</button>
        <button class="btn btn-secondary" data-nav="showroom">Book a New Vehicle</button>
      </div>
    </div>

    <div class="grid-4">
      <div class="card stat-card">
        <span class="stat-label">My Vehicles</span>
        <span class="stat-value">${vRes.vehicles.length}</span>
      </div>
      <div class="card stat-card">
        <span class="stat-label">Insurance Policies</span>
        <span class="stat-value">${iRes.insurances.length}</span>
      </div>
      <div class="card stat-card">
        <span class="stat-label">Total Fuel Spend</span>
        <span class="stat-value">${formatINR(fRes.summary.totalCost)}</span>
      </div>
      <div class="card stat-card">
        <span class="stat-label">Active Reminders</span>
        <span class="stat-value" style="color:${rRes.reminders.length ? 'var(--danger)' : 'var(--success)'}">${rRes.reminders.length}</span>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <span>🔔 Upcoming &amp; Expired Reminders</span>
          <button class="btn btn-secondary btn-sm" data-nav="reminders">View All</button>
        </div>
        ${
          rRes.reminders.length === 0
            ? '<div class="empty-state">All documents, insurance, and services are up to date!</div>'
            : rRes.reminders
                .slice(0, 5)
                .map(
                  (r) => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border)">
                <div>
                  <div style="font-weight:600;font-size:13px">${escapeHtml(r.title)}</div>
                  <div class="page-subtitle">${escapeHtml(r.detail)} • Due ${escapeHtml(r.due_date)}</div>
                </div>
                <span class="badge ${r.severity === 'expired' ? 'badge-danger' : 'badge-warning'}">
                  ${r.days_remaining < 0 ? `${Math.abs(r.days_remaining)}d overdue` : `${r.days_remaining}d left`}
                </span>
              </div>`
                )
                .join('')
        }
      </div>

      <div class="card">
        <div class="card-title">
          <span>📦 Recent Vehicle Bookings</span>
          <button class="btn btn-secondary btn-sm" data-nav="orders">My Orders</button>
        </div>
        ${
          bRes.bookings.length === 0
            ? '<div class="empty-state">No vehicle bookings yet. Visit the Showroom to book!</div>'
            : bRes.bookings
                .slice(0, 4)
                .map(
                  (b) => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border)">
                <div>
                  <div style="font-weight:600;font-size:13px">${escapeHtml(b.brand)} ${escapeHtml(b.model)} (${escapeHtml(b.order_code)})</div>
                  <div class="page-subtitle">${formatINR(b.total_amount)} • Delivery: ${escapeHtml(b.delivery_status || 'Pending')}</div>
                </div>
                <span class="badge ${b.status === 'Confirmed' ? 'badge-success' : 'badge-warning'}">${escapeHtml(b.status)}</span>
              </div>`
                )
                .join('')
        }
      </div>
    </div>
  `;
}

// --- 4. SHOWROOM & BOOKING FLOW (DFD 0.2 -> 0.3.1 -> 0.3.2 -> 0.3.3 & 0.4) ---
async function renderShowroom(main) {
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Browse &amp; Book Vehicles</h2>
        <p class="page-subtitle">Search available vehicles in inventory, select, create a booking, and confirm via Payment Gateway.</p>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <form id="inv-search-form" class="form-grid" style="align-items:end">
        <div class="form-group" style="margin:0">
          <label>Search Brand / Model</label>
          <input class="form-control" name="q" placeholder="e.g. Creta, Yamaha, Tata..." />
        </div>
        <div class="form-group" style="margin:0">
          <label>Vehicle Type</label>
          <select class="form-control" name="type">
            <option value="">All Types</option>
            <option value="Car">Car</option>
            <option value="Two-wheeler">Two-wheeler</option>
            <option value="Bus">Bus</option>
            <option value="Truck">Truck</option>
            <option value="Other">Other</option>
          </select>
        </div>
        <div class="form-group" style="margin:0">
          <label>Availability</label>
          <select class="form-control" name="available">
            <option value="false">Show All</option>
            <option value="true">Available Only</option>
          </select>
        </div>
        <button class="btn btn-primary" type="submit">Search Vehicles</button>
      </form>
    </div>

    <div id="inventory-grid" class="grid-3"></div>
  `;

  async function loadInventory() {
    const f = document.getElementById('inv-search-form');
    const params = new URLSearchParams({
      q: f.q.value.trim(),
      type: f.type.value,
      available: f.available.value,
    });
    const res = await api(`/api/inventory?${params.toString()}`);
    const grid = document.getElementById('inventory-grid');
    if (!res.inventory.length) {
      grid.innerHTML = '<div class="card empty-state" style="grid-column:1/-1">No matching vehicles found.</div>';
      return;
    }
    grid.innerHTML = res.inventory
      .map(
        (v) => `
      <div class="card" style="display:flex;flex-direction:column;justify-content:space-between">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <span class="badge badge-info">${escapeHtml(v.vehicle_type)}</span>
            <span class="badge ${v.stock_count > 0 ? 'badge-success' : 'badge-danger'}">
              ${v.stock_count > 0 ? `Available (${v.stock_count})` : 'Out of Stock'}
            </span>
          </div>
          <h3 style="font-size:17px">${escapeHtml(v.brand)} ${escapeHtml(v.model)}</h3>
          <p class="page-subtitle" style="margin:4px 0 8px">${v.year} • ${escapeHtml(v.color)} • ${escapeHtml(v.fuel_type)} • ${escapeHtml(v.transmission)}</p>
          <p style="font-size:13px;color:var(--text-muted);margin-bottom:12px">${escapeHtml(v.description || '')}</p>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid var(--border)">
          <strong style="font-size:18px;color:var(--primary)">${formatINR(v.price)}</strong>
          <button class="btn btn-primary btn-sm book-btn" data-id="${v.id}" ${v.stock_count <= 0 ? 'disabled' : ''}>
            ${v.stock_count > 0 ? 'Select &amp; Book' : 'Sold Out'}
          </button>
        </div>
      </div>`
      )
      .join('');

    grid.querySelectorAll('.book-btn').forEach((btn) => {
      btn.addEventListener('click', () => startBookingFlow(Number(btn.dataset.id)));
    });
  }

  document.getElementById('inv-search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loadInventory();
  });

  await loadInventory();
}

async function startBookingFlow(inventoryVehicleId) {
  if (!state.user) {
    showToast('Please log in to book or purchase a vehicle.', 'error');
    return navigate('login');
  }

  try {
    // DFD 0.3.1: Select Vehicle
    const step1 = await api('/api/bookings/select', {
      method: 'POST',
      body: { inventory_vehicle_id: inventoryVehicleId },
    });
    const booking = step1.booking;
    const v = step1.vehicle;
    const today = new Date().toISOString().slice(0, 10);

    openModal(
      `Book Vehicle — ${v.brand} ${v.model}`,
      `
      <div class="stepper">
        <div class="step-pill done">1. Selected ✓</div>
        <div class="step-pill active" id="pill-s2">2. Create Booking</div>
        <div class="step-pill" id="pill-s3">3. Confirm &amp; Pay</div>
      </div>
      <div id="booking-step-container">
        <p style="font-size:13px;margin-bottom:12px">
          Order Code: <strong>${escapeHtml(booking.order_code)}</strong> • Amount: <strong>${formatINR(booking.total_amount)}</strong>
        </p>
        <form id="create-booking-form">
          <div class="form-group">
            <label>Preferred Booking / Delivery Date</label>
            <input class="form-control" type="date" name="booking_date" value="${today}" required />
          </div>
          <div class="form-group">
            <label>Delivery Address</label>
            <textarea class="form-control" name="delivery_address" rows="2" required placeholder="Enter full delivery address"></textarea>
          </div>
          <button class="btn btn-primary" type="submit">Create Booking &amp; Proceed to Payment</button>
        </form>
      </div>
      `
    );

    document.getElementById('create-booking-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        // DFD 0.3.2: Create Booking
        await api(`/api/bookings/${booking.id}/create`, {
          method: 'PUT',
          body: {
            booking_date: fd.get('booking_date'),
            delivery_address: fd.get('delivery_address'),
          },
        });
        document.getElementById('pill-s2').className = 'step-pill done';
        document.getElementById('pill-s2').textContent = '2. Booking Created ✓';
        document.getElementById('pill-s3').className = 'step-pill active';

        // Payment Gateway
        document.getElementById('booking-step-container').innerHTML = `
          <div style="background:var(--surface-alt);border:1px solid var(--border);border-radius:8px;padding:12px;margin-bottom:14px">
            <div style="font-size:12px;color:var(--text-muted)">PAYMENT GATEWAY</div>
            <div style="font-size:20px;font-weight:700;margin-top:4px">${formatINR(booking.total_amount)}</div>
            <div style="font-size:12px">Order: ${escapeHtml(booking.order_code)}</div>
          </div>
          <form id="payment-form">
            <div class="form-group">
              <label>Payment Method</label>
              <select class="form-control" name="payment_method">
                <option value="UPI">UPI (GPay / PhonePe / Paytm)</option>
                <option value="Credit/Debit Card">Credit / Debit Card</option>
                <option value="NetBanking">NetBanking</option>
              </select>
            </div>
            <div class="form-group">
              <label>Gateway Simulation</label>
              <select class="form-control" name="simulate_result">
                <option value="Approved">Approve Payment (Success)</option>
                <option value="Declined">Simulate Declined Payment</option>
              </select>
            </div>
            <button class="btn btn-success" type="submit" style="width:100%">Pay &amp; Confirm Order</button>
          </form>
        `;

        document.getElementById('payment-form').addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const pfd = new FormData(ev.target);
          try {
            const payRes = await api(`/api/bookings/${booking.id}/pay`, {
              method: 'POST',
              body: {
                payment_method: pfd.get('payment_method'),
                simulate_result: pfd.get('simulate_result'),
              },
            });
            showToast(payRes.message, 'success');
            closeModal();
            navigate('orders');
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// --- 5. MY ORDERS & DELIVERY ---
async function renderOrders(main) {
  const res = await api('/api/bookings');
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">My Orders &amp; Delivery Status</h2>
        <p class="page-subtitle">Track your vehicle bookings, payment confirmations, and delivery progress.</p>
      </div>
      <button class="btn btn-primary" data-nav="showroom">+ Book Another Vehicle</button>
    </div>
    <div class="card table-wrap">
      ${
        res.bookings.length === 0
          ? '<div class="empty-state">No orders found.</div>'
          : `<table>
            <thead>
              <tr>
                <th>Order Code</th>
                <th>Vehicle</th>
                <th>Booking Date</th>
                <th>Amount</th>
                <th>Order Status</th>
                <th>Payment</th>
                <th>Delivery Status</th>
              </tr>
            </thead>
            <tbody>
              ${res.bookings
                .map(
                  (b) => `
                <tr>
                  <td><strong>${escapeHtml(b.order_code)}</strong></td>
                  <td>${escapeHtml(b.brand)} ${escapeHtml(b.model)} (${b.year})</td>
                  <td>${escapeHtml(b.booking_date)}</td>
                  <td>${formatINR(b.total_amount)}</td>
                  <td><span class="badge ${b.status === 'Confirmed' ? 'badge-success' : 'badge-warning'}">${escapeHtml(b.status)}</span></td>
                  <td>${b.transaction_id ? `${escapeHtml(b.payment_method)} (${escapeHtml(b.transaction_id)})` : '<span class="badge badge-neutral">Unpaid</span>'}</td>
                  <td>
                    ${
                      b.delivery_status
                        ? `<span class="badge ${b.delivery_status === 'Delivered' ? 'badge-success' : 'badge-info'}">${escapeHtml(b.delivery_status)}</span>
                           ${b.assigned_driver ? `<div class="page-subtitle">Driver: ${escapeHtml(b.assigned_driver)}</div>` : ''}`
                        : '<span class="page-subtitle">—</span>'
                    }
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>`
      }
    </div>
  `;
}

// --- 6. MY VEHICLES (SRS 3.2.3) ---
async function renderVehicles(main) {
  const res = await api('/api/vehicles');
  state.vehicles = res.vehicles;

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Vehicle Management</h2>
        <p class="page-subtitle">Add, view, update, and delete your registered vehicle records.</p>
      </div>
      <button class="btn btn-primary" id="btn-add-vehicle">+ Add Vehicle</button>
    </div>

    <div class="card table-wrap">
      ${
        res.vehicles.length === 0
          ? '<div class="empty-state">No vehicles added yet. Click "+ Add Vehicle" to register one.</div>'
          : `<table>
            <thead>
              <tr>
                <th>Reg. Number</th>
                <th>Type</th>
                <th>Brand</th>
                <th>Model</th>
                <th>Year</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${res.vehicles
                .map(
                  (v) => `
                <tr>
                  <td><strong>${escapeHtml(v.vehicle_number)}</strong></td>
                  <td><span class="badge badge-info">${escapeHtml(v.vehicle_type)}</span></td>
                  <td>${escapeHtml(v.brand)}</td>
                  <td>${escapeHtml(v.model)}</td>
                  <td>${v.manufacturing_year}</td>
                  <td>
                    <button class="btn btn-secondary btn-sm edit-v" data-id="${v.id}">Edit</button>
                    <button class="btn btn-danger btn-sm del-v" data-id="${v.id}">Delete</button>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>`
      }
    </div>
  `;

  function openVehicleModal(v = null) {
    openModal(
      v ? 'Edit Vehicle' : 'Add Vehicle',
      `<form id="vehicle-form">
        <div class="form-group">
          <label>Vehicle Registration Number</label>
          <input class="form-control" name="vehicle_number" required value="${escapeHtml(v?.vehicle_number || '')}" placeholder="e.g. WB-02-AB-1234" />
        </div>
        <div class="form-group">
          <label>Vehicle Type</label>
          <select class="form-control" name="vehicle_type" required>
            ${['Two-wheeler', 'Car', 'Bus', 'Truck', 'Other']
              .map((t) => `<option value="${t}" ${v?.vehicle_type === t ? 'selected' : ''}>${t}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Brand</label>
            <input class="form-control" name="brand" required value="${escapeHtml(v?.brand || '')}" placeholder="e.g. Tata" />
          </div>
          <div class="form-group">
            <label>Model</label>
            <input class="form-control" name="model" required value="${escapeHtml(v?.model || '')}" placeholder="e.g. Nexon" />
          </div>
        </div>
        <div class="form-group">
          <label>Manufacturing Year</label>
          <input class="form-control" type="number" name="manufacturing_year" min="1950" max="2030" required value="${v?.manufacturing_year || 2025}" />
        </div>
        <button class="btn btn-primary" type="submit">${v ? 'Update Vehicle' : 'Save Vehicle'}</button>
      </form>`
    );

    document.getElementById('vehicle-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target).entries());
      try {
        if (v) {
          await api(`/api/vehicles/${v.id}`, { method: 'PUT', body });
          showToast('Vehicle updated successfully.', 'success');
        } else {
          await api('/api/vehicles', { method: 'POST', body });
          showToast('Vehicle details saved successfully.', 'success');
        }
        closeModal();
        renderVehicles(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  document.getElementById('btn-add-vehicle').addEventListener('click', () => openVehicleModal());
  main.querySelectorAll('.edit-v').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = res.vehicles.find((x) => x.id === Number(btn.dataset.id));
      openVehicleModal(v);
    });
  });
  main.querySelectorAll('.del-v').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this vehicle and its linked records?')) return;
      try {
        await api(`/api/vehicles/${btn.dataset.id}`, { method: 'DELETE' });
        showToast('Vehicle deleted.', 'success');
        renderVehicles(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// --- 7. DRIVERS (SRS 3.2.4) ---
async function renderDrivers(main) {
  const [dRes, vRes] = await Promise.all([api('/api/drivers'), api('/api/vehicles')]);

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Driver Management</h2>
        <p class="page-subtitle">Manage driver details, assigned vehicles, and driving licence expiry.</p>
      </div>
      <button class="btn btn-primary" id="btn-add-driver">+ Add Driver</button>
    </div>

    <div class="card table-wrap">
      ${
        dRes.drivers.length === 0
          ? '<div class="empty-state">No drivers added yet.</div>'
          : `<table>
            <thead>
              <tr>
                <th>Driver Name</th>
                <th>Contact</th>
                <th>Licence Number</th>
                <th>Licence Expiry</th>
                <th>Assigned Vehicle</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${dRes.drivers
                .map(
                  (d) => `
                <tr>
                  <td><strong>${escapeHtml(d.name)}</strong></td>
                  <td>${escapeHtml(d.contact_number)}</td>
                  <td>${escapeHtml(d.licence_number)}</td>
                  <td>${escapeHtml(d.licence_expiry)}</td>
                  <td>${d.vehicle_number ? `<span class="badge badge-info">${escapeHtml(d.vehicle_number)}</span>` : 'Unassigned'}</td>
                  <td>
                    <button class="btn btn-danger btn-sm del-drv" data-id="${d.id}">Delete</button>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>`
      }
    </div>
  `;

  document.getElementById('btn-add-driver').addEventListener('click', () => {
    openModal(
      'Add Driver',
      `<form id="driver-form">
        <div class="form-group">
          <label>Driver Name</label>
          <input class="form-control" name="name" required />
        </div>
        <div class="form-group">
          <label>Contact Number</label>
          <input class="form-control" name="contact_number" required />
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Driving Licence Number</label>
            <input class="form-control" name="licence_number" required />
          </div>
          <div class="form-group">
            <label>Licence Expiry Date</label>
            <input class="form-control" type="date" name="licence_expiry" required />
          </div>
        </div>
        <div class="form-group">
          <label>Assign Vehicle (Optional)</label>
          <select class="form-control" name="vehicle_id">
            <option value="">None</option>
            ${vRes.vehicles.map((v) => `<option value="${v.id}">${escapeHtml(v.vehicle_number)} (${escapeHtml(v.brand)} ${escapeHtml(v.model)})</option>`).join('')}
          </select>
        </div>
        <button class="btn btn-primary" type="submit">Save Driver</button>
      </form>`
    );

    document.getElementById('driver-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/drivers', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
        showToast('Driver added successfully.', 'success');
        closeModal();
        await refreshRemindersBadge();
        renderDrivers(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  main.querySelectorAll('.del-drv').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/drivers/${btn.dataset.id}`, { method: 'DELETE' });
      showToast('Driver removed.', 'success');
      renderDrivers(main);
    });
  });
}

// --- 8. DOCUMENTS (SRS 3.2.5) ---
async function renderDocuments(main) {
  const [docRes, vRes] = await Promise.all([api('/api/documents'), api('/api/vehicles')]);

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Vehicle Document Management</h2>
        <p class="page-subtitle">Upload and store Registration Certificates, Driving Licences, Pollution Certificates, and Insurance documents.</p>
      </div>
      <button class="btn btn-primary" id="btn-add-doc">+ Upload Document</button>
    </div>

    <div class="card table-wrap">
      ${
        docRes.documents.length === 0
          ? '<div class="empty-state">No documents uploaded yet.</div>'
          : `<table>
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Document Type</th>
                <th>Document #</th>
                <th>Expiry Date</th>
                <th>File</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${docRes.documents
                .map(
                  (d) => `
                <tr>
                  <td><strong>${escapeHtml(d.vehicle_number)}</strong></td>
                  <td><span class="badge badge-info">${escapeHtml(d.doc_type)}</span></td>
                  <td>${escapeHtml(d.doc_number)}</td>
                  <td>${escapeHtml(d.expiry_date || 'N/A')}</td>
                  <td><a href="${escapeHtml(d.data_url || `/api/documents/${d.id}/file`)}" target="_blank">${escapeHtml(d.file_name)}</a></td>
                  <td><button class="btn btn-danger btn-sm del-doc" data-id="${d.id}">Delete</button></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>`
      }
    </div>
  `;

  document.getElementById('btn-add-doc').addEventListener('click', () => {
    if (!vRes.vehicles.length) {
      return showToast('Please add a vehicle first before uploading documents.', 'error');
    }
    openModal(
      'Upload Vehicle Document',
      `<form id="doc-form">
        <div class="form-group">
          <label>Vehicle</label>
          <select class="form-control" name="vehicle_id" required>
            ${vRes.vehicles.map((v) => `<option value="${v.id}">${escapeHtml(v.vehicle_number)} (${escapeHtml(v.brand)} ${escapeHtml(v.model)})</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Document Type</label>
          <select class="form-control" name="doc_type" required>
            <option value="Registration Certificate">Registration Certificate</option>
            <option value="Driving Licence">Driving Licence</option>
            <option value="Pollution Certificate">Pollution Certificate</option>
            <option value="Insurance Document">Insurance Document</option>
          </select>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Document Number</label>
            <input class="form-control" name="doc_number" required />
          </div>
          <div class="form-group">
            <label>Expiry Date (Optional)</label>
            <input class="form-control" type="date" name="expiry_date" />
          </div>
        </div>
        <div class="form-group">
          <label>Document File (PDF, PNG, JPG, WEBP)</label>
          <input class="form-control" type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.webp" required />
        </div>
        <button class="btn btn-primary" type="submit">Upload Document</button>
      </form>`
    );

    document.getElementById('doc-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/documents', { method: 'POST', body: fd });
        showToast('Document uploaded and stored.', 'success');
        closeModal();
        await refreshRemindersBadge();
        renderDocuments(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  main.querySelectorAll('.del-doc').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/documents/${btn.dataset.id}`, { method: 'DELETE' });
      showToast('Document deleted.', 'success');
      renderDocuments(main);
    });
  });
}

// --- 9. INSURANCE (SRS 3.2.6) ---
async function renderInsurance(main) {
  const [iRes, vRes] = await Promise.all([api('/api/insurance'), api('/api/vehicles')]);

  function statusBadge(expiry) {
    const days = Math.round((new Date(expiry + 'T00:00:00') - new Date().setHours(0, 0, 0, 0)) / 86400000);
    if (days < 0) return '<span class="badge badge-danger">Expired</span>';
    if (days <= 30) return `<span class="badge badge-warning">Expiring in ${days}d</span>`;
    return '<span class="badge badge-success">Active</span>';
  }

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Insurance Management</h2>
        <p class="page-subtitle">Maintain vehicle insurance policies and monitor expiry dates.</p>
      </div>
      <button class="btn btn-primary" id="btn-add-ins">+ Add Insurance Policy</button>
    </div>

    <div class="card table-wrap">
      ${
        iRes.insurances.length === 0
          ? '<div class="empty-state">No insurance policies recorded.</div>'
          : `<table>
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Insurance Company</th>
                <th>Policy Number</th>
                <th>Start Date</th>
                <th>Expiry Date</th>
                <th>Premium</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${iRes.insurances
                .map(
                  (i) => `
                <tr>
                  <td><strong>${escapeHtml(i.vehicle_number)}</strong></td>
                  <td>${escapeHtml(i.company)}</td>
                  <td>${escapeHtml(i.policy_number)}</td>
                  <td>${escapeHtml(i.start_date)}</td>
                  <td>${escapeHtml(i.expiry_date)}</td>
                  <td>${formatINR(i.premium_amount)}</td>
                  <td>${statusBadge(i.expiry_date)}</td>
                  <td><button class="btn btn-danger btn-sm del-ins" data-id="${i.id}">Delete</button></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>`
      }
    </div>
  `;

  document.getElementById('btn-add-ins').addEventListener('click', () => {
    if (!vRes.vehicles.length) return showToast('Please add a vehicle first.', 'error');
    openModal(
      'Add Insurance Policy',
      `<form id="ins-form">
        <div class="form-group">
          <label>Vehicle</label>
          <select class="form-control" name="vehicle_id" required>
            ${vRes.vehicles.map((v) => `<option value="${v.id}">${escapeHtml(v.vehicle_number)}</option>`).join('')}
          </select>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Insurance Company</label>
            <input class="form-control" name="company" required placeholder="e.g. ICICI Lombard" />
          </div>
          <div class="form-group">
            <label>Policy Number</label>
            <input class="form-control" name="policy_number" required />
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Start Date</label>
            <input class="form-control" type="date" name="start_date" required />
          </div>
          <div class="form-group">
            <label>Expiry Date</label>
            <input class="form-control" type="date" name="expiry_date" required />
          </div>
        </div>
        <div class="form-group">
          <label>Premium Amount (₹)</label>
          <input class="form-control" type="number" name="premium_amount" min="0" value="0" />
        </div>
        <button class="btn btn-primary" type="submit">Save Policy</button>
      </form>`
    );

    document.getElementById('ins-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/insurance', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
        showToast('Insurance policy saved.', 'success');
        closeModal();
        await refreshRemindersBadge();
        renderInsurance(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  main.querySelectorAll('.del-ins').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/insurance/${btn.dataset.id}`, { method: 'DELETE' });
      showToast('Insurance policy deleted.', 'success');
      renderInsurance(main);
    });
  });
}

// --- 10. MAINTENANCE (SRS 3.2.7) ---
async function renderMaintenance(main) {
  const [mRes, vRes] = await Promise.all([api('/api/maintenance'), api('/api/vehicles')]);

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Maintenance &amp; Servicing History</h2>
        <p class="page-subtitle">Log servicing records, costs, and upcoming service dates.</p>
      </div>
      <button class="btn btn-primary" id="btn-add-maint">+ Add Service Record</button>
    </div>

    <div class="card table-wrap">
      ${
        mRes.maintenance.length === 0
          ? '<div class="empty-state">No maintenance records found.</div>'
          : `<table>
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Service Date</th>
                <th>Service Type</th>
                <th>Cost</th>
                <th>Next Service</th>
                <th>Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${mRes.maintenance
                .map(
                  (m) => `
                <tr>
                  <td><strong>${escapeHtml(m.vehicle_number)}</strong></td>
                  <td>${escapeHtml(m.service_date)}</td>
                  <td>${escapeHtml(m.service_type)}</td>
                  <td>${formatINR(m.service_cost)}</td>
                  <td>${escapeHtml(m.next_service_date || 'N/A')}</td>
                  <td>${escapeHtml(m.notes || '—')}</td>
                  <td><button class="btn btn-danger btn-sm del-maint" data-id="${m.id}">Delete</button></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>`
      }
    </div>
  `;

  document.getElementById('btn-add-maint').addEventListener('click', () => {
    if (!vRes.vehicles.length) return showToast('Please add a vehicle first.', 'error');
    openModal(
      'Add Maintenance Record',
      `<form id="maint-form">
        <div class="form-group">
          <label>Vehicle</label>
          <select class="form-control" name="vehicle_id" required>
            ${vRes.vehicles.map((v) => `<option value="${v.id}">${escapeHtml(v.vehicle_number)}</option>`).join('')}
          </select>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Service Date</label>
            <input class="form-control" type="date" name="service_date" required />
          </div>
          <div class="form-group">
            <label>Next Service Date</label>
            <input class="form-control" type="date" name="next_service_date" />
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Service Type</label>
            <input class="form-control" name="service_type" required placeholder="e.g. General Service" />
          </div>
          <div class="form-group">
            <label>Service Cost (₹)</label>
            <input class="form-control" type="number" name="service_cost" min="0" required />
          </div>
        </div>
        <div class="form-group">
          <label>Notes</label>
          <input class="form-control" name="notes" placeholder="Optional details" />
        </div>
        <button class="btn btn-primary" type="submit">Save Service Record</button>
      </form>`
    );

    document.getElementById('maint-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/maintenance', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
        showToast('Maintenance record added.', 'success');
        closeModal();
        await refreshRemindersBadge();
        renderMaintenance(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  main.querySelectorAll('.del-maint').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/maintenance/${btn.dataset.id}`, { method: 'DELETE' });
      showToast('Maintenance record deleted.', 'success');
      renderMaintenance(main);
    });
  });
}

// --- 11. FUEL EXPENSES (SRS 3.2.8) ---
async function renderFuel(main) {
  const [fRes, vRes] = await Promise.all([api('/api/fuel'), api('/api/vehicles')]);

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Fuel Expense Tracking</h2>
        <p class="page-subtitle">Record fuel refills and monitor total fuel expenses.</p>
      </div>
      <button class="btn btn-primary" id="btn-add-fuel">+ Record Fuel Expense</button>
    </div>

    <div class="grid-2">
      <div class="card stat-card">
        <span class="stat-label">Total Fuel Expenses</span>
        <span class="stat-value">${formatINR(fRes.summary.totalCost)}</span>
      </div>
      <div class="card stat-card">
        <span class="stat-label">Total Fuel Quantity</span>
        <span class="stat-value">${fRes.summary.totalLitres.toFixed(2)} L</span>
      </div>
    </div>

    <div class="card table-wrap">
      ${
        fRes.fuel.length === 0
          ? '<div class="empty-state">No fuel expenses recorded yet.</div>'
          : `<table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Vehicle</th>
                <th>Quantity (L)</th>
                <th>Cost</th>
                <th>Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${fRes.fuel
                .map(
                  (f) => `
                <tr>
                  <td>${escapeHtml(f.date)}</td>
                  <td><strong>${escapeHtml(f.vehicle_number)}</strong></td>
                  <td>${Number(f.fuel_quantity).toFixed(2)} L</td>
                  <td>${formatINR(f.fuel_cost)}</td>
                  <td>${escapeHtml(f.notes || '—')}</td>
                  <td><button class="btn btn-danger btn-sm del-fuel" data-id="${f.id}">Delete</button></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>`
      }
    </div>
  `;

  document.getElementById('btn-add-fuel').addEventListener('click', () => {
    if (!vRes.vehicles.length) return showToast('Please add a vehicle first.', 'error');
    openModal(
      'Record Fuel Expense',
      `<form id="fuel-form">
        <div class="form-group">
          <label>Vehicle</label>
          <select class="form-control" name="vehicle_id" required>
            ${vRes.vehicles.map((v) => `<option value="${v.id}">${escapeHtml(v.vehicle_number)}</option>`).join('')}
          </select>
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label>Fuel Quantity (Litres)</label>
            <input class="form-control" type="number" step="0.01" min="0.1" name="fuel_quantity" required />
          </div>
          <div class="form-group">
            <label>Fuel Cost (₹)</label>
            <input class="form-control" type="number" step="0.01" min="1" name="fuel_cost" required />
          </div>
        </div>
        <div class="form-group">
          <label>Date</label>
          <input class="form-control" type="date" name="date" value="${new Date().toISOString().slice(0, 10)}" required />
        </div>
        <div class="form-group">
          <label>Notes</label>
          <input class="form-control" name="notes" placeholder="e.g. Highway refill" />
        </div>
        <button class="btn btn-primary" type="submit">Save Fuel Expense</button>
      </form>`
    );

    document.getElementById('fuel-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/fuel', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
        showToast('Fuel expense recorded.', 'success');
        closeModal();
        renderFuel(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  main.querySelectorAll('.del-fuel').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/fuel/${btn.dataset.id}`, { method: 'DELETE' });
      showToast('Fuel expense deleted.', 'success');
      renderFuel(main);
    });
  });
}

// --- 12. REMINDERS (SRS 3.2.9) ---
async function renderReminders(main) {
  const res = await api('/api/reminders');
  state.remindersCount = res.reminders.length;
  renderSidebar();

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Reminders &amp; Notifications</h2>
        <p class="page-subtitle">Automatic alerts for insurance renewal, document expiry, driver licences, and upcoming vehicle servicing (within 30 days).</p>
      </div>
    </div>

    <div class="card">
      ${
        res.reminders.length === 0
          ? '<div class="empty-state">No upcoming or overdue reminders! Everything is current.</div>'
          : res.reminders
              .map(
                (r) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:12px;border-bottom:1px solid var(--border)">
              <div>
                <span class="badge badge-info" style="margin-right:6px">${escapeHtml(r.category)}</span>
                <strong>${escapeHtml(r.title)}</strong>
                <div class="page-subtitle" style="margin-top:4px">${escapeHtml(r.detail)} • Due Date: ${escapeHtml(r.due_date)}</div>
              </div>
              <span class="badge ${r.severity === 'expired' ? 'badge-danger' : 'badge-warning'}">
                ${r.days_remaining < 0 ? `Expired ${Math.abs(r.days_remaining)}d ago` : `Due in ${r.days_remaining}d`}
              </span>
            </div>`
              )
              .join('')
      }
    </div>
  `;
}

// --- 13. ADMIN DASHBOARD (SRS 3.2.10 & DFD 0.5) ---
async function renderAdmin(main) {
  const [ov, invRes] = await Promise.all([api('/api/admin/overview'), api('/api/inventory')]);

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h2 class="page-title">Admin Dashboard</h2>
        <p class="page-subtitle">Manage users, monitor vehicle records, manage sales inventory, and update deliveries.</p>
      </div>
      <button class="btn btn-primary" id="btn-add-inv">+ Add Inventory Vehicle</button>
    </div>

    <div class="grid-4">
      <div class="card stat-card"><span class="stat-label">Registered Users</span><span class="stat-value">${ov.stats.totalUsers}</span></div>
      <div class="card stat-card"><span class="stat-label">User Vehicles</span><span class="stat-value">${ov.stats.totalVehicles}</span></div>
      <div class="card stat-card"><span class="stat-label">Total Bookings</span><span class="stat-value">${ov.stats.totalOrders}</span></div>
      <div class="card stat-card"><span class="stat-label">Confirmed Sales</span><span class="stat-value">${formatINR(ov.stats.totalSales)}</span></div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="card-title">🚚 Vehicle Orders &amp; Delivery Management</div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Vehicle</th>
              <th>Amount</th>
              <th>Order Status</th>
              <th>Delivery Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${ov.orders
              .map(
                (o) => `
              <tr>
                <td><strong>${escapeHtml(o.order_code)}</strong></td>
                <td>${escapeHtml(o.customer_name)}</td>
                <td>${escapeHtml(o.brand)} ${escapeHtml(o.model)}</td>
                <td>${formatINR(o.total_amount)}</td>
                <td><span class="badge ${o.status === 'Confirmed' ? 'badge-success' : 'badge-warning'}">${escapeHtml(o.status)}</span></td>
                <td><span class="badge badge-info">${escapeHtml(o.delivery_status || 'N/A')}</span></td>
                <td>
                  ${
                    o.status === 'Confirmed'
                      ? `<button class="btn btn-secondary btn-sm upd-deliv" data-id="${o.id}" data-status="${escapeHtml(o.delivery_status || 'Processing')}" data-driver="${escapeHtml(o.assigned_driver || '')}">Update Delivery</button>`
                      : '—'
                  }
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">👥 User Management</div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${ov.users
                .map(
                  (u) => `
                <tr>
                  <td>${escapeHtml(u.name)}</td>
                  <td>${escapeHtml(u.username)}</td>
                  <td>${escapeHtml(u.role)}</td>
                  <td><span class="badge ${u.status === 'active' ? 'badge-success' : 'badge-danger'}">${escapeHtml(u.status)}</span></td>
                  <td>
                    ${
                      u.id !== state.user.id
                        ? `<button class="btn btn-secondary btn-sm toggle-usr" data-id="${u.id}" data-next="${u.status === 'active' ? 'disabled' : 'active'}">
                            ${u.status === 'active' ? 'Disable' : 'Enable'}
                           </button>`
                        : 'Current'
                    }
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-title">🚗 Inventory Vehicles</div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Vehicle</th><th>Price</th><th>Stock</th><th>Action</th></tr></thead>
            <tbody>
              ${invRes.inventory
                .map(
                  (iv) => `
                <tr>
                  <td>${escapeHtml(iv.brand)} ${escapeHtml(iv.model)} (${iv.year})</td>
                  <td>${formatINR(iv.price)}</td>
                  <td>${iv.stock_count}</td>
                  <td><button class="btn btn-danger btn-sm del-inv" data-id="${iv.id}">Remove</button></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  main.querySelectorAll('.toggle-usr').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api(`/api/admin/users/${btn.dataset.id}`, {
          method: 'PATCH',
          body: { status: btn.dataset.next },
        });
        showToast('User status updated.', 'success');
        renderAdmin(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  main.querySelectorAll('.upd-deliv').forEach((btn) => {
    btn.addEventListener('click', () => {
      openModal(
        'Update Vehicle Delivery',
        `<form id="deliv-form">
          <div class="form-group">
            <label>Delivery Status</label>
            <select class="form-control" name="delivery_status">
              ${['Processing', 'Dispatched', 'Delivered']
                .map((s) => `<option value="${s}" ${btn.dataset.status === s ? 'selected' : ''}>${s}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Assigned Driver</label>
            <input class="form-control" name="assigned_driver" value="${escapeHtml(btn.dataset.driver)}" placeholder="e.g. Suresh Verma" />
          </div>
          <div class="form-group">
            <label>Notes</label>
            <input class="form-control" name="notes" placeholder="Delivery hub / tracking info" />
          </div>
          <button class="btn btn-primary" type="submit">Save Delivery Update</button>
        </form>`
      );

      document.getElementById('deliv-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api(`/api/admin/deliveries/${btn.dataset.id}`, {
            method: 'PATCH',
            body: Object.fromEntries(new FormData(e.target).entries()),
          });
          showToast('Delivery status updated.', 'success');
          closeModal();
          renderAdmin(main);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  });

  document.getElementById('btn-add-inv').addEventListener('click', () => {
    openModal(
      'Add Vehicle to Sales Inventory',
      `<form id="inv-add-form">
        <div class="form-grid">
          <div class="form-group">
            <label>Type</label>
            <select class="form-control" name="vehicle_type">
              <option value="Car">Car</option>
              <option value="Two-wheeler">Two-wheeler</option>
              <option value="Bus">Bus</option>
              <option value="Truck">Truck</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div class="form-group">
            <label>Year</label>
            <input class="form-control" type="number" name="year" value="2026" required />
          </div>
        </div>
        <div class="form-grid">
          <div class="form-group"><label>Brand</label><input class="form-control" name="brand" required /></div>
          <div class="form-group"><label>Model</label><input class="form-control" name="model" required /></div>
        </div>
        <div class="form-grid">
          <div class="form-group"><label>Price (₹)</label><input class="form-control" type="number" name="price" required /></div>
          <div class="form-group"><label>Stock Count</label><input class="form-control" type="number" name="stock_count" value="3" required /></div>
        </div>
        <div class="form-grid">
          <div class="form-group"><label>Color</label><input class="form-control" name="color" value="Pearl White" /></div>
          <div class="form-group"><label>Fuel Type</label><input class="form-control" name="fuel_type" value="Petrol" /></div>
        </div>
        <div class="form-group"><label>Transmission</label><input class="form-control" name="transmission" value="Automatic" /></div>
        <div class="form-group"><label>Description</label><input class="form-control" name="description" /></div>
        <button class="btn btn-primary" type="submit">Add to Inventory</button>
      </form>`
    );

    document.getElementById('inv-add-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/admin/inventory', {
          method: 'POST',
          body: Object.fromEntries(new FormData(e.target).entries()),
        });
        showToast('Inventory vehicle added.', 'success');
        closeModal();
        renderAdmin(main);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  main.querySelectorAll('.del-inv').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/admin/inventory/${btn.dataset.id}`, { method: 'DELETE' });
      showToast('Inventory item removed.', 'success');
      renderAdmin(main);
    });
  });
}

// --- Boot Application ---
async function boot() {
  try {
    const me = await api('/api/auth/me');
    state.user = me.user;
    await refreshRemindersBadge();
  } catch {
    state.user = null;
  }
  navigate('home');
}

boot();
