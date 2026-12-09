import request from "supertest";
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

async function setupHotel() {
  const hotel = await createHotel();
  const room = await createRoom(hotel.id, { pricePerNight: 120, capacity: 2 });
  const guest = await createUser("USER");

  return { hotel, room, guest };
}

function stay(roomId: number, fromDay: number, toDay: number, guests = 1) {
  return { roomId, checkIn: futureDate(fromDay), checkOut: futureDate(toDay), guests };
}

async function bookViaApi(token: string, body: object) {
  const res = await request(app).post("/api/bookings").set(auth(token)).send(body);

  expect(res.status).toBe(201);

  return res.body.data.id as number;
}

describe("POST /api/bookings", () => {
  it("creates a PENDING booking and calculates the price on the server (rule 3)", async () => {
    const { room, guest } = await setupHotel();

    const res = await request(app)
      .post("/api/bookings")
      .set(auth(guest.token))
      .send({ ...stay(room.id, 10, 13), totalPrice: 1, status: "CONFIRMED", userId: 999 });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe("PENDING");
    expect(Number(res.body.data.totalPrice)).toBe(360);

    const saved = await prisma.booking.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(saved.userId).toBe(guest.user.id);
  });

  it.each([
    [10, 13],
    [11, 12],
    [9, 11],
    [12, 15],
    [8, 20],
  ])("rejects a stay from day +%i to day +%i that overlaps an existing one (rule 1)", async (from, to) => {
    const { room, guest } = await setupHotel();
    const other = await createUser("USER");
    await createBookingRecord({
      userId: other.user.id,
      roomId: room.id,
      checkIn: futureDate(10),
      checkOut: futureDate(13),
      status: "CONFIRMED",
    });

    const res = await request(app).post("/api/bookings").set(auth(guest.token)).send(stay(room.id, from, to));

    expect(res.status).toBe(409);
    expect(await prisma.booking.count()).toBe(1);
  });

  it.each([
    [13, 15],
    [8, 10],
  ])("accepts a stay from day +%i to day +%i that only touches the existing one (rule 1)", async (from, to) => {
    const { room, guest } = await setupHotel();
    const other = await createUser("USER");
    await createBookingRecord({
      userId: other.user.id,
      roomId: room.id,
      checkIn: futureDate(10),
      checkOut: futureDate(13),
    });

    const res = await request(app).post("/api/bookings").set(auth(guest.token)).send(stay(room.id, from, to));

    expect(res.status).toBe(201);
  });

  it("does not treat a CANCELLED booking as blocking (rule 1)", async () => {
    const { room, guest } = await setupHotel();
    const other = await createUser("USER");
    await createBookingRecord({
      userId: other.user.id,
      roomId: room.id,
      checkIn: futureDate(10),
      checkOut: futureDate(13),
      status: "CANCELLED",
    });

    const res = await request(app).post("/api/bookings").set(auth(guest.token)).send(stay(room.id, 10, 13));

    expect(res.status).toBe(201);
  });

  it.each<[string, (roomId: number) => object]>([
    ["checkOut before checkIn", (roomId) => stay(roomId, 12, 10)],
    ["checkIn in the past", (roomId) => stay(roomId, -3, -1)],
    ["missing guests", (roomId) => ({ roomId, checkIn: futureDate(10), checkOut: futureDate(12) })],
    ["zero guests", (roomId) => stay(roomId, 10, 12, 0)],
    ["impossible date", (roomId) => ({ roomId, checkIn: "2027-02-31", checkOut: "2027-03-05", guests: 1 })],
  ])("rejects %s with 400 (rule 2)", async (_label, makeBody) => {
    const { room, guest } = await setupHotel();

    const res = await request(app).post("/api/bookings").set(auth(guest.token)).send(makeBody(room.id));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("VALIDATION_ERROR");
  });

  it("rejects more guests than the room capacity with 400 (rule 2)", async () => {
    const { room, guest } = await setupHotel();

    const res = await request(app).post("/api/bookings").set(auth(guest.token)).send(stay(room.id, 10, 12, 3));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe("BAD_REQUEST");
  });

  it("returns 404 for an unknown, inactive or inactive-hotel room (rule 4)", async () => {
    const { guest } = await setupHotel();
    const inactiveRoomHotel = await createHotel();
    const inactiveRoom = await createRoom(inactiveRoomHotel.id, { isActive: false });
    const inactiveHotel = await createHotel({ isActive: false });
    const roomInInactiveHotel = await createRoom(inactiveHotel.id);

    const results = await Promise.all(
      [999999, inactiveRoom.id, roomInInactiveHotel.id].map((roomId) =>
        request(app).post("/api/bookings").set(auth(guest.token)).send(stay(roomId, 10, 12)),
      ),
    );

    expect(results.map((res) => res.status)).toEqual([404, 404, 404]);
  });

  it("is only for guests: managers and admins get 403, anonymous users get 401", async () => {
    const { hotel, room } = await setupHotel();
    const manager = await createUser("MANAGER", { hotelId: hotel.id });
    const admin = await createUser("ADMIN");
    const body = stay(room.id, 10, 12);

    const asManager = await request(app).post("/api/bookings").set(auth(manager.token)).send(body);
    const asAdmin = await request(app).post("/api/bookings").set(auth(admin.token)).send(body);
    const anonymous = await request(app).post("/api/bookings").send(body);

    expect([asManager.status, asAdmin.status, anonymous.status]).toEqual([403, 403, 401]);
  });

  it("allows only one booking when many requests arrive at the same time (rule 1)", async () => {
    const { room } = await setupHotel();
    const users = [await createUser("USER"), await createUser("USER")];
    const body = stay(room.id, 20, 22);

    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        request(app)
          .post("/api/bookings")
          .set(auth(users[index % users.length].token))
          .send(body),
      ),
    );

    const statuses = responses.map((res) => res.status);

    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(7);
    expect(await prisma.booking.count({ where: { roomId: room.id } })).toBe(1);
  });
});

