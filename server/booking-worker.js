import { parentPort, workerData } from 'node:worker_threads';
try {
  const { createBooking } = await import('./booking-service.js');
  const result = createBooking(workerData);
  parentPort.postMessage({ ok: true, reference: result.booking.reference });
} catch (error) {
  parentPort.postMessage({ ok: false, code: error.code || 'ERROR' });
}
