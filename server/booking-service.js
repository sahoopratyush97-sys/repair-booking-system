import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { db, seedAppointments } from './db.js';

export const SERVICES = Object.freeze({
  phone: { id: 'phone', name: 'Phone diagnosis', pricePaise: 29900, durationMinutes: 30, priceLabel: '₹299' },
  laptop: { id: 'laptop', name: 'Laptop diagnosis', pricePaise: 49900, durationMinutes: 30, priceLabel: '₹499' }
});
const hash = value => createHash('sha256').update(value).digest('hex');
const nowIso = () => new Date().toISOString();

function toPublicBooking(row) {
  if (!row) return null;
  const service = SERVICES[row.service_id];
  return {
    reference: row.id.slice(0, 8).toUpperCase(),
    service: service.name,
    price: service.priceLabel,
    durationMinutes: row.duration_minutes,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    startsAt: row.starts_at,
    status: row.status,
    createdAt: row.created_at,
    cancelledAt: row.cancelled_at
  };
}

export function listAvailability(from = nowIso()) {
  seedAppointments();
  return db.prepare(`
    SELECT a.id, a.starts_at FROM appointments a
    LEFT JOIN bookings b ON b.appointment_id = a.id AND b.status = 'confirmed'
    WHERE b.id IS NULL AND a.starts_at > ? ORDER BY a.starts_at ASC
  `).all(from).map(row => ({ id: row.id, startsAt: row.starts_at }));
}

export function createBooking({ serviceId, name, email, appointmentId, idempotencyKey }) {
  const service = SERVICES[serviceId];
  if (!service) throw Object.assign(new Error('Choose one of the listed diagnosis services.'), { code: 'INVALID_SERVICE', status: 400 });
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80)
    throw Object.assign(new Error('Enter a name between 2 and 80 characters.'), { code: 'INVALID_NAME', status: 400 });
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
    throw Object.assign(new Error('Enter a valid email address.'), { code: 'INVALID_EMAIL', status: 400 });
  if (typeof appointmentId !== 'string' || !appointmentId)
    throw Object.assign(new Error('Choose an available appointment.'), { code: 'INVALID_SLOT', status: 400 });
  if (typeof idempotencyKey !== 'string' || !/^[0-9a-f-]{36}$/i.test(idempotencyKey))
    throw Object.assign(new Error('Your booking session expired. Please try again.'), { code: 'INVALID_REQUEST_KEY', status: 400 });

  const normalized = { serviceId, name: name.trim(), email: email.trim().toLowerCase(), appointmentId };
  const requestHash = hash(JSON.stringify(normalized));
  const prior = db.prepare(`SELECT i.request_hash, i.access_token, b.*, a.starts_at FROM idempotency_keys i JOIN bookings b ON b.id=i.booking_id JOIN appointments a ON a.id=b.appointment_id WHERE i.key=?`).get(idempotencyKey);
  if (prior) {
    if (prior.request_hash !== requestHash) throw Object.assign(new Error('This request key was already used for different details. Refresh availability and try again.'), { code: 'IDEMPOTENCY_MISMATCH', status: 409 });
    return { booking: toPublicBooking(prior), token: prior.access_token, replayed: true };
  }

  const token = randomBytes(32).toString('base64url');
  const bookingId = randomUUID();
  const timestamp = nowIso();
  try {
    db.exec('BEGIN IMMEDIATE');
    const slot = db.prepare('SELECT id, starts_at FROM appointments WHERE id=? AND starts_at>?').get(appointmentId, timestamp);
    if (!slot) throw Object.assign(new Error('That appointment is no longer available. Choose another time.'), { code: 'SLOT_UNAVAILABLE', status: 409 });
    db.prepare(`INSERT INTO bookings (id, appointment_id, service_id, customer_name, customer_email, price_paise, duration_minutes, status, access_token_hash, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?)`)
      .run(bookingId, appointmentId, serviceId, normalized.name, normalized.email, service.pricePaise, service.durationMinutes, hash(token), timestamp);
    db.prepare('INSERT INTO idempotency_keys (key, request_hash, booking_id, access_token, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(idempotencyKey, requestHash, bookingId, token, timestamp);
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch {}
    if (error.errcode === 2067 && String(error.message).includes('bookings.appointment_id'))
      throw Object.assign(new Error('Someone just booked this time. Your details are still here—please choose another appointment.'), { code: 'SLOT_CONFLICT', status: 409 });
    if (String(error.message).includes('UNIQUE constraint failed: idempotency_keys.key'))
      throw Object.assign(new Error('This booking request is already being processed. Please open your booking link or refresh availability.'), { code: 'DUPLICATE_REQUEST', status: 409 });
    throw error;
  }
  return { booking: toPublicBooking(db.prepare('SELECT b.*, a.starts_at FROM bookings b JOIN appointments a ON a.id=b.appointment_id WHERE b.id=?').get(bookingId)), token, replayed: false };
}

export function getBooking(token) {
  if (typeof token !== 'string' || token.length < 20) return null;
  const row = db.prepare('SELECT b.*, a.starts_at FROM bookings b JOIN appointments a ON a.id=b.appointment_id WHERE b.access_token_hash=?').get(hash(token));
  return toPublicBooking(row);
}

export function cancelBooking(token) {
  if (typeof token !== 'string' || token.length < 20) return null;
  const tokenHash = hash(token);
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT b.*, a.starts_at FROM bookings b JOIN appointments a ON a.id=b.appointment_id WHERE b.access_token_hash=?').get(tokenHash);
    if (!row) { db.exec('COMMIT'); return null; }
    if (row.status === 'confirmed' && new Date(row.starts_at) > new Date()) {
      db.prepare("UPDATE bookings SET status='cancelled', cancelled_at=? WHERE id=? AND status='confirmed'").run(nowIso(), row.id);
    }
    const updated = db.prepare('SELECT b.*, a.starts_at FROM bookings b JOIN appointments a ON a.id=b.appointment_id WHERE b.id=?').get(row.id);
    db.exec('COMMIT');
    return toPublicBooking(updated);
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