describe("PATCH /api/bookings/:id/cancel", () => {
  it("lets the owner cancel and frees the room (rules 6 and 8)", async () => {
    const { room, guest } = await setupHotel();
    const other = await createUser("USER");
    const bookingId = await bookViaApi(guest.token, stay(room.id, 10, 13));

    const cancelled = await request(app).patch(`/api/bookings/${bookingId}/cancel`).set(auth(guest.token));
    const rebooked = await request(app).post("/api/bookings").set(auth(other.token)).send(stay(room.id, 10, 13));

    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe("CANCELLED");
    expect(rebooked.status).toBe(201);
  });

  it("returns 404 to another user and leaves the booking untouched (rule 6)", async () => {
    const { room, guest } = await setupHotel();
    const stranger = await createUser("USER");
    const bookingId = await bookViaApi(guest.token, stay(room.id, 10, 13));

    const res = await request(app).patch(`/api/bookings/${bookingId}/cancel`).set(auth(stranger.token));

    expect(res.status).toBe(404);
    const saved = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect(saved.status).toBe("PENDING");
  });

  it("does not let a manager cancel (403)", async () => {
    const { hotel, room, guest } = await setupHotel();
    const manager = await createUser("MANAGER", { hotelId: hotel.id });
    const bookingId = await bookViaApi(guest.token, stay(room.id, 10, 13));

    const res = await request(app).patch(`/api/bookings/${bookingId}/cancel`).set(auth(manager.token));

    expect(res.status).toBe(403);
  });

  it("returns 409 when the booking is already cancelled (rule 8)", async () => {
    const { room, guest } = await setupHotel();
    const bookingId = await bookViaApi(guest.token, stay(room.id, 10, 13));

    await request(app).patch(`/api/bookings/${bookingId}/cancel`).set(auth(guest.token));
    const second = await request(app).patch(`/api/bookings/${bookingId}/cancel`).set(auth(guest.token));

    expect(second.status).toBe(409);
  });

  it.each(["CHECKED_IN", "COMPLETED"] as const)("returns 409 for a %s booking (rule 8)", async (status) => {
    const { room, guest } = await setupHotel();
    const booking = await createBookingRecord({
      userId: guest.user.id,
      roomId: room.id,
      checkIn: futureDate(10),
      checkOut: futureDate(13),
      status,
    });

    const res = await request(app).patch(`/api/bookings/${booking.id}/cancel`).set(auth(guest.token));

    expect(res.status).toBe(409);
  });

  it("returns 409 when the check-in date is today or in the past (rule 8)", async () => {
    const { room, guest } = await setupHotel();
    const booking = await createBookingRecord({
      userId: guest.user.id,
      roomId: room.id,
      checkIn: futureDate(0),
      checkOut: futureDate(2),
      status: "CONFIRMED",
    });

    const res = await request(app).patch(`/api/bookings/${booking.id}/cancel`).set(auth(guest.token));

    expect(res.status).toBe(409);
  });
});

