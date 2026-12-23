import request from "supertest";
import type { Response } from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import {
  auth,
  createBookingRecord,
  createHotel,
  createRoom,
  createUser,
  futureDate,
} from "./helpers/factories.js";

const roomNames = (res: Response) => res.body.data.map((room: { name: string }) => room.name);
const roomIds = (res: Response) => res.body.data.map((room: { id: number }) => room.id);

const roomBody = { roomNumber: "501", name: "Penthouse Suite", type: "SUITE", pricePerNight: 450.5, capacity: 4 };

async function setupTwoHotels() {
  const hotel = await createHotel();
  const otherHotel = await createHotel();
  const manager = await createUser("MANAGER", { hotelId: hotel.id });
  const otherManager = await createUser("MANAGER", { hotelId: otherHotel.id });
  const admin = await createUser("ADMIN");
  const guest = await createUser("USER");

  return { hotel, otherHotel, manager, otherManager, admin, guest };
}

describe("POST /api/hotels/:hotelId/rooms", () => {
  it("lets the hotel's manager and admins create rooms, nobody else (rule 7)", async () => {
    const { hotel, otherHotel, manager, otherManager, admin, guest } = await setupTwoHotels();
    const create = (hotelId: number, token: string | null, roomNumber: string) => {
      const req = request(app).post(`/api/hotels/${hotelId}/rooms`);
      return (token ? req.set(auth(token)) : req).send({ ...roomBody, roomNumber });
    };

    const asManager = await create(hotel.id, manager.token, "501");
    const asOtherManager = await create(hotel.id, otherManager.token, "502");
    const asAdmin = await create(otherHotel.id, admin.token, "503");
    const asGuest = await create(hotel.id, guest.token, "504");
    const anonymous = await create(hotel.id, null, "505");

    expect([asManager.status, asOtherManager.status, asAdmin.status, asGuest.status, anonymous.status]).toEqual([
      201, 404, 201, 403, 401,
    ]);
    expect(await prisma.room.count({ where: { hotelId: hotel.id } })).toBe(1);
    expect(await prisma.room.count({ where: { hotelId: otherHotel.id } })).toBe(1);
  });

  it("keeps the room number unique inside one hotel only (rule 12)", async () => {
    const { hotel, otherHotel, manager, admin } = await setupTwoHotels();

    const first = await request(app).post(`/api/hotels/${hotel.id}/rooms`).set(auth(manager.token)).send(roomBody);
    const duplicate = await request(app).post(`/api/hotels/${hotel.id}/rooms`).set(auth(manager.token)).send(roomBody);
    const otherHotelSameNumber = await request(app)
      .post(`/api/hotels/${otherHotel.id}/rooms`)
      .set(auth(admin.token))
      .send(roomBody);

    expect([first.status, duplicate.status, otherHotelSameNumber.status]).toEqual([201, 409, 201]);
  });

  it.each<[string, object]>([
    ["a negative price", { ...roomBody, pricePerNight: -5 }],
    ["more than two decimals", { ...roomBody, pricePerNight: 99.999 }],
    ["zero capacity", { ...roomBody, capacity: 0 }],
    ["an unknown type", { ...roomBody, type: "LUX" }],
  ])("rejects %s with 400", async (_label, body) => {
    const { hotel, manager } = await setupTwoHotels();

    const res = await request(app).post(`/api/hotels/${hotel.id}/rooms`).set(auth(manager.token)).send(body);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });
});

describe("PUT /api/rooms/:id", () => {
  it("lets the owning manager edit a room but never move it to another hotel (rule 7)", async () => {
    const { hotel, otherHotel, manager } = await setupTwoHotels();
    const room = await createRoom(hotel.id);

    const res = await request(app)
      .put(`/api/rooms/${room.id}`)
      .set(auth(manager.token))
      .send({ name: "Renamed", hotelId: otherHotel.id });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe("Renamed");
    const saved = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
    expect(saved.hotelId).toBe(hotel.id);
  });

  it("returns 404 to another hotel's manager and leaves the room unchanged (rule 7)", async () => {
    const { hotel, otherManager } = await setupTwoHotels();
    const room = await createRoom(hotel.id, { name: "Original" });

    const res = await request(app).put(`/api/rooms/${room.id}`).set(auth(otherManager.token)).send({ name: "Hack" });

    expect(res.status).toBe(404);
    const saved = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
    expect(saved.name).toBe("Original");
  });

  it("rejects a duplicate room number (409), empty bodies (400) and guests (403)", async () => {
    const { hotel, manager, guest } = await setupTwoHotels();
    await createRoom(hotel.id, { roomNumber: "101" });
    const second = await createRoom(hotel.id, { roomNumber: "102" });

    const duplicate = await request(app)
      .put(`/api/rooms/${second.id}`)
      .set(auth(manager.token))
      .send({ roomNumber: "101" });
    const empty = await request(app).put(`/api/rooms/${second.id}`).set(auth(manager.token)).send({});
    const asGuest = await request(app).put(`/api/rooms/${second.id}`).set(auth(guest.token)).send({ name: "x" });

    expect([duplicate.status, empty.status, asGuest.status]).toEqual([409, 400, 403]);
  });
});

