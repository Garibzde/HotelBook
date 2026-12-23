import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test, type Response } from '@playwright/test';

test.skip(!process.env.HOTELBOOK_PAYMENT_E2E, 'Requires an isolated real backend');

const isPost = (path: string) => (response: Response) =>
  new URL(response.url()).pathname === path && response.request().method() === 'POST';

function dateIn(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test('registers, reserves and pays with a test card against the real API', async ({ page, request }, info) => {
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

  await page.getByRole('button', { name: 'Kartla ödə' }).click();
  await page.getByLabel('Kart nömrəsi').fill('4242424242424242');
  await page.getByLabel('Kart sahibinin adı').fill('HotelBook E2E');
  await page.getByLabel('Bitmə tarixi').fill('1299');
  await page.getByLabel('CVC').fill('123');
  const screenshots = process.env.HOTELBOOK_SCREENSHOTS_PATH;
  if (screenshots) await page.screenshot({ path: `${screenshots}/payment-card-${info.project.name}.png`, animations: 'disabled', scale: 'css' });
  const charged = page.waitForResponse(isPost(`/api/bookings/${booking.id}/pay/card`));
  await page.getByRole('button', { name: /₼ ödə$/ }).click();
  const paymentResponse = await charged;
  expect(paymentResponse.status()).toBe(200);
  const { data: payment } = await paymentResponse.json() as { data: { status: string; amount: string } };
  expect(payment.status).toBe('PAID');
  expect(payment.amount).toBe(booking.totalPrice);

  await expect(page.getByText(/Ödəniş uğurludur/)).toBeVisible();
  await expect(page.getByText('Təsdiqlənib', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kartla ödə' })).toHaveCount(0);
  const saved = await request.get(`/api/bookings/${booking.id}`, { headers: { Authorization: `Bearer ${token}` } });
  expect(saved.status()).toBe(200);
  expect(await saved.json()).toMatchObject({ data: { id: booking.id, status: 'CONFIRMED' } });

  await page.reload();
  await page.getByRole('button', { name: 'Rezervasiyalar', exact: true }).click();
  await expect(page.getByText('Təsdiqlənib', { exact: true })).toBeVisible();
  if (screenshots) await page.screenshot({ path: `${screenshots}/payment-confirmed-${info.project.name}.png`, animations: 'disabled', scale: 'css' });
});
