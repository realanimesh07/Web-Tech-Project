/**
 * ═══════════════════════════════════════════════════════════
 *  LUMIÈRE HOTEL — FRONTEND APP  (app.js)
 *  Single-page application logic: routing, API calls, UI
 * ═══════════════════════════════════════════════════════════
 */

const API = '';   // Flask runs on same origin

// ─────────────────────────────────────────────
// STATE
// ─────────────────────────────────────────────
let currentUser  = null;
let currentToken = null;
let selectedRoom = null;   // room chosen for booking
let activeRoomType = 'all';

// ─────────────────────────────────────────────
// INIT
// ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  restoreSession();
  showPage('home');
  initNavScroll();
  initCounters();
  initDateDefaults();
  loadFeaturedRooms();
  initFilterButtons();
});

/** Restore login state from localStorage */
function restoreSession() {
  const token = localStorage.getItem('lumiere_token');
  const user  = localStorage.getItem('lumiere_user');
  if (token && user) {
    currentToken = token;
    currentUser  = JSON.parse(user);
    updateNavUI();
  }
}

/** Set minimum dates to today */
function initDateDefaults() {
  const today  = new Date().toISOString().split('T')[0];
  const tmrw   = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  ['heroCheckin','filterCheckin','bkCheckin'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.min = today; el.value = today; }
  });
  ['heroCheckout','filterCheckout','bkCheckout'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.min = tmrw; el.value = tmrw; }
  });

  // Auto-recalc price when dates change on booking form
  ['bkCheckin','bkCheckout'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', updatePriceSummary);
  });
}

// ─────────────────────────────────────────────
// SPA NAVIGATION
// ─────────────────────────────────────────────
function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const target = document.getElementById(`page-${name}`);
  if (!target) return;
  target.classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  // Update active nav link
  document.querySelectorAll('.nav__links a').forEach(a => {
    a.classList.toggle('active', a.dataset.page === name);
  });

  // Lazy loads per page
  if (name === 'rooms')       loadRooms();
  if (name === 'mybookings')  loadMyBookings();
  if (name === 'admin')       { checkAdmin(); loadAdminData(); }
  if (name === 'booking' && !selectedRoom)
    document.getElementById('bookingRoomInfo').innerHTML = `
      <div class="booking-room-placeholder">
        <i class="fa fa-bed fa-2x"></i>
        <p>Select a room from the <a href="#" onclick="showPage('rooms')">Rooms</a> page to begin.</p>
      </div>`;
}

// ─────────────────────────────────────────────
// NAV HELPERS
// ─────────────────────────────────────────────
function initNavScroll() {
  const nav = document.getElementById('navbar');
  window.addEventListener('scroll', () => {
    nav.classList.toggle('scrolled', window.scrollY > 40);
  });
  nav.classList.add('scrolled'); // always styled for non-hero pages
}

function toggleMobileMenu() {
  document.getElementById('navLinks').classList.toggle('open');
}

function toggleUserDropdown() {
  document.getElementById('userDropdown').classList.toggle('open');
}

document.addEventListener('click', e => {
  const menu = document.querySelector('.nav__user-menu');
  if (menu && !menu.contains(e.target))
    document.getElementById('userDropdown').classList.remove('open');
});

function updateNavUI() {
  const guest = document.getElementById('navGuest');
  const user  = document.getElementById('navUser');
  const adminLink = document.getElementById('adminLink');
  if (currentUser) {
    guest.style.display = 'none';
    user.style.display  = 'flex';
    document.getElementById('navUserName').textContent = currentUser.name.split(' ')[0];
    if (currentUser.is_admin) adminLink.style.display = 'flex';
    else adminLink.style.display = 'none';
  } else {
    guest.style.display = 'flex';
    user.style.display  = 'none';
  }
}

// ─────────────────────────────────────────────
// STATS COUNTER ANIMATION
// ─────────────────────────────────────────────
function initCounters() {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        animateCounter(e.target);
        observer.unobserve(e.target);
      }
    });
  }, { threshold: 0.5 });

  document.querySelectorAll('.stats-num').forEach(el => observer.observe(el));
}