describe("room visibility (rules 4, 7 and 12)", () => {
  it("lets the owning manager deactivate a room, which hides it but never deletes it", async () => {
    const { hotel, manager, otherManager, guest } = await setupTwoHotels();
    const room = await createRoom(hotel.id);

    const byOtherManager = await request(app)
      .patch(`/api/rooms/${room.id}/status`)
      .set(auth(otherManager.token))
      .send({ isActive: false });
    const byGuest = await request(app)
      .patch(`/api/rooms/${room.id}/status`)
      .set(auth(guest.token))
      .send({ isActive: false });
    const byManager = await request(app)
      .patch(`/api/rooms/${room.id}/status`)
      .set(auth(manager.token))
      .send({ isActive: false });
    const list = await request(app).get(`/api/hotels/${hotel.id}/rooms`);
    const detail = await request(app).get(`/api/rooms/${room.id}`);

    expect([byOtherManager.status, byGuest.status, byManager.status]).toEqual([404, 403, 200]);
    expect(list.body.data).toHaveLength(0);
    expect(detail.status).toBe(404);
    expect(await prisma.room.findUnique({ where: { id: room.id } })).not.toBeNull();
  });

  it("hides every room of an inactive hotel", async () => {
    const { hotel, admin } = await setupTwoHotels();
    const room = await createRoom(hotel.id);

    await request(app).patch(`/api/hotels/${hotel.id}/status`).set(auth(admin.token)).send({ isActive: false });
    const list = await request(app).get(`/api/hotels/${hotel.id}/rooms`);
    const detail = await request(app).get(`/api/rooms/${room.id}`);

    expect(list.status).toBe(404);
    expect(detail.status).toBe(404);
  });
});

describe("GET /api/hotels/:hotelId/rooms", () => {
  it("filters, sorts and paginates", async () => {
    const hotel = await createHotel();
    await createRoom(hotel.id, { name: "Single", type: "SINGLE", pricePerNight: 80, capacity: 1 });
    await createRoom(hotel.id, { name: "Double", type: "DOUBLE", pricePerNight: 120, capacity: 2 });
    await createRoom(hotel.id, { name: "Suite", type: "SUITE", pricePerNight: 300, capacity: 4 });
    const base = `/api/hotels/${hotel.id}/rooms`;

    const byType = await request(app).get(`${base}?type=SUITE`);
    const byPrice = await request(app).get(`${base}?maxPrice=120`);
    const byCapacity = await request(app).get(`${base}?capacity=3`);
    const expensiveFirst = await request(app).get(`${base}?sort=price&order=desc`);
    const secondPage = await request(app).get(`${base}?limit=2&page=2`);

    expect(roomNames(byType)).toEqual(["Suite"]);
    expect(roomNames(byPrice)).toEqual(["Single", "Double"]);
    expect(roomNames(byCapacity)).toEqual(["Suite"]);
    expect(roomNames(expensiveFirst)).toEqual(["Suite", "Double", "Single"]);
    expect(roomNames(secondPage)).toEqual(["Suite"]);
    expect(secondPage.body.meta.total).toBe(3);
  });

  it("returns 400 for an unknown type and 404 for an unknown hotel", async () => {
    const hotel = await createHotel();

    const badType = await request(app).get(`/api/hotels/${hotel.id}/rooms?type=LUX`);
    const unknown = await request(app).get("/api/hotels/999999/rooms");

    expect([badType.status, unknown.status]).toEqual([400, 404]);
  });
});

