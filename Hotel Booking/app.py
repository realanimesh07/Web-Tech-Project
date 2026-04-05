"""
Hotel Booking System - Flask Backend
=====================================
Main application file. Handles all API routes and business logic.
Run with: python app.py
"""

from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
import sqlite3
import hashlib
import os
import json
from datetime import datetime, date
from functools import wraps
import secrets

app = Flask(__name__, static_folder='static', template_folder='templates')
CORS(app)
app.config['SECRET_KEY'] = secrets.token_hex(32)

DB_PATH = 'hotel.db'

# ─────────────────────────────────────────────
# DATABASE HELPERS
# ─────────────────────────────────────────────

def get_db():
    """Open a database connection."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row  # Rows behave like dicts
    return conn

def hash_password(password):
    """Simple SHA-256 hash for demo purposes."""
    return hashlib.sha256(password.encode()).hexdigest()

# ─────────────────────────────────────────────
# DATABASE INITIALIZATION
# ─────────────────────────────────────────────

def init_db():
    """Create tables and seed sample data if the DB doesn't exist."""
    conn = get_db()
    c = conn.cursor()

    # ── Users table ──
    c.execute('''CREATE TABLE IF NOT EXISTS users (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT    NOT NULL,
        email       TEXT    UNIQUE NOT NULL,
        password    TEXT    NOT NULL,
        phone       TEXT,
        is_admin    INTEGER DEFAULT 0,
        created_at  TEXT    DEFAULT CURRENT_TIMESTAMP
    )''')

    # ── Rooms table ──
    c.execute('''CREATE TABLE IF NOT EXISTS rooms (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        name         TEXT    NOT NULL,
        type         TEXT    NOT NULL,
        price        REAL    NOT NULL,
        capacity     INTEGER NOT NULL,
        description  TEXT,
        amenities    TEXT,        -- JSON array string
        image_url    TEXT,
        status       TEXT    DEFAULT 'available',  -- available | maintenance
        floor        INTEGER DEFAULT 1,
        size_sqft    INTEGER DEFAULT 300
    )''')

    # ── Bookings table ──
    c.execute('''CREATE TABLE IF NOT EXISTS bookings (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id      INTEGER NOT NULL,
        room_id      INTEGER NOT NULL,
        check_in     TEXT    NOT NULL,
        check_out    TEXT    NOT NULL,
        guests       INTEGER DEFAULT 1,
        total_price  REAL    NOT NULL,
        status       TEXT    DEFAULT 'confirmed',  -- confirmed | cancelled | completed
        special_req  TEXT,
        created_at   TEXT    DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (room_id) REFERENCES rooms(id)
    )''')

    conn.commit()

    # ── Seed data (only if tables are empty) ──
    if c.execute('SELECT COUNT(*) FROM users').fetchone()[0] == 0:
        _seed_data(c)
        conn.commit()

    conn.close()
    print("✅  Database ready.")

