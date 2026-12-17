# HotelBook backend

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
