# HotelBook backend

## HotelBook frontend

React və TypeScript interfeysi Azərbaycan dilində istiqamət və otaq axtarışını, hesabı, rezervasiyaları və mock ödənişin başladılmasını dəstəkləyir. Otel siyahısı və qiymətlər mövcud REST API-dən gəlir. İstiqamət illüstrasiyaları yaradılmış editor foto üslublu vizuallardır.

Backend işə düşdükdən sonra **`frontend` qovluğunda**:

```powershell
npm ci
npm run dev
```

[Frontend](http://127.0.0.1:5173) standart olaraq `/api` və `/uploads` sorğularını `http://localhost:5000` ünvanına yönləndirir. Fərqli port üçün `frontend/.env.local` faylında `HOTELBOOK_API_ORIGIN` təyin et. Statik production hosting-də bu yolları reverse proxy ilə backend-ə yönləndir və ya build zamanı `VITE_API_ORIGIN` təyin et. İkinci halda backend-in `CORS_ORIGIN` ayarına frontend ünvanını əlavə et.

İnterfeys mock ödənişi başladır və ödəniş ID-sini göstərir. Demo təsdiqi aşağıdakı imzalı webhook addımı ilə göndərilir. Sonra rezervasiyaların siyahısını yenilə.

`ADMIN` və `MANAGER` hesabları giriş etdikdə idarəetmə paneli açılır. Admin otelləri, otaqları, rezervasiyaları və menecer hesablarının yaradılmasını idarə edir. Menecer yalnız təyin edilmiş otelin məlumatlarına, otaqlarına və rezervasiyalarına aid idarəetmə əməliyyatlarını görür. Açıq API siyahılarında deaktiv qeydlər görünmədiyi üçün statusu bərpa etmək üçün paneldə həmin qeydin ID-sini daxil etmək olar.

**`frontend` qovluğunda** yoxlamalar:

```powershell
npm run lint
npm run typecheck
npx playwright install chromium
npm test
npm run build
```

Canlı backend və demo otelləri hazırdırsa, Playwright testləri üçün eyni qovluqda `$env:HOTELBOOK_LIVE_TEST = '1'` təyin et. Bu əlavə yoxlama canlı API-dən mövcud otelləri və otaqları oxuyur.

## Backend

HotelBook çox otelli rezervasiya REST API-sidir. `USER` boş otaq axtarır, rezervasiya edir və mock ödəniş başladır. `MANAGER` yalnız təyin olunduğu oteli idarə edir. `ADMIN` otelləri və menecer hesablarını idarə edir.

Node.js 24, Express 5, TypeScript, PostgreSQL 16, Prisma 7, Zod 4, JWT və Vitest istifadə olunur. Əsas əlaqələr [ER diaqramında](docs/er.png), ödəniş hadisələri daxil olmaqla aktual modellər [Prisma sxemində](backend/prisma/schema.prisma), biznes qaydaları isə [layihə planında](docs/capstone-plan.md) göstərilir.

## Lokal konfiqurasiya

PowerShell-də **`backend` qovluğunda** aşağıdakı bloku işə sal. Əmr yalnız `.env` faylı mövcud olmayanda onu yaradır və iki fərqli açarı ekrana çıxarmadan fayla yazır.

```powershell
if (-not (Test-Path .env)) {
  $jwtKey = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
  $webhookKey = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
  $config = Get-Content .env.example -Raw
  $config = $config -replace '(?m)^JWT_SECRET=.*$', "JWT_SECRET=$jwtKey"
  $config = $config -replace '(?m)^PAYMENT_WEBHOOK_SECRET=.*$', "PAYMENT_WEBHOOK_SECRET=$webhookKey"
  Set-Content -LiteralPath .env -Value $config -Encoding utf8
}
```

Mövcud `.env` istifadə edirsənsə, `DATABASE_URL`, `JWT_SECRET` və `PAYMENT_WEBHOOK_SECRET` dəyərlərini yoxla. Hər iki açar ən az 32 simvol olmalıdır. `.env` faylını Git-ə əlavə etmə. `PAYMENT_WINDOW_MINUTES` ödəniş müddətidir və standart dəyəri 15 dəqiqədir.

## Docker ilə işə salmaq

Docker Desktop işlək vəziyyətdə olmalıdır. **Reponun kök qovluğunda**:

```powershell
docker compose up --build -d
docker compose ps -a
curl.exe -fsS http://localhost:5000/api/health
```

Compose əvvəl PostgreSQL-i qaldırır, sonra bir dəfə `prisma migrate deploy` işlədir. API yalnız migration uğurla bitəndən sonra başlayır. `migrate` servisi üçün `Exited (0)` normaldır. PostgreSQL və yüklənən şəkillər ayrı volume-larda saxlanılır. **Kök qovluqda** `docker compose down` servisləri dayandırır. Volume-ları silən `-v` seçimi verilənlər bazasını və şəkilləri də silir.

Lokal standart port API üçün `5000`, PostgreSQL üçün `5433`-dür. Compose daxilində API PostgreSQL-ə `postgres:5432` ilə qoşulur. Lokal standart DB girişlərini dəyişəndə Compose üçün `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` və `DOCKER_DATABASE_URL` dəyərlərini birlikdə konfiqurasiya et. Standart girişlər lokal demo üçündür.

## Node.js ilə lokal inkişaf

**Kök qovluqda** yalnız PostgreSQL-i işə sal:

```powershell
docker compose up -d postgres
```

**`backend` qovluğunda**:

```powershell
npm ci
npm exec -- prisma generate
npm exec -- prisma migrate deploy
npm run dev
```

Demo məlumatı lazımdırsa, **yalnız lokal demo bazasında** və **`backend` qovluğunda** `npm exec -- prisma db seed` işlət. **Seed mövcud otel, istifadəçi, rezervasiya, ödəniş və rəy məlumatlarını silir.**

Mövcud məlumatı silmədən Lənkəran, Şuşa, İsmayıllı, Qax və Quba üçün demo otelləri əlavə etmək istəyirsənsə, `backend` qovluğunda `npm run db:add-hotels` işlət. Artıq mövcud olan otellər təkrar yaradılmır.

## Test kartı ilə ödəniş

Frontend-də rezervasiyanın yanında **Kartla ödə** düyməsini bas və test kartını yaz. Gələcək bitmə tarixi və istənilən 3 rəqəmli CVC işləyir. Həqiqi pul çıxılmır, kart məlumatı saxlanılmır və başqa kart nömrələri qəbul olunmur.

| Kart | Nəticə |
|---|---|
| `4242 4242 4242 4242`, `5555 5555 5555 4444` | Ödəniş `PAID`, rezervasiya `CONFIRMED` olur |
| `4000 0000 0000 0002` | Kart rədd edilir, başqa kartla yenidən cəhd etmək olar |

API ünvanı: `POST /api/bookings/{id}/pay/card`. İmzalı webhook ilə təsdiq aşağıdakı kimi işləməyə davam edir.

## Swagger və mock ödəniş demosu

- [Swagger UI](http://localhost:5000/docs)
- [OpenAPI JSON](http://localhost:5000/openapi.json)
- [Health endpoint](http://localhost:5000/api/health)

1. Swagger-də `POST /auth/register` və ya `POST /auth/login` çağır. Cavabdakı JWT-ni **Authorize** düyməsi ilə daxil et.
2. `GET /rooms/available` ilə tarix və qonaq sayına görə otaq tap. Mövcud otel və otaqları lokal demo seed-i ilə yarada bilərsən.
3. `POST /bookings` ilə rezervasiya et. `data.id` rezervasiya ID-sidir. `expiresAt` ödəniş müddətinin bitdiyi vaxtı göstərir.
4. `POST /bookings/{id}/pay` çağır. İlk sorğu `201`, təkrar `PENDING` sorğu `200` qaytarır. Bu cavabdakı `data.id` ödəniş ID-sidir.
5. **`backend` qovluğunda** PowerShell-də aşağıdakı nümunəni işə sal. `42` yerinə ödəniş ID-ni, `$baseUrl` üçün lazım olsa öz portunu yaz. Skript açarı ekrana çıxarmır.

```powershell
$baseUrl = 'http://localhost:5000'
$paymentId = 42
$body = @{ eventId = [guid]::NewGuid().ToString(); paymentId = $paymentId; status = 'PAID' } | ConvertTo-Json -Compress
$secretLine = Get-Content .env | Where-Object { $_ -match '^PAYMENT_WEBHOOK_SECRET=' } | Select-Object -First 1
if (-not $secretLine) { throw 'PAYMENT_WEBHOOK_SECRET is missing from .env' }
$secret = $secretLine.Substring('PAYMENT_WEBHOOK_SECRET='.Length).Trim().Trim('"').Trim("'")
$bytes = [Text.Encoding]::UTF8.GetBytes($body)
$hmac = [Security.Cryptography.HMACSHA256]::new([Text.Encoding]::UTF8.GetBytes($secret))
try {
  $signature = ([BitConverter]::ToString($hmac.ComputeHash($bytes))).Replace('-', '').ToLowerInvariant()
} finally {
  $hmac.Dispose()
}
$request = @{
  Uri = "$baseUrl/api/payments/webhook"
  Method = 'Post'
  ContentType = 'application/json'
  Headers = @{ 'X-Payment-Signature' = $signature }
  Body = $bytes
}
Invoke-RestMethod @request
```

İlk webhook `200` və `duplicate: false` qaytarır. **Eyni PowerShell sessiyasında və qovluqda** `Invoke-RestMethod @request` əmrini təkrar işlətsən, `duplicate: true` görəcəksən. Swagger-də `GET /bookings/{id}` ilə statusun `CONFIRMED` olduğunu yoxla.

| Hadisə | Nəticə |
|---|---|
| İmza və ya JSON sahələri etibarsızdır | `400` |
| Ödəniş tapılmır | `404` |
| `eventId` fərqli məzmunla yenidən göndərilir və ya ödəniş pəncərəsi bitib | `409` |
| `FAILED` hadisəsi qəbul edilir | Ödəniş `FAILED` olur. Rezervasiya ləğv edilənədək və ya vaxtı bitənədək `PENDING` qalır. Həmin rezervasiyada təkrar ödəniş başlanmır. |
| Ödəniş pəncərəsi bağlanır | Otaq yenidən axtarışda görünür. Server təxminən hər 60 saniyədə vaxtı bitmiş rezervasiyaları ləğv edir. |

Yeni rezervasiyanı yalnız uğurlu mock ödəniş təsdiqləyir. Əl ilə təsdiq ödənişi və deadline-ı olmayan köhnə rezervasiyalar üçündür. Ödənilmiş mock rezervasiya girişdən əvvəl ləğv ediləndə ödəniş `REFUNDED` olur. Bu demo pul köçürmür.

## Gmail ilə QR təsdiq məktubu

Gmail göndərişini aktivləşdirdikdən sonra yeni rezervasiya `CONFIRMED` statusuna keçəndə hesabın e-poçt ünvanına otel, otaq nömrəsi, tarixlər, məbləğ və unikal rezervasiya QR kodu olan məktub göndərilir. QR kodun məzmunu yalnız `bookingCode` dəyəridir.

1. Göndərən Google hesabında ikiaddımlı doğrulamanı aktiv et və [App Password](https://myaccount.google.com/apppasswords) yarat. Google-un [App Password təlimatı](https://support.google.com/accounts/answer/185833) əlavə məlumat verir.
2. `backend/.env` faylında aşağıdakı dəyərləri doldur. Gizli açar yalnız lokal `.env` faylında qalmalıdır.

   ```dotenv
   BOOKING_EMAIL_ENABLED=true
   GMAIL_ADDRESS=your-sender@gmail.com
   GMAIL_APP_PASSWORD=your-16-character-app-password
   ```

3. Docker istifadə edirsənsə, **repo kökündə** `docker compose up --build -d` işlət. Lokal Node.js istifadə edirsənsə, **`backend` qovluğunda** `npm ci` və `npm exec -- prisma migrate deploy`, `npm exec -- prisma generate` əmrlərini işlət və `npm run dev` ilə serveri aç.
4. Frontend-də öz e-poçt ünvanınla yeni hesab yarat, rezervasiya et və test kartı ilə ödə. E-poçtun həmin ünvana gəlməsini gözlə. Göndəriş növbəsi təxminən hər 15 saniyədə yoxlanılır.

Məktub növbəsi rezervasiya təsdiqi ilə eyni transaction-da yaradılır. Təkrar webhook ikinci göndəriş tapşırığı yaratmır. SMTP xətalarında göndəriş yenidən sınanır. SMTP qəbulundan dərhal sonra server dayanarsa, növbənin təkrar işə düşməsi eyni məktubun təkrar çatmasına səbəb ola bilər. QR kodun check-in üçün avtomatik yoxlanılması ayrıca API funksiyasıdır.

Avtomatik `booking-email.test.ts` testi göndəriş növbəsini, QR məzmununu və MIME məktubunu lokal transport ilə yoxlayır. Real Gmail hesabına qoşulmaq üçün göndərən hesabın App Password məlumatı tələb olunur.

## Şifrə bərpası

Qonaq giriş pəncərəsində **Şifrəni unutmusan?** seçib e-poçtunu yazır və məktubdakı linklə yeni şifrə təyin edir. Link 30 dəqiqə və bir dəfə işləyir. Şifrə dəyişəndə həmin hesabın köhnə girişləri bağlanır. Menecer və admin hesabları üçün link göndərilmir.

Bunun üçün yuxarıdakı Gmail sazlaması (`BOOKING_EMAIL_ENABLED=true`) lazımdır, əks halda API `503` qaytarır. Linkdəki ünvan `APP_URL` dəyəridir (standart: `http://127.0.0.1:5173`). Deploy zamanı onu saytın öz ünvanı ilə əvəz et.

## Test və build

Avtomatik testlər `.env.test` faylındakı ayrı PostgreSQL bazasından istifadə edir. **Testlər həmin bazadakı cədvəlləri sıfırlayır.** Lokal Compose istifadə edirsənsə və həmin baza hələ yoxdursa, **reponun kök qovluğunda** bir dəfə yarat:

```powershell
docker compose exec postgres createdb -U hotelbook hotelbook_test
```

**`backend` qovluğunda**:

```powershell
npm run typecheck
npm test
npm run build
```

Deploy zamanı öz DB məlumatlarını, iki fərqli açarı, `CORS_ORIGIN` və daimi upload volume-unu konfiqurasiya et. Yeni mühitdə migration uğurla tamamlandıqdan sonra API-ni başlat və `/api/health` cavabını yoxla.
