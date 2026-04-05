# ✦ Lumière Hotel Booking System

A full-stack, production-quality hotel booking platform built with **Python Flask** (backend) + **Vanilla HTML/CSS/JS** (frontend) and **SQLite** (database).

---

## 📁 Project Structure

```
hotel-booking/
├── app.py                   # Flask backend — all API routes & business logic
├── requirements.txt         # Python dependencies
├── hotel.db                 # SQLite database (auto-created on first run)
│
├── templates/
│   └── index.html           # Single-page HTML app (all pages/sections)
│
└── static/
    ├── css/
    │   └── style.css        # Complete stylesheet (responsive, themed)
    └── js/
        └── app.js           # Frontend SPA logic (routing, API calls, UI)
```

---

## 🗄️ Database Schema

```sql
-- Users (guests & admins)
CREATE TABLE users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    email       TEXT    UNIQUE NOT NULL,
    password    TEXT    NOT NULL,        -- SHA-256 hash
    phone       TEXT,
    is_admin    INTEGER DEFAULT 0,       -- 0 = guest, 1 = admin
    created_at  TEXT    DEFAULT CURRENT_TIMESTAMP
);

-- Hotel rooms
CREATE TABLE rooms (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    name         TEXT    NOT NULL,
    type         TEXT    NOT NULL,       -- deluxe | twin | double | suite | studio
    price        REAL    NOT NULL,       -- price per night in USD
    capacity     INTEGER NOT NULL,
    description  TEXT,
    amenities    TEXT,                   -- JSON array, e.g. '["WiFi","Mini Bar"]'
    image_url    TEXT,
    status       TEXT    DEFAULT 'available',  -- available | maintenance
    floor        INTEGER DEFAULT 1,
    size_sqft    INTEGER DEFAULT 300
);

-- Bookings
CREATE TABLE bookings (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL REFERENCES users(id),
    room_id      INTEGER NOT NULL REFERENCES rooms(id),
    check_in     TEXT    NOT NULL,       -- YYYY-MM-DD
    check_out    TEXT    NOT NULL,       -- YYYY-MM-DD
    guests       INTEGER DEFAULT 1,
    total_price  REAL    NOT NULL,       -- auto-calculated: nights × room.price
    status       TEXT    DEFAULT 'confirmed',  -- confirmed | cancelled | completed
    special_req  TEXT,
    created_at   TEXT    DEFAULT CURRENT_TIMESTAMP
);
```

---

## 🌱 Sample Data (auto-seeded on first run)

| Type     | User                    | Password  |
|----------|-------------------------|-----------|
| **Admin**| admin@lumiere.com       | admin123  |
| Guest    | john@example.com        | user123   |

**6 rooms** are pre-loaded: Deluxe King, Superior Twin, Presidential Suite, Ocean View Double, Garden Studio, Family Suite.

---

## 🚀 How to Run Locally

### Prerequisites
- Python 3.8 or higher
- pip

### Steps

```bash
# 1. Clone / download the project
cd hotel-booking

# 2. Install dependencies
pip install -r requirements.txt

# 3. Start the Flask server
python app.py

# 4. Open your browser
#    → http://127.0.0.1:5000
```

The database (`hotel.db`) is created automatically on first run with sample data.

---

## 🔑 API Endpoints

### Auth
| Method | Endpoint              | Auth     | Description        |
|--------|-----------------------|----------|--------------------|
| POST   | /api/auth/register    | None     | Register new user  |
| POST   | /api/auth/login       | None     | Login              |
| POST   | /api/auth/logout      | Required | Logout             |
| GET    | /api/auth/me          | Required | Current user info  |

### Rooms
| Method | Endpoint              | Auth     | Description              |
|--------|-----------------------|----------|--------------------------|
| GET    | /api/rooms            | None     | List rooms (filterable)  |
| GET    | /api/rooms/:id        | None     | Single room              |
| POST   | /api/rooms            | Admin    | Create room              |
| PUT    | /api/rooms/:id        | Admin    | Update room              |
| DELETE | /api/rooms/:id        | Admin    | Delete room              |

**Query params for GET /api/rooms:**
- `type=deluxe|twin|double|suite|studio|all`
- `check_in=YYYY-MM-DD`
- `check_out=YYYY-MM-DD`

### Bookings
| Method | Endpoint                           | Auth     | Description          |
|--------|------------------------------------|----------|----------------------|
| POST   | /api/bookings                      | Required | Create booking       |
| GET    | /api/bookings/my                   | Required | My bookings          |
| PUT    | /api/bookings/:id/cancel           | Required | Cancel booking       |
| GET    | /api/admin/bookings                | Admin    | All bookings         |
| PUT    | /api/admin/bookings/:id/status     | Admin    | Update status        |

### Admin
| Method | Endpoint           | Auth  | Description       |
|--------|--------------------|-------|-------------------|
| GET    | /api/admin/stats   | Admin | Dashboard stats   |
| GET    | /api/admin/users   | Admin | All users         |

---

## ✨ Features

### Guest Features
- 🏠 Responsive homepage with animated hero, stats and testimonials
- 🔍 Search rooms by check-in date, check-out date, room type
- 🛏️ Browse all rooms with images, amenities, pricing
- 📅 Book a room with automatic price calculation
- ❌ Cancel a confirmed booking
- 📋 View full booking history with status badges
- 🔐 Register / login with session persistence

### Admin Features
- 📊 Dashboard with key stats (rooms, bookings, revenue, guests)
- ➕ Add / Edit / Delete rooms
- 👁️ View all bookings with guest details
- ✅ Mark bookings as Completed or Cancelled
- 👥 View all registered guests

### Technical Highlights
- ✅ Double-booking prevention (overlap check at API level)
- ✅ Form validation (client + server side)
- ✅ JWT-style session tokens
- ✅ Fully responsive (mobile, tablet, desktop)
- ✅ Toast notifications for all actions
- ✅ Skeleton loading states
- ✅ Animated number counters
- ✅ Sticky navbar with scroll effect

---

## 🎨 Design System

- **Display Font:** Cormorant Garamond (elegant serif)
- **Body Font:** DM Sans (modern, readable)
- **Primary Colour:** Gold `#c9a84c`
- **Dark Background:** Warm charcoal `#0e0c09`
- **Light Background:** Warm cream `#faf8f4`

---

## 🔒 Security Notes

This is a **demo / educational project**. For production use:
- Replace SHA-256 password hashing with **bcrypt**
- Use proper **JWT tokens** with expiry (e.g. PyJWT)
- Add **CSRF protection**
- Use **HTTPS** (via nginx/SSL)
- Store secrets in **environment variables**
- Use a production database (**PostgreSQL / MySQL**)