def _seed_data(c):
    """Insert sample rooms, admin, and a test user."""

    # Admin user  (password: admin123)
    c.execute('''INSERT INTO users (name,email,password,phone,is_admin)
                 VALUES (?,?,?,?,?)''',
              ('Hotel Admin', 'admin@lumiere.com', hash_password('admin123'), '+1-555-0100', 1))

    # Test user  (password: user123)
    c.execute('''INSERT INTO users (name,email,password,phone,is_admin)
                 VALUES (?,?,?,?,?)''',
              ('John Doe', 'john@example.com', hash_password('user123'), '+1-555-0199', 0))

    # Sample rooms
    rooms = [
        ('Deluxe King', 'deluxe',  199, 2,
         'A spacious king-bed room with panoramic city views, luxury linens and marble bathroom.',
         '["King Bed","City View","Free WiFi","Mini Bar","Air Conditioning","Room Service","Flat TV"]',
         'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=800', 'available', 5, 420),
        ('Superior Twin', 'twin',   149, 2,
         'Elegant twin-bed room ideal for business travellers, featuring a work desk and high-speed WiFi.',
         '["Twin Beds","Work Desk","Free WiFi","Air Conditioning","Room Service","Flat TV","Safe"]',
         'https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=800', 'available', 3, 360),
        ('Presidential Suite', 'suite', 499, 4,
         'Our flagship suite — a private living room, dining area, whirlpool bath and butler service.',
         '["King Bed","Living Room","Whirlpool Bath","Butler Service","Free WiFi","Kitchen","Terrace","Mini Bar"]',
         'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800', 'available', 12, 1200),
        ('Ocean View Double', 'double', 229, 2,
         'Wake up to breathtaking ocean views from this thoughtfully designed double room.',
         '["Double Bed","Ocean View","Free WiFi","Mini Bar","Air Conditioning","Balcony","Room Service"]',
         'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?w=800', 'available', 8, 480),
        ('Garden Studio', 'studio', 129, 1,
         'A cosy studio with private garden access, perfect for solo travellers seeking tranquillity.',
         '["Queen Bed","Garden View","Free WiFi","Air Conditioning","Kitchenette","Flat TV"]',
         'https://images.unsplash.com/photo-1630699144867-37acec97df5a?w=800', 'available', 2, 280),
        ('Family Suite', 'suite', 379, 6,
         'Designed for families, with two bedrooms, a living area, kids\' corner and bunk beds.',
         '["2 Bedrooms","Bunk Beds","Living Area","Free WiFi","Air Conditioning","Mini Bar","Kids Corner","Room Service"]',
         'https://images.unsplash.com/photo-1596436889106-be35e843f974?w=800', 'available', 4, 900),
    ]
    c.executemany('''INSERT INTO rooms
                     (name,type,price,capacity,description,amenities,image_url,status,floor,size_sqft)
                     VALUES (?,?,?,?,?,?,?,?,?,?)''', rooms)

    print("🌱  Sample data seeded.")

# ─────────────────────────────────────────────
# SIMPLE SESSION STORE  (in-memory; fine for demo)
# ─────────────────────────────────────────────

sessions = {}   # token → {user_id, is_admin}

def create_session(user_id, is_admin):
    token = secrets.token_hex(32)
    sessions[token] = {'user_id': user_id, 'is_admin': bool(is_admin)}
    return token

def get_session(token):
    return sessions.get(token)

def require_auth(f):
    """Decorator – any logged-in user."""
    @wraps(f)
    def decorated(*args, **kwargs):
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        session = get_session(token)
        if not session:
            return jsonify({'error': 'Authentication required'}), 401
        request.user = session
        return f(*args, **kwargs)
    return decorated

def require_admin(f):
    """Decorator – admin only."""
    @wraps(f)
    def decorated(*args, **kwargs):
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        session = get_session(token)
        if not session or not session.get('is_admin'):
            return jsonify({'error': 'Admin access required'}), 403
        request.user = session
        return f(*args, **kwargs)
    return decorated

# ─────────────────────────────────────────────
# UTILITY
# ─────────────────────────────────────────────

def nights_between(check_in_str, check_out_str):
    fmt = '%Y-%m-%d'
    d1 = datetime.strptime(check_in_str, fmt).date()
    d2 = datetime.strptime(check_out_str, fmt).date()
    delta = (d2 - d1).days
    return delta if delta > 0 else 0

def has_overlap(conn, room_id, check_in, check_out, exclude_booking_id=None):
    """Return True if the room already has a confirmed booking overlapping the dates."""
    query = '''SELECT id FROM bookings
               WHERE room_id = ?
               AND status = 'confirmed'
               AND check_in < ? AND check_out > ?'''
    params = [room_id, check_out, check_in]
    if exclude_booking_id:
        query += ' AND id != ?'
        params.append(exclude_booking_id)
    row = conn.execute(query, params).fetchone()
    return row is not None

