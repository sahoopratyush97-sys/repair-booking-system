import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

const dir = mkdtempSync(join(tmpdir(), 'goodwell-test-'));
process.env.DATABASE_PATH = join(dir, 'test.sqlite');
let db, seedAppointments, createBooking, listAvailability, getBooking, cancelBooking;
before(async () => {
  ({ db, seedAppointments } = await import('./db.js'));
  ({ createBooking, listAvailability, getBooking, cancelBooking } = await import('./booking-service.js'));
  seedAppointments();
});
after(() => { try { db.close(); } catch {} rmSync(dir, { recursive: true, force: true }); });
const key = () => crypto.randomUUID();
const details = (appointmentId, idempotencyKey = key()) => ({ serviceId:'phone', name:'Test Customer', email:'test@example.com', appointmentId, idempotencyKey });

test('seeds six future appointments and only one customer can claim a slot', () => {
  const available = listAvailability();
  assert.equal(available.length, 6);
  const slot = available[0].id;
  const attempts = [details(slot), details(slot)];
  const results = attempts.map(input => { try { return createBooking(input); } catch (e) { return e; } });
  assert.equal(results.filter(x => x.booking).length, 1);
  assert.equal(results.filter(x => x.code === 'SLOT_CONFLICT').length, 1);
  assert.equal(listAvailability().some(x => x.id === slot), false);
});

test('replenishes the rolling appointment window without duplicating slots', () => {
  const nextWindow = new Date(Date.now() + 10 * 86400000);
  assert.equal(seedAppointments(nextWindow).inserted, 6);
  assert.equal(seedAppointments(nextWindow).inserted, 0);
  assert.equal(listAvailability(nextWindow.toISOString()).length, 6);
});


test('two independent workers racing for the same final appointment produce exactly one booking', async () => {
  const slot = listAvailability()[0].id;
  const runWorker = payload => new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./booking-worker.js', import.meta.url), { workerData: payload, env: { ...process.env, DATABASE_PATH: join(dir, 'test.sqlite') } });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', code => { if (code !== 0) reject(new Error(`Worker exited with ${code}`)); });
  });
  const outcomes = await Promise.all([runWorker(details(slot)), runWorker(details(slot))]);
  assert.equal(outcomes.filter(x => x.ok).length, 1);
  assert.equal(outcomes.filter(x => x.code === 'SLOT_CONFLICT').length, 1);
});

test('same idempotency key and same payload replays the original booking and private token', () => {
  const slot = listAvailability()[0].id;
  const input = details(slot);
  const first = createBooking(input);
  const retry = createBooking(input);
  assert.equal(retry.replayed, true);
  assert.equal(retry.booking.reference, first.booking.reference);
  assert.equal(retry.token, first.token);
  assert.equal(listAvailability().some(x => x.id === slot), false);
});

test('reusing an idempotency key with changed payload is rejected', () => {
  const slotA = listAvailability()[0].id;
  const slotB = listAvailability()[1].id;
  const input = details(slotA);
  createBooking(input);
  assert.throws(() => createBooking({ ...input, appointmentId: slotB }), e => e.code === 'IDEMPOTENCY_MISMATCH');
});

test('private token reads booking; cancellation updates state and releases the appointment', () => {
  const slot = listAvailability()[0].id;
  const result = createBooking(details(slot));
  assert.equal(getBooking(result.token).status, 'confirmed');
  const cancelled = cancelBooking(result.token);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(getBooking(result.token).status, 'cancelled');
  assert.equal(listAvailability().some(x => x.id === slot), true);
  const rebooked = createBooking(details(slot));
  assert.equal(rebooked.booking.status, 'confirmed');
});

test('invalid customer input is rejected before any booking is written', () => {
  const slot = listAvailability()[0].id;
  const before = listAvailability().length;
  assert.throws(() => createBooking({ ...details(listAvailability()[0].id), email:'not-an-email' }), e => e.code === 'INVALID_EMAIL');
  assert.equal(listAvailability().length, before);
});
