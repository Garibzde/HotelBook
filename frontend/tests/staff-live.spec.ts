import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page, type Response } from '@playwright/test';

test.skip(!process.env.HOTELBOOK_STAFF_E2E, 'Requires an isolated backend with admin and a second hotel');
test.setTimeout(120_000);
const post = (path: string) => (response: Response) => new URL(response.url()).pathname === path && response.request().method() === 'POST';
const password = () => `G7${randomBytes(12).toString('hex')}`;
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const dateIn = (days: number) => { const date = new Date(); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };

async function signIn(page: Page, email: string, pass: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Daxil ol', exact: true }).click();
  await page.getByLabel('E-poçt').fill(email);
  await page.getByLabel('Şifrə').fill(pass);
  const incoming = page.waitForResponse(post('/api/auth/login'));
  await page.getByRole('button', { name: 'Hesaba daxil ol' }).click();
  const result = await incoming;
  expect(result.status()).toBe(200);
  return (await result.json()).data.token as string;
}

async function makePaidBooking(request: APIRequestContext, token: string, roomId: number, day: number, secret: string) {
  const reserve = await request.post('/api/bookings', { headers: auth(token), data: { roomId, checkIn: dateIn(day), checkOut: dateIn(day + 2), guests: 1 } });
  expect(reserve.status()).toBe(201);
  const bookingId = (await reserve.json()).data.id as number;
  const payment = await request.post(`/api/bookings/${bookingId}/pay`, { headers: auth(token) });
  expect(payment.status()).toBe(201);
  const payload = JSON.stringify({ eventId: randomUUID(), paymentId: (await payment.json()).data.id, status: 'PAID' });
  const result = await request.post('/api/payments/webhook', { data: payload, headers: { 'Content-Type': 'application/json', 'X-Payment-Signature': createHmac('sha256', secret).update(payload).digest('hex') } });
  expect(result.status()).toBe(200);
  return bookingId;
}