# ─────────────────────────────────────────────
# SERVE FRONTEND
# ─────────────────────────────────────────────

@app.route('/')
def index():
    return send_from_directory('templates', 'index.html')

@app.route('/static/<path:path>')
def serve_static(path):
    return send_from_directory('static', path)

# ─────────────────────────────────────────────
# AUTH ROUTES
# ─────────────────────────────────────────────

@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.get_json()
    name     = data.get('name', '').strip()
    email    = data.get('email', '').strip().lower()
    password = data.get('password', '')
    phone    = data.get('phone', '').strip()

    if not name or not email or not password:
        return jsonify({'error': 'Name, email and password are required'}), 400
    if len(password) < 6:
        return jsonify({'error': 'Password must be at least 6 characters'}), 400

    conn = get_db()
    try:
        conn.execute('INSERT INTO users (name,email,password,phone) VALUES (?,?,?,?)',
                     (name, email, hash_password(password), phone))
        conn.commit()
        user = conn.execute('SELECT * FROM users WHERE email=?', (email,)).fetchone()
        token = create_session(user['id'], user['is_admin'])
        return jsonify({'token': token, 'user': {
            'id': user['id'], 'name': user['name'],
            'email': user['email'], 'is_admin': bool(user['is_admin'])
        }})
    except sqlite3.IntegrityError:
        return jsonify({'error': 'Email already registered'}), 409
    finally:
        conn.close()

@app.route('/api/auth/login', methods=['POST'])
def login():
    data     = request.get_json()
    email    = data.get('email', '').strip().lower()
    password = data.get('password', '')

    conn  = get_db()
    user  = conn.execute('SELECT * FROM users WHERE email=? AND password=?',
                         (email, hash_password(password))).fetchone()
    conn.close()

    if not user:
        return jsonify({'error': 'Invalid email or password'}), 401

    token = create_session(user['id'], user['is_admin'])
    return jsonify({'token': token, 'user': {
        'id': user['id'], 'name': user['name'],
        'email': user['email'], 'is_admin': bool(user['is_admin'])
    }})

@app.route('/api/auth/logout', methods=['POST'])
@require_auth
def logout():
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    sessions.pop(token, None)
    return jsonify({'message': 'Logged out'})

@app.route('/api/auth/me', methods=['GET'])
@require_auth
def me():
    conn = get_db()
    user = conn.execute('SELECT id,name,email,phone,is_admin,created_at FROM users WHERE id=?',
                        (request.user['user_id'],)).fetchone()
    conn.close()
    if not user:
        return jsonify({'error': 'User not found'}), 404
    return jsonify(dict(user))

# ─────────────────────────────────────────────
# ROOMS ROUTES
# ─────────────────────────────────────────────

@app.route('/api/rooms', methods=['GET'])
def get_rooms():
    """Return rooms, optionally filtering by type and availability."""
    room_type  = request.args.get('type')
    check_in   = request.args.get('check_in')
    check_out  = request.args.get('check_out')

    conn = get_db()
    query = 'SELECT * FROM rooms WHERE status = "available"'
    params = []

    if room_type and room_type != 'all':
        query += ' AND type = ?'
        params.append(room_type)

    rooms = conn.execute(query, params).fetchall()
    result = []

    for room in rooms:
        room_dict = dict(room)
        room_dict['amenities'] = json.loads(room_dict.get('amenities') or '[]')
        # Availability check
        if check_in and check_out:
            booked = has_overlap(conn, room['id'], check_in, check_out)
            room_dict['is_available'] = not booked
        else:
            room_dict['is_available'] = True
        result.append(room_dict)

    conn.close()
    return jsonify(result)

@app.route('/api/rooms/<int:room_id>', methods=['GET'])
def get_room(room_id):
    conn = get_db()
    room = conn.execute('SELECT * FROM rooms WHERE id=?', (room_id,)).fetchone()
    conn.close()
    if not room:
        return jsonify({'error': 'Room not found'}), 404
    r = dict(room)
    r['amenities'] = json.loads(r.get('amenities') or '[]')
    return jsonify(r)