describe("PATCH /api/bookings/:id/status", () => {
  async function setupWithManager() {
    const { hotel, room, guest } = await setupHotel();
    const manager = await createUser("MANAGER", { hotelId: hotel.id });
    const booking = await createBookingRecord({
      userId: guest.user.id,
      roomId: room.id,
      checkIn: futureDate(10),
      checkOut: futureDate(13),
    });

    return { hotel, room, guest, manager, booking };
  }

  it("moves a booking through the whole flow (rule 9)", async () => {
    const { manager, booking } = await setupWithManager();

    for (const status of ["CONFIRMED", "CHECKED_IN", "COMPLETED"]) {
      const res = await request(app)
        .patch(`/api/bookings/${booking.id}/status`)
        .set(auth(manager.token))
        .send({ status });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(status);
    }
  });

  it.each([
    ["PENDING", "COMPLETED"],
    ["PENDING", "CHECKED_IN"],
    ["CONFIRMED", "CONFIRMED"],
    ["CONFIRMED", "COMPLETED"],
    ["COMPLETED", "CONFIRMED"],
    ["CANCELLED", "CONFIRMED"],
  ] as const)("rejects the transition %s -> %s with 409 (rule 9)", async (from, to) => {
    const { room, guest, manager } = await setupWithManager();
    const booking = await createBookingRecord({
      userId: guest.user.id,
      roomId: room.id,
      checkIn: futureDate(30),
      checkOut: futureDate(32),
      status: from,
    });

    const res = await request(app)
      .patch(`/api/bookings/${booking.id}/status`)
      .set(auth(manager.token))
      .send({ status: to });

    expect(res.status).toBe(409);
    const saved = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(saved.status).toBe(from);
  });

  it("does not accept CANCELLED as a target status (400)", async () => {
    const { manager, booking } = await setupWithManager();

    const res = await request(app)
      .patch(`/api/bookings/${booking.id}/status`)
      .set(auth(manager.token))
      .send({ status: "CANCELLED" });

    expect(res.status).toBe(400);
  });

  it("is forbidden for guests (403)", async () => {
    const { guest, booking } = await setupWithManager();

    const res = await request(app)
      .patch(`/api/bookings/${booking.id}/status`)
      .set(auth(guest.token))
      .send({ status: "CONFIRMED" });

    expect(res.status).toBe(403);
  });

  it("returns 404 to the manager of another hotel and keeps the status (rule 7)", async () => {
    const { booking } = await setupWithManager();
    const otherHotel = await createHotel();
    const otherManager = await createUser("MANAGER", { hotelId: otherHotel.id });

    const res = await request(app)
      .patch(`/api/bookings/${booking.id}/status`)
      .set(auth(otherManager.token))
      .send({ status: "CONFIRMED" });

    expect(res.status).toBe(404);
    const saved = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(saved.status).toBe("PENDING");
  });

  it("lets an admin confirm any booking", async () => {
    const { booking } = await setupWithManager();
    const admin = await createUser("ADMIN");

    const res = await request(app)
      .patch(`/api/bookings/${booking.id}/status`)
      .set(auth(admin.token))
      .send({ status: "CONFIRMED" });

    expect(res.status).toBe(200);
  });
});

describe("reading bookings", () => {
  it("GET /api/bookings/my returns only the caller's bookings (rule 6)", async () => {
    const { room, guest } = await setupHotel();
    const other = await createUser("USER");
    const mine = await createBookingRecord({
      userId: guest.user.id,
      roomId: room.id,
      checkIn: futureDate(10),
      checkOut: futureDate(12),
    });
    await createBookingRecord({
      userId: other.user.id,
      roomId: room.id,
      checkIn: futureDate(20),
      checkOut: futureDate(22),
    });

    const res = await request(app).get("/api/bookings/my").set(auth(guest.token));

    expect(res.status).toBe(200);
    expect(res.body.data.map((item: { id: number }) => item.id)).toEqual([mine.id]);
    expect(res.body.meta.total).toBe(1);
  });

  it("GET /api/bookings/:id is visible only to the owner, that hotel's manager and admins (rules 6 and 7)", async () => {
    const { hotel, room, guest } = await setupHotel();
    const booking = await createBookingRecord({
      userId: guest.user.id,
      roomId: room.id,
      checkIn: futureDate(10),
      checkOut: futureDate(12),
    });
    const stranger = await createUser("USER");
    const managerOfHotel = await createUser("MANAGER", { hotelId: hotel.id });
    const otherHotel = await createHotel();
    const managerOfOtherHotel = await createUser("MANAGER", { hotelId: otherHotel.id });
    const admin = await createUser("ADMIN");

    const tokens = {
      owner: guest.token,
      stranger: stranger.token,
      managerOfHotel: managerOfHotel.token,
      managerOfOtherHotel: managerOfOtherHotel.token,
      admin: admin.token,
    };

    const results: Record<string, number> = {};

    for (const [label, token] of Object.entries(tokens)) {
      const res = await request(app).get(`/api/bookings/${booking.id}`).set(auth(token));
      results[label] = res.status;
    }

    expect(results).toEqual({
      owner: 200,
      stranger: 404,
      managerOfHotel: 200,
      managerOfOtherHotel: 404,
      admin: 200,
    });
  });
});