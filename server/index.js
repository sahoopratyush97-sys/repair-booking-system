import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { seedAppointments } from './db.js';
import { SERVICES, listAvailability, createBooking, getBooking, cancelBooking } from './booking-service.js';

seedAppointments();
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/services', (_req, res) => res.json({ services: Object.values(SERVICES).map(({id,name,priceLabel,durationMinutes}) => ({id,name,price:priceLabel,durationMinutes,disclaimer:'Fixed diagnostic fee. Any repair work is quoted separately.'})) }));
app.get('/api/availability', (_req, res) => res.json({ appointments: listAvailability() }));
app.post('/api/bookings', (req, res) => {
  try {
    const result = createBooking(req.body || {});
    const origin = process.env.APP_ORIGIN || `${req.protocol}://${req.get('host')}`;
    res.status(result.replayed ? 200 : 201).json({
      booking: result.booking,
      bookingUrl: `${origin}/booking/${result.token}`,
      replayed: result.replayed,
      message: result.replayed ? 'This booking was already created.' : 'Your appointment is confirmed.'
    });
  } catch (error) {
    res.status(error.status || 500).json({ error: { code: error.code || 'SERVER_ERROR', message: error.status ? error.message : 'We could not complete that request. Please try again.' } });
  }
});
app.get('/api/bookings/:token', (req, res) => {
  const booking = getBooking(req.params.token);
  if (!booking) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This private booking link is invalid or has expired.' } });
  res.json({ booking });
});
app.post('/api/bookings/:token/cancel', (req, res) => {
  const booking = cancelBooking(req.params.token);
  if (!booking) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This private booking link is invalid or has expired.' } });
  if (booking.status === 'confirmed' && new Date(booking.startsAt) <= new Date())
    return res.status(409).json({ error: { code: 'CANCELLATION_CLOSED', message: 'This appointment has started or passed and can no longer be cancelled online.' }, booking });
  res.json({ booking, message: booking.status === 'cancelled' ? 'Your appointment has been cancelled. The time is available again.' : 'This booking was already cancelled.' });
});

const dist = resolve('dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => req.path.startsWith('/api/') ? next() : res.sendFile(resolve(dist, 'index.html')));
}
const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`Repair booking API listening on http://localhost:${port}`));
