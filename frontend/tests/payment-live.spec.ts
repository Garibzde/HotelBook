import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { expect, test, type Response } from '@playwright/test';

test.skip(!process.env.HOTELBOOK_PAYMENT_E2E, 'Requires an isolated real backend and a webhook signing key');

const isPost = (path: string) => (response: Response) =>
  new URL(response.url()).pathname === path && response.request().method() === 'POST';

function dateIn(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test('registers, reserves and displays confirmation from a real signed webhook', async ({ page, request }, info) => {
  const secret = process.env.HOTELBOOK_E2E_WEBHOOK_SECRET;
  expect(secret?.length, 'Set the isolated backend webhook signing key').toBeGreaterThanOrEqual(32);
  const suffix = { desktop: 15, tablet: 23, mobile: 31 }[info.project.name] ?? 39;

  await page.goto('/');
  await page.getByRole('button', { name: 'Daxil ol', exact: true }).click();
  await page.getByRole('button', { name: 'Qeydiyyat', exact: true }).click();
  await page.getByLabel('Ad və soyad').fill('HotelBook E2E');
  await page.getByLabel('E-poçt').fill(`live-${randomUUID()}@hotelbook.test`);
  await page.getByLabel('Şifrə').fill(`G7${randomBytes(12).toString('hex')}`);
  const registered = page.waitForResponse(isPost('/api/auth/register'));
  await page.getByRole('button', { name: 'Hesab yarat' }).click();
  const account = await registered;
  expect(account.status()).toBe(201);
  const { data: { token } } = await account.json() as { data: { token: string } };
  await expect(page.getByRole('heading', { name: 'Rezervasiyalarım' })).toBeVisible();
  await page.getByRole('button', { name: 'Pəncərəni bağla' }).click();

  await page.getByRole('combobox', { name: 'İstiqamət', exact: true }).selectOption('Baku');
  await page.getByLabel('Giriş').fill(dateIn(suffix));
  await page.getByLabel('Çıxış').fill(dateIn(suffix + 2));
  const searched = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/api/rooms/available' && url.searchParams.get('checkIn') === dateIn(suffix);
  });
  await page.getByRole('button', { name: 'Otaq axtar' }).click();
  expect((await searched).ok()).toBe(true);
  await page.getByRole('button', { name: /otağını seç/ }).first().click();
  const reserved = page.waitForResponse(isPost('/api/bookings'));
  await page.getByRole('button', { name: 'Rezervasiyanı yarat' }).click();
  const reservation = await reserved;
  expect(reservation.status()).toBe(201);
  const { data: booking } = await reservation.json() as { data: { id: number; status: string; totalPrice: string } };
  expect(booking.status).toBe('PENDING');
  await expect(page.getByText(`Rezervasiya #${booking.id} yaradıldı.`)).toBeVisible();

  const started = page.waitForResponse(isPost(`/api/bookings/${booking.id}/pay`));
  await page.getByRole('button', { name: 'Test ödənişini başlat' }).click();
  const paymentResponse = await started;
  expect(paymentResponse.status()).toBe(201);
  const { data: payment } = await paymentResponse.json() as { data: { id: number; status: string; amount: string } };
  expect(payment.status).toBe('PENDING');
  expect(payment.amount).toBe(booking.totalPrice);
  await expect(page.getByText(`Test ödənişi #${payment.id} yaradıldı.`, { exact: false })).toBeVisible();

  const payload = JSON.stringify({ eventId: randomUUID(), paymentId: payment.id, status: 'PAID' });
  const signature = createHmac('sha256', secret!).update(payload).digest('hex');
  const webhook = () => request.post('/api/payments/webhook', {
    data: payload,
    headers: { 'Content-Type': 'application/json', 'X-Payment-Signature': signature },
  });
  const processed = await webhook();
  expect(processed.status()).toBe(200);
  expect(await processed.json()).toMatchObject({ data: { duplicate: false } });
  const repeated = await webhook();
  expect(repeated.status()).toBe(200);
  expect(await repeated.json()).toMatchObject({ data: { duplicate: true } });

  await page.getByRole('button', { name: 'Rezervasiyaları yenilə' }).click();
  await expect(page.getByText('Təsdiqlənib', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Test ödənişini başlat' })).toHaveCount(0);
  const saved = await request.get(`/api/bookings/${booking.id}`, { headers: { Authorization: `Bearer ${token}` } });
  expect(saved.status()).toBe(200);
  expect(await saved.json()).toMatchObject({ data: { id: booking.id, status: 'CONFIRMED' } });

  await page.reload();
  await page.getByRole('button', { name: 'Rezervasiyalar', exact: true }).click();
  await expect(page.getByText('Təsdiqlənib', { exact: true })).toBeVisible();
  const screenshots = process.env.HOTELBOOK_SCREENSHOTS_PATH;
  if (screenshots) await page.screenshot({ path: `${screenshots}/payment-confirmed-${info.project.name}.png`, animations: 'disabled', scale: 'css' });
});