function animateCounter(el) {
  const target = parseInt(el.dataset.target, 10);
  const duration = 1800;
  const step = target / (duration / 16);
  let current = 0;
  const timer = setInterval(() => {
    current = Math.min(current + step, target);
    el.textContent = Math.floor(current).toLocaleString();
    if (current >= target) clearInterval(timer);
  }, 16);
}

// ─────────────────────────────────────────────
// API HELPER
// ─────────────────────────────────────────────
async function apiFetch(endpoint, options = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (currentToken) headers['Authorization'] = `Bearer ${currentToken}`;
  try {
    const res = await fetch(API + endpoint, { ...options, headers: { ...headers, ...options.headers } });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  } catch (err) {
    throw err;
  }
}

// ─────────────────────────────────────────────
// AUTH
// ─────────────────────────────────────────────
async function loginUser(e) {
  e.preventDefault();
  const btn   = document.getElementById('loginBtn');
  const errEl = document.getElementById('loginError');
  errEl.classList.remove('visible');

  const email    = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  btn.disabled = true; btn.textContent = 'Signing in…';
  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    currentToken = data.token;
    currentUser  = data.user;
    localStorage.setItem('lumiere_token', currentToken);
    localStorage.setItem('lumiere_user', JSON.stringify(currentUser));
    updateNavUI();
    closeModal('loginModal');
    toast('Welcome back, ' + currentUser.name.split(' ')[0] + '!', 'success');
    // If on a protected page, reload
    if (document.getElementById('page-mybookings').classList.contains('active')) loadMyBookings();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.add('visible');
  } finally {
    btn.disabled = false; btn.textContent = 'Sign In';
  }
}

async function registerUser(e) {
  e.preventDefault();
  const btn   = document.getElementById('regBtn');
  const errEl = document.getElementById('regError');
  errEl.classList.remove('visible');

  const payload = {
    name:     document.getElementById('regName').value.trim(),
    email:    document.getElementById('regEmail').value.trim(),
    phone:    document.getElementById('regPhone').value.trim(),
    password: document.getElementById('regPassword').value,
  };

  btn.disabled = true; btn.textContent = 'Creating account…';
  try {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST', body: JSON.stringify(payload)
    });
    currentToken = data.token;
    currentUser  = data.user;
    localStorage.setItem('lumiere_token', currentToken);
    localStorage.setItem('lumiere_user', JSON.stringify(currentUser));
    updateNavUI();
    closeModal('registerModal');
    toast('Welcome to Lumière, ' + currentUser.name.split(' ')[0] + '!', 'success');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.add('visible');
  } finally {
    btn.disabled = false; btn.textContent = 'Create Account';
  }
}

function logout() {
  apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  currentToken = null; currentUser = null;
  localStorage.removeItem('lumiere_token');
  localStorage.removeItem('lumiere_user');
  updateNavUI();
  showPage('home');
  toast('Signed out. See you soon!');
}

// ─────────────────────────────────────────────
// ROOMS
// ─────────────────────────────────────────────
function initFilterButtons() {
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeRoomType = btn.dataset.type;
    });
  });
}

async function loadFeaturedRooms() {
  try {
    const rooms = await apiFetch('/api/rooms');
    const container = document.getElementById('featuredRooms');
    container.innerHTML = '';
    rooms.slice(0, 3).forEach(room => {
      container.appendChild(buildRoomCard(room));
    });
  } catch (err) {
    document.getElementById('featuredRooms').innerHTML =
      '<p style="color:var(--text-muted);grid-column:1/-1;text-align:center">Could not load rooms. Is the Flask server running?</p>';
  }
}