describe("GET /api/rooms/available", () => {
  const search = (query: string) => request(app).get(`/api/rooms/available?${query}`);
  const dates = (from: number, to: number) => `checkIn=${futureDate(from)}&checkOut=${futureDate(to)}`;

  async function setupAvailability() {
    const bakuHotel = await createHotel({ city: "Baku" });
    const gabalaHotel = await createHotel({ city: "Gabala" });
    const booked = await createRoom(bakuHotel.id, { pricePerNight: 100, capacity: 2 });
    const family = await createRoom(bakuHotel.id, { pricePerNight: 200, capacity: 4 });
    const gabalaRoom = await createRoom(gabalaHotel.id, { pricePerNight: 150, capacity: 2 });
    const guest = await createUser("USER");
    const booking = await createBookingRecord({
      userId: guest.user.id,
      roomId: booked.id,
      checkIn: futureDate(10),
      checkOut: futureDate(13),
      status: "CONFIRMED",
    });

    return { booked, family, gabalaRoom, booking };
  }

  it("leaves out a room that is booked for overlapping dates, cheapest first (rule 1)", async () => {
    const { family, gabalaRoom } = await setupAvailability();

    const res = await search(`${dates(11, 12)}&guests=1`);

    expect(res.status).toBe(200);
    expect(roomIds(res)).toEqual([gabalaRoom.id, family.id]);
  });

  it.each([
    [13, 15],
    [8, 10],
  ])("still offers the room when the stay from day +%i to +%i only touches the booking", async (from, to) => {
    const { booked } = await setupAvailability();

    const res = await search(`${dates(from, to)}&guests=1`);

    expect(roomIds(res)).toContain(booked.id);
  });

  it("ignores CANCELLED bookings", async () => {
    const { booked, booking } = await setupAvailability();
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED" } });

    const res = await search(`${dates(11, 12)}&guests=1`);

    expect(roomIds(res)).toContain(booked.id);
  });

  it("filters by guests and city", async () => {
    const { family, gabalaRoom } = await setupAvailability();

    const byGuests = await search(`${dates(20, 22)}&guests=3`);
    const byCity = await search(`${dates(20, 22)}&guests=1&city=gabala`);

    expect(roomIds(byGuests)).toEqual([family.id]);
    expect(roomIds(byCity)).toEqual([gabalaRoom.id]);
  });

  it("filters by hotel and still leaves out its booked and inactive rooms", async () => {
    const { family, gabalaRoom } = await setupAvailability();
    await createRoom(family.hotelId, { isActive: false });

    const byHotel = await search(`${dates(11, 12)}&guests=1&hotelId=${family.hotelId}`);
    const otherCity = await search(`${dates(11, 12)}&guests=1&hotelId=${gabalaRoom.hotelId}&city=Baku`);

    expect(roomIds(byHotel)).toEqual([family.id]);
    expect(byHotel.body.meta.total).toBe(1);
    expect(roomIds(otherCity)).toEqual([]);
  });

  it("returns the number of nights and the total price", async () => {
    await setupAvailability();

    const res = await search(`${dates(20, 23)}&guests=3`);

    expect(res.body.data[0].nights).toBe(3);
    expect(res.body.data[0].totalPrice).toBe("600.00");
  });

  it("does not offer inactive rooms or rooms of inactive hotels (rule 4)", async () => {
    const inactiveHotel = await createHotel({ isActive: false });
    const activeHotel = await createHotel();
    await createRoom(inactiveHotel.id);
    const inactiveRoom = await createRoom(activeHotel.id, { isActive: false });
    const visible = await createRoom(activeHotel.id);

    const res = await search(`${dates(20, 22)}&guests=1`);

    expect(roomIds(res)).toEqual([visible.id]);
    expect(roomIds(res)).not.toContain(inactiveRoom.id);
  });

  it.each([
    ["no parameters at all", ""],
    ["checkOut before checkIn", `${dates(12, 10)}&guests=1`],
    ["checkIn in the past", `${dates(-3, -1)}&guests=1`],
    ["a wrong date format", `checkIn=20-12-2027&checkOut=${futureDate(5)}&guests=1`],
    ["an impossible date", `checkIn=2027-02-31&checkOut=2027-03-05&guests=1`],
    ["an unknown room type", `${dates(10, 12)}&guests=1&type=LUX`],
    ["an invalid hotel ID", `${dates(10, 12)}&guests=1&hotelId=abc`],
  ])("rejects %s with 400", async (_label, query) => {
    const res = await search(query);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("is matched before /api/rooms/:id (the word 'available' is not read as an id)", async () => {
    const res = await search("");
    const fields = res.body.details.map((detail: { field: string }) => detail.field);

    expect(fields).toContain("checkIn");
    expect(fields).not.toContain("id");
  });
});