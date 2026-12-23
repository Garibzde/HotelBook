import { expect, test, type Page } from '@playwright/test';

const hotel = { id: 2, name: 'Gabala Mountain Resort', city: 'Gabala', address: 'Nohur Lake Road', description: 'Dağlara baxan otel.', stars: 4 };
const room = { id: 6, name: 'Standard Double', type: 'DOUBLE', capacity: 2, pricePerNight: '95', totalPrice: '190.00', nights: 2, description: null, hotel };
const user = { id: 10, name: 'Demo Guest', email: 'guest@example.com', role: 'USER' };

async function mockApi(page: Page) {
  let booking: { id: number; status: string; checkIn: string; checkOut: string; guests: number; totalPrice: string; expiresAt: string; room: typeof room } | undefined;
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const reply = (data: unknown, status = 200) => route.fulfill({ status, json: { success: true, data } });
    if (path === '/api/hotels') return reply([hotel]);
    if (path === '/api/hotels/2/reviews') return reply([{ id: 1, rating: 5, comment: 'Sakit otel', createdAt: '2026-11-02T10:00:00Z', author: 'Leyla Guest' }]);
    if (path === '/api/hotels/2') return reply({ ...hotel, images: [], reviewCount: 1, averageRating: 5 });
    if (path === '/api/rooms/available') return reply(url.searchParams.get('city') === 'Baku' ? [] : [room]);
    if (path === '/api/auth/login') return reply({ token: 'playwright-token', user });
    if (path === '/api/auth/me') return reply(user);
    if (path === '/api/bookings' && request.method() === 'POST') {
      expect(request.headers().authorization).toBe('Bearer playwright-token');
      const { checkIn, checkOut, guests, roomId } = request.postDataJSON();
      expect(roomId).toBe(room.id);
      booking = { id: 22, status: 'PENDING', checkIn, checkOut, guests, totalPrice: '190', expiresAt: new Date(Date.now() + 600_000).toISOString(), room };
      return reply(booking, 201);
    }
    if (path === '/api/bookings/my') return reply(booking ? [booking] : []);
    if (path === '/api/bookings/22/pay/card' && booking) {
      if (request.postDataJSON().cardNumber.startsWith('4000')) return route.fulfill({ status: 400, json: { success: false, message: 'Card was declined' } });
      booking.status = 'CONFIRMED';
      return reply({ id: 17, status: 'PAID', amount: '190', confirmationEmailQueued: true });
    }
    if (path === '/api/bookings/22/cancel' && booking) { booking.status = 'CANCELLED'; return reply(booking); }
    return route.fulfill({ status: 404, json: { success: false, message: 'Unknown test endpoint' } });
  });
}