async function loadRooms() {
  const checkin  = document.getElementById('filterCheckin').value;
  const checkout = document.getElementById('filterCheckout').value;
  let url = `/api/rooms?type=${activeRoomType}`;
  if (checkin && checkout) url += `&check_in=${checkin}&check_out=${checkout}`;

  const container = document.getElementById('roomsList');
  container.innerHTML = '<div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div>';

  try {
    const rooms = await apiFetch(url);
    container.innerHTML = '';
    if (!rooms.length) {
      container.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
        <i class="fa fa-search-minus"></i><h3>No rooms found</h3><p>Try different dates or room type.</p></div>`;
      return;
    }
    rooms.forEach(r => container.appendChild(buildRoomCard(r)));
  } catch (err) {
    container.innerHTML = `<p style="color:var(--danger);grid-column:1/-1;text-align:center">
      Error loading rooms: ${err.message}</p>`;
  }
}

function buildRoomCard(room) {
  const available = room.is_available !== false;
  const amenitiesHtml = (room.amenities || []).slice(0, 4)
    .map(a => `<span class="amenity-tag">${a}</span>`).join('');

  const card = document.createElement('div');
  card.className = 'room-card';
  card.innerHTML = `
    <div class="room-card__img-wrap">
      <img class="room-card__img" src="${room.image_url || 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=800'}"
           alt="${room.name}" loading="lazy" />
      <span class="room-card__badge ${available ? '' : 'room-card__badge--unavailable'}">
        ${available ? room.type.toUpperCase() : 'BOOKED'}
      </span>
      <div class="room-card__price-tag">$${room.price}<span>/night</span></div>
    </div>
    <div class="room-card__body">
      <div class="room-card__name">${room.name}</div>
      <div class="room-card__type">${room.type} · Floor ${room.floor} · ${room.size_sqft} sqft</div>
      <div class="room-card__meta">
        <span><i class="fa fa-user"></i> ${room.capacity} guests</span>
        <span><i class="fa fa-expand"></i> ${room.size_sqft} sqft</span>
        <span><i class="fa fa-layer-group"></i> Floor ${room.floor}</span>
      </div>
      <p class="room-card__desc">${room.description || ''}</p>
      <div class="room-card__amenities">${amenitiesHtml}</div>
      <button class="btn btn--gold btn--full" ${!available ? 'disabled style="opacity:.5;cursor:not-allowed"' : ''}
              onclick="selectRoom(${room.id})">
        ${available ? '<i class="fa fa-calendar-plus"></i> Book Now' : 'Not Available'}
      </button>
    </div>`;
  return card;
}

async function selectRoom(roomId) {
  if (!currentUser) {
    toast('Please sign in to book a room.', 'warning');
    showModal('loginModal');
    return;
  }
  try {
    const room = await apiFetch(`/api/rooms/${roomId}`);
    selectedRoom = room;

    // Fill booking page room info
    const amenities = (room.amenities || []).map(a => `<span class="amenity-tag">${a}</span>`).join('');
    document.getElementById('bookingRoomInfo').innerHTML = `
      <div class="booking-room-selected">
        <img src="${room.image_url}" alt="${room.name}" />
        <div class="brs__info">
          <div class="brs__type">${room.type}</div>
          <div class="brs__name">${room.name}</div>
          <div class="brs__price">$${room.price} <small style="font-weight:400;color:var(--text-muted);font-size:.8rem">/ night</small></div>
          <p style="font-size:.85rem;color:var(--text-muted);margin:.75rem 0">${room.description}</p>
          <div class="brs__amenities">${amenities}</div>
        </div>
      </div>`;

    updatePriceSummary();
    showPage('booking');
  } catch (err) {
    toast('Failed to load room details.', 'error');
  }
}

// ─────────────────────────────────────────────
// BOOKING FORM
// ─────────────────────────────────────────────
function updatePriceSummary() {
  if (!selectedRoom) return;
  const ci = document.getElementById('bkCheckin').value;
  const co = document.getElementById('bkCheckout').value;
  if (!ci || !co) return;

  const nights = Math.round((new Date(co) - new Date(ci)) / 86400000);
  if (nights <= 0) {
    document.getElementById('priceSummary').style.display = 'none';
    return;
  }
  const total = nights * selectedRoom.price;

  document.getElementById('pricePerNight').textContent = `$${selectedRoom.price}`;
  document.getElementById('priceNights').textContent   = `${nights} night${nights !== 1 ? 's' : ''}`;
  document.getElementById('priceTotal').textContent    = `$${total.toFixed(2)}`;
  document.getElementById('priceSummary').style.display = 'block';
}

async function submitBooking(e) {
  e.preventDefault();
  if (!currentUser) { showModal('loginModal'); return; }
  if (!selectedRoom) { toast('Please select a room first.', 'warning'); return; }

  const checkin  = document.getElementById('bkCheckin').value;
  const checkout = document.getElementById('bkCheckout').value;
  const guests   = document.getElementById('bkGuests').value;
  const special  = document.getElementById('bkSpecial').value;

  // Validate
  let valid = true;
  if (!checkin)  { showFieldError('bkCheckin',  'Check-in date required'); valid = false; }
  if (!checkout) { showFieldError('bkCheckout', 'Check-out date required'); valid = false; }
  if (checkin >= checkout) { showFieldError('bkCheckout', 'Check-out must be after check-in'); valid = false; }
  if (!valid) return;

  const btn = document.getElementById('bookingSubmitBtn');
  btn.disabled = true; btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Processing…';

  try {
    const booking = await apiFetch('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({ room_id: selectedRoom.id, check_in: checkin, check_out: checkout, guests, special_req: special })
    });

    showBookingConfirmation(booking);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa fa-check"></i> Confirm Booking';
  }
}

function showBookingConfirmation(booking) {
  const nights = Math.round((new Date(booking.check_out) - new Date(booking.check_in)) / 86400000);
  document.getElementById('bookingForm').innerHTML = `
    <div style="text-align:center;padding:2rem 0">
      <div style="width:64px;height:64px;background:var(--success);border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto 1.5rem;font-size:1.8rem;color:#fff">✓</div>
      <h2 style="font-size:2rem;margin-bottom:.5rem">Booking Confirmed!</h2>
      <p style="color:var(--text-muted);margin-bottom:2rem">Your reservation is confirmed. Confirmation #${booking.id}</p>
      <div class="price-summary">
        <div class="price-row"><span>Room</span><span>${booking.room_name}</span></div>
        <div class="price-row"><span>Check-in</span><span>${booking.check_in}</span></div>
        <div class="price-row"><span>Check-out</span><span>${booking.check_out}</span></div>
        <div class="price-row"><span>Nights</span><span>${nights}</span></div>
        <div class="price-row price-row--total"><span>Total Paid</span><span>$${booking.total_price.toFixed(2)}</span></div>
      </div>
      <div style="display:flex;gap:1rem;margin-top:1.5rem">
        <button class="btn btn--outline btn--full" onclick="showPage('mybookings')">View My Bookings</button>
        <button class="btn btn--gold btn--full" onclick="showPage('rooms');resetBookingForm()">Book Another</button>
      </div>
    </div>`;
  toast('Booking confirmed! 🎉', 'success');
}

function resetBookingForm() {
  selectedRoom = null;
  document.getElementById('bookingForm').reset();
  document.getElementById('priceSummary').style.display = 'none';
}

function showFieldError(fieldId, msg) {
  const err = document.getElementById(`err-${fieldId}`);
  if (err) { err.textContent = msg; }
}

// ─────────────────────────────────────────────
// MY BOOKINGS
// ─────────────────────────────────────────────
async function loadMyBookings() {
  const listEl = document.getElementById('myBookingsList');
  const authEl = document.getElementById('myBookingsAuth');

  if (!currentUser) {
    authEl.style.display = 'block';
    listEl.innerHTML = '';
    return;
  }
  authEl.style.display = 'none';
  listEl.innerHTML = '<p style="text-align:center;color:var(--text-muted);padding:3rem">Loading…</p>';

  try {
    const bookings = await apiFetch('/api/bookings/my');
    if (!bookings.length) {
      listEl.innerHTML = `<div class="empty-state">
        <i class="fa fa-calendar-xmark"></i>
        <h3>No Bookings Yet</h3>
        <p>Your upcoming stays will appear here.</p>
        <button class="btn btn--gold" onclick="showPage('rooms')" style="margin-top:1.5rem">Browse Rooms</button>
      </div>`;
      return;
    }
    listEl.innerHTML = '<div class="bookings-list" id="bookingsListInner"></div>';
    const inner = document.getElementById('bookingsListInner');
    bookings.forEach(b => inner.appendChild(buildBookingItem(b)));
  } catch (err) {
    listEl.innerHTML = `<p style="color:var(--danger);text-align:center">${err.message}</p>`;
  }
}

function buildBookingItem(b) {
  const nights = Math.round((new Date(b.check_out) - new Date(b.check_in)) / 86400000);
  const div = document.createElement('div');
  div.className = 'booking-item';
  div.innerHTML = `
    <img class="booking-item__img" src="${b.image_url || ''}" alt="${b.room_name}" />
    <div class="booking-item__body">
      <div class="booking-item__room-name">${b.room_name}</div>
      <div class="booking-item__type" style="font-size:.8rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:.1em;margin-bottom:.5rem">${b.room_type}</div>
      <div class="booking-item__dates">
        <i class="fa fa-calendar-arrow-down"></i> ${b.check_in}
        <span style="margin:0 .5rem;color:var(--cream-2)">→</span>
        <i class="fa fa-calendar-check"></i> ${b.check_out}
        <span style="margin-left:.75rem;color:var(--text-muted)">(${nights} night${nights!==1?'s':''})</span>
      </div>
      <div class="booking-item__total">Total: $${Number(b.total_price).toFixed(2)}</div>
      <div style="font-size:.8rem;color:var(--text-muted);margin-top:.4rem">Booked on ${b.created_at.split('T')[0]}</div>
    </div>
    <div class="booking-item__side">
      <span class="status-badge status-badge--${b.status}">${b.status}</span>
      ${b.status === 'confirmed'
        ? `<button class="btn btn--danger btn--sm" onclick="cancelBooking(${b.id})">Cancel</button>`
        : '<span></span>'}
    </div>`;
  return div;
}

function cancelBooking(id) {
  showConfirm('Cancel Booking', 'Are you sure you want to cancel this reservation? This cannot be undone.',
    async () => {
      try {
        await apiFetch(`/api/bookings/${id}/cancel`, { method: 'PUT' });
        toast('Booking cancelled.', 'warning');
        loadMyBookings();
      } catch (err) {
        toast(err.message, 'error');
      }
    }, 'Cancel Booking', 'danger');
}

// ─────────────────────────────────────────────
// HERO SEARCH
// ─────────────────────────────────────────────
function heroSearch() {
  const ci = document.getElementById('heroCheckin').value;
  const co = document.getElementById('heroCheckout').value;
  const t  = document.getElementById('heroType').value;

  if (ci) document.getElementById('filterCheckin').value  = ci;
  if (co) document.getElementById('filterCheckout').value = co;

  // Set filter button
  document.querySelectorAll('.filter-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.type === t);
  });
  activeRoomType = t;

  showPage('rooms');
  loadRooms();
}

// ─────────────────────────────────────────────
// ADMIN
// ─────────────────────────────────────────────
function checkAdmin() {
  if (!currentUser || !currentUser.is_admin) {
    toast('Admin access required.', 'error');
    showPage('home');
  }
}

async function loadAdminData() {
  if (!currentUser?.is_admin) return;
  await Promise.all([loadAdminStats(), loadAdminRooms(), loadAdminBookings(), loadAdminUsers()]);
}

async function loadAdminStats() {
  try {
    const s = await apiFetch('/api/admin/stats');
    document.getElementById('adminStats').innerHTML = `
      <div class="admin-stat-card"><div class="stat-label">Total Rooms</div><div class="stat-val">${s.total_rooms}</div><i class="fa fa-bed stat-icon"></i></div>
      <div class="admin-stat-card"><div class="stat-label">Bookings</div><div class="stat-val">${s.total_bookings}</div><i class="fa fa-calendar stat-icon"></i></div>
      <div class="admin-stat-card"><div class="stat-label">Active</div><div class="stat-val">${s.confirmed_bookings}</div><i class="fa fa-check-circle stat-icon"></i></div>
      <div class="admin-stat-card"><div class="stat-label">Revenue</div><div class="stat-val">$${s.total_revenue.toLocaleString()}</div><i class="fa fa-dollar-sign stat-icon"></i></div>
      <div class="admin-stat-card"><div class="stat-label">Guests</div><div class="stat-val">${s.total_users}</div><i class="fa fa-users stat-icon"></i></div>`;
  } catch (err) { console.error(err); }
}

async function loadAdminRooms() {
  try {
    const rooms = await apiFetch('/api/rooms');
    const tbody = document.getElementById('adminRoomsBody');
    tbody.innerHTML = '';
    rooms.forEach(r => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${r.id}</td>
        <td><strong>${r.name}</strong></td>
        <td><span class="amenity-tag">${r.type}</span></td>
        <td>$${r.price}</td>
        <td>${r.capacity}</td>
        <td><span class="status-badge status-badge--${r.status === 'available' ? 'confirmed' : 'cancelled'}">${r.status}</span></td>
        <td class="actions">
          <button class="btn btn--outline btn--sm" onclick="editRoom(${r.id})"><i class="fa fa-pen"></i></button>
          <button class="btn btn--danger btn--sm" onclick="deleteRoom(${r.id})"><i class="fa fa-trash"></i></button>
        </td>`;
      tbody.appendChild(tr);
    });
  } catch (err) { console.error(err); }
}