@app.route('/api/rooms', methods=['POST'])
@require_admin
def create_room():
    data = request.get_json()
    required = ['name','type','price','capacity']
    for f in required:
        if not data.get(f):
            return jsonify({'error': f'{f} is required'}), 400

    amenities_json = json.dumps(data.get('amenities', []))
    conn = get_db()
    c = conn.execute('''INSERT INTO rooms
                        (name,type,price,capacity,description,amenities,image_url,status,floor,size_sqft)
                        VALUES (?,?,?,?,?,?,?,?,?,?)''',
                     (data['name'], data['type'], data['price'], data['capacity'],
                      data.get('description',''), amenities_json,
                      data.get('image_url',''), data.get('status','available'),
                      data.get('floor',1), data.get('size_sqft',300)))
    conn.commit()
    room_id = c.lastrowid
    conn.close()
    return jsonify({'message': 'Room created', 'id': room_id}), 201

@app.route('/api/rooms/<int:room_id>', methods=['PUT'])
@require_admin
def update_room(room_id):
    data = request.get_json()
    conn = get_db()
    room = conn.execute('SELECT * FROM rooms WHERE id=?', (room_id,)).fetchone()
    if not room:
        conn.close()
        return jsonify({'error': 'Room not found'}), 404

    amenities_json = json.dumps(data.get('amenities', json.loads(room['amenities'] or '[]')))
    conn.execute('''UPDATE rooms SET
                    name=?, type=?, price=?, capacity=?, description=?,
                    amenities=?, image_url=?, status=?, floor=?, size_sqft=?
                    WHERE id=?''',
                 (data.get('name', room['name']),
                  data.get('type', room['type']),
                  data.get('price', room['price']),
                  data.get('capacity', room['capacity']),
                  data.get('description', room['description']),
                  amenities_json,
                  data.get('image_url', room['image_url']),
                  data.get('status', room['status']),
                  data.get('floor', room['floor']),
                  data.get('size_sqft', room['size_sqft']),
                  room_id))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Room updated'})

@app.route('/api/rooms/<int:room_id>', methods=['DELETE'])
@require_admin
def delete_room(room_id):
    conn = get_db()
    conn.execute('DELETE FROM rooms WHERE id=?', (room_id,))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Room deleted'})

# ─────────────────────────────────────────────
# BOOKINGS ROUTES
# ─────────────────────────────────────────────

@app.route('/api/bookings', methods=['POST'])
@require_auth
def create_booking():
    data      = request.get_json()
    room_id   = data.get('room_id')
    check_in  = data.get('check_in')
    check_out = data.get('check_out')
    guests    = data.get('guests', 1)
    special   = data.get('special_req', '')

    if not all([room_id, check_in, check_out]):
        return jsonify({'error': 'room_id, check_in and check_out are required'}), 400

    conn = get_db()
    room = conn.execute('SELECT * FROM rooms WHERE id=? AND status="available"',
                        (room_id,)).fetchone()
    if not room:
        conn.close()
        return jsonify({'error': 'Room not found or unavailable'}), 404

    if has_overlap(conn, room_id, check_in, check_out):
        conn.close()
        return jsonify({'error': 'Room is already booked for those dates'}), 409

    nights      = nights_between(check_in, check_out)
    total_price = nights * room['price']

    c = conn.execute('''INSERT INTO bookings
                        (user_id,room_id,check_in,check_out,guests,total_price,special_req)
                        VALUES (?,?,?,?,?,?,?)''',
                     (request.user['user_id'], room_id, check_in, check_out,
                      guests, total_price, special))
    conn.commit()
    booking_id = c.lastrowid

    # Fetch the full booking to return
    booking = conn.execute('''SELECT b.*, r.name AS room_name, r.type AS room_type,
                                      r.image_url, u.name AS guest_name
                               FROM bookings b
                               JOIN rooms r ON r.id = b.room_id
                               JOIN users u ON u.id = b.user_id
                               WHERE b.id = ?''', (booking_id,)).fetchone()
    conn.close()
    return jsonify(dict(booking)), 201