test('destination search, empty state and hotel details', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Qalacağın yeri/);
  const response = page.waitForRequest((req) => req.url().includes('/rooms/available') && req.url().includes('city=Baku'));
  await page.getByRole('button', { name: /Bakı Xəzər sahili/ }).click();
  await response;
  await expect(page.getByText('Bu şəhərdə hələ aktiv otel yoxdur.')).toBeVisible();
  await expect(page.getByText('Bu tarixlərdə boş otaq yoxdur.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Bütün şəhərlər' }).click();
  await page.getByRole('button', { name: 'Gabala Mountain Resort haqqında ətraflı' }).click();
  await expect(page.getByRole('dialog')).toContainText('5/5');
  await expect(page.getByRole('dialog')).toContainText('Sakit otel');
  await expect(page.getByRole('dialog').getByRole('img', { name: '5 ulduzdan 5' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('hotels come before rooms and the full list opens on request', async ({ page }) => {
  await mockApi(page);
  const names = Array.from({ length: 8 }, (_, index) => `Hotel ${index + 1}`);
  await page.route('**/api/hotels?*', (route) => {
    expect(new URL(route.request().url()).searchParams.get('order')).toBe('asc');
    return route.fulfill({ json: { success: true, data: names.map((name, index) => ({ ...hotel, id: index + 1, name })) } });
  });
  await page.goto('/');
  const cards = page.locator('.hotel-card');
  await expect(cards).toHaveCount(6);
  await expect(page.locator('main section[id]').evaluateAll((items) => items.map(({ id }) => id))).resolves.toEqual(['destinations', 'hotels', 'rooms']);
  await page.getByRole('button', { name: 'Bütün otelləri göstər (8)' }).click();
  await expect(cards).toHaveCount(8);
  await page.getByRole('button', { name: 'Daha az göstər' }).click();
  await expect(cards).toHaveCount(6);
});

test('choosing a city lists its hotels and choosing a hotel shows only its rooms', async ({ page }) => {
  await mockApi(page);
  const other = { ...hotel, id: 3, name: 'Quba Lodge', city: 'Quba' };
  const second = { ...hotel, id: 4, name: 'Gabala Inn' };
  await page.route('**/api/hotels?*', (route) => route.fulfill({ json: { success: true, data: [second, hotel, other] } }));
  await page.goto('/');
  const cards = page.locator('.hotel-card');
  await expect(cards).toHaveCount(3);
  await page.getByRole('button', { name: /^Qəbələ/ }).click();
  await expect(page.getByRole('heading', { name: 'Qəbələ otelləri' })).toBeInViewport();
  await expect(cards).toHaveCount(2);

  const hotelParam = (value: string | null) => page.waitForRequest((req) => {
    const url = new URL(req.url());
    return url.pathname === '/api/rooms/available' && url.searchParams.get('hotelId') === value;
  });
  const chosen = hotelParam('2');
  await page.getByRole('button', { name: 'Gabala Mountain Resort otelinin otaqlarına bax' }).click();
  await chosen;
  await expect(page.getByRole('heading', { name: 'Gabala Mountain Resort: boş otaqlar' })).toBeInViewport();
  await expect(page.locator('.hotel-card.selected')).toHaveCount(1);

  const dates = hotelParam('2');
  await page.getByRole('combobox', { name: 'Qonaqlar' }).selectOption('1');
  await page.getByRole('button', { name: 'Otaq axtar' }).click();
  await dates;

  const cleared = hotelParam(null);
  await page.getByRole('button', { name: 'Başqa otel seç' }).click();
  await cleared;
  await expect(page.locator('.hotel-card.selected')).toHaveCount(0);
  await expect(cards).toHaveCount(2);
});

test('regional destinations show their photo and search by city', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.locator('.destination-card')).toHaveCount(8);
  for (const [name, city] of [['Lənkəran', 'Lankaran'], ['Şuşa', 'Shusha'], ['İsmayıllı', 'Ismayilli'], ['Qax', 'Qakh'], ['Quba', 'Quba']]) {
    const card = page.locator('.destination-card').filter({ has: page.getByText(name, { exact: true }) });
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(500);
    const searched = page.waitForRequest((req) => new URL(req.url()).searchParams.get('city') === city);
    await card.click();
    await searched;
    await expect(page.getByRole('heading', { name: `${name} otelləri` })).toBeInViewport();
  }
});

test('guest signs in, reserves, pays with a test card and cancels', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Standard Double.*otağını seç/ }).click();
  await page.getByLabel('E-poçt').fill(user.email);
  await page.getByLabel('Şifrə').fill('password1');
  await page.getByRole('button', { name: 'Hesaba daxil ol' }).click();
  await page.getByRole('button', { name: 'Rezervasiyanı yarat' }).click();
  await expect(page.getByText('Rezervasiya #22 yaradıldı.')).toBeVisible();
  await page.getByRole('button', { name: 'Kartla ödə' }).click();
  const submit = page.getByRole('button', { name: '190 ₼ ödə' });
  let cardRequests = 0;
  page.on('request', (req) => { if (req.url().endsWith('/pay/card')) cardRequests++; });
  await page.getByLabel('Kart nömrəsi').fill('4111111111111111');
  await page.getByLabel('Kart sahibinin adı').fill('Demo Guest');
  await page.getByLabel('Bitmə tarixi').fill('1299');
  await page.getByLabel('CVC').fill('123');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Yalnız test kartı');
  expect(cardRequests).toBe(0);
  await page.getByLabel('Kart nömrəsi').fill('4000000000000002');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Kart rədd edildi');
  await page.getByLabel('Kart nömrəsi').fill('4242424242424242');
  await expect(page.getByLabel('Kart nömrəsi')).toHaveValue('4242 4242 4242 4242');
  await submit.click();
  await expect(page.getByText(/Ödəniş uğurludur: 190 ₼.*QR kod guest@example.com/)).toBeVisible();
  await expect(page.getByText('Təsdiqlənib', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kartla ödə' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Rezervasiyanı ləğv et' }).click();
  await page.getByRole('button', { name: 'Ləğvi təsdiqlə' }).click();
  await expect(page.getByText('Ləğv edilib')).toBeVisible();
});