async function loadAdminBookings() {
  try {
    const bookings = await apiFetch('/api/admin/bookings');
    const tbody = document.getElementById('adminBookingsBody');
    tbody.innerHTML = '';
    bookings.forEach(b => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>#${b.id}</td>
        <td>${b.guest_name}<br/><small style="color:var(--text-muted)">${b.guest_email}</small></td>
        <td>${b.room_name}</td>
        <td>${b.check_in}</td>
        <td>${b.check_out}</td>
        <td><strong>$${Number(b.total_price).toFixed(2)}</strong></td>
        <td><span class="status-badge status-badge--${b.status}">${b.status}</span></td>
        <td class="actions">
          ${b.status === 'confirmed'
            ? `<button class="btn btn--sm" style="background:#e8f5ef;color:var(--success);border:1px solid var(--success)" onclick="updateBookingStatus(${b.id},'completed')">Complete</button>
               <button class="btn btn--danger btn--sm" onclick="updateBookingStatus(${b.id},'cancelled')">Cancel</button>`
            : '—'}
        </td>`;
      tbody.appendChild(tr);
    });
  } catch (err) { console.error(err); }
}

async function loadAdminUsers() {
  try {
    const users = await apiFetch('/api/admin/users');
    const tbody = document.getElementById('adminUsersBody');
    tbody.innerHTML = '';
    users.forEach(u => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${u.id}</td>
        <td>${u.name}</td>
        <td>${u.email}</td>
        <td>${u.phone || '—'}</td>
        <td><span class="amenity-tag">${u.is_admin ? 'Admin' : 'Guest'}</span></td>
        <td>${u.created_at ? u.created_at.split('T')[0] : '—'}</td>`;
      tbody.appendChild(tr);
    });
  } catch (err) { console.error(err); }
}

