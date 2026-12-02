const BASE = process.env.API_URL ?? "http://localhost:5000/api";
const COUNT = Number(process.argv[2] ?? 10);

async function api(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

async function login(email, password) {
  const { status, body } = await api("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  if (status !== 200) {
    throw new Error(`Login failed for ${email} (status ${status})`);
  }

  return body.data.token;
}

const isoDate = (date) => date.toISOString().slice(0, 10);

const tokens = [
  await login("user@hotelbook.az", "User123!"),
  await login("user2@hotelbook.az", "User123!"),
];

// Hər işə salmada təsadüfi gələcək tarixlər seçirik ki, əvvəlki testlərlə toqquşmasın
const start = new Date();
start.setUTCDate(start.getUTCDate() + 30 + Math.floor(Math.random() * 300));
const end = new Date(start);
end.setUTCDate(end.getUTCDate() + 2);
const checkIn = isoDate(start);
const checkOut = isoDate(end);

const search = await api(`/rooms/available?checkIn=${checkIn}&checkOut=${checkOut}&guests=1&limit=1`);
const roomId = search.body?.data?.[0]?.id;

if (!roomId) {
  throw new Error("No available room found for the chosen dates, run the script again");
}

console.log(`Room ${roomId}, ${checkIn} -> ${checkOut}, ${COUNT} parallel requests`);

const results = await Promise.all(
  Array.from({ length: COUNT }, (_, index) =>
    api("/bookings", {
      method: "POST",
      headers: { Authorization: `Bearer ${tokens[index % tokens.length]}` },
      body: JSON.stringify({ roomId, checkIn, checkOut, guests: 1 }),
    }),
  ),
);

const summary = {};
for (const result of results) {
  summary[result.status] = (summary[result.status] ?? 0) + 1;
}

console.log("Status counts:", summary);

const created = results.filter((result) => result.status === 201);
console.log(`Created bookings: ${created.length}`);

if (created.length === 1) {
  console.log("PASS: exactly one booking was created");
} else {
  console.log("FAIL: expected exactly one booking, double booking detected");
  process.exitCode = 1;
}