test('guest requests a reset link and sets a new password from it', async ({ page }) => {
  await mockApi(page);
  let attempts = 0;
  await page.route('**/api/auth/forgot-password', (route) => {
    expect(route.request().postDataJSON()).toEqual({ email: user.email });
    return route.fulfill({ json: { success: true, data: null } });
  });
  await page.route('**/api/auth/reset-password', (route) => {
    expect(route.request().postDataJSON()).toEqual({ token: 'abc.def-1.ghi_2', password: 'NewPassword456' });
    return ++attempts === 1
      ? route.fulfill({ status: 400, json: { success: false, message: 'Password reset link is invalid or expired' } })
      : route.fulfill({ json: { success: true, data: null } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Daxil ol', exact: true }).click();
  await page.getByRole('button', { name: 'Şifrəni unutmusan?' }).click();
  await page.getByLabel('E-poçt').fill(user.email);
  await page.getByRole('button', { name: 'Bərpa linki göndər' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'bərpa linki göndərildi' })).toBeVisible();

  await page.goto('/#reset=abc.def-1.ghi_2');
  await expect(page.getByRole('heading', { name: 'Yeni şifrə' })).toBeVisible();
  expect(page.url()).not.toContain('reset');
  const submit = page.getByRole('button', { name: 'Şifrəni dəyiş' });
  await page.getByRole('textbox', { name: 'Yeni şifrə' }).fill('NewPassword456');
  await page.getByLabel('Şifrəni təkrarla').fill('Different456');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Şifrələr eyni deyil');
  expect(attempts).toBe(0);
  await page.getByLabel('Şifrəni təkrarla').fill('NewPassword456');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Link etibarsızdır');
  await submit.click();
  await expect(page.getByText('Şifrən dəyişdirildi.', { exact: false })).toBeVisible();
  await page.getByLabel('E-poçt').fill(user.email);
  await page.getByLabel('Şifrə').fill('NewPassword456');
  await page.getByRole('button', { name: 'Hesaba daxil ol' }).click();
  await expect(page.getByRole('heading', { name: 'Rezervasiyalarım' })).toBeVisible();
});

test('guest reviews a completed stay once', async ({ page }) => {
  await mockApi(page);
  const stay = { checkIn: '2026-11-01', checkOut: '2026-11-03', guests: 2, totalPrice: '190', expiresAt: null, room, review: null };
  await page.route('**/api/bookings/my?*', (route) => route.fulfill({ json: { success: true, data: [{ ...stay, id: 31, status: 'COMPLETED' }, { ...stay, id: 32, status: 'CANCELLED' }] } }));
  await page.route('**/api/bookings/31/review', (route) => {
    const body = route.request().postDataJSON();
    expect(body).toEqual({ rating: 4, comment: 'Mənzərə əladır' });
    return route.fulfill({ status: 201, json: { success: true, data: { id: 5, bookingId: 31, ...body } } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Rezervasiyalar', exact: true }).click();
  await page.getByLabel('E-poçt').fill(user.email);
  await page.getByLabel('Şifrə').fill('password1');
  await page.getByRole('button', { name: 'Hesaba daxil ol' }).click();
  await expect(page.getByRole('button', { name: 'Rəy yaz' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Rəy yaz' }).click();
  await page.getByRole('button', { name: 'Rəyi göndər' }).click();
  await expect(page.getByRole('alert')).toContainText('Ulduz sayını seç');
  await page.getByRole('radio', { name: '4 ulduz' }).check();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByLabel(/^Rəyin/).fill('  Mənzərə əladır ');
  if (process.env.HOTELBOOK_SCREENSHOTS_PATH) await page.screenshot({ path: `${process.env.HOTELBOOK_SCREENSHOTS_PATH}/review-${test.info().project.name}.png`, animations: 'disabled', scale: 'css' });
  await page.getByRole('button', { name: 'Rəyi göndər' }).click();
  await expect(page.locator('.own-review')).toContainText('Mənzərə əladır');
  await expect(page.getByRole('button', { name: 'Rəy yaz' })).toHaveCount(0);
});

test('live API shows catalog and real availability', async ({ page }) => {
  test.skip(!process.env.HOTELBOOK_LIVE_TEST, 'Requires a running backend with seeded inventory');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Boş otaqlar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /otağını seç/ }).first()).toBeVisible();
  await expect(page.locator('.hotel-card').first()).toBeVisible();
  await expect(page.locator('#rooms .section-heading p')).toHaveText(/\d+ [a-zəüıöşçğ]+ – \d+ [a-zəüıöşçğ]+ · 2 qonaq/u);
  await expect(page.locator('.hero-photo img')).toHaveJSProperty('complete', true);
  expect(await page.locator('.hero-photo img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(500);
  const path = process.env.HOTELBOOK_SCREENSHOTS_PATH;
  if (path) {
    const name = test.info().project.name;
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images, (image) => { image.loading = 'eager'; return image.decode().catch(() => undefined); })); });
    await page.screenshot({ path: `${path}/${name}.png`, fullPage: true, animations: 'disabled' });
    await page.screenshot({ path: `${path}/${name}-viewport.png`, animations: 'disabled', scale: 'css' });
  }
});