function switchAdminTab(name) {
  document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.admin-tab-content').forEach(t => t.classList.remove('active'));
  event.target.classList.add('active');
  document.getElementById(`adminTab-${name}`).classList.add('active');
}

async function updateBookingStatus(id, status) {
  try {
    await apiFetch(`/api/admin/bookings/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
    toast(`Booking marked as ${status}.`, 'success');
    loadAdminBookings();
    loadAdminStats();
  } catch (err) { toast(err.message, 'error'); }
}

// ── Room CRUD ──
function openRoomModal(room = null) {
  document.getElementById('roomModalTitle').textContent = room ? 'Edit Room' : 'Add New Room';
  document.getElementById('roomModalId').value   = room ? room.id : '';
  document.getElementById('rmName').value        = room ? room.name : '';
  document.getElementById('rmType').value        = room ? room.type : 'deluxe';
  document.getElementById('rmPrice').value       = room ? room.price : '';
  document.getElementById('rmCapacity').value    = room ? room.capacity : '';
  document.getElementById('rmFloor').value       = room ? room.floor : '1';
  document.getElementById('rmSize').value        = room ? room.size_sqft : '300';
  document.getElementById('rmDescription').value = room ? room.description : '';
  document.getElementById('rmImageUrl').value    = room ? room.image_url : '';
  document.getElementById('rmAmenities').value   = room ? (room.amenities || []).join(', ') : '';
  document.getElementById('rmStatus').value      = room ? room.status : 'available';
  showModal('roomModal');
}

async function editRoom(id) {
  try {
    const room = await apiFetch(`/api/rooms/${id}`);
    openRoomModal(room);
  } catch (err) { toast(err.message, 'error'); }
}

async function saveRoom(e) {
  e.preventDefault();
  const id = document.getElementById('roomModalId').value;
  const amenitiesRaw = document.getElementById('rmAmenities').value;
  const amenities = amenitiesRaw.split(',').map(a => a.trim()).filter(Boolean);

  const payload = {
    name:        document.getElementById('rmName').value,
    type:        document.getElementById('rmType').value,
    price:       parseFloat(document.getElementById('rmPrice').value),
    capacity:    parseInt(document.getElementById('rmCapacity').value),
    floor:       parseInt(document.getElementById('rmFloor').value),
    size_sqft:   parseInt(document.getElementById('rmSize').value),
    description: document.getElementById('rmDescription').value,
    image_url:   document.getElementById('rmImageUrl').value,
    amenities,
    status:      document.getElementById('rmStatus').value,
  };

  try {
    if (id) {
      await apiFetch(`/api/rooms/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      toast('Room updated.', 'success');
    } else {
      await apiFetch('/api/rooms', { method: 'POST', body: JSON.stringify(payload) });
      toast('Room added.', 'success');
    }
    closeModal('roomModal');
    loadAdminRooms();
    loadFeaturedRooms();
  } catch (err) {
    document.getElementById('roomModalError').textContent = err.message;
    document.getElementById('roomModalError').classList.add('visible');
  }
}