test('admin manages inventory and assigns manager; manager only manages assigned hotel', async ({ page, request }, info) => {
  const adminPassword = process.env.HOTELBOOK_E2E_ADMIN_PASSWORD!;
  const secret = process.env.HOTELBOOK_E2E_WEBHOOK_SECRET!;
  expect(adminPassword?.length).toBeGreaterThanOrEqual(8);
  expect(secret?.length).toBeGreaterThanOrEqual(32);
  const suffix = info.project.name;
  const hotelName = `Caspian ${suffix} Hotel`;
  const roomName = `Double ${suffix}`;
  const managerEmail = `manager-${randomUUID()}@hotelbook.test`;
  const managerPassword = password();
  const day = { desktop: 40, tablet: 48, mobile: 56 }[suffix] ?? 64;
  const nav = page.getByRole('navigation', { name: 'İdarəetmə naviqasiyası' });
  const dialog = page.getByRole('dialog');
  const adminToken = await signIn(page, 'admin-e2e@hotelbook.test', adminPassword);
  await expect(page.getByText('Admin paneli', { exact: true })).toBeVisible();

  await nav.getByRole('button', { name: 'Otellər' }).click();
  await page.getByRole('button', { name: 'Yeni otel' }).click();
  await dialog.getByLabel('Otelin adı').fill(hotelName);
  await dialog.getByLabel('Şəhər').fill('Baku');
  await dialog.getByLabel('Ünvan').fill('Caspian Street 10');
  const hotelCreated = page.waitForResponse(post('/api/hotels'));
  await dialog.getByRole('button', { name: 'Otel yarat' }).click();
  const hotelResponse = await hotelCreated;
  expect(hotelResponse.status()).toBe(201);
  const hotelId = (await hotelResponse.json()).data.id as number;
  await expect(page.getByText(hotelName, { exact: true })).toBeVisible();

  await page.getByRole('button', { name: `${hotelName} redaktə et` }).click();
  await dialog.getByLabel('Ünvan').fill('Caspian Street 24');
  await dialog.getByRole('button', { name: 'Otel məlumatlarını saxla' }).click();
  await expect(page.getByRole('row').filter({ hasText: hotelName }).getByText('Caspian Street 24', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: `${hotelName} deaktiv et` }).click();
  await dialog.getByRole('button', { name: 'Deaktiv etməyi təsdiqlə' }).click();
  await expect(page.getByText(hotelName, { exact: true })).toHaveCount(0);
  expect((await request.get(`/api/hotels/${hotelId}`)).status()).toBe(404);
  await page.getByText('Deaktiv oteli ID ilə aktivləşdir').click();
  await page.getByLabel('Qeyd ID-si').fill(String(hotelId));
  await page.getByRole('button', { name: 'Aktivləşdir', exact: true }).click();
  await expect(page.getByText(hotelName, { exact: true })).toBeVisible();

  await page.getByRole('button', { name: `${hotelName} şəkil yüklə` }).click();
  await dialog.getByLabel('Şəkil faylları').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+GfG0AAAAASUVORK5CYII=', 'base64') });
  const uploaded = page.waitForResponse(post(`/api/hotels/${hotelId}/images`));
  await dialog.getByRole('button', { name: 'Şəkilləri yüklə' }).click();
  expect((await uploaded).status()).toBe(201);
  await expect(dialog).toHaveCount(0);

  await nav.getByRole('button', { name: 'Otaqlar' }).click();
  await page.getByRole('combobox', { name: 'Otel' }).selectOption(String(hotelId));
  await page.getByRole('button', { name: 'Yeni otaq' }).click();
  await dialog.getByLabel('Otağın adı').fill(roomName);
  await dialog.getByLabel('Otaq nömrəsi').fill('101');
  await dialog.getByLabel('Gecəlik qiymət').fill('120');
  const roomCreated = page.waitForResponse(post(`/api/hotels/${hotelId}/rooms`));
  await dialog.getByRole('button', { name: 'Otaq yarat' }).click();
  const roomResponse = await roomCreated;
  expect(roomResponse.status()).toBe(201);
  const roomId = (await roomResponse.json()).data.id as number;
  await expect(page.getByText(roomName, { exact: true })).toBeVisible();
  const screenshots = process.env.HOTELBOOK_SCREENSHOTS_PATH;
  if (screenshots) await page.screenshot({ path: `${screenshots}/staff-admin-rooms-${suffix}.png`, animations: 'disabled', scale: 'css', fullPage: suffix === 'mobile' });

  await nav.getByRole('button', { name: 'Menecerlər' }).click();
  await page.getByLabel('Ad və soyad').fill(`Manager ${suffix}`);
  await page.getByLabel('E-poçt').fill(managerEmail);
  await page.getByLabel('Şifrə').fill(managerPassword);
  await page.getByRole('combobox', { name: 'Təyin ediləcəyi otel' }).selectOption(String(hotelId));
  const managerCreated = page.waitForResponse(post('/api/admin/managers'));
  await page.getByRole('button', { name: 'Menecer hesabı yarat' }).click();
  const managerResponse = await managerCreated;
  expect(managerResponse.status()).toBe(201);
  expect(await managerResponse.json()).toMatchObject({ data: { role: 'MANAGER', managedHotelId: hotelId } });

  const guestCreated = await request.post('/api/auth/register', { data: { name: `Guest ${suffix}`, email: `guest-${randomUUID()}@hotelbook.test`, password: password() } });
  expect(guestCreated.status()).toBe(201);
  const guestToken = (await guestCreated.json()).data.token as string;
  const ownBooking = await makePaidBooking(request, guestToken, roomId, day, secret);
  const otherBooking = await makePaidBooking(request, guestToken, 1, day, secret);
  expect((await request.get('/api/bookings', { headers: auth(guestToken) })).status()).toBe(403);

  await nav.getByRole('button', { name: 'Rezervasiyalar' }).click();
  await expect(page.getByRole('row').filter({ hasText: `#${ownBooking}` }).filter({ hasText: hotelName })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: `#${otherBooking}` }).filter({ hasText: 'Other Hotel' })).toBeVisible();
  if (screenshots) await page.screenshot({ path: `${screenshots}/staff-admin-${suffix}.png`, animations: 'disabled', scale: 'css', fullPage: suffix === 'mobile' });

  await page.getByRole('button', { name: 'Çıxış et' }).click();
  const managerToken = await signIn(page, managerEmail, managerPassword);
  await expect(page.getByText('Menecer paneli', { exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'Menecerlər' })).toHaveCount(0);
  const ownRow = page.getByRole('row').filter({ hasText: hotelName });
  await expect(ownRow).toContainText('Təsdiqlənib');
  await expect(page.getByRole('row').filter({ hasText: 'Other Hotel' })).toHaveCount(0);
  if (screenshots) await page.screenshot({ path: `${screenshots}/staff-manager-${suffix}.png`, animations: 'disabled', scale: 'css', fullPage: suffix === 'mobile' });
  await ownRow.getByRole('button', { name: 'Girişi qeyd et' }).click();
  await expect(ownRow).toContainText('Giriş edilib');
  await ownRow.getByRole('button', { name: 'Tamamla' }).click();
  await expect(ownRow).toContainText('Tamamlanıb');

  await nav.getByRole('button', { name: 'Otelim' }).click();
  await expect(page.getByText(hotelName, { exact: true }).last()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yeni otel' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: `${hotelName} deaktiv et` })).toHaveCount(0);
  await page.getByRole('button', { name: `${hotelName} redaktə et` }).click();
  await dialog.getByLabel('Ünvan').fill('Manager Street 5');
  await dialog.getByRole('button', { name: 'Otel məlumatlarını saxla' }).click();
  await expect(page.getByText('Manager Street 5', { exact: true })).toBeVisible();
  await nav.getByRole('button', { name: 'Otaqlar' }).click();
  await expect(page.getByRole('combobox', { name: 'Otel' })).toHaveCount(0);
  await page.getByRole('button', { name: `${roomName} redaktə et` }).click();
  await dialog.getByLabel('Gecəlik qiymət').fill('145');
  await dialog.getByRole('button', { name: 'Otağı saxla' }).click();
  await expect(page.getByText('145 ₼', { exact: true })).toBeVisible();

  const managedRoomName = `Manager ${suffix} Room`;
  await page.getByRole('button', { name: 'Yeni otaq' }).click();
  await dialog.getByLabel('Otağın adı').fill(managedRoomName);
  await dialog.getByLabel('Otaq nömrəsi').fill('102');
  await dialog.getByLabel('Gecəlik qiymət').fill('85');
  const managedRoomCreated = page.waitForResponse(post(`/api/hotels/${hotelId}/rooms`));
  await dialog.getByRole('button', { name: 'Otaq yarat' }).click();
  const managedRoomResponse = await managedRoomCreated;
  expect(managedRoomResponse.status()).toBe(201);
  const managedRoomId = (await managedRoomResponse.json()).data.id as number;
  await expect(page.getByText(managedRoomName, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: `${managedRoomName} deaktiv et` }).click();
  await dialog.getByRole('button', { name: 'Deaktiv etməyi təsdiqlə' }).click();
  await expect(page.getByText(managedRoomName, { exact: true })).toHaveCount(0);
  expect((await request.get(`/api/rooms/${managedRoomId}`)).status()).toBe(404);
  await page.getByText('Deaktiv otağı ID ilə aktivləşdir').click();
  await page.getByLabel('Qeyd ID-si').fill(String(managedRoomId));
  await page.getByRole('button', { name: 'Aktivləşdir', exact: true }).click();
  await expect(page.getByText(managedRoomName, { exact: true })).toBeVisible();
  if (screenshots) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${screenshots}/staff-manager-rooms-${suffix}.png`, animations: 'disabled', scale: 'css', fullPage: suffix === 'mobile' });
  }

  expect((await request.put('/api/hotels/1', { headers: auth(managerToken), data: { name: 'Forbidden edit' } })).status()).toBe(404);
  expect((await request.put('/api/rooms/1', { headers: auth(managerToken), data: { name: 'Forbidden edit' } })).status()).toBe(404);
  expect((await request.get(`/api/bookings/${otherBooking}`, { headers: auth(managerToken) })).status()).toBe(404);
  expect((await request.get('/api/bookings', { headers: auth(managerToken) })).status()).toBe(403);
  expect((await request.post('/api/admin/managers', { headers: auth(managerToken), data: {} })).status()).toBe(403);
  expect((await request.get(`/api/bookings/${otherBooking}`, { headers: auth(adminToken) })).status()).toBe(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});