@app.route('/api/bookings/my', methods=['GET'])
@require_auth
def my_bookings():
    conn = get_db()
    rows = conn.execute('''SELECT b.*, r.name AS room_name, r.type AS room_type,
                                   r.image_url, r.price AS room_price
                            FROM bookings b
                            JOIN rooms r ON r.id = b.room_id
                            WHERE b.user_id = ?
                            ORDER BY b.created_at DESC''',
                        (request.user['user_id'],)).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/bookings/<int:booking_id>/cancel', methods=['PUT'])
@require_auth
def cancel_booking(booking_id):
    conn = get_db()
    booking = conn.execute('SELECT * FROM bookings WHERE id=? AND user_id=?',
                           (booking_id, request.user['user_id'])).fetchone()
    if not booking:
        conn.close()
        return jsonify({'error': 'Booking not found'}), 404
    if booking['status'] != 'confirmed':
        conn.close()
        return jsonify({'error': 'Only confirmed bookings can be cancelled'}), 400

    conn.execute('UPDATE bookings SET status="cancelled" WHERE id=?', (booking_id,))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Booking cancelled'})

# ── Admin: all bookings ──
@app.route('/api/admin/bookings', methods=['GET'])
@require_admin
def admin_all_bookings():
    conn = get_db()
    rows = conn.execute('''SELECT b.*, r.name AS room_name, r.type AS room_type,
                                   u.name AS guest_name, u.email AS guest_email
                            FROM bookings b
                            JOIN rooms r ON r.id = b.room_id
                            JOIN users u ON u.id = b.user_id
                            ORDER BY b.created_at DESC''').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/admin/bookings/<int:booking_id>/status', methods=['PUT'])
@require_admin
def update_booking_status(booking_id):
    status = request.get_json().get('status')
    if status not in ('confirmed', 'cancelled', 'completed'):
        return jsonify({'error': 'Invalid status'}), 400
    conn = get_db()
    conn.execute('UPDATE bookings SET status=? WHERE id=?', (status, booking_id))
    conn.commit()
    conn.close()
    return jsonify({'message': 'Status updated'})

# ── Admin: users ──
@app.route('/api/admin/users', methods=['GET'])
@require_admin
def admin_users():
    conn = get_db()
    rows = conn.execute('SELECT id,name,email,phone,is_admin,created_at FROM users').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

# ── Admin: stats ──
@app.route('/api/admin/stats', methods=['GET'])
@require_admin
def admin_stats():
    conn = get_db()
    total_rooms     = conn.execute('SELECT COUNT(*) FROM rooms').fetchone()[0]
    total_bookings  = conn.execute('SELECT COUNT(*) FROM bookings').fetchone()[0]
    confirmed       = conn.execute('SELECT COUNT(*) FROM bookings WHERE status="confirmed"').fetchone()[0]
    total_revenue   = conn.execute('SELECT SUM(total_price) FROM bookings WHERE status!="cancelled"').fetchone()[0] or 0
    total_users     = conn.execute('SELECT COUNT(*) FROM users WHERE is_admin=0').fetchone()[0]
    conn.close()
    return jsonify({
        'total_rooms': total_rooms,
        'total_bookings': total_bookings,
        'confirmed_bookings': confirmed,
        'total_revenue': round(total_revenue, 2),
        'total_users': total_users
    })

# ─────────────────────────────────────────────
# MAIN
# ─────────────────────────────────────────────

if __name__ == '__main__':
    init_db()
    print("🏨  Lumière Hotel System running → http://127.0.0.1:5000")
    app.run(debug=True, port=5000)
