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
    if (path === '/api/bookings/22/pay') return reply({ id: 17, status: 'PENDING', amount: '190' }, 201);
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
  await expect(page.getByText('Bu tarixlərdə boş otaq yoxdur.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: /Gabala Mountain Resort.*Nohur/ }).click();
  await expect(page.getByRole('dialog')).toContainText('5/5');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('guest signs in, reserves, starts payment and cancels', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Standard Double.*otağını seç/ }).click();
  await page.getByLabel('E-poçt').fill(user.email);
  await page.getByLabel('Şifrə').fill('password1');
  await page.getByRole('button', { name: 'Hesaba daxil ol' }).click();
  await page.getByRole('button', { name: 'Rezervasiyanı yarat' }).click();
  await expect(page.getByText('Rezervasiya #22 yaradıldı.')).toBeVisible();
  await page.getByRole('button', { name: 'Test ödənişini başlat' }).click();
  await expect(page.getByText(/Test ödənişi #17 yaradıldı/)).toBeVisible();
  await page.getByRole('button', { name: 'Rezervasiyanı ləğv et' }).click();
  await page.getByRole('button', { name: 'Ləğvi təsdiqlə' }).click();
  await expect(page.getByText('Ləğv edilib')).toBeVisible();
});

test('live API shows catalog and real availability', async ({ page }) => {
  test.skip(!process.env.HOTELBOOK_LIVE_TEST, 'Requires a running backend with seeded inventory');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Boş otaqlar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /otağını seç/ }).first()).toBeVisible();
  await expect(page.locator('.hotel-row').first()).toBeVisible();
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