function deleteRoom(id) {
  showConfirm('Delete Room', 'This room will be permanently deleted. Are you sure?', async () => {
    try {
      await apiFetch(`/api/rooms/${id}`, { method: 'DELETE' });
      toast('Room deleted.', 'success');
      loadAdminRooms();
      loadAdminStats();
    } catch (err) { toast(err.message, 'error'); }
  }, 'Delete Room', 'danger');
}

// ─────────────────────────────────────────────
// CONTACT FORM
// ─────────────────────────────────────────────
function submitContact(e) {
  e.preventDefault();
  toast('Message sent! Our team will be in touch shortly.', 'success');
  e.target.reset();
}

// ─────────────────────────────────────────────
// MODAL SYSTEM
// ─────────────────────────────────────────────
function showModal(id) {
  document.getElementById(id).classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
  document.body.style.overflow = '';
}

function closeModalOnOverlay(e, id) {
  if (e.target === document.getElementById(id)) closeModal(id);
}

function switchModal(closeId, openId) {
  closeModal(closeId);
  setTimeout(() => showModal(openId), 150);
}

function showConfirm(title, msg, onConfirm, btnLabel = 'Confirm', type = 'danger') {
  document.getElementById('confirmTitle').textContent   = title;
  document.getElementById('confirmMessage').textContent = msg;
  const btn = document.getElementById('confirmBtn');
  btn.textContent = btnLabel;
  btn.className   = `btn btn--${type}`;
  btn.onclick = () => { closeModal('confirmModal'); onConfirm(); };
  showModal('confirmModal');
}

// ─────────────────────────────────────────────
// TOAST NOTIFICATIONS
// ─────────────────────────────────────────────
function toast(message, type = 'info') {
  const icons = { success: 'circle-check', error: 'circle-xmark', warning: 'triangle-exclamation', info: 'circle-info' };
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.innerHTML = `<i class="fa fa-${icons[type] || 'circle-info'}"></i><span>${message}</span>`;
  container.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateX(30px)'; el.style.transition = 'all .3s'; }, 3500);
  setTimeout(() => el.remove(), 3900);
}
