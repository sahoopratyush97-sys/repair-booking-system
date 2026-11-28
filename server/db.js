import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

try { process.loadEnvFile(resolve('.env')); } catch {}
const dbPath = resolve(process.env.DATABASE_PATH || './server/data/repair-booking.sqlite');
mkdirSync(dirname(dbPath), { recursive: true });
export const db = new DatabaseSync(dbPath);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS appointments (
    id TEXT PRIMARY KEY,
    starts_at TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    appointment_id TEXT NOT NULL REFERENCES appointments(id),
    service_id TEXT NOT NULL CHECK(service_id IN ('phone','laptop')),
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    price_paise INTEGER NOT NULL,
    duration_minutes INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('confirmed','cancelled')),
    access_token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    cancelled_at TEXT
  );
  CREATE TABLE IF NOT EXISTS idempotency_keys (
    key TEXT PRIMARY KEY,
    request_hash TEXT NOT NULL,
    booking_id TEXT NOT NULL REFERENCES bookings(id),
    access_token TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_one_confirmed_booking_per_appointment ON bookings(appointment_id) WHERE status = 'confirmed';
  CREATE INDEX IF NOT EXISTS idx_bookings_token ON bookings(access_token_hash);
`);

export function seedAppointments(now = new Date()) {
  const count = db.prepare('SELECT COUNT(*) AS count FROM appointments').get().count;
  if (count > 0) return { inserted: 0, existing: count };
  const insert = db.prepare('INSERT INTO appointments (id, starts_at, created_at) VALUES (?, ?, ?)');
  const slots = [
    [1, '10:00'], [1, '14:00'], [2, '11:00'],
    [2, '15:00'], [3, '10:30'], [3, '14:30']
  ];
  const today = new Date(now);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const localDate = formatter.format(today);
  const [year, month, day] = localDate.split('-').map(Number);
  // Date arithmetic is anchored to UTC midnight for the calendar date, then
  // the known +05:30 shop offset is applied to form an unambiguous instant.
  const base = new Date(Date.UTC(year, month - 1, day));
  const createdAt = new Date().toISOString();
  for (const [offset, time] of slots) {
    const date = new Date(base.getTime() + offset * 86400000);
    const dateText = `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,'0')}-${String(date.getUTCDate()).padStart(2,'0')}`;
    const [hour, minute] = time.split(':').map(Number);
    const instant = new Date(`${dateText}T${time}:00+05:30`).toISOString();
    insert.run(`slot-${offset}-${time.replace(':','')}`, instant, createdAt);
  }
  return { inserted: slots.length, existing: 0 };
}